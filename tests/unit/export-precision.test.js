import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'
import { readPrecision, roundPoints, roundTransform, validPrecision } from '../../packages/svgcanvas/core/precision.js'

describe('export precision input validation', () => {
  it.each(['', ' ', '16', '-1', '1.5', '3e0', '0x0', '3 suffix', '00x', undefined, null, 0, {}])('rejects invalid preference %s without coercing it to zero', value => {
    expect(readPrecision(value)).toBeUndefined()
  })

  it('accepts zero and upper limit', () => {
    expect(readPrecision('0')).toBe(0)
    expect(readPrecision('15')).toBe(15)
    expect(validPrecision(Infinity)).toBe(false)
    expect(validPrecision(NaN)).toBe(false)
  })

  it.each([
    ['translate(1.8e1-2.9) scale(1.99)', 'translate(18 -3) scale(2)'],
    [' matrix(1,0,0,1,0.11,9.89), rotate(45.31 1.43 2.45) ', ' matrix(1 0 0 1 0 10), rotate(45 1 2) '],
    ['scale(1.12345) skewX(.9) skewY(-.6)', 'scale(1) skewX(1) skewY(-1)']
  ])('rounds only the parameters of supported SVG transforms (%s)', (source, output) => {
    expect(roundTransform(source, 0)).toBe(output)
  })

  it.each([
    'translate(2px, 3)', 'translate(1,,2)',
    'translate(1.2.3)', 'translate(1e999 2)', 'translate(1 2 3)', 'translate(3,)',
    'rotate(12deg)', 'rotate(1 2)', 'calc(1 + 2)', 'arbitrary(1.3 2.4)',
    'scale(1.2) broken(3)', 'scale(1.2),', 'scale(1.2),,rotate(8)',
    'translate(1) unknown', 'scale(1.2) translate(4, nope)'
  ])('does not partially rewrite malformed or unsupported strings (%s)', value => {
    expect(roundTransform(value, 0)).toBe(value)
  })

  it('rounds valid polygon coordinates without altering broken lists', () => {
    expect(roundPoints('0.12,0.49 4.73,1.66', 1)).toBe('0.1 0.5 4.7 1.7')
    expect(roundPoints('1,0.49 unknown 4.7', 1)).toBe('1,0.49 unknown 4.7')
    expect(roundPoints('1 2 3', 1)).toBe('1 2 3')
  })
})

