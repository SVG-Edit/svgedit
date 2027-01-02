import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'
import BottomPanel from '../../src/editor/panels/BottomPanel.js'
import extConnector from '../../src/editor/extensions/ext-connector/ext-connector.js'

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

// The panel writes the field back after the change event is over
const written = () => new Promise(resolve => setTimeout(resolve))

describe('zero stroke width guard for lines and paths', () => {
  let container
  let canvas
  let styleSpy

  beforeEach(() => {
    ;({ container, canvas } = makeCanvas())
    // jsdom does not run the SVG fill cascade, so report the fill a browser
    // would compute from style, attribute, then the nearest filled ancestor.
    // The real cascade is covered by the browser tests.
    const computed = window.getComputedStyle.bind(window)
    const hasPathRule = (element, rules) => Array.from(rules).some(rule =>
      (rule.selectorText && rule.style?.getPropertyValue('d') && element.matches(rule.selectorText)) ||
      (rule.cssRules && hasPathRule(element, rule.cssRules)))
    styleSpy = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, ...args) => {
      const style = computed(element, ...args)
      let fill = element.style?.fill || element.getAttribute?.('fill')
      let ancestor = element.parentElement
      while (!fill && ancestor) {
        fill = ancestor.style?.fill || ancestor.getAttribute?.('fill')
        ancestor = ancestor.parentElement
      }
      Object.defineProperty(style, 'fill', { value: fill || 'black', configurable: true })
      // jsdom reports the initial d: none even for a path with a d
      // attribute. Model the presentation attribute unless CSS overrides it.
      if (element.localName === 'path' && element.hasAttribute('d') && !element.style.d &&
        style.getPropertyValue('d') === 'none' && !Array.from(document.styleSheets).some(sheet => hasPathRule(element, sheet.cssRules))) {
        const read = style.getPropertyValue.bind(style)
        Object.defineProperty(style, 'getPropertyValue', {
          configurable: true,
          value: name => name === 'd' ? `path("${element.getAttribute('d')}")` : read(name)
        })
      }
      return style
    })
  })

  afterEach(() => {
    styleSpy?.mockRestore()
    container?.remove()
  })

  it('clamps string and unit zero stroke widths to 1 for selected line and polyline in BottomPanel', async () => {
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
        await written()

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

  it('clamps string and unit zero stroke widths to 1 in line, path, fhpath, and connector modes and syncs input value', async () => {
    for (const mode of ['line', 'path', 'fhpath', 'connector']) {
      for (const rawValue of ['0', '0.0', '0px', 0]) {
        canvas.clearSelection()
        canvas.setMode(mode)
        canvas.setStrokeWidth(4)
        const panel = new BottomPanel({ selectedElement: null, svgCanvas: canvas })
        const target = { value: rawValue }

        panel.changeStrokeWidth({ target })
        await written()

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

  const addShapes = () => {
    const stroke = { stroke: '#000', 'stroke-width': 5 }
    return [
      { element: 'line', attr: { id: 'a_line', x1: 10, y1: 10, x2: 90, y2: 10, ...stroke } },
      { element: 'polyline', attr: { id: 'a_polyline', points: '10,20 50,40 90,20', fill: 'none', ...stroke } },
      { element: 'rect', attr: { id: 'a_rect', x: 10, y: 50, width: 80, height: 60, ...stroke } }
    ].map(data => canvas.addSVGElementsFromJson(data))
  }
  const widths = shapes => shapes.map(shape => shape.getAttribute('stroke-width'))
  // A new element loses stroke-width="1", which is the SVG default
  const drawnWidth = shape => shape.getAttribute('stroke-width') ?? '1'
  const zeroFromPanel = async (selectedElement, value = '0') => {
    const target = { value }
    new BottomPanel({ selectedElement, svgCanvas: canvas }).changeStrokeWidth({ target })
    await written()
    return target
  }
  const mouse = (type, x = 20, y = 20) => {
    const layer = canvas.getCurrentDrawing().getCurrentLayer()
    layer.getScreenCTM = () => canvas.getSvgRoot().createSVGMatrix()
    canvas.getSvgContent().dispatchEvent(
      new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 }))
  }
  // A rect allows zero, and the next tool starts with that width
  const keepZeroFromRect = (mode) => {
    canvas.setMode('rect')
    canvas.setStrokeWidth('0')
    canvas.setMode(mode)
  }

  it('widens only the lines of a multiple selection, as one undo step', async () => {
    const shapes = addShapes()
    canvas.selectOnly(shapes)
    const steps = canvas.undoMgr.getUndoStackSize()

    await zeroFromPanel(null)

    expect(widths(shapes)).toEqual(['1', '1', '0'])
    expect(canvas.undoMgr.getUndoStackSize()).toBe(steps + 1)
    canvas.undoMgr.undo()
    expect(widths(shapes)).toEqual(['5', '5', '5'])
    canvas.undoMgr.redo()
    expect(widths(shapes)).toEqual(['1', '1', '0'])
  })

  it('widens only the lines inside a selected group', async () => {
    const shapes = addShapes()
    const group = canvas.addSVGElementsFromJson({ element: 'g', attr: { id: 'a_group' } })
    group.append(...shapes)
    canvas.selectOnly([group])

    await zeroFromPanel(group)

    expect(widths(shapes)).toEqual(['1', '1', '0'])
  })

  it('shows 1 after zero on a selection made only of lines', async () => {
    const [line, polyline] = addShapes()
    canvas.selectOnly([line, polyline])

    const target = await zeroFromPanel(null)

    expect(widths([line, polyline])).toEqual(['1', '1'])
    expect(Number(target.value)).toBe(1)
  })

  it('stores 1 for a group of lines that has a title', () => {
    const [line] = addShapes()
    const group = canvas.addSVGElementsFromJson({ element: 'g', attr: { id: 'titled' } })
    group.append(document.createElementNS('http://www.w3.org/2000/svg', 'title'), line)
    canvas.selectOnly([group])

    canvas.setStrokeWidth('0')

    expect(line.getAttribute('stroke-width')).toBe('1')
    expect(Number(canvas.getStrokeWidth())).toBe(1)
  })

  it('does not rewrite the field while a zero is still being typed', async () => {
    const [line] = addShapes()
    canvas.selectOnly([line])
    const target = { value: '0', manualEdit: false }

    new BottomPanel({ selectedElement: line, svgCanvas: canvas }).changeStrokeWidth({ target })
    // The field marks the edit after its first change event
    target.manualEdit = true
    await written()

    expect(line.getAttribute('stroke-width')).toBe('1')
    expect(target.value).toBe('0')
  })

  it('does not overwrite a value entered after the zero', async () => {
    const [line] = addShapes()
    canvas.selectOnly([line])
    const target = { value: '0', manualEdit: false }

    new BottomPanel({ selectedElement: line, svgCanvas: canvas }).changeStrokeWidth({ target })
    target.value = '0.5'
    await written()

    expect(target.value).toBe('0.5')
  })

  it('does not write a pending width after the selection changes to the same field value', async () => {
    const [line, , rect] = addShapes()
    canvas.selectOnly([line])
    const target = { value: '0' }
    new BottomPanel({ svgCanvas: canvas }).changeStrokeWidth({ target })
    canvas.selectOnly([rect])
    target.value = '0'
    await written()
    expect(target.value).toBe('0')
  })

  it('does not write a pending width after leaving and restoring a selection', async () => {
    const [line, , rect] = addShapes()
    canvas.selectOnly([line])
    const target = { value: '0' }
    new BottomPanel({ svgCanvas: canvas }).changeStrokeWidth({ target })
    canvas.selectOnly([rect])
    canvas.selectOnly([line])
    target.value = '0'
    await written()
    expect(target.value).toBe('0')
  })

  it('does not write a pending width after a tool or canvas style change', async () => {
    for (const change of [() => canvas.setMode('rect'), () => canvas.setCurShape('stroke', '#123456')]) {
      const [line] = addShapes()
      canvas.setMode('select')
      canvas.selectOnly([line])
      const target = { value: '0' }
      new BottomPanel({ svgCanvas: canvas }).changeStrokeWidth({ target })
      change()
      await written()
      expect(target.value).toBe('0')
      line.remove()
    }
  })

  it('widens open unfilled paths but leaves filled and closed paths at zero', () => {
    const shapes = [
      { id: 'open', d: 'M 10 10 L 50 50', style: 'fill:none' },
      { id: 'filled', d: 'M 10 10 L 50 50 L 70 10', style: 'fill:red' },
      { id: 'closed', d: 'M 10 10 L 50 50 L 70 10 Z', style: 'fill:none' }
    ].map(attr => canvas.addSVGElementsFromJson({ element: 'path', attr: { ...attr, stroke: '#000', 'stroke-width': 5 } }))
    canvas.selectOnly(shapes)
    const steps = canvas.undoMgr.getUndoStackSize()
    canvas.setStrokeWidth('0')
    expect(widths(shapes)).toEqual(['1', '0', '0'])
    expect(canvas.undoMgr.getUndoStackSize()).toBe(steps + 1)
    canvas.undoMgr.undo()
    expect(widths(shapes)).toEqual(['5', '5', '5'])
  })

  it('keeps zero on a filled polyline and widens an unfilled one', () => {
    const shapes = [
      { id: 'filled_polyline', points: '10,10 70,10 70,50', fill: 'red', stroke: 'blue' },
      { id: 'unfilled_polyline', points: '10,70 70,70 70,110', fill: 'none', stroke: 'blue' }
    ].map(attr => canvas.addSVGElementsFromJson({
      element: 'polyline', attr: { ...attr, 'stroke-width': 5 }
    }))
    canvas.selectOnly(shapes)
    const steps = canvas.undoMgr.getUndoStackSize()

    canvas.setStrokeWidth('0')

    expect(widths(shapes)).toEqual(['0', '1'])
    expect(canvas.undoMgr.getUndoStackSize()).toBe(steps + 1)
    canvas.undoMgr.undo()
    expect(widths(shapes)).toEqual(['5', '5'])
  })

  it('keeps zero on a polyline filled by its parent group', () => {
    const polyline = canvas.addSVGElementsFromJson({
      element: 'polyline',
      attr: { id: 'group_polyline', points: '10,10 70,10 70,50', stroke: 'blue', 'stroke-width': 5 }
    })
    const group = canvas.addSVGElementsFromJson({
      element: 'g', attr: { id: 'filled_group', fill: 'red' }
    })
    group.append(polyline)
    canvas.selectOnly([group])

    canvas.setStrokeWidth('0')

    expect(polyline.getAttribute('stroke-width')).toBe('0')
  })

  it('keeps zero on a filled polyline selected with a filled open path', () => {
    const polyline = canvas.addSVGElementsFromJson({
      element: 'polyline',
      attr: {
        id: 'pair_polyline',
        points: '10,10 70,10 70,50',
        fill: 'red',
        stroke: 'blue',
        'stroke-width': 5
      }
    })
    const path = canvas.addSVGElementsFromJson({
      element: 'path',
      attr: {
        id: 'pair_path',
        d: 'M90 10H150V50',
        fill: 'red',
        stroke: 'blue',
        'stroke-width': 5
      }
    })
    canvas.selectOnly([polyline, path])

    canvas.setStrokeWidth('0')

    expect(widths([polyline, path])).toEqual(['0', '0'])
  })

  it('widens two point polylines whatever the fill, and keeps zero on a filled triangle', () => {
    const shapes = [
      { id: 'filled_two', points: '10,10 70,10', fill: 'red', stroke: 'blue' },
      { id: 'default_two', points: '10,30 70,30', stroke: 'blue' },
      { id: 'unfilled_two', points: '10,50 70,50', fill: 'none', stroke: 'blue' },
      { id: 'filled_triangle', points: '10,70 70,70 70,110', fill: 'red', stroke: 'blue' }
    ].map(attr => canvas.addSVGElementsFromJson({
      element: 'polyline', attr: { ...attr, 'stroke-width': 5 }
    }))
    canvas.selectOnly(shapes)
    const steps = canvas.undoMgr.getUndoStackSize()

    canvas.setStrokeWidth('0')

    expect(widths(shapes)).toEqual(['1', '1', '1', '0'])
    expect(canvas.undoMgr.getUndoStackSize()).toBe(steps + 1)
    canvas.undoMgr.undo()
    expect(widths(shapes)).toEqual(['5', '5', '5', '5'])
  })

  it('widens a two point polyline filled by its parent group', () => {
    const polyline = canvas.addSVGElementsFromJson({
      element: 'polyline',
      attr: { id: 'group_two', points: '10,10 70,10', stroke: 'blue', 'stroke-width': 5 }
    })
    const group = canvas.addSVGElementsFromJson({
      element: 'g', attr: { id: 'filled_group_two', fill: 'red' }
    })
    group.append(polyline)
    canvas.selectOnly([group])

    canvas.setStrokeWidth('0')

    expect(polyline.getAttribute('stroke-width')).toBe('1')
  })

  it('distinguishes a path attribute from an explicit CSS d: none', () => {
    const style = document.createElement('style')
    style.textContent = '#cssHidden { d: none } #triangle { d: path("M10 10H70V50Z") }'
    container.append(style)
    const paths = ['drawn', 'hidden', 'cssHidden', 'triangle'].map(id => canvas.addSVGElementsFromJson({
      element: 'path', attr: { id, d: 'M10 10H70', fill: 'red', stroke: 'blue', 'stroke-width': 5 }
    }))
    paths[1].style.setProperty('d', 'none')
    canvas.selectOnly(paths)
    canvas.setStrokeWidth('0')
    expect(widths(paths)).toEqual(['1', '0', '0', '0'])
    canvas.undoMgr.undo()
    expect(widths(paths)).toEqual(['5', '5', '5', '5'])
  })

  it('widens single straight segment paths whatever the fill', () => {
    const segments = [
      { id: 'seg_l', d: 'M 10 10 L 70 10', fill: 'red' },
      { id: 'seg_h', d: 'M 10 30 H 70' },
      { id: 'seg_v', d: 'M 10 50 V 110', fill: 'none' },
      { id: 'seg_rel_l', d: 'm 90 10 l 60 0', fill: 'red' },
      { id: 'seg_rel_h', d: 'm 90 30 h 60' },
      { id: 'seg_rel_v', d: 'm 90 50 v 60', fill: 'red' },
      { id: 'seg_implicit', d: 'M 170 10 230 10', fill: 'red' },
      { id: 'seg_closed', d: 'M 170 30 L 230 30 Z', fill: 'red' },
      { id: 'seg_compact', d: 'M10-20L70-20', fill: 'red' },
      { id: 'seg_decimal', d: 'M.5.5L70.5 10', fill: 'red' }
    ].map(attr => canvas.addSVGElementsFromJson({
      element: 'path', attr: { ...attr, stroke: 'blue', 'stroke-width': 5 }
    }))
    const kept = [
      { id: 'kept_curve', d: 'M 10 130 Q 40 100 70 130', fill: 'red' },
      { id: 'kept_triangle', d: 'M 90 130 L 150 130 L 150 170', fill: 'red' },
      { id: 'kept_multi', d: 'M 170 130 L 200 130 L 230 130', fill: 'red' },
      { id: 'kept_closed', d: 'M 250 130 L 310 130 L 310 170 Z', fill: 'none' }
    ].map(attr => canvas.addSVGElementsFromJson({
      element: 'path', attr: { ...attr, stroke: 'blue', 'stroke-width': 5 }
    }))
    canvas.selectOnly([...segments, ...kept])
    const steps = canvas.undoMgr.getUndoStackSize()

    canvas.setStrokeWidth('0')

    expect(widths(segments)).toEqual(segments.map(() => '1'))
    expect(widths(kept)).toEqual(kept.map(() => '0'))
    expect(canvas.undoMgr.getUndoStackSize()).toBe(steps + 1)
    canvas.undoMgr.undo()
    expect(widths([...segments, ...kept])).toEqual([...segments, ...kept].map(() => '5'))
  })

  it('does not widen a zero typed over a text into the text style', () => {
    const text = canvas.addSVGElementsFromJson({
      element: 'text', attr: { id: 'styled_text', x: 10, y: 10 }
    })
    canvas.selectOnly([text])
    canvas.setMode('line')

    canvas.setStrokeWidth('0')

    expect(Number(canvas.curText.stroke_width)).toBe(0)
  })

  it('updates the drawing width getter when text properties were active', () => {
    const text = canvas.addSVGElementsFromJson({ element: 'text', attr: { id: 'a_text', x: 10, y: 10 } })
    canvas.setMode('rect')
    canvas.setStrokeWidth('0')
    canvas.selectOnly([text])
    canvas.setMode('line')
    const textWidth = canvas.curText.stroke_width
    mouse('mousedown')
    expect(Number(canvas.getStyle().stroke_width)).toBe(1)
    expect(Number(canvas.getStrokeWidth())).toBe(1)
    expect(canvas.curText.stroke_width).toBe(textWidth)
  })

  it('widens selected lines when the API sets zero in select mode', () => {
    for (const value of [0, '0']) {
      const shapes = addShapes()
      for (const shape of shapes.slice(0, 2)) {
        canvas.selectOnly([shape])
        canvas.setStrokeWidth(value)
        expect(shape.getAttribute('stroke-width')).toBe('1')
        expect(Number(canvas.getStrokeWidth())).toBe(1)
      }
      shapes.forEach(shape => shape.remove())
    }
  })

  it('keeps zero on a selected rect while a drawing tool is active', () => {
    const rect = addShapes()[2]
    canvas.selectOnly([rect])
    canvas.setMode('fhpath')

    canvas.setStrokeWidth('0')

    expect(rect.getAttribute('stroke-width')).toBe('0')
    expect(Number(canvas.getStrokeWidth())).toBe(1)
  })

  it('draws a visible path with the path tool after zero from a rect', () => {
    keepZeroFromRect('path')

    mouse('mousedown')

    const path = canvas.getDrawnPath()
    expect(drawnWidth(path)).toBe('1')
    expect(Number(canvas.getStrokeWidth())).toBe(1)
  })

  it('stores the width a new line is drawn with', () => {
    keepZeroFromRect('line')

    mouse('mousedown')

    expect(drawnWidth(canvas.getSvgContent().querySelector('line'))).toBe('1')
    expect(Number(canvas.getStrokeWidth())).toBe(1)
  })

  it('finalizes a freehand stroke with a visible width', () => {
    keepZeroFromRect('fhpath')

    mouse('mousedown')
    const preview = canvas.getSvgContent().querySelector('polyline')
    // jsdom has no SVGPointList
    const points = [[20, 20], [30, 30], [40, 25], [50, 40], [60, 30]].map(([x, y]) => ({ x, y }))
    preview.setAttribute('points', points.map(({ x, y }) => `${x},${y}`).join(' '))
    Object.defineProperty(preview, 'points', {
      value: { numberOfItems: points.length, getItem: i => points[i] }
    })
    mouse('mouseup', 60, 30)

    const path = canvas.getSvgContent().querySelector('path')
    expect(drawnWidth(path)).toBe('1')
    expect(Number(canvas.getStrokeWidth())).toBe(1)
  })

  it.each(['0rem', '0vw', '0vmin', '0ch', '0Q', '0lh'])('treats %s as zero', async (value) => {
    const [line] = addShapes()
    canvas.selectOnly([line])

    const target = await zeroFromPanel(line, value)

    expect(line.getAttribute('stroke-width')).toBe('1')
    expect(Number(target.value)).toBe(1)
  })

  it('does not take a hexadecimal width for zero', async () => {
    const [line] = addShapes()
    canvas.selectOnly([line])

    await zeroFromPanel(line, '0x10')

    expect(line.getAttribute('stroke-width')).toBe('16')
  })

  it.each(['fhrect', 'fhellipse'])('previews %s with the zero width it will have', (mode) => {
    keepZeroFromRect(mode)

    mouse('mousedown')

    expect(canvas.getSvgContent().querySelector('polyline').getAttribute('stroke-width')).toBe('0')
    expect(Number(canvas.getStrokeWidth())).toBe(0)
  })

  const startConnector = async (strokeWidth) => {
    const rect = addShapes()[2]
    rect.getBBox = () => ({ x: 10, y: 50, width: 80, height: 60 })
    const widened = []
    canvas.bind('strokeWidthWidened', (_win, width) => widened.push(width))
    const ext = await extConnector.init.call({
      svgCanvas: canvas,
      i18next: {
        language: 'en',
        addResourceBundle () {},
        t: key => key
      }
    }, {
      svgroot: canvas.getSvgRoot(),
      selectorManager: canvas.selectorManager
    })
    canvas.setMode('rect')
    canvas.setStrokeWidth(strokeWidth)
    canvas.setMode('connector')
    ext.mouseDown({ event: { target: rect }, start_x: 50, start_y: 80 })
    return { connector: canvas.getSvgContent().querySelector('polyline[id^="conn_"]'), widened }
  }

  it.each(['0', '0rem'])('widens %s stroke width when creating a connector', async (value) => {
    const { connector, widened } = await startConnector(value)

    expect(connector).not.toBeNull()
    expect(drawnWidth(connector)).toBe('1')
    expect(Number(canvas.getStrokeWidth())).toBe(1)
    expect(widened).toEqual([1])
  })

  it.each(['0x10', '0X10', ' 0x10', '0b10', '0o10'])('does not widen base-prefixed width %s when creating a connector', async (raw) => {
    const { connector, widened } = await startConnector(raw)

    expect(connector).not.toBeNull()
    expect(connector.getAttribute('stroke-width')).toBe(raw)
    expect(canvas.getStrokeWidth()).toBe(raw)
    expect(widened).toEqual([])
  })

  it.each(['', ' ', 'invalid', '0.5'])('does not widen nonzero or invalid width %j when creating a connector', async (raw) => {
    const { widened } = await startConnector(raw)
    expect(widened).toEqual([])
  })
})
