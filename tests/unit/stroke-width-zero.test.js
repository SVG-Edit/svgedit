import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'
import BottomPanel from '../../src/editor/panels/BottomPanel.js'

const makeCanvas = () => {
  const container = document.createElement('div')
  document.body.append(container)
  const canvas = new SvgCanvas(container, {
    canvas_expansion: 3,
    dimensions: [640, 480],
    initFill: { color: 'FF0000', opacity: 1 },
    initStroke: { width: 5, color: '000000', opacity: 1 },
    initOpacity: 1,
    imgPath: 'images/',
    langPath: 'locale/',
    extPath: 'extensions/',
    extensions: [],
    initTool: 'select',
    wireframe: false
  })
  return { container, canvas }
}

describe('zero stroke width guard for lines and paths', () => {
  let container
  let canvas

  beforeEach(() => {
    ;({ container, canvas } = makeCanvas())
  })

  afterEach(() => {
    container?.remove()
  })

  it('clamps string and unit zero stroke widths to 1 for selected line and polyline in BottomPanel', () => {
    for (const tag of ['line', 'polyline']) {
      for (const rawValue of ['0', '0.0', '0px', 0]) {
        const shape = canvas.addSVGElementsFromJson({
          element: tag,
          attr: tag === 'line'
            ? { id: `shape_${tag}`, x1: 10, y1: 10, x2: 90, y2: 10, stroke: '#000', 'stroke-width': 5 }
            : { id: `shape_${tag}`, points: '10,10 50,40 90,10', fill: 'none', stroke: '#000', 'stroke-width': 5 }
        })
        canvas.selectOnly([shape])
        const panel = new BottomPanel({ selectedElement: shape, svgCanvas: canvas })
        const target = { value: rawValue }

        panel.changeStrokeWidth({ target })

        expect(shape.getAttribute('stroke-width')).toBe('1')
        expect(Number(canvas.getStrokeWidth())).toBe(1)
        expect(Number(target.value)).toBe(1)
        shape.remove()
      }
    }
  })

  it('allows zero stroke width on a selected rect in BottomPanel', () => {
    const rect = canvas.addSVGElementsFromJson({
      element: 'rect',
      attr: { id: 'box', x: 10, y: 10, width: 80, height: 60, fill: '#f00', stroke: '#000', 'stroke-width': 5 }
    })
    canvas.selectOnly([rect])
    const panel = new BottomPanel({ selectedElement: rect, svgCanvas: canvas })
    const target = { value: '0' }

    panel.changeStrokeWidth({ target })

    expect(rect.getAttribute('stroke-width')).toBe('0')
    expect(Number(canvas.getStrokeWidth())).toBe(0)
    expect(target.value).toBe('0')
  })

  it('clamps string and unit zero stroke widths to 1 in line, path, and fhpath modes and syncs input value', () => {
    for (const mode of ['line', 'path', 'fhpath']) {
      for (const rawValue of ['0', '0.0', '0px', 0]) {
        canvas.clearSelection()
        canvas.setMode(mode)
        canvas.setStrokeWidth(4)
        const panel = new BottomPanel({ selectedElement: null, svgCanvas: canvas })
        const target = { value: rawValue }

        panel.changeStrokeWidth({ target })

        expect(Number(canvas.getStrokeWidth())).toBe(1)
        expect(Number(target.value)).toBe(1)
      }
    }
  })

  it('allows zero stroke width in rect drawing mode', () => {
    canvas.clearSelection()
    canvas.setMode('rect')
    canvas.setStrokeWidth(4)
    const panel = new BottomPanel({ selectedElement: null, svgCanvas: canvas })
    const target = { value: '0' }

    panel.changeStrokeWidth({ target })

    expect(Number(canvas.getStrokeWidth())).toBe(0)
    expect(target.value).toBe('0')
  })

  it('uses stroke-width 1 when drawing a freehand path after stroke_width was set to 0', () => {
    canvas.setMode('rect')
    canvas.setStrokeWidth('0')
    expect(Number(canvas.getStrokeWidth())).toBe(0)

    canvas.setMode('fhpath')
    const content = canvas.getSvgContent()
    const layer = canvas.getCurrentDrawing().getCurrentLayer()
    layer.getScreenCTM = () => canvas.getSvgRoot().createSVGMatrix()
    content.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 20, clientY: 20, button: 0 }))

    const polyline = content.querySelector('polyline')
    expect(polyline).not.toBeNull()
    expect(polyline.getAttribute('stroke-width') ?? '1').toBe('1')
  })
})
