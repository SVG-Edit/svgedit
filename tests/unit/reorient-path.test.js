import { vi } from 'vitest'
import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'
import { getPathBBox } from '../../packages/svgcanvas/core/utilities.js'
import { getTransformList, transformListToTransform, transformPoint } from '../../packages/svgcanvas/core/math.js'

// "Reorient path" writes the rotation of a path into its points.
describe('reorient path', function () {
  let svgCanvas
  let presentationPaintPaths

  beforeEach(() => {
    // jsdom omits presentation paint. Supply it only for fixtures that use
    // attributes alone; tests with CSS paint use the real computed declaration.
    presentationPaintPaths = new WeakSet()
    const { getComputedStyle } = window
    vi.spyOn(window, 'getComputedStyle').mockImplementation((elem, pseudoElt) => {
      const computed = getComputedStyle(elem, pseudoElt)
      if (!presentationPaintPaths.has(elem)) return computed
      return new Proxy(computed, {
        get (style, property) {
          if ((property === 'fill' || property === 'stroke') && elem.hasAttribute(property) && !elem.style.getPropertyValue(property)) {
            return elem.getAttribute(property)
          }
          const value = Reflect.get(style, property)
          return typeof value === 'function' ? value.bind(style) : value
        }
      })
    })
    document.body.innerHTML = `<div id="svg_editor">
      <div id="workarea"><div id="svgcanvas" style="visibility: hidden"></div></div>
      <div id="tools_left"></div>
    </div>`
    svgCanvas = new SvgCanvas(
      document.getElementById('svgcanvas'), {
        canvas_expansion: 3,
        dimensions: [640, 480],
        initFill: { color: 'FF0000', opacity: 1 },
        initStroke: { width: 5, color: '000000', opacity: 1 },
        initOpacity: 1,
        imgPath: '../editor/images',
        langPath: 'locale/',
        extPath: 'extensions/',
        extensions: [],
        initTool: 'select',
        wireframe: false
      }
    )
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const open = (attributes, defs = '', { presentationPaint = true } = {}) => {
    svgCanvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <defs>${defs}</defs>
      <g class="layer"><title>Layer 1</title><path id="shape" ${attributes}/></g>
    </svg>`)
    const path = svgCanvas.getElement('shape')
    if (presentationPaint) presentationPaintPaths.add(path)
    svgCanvas.selectOnly([path])
    return path
  }

  it.each(['linearGradient', 'radialGradient'])('undoes and redoes the points, the rotation and a %s together', function (type) {
    const path = open(
      'd="M100 100 L160 100 L160 140 Z" transform="rotate(90 130 120)" fill="url(#gradient)"',
      `<${type} id="gradient"><stop offset="0" stop-color="#f00"/></${type}>`
    )
    const state = () => ['d', 'transform', 'fill', 'stroke'].map(name => path.getAttribute(name))
    const before = state()

    const gradients = () => [...svgCanvas.getSvgContent().querySelectorAll(type)].map(({ id }) => id)

    svgCanvas.pathActions.reorient()
    const after = state()
    expect(after[1]).toBe(null)
    expect(after[2]).not.toBe(before[2])
    expect(gradients()).toHaveLength(2)

    svgCanvas.undoMgr.undo()
    expect(state()).toEqual(before)
    expect(gradients()).toEqual(['gradient'])
    // Saving removes the gradients that nothing uses
    svgCanvas.getSvgString()
    svgCanvas.undoMgr.redo()
    expect(state()).toEqual(after)
    expect(svgCanvas.getRefElem(path.getAttribute('fill'))).not.toBe(null)
  })

  it('reorients the CSS fill instead of the presentation attribute', () => {
    const path = open(
      'd="M100 100 L160 100 L160 140 Z" transform="rotate(90 130 120)" fill="url(#attribute)"',
      '<linearGradient id="attribute"><stop stop-color="red"/></linearGradient>' +
      '<linearGradient id="css"><stop stop-color="blue"/></linearGradient>',
      { presentationPaint: false }
    )
    path.style.fill = 'url(#css)'
    expect(svgCanvas.getRefElem(getComputedStyle(path).fill)?.id).toBe('css')

    svgCanvas.pathActions.reorient()

    const gradient = svgCanvas.getRefElem(getComputedStyle(path).fill)
    expect(gradient?.getAttribute('href')).toBe('#css')
    expect(svgCanvas.getElement('attribute').querySelector('stop').getAttribute('stop-color')).toBe('red')
  })

  // Where a point of the drawing is between the first (0) and the last (1) color
  const colorAt = (path, { x, y }) => {
    const gradient = svgCanvas.getRefElem(path.getAttribute('fill'))
    const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((name, i) => {
      const value = gradient.getAttribute(name) ?? (i === 2 ? '1' : '0')
      return Number.parseFloat(value) / (value.trim().endsWith('%') ? 100 : 1)
    })
    const local = transformPoint(x, y, transformListToTransform(getTransformList(path)).matrix.inverse())
    const box = path.getBBox()
    const across = (local.x - box.x) / box.width - x1
    const down = (local.y - box.y) / box.height - y1
    return (across * (x2 - x1) + down * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2)
  }

  it.each([
    ['a quarter turn', 90, 'x1="0" y1="0" x2="1" y2="0"'],
    ['a quarter turn, without coordinates', 90, ''],
    ['a quarter turn, with percentages', 90, 'x1="0%" y1="0%" x2=" 100% " y2="50%"'],
    ['30 degrees', 30, 'x1="0" y1="0" x2="1" y2="0"'],
    ['-130 degrees, with a diagonal gradient', -130, 'x1="0.2" y1="0.9" x2="0.7" y2="0.1"']
  ])('keeps a linear gradient in place after %s', function (_, rotation, coordinates) {
    const { getBBox } = SVGElement.prototype
    // jsdom can't measure paths. These only have straight lines, so their corners are enough.
    vi.spyOn(SVGElement.prototype, 'getBBox').mockImplementation(function () {
      return this.localName === 'path' ? getPathBBox(this) : getBBox.call(this)
    })
    const path = open(
      `d="M100 100 L200 100 L200 140 L100 140 Z" transform="rotate(${rotation} 150 120)" fill="url(#gradient)"`,
      `<linearGradient id="gradient" ${coordinates}><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#00f"/></linearGradient>`
    )
    const points = [{ x: 150, y: 120 }, { x: 130, y: 110 }, { x: 155, y: 137 }]
    const before = points.map(point => colorAt(path, point))
    const stops = svgCanvas.getElement('gradient').innerHTML

    svgCanvas.pathActions.reorient()

    expect(path.hasAttribute('transform')).toBe(false)
    const turned = svgCanvas.getRefElem(path.getAttribute('fill'))
    expect(turned.getAttribute('href')).toBe('#gradient')
    expect(turned.childElementCount).toBe(0)
    expect(svgCanvas.getElement('gradient').innerHTML).toBe(stops)
    points.forEach((point, i) => expect(colorAt(path, point)).toBeCloseTo(before[i], 3))
  })

  it('turns a gradient in user space', function () {
    const path = open('d="M100 100 L200 100 L200 140 Z" transform="rotate(90 150 120)" fill="url(#gradient)"',
      '<linearGradient id="gradient"><stop offset="0" stop-color="#f00"/></linearGradient>')
    // Opening a drawing changes the units of most gradients, so set them afterwards
    const attributes = { gradientUnits: 'userSpaceOnUse', x1: '100', y1: '120', x2: '200', y2: '120' }
    for (const [name, value] of Object.entries(attributes)) {
      svgCanvas.getElement('gradient').setAttribute(name, value)
    }

    svgCanvas.pathActions.reorient()

    const gradient = svgCanvas.getRefElem(path.getAttribute('fill'))
    expect(gradient.getAttribute('gradientUnits')).toBe('userSpaceOnUse')
    expect(['x1', 'y1', 'x2', 'y2'].map(name => Math.round(gradient.getAttribute(name)))).toEqual([150, 70, 150, 170])
  })

  // Percentages are a part of the size of the viewport, and its origin isn't added to them
  it.each([
    ['the drawing', 'width="800" height="600" viewBox="50 20 400 200"', ''],
    ['a nested drawing', 'width="640" height="480"', '<svg width="300" height="300" viewBox="50 20 400 200">']
  ])('turns a gradient in user space with percentages of %s', function (_, root, nested) {
    // jsdom has no layout, so measure a style with a percentage like a browser does
    const { getBBox } = SVGElement.prototype
    vi.spyOn(SVGElement.prototype, 'getBBox').mockImplementation(function () {
      const box = getBBox.call(this)
      const [, , width, height] = this.closest('svg')?.getAttribute('viewBox')?.split(' ').map(Number) ?? []
      if (this.style.x.endsWith('%')) box.x = Number.parseFloat(this.style.x) * width / 100
      if (this.style.y.endsWith('%')) box.y = Number.parseFloat(this.style.y) * height / 100
      return box
    })
    svgCanvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" ${root}>
      <defs><linearGradient id="gradient"><stop offset="0" stop-color="#f00"/></linearGradient></defs>
      <g class="layer"><title>Layer 1</title>${nested}
        <path d="M100 100 L200 100 L200 140 Z" transform="rotate(90 150 120)" fill="url(#gradient)"/>
      ${nested && '</svg>'}</g>
    </svg>`)
    const attributes = { gradientUnits: 'userSpaceOnUse', x1: '25%', y1: '60%', x2: '50%', y2: '60%' }
    for (const [name, value] of Object.entries(attributes)) {
      svgCanvas.getElement('gradient').setAttribute(name, value)
    }
    const path = svgCanvas.getSvgContent().querySelector('path')
    presentationPaintPaths.add(path)
    svgCanvas.selectOnly([path])

    svgCanvas.pathActions.reorient()

    const gradient = svgCanvas.getRefElem(path.getAttribute('fill'))
    expect(['x1', 'y1', 'x2', 'y2'].map(name => Math.round(gradient.getAttribute(name)))).toEqual([150, 70, 150, 170])
  })

  it('writes the transform of a gradient into its coordinates', function () {
    // jsdom has no gradientTransform property, so give one to the clones that are measured
    const { createElementNS } = document
    const addTransform = gradient => Object.defineProperties(gradient, {
      transform: { value: undefined },
      gradientTransform: {
        get () {
          const group = createElementNS.call(document, 'http://www.w3.org/2000/svg', 'g')
          group.setAttribute('transform', this.getAttribute('gradientTransform') ?? '')
          return group.transform
        }
      }
    })
    const { cloneNode } = Node.prototype
    vi.spyOn(Node.prototype, 'cloneNode').mockImplementation(function (deep) {
      const clone = cloneNode.call(this, deep)
      return this.localName === 'linearGradient' ? addTransform(clone) : clone
    })
    const reorientWith = (defs) => {
      const path = open('d="M100 100 L200 100 L200 140 L100 140 Z" transform="rotate(90 150 120)" fill="url(#gradient)"', defs)
      svgCanvas.pathActions.reorient()
      const gradient = svgCanvas.getRefElem(path.getAttribute('fill'))
      return [
        gradient.getAttribute('gradientTransform'),
        ...['x1', 'y1', 'x2', 'y2'].map(name => Number(gradient.getAttribute(name)).toFixed(3))
      ]
    }
    const stop = '<stop offset="0" stop-color="#f00"/>'
    const expected = reorientWith(`<linearGradient id="gradient" x1="1" y1="0" x2="1" y2="1">${stop}</linearGradient>`)
    expect(expected[0]).toBe(null)

    // Both copies inherit the old transform, so each needs an identity override.
    const reset = ['translate(0 0)', ...expected.slice(1)]
    expect(reorientWith(
      `<linearGradient id="gradient" gradientTransform="rotate(90 .5 .5)">${stop}</linearGradient>`
    )).toEqual(reset)

    // The gradient that it refers to must not add its transform again
    expect(reorientWith(
      `<linearGradient id="base" x1="0" x2="1" gradientTransform="rotate(90 .5 .5)">${stop}</linearGradient>
      <linearGradient id="gradient" href="#base"/>`
    )).toEqual(reset)
  })
})
