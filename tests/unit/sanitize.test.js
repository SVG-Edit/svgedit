import { afterEach, assert, beforeEach, describe, it, vi } from 'vitest'
import { NS } from '../../packages/svgcanvas/core/namespaces.js'
import * as sanitize from '../../packages/svgcanvas/core/sanitize.js'
import * as utilities from '../../packages/svgcanvas/core/utilities.js'

describe('sanitize', function () {
  /** @type {HTMLDivElement} */
  let container
  /** @type {SVGSVGElement} */
  let svg
  let originalWarn

  const createSvgElement = (name) => document.createElementNS(NS.SVG, name)
  // The editor also reads SVG files as XML, which keeps the case of tag names
  const parseFilter = (content) => svg.appendChild(document.importNode(
    new DOMParser().parseFromString(`<filter xmlns="${NS.SVG}">${content}</filter>`, 'text/xml').documentElement, true
  ))

  beforeEach(() => {
    originalWarn = console.warn
    console.warn = () => {}
    container = document.createElement('div')
    svg = /** @type {SVGSVGElement} */ (createSvgElement('svg'))
    container.append(svg)
    document.body.append(container)

    utilities.init({
      getSvgRoot: () => svg
    })
  })

  afterEach(() => {
    container.remove()
    console.warn = originalWarn
  })

  it('sanitizeSvg() strips ws from style attr', function () {
    const rect = createSvgElement('rect')
    rect.setAttribute('style', 'stroke: blue ;\t\tstroke-width :\t\t40; vector-effect: non-scaling-stroke;')
    // sanitizeSvg() requires the node to have a parent and a document.
    svg.append(rect)
    sanitize.sanitizeSvg(rect)

    assert.equal(rect.getAttribute('stroke'), 'blue')
    assert.equal(rect.getAttribute('stroke-width'), '40')
    assert.equal(rect.style.getPropertyValue('vector-effect'), 'non-scaling-stroke')
    assert.equal(rect.style.getPropertyValue('stroke'), '')
    assert.equal(rect.style.getPropertyValue('stroke-width'), '')
  })

  it.each([
    ['uses the last declaration', 'fill:red;fill:blue', { fill: 'blue' }],
    ['drops the !important flag', 'fill:blue !important', { fill: 'blue' }],
    ['lets !important win over later declarations', 'fill:blue!important;fill:red', { fill: 'blue' }],
    ['ignores comments', 'fill:blue;/* note */stroke:green', { fill: 'blue', stroke: 'green' }],
    ['accepts upper-case property names', 'FILL:blue', { fill: 'blue' }],
    ['ignores empty values', 'fill:blue;fill:', { fill: 'blue' }],
    ['ignores an unclosed comment', 'fill:blue;/* stroke:green', { fill: 'blue', stroke: null }],
    ['keeps comment markers inside quotes', 'font-family:"a/*b*/c"', { 'font-family': '"a/*b*/c"' }],
    ['keeps separators inside quotes', 'font-family:"a;b:c",serif;fill:blue', { 'font-family': '"a;b:c",serif', fill: 'blue' }],
    ['splits a font shorthand', 'font:bold 40px serif', { font: null, 'font-family': 'serif', 'font-size': '40px', 'font-style': 'normal', 'font-weight': 'bold' }],
    ['lets a later declaration win over a font shorthand', 'font:40px serif;font-weight:bold', { 'font-size': '40px', 'font-weight': 'bold' }],
    ['lets a font shorthand win over an earlier declaration', 'font-weight:bold;font:40px serif', { 'font-size': '40px', 'font-weight': 'normal' }],
    ['ignores a font shorthand that is not valid', 'font-size:20px;font:bold', { 'font-size': '20px', 'font-weight': null }]
  ])('sanitizeSvg() %s when converting style', function (_, style, expected) {
    const text = createSvgElement('text')
    text.setAttribute('style', style)
    svg.append(text)
    sanitize.sanitizeSvg(text)

    Object.entries(expected).forEach(([name, value]) => {
      assert.equal(text.getAttribute(name), value)
    })
    assert.equal(text.hasAttribute('style'), false)
  })

  it.each([
    ['an earlier supported value', 'fill:blue;fill:notacolor', null, 'blue'],
    ['a later supported value', 'fill:notacolor !important;fill:blue', null, 'blue'],
    ['an existing attribute', 'fill:notacolor', 'blue', 'blue']
  ])('sanitizeSvg() keeps %s over an unsupported style value', function (_, style, fill, expected) {
    vi.stubGlobal('CSS', { supports: (_, value) => value !== 'notacolor' })
    try {
      const rect = createSvgElement('rect')
      if (fill) rect.setAttribute('fill', fill)
      rect.setAttribute('style', style)
      svg.append(rect)
      sanitize.sanitizeSvg(rect)

      assert.equal(rect.getAttribute('fill'), expected)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it.each(['url', 'URL', 'Url'])('sanitizeSvg() removes a non-local %s() from a style', function (name) {
    const rect = createSvgElement('rect')
    rect.setAttribute('style', `fill:${name}(https://example.com/paint.svg#x)`)
    svg.append(rect)
    sanitize.sanitizeSvg(rect)

    assert.equal(rect.hasAttribute('fill'), false)
  })

  it('keeps the mapping of a square viewBox into a wide pattern tile', function () {
    const pattern = svg.appendChild(createSvgElement('pattern'))
    pattern.setAttribute('width', '80')
    pattern.setAttribute('height', '40')
    pattern.setAttribute('viewBox', '0 0 40 40')
    pattern.setAttribute('preserveAspectRatio', 'none')
    pattern.setAttribute('overflow', 'visible')

    pattern.setAttribute('onclick', 'alert(1)')
    sanitize.sanitizeSvg(pattern)

    assert.equal(pattern.parentNode, svg)
    assert.isFalse(pattern.hasAttribute('onclick'))
    assert.equal(pattern.getAttribute('viewBox'), '0 0 40 40')
    assert.equal(pattern.getAttribute('preserveAspectRatio'), 'none')
    assert.equal(pattern.getAttribute('overflow'), 'visible')
  })

  it('sanitizeSvg() removes disallowed attributes but keeps data-*', function () {
    const rect = createSvgElement('rect')
    rect.setAttribute('onclick', 'alert(1)')
    rect.setAttribute('data-note', 'safe')
    svg.append(rect)

    sanitize.sanitizeSvg(rect)

    assert.equal(rect.hasAttribute('onclick'), false)
    assert.equal(rect.getAttribute('data-note'), 'safe')
  })

  it('sanitizeSvg() mirrors xlink:href to href', function () {
    const image = createSvgElement('image')
    image.setAttributeNS(NS.XLINK, 'xlink:href', 'http://example.com/test.png')
    svg.append(image)

    sanitize.sanitizeSvg(image)

    assert.equal(image.getAttribute('href'), 'http://example.com/test.png')
    assert.equal(image.hasAttributeNS(NS.XLINK, 'href'), false)
  })

  it.each([
    ['#current', '#legacy', '#current'],
    ['#current', '', '#current'],
    ['other.svg#gradient', '#legacy', null]
  ])('sanitizeSvg() prefers href="%s" over xlink:href="%s" on a gradient', function (href, xlinkHref, expected) {
    const gradient = createSvgElement('linearGradient')
    gradient.setAttributeNS(NS.XLINK, 'xlink:href', xlinkHref)
    gradient.setAttribute('href', href)
    svg.append(gradient)

    sanitize.sanitizeSvg(gradient)

    assert.equal(gradient.getAttribute('href'), expected)
    assert.equal(gradient.hasAttributeNS(NS.XLINK, 'href'), false)
  })

  it('sanitizeSvg() removes a use with an empty href even when xlink:href is set', function () {
    const use = createSvgElement('use')
    use.setAttribute('href', '')
    use.setAttributeNS(NS.XLINK, 'xlink:href', '#legacy')
    svg.append(use)

    sanitize.sanitizeSvg(use)

    assert.equal(use.parentNode, null)
  })

  it('sanitizeSvg() drops non-local hrefs on local-only elements', function () {
    const gradient = createSvgElement('linearGradient')
    gradient.setAttribute('href', 'http://example.com/grad')
    svg.append(gradient)

    sanitize.sanitizeSvg(gradient)

    assert.equal(gradient.hasAttribute('href'), false)
  })

  it('sanitizeSvg() removes <use> without href', function () {
    const use = createSvgElement('use')
    svg.append(use)

    sanitize.sanitizeSvg(use)

    assert.equal(use.parentNode, null)
    assert.equal(svg.querySelector('use'), null)
  })

  it('sanitizeSvg() keeps <use> with a local href', function () {
    const symbol = createSvgElement('symbol')
    symbol.id = 'icon'
    symbol.setAttribute('viewBox', '0 0 200 100')
    svg.append(symbol)

    const use = createSvgElement('use')
    use.setAttribute('href', '#icon')
    svg.append(use)

    sanitize.sanitizeSvg(use)

    assert.equal(use.parentNode, svg)
    assert.equal(use.getAttribute('href'), '#icon')
    assert.equal(use.hasAttribute('width'), false)
    assert.equal(use.hasAttribute('height'), false)
  })

  it('sanitizeSvg() removes non-local url() paint references', function () {
    const rect = createSvgElement('rect')
    rect.setAttribute('fill', 'url(http://example.com/pat)')
    svg.append(rect)

    sanitize.sanitizeSvg(rect)

    assert.equal(rect.hasAttribute('fill'), false)
  })

  it('sanitizeSvg() keeps filter primitives and their settings', function () {
    const filter = parseFilter(`
      <feDropShadow dx="2" dy="3" stdDeviation="1" flood-color="red" flood-opacity="0.5" result="shadow"/>
      <feComposite in="SourceGraphic" in2="shadow" operator="arithmetic" k1="0.1" k2="0.2" k3="0.3" k4="0.4" result="mix"/>
      <feBlend in="SourceGraphic" in2="mix" mode="multiply" x="1" y="2" width="30" height="40"/>
      <feDiffuseLighting result="diffuse"><feDistantLight azimuth="45" elevation="60"/></feDiffuseLighting>
      <feSpecularLighting><fePointLight x="1" y="2" z="3"/></feSpecularLighting>
      <feSpecularLighting><feSpotLight x="1" y="2" z="3" pointsAtX="4" pointsAtY="5" pointsAtZ="6" specularExponent="7" limitingConeAngle="8"/></feSpecularLighting>`)
    const settings = () => [...filter.querySelectorAll('*')].map(({ nodeName, parentNode, attributes }) =>
      [nodeName, parentNode.nodeName, ...[...attributes].map(({ name, value }) => `${name}=${value}`)])
    const before = settings()

    sanitize.sanitizeSvg(filter)

    assert.equal(before.length, 9)
    assert.deepEqual(settings(), before)
  })

  it('sanitizeSvg() still removes images and scripts from filters', function () {
    const filter = parseFilter('<feImage href="http://example.com/a.png"/><feDropShadow dx="2" onload="alert(1)"/>')

    sanitize.sanitizeSvg(filter)

    assert.deepEqual([...filter.children].map(({ nodeName }) => nodeName), ['feDropShadow'])
    assert.equal(filter.firstElementChild.getAttribute('dx'), '2')
    assert.equal(filter.firstElementChild.hasAttribute('onload'), false)
  })

  it('sanitizeSvg() preserve content in text nodes', function () {
    const text = createSvgElement('text')
    text.append(document.createTextNode('  Hello  '))
    svg.append(text)

    sanitize.sanitizeSvg(text)

    assert.equal(text.textContent, '  Hello  ')
  })

  it('keeps spaces inside nested text spans', function () {
    const text = createSvgElement('text')
    const span = createSvgElement('tspan')
    span.append(document.createTextNode('  +  '))
    text.append('A', span, 'B')
    svg.append(text)

    sanitize.sanitizeSvg(text)

    assert.equal(text.textContent, 'A  +  B')
  })

  it('sanitizeSvg() removes unsupported elements but keeps children', function () {
    const unknown = createSvgElement('foo')
    const rect = createSvgElement('rect')
    unknown.append(rect)
    svg.append(unknown)

    sanitize.sanitizeSvg(unknown)

    assert.equal(svg.querySelector('foo'), null)
    assert.equal(rect.parentNode, svg)
  })

  it('sanitizeSvg() handles element with id attribute', function () {
    const rect = createSvgElement('rect')
    rect.setAttribute('id', 'myRect')
    rect.setAttribute('x', '10')
    rect.setAttribute('y', '20')
    svg.append(rect)

    sanitize.sanitizeSvg(rect)

    assert.equal(rect.getAttribute('id'), 'myRect')
  })

  it('sanitizeSvg() handles comment nodes', function () {
    const g = createSvgElement('g')
    const comment = document.createComment('This is a comment')
    g.append(comment)
    svg.append(g)

    sanitize.sanitizeSvg(g)
    assert.ok(true)
  })

  it('sanitizeSvg() handles nested groups', function () {
    const g1 = createSvgElement('g')
    const g2 = createSvgElement('g')
    const rect = createSvgElement('rect')
    g2.append(rect)
    g1.append(g2)
    svg.append(g1)

    sanitize.sanitizeSvg(g1)

    assert.ok(svg.querySelector('rect'))
  })

  it('sanitizeSvg() preserves the accessible name and description of an SVG', function () {
    const root = createSvgElement('svg')
    root.setAttribute('role', 'img')
    root.setAttribute('aria-labelledby', 'chart-title period')
    root.setAttribute('aria-describedby', 'summary')
    root.setAttribute('aria-unknown', 'ignored')
    svg.append(root)

    sanitize.sanitizeSvg(root)
    assert.equal(root.getAttribute('role'), 'img')
    assert.equal(root.getAttribute('aria-labelledby'), 'chart-title period')
    assert.equal(root.getAttribute('aria-describedby'), 'summary')
    assert.equal(root.hasAttribute('aria-unknown'), false)
  })

  it('sanitizeSvg() keeps how the root of a file is painted', function () {
    // As in icon sets such as Feather, whose shapes have no attributes of their own
    const attributes = {
      color: '#f00',
      fill: 'none',
      'fill-opacity': '0.5',
      stroke: 'currentColor',
      'stroke-dasharray': '4 2',
      'stroke-dashoffset': '1',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'stroke-miterlimit': '10',
      'stroke-opacity': '0.5',
      'stroke-width': '2',
      opacity: '0.5',
      'font-family': 'serif',
      'font-size': '20',
      'text-anchor': 'middle'
    }
    const root = createSvgElement('svg')
    Object.entries(attributes).forEach(([name, value]) => root.setAttribute(name, value))
    root.setAttribute('onload', 'alert(1)')
    svg.append(root)

    sanitize.sanitizeSvg(root)
    assert.deepEqual(Object.fromEntries([...root.attributes].map(({ name, value }) => [name, value])), attributes)
  })

  it('sanitizeSvg() keeps how a style attribute paints the root', function () {
    const root = createSvgElement('svg')
    root.setAttribute('style', 'color:#00f;fill:none;stroke:#f00;font-weight:bold')
    svg.append(root)

    sanitize.sanitizeSvg(root)
    assert.equal(root.getAttribute('color'), '#00f')
    assert.equal(root.getAttribute('fill'), 'none')
    assert.equal(root.getAttribute('stroke'), '#f00')
    assert.equal(root.getAttribute('font-weight'), 'bold')
    assert.equal(root.hasAttribute('style'), false)
  })

  it('sanitizeSvg() keeps the color that currentColor stands for', function () {
    const g = createSvgElement('g')
    g.setAttribute('color', '#f00')
    const path = createSvgElement('path')
    path.setAttribute('stroke', 'currentColor')
    path.setAttribute('style', 'color:#00f')
    g.append(path)
    svg.append(g)

    sanitize.sanitizeSvg(g)
    assert.equal(g.getAttribute('color'), '#f00')
    assert.equal(path.getAttribute('color'), '#00f')
    assert.equal(path.getAttribute('stroke'), 'currentColor')
  })

  it('sanitizeSvg() keeps how shapes and text are drawn', function () {
    const kept = {
      circle: { 'marker-start': 'url(#dot)', pathLength: '100' },
      ellipse: { 'marker-mid': 'url(#dot)', pathLength: '100' },
      line: { pathLength: '100' },
      clipPath: { 'clip-path': 'url(#clip)', 'clip-rule': 'evenodd' },
      marker: { fill: 'red', overflow: 'visible', stroke: 'none' },
      mask: { fill: 'white', 'mask-type': 'alpha', stroke: 'black' },
      pattern: { fill: 'red', stroke: 'blue', 'stroke-width': '3' },
      path: { pathLength: '100' },
      polygon: { pathLength: '100' },
      polyline: { pathLength: '100' },
      rect: { 'marker-end': 'url(#dot)', pathLength: '100', 'paint-order': 'stroke', 'shape-rendering': 'crispEdges', visibility: 'hidden' },
      image: { visibility: 'hidden' },
      foreignObject: { visibility: 'hidden' },
      use: { 'marker-mid': 'url(#dot)', 'paint-order': 'stroke', visibility: 'hidden' },
      g: { direction: 'rtl', 'font-variant': 'small-caps', 'letter-spacing': '6', 'marker-start': 'url(#dot)', visibility: 'hidden' },
      a: { 'font-size': '20', 'text-anchor': 'middle', 'text-decoration': 'underline' },
      text: { dx: '20', dy: '10', 'font-variant': 'small-caps', rotate: '30', 'writing-mode': 'vertical-rl' },
      tspan: { 'baseline-shift': 'super', 'letter-spacing': '6', 'paint-order': 'stroke', 'text-decoration': 'underline', 'word-spacing': '4' },
      textPath: { 'clip-path': 'url(#clip)', fill: 'red', filter: 'url(#blur)', mask: 'url(#mask)', opacity: '0.5', 'font-size': '20', 'font-weight': 'bold', 'letter-spacing': '6', stroke: 'blue', 'text-anchor': 'end', textLength: '60' }
    }
    for (const [name, attributes] of Object.entries(kept)) {
      const elem = createSvgElement(name)
      const all = name === 'use' ? { ...attributes, href: '#shape' } : attributes
      Object.entries(all).forEach(([attr, value]) => elem.setAttribute(attr, value))
      elem.setAttribute('onclick', 'alert(1)')
      svg.append(elem)

      sanitize.sanitizeSvg(elem)
      assert.deepEqual(Object.fromEntries([...elem.attributes].map(attr => [attr.name, attr.value])), all, name)
    }
  })

  it('sanitizeSvg() keeps how a style attribute draws text', function () {
    const tspan = createSvgElement('tspan')
    tspan.setAttribute('style', 'letter-spacing:6px;visibility:hidden')
    svg.append(tspan)

    sanitize.sanitizeSvg(tspan)
    assert.equal(tspan.getAttribute('letter-spacing'), '6px')
    assert.equal(tspan.getAttribute('visibility'), 'hidden')
    assert.equal(tspan.hasAttribute('style'), false)
  })

  it('sanitizeSvg() removes a marker of another file from a group', function () {
    const g = createSvgElement('g')
    g.setAttribute('marker-end', 'url(https://example.com/a.svg#dot)')
    g.setAttribute('marker-start', ' url(https://example.com/a.svg#dot)')
    svg.append(g)

    sanitize.sanitizeSvg(g)
    assert.equal(g.hasAttribute('marker-end'), false)
    assert.equal(g.hasAttribute('marker-start'), false)
  })
})
