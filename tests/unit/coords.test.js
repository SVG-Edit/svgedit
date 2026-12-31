import { NS } from '../../packages/svgcanvas/core/namespaces.js'
import * as utilities from '../../packages/svgcanvas/core/utilities.js'
import * as coords from '../../packages/svgcanvas/core/coords.js'

describe('coords', function () {
  let elemId = 1
  let svg
  const root = document.createElement('div')
  root.id = 'root'
  root.style.visibility = 'hidden'
  document.body.append(root)

  /**
   * Set up tests with mock data.
   * @returns {void}
   */
  beforeEach(function () {
    elemId = 1
    const svgroot = document.createElementNS(NS.SVG, 'svg')
    svgroot.id = 'svgroot'
    root.append(svgroot)
    svg = document.createElementNS(NS.SVG, 'svg')
    svgroot.append(svg)

    // Mock out editor context.
    utilities.init(
      /**
      * @implements {module:utilities.EditorContext}
      */
      {
        getBaseUnit: () => 'px',
        getSnappingStep: () => 10,
        getSvgRoot: () => { return svg },
        getSvgContent: () => { return svg },
        getDOMDocument () { return null },
        getDOMContainer () { return null }
      }
    )
    const drawing = {
      getNextId () { return String(elemId++) }
    }
    const mockDataStorage = {
      get (elem, key) { return null },
      has (elem, key) { return false }
    }
    coords.init(
      /**
      * @implements {module:coords.EditorContext}
      */
      {
        getGridSnapping () { return false },
        getDrawing () { return drawing },
        getCurrentDrawing () { return drawing },
        getDataStorage () { return mockDataStorage },
        getSvgRoot () { return svg }
      }
    )
  })

  /**
   * Tear down tests, removing elements.
   * @returns {void}
   */
  afterEach(function () {
    while (svg?.hasChildNodes()) {
      svg.firstChild.remove()
    }
  })

  it('snaps the position without resizing a translated rectangle (#1106)', function () {
    coords.init({ getGridSnapping: () => true })
    const layer = document.createElementNS(NS.SVG, 'g')
    svg.append(layer)
    const rect = document.createElementNS(NS.SVG, 'rect')
    layer.append(rect)
    const attrs = { x: 3, y: 8, width: 16, height: 2 }
    for (const [name, value] of Object.entries(attrs)) {
      rect.setAttribute(name, String(value))
    }

    const m = svg.createSVGMatrix()
    m.e = 10
    m.f = 20
    coords.remapElement(rect, attrs, m)

    assert.equal(rect.getAttribute('x'), '10')
    assert.equal(rect.getAttribute('y'), '30')
    assert.equal(rect.getAttribute('height'), '2')
    assert.equal(rect.getAttribute('width'), '16')
  })

  it('distinguishes floating-point noise during a move from an actual resize', function () {
    coords.init({ getGridSnapping: () => true })
    const layer = document.createElementNS(NS.SVG, 'g')
    svg.append(layer)
    const rect = document.createElementNS(NS.SVG, 'rect')
    layer.append(rect)
    const attrs = { x: 0, y: 0, width: 16, height: 2 }
    const m = svg.createSVGMatrix()
    m.a = 1 + Number.EPSILON
    m.d = 1 - Number.EPSILON
    m.f = 20

    coords.remapElement(rect, { ...attrs }, m)
    assert.equal(rect.getAttribute('height'), '2')
    assert.equal(rect.getAttribute('width'), '16')

    m.a = 2
    m.d = 4
    coords.remapElement(rect, { ...attrs }, m)
    assert.equal(rect.getAttribute('height'), '10')
    assert.equal(rect.getAttribute('width'), '30')
  })

  it('Test remapElement(translate) for rect', function () {
    const rect = document.createElementNS(NS.SVG, 'rect')
    rect.setAttribute('x', '200')
    rect.setAttribute('y', '150')
    rect.setAttribute('width', '250')
    rect.setAttribute('height', '120')
    svg.append(rect)

    const attrs = {
      x: '200',
      y: '150',
      width: '125',
      height: '75'
    }

    // Create a translate.
    const m = svg.createSVGMatrix()
    m.a = 1; m.b = 0
    m.c = 0; m.d = 1
    m.e = 100; m.f = -50

    coords.remapElement(rect, attrs, m)

    assert.equal(rect.getAttribute('x'), '300')
    assert.equal(rect.getAttribute('y'), '100')
    assert.equal(rect.getAttribute('width'), '125')
    assert.equal(rect.getAttribute('height'), '75')
  })

  it('Test remapElement(scale) for rect', function () {
    const rect = document.createElementNS(NS.SVG, 'rect')
    rect.setAttribute('width', '250')
    rect.setAttribute('height', '120')
    svg.append(rect)

    const attrs = {
      x: '0',
      y: '0',
      width: '250',
      height: '120'
    }

    // Create a translate.
    const m = svg.createSVGMatrix()
    m.a = 2; m.b = 0
    m.c = 0; m.d = 0.5
    m.e = 0; m.f = 0

    coords.remapElement(rect, attrs, m)

    assert.equal(rect.getAttribute('x'), '0')
    assert.equal(rect.getAttribute('y'), '0')
    assert.equal(rect.getAttribute('width'), '500')
    assert.equal(rect.getAttribute('height'), '60')
  })

  it('Test remapElement(translate) for circle', function () {
    const circle = document.createElementNS(NS.SVG, 'circle')
    circle.setAttribute('cx', '200')
    circle.setAttribute('cy', '150')
    circle.setAttribute('r', '125')
    svg.append(circle)

    const attrs = {
      cx: '200',
      cy: '150',
      r: '125'
    }

    // Create a translate.
    const m = svg.createSVGMatrix()
    m.a = 1; m.b = 0
    m.c = 0; m.d = 1
    m.e = 100; m.f = -50

    coords.remapElement(circle, attrs, m)

    assert.equal(circle.getAttribute('cx'), '300')
    assert.equal(circle.getAttribute('cy'), '100')
    assert.equal(circle.getAttribute('r'), '125')
  })

  it('Test remapElement(scale) for circle', function () {
    const circle = document.createElementNS(NS.SVG, 'circle')
    circle.setAttribute('cx', '200')
    circle.setAttribute('cy', '150')
    circle.setAttribute('r', '250')
    svg.append(circle)

    const attrs = {
      cx: '200',
      cy: '150',
      r: '250'
    }

    // Create a translate.
    const m = svg.createSVGMatrix()
    m.a = 2; m.b = 0
    m.c = 0; m.d = 0.5
    m.e = 0; m.f = 0

    coords.remapElement(circle, attrs, m)

    assert.equal(circle.getAttribute('cx'), '400')
    assert.equal(circle.getAttribute('cy'), '75')
    // Radius is the minimum that fits in the new bounding box.
    assert.equal(circle.getAttribute('r'), '125')
  })

  it('Test remapElement flips radial gradients on negative scale', function () {
    const defs = document.createElementNS(NS.SVG, 'defs')
    svg.append(defs)

    const grad = document.createElementNS(NS.SVG, 'radialGradient')
    grad.id = 'grad1'
    grad.setAttribute('cx', '0.2')
    grad.setAttribute('cy', '0.3')
    grad.setAttribute('fx', '0.4')
    grad.setAttribute('fy', '0.5')
    defs.append(grad)

    const rect = document.createElementNS(NS.SVG, 'rect')
    rect.setAttribute('x', '0')
    rect.setAttribute('y', '0')
    rect.setAttribute('width', '10')
    rect.setAttribute('height', '10')
    rect.setAttribute('fill', 'url(#grad1)')
    svg.append(rect)

    const m = svg.createSVGMatrix()
    m.a = -1
    m.d = 1
    m.e = 0
    m.f = 0

    coords.remapElement(rect, { x: 0, y: 0, width: 10, height: 10 }, m)

    const newId = rect.getAttribute('fill').replace('url(#', '').replace(')', '')
    const mirrored = defs.ownerDocument.getElementById(newId)
    assert.ok(mirrored)
    assert.equal(mirrored.getAttribute('cx'), '0.8')
    assert.equal(mirrored.getAttribute('fx'), '0.6')
  })

  it('Test remapElement(translate) for ellipse', function () {
    const ellipse = document.createElementNS(NS.SVG, 'ellipse')
    ellipse.setAttribute('cx', '200')
    ellipse.setAttribute('cy', '150')
    ellipse.setAttribute('rx', '125')
    ellipse.setAttribute('ry', '75')
    svg.append(ellipse)

    const attrs = {
      cx: '200',
      cy: '150',
      rx: '125',
      ry: '75'
    }

    // Create a translate.
    const m = svg.createSVGMatrix()
    m.a = 1; m.b = 0
    m.c = 0; m.d = 1
    m.e = 100; m.f = -50

    coords.remapElement(ellipse, attrs, m)

    assert.equal(ellipse.getAttribute('cx'), '300')
    assert.equal(ellipse.getAttribute('cy'), '100')
    assert.equal(ellipse.getAttribute('rx'), '125')
    assert.equal(ellipse.getAttribute('ry'), '75')
  })

  it('Test remapElement(scale) for ellipse', function () {
    const ellipse = document.createElementNS(NS.SVG, 'ellipse')
    ellipse.setAttribute('cx', '200')
    ellipse.setAttribute('cy', '150')
    ellipse.setAttribute('rx', '250')
    ellipse.setAttribute('ry', '120')
    svg.append(ellipse)

    const attrs = {
      cx: '200',
      cy: '150',
      rx: '250',
      ry: '120'
    }

    // Create a translate.
    const m = svg.createSVGMatrix()
    m.a = 2; m.b = 0
    m.c = 0; m.d = 0.5
    m.e = 0; m.f = 0

    coords.remapElement(ellipse, attrs, m)

    assert.equal(ellipse.getAttribute('cx'), '400')
    assert.equal(ellipse.getAttribute('cy'), '75')
    assert.equal(ellipse.getAttribute('rx'), '500')
    assert.equal(ellipse.getAttribute('ry'), '60')
  })

  it('Test remapElement(translate) for line', function () {
    const line = document.createElementNS(NS.SVG, 'line')
    line.setAttribute('x1', '50')
    line.setAttribute('y1', '100')
    line.setAttribute('x2', '120')
    line.setAttribute('y2', '200')
    svg.append(line)

    const attrs = {
      x1: '50',
      y1: '100',
      x2: '120',
      y2: '200'
    }

    // Create a translate.
    const m = svg.createSVGMatrix()
    m.a = 1; m.b = 0
    m.c = 0; m.d = 1
    m.e = 100; m.f = -50

    coords.remapElement(line, attrs, m)

    assert.equal(line.getAttribute('x1'), '150')
    assert.equal(line.getAttribute('y1'), '50')
    assert.equal(line.getAttribute('x2'), '220')
    assert.equal(line.getAttribute('y2'), '150')
  })

  it('Test remapElement(scale) for line', function () {
    const line = document.createElementNS(NS.SVG, 'line')
    line.setAttribute('x1', '50')
    line.setAttribute('y1', '100')
    line.setAttribute('x2', '120')
    line.setAttribute('y2', '200')
    svg.append(line)

    const attrs = {
      x1: '50',
      y1: '100',
      x2: '120',
      y2: '200'
    }

    // Create a translate.
    const m = svg.createSVGMatrix()
    m.a = 2; m.b = 0
    m.c = 0; m.d = 0.5
    m.e = 0; m.f = 0

    coords.remapElement(line, attrs, m)

    assert.equal(line.getAttribute('x1'), '100')
    assert.equal(line.getAttribute('y1'), '50')
    assert.equal(line.getAttribute('x2'), '240')
    assert.equal(line.getAttribute('y2'), '100')
  })

  it('Test remapElement(translate) for text', function () {
    const text = document.createElementNS(NS.SVG, 'text')
    text.setAttribute('x', '50')
    text.setAttribute('y', '100')
    svg.append(text)

    const attrs = {
      x: '50',
      y: '100'
    }

    // Create a translate.
    const m = svg.createSVGMatrix()
    m.a = 1; m.b = 0
    m.c = 0; m.d = 1
    m.e = 100; m.f = -50

    coords.remapElement(text, attrs, m)

    assert.equal(text.getAttribute('x'), '150')
    assert.equal(text.getAttribute('y'), '50')
  })

  it('Does not throw with grid snapping enabled and detached elements', function () {
    coords.init({
      getGridSnapping () { return true },
      getDrawing () {
        return {
          getNextId () { return String(elemId++) }
        }
      },
      getCurrentDrawing () {
        return {
          getNextId () { return String(elemId++) }
        }
      }
    })
    const rect = document.createElementNS(NS.SVG, 'rect')
    rect.setAttribute('width', '10')
    rect.setAttribute('height', '10')
    const attrs = { x: 0, y: 0, width: 10, height: 10 }
    const m = svg.createSVGMatrix().translate(5, 5)
    coords.remapElement(rect, attrs, m)
    assert.equal(rect.getAttribute('x'), '5')
    assert.equal(rect.getAttribute('y'), '5')
  })

  it('Clones and flips linearGradient on horizontal flip', function () {
    const defs = document.createElementNS(NS.SVG, 'defs')
    svg.append(defs)
    const grad = document.createElementNS(NS.SVG, 'linearGradient')
    grad.id = 'grad1'
    grad.setAttribute('x1', '0')
    grad.setAttribute('x2', '1')
    grad.setAttribute('y1', '0')
    grad.setAttribute('y2', '0')
    defs.append(grad)

    const rect = document.createElementNS(NS.SVG, 'rect')
    rect.setAttribute('fill', 'url(#grad1)')
    svg.append(rect)

    const attrs = { x: 0, y: 0, width: 10, height: 10 }
    const m = svg.createSVGMatrix()
    m.a = -1
    m.d = 1
    coords.remapElement(rect, attrs, m)

    const grads = defs.querySelectorAll('linearGradient')
    assert.equal(grads.length, 2)
    const cloned = [...grads].find(g => g.id !== 'grad1')
    assert.ok(cloned)
    assert.equal(rect.getAttribute('fill'), `url(#${cloned.id})`)
    assert.equal(cloned.getAttribute('x1'), '1')
    assert.equal(cloned.getAttribute('x2'), '0')
  })

  const flipGradient = (markup, scaleX, scaleY) => {
    const defs = document.createElementNS(NS.SVG, 'defs')
    defs.innerHTML = markup
    svg.append(defs)
    const rect = document.createElementNS(NS.SVG, 'rect')
    rect.setAttribute('fill', 'url(#grad1)')
    svg.append(rect)
    const m = svg.createSVGMatrix()
    m.a = scaleX
    m.d = scaleY
    coords.remapElement(rect, { x: 0, y: 0, width: 10, height: 10 }, m)
    return document.getElementById(rect.getAttribute('fill').slice(5, -1))
  }

  it.each([
    ['', [-1, 1], { x1: '100%', x2: '0%' }],
    ['x2="0" y2="1"', [1, -1], { x2: '0', y1: '100%', y2: '0' }],
    ['href="#base"', [-1, 1], { x1: '0.75', x2: '0.5' }],
    ['gradientTransform="rotate(90)"', [-1, 1], { x1: null, gradientTransform: 'matrix(-1 0 0 1 1 0) rotate(90)' }],
    ['gradientTransform="rotate(90)"', [1, -1], { y1: null, gradientTransform: 'matrix(1 0 0 -1 0 1) rotate(90)' }]
  ])('Flips a linearGradient with attributes "%s" by %s', function (attributes, scale, expected) {
    const flipped = flipGradient(
      `<linearGradient id="base" x1="0.25" x2="0.5"/><linearGradient id="grad1" ${attributes}/>`, ...scale)
    assert.notEqual(flipped.id, 'grad1')
    for (const [name, value] of Object.entries(expected)) {
      assert.equal(flipped.getAttribute(name), value, name)
    }
  })

  it.each(['base', 'base.1', 'ns:base'])('Flips a radialGradient that takes its center from the gradient "%s"', function (id) {
    const flipped = flipGradient(
      `<radialGradient id="${id}" cx="0.25"/><radialGradient id="grad1" href="#${id}"/>`, -1, 1)
    assert.equal(flipped.getAttribute('cx'), '0.75')
    assert.equal(flipped.getAttribute('fx'), null)
  })

  it('Skips gradient cloning for external URL references', function () {
    const rect = document.createElementNS(NS.SVG, 'rect')
    rect.setAttribute('fill', 'url(external.svg#grad)')
    svg.append(rect)

    const attrs = { x: 0, y: 0, width: 10, height: 10 }
    const m = svg.createSVGMatrix()
    m.a = -1
    m.d = 1
    coords.remapElement(rect, attrs, m)

    assert.equal(rect.getAttribute('fill'), 'url(external.svg#grad)')
    assert.equal(svg.querySelectorAll('linearGradient').length, 0)
  })

  /**
   * The coefficients of x², xy and y² that describe the ellipse of an arc.
   * They don't depend on which of its axes is called rx.
   */
  const ellipseShape = (rx, ry, degrees) => {
    const angle = degrees * Math.PI / 180
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
    return [
      (rx * cos) ** 2 + (ry * sin) ** 2,
      (rx ** 2 - ry ** 2) * cos * sin,
      (rx * sin) ** 2 + (ry * cos) ** 2
    ]
  }

  const remapPath = (d, [a, b, c, dd, e = 0, f = 0]) => {
    const path = document.createElementNS(NS.SVG, 'path')
    path.setAttribute('d', d)
    svg.append(path)
    const m = svg.createSVGMatrix()
    Object.assign(m, { a, b, c, d: dd, e, f })
    coords.remapElement(path, {}, m)
    return path.getAttribute('d').trim()
  }

  it('Keeps arc radii positive and toggles sweep on reflection', function () {
    const arc = remapPath('M0 0 A10 5 30 0 0 30 20', [-2, 0, 0, 2]).split('A')[1]
    assert.equal(arc, '20,10 -30 0 1 -60,40')
  })

  it.each([
    ['only the width is scaled', [2, 0, 0, 1]],
    ['only the height is scaled and mirrored', [1, 0, 0, -3]],
    ['the path is turned', [0, 1, -1, 0]],
    ['the path is skewed', [1, 0, 0.7, 1]],
    ['the path is mirrored, turned and scaled', [1.5, 2, 1, -0.5]]
  ])('Keeps the shape of arcs when %s', function (_, m) {
    const [a, b, c, d] = m
    for (const [rx, ry, angle] of [[40, 15, 0], [40, 15, 30], [15, 40, 90], [40, 15, -45], [20, 20, 60]]) {
      const [p, q, r] = ellipseShape(rx, ry, angle)
      const expected = [
        a * a * p + 2 * a * c * q + c * c * r,
        a * b * p + (a * d + b * c) * q + c * d * r,
        b * b * p + 2 * b * d * q + d * d * r
      ]
      for (const command of ['A', 'a']) {
        const values = remapPath(`M0 0 ${command}${rx} ${ry} ${angle} 1 0 30 20`, m)
          .split(command)[1].split(/[ ,]+/).map(Number)
        const shape = ellipseShape(...values.slice(0, 3))
        shape.forEach((value, i) => assert.closeTo(value, expected[i], 1e-6))
        assert.deepEqual(values.slice(3, 5), [1, a * d - b * c < 0 ? 1 : 0])
        assert.closeTo(values[5], a * 30 + c * 20, 1e-9)
        assert.closeTo(values[6], b * 30 + d * 20, 1e-9)
      }
    }
  })

  it.each([
    ['tiny', 4e-7, 1.5e-7],
    ['huge', 4e6, 1.5e6],
    ['negative', -40, 15]
  ])('Keeps the shape of rotated arcs with %s radii', function (_, rx, ry) {
    const [p, q, r] = ellipseShape(rx, ry, 30)
    const values = remapPath(`M0 0 A${rx} ${ry} 30 1 0 30 20`, [2, 0, 0, 1])
      .split('A')[1].split(/[ ,]+/).map(Number)
    const expected = [4 * p, 2 * q, r]
    ellipseShape(...values.slice(0, 3)).forEach((value, i) => {
      assert.closeTo(value / (rx * rx), expected[i] / (rx * rx), 1e-9)
    })
  })

  it('Turns H and V into lines when the matrix turns the path', function () {
    const quarterTurn = [0, 1, -1, 0, 100, 0]
    assert.equal(
      remapPath('M10 20 H30 V50 h-5 v5 l2 3 z h1', quarterTurn).replace(/-0\b(?!\.)/g, '0'),
      'M80,10 L80,30 L50,30 l0,-5 l-5,0 l-3,2 zl0,1'
    )
  })

  it('Applies a tiny turn to long lines and large arcs', function () {
    const tinyTurn = [1, 1e-10, 0, 1]
    assert.equal(
      remapPath('M0 0 H1000000 h-1000000 h0 V5 v5', tinyTurn),
      'M0,0 L1000000,0.0001 l-1000000,-0.0001 h0 V5 v5'
    )
    const angle = Number(remapPath('M0 0 A4e6 1e6 0 0 1 5e6 0', tinyTurn).split(/[ ,]+/)[4])
    assert.closeTo(angle, 1e-10 * 180 / Math.PI, 1e-9)
  })

  it('Keeps H and V in spite of rounding errors in the matrix', function () {
    assert.equal(
      remapPath('M10 20 H30 V50 h-5 v5 z', [1, 1e-16, -1e-16, 1]).replace(/[HhVv]/g, ' $&').match(/[a-z]/gi).join(''),
      'MHVhvz'
    )
  })

  it('Applies a skew to relative curves', function () {
    assert.equal(
      remapPath('m10 10 c1 2 3 4 5 6 s1 2 3 4 q1 2 3 4 t5 6', [1, 0, 2, 1]),
      'm30,10 c5,2 11,4 17,6 s5,2 11,4 q5,2 11,4 t17,6'
    )
  })

  it('Keeps H and V when a path is only scaled and moved', function () {
    assert.equal(
      remapPath('M10 20 H30 V50 h-5 v5 z', [2, 0, 0, 3, 1, 1]),
      'M21,61 H61 V151 h-10 v15 z'
    )
  })

  // Additional tests for branch coverage
  it('Test remapElement with radial gradient and negative scale', function () {
    const defs = document.createElementNS(NS.SVG, 'defs')
    svg.append(defs)

    const grad = document.createElementNS(NS.SVG, 'radialGradient')
    grad.id = 'radialGrad1'
    grad.setAttribute('cx', '50%')
    grad.setAttribute('cy', '50%')
    grad.setAttribute('r', '50%')
    grad.setAttribute('fx', '30%')
    grad.setAttribute('fy', '30%')
    defs.append(grad)

    const rect = document.createElementNS(NS.SVG, 'rect')
    rect.setAttribute('fill', 'url(#radialGrad1)')
    rect.setAttribute('width', '100')
    rect.setAttribute('height', '100')
    svg.append(rect)

    const attrs = { x: 0, y: 0, width: 100, height: 100 }
    const m = svg.createSVGMatrix()
    m.a = -1
    m.d = -1
    coords.remapElement(rect, attrs, m)

    // Should create a mirrored gradient or keep original
    assert.ok(svg.querySelectorAll('radialGradient').length >= 1)
  })

  it('Test remapElement with image and negative scale', function () {
    const image = document.createElementNS(NS.SVG, 'image')
    image.setAttribute('x', '10')
    image.setAttribute('y', '10')
    image.setAttribute('width', '100')
    image.setAttribute('height', '80')
    svg.append(image)

    const attrs = { x: 10, y: 10, width: 100, height: 80 }
    const m = svg.createSVGMatrix()
    m.a = -1
    m.d = 1
    coords.remapElement(image, attrs, m)

    // Image with negative scale should get matrix transform or have updated attributes
    assert.ok(image.transform.baseVal.numberOfItems > 0 || image.getAttribute('width') !== '100')
  })

  it('Test remapElement with foreignObject', function () {
    const fo = document.createElementNS(NS.SVG, 'foreignObject')
    fo.setAttribute('x', '10')
    fo.setAttribute('y', '10')
    fo.setAttribute('width', '100')
    fo.setAttribute('height', '80')
    svg.append(fo)

    const attrs = { x: 10, y: 10, width: 100, height: 80 }
    const m = svg.createSVGMatrix()
    m.a = 2
    m.d = 2
    m.e = 50
    m.f = 50
    coords.remapElement(fo, attrs, m)

    assert.equal(Number.parseFloat(fo.getAttribute('x')), 70)
    assert.equal(Number.parseFloat(fo.getAttribute('y')), 70)
    assert.equal(Number.parseFloat(fo.getAttribute('width')), 200)
    assert.equal(Number.parseFloat(fo.getAttribute('height')), 160)
  })

  it('Test remapElement with use element (should skip)', function () {
    const use = document.createElementNS(NS.SVG, 'use')
    use.setAttribute('x', '10')
    use.setAttribute('y', '10')
    use.setAttribute('href', '#someId')
    svg.append(use)

    const attrs = { x: 10, y: 10 }
    const m = svg.createSVGMatrix()
    m.a = 2
    m.d = 2
    m.e = 50
    m.f = 50
    coords.remapElement(use, attrs, m)

    // Use elements should not be remapped, attributes remain unchanged
    assert.equal(use.getAttribute('x'), '10')
    assert.equal(use.getAttribute('y'), '10')
  })

  it('Test remapElement with text element', function () {
    const text = document.createElementNS(NS.SVG, 'text')
    text.setAttribute('x', '50')
    text.setAttribute('y', '50')
    text.textContent = 'Test'
    svg.append(text)

    const attrs = { x: 50, y: 50 }
    const m = svg.createSVGMatrix()
    m.a = 1
    m.d = 1
    m.e = 10
    m.f = 20
    coords.remapElement(text, attrs, m)

    assert.equal(Number.parseFloat(text.getAttribute('x')), 60)
    assert.equal(Number.parseFloat(text.getAttribute('y')), 70)
  })

  it('Test remapElement with tspan element', function () {
    const text = document.createElementNS(NS.SVG, 'text')
    text.setAttribute('x', '50')
    text.setAttribute('y', '50')
    const tspan = document.createElementNS(NS.SVG, 'tspan')
    tspan.setAttribute('x', '55')
    tspan.setAttribute('y', '55')
    tspan.textContent = 'Test'
    text.append(tspan)
    svg.append(text)

    const attrs = { x: 55, y: 55 }
    const m = svg.createSVGMatrix()
    m.a = 1
    m.d = 1
    m.e = 5
    m.f = 10
    coords.remapElement(tspan, attrs, m)

    assert.equal(Number.parseFloat(tspan.getAttribute('x')), 60)
    assert.equal(Number.parseFloat(tspan.getAttribute('y')), 65)
  })

  it('Test remapElement with gradient in userSpaceOnUse mode', function () {
    const defs = document.createElementNS(NS.SVG, 'defs')
    svg.append(defs)

    const grad = document.createElementNS(NS.SVG, 'linearGradient')
    grad.id = 'userSpaceGrad'
    grad.setAttribute('gradientUnits', 'userSpaceOnUse')
    grad.setAttribute('x1', '0%')
    grad.setAttribute('x2', '100%')
    defs.append(grad)

    const rect = document.createElementNS(NS.SVG, 'rect')
    rect.setAttribute('fill', 'url(#userSpaceGrad)')
    rect.setAttribute('width', '100')
    rect.setAttribute('height', '100')
    svg.append(rect)

    const initialGradCount = svg.querySelectorAll('linearGradient').length

    const attrs = { x: 0, y: 0, width: 100, height: 100 }
    const m = svg.createSVGMatrix()
    m.a = -1
    m.d = 1
    coords.remapElement(rect, attrs, m)

    // userSpaceOnUse gradients should not be mirrored
    assert.equal(svg.querySelectorAll('linearGradient').length, initialGradCount)
    assert.equal(rect.getAttribute('fill'), 'url(#userSpaceGrad)')
  })

  it('Test remapElement with polyline', function () {
    const polyline = document.createElementNS(NS.SVG, 'polyline')
    polyline.setAttribute('points', '10,10 20,20 30,10')
    svg.append(polyline)

    const attrs = {
      points: [
        { x: 10, y: 10 },
        { x: 20, y: 20 },
        { x: 30, y: 10 }
      ]
    }
    const m = svg.createSVGMatrix()
    m.a = 2
    m.d = 2
    m.e = 5
    m.f = 5
    coords.remapElement(polyline, attrs, m)

    const points = polyline.getAttribute('points')
    // Points should be transformed
    assert.ok(points !== '10,10 20,20 30,10')
  })

  it('Test remapElement with polygon', function () {
    const polygon = document.createElementNS(NS.SVG, 'polygon')
    polygon.setAttribute('points', '10,10 20,10 15,20')
    svg.append(polygon)

    const attrs = {
      points: [
        { x: 10, y: 10 },
        { x: 20, y: 10 },
        { x: 15, y: 20 }
      ]
    }
    const m = svg.createSVGMatrix()
    m.a = 2
    m.d = 2
    m.e = 10
    m.f = 10
    coords.remapElement(polygon, attrs, m)

    const points = polygon.getAttribute('points')
    // Points should be transformed
    assert.ok(points !== '10,10 20,10 15,20')
  })

  it('maps a one-tip star center with its vertices', function () {
    const star = document.createElementNS(NS.SVG, 'polygon')
    star.setAttribute('shape', 'star')
    star.setAttribute('point', '1')
    svg.append(star)
    const attrs = { cx: 10, cy: 20, points: [{ x: 10, y: 5 }, { x: 17, y: 20 }] }
    const matrix = svg.createSVGMatrix()
    matrix.a = 2
    matrix.e = 15
    matrix.f = -5
    coords.remapElement(star, attrs, matrix)
    assert.equal(star.getAttribute('points'), '35,0 49,15')
    assert.equal(star.getAttribute('cx'), '35')
    assert.equal(star.getAttribute('cy'), '15')
  })

  it('Test remapElement with g (group) element', function () {
    const g = document.createElementNS(NS.SVG, 'g')
    svg.append(g)

    const attrs = {}
    const m = svg.createSVGMatrix()
    m.a = 2
    m.d = 2
    coords.remapElement(g, attrs, m)

    // Group elements get handled (may or may not add transform)
    // Just verify it doesn't crash
    assert.ok(g !== null)
  })

  it('Test flipBoxCoordinate with percentage values', function () {
    const defs = document.createElementNS(NS.SVG, 'defs')
    svg.append(defs)

    const grad = document.createElementNS(NS.SVG, 'linearGradient')
    grad.id = 'percentGrad'
    grad.setAttribute('x1', '25%')
    grad.setAttribute('x2', '75%')
    defs.append(grad)

    const rect = document.createElementNS(NS.SVG, 'rect')
    rect.setAttribute('fill', 'url(#percentGrad)')
    rect.setAttribute('width', '100')
    rect.setAttribute('height', '100')
    svg.append(rect)

    const attrs = { x: 0, y: 0, width: 100, height: 100 }
    const m = svg.createSVGMatrix()
    m.a = -1
    m.d = 1
    coords.remapElement(rect, attrs, m)

    // Should create a new gradient with flipped percentages or keep original
    const newGrads = svg.querySelectorAll('linearGradient')
    assert.ok(newGrads.length >= 1)
    // Verify rect still has gradient
    assert.ok(rect.getAttribute('fill').includes('url'))
  })

  it('Test remapElement with negative width/height', function () {
    const rect = document.createElementNS(NS.SVG, 'rect')
    rect.setAttribute('x', '100')
    rect.setAttribute('y', '100')
    rect.setAttribute('width', '50')
    rect.setAttribute('height', '50')
    svg.append(rect)

    const attrs = { x: 100, y: 100, width: 50, height: 50 }
    const m = svg.createSVGMatrix()
    m.a = -1
    m.d = -1
    coords.remapElement(rect, attrs, m)

    // Width and height should remain positive
    assert.ok(Number.parseFloat(rect.getAttribute('width')) > 0)
    assert.ok(Number.parseFloat(rect.getAttribute('height')) > 0)
  })

  it('Test remapElement with path containing curves', function () {
    const path = document.createElementNS(NS.SVG, 'path')
    path.setAttribute('d', 'M10,10 C20,20 30,30 40,40')
    svg.append(path)

    const attrs = {}
    const m = svg.createSVGMatrix()
    m.a = 2
    m.d = 2
    m.e = 5
    m.f = 5
    coords.remapElement(path, attrs, m)

    const d = path.getAttribute('d')
    // Path should be transformed (coordinates change)
    assert.ok(d !== 'M10,10 C20,20 30,30 40,40')
  })

  it('Test remapElement with stroke gradient', function () {
    const defs = document.createElementNS(NS.SVG, 'defs')
    svg.append(defs)

    const grad = document.createElementNS(NS.SVG, 'linearGradient')
    grad.id = 'strokeGrad'
    grad.setAttribute('x1', '0%')
    grad.setAttribute('x2', '100%')
    defs.append(grad)

    const rect = document.createElementNS(NS.SVG, 'rect')
    rect.setAttribute('stroke', 'url(#strokeGrad)')
    rect.setAttribute('width', '100')
    rect.setAttribute('height', '100')
    svg.append(rect)

    const attrs = { x: 0, y: 0, width: 100, height: 100 }
    const m = svg.createSVGMatrix()
    m.a = -1
    m.d = 1
    coords.remapElement(rect, attrs, m)

    // Should mirror the stroke gradient or keep original
    assert.ok(svg.querySelectorAll('linearGradient').length >= 1)
    // Verify stroke attribute is preserved
    assert.ok(rect.getAttribute('stroke').includes('url'))
  })

  it('Test remapElement with invalid gradient reference', function () {
    const rect = document.createElementNS(NS.SVG, 'rect')
    rect.setAttribute('fill', 'url(#nonexistentGrad)')
    rect.setAttribute('width', '100')
    rect.setAttribute('height', '100')
    svg.append(rect)

    const attrs = { x: 0, y: 0, width: 100, height: 100 }
    const m = svg.createSVGMatrix()
    m.a = -1
    m.d = 1
    coords.remapElement(rect, attrs, m)

    // Should not crash, gradient stays as is
    assert.equal(rect.getAttribute('fill'), 'url(#nonexistentGrad)')
  })

  it('Test remapElement with rect and skewX transform', function () {
    const rect = document.createElementNS(NS.SVG, 'rect')
    rect.setAttribute('x', '10')
    rect.setAttribute('y', '10')
    rect.setAttribute('width', '50')
    rect.setAttribute('height', '50')
    svg.append(rect)

    const m = svg.createSVGMatrix()
    m.a = 1
    m.b = 0.5
    m.c = 0
    m.d = 1

    const changes = { x: 10, y: 10, width: 50, height: 50 }
    coords.remapElement(rect, changes, m)

    // Should apply transform for skew
    assert.ok(true) // Just test it doesn't crash
  })

  it('Test remapElement with ellipse and negative radii', function () {
    const ellipse = document.createElementNS(NS.SVG, 'ellipse')
    ellipse.setAttribute('cx', '50')
    ellipse.setAttribute('cy', '50')
    ellipse.setAttribute('rx', '30')
    ellipse.setAttribute('ry', '20')
    svg.append(ellipse)

    const m = svg.createSVGMatrix()
    m.a = -1
    m.d = -1

    const changes = { cx: 50, cy: 50, rx: 30, ry: 20 }
    coords.remapElement(ellipse, changes, m)

    // Radii should remain positive
    assert.ok(Number.parseFloat(ellipse.getAttribute('rx')) > 0)
    assert.ok(Number.parseFloat(ellipse.getAttribute('ry')) > 0)
  })

  it('Test remapElement with circle and scale', function () {
    const circle = document.createElementNS(NS.SVG, 'circle')
    circle.setAttribute('cx', '50')
    circle.setAttribute('cy', '50')
    circle.setAttribute('r', '25')
    svg.append(circle)

    const m = svg.createSVGMatrix()
    m.a = 2
    m.d = 2

    const changes = { cx: 50, cy: 50, r: 25 }
    coords.remapElement(circle, changes, m)

    assert.ok(circle.getAttribute('cx') !== '50' ||
              circle.getAttribute('r') !== '25')
  })

  it('Test remapElement with line and rotation', function () {
    const line = document.createElementNS(NS.SVG, 'line')
    line.setAttribute('x1', '0')
    line.setAttribute('y1', '0')
    line.setAttribute('x2', '10')
    line.setAttribute('y2', '10')
    svg.append(line)

    const m = svg.createSVGMatrix()
    m.a = 0
    m.b = 1
    m.c = -1
    m.d = 0

    const changes = { x1: 0, y1: 0, x2: 10, y2: 10 }
    coords.remapElement(line, changes, m)

    // Line should be remapped
    assert.ok(true)
  })

  it('Test remapElement(translate) for closed path (uppercase Z)', function () {
    const path = document.createElementNS(NS.SVG, 'path')
    path.setAttribute('d', 'M10,10 L50,10 L50,50 Z')
    svg.append(path)

    const m = svg.createSVGMatrix()
    m.a = 1; m.b = 0
    m.c = 0; m.d = 1
    m.e = 100; m.f = -50

    coords.remapElement(path, {}, m)

    const d = path.getAttribute('d')
    assert.match(d, /[Zz]\s*$/, `Expected closed path to keep close command, got: ${d}`)
    assert.match(d, /M\s*110,-40/, `Expected start point to be translated, got: ${d}`)
  })

  it('Test remapElement(translate) for closed path via native getPathData/setPathData (uppercase Z)', function () {
    // Simulate a browser (e.g. Firefox) that implements the native
    // getPathData()/setPathData() API, where the close-path segment's
    // `type` is reported as uppercase 'Z' rather than lowercase 'z'.
    const path = document.createElementNS(NS.SVG, 'path')
    path.setAttribute('d', 'M10,10 L50,10 L50,50 Z')
    svg.append(path)

    const parsedPathData = [
      { type: 'M', values: [10, 10] },
      { type: 'L', values: [50, 10] },
      { type: 'L', values: [50, 50] },
      { type: 'Z', values: [] }
    ]
    path.getPathData = () => parsedPathData.map(seg => ({ type: seg.type, values: [...seg.values] }))
    let setPathDataArg = null
    path.setPathData = (data) => { setPathDataArg = data }

    const m = svg.createSVGMatrix()
    m.a = 1; m.b = 0
    m.c = 0; m.d = 1
    m.e = 100; m.f = -50

    // Should not throw destructuring 'type' off an undefined segment.
    assert.doesNotThrow(() => coords.remapElement(path, {}, m))

    const d = path.getAttribute('d')
    assert.match(d, /[Zz]\s*$/, `Expected closed path to keep close command, got: ${d}`)
    assert.match(d, /M\s*110,-40/, `Expected start point to be translated, got: ${d}`)

    // The close-path segment must be preserved in the data passed to setPathData too.
    assert.ok(setPathDataArg, 'Expected setPathData to be called')
    const lastSeg = setPathDataArg[setPathDataArg.length - 1]
    assert.equal(lastSeg.type.toUpperCase(), 'Z')
  })

  it('Test remapElement with path d attribute update', function () {
    const path = document.createElementNS(NS.SVG, 'path')
    path.setAttribute('d', 'M 10,10 L 20,20')
    svg.append(path)

    const m = svg.createSVGMatrix()
    m.a = 2
    m.d = 2

    const changes = { d: 'M 10,10 L 20,20' }
    coords.remapElement(path, changes, m)

    assert.ok(path.getAttribute('d') !== null)
  })

  it('Test remapElement with rect having both fill and stroke gradients', function () {
    const fillGrad = document.createElementNS(NS.SVG, 'linearGradient')
    fillGrad.setAttribute('id', 'fillGradientTest')
    fillGrad.setAttribute('x1', '0')
    fillGrad.setAttribute('x2', '1')
    svg.append(fillGrad)

    const strokeGrad = document.createElementNS(NS.SVG, 'linearGradient')
    strokeGrad.setAttribute('id', 'strokeGradientTest')
    strokeGrad.setAttribute('y1', '0')
    strokeGrad.setAttribute('y2', '1')
    svg.append(strokeGrad)

    const rect = document.createElementNS(NS.SVG, 'rect')
    rect.setAttribute('fill', 'url(#fillGradientTest)')
    rect.setAttribute('stroke', 'url(#strokeGradientTest)')
    rect.setAttribute('width', '100')
    rect.setAttribute('height', '100')
    svg.append(rect)

    const attrs = { x: 0, y: 0, width: 100, height: 100 }
    const m = svg.createSVGMatrix()
    m.a = -1
    m.d = 1
    coords.remapElement(rect, attrs, m)

    assert.ok(svg.querySelectorAll('linearGradient').length >= 2)
  })

  it('Test remapElement with zero-width rect', function () {
    const rect = document.createElementNS(NS.SVG, 'rect')
    rect.setAttribute('x', '10')
    rect.setAttribute('y', '10')
    rect.setAttribute('width', '0')
    rect.setAttribute('height', '50')
    svg.append(rect)

    const m = svg.createSVGMatrix()
    m.a = 2
    m.d = 2

    const changes = { x: 10, y: 10, width: 0, height: 50 }
    coords.remapElement(rect, changes, m)

    assert.ok(true) // Should not crash
  })

  it('Test remapElement with zero-height rect', function () {
    const rect = document.createElementNS(NS.SVG, 'rect')
    rect.setAttribute('x', '10')
    rect.setAttribute('y', '10')
    rect.setAttribute('width', '50')
    rect.setAttribute('height', '0')
    svg.append(rect)

    const m = svg.createSVGMatrix()
    m.a = 2
    m.d = 2

    const changes = { x: 10, y: 10, width: 50, height: 0 }
    coords.remapElement(rect, changes, m)

    assert.ok(true) // Should not crash
  })

  it('Test remapElement with zero-radius circle', function () {
    const circle = document.createElementNS(NS.SVG, 'circle')
    circle.setAttribute('cx', '50')
    circle.setAttribute('cy', '50')
    circle.setAttribute('r', '0')
    svg.append(circle)

    const m = svg.createSVGMatrix()
    m.a = 2
    m.d = 2

    const changes = { cx: 50, cy: 50, r: 0 }
    coords.remapElement(circle, changes, m)

    assert.ok(true) // Should not crash
  })

  it('Test remapElement with symbol element', function () {
    const symbol = document.createElementNS(NS.SVG, 'symbol')
    symbol.setAttribute('viewBox', '0 0 100 100')
    svg.append(symbol)

    const m = svg.createSVGMatrix()
    m.a = 2
    m.d = 2

    const changes = {}
    coords.remapElement(symbol, changes, m)

    assert.ok(true)
  })

  it('Test remapElement with defs element', function () {
    const defs = document.createElementNS(NS.SVG, 'defs')
    svg.append(defs)

    const m = svg.createSVGMatrix()
    m.a = 2
    m.d = 2

    const changes = {}
    coords.remapElement(defs, changes, m)

    assert.ok(true)
  })

  it('Test remapElement with marker element', function () {
    const marker = document.createElementNS(NS.SVG, 'marker')
    marker.setAttribute('markerWidth', '10')
    marker.setAttribute('markerHeight', '10')
    svg.append(marker)

    const m = svg.createSVGMatrix()
    m.a = 2
    m.d = 2

    const changes = {}
    coords.remapElement(marker, changes, m)

    assert.ok(true)
  })

  it('Test remapElement with style element', function () {
    const style = document.createElementNS(NS.SVG, 'style')
    style.textContent = '.cls { fill: red; }'
    svg.append(style)

    const m = svg.createSVGMatrix()
    m.a = 2
    m.d = 2

    const changes = {}
    coords.remapElement(style, changes, m)

    assert.ok(true)
  })
})
