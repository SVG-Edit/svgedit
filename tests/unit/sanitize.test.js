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
    assert.equal(rect.hasAttribute('style'), false)
    assert.equal(rect.hasAttribute('vector-effect'), false)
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
})
