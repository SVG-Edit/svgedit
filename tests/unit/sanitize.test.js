import { afterEach, assert, beforeEach, describe, it, vi } from 'vitest'
import { NS } from '../../packages/svgcanvas/core/namespaces.js'
import * as sanitize from '../../packages/svgcanvas/core/sanitize.js'
import * as utilities from '../../packages/svgcanvas/core/utilities.js'

const fontShorthandResets = {
  'font-size-adjust': 'none',
  'font-kerning': 'auto',
  'font-feature-settings': 'normal',
  'font-variation-settings': 'normal',
  'font-optical-sizing': 'auto'
}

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
  const parseForeignObject = (content) => svg.appendChild(document.importNode(
    new DOMParser().parseFromString(
      `<foreignObject xmlns="${NS.SVG}" width="320" height="200"><div xmlns="http://www.w3.org/1999/xhtml">${content}</div></foreignObject>`,
      'text/xml').documentElement, true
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

  it('keeps inherited gradient colors local to each defs', function () {
    svg.innerHTML = `
      <defs style="color-interpolation:linearRGB">
        <linearGradient id="a"/>
        <radialGradient id="b" color-interpolation="sRGB"/>
        <radialGradient id="c" color-interpolation="inherit"/>
        <g color-interpolation="sRGB"><linearGradient id="inner"/></g>
      </defs>
      <defs><linearGradient id="d" href="#a"/></defs>`
    sanitize.sanitizeSvg(svg)
    const space = id => svg.querySelector(id).getAttribute('color-interpolation')
    assert.equal(space('#a'), 'linearRGB')
    assert.equal(space('#b'), 'sRGB')
    assert.equal(space('#c'), 'linearRGB')
    assert.equal(space('#inner'), 'sRGB')
    assert.isNull(space('#d'))
    assert.isNull(space('defs'))
  })

  it.each(['pattern', 'marker', 'mask', 'clipPath'])('inherits the color space from a %s', function (tag) {
    svg.innerHTML = `<defs color-interpolation="sRGB">
      <${tag} style="color-interpolation:linearRGB"><linearGradient/></${tag}>
      <radialGradient/>
    </defs>`
    sanitize.sanitizeSvg(svg)
    assert.equal(svg.querySelector('linearGradient').getAttribute('color-interpolation'), 'linearRGB')
    assert.equal(svg.querySelector('radialGradient').getAttribute('color-interpolation'), 'sRGB')
  })

  it.each(['INHerit', 'UNSET', 'revert', 'revert-layer', 'bogus'])('inherits through %s on a gradient', function (value) {
    svg.innerHTML = `<defs color-interpolation="linearRGB">
      <radialGradient color-interpolation="${value}"/>
    </defs>`
    sanitize.sanitizeSvg(svg)
    assert.equal(svg.querySelector('radialGradient').getAttribute('color-interpolation'), 'linearRGB')
  })

  it('distinguishes resetting the color space from reverting to the inherited value', function () {
    svg.innerHTML = `<defs color-interpolation="linearRGB">
      <g color-interpolation="INITIAL"><linearGradient id="reset"/></g>
      <g color-interpolation="revert"><linearGradient id="parent"/></g>
      <g color-interpolation="sRGB" style="color-interpolation:revert-layer"><linearGradient id="attr"/></g>
      <linearGradient id="custom" color-interpolation="var(--tone, sRGB)"/>
    </defs>`
    sanitize.sanitizeSvg(svg)
    const space = id => svg.querySelector(id).getAttribute('color-interpolation')
    assert.equal(space('#reset'), 'sRGB')
    assert.equal(space('#parent'), 'linearRGB')
    assert.equal(space('#attr'), 'sRGB')
    assert.equal(space('#custom'), 'var(--tone, sRGB)')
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
    ['splits a font shorthand', 'font:bold 40px serif', { font: null, 'font-family': 'serif', 'font-size': '40px', 'font-style': 'normal', 'font-weight': 'bold' }, fontShorthandResets],
    ['lets a later declaration win over a font shorthand', 'font:40px serif;font-weight:bold', { 'font-size': '40px', 'font-weight': 'bold' }, fontShorthandResets],
    ['lets a font shorthand win over an earlier declaration', 'font-weight:bold;font:40px serif', { 'font-size': '40px', 'font-weight': 'normal' }, fontShorthandResets],
    ['ignores a font shorthand that is not valid', 'font-size:20px;font:bold', { 'font-size': '20px', 'font-weight': null }]
  ])('sanitizeSvg() %s when converting style', function (_, style, expected, expectedStyle) {
    const text = createSvgElement('text')
    text.setAttribute('style', style)
    svg.append(text)
    sanitize.sanitizeSvg(text)

    Object.entries(expected).forEach(([name, value]) => {
      assert.equal(text.getAttribute(name), value)
    })
    if (expectedStyle) {
      // CSS-only font resets cannot be written as SVG presentation attributes.
      const actual = Object.fromEntries(Array.from(text.style, name => [name, text.style.getPropertyValue(name)]))
      assert.deepEqual(actual, expectedStyle)
    } else {
      assert.equal(text.hasAttribute('style'), false)
    }
  })

  it.each([
    ['gives every marker the value of the shorthand', 'marker:url(#a)', { marker: null, 'marker-start': 'url(#a)', 'marker-mid': 'url(#a)', 'marker-end': 'url(#a)' }],
    ['lets a later marker win over the shorthand', 'marker:url(#a);marker-end:none', { 'marker-start': 'url(#a)', 'marker-end': 'none' }],
    ['lets the shorthand win over an earlier marker', 'marker-end:url(#b);marker:none', { 'marker-start': 'none', 'marker-end': 'none' }],
    ['ignores a shorthand that is not valid', 'marker-end:url(#b);marker:arrow', { 'marker-start': null, 'marker-end': 'url(#b)' }]
  ])('sanitizeSvg() %s', function (_, style, expected) {
    vi.stubGlobal('CSS', { supports: (_, value) => value !== 'arrow' })
    try {
      const path = createSvgElement('path')
      path.setAttribute('style', style)
      const defs = createSvgElement('defs')
      for (const id of ['a', 'b']) {
        const marker = createSvgElement('marker')
        marker.id = id
        defs.append(marker)
      }
      svg.append(defs, path)
      sanitize.sanitizeSvg(path)

      Object.entries(expected).forEach(([name, value]) => assert.equal(path.getAttribute(name), value))
    } finally {
      vi.unstubAllGlobals()
    }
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

  it('keeps word boundaries when unwrapping unsupported markup in a layer title', function () {
    const layer = createSvgElement('g')
    layer.classList.add('layer')
    const title = createSvgElement('title')
    const part = createSvgElement('unknown')
    part.textContent = ' Park '
    title.append('North', part, 'entrance')
    layer.append(title)
    svg.append(layer)

    sanitize.sanitizeSvg(svg)

    assert.isNull(title.firstElementChild)
    assert.equal(title.textContent, 'North Park entrance')
  })

  it.each(['title', 'desc'])('keeps spaces in a plain %s inside text', function (name) {
    const text = createSvgElement('text')
    const label = createSvgElement(name)
    label.textContent = '  North Park  '
    text.append(label)
    svg.append(text)

    sanitize.sanitizeSvg(svg)

    assert.equal(label.textContent, '  North Park  ')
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
      defs: { 'color-interpolation-filters': 'sRGB' },
      ellipse: { 'marker-mid': 'url(#dot)', pathLength: '100' },
      line: { 'font-size': '24', pathLength: '100' },
      clipPath: { 'clip-path': 'url(#clip)', 'clip-rule': 'evenodd' },
      symbol: { 'clip-path': 'url(#clip)', mask: 'url(#mask)' },
      marker: { fill: 'red', overflow: 'visible', stroke: 'none' },
      mask: { fill: 'white', 'mask-type': 'alpha', stroke: 'black' },
      pattern: { fill: 'red', stroke: 'blue', 'stroke-width': '3' },
      path: { pathLength: '100' },
      polygon: { pathLength: '100' },
      polyline: { pathLength: '100' },
      rect: { 'marker-end': 'url(#dot)', pathLength: '100', 'paint-order': 'stroke', 'shape-rendering': 'crispEdges', visibility: 'hidden' },
      image: { 'font-size': '20', 'image-rendering': 'pixelated', visibility: 'hidden' },
      svg: { overflow: 'visible' },
      foreignObject: { 'color-interpolation-filters': 'sRGB', 'clip-path': 'url(#clip)', filter: 'url(#blur)', 'font-family': 'monospace', mask: 'url(#mask)', overflow: 'visible', visibility: 'hidden' },
      use: { 'marker-mid': 'url(#dot)', opacity: '0.5', 'paint-order': 'stroke', visibility: 'hidden' },
      g: { 'alignment-baseline': 'middle', 'baseline-shift': '20', direction: 'rtl', 'dominant-baseline': 'hanging', 'font-variant': 'small-caps', 'image-rendering': 'pixelated', 'letter-spacing': '6', 'marker-start': 'url(#dot)', visibility: 'hidden' },
      a: { 'font-size': '20', 'text-anchor': 'middle', 'text-decoration': 'underline' },
      text: { 'baseline-shift': '12', dx: '20', dy: '10', 'font-variant': 'small-caps', rotate: '30', 'text-rendering': 'geometricPrecision', 'unicode-bidi': 'embed', 'writing-mode': 'vertical-rl' },
      tspan: { 'baseline-shift': 'super', 'letter-spacing': '6', 'paint-order': 'stroke', 'text-decoration': 'underline', 'word-spacing': '4' },
      textPath: { 'alignment-baseline': 'middle', 'baseline-shift': '12', 'clip-path': 'url(#clip)', fill: 'red', filter: 'url(#blur)', mask: 'url(#mask)', opacity: '0.5', 'font-size': '20', 'font-weight': 'bold', 'letter-spacing': '6', stroke: 'blue', 'text-anchor': 'end', textLength: '60' }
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

  it('keeps inline unicode-bidi and its priority over a presentation attribute', function () {
    const span = svg.appendChild(createSvgElement('tspan'))
    span.setAttribute('unicode-bidi', 'normal')
    span.setAttribute('style', 'unicode-bidi:isolate !important;unicode-bidi:embed')

    sanitize.sanitizeSvg(span)

    assert.equal(span.getAttribute('unicode-bidi'), 'normal')
    assert.equal(span.style.getPropertyValue('unicode-bidi'), 'isolate')
    assert.equal(span.style.getPropertyPriority('unicode-bidi'), 'important')
  })

  it('keeps unicode-bidi on a foreignObject and its embedded HTML', function () {
    const panel = parseForeignObject('<span unicode-bidi="embed" style="unicode-bidi:isolate">123 שלום</span>')
    panel.setAttribute('unicode-bidi', 'isolate')
    panel.setAttribute('style', 'unicode-bidi:plaintext')

    sanitize.sanitizeSvg(panel)

    assert.equal(panel.getAttribute('unicode-bidi'), 'isolate')
    assert.equal(panel.style.getPropertyValue('unicode-bidi'), 'plaintext')
    const span = panel.querySelector('span')
    assert.equal(span.getAttribute('unicode-bidi'), 'embed')
    assert.equal(span.style.getPropertyValue('unicode-bidi'), 'isolate')
  })

  it('keeps CSS font variants on text and its parent group', function () {
    const group = svg.appendChild(createSvgElement('g'))
    const text = group.appendChild(createSvgElement('text'))
    group.setAttribute('style', 'font-variant-caps:small-caps')
    text.setAttribute('style', 'font-variant-ligatures:none;font-variant-numeric:tabular-nums')

    sanitize.sanitizeSvg(group)

    assert.equal(group.style.fontVariantCaps, 'small-caps')
    assert.equal(text.style.fontVariantLigatures, 'none')
    assert.equal(text.style.fontVariantNumeric, 'tabular-nums')
  })

  it('keeps textPath variants and resets earlier longhands with font', () => {
    const text = svg.appendChild(createSvgElement('text'))
    const path = text.appendChild(createSvgElement('textPath'))
    path.setAttribute('style', 'font-variant-numeric:tabular-nums')
    text.setAttribute('style', 'font-variant-caps:small-caps;font-variant-ligatures:none !important;font:24px serif')
    sanitize.sanitizeSvg(text)
    assert.equal(path.style.fontVariantNumeric, 'tabular-nums')
    assert.equal(text.style.fontVariantCaps, '')
    assert.equal(text.style.fontVariantLigatures, 'none')
  })

  it('resets font-variant-caps with a later shorthand unless the longhand is important', () => {
    for (const priority of ['', ' !important']) {
      const text = svg.appendChild(createSvgElement('text'))
      text.setAttribute('style', `font-variant-caps:small-caps${priority};font-variant:normal`)
      sanitize.sanitizeSvg(text)
      assert.equal(text.style.getPropertyValue('font-variant-caps'), priority ? 'small-caps' : '')
    }
  })

  it('keeps important font-variant ahead of later ordinary longhands after reopening', () => {
    for (const [name, value] of [['caps', 'small-caps'], ['ligatures', 'none'], ['numeric', 'tabular-nums']]) {
      for (const priority of ['', ' !important']) {
        const text = svg.appendChild(createSvgElement('text'))
        const prop = 'font-variant-' + name
        text.setAttribute('style', `font-variant:normal !important;${prop}:${value}${priority}`)
        sanitize.sanitizeSvg(text)
        const reopened = new DOMParser().parseFromString(new XMLSerializer().serializeToString(text), 'image/svg+xml').documentElement
        sanitize.sanitizeSvg(reopened)
        assert.equal(reopened.getAttribute('font-variant'), 'normal')
        assert.equal(reopened.style.getPropertyValue(prop), priority ? value : '')
      }
    }
  })

  it.each([
    ['font-size-adjust', '0.8'],
    ['font-kerning', 'none'],
    ['font-feature-settings', '"kern" 0'],
    ['font-variation-settings', '"wght" 900'],
    ['font-optical-sizing', 'none']
  ])('resolves %s against the font shorthand in declaration and priority order', (prop, value) => {
    for (const priority of ['', ' !important']) {
      const text = svg.appendChild(createSvgElement('text'))
      text.setAttribute('style', `${prop}:${value}${priority};font:40px serif`)
      sanitize.sanitizeSvg(text)
      assert.equal(text.style.getPropertyValue(prop), priority ? value : fontShorthandResets[prop])
      text.setAttribute('style', `font:40px serif !important;${prop}:${value}${priority}`)
      sanitize.sanitizeSvg(text)
      assert.equal(text.style.getPropertyValue(prop), priority ? value : fontShorthandResets[prop])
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

  it.each(['url( #ink )', 'url( "#ink" ) red', "URL(\n'#ink' )"])('keeps local paint %s with space inside url()', function (paint) {
    const rect = svg.appendChild(createSvgElement('rect'))
    rect.setAttribute('fill', paint)
    rect.setAttribute('stroke', 'url( "other.svg#ink" )')

    sanitize.sanitizeSvg(rect)

    assert.equal(rect.getAttribute('fill'), paint)
    assert.isFalse(rect.hasAttribute('stroke'))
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

  it('keeps explicit accessible names on embedded controls', function () {
    const panel = parseForeignObject(
      '<input aria-label="Email"/><textarea aria-label="Notes"/><select aria-label="Country"/><button aria-label="Send"/>'
    )
    sanitize.sanitizeSvg(panel)
    const controls = panel.firstElementChild.children
    assert.deepEqual(Array.from(controls, (control) => control.getAttribute('aria-label')), ['Email', 'Notes', 'Country', 'Send'])
  })

  it('keeps label and description references on embedded controls', function () {
    const refs = 'aria-labelledby="label period" aria-describedby="help"'
    const panel = parseForeignObject(
      `<input ${refs}/><textarea ${refs}/><select ${refs}/><button ${refs}>Go</button>`
    )
    sanitize.sanitizeSvg(panel)
    const controls = panel.firstElementChild.children
    assert.equal(controls.length, 4)
    for (const control of controls) {
      assert.equal(control.getAttribute('aria-labelledby'), 'label period')
      assert.equal(control.getAttribute('aria-describedby'), 'help')
    }
  })

  it('sanitizeSvg() keeps inline formatting and form elements in a foreignObject', function () {
    const foreignObject = parseForeignObject(
      '<p>Order <b>one</b> <strong>two</strong> <em>three</em> <i>four</i> <u>five</u> ' +
      '<s>six</s> <small>seven</small> H<sub>2</sub>O x<sup>2</sup> <code>code</code></p>' +
      '<blockquote>quoted</blockquote>' +
      '<label for="name">Name</label>' +
      '<input id="name" name="name" type="text" value="Ada" placeholder="Your name"/>' +
      '<input name="agree" type="checkbox" checked="checked" disabled="disabled"/>' +
      '<textarea name="notes" rows="3" cols="20" placeholder="Notes">hello</textarea>' +
      '<select name="choice"><option value="a">A</option><option value="b" selected="selected">B</option></select>' +
      '<button type="button" disabled="disabled">Send</button>'
    )

    sanitize.sanitizeSvg(foreignObject)

    const div = foreignObject.firstElementChild
    assert.deepEqual(
      [...div.querySelectorAll('b, strong, em, i, u, s, small, sub, sup, code, blockquote')].map(({ localName, textContent }) => [localName, textContent]),
      [['b', 'one'], ['strong', 'two'], ['em', 'three'], ['i', 'four'], ['u', 'five'],
        ['s', 'six'], ['small', 'seven'], ['sub', '2'], ['sup', '2'], ['code', 'code'],
        ['blockquote', 'quoted']]
    )
    assert.equal(div.querySelector('label').getAttribute('for'), 'name')
    const [name, agree] = div.querySelectorAll('input')
    assert.deepEqual(
      [name.getAttribute('type'), name.getAttribute('value'), name.getAttribute('placeholder')],
      ['text', 'Ada', 'Your name']
    )
    assert.deepEqual(
      [agree.getAttribute('type'), agree.hasAttribute('checked'), agree.hasAttribute('disabled')],
      ['checkbox', true, true]
    )
    const textarea = div.querySelector('textarea')
    assert.deepEqual(
      [textarea.getAttribute('rows'), textarea.getAttribute('cols'), textarea.getAttribute('placeholder'), textarea.textContent],
      ['3', '20', 'Notes', 'hello']
    )
    const options = div.querySelectorAll('option')
    assert.deepEqual([...options].map((option) => [option.getAttribute('value'), option.hasAttribute('selected')]),
      [['a', false], ['b', true]])
    const button = div.querySelector('button')
    assert.deepEqual([button.getAttribute('type'), button.hasAttribute('disabled'), button.textContent],
      ['button', true, 'Send'])
  })

  it('sanitizeSvg() still removes handlers and active attributes from HTML in a foreignObject', function () {
    const foreignObject = parseForeignObject(
      '<b onclick="alert(1)">bold</b>' +
      '<input type="text" value="x" onclick="alert(1)" formaction="https://example.com/"/>' +
      '<input type="file"/>' +
      '<input type="image" src="https://example.com/button.png"/>' +
      '<button type="submit" formaction="https://example.com/">Go</button>' +
      '<button>Implicit submit</button>' +
      '<input type="submit" value="Send"/>' +
      '<input type="reset" value="Clear"/>' +
      '<button type="reset">Reset</button>' +
      '<form action="https://example.com/"><input type="text" value="inside"/></form>'
    )

    sanitize.sanitizeSvg(foreignObject)

    const div = foreignObject.firstElementChild
    assert.equal(div.querySelector('b').hasAttribute('onclick'), false)
    const inputs = div.querySelectorAll('input')
    assert.equal(inputs.length, 6)
    assert.equal(inputs[0].hasAttribute('onclick'), false)
    assert.equal(inputs[0].hasAttribute('formaction'), false)
    // File and image inputs act on the reader, so they lose their type
    assert.equal(inputs[1].hasAttribute('type'), false)
    assert.equal(inputs[2].hasAttribute('type'), false)
    assert.equal(inputs[2].hasAttribute('src'), false)
    assert.equal(div.querySelector('button').hasAttribute('formaction'), false)
    // Submit/reset controls must not act on a host form around the drawing
    assert.deepEqual([...div.querySelectorAll('button')].map(b => b.getAttribute('type')),
      ['button', 'button', 'button'])
    assert.deepEqual([inputs[3].getAttribute('type'), inputs[4].getAttribute('type')],
      ['button', 'button'])
    assert.equal(div.querySelector('form'), null)
    assert.equal(inputs[5].getAttribute('value'), 'inside')
  })
  it('sanitizeSvg() keeps drawing controls out of a host form', function () {
    const host = document.createElement('form')
    host.id = 'host-form'
    container.append(host)
    host.append(svg)
    const foreignObject = parseForeignObject(
      '<input name="name" type="text" value="Ada" form="host-form"/>' +
      '<textarea name="notes">hello</textarea>' +
      '<select name="choice" multiple="multiple"><option value="a" selected="selected">A</option>' +
      '<option value="b" selected="selected">B</option></select>' +
      '<button type="submit">Go</button>'
    )

    sanitize.sanitizeSvg(foreignObject)

    const div = foreignObject.firstElementChild
    for (const control of div.querySelectorAll('input, textarea, select, button')) {
      assert.equal(control.form, null, `${control.localName} must not belong to the host form`)
    }
    const select = div.querySelector('select')
    assert.equal(select.hasAttribute('multiple'), true)
    assert.deepEqual([...select.selectedOptions].map(o => o.value), ['a', 'b'])
  })

  it('syncFormControlState() writes live edits into attributes and text', function () {
    const foreignObject = parseForeignObject(
      '<input name="name" type="text" value="Ada"/>' +
      '<input name="agree" type="checkbox" checked="checked"/>' +
      '<textarea name="notes">hello</textarea>' +
      '<select name="choice" multiple="multiple"><option value="a" selected="selected">A</option>' +
      '<option value="b">B</option></select>'
    )
    sanitize.sanitizeSvg(foreignObject)
    const div = foreignObject.firstElementChild
    const [name, agree] = div.querySelectorAll('input')
    name.value = 'Grace'
    agree.checked = false
    div.querySelector('textarea').value = 'edited'
    const options = div.querySelectorAll('option')
    options[0].selected = false
    options[1].selected = true

    sanitize.syncFormControlState(foreignObject)

    assert.equal(name.getAttribute('value'), 'Grace')
    assert.equal(agree.hasAttribute('checked'), false)
    assert.equal(div.querySelector('textarea').textContent, 'edited')
    assert.deepEqual([...options].map(o => o.hasAttribute('selected')), [false, true])
  })
  it('syncFormControlState() never writes a typed password into the drawing', function () {
    const foreignObject = parseForeignObject(
      '<input name="pw" type="password" value="authored"/>' +
      '<input name="name" type="text" value="Ada"/>'
    )
    sanitize.sanitizeSvg(foreignObject)
    const [pw, name] = foreignObject.querySelectorAll('input')
    pw.value = 'typed-secret'
    name.value = 'Grace'
    sanitize.syncFormControlState(foreignObject)
    assert.equal(pw.hasAttribute('value'), false)
    assert.equal(new XMLSerializer().serializeToString(foreignObject).includes('typed-secret'), false)
    assert.equal(name.getAttribute('value'), 'Grace')
  })
})