describe('export precision through the canvas serializer', () => {
  let canvas
  beforeEach(() => {
    document.body.innerHTML = '<div id="svg_editor"><div id="workarea"><div id="svgcanvas"></div></div><div id="tools_left"></div></div>'
    canvas = new SvgCanvas(document.getElementById('svgcanvas'))
  })

  it('keeps defaults, invalid values, opacity, gradient metadata and editor state separate', () => {
    const input = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="100">
      <defs><linearGradient id="paint" x1="0.123456789"><stop offset="0.499" stop-color="red"/><stop offset="0.501" stop-color="blue"/></linearGradient></defs>
      <g class="layer"><title>Original</title>
        <rect id="part" x="10.12345" y="19" width="56.789" height="10" opacity="0.004" data-note="01.23456" fill="url(#paint)" />
        <polygon id="poly" points="0.12,0.49 4.73,1.66 0,4"/>
      </g></svg>`
    expect(canvas.setSvgString(input, { resetDocument: true })).toBe(true)
    const part = canvas.getElement('part')
    part.setAttribute('transform', 'translate(5.123456 7.765432)')
    canvas.setSvgOption('round_digits', 2)
    const before = canvas.getSvgString()
    canvas.setSvgOption('geometry_precision', 0)
    canvas.setSvgOption('transform_precision', 4)
    for (const invalid of [NaN, Infinity, -1, 16, 1.5, '3', '']) canvas.setSvgOption('geometry_precision', invalid)
    expect(canvas.getSvgOption().geometry_precision).toBe(0)
    const out = new DOMParser().parseFromString(canvas.svgCanvasToString(true), 'image/svg+xml')
    expect(out.getElementById('part').getAttribute('x')).toBe('10')
    expect(out.getElementById('part').getAttribute('transform')).toBe('translate(5.1235 7.7654)')
    expect(out.getElementById('part').getAttribute('opacity')).toBe('0.004')
    expect(out.getElementById('part').getAttribute('data-note')).toBe('01.23456')
    expect(out.getElementById('paint').getAttribute('x1')).toBe('0.123457')
    expect(Array.from(out.querySelectorAll('stop'), stop => stop.getAttribute('offset'))).toEqual(['0.499', '0.501'])
    expect(out.getElementById('poly').getAttribute('points')).toBe('0 0 5 2 0 4')
    expect(canvas.getSvgString()).toBe(before)
    expect(part.getAttribute('x')).toBe('10.12345')
    expect(part.getAttribute('transform')).toBe('translate(5.123456 7.765432)')
    canvas.setSvgOption('geometry_precision', undefined)
    canvas.setSvgOption('transform_precision', undefined)
    expect(canvas.getSvgString()).toBe(before)
  })

  it('applies save precision explicitly without rounding the working source or recovery copy', () => {
    const input = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="100">
      <defs>
        <linearGradient id="paint"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient>
        <pattern id="tile" width="0.3" height="0.3"><rect width="1" height="1"/></pattern>
      </defs>
      <rect id="part" x="10.123456" width="0.125" height="10" fill="url(#paint)"/>
      <rect id="tiled" width="35" height="20" fill="url(#tile)"/>
    </svg>`
    expect(canvas.setSvgString(input, { resetDocument: true })).toBe(true)
    const part = canvas.getElement('part')
    const transform = 'translate(5.123456 7.765432)'
    const gradientTransform = 'matrix(0.123456789 0 0 1 0.123456789 0.987654321)'
    const patternTransform = 'translate(0.123456789 0.987654321)'
    part.setAttribute('transform', transform)
    canvas.getElement('paint').setAttribute('gradientTransform', gradientTransform)
    canvas.getElement('tile').setAttribute('patternTransform', patternTransform)
    canvas.setSvgOption('round_digits', 6)
    const before = canvas.getSvgString()
    const parse = svg => new DOMParser().parseFromString(svg, 'image/svg+xml')
    const attr = (doc, id, name) => doc.getElementById(id).getAttribute(name)
    canvas.setSvgOption('geometry_precision', 0)
    canvas.setSvgOption('transform_precision', 0)

    const exported = parse(canvas.svgCanvasToString(true))
    expect(attr(exported, 'part', 'width')).toBe('0')
    expect(attr(exported, 'part', 'transform')).toBe('translate(5 8)')
    expect(attr(exported, 'paint', 'gradientTransform')).toBe('matrix(0.123457 0 0 1 0.123457 0.987654)')
    expect(attr(exported, 'tile', 'patternTransform')).toBe('translate(0.123457 0.987654)')

    // Even if Save set the existing image embedding flag, implicit serialization
    // is not a request to quantize the source text/recovery copy.
    canvas.setSvgOption('apply', true)
    expect(canvas.svgCanvasToString()).toBe(before)
    const working = canvas.getSvgString()
    expect(working).toBe(before)
    expect(attr(parse(working), 'part', 'width')).toBe('0.125')
    expect(attr(parse(working), 'part', 'x')).toBe('10.123456')
    expect(attr(parse(working), 'part', 'transform')).toBe(transform)
    expect(attr(parse(working), 'paint', 'gradientTransform')).toBe(gradientTransform)
    expect(attr(parse(working), 'tile', 'patternTransform')).toBe(patternTransform)

    // Reapplying source (or recovering the serialized drawing) must not
    // collapse the thin rectangle even after an integer-precision export.
    expect(canvas.setSvgString(working, { resetDocument: true })).toBe(true)
    expect(canvas.getElement('part').getAttribute('width')).toBe('0.125')
  })

  it('keeps the geometry and transforms of SVG fragments at their usual precision', () => {
    const input = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="100">
      <rect id="part" x="10.123456" width="0.125" height="10"/>
    </svg>`
    expect(canvas.setSvgString(input, { resetDocument: true })).toBe(true)
    const part = canvas.getElement('part')
    part.setAttribute('transform', 'translate(5.123456 7.765432)')
    canvas.setSvgOption('round_digits', 6)
    const before = canvas.getSvgFragment([part])

    canvas.setSvgOption('geometry_precision', 0)
    canvas.setSvgOption('transform_precision', 0)
    canvas.setSvgOption('apply', true)
    const parsePart = svg => new DOMParser().parseFromString(svg, 'image/svg+xml').getElementById('part')
    const saved = parsePart(canvas.svgCanvasToString(true))
    expect(saved.getAttribute('width')).toBe('0')
    expect(saved.getAttribute('transform')).toBe('translate(5 8)')

    const fragment = canvas.getSvgFragment([part])
    expect(fragment).toBe(before)
    const exported = parsePart(fragment)
    expect(exported.getAttribute('width')).toBe('0.125')
    expect(exported.getAttribute('transform')).toBe('translate(5.123456 7.765432)')
  })

  it.each([
    ['M10 30 H10.4 H10.8 H11.2 H11.6 H12', 'm10,30l0,0l1,0l0,0l1,0l0,0'],
    ['M0.4 0.4 v0.4 c0.4 0.4 0.8 0.8 1.2 1.2 a2.4 3.6 12.4 0 1 0.8 0.8 z m0.8 0.8 L3 3',
      'm0,0l0,1c1,0 1,1 2,1a2,4 12 0 1 0,1zm1,1l2,2']
  ])('rounds path coordinates without losing the endpoint in %s', (source, expected) => {
    const input = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <g class="layer"><title>Art</title><path id="line" d="M0 0 L1 1" stroke="red" stroke-width="3" fill="none"/></g>
    </svg>`
    expect(canvas.setSvgString(input, { resetDocument: true })).toBe(true)
    const path = canvas.getElement('line')
    path.setAttribute('d', source)
    const before = canvas.getSvgString()

    canvas.setSvgOption('geometry_precision', 0)
    const saved = new DOMParser().parseFromString(canvas.svgCanvasToString(true), 'image/svg+xml')

    expect(saved.getElementById('line').getAttribute('d')).toBe(expected)
    expect(canvas.getSvgString()).toBe(before)
    expect(path.getAttribute('d')).toBe(source)
  })

  it('keeps an unsupported transform and XML-escapes attribute text', () => {
    canvas.setSvgString('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="100"><rect id="part" width="8" height="8"/></svg>', { resetDocument: true })
    const part = canvas.getElement('part')
    const unsupported = 'translate(1.23 4.56) unknown("literal & value")'
    part.setAttribute('transform', unsupported)
    canvas.setSvgOption('transform_precision', 1)
    const parsed = new DOMParser().parseFromString(canvas.svgCanvasToString(true), 'image/svg+xml')
    expect(parsed.getElementById('part').getAttribute('transform')).toBe(unsupported)
  })
})
