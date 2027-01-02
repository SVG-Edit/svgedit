import { vi } from 'vitest'
import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'

describe('leave the add sub-path tool', () => {
  let canvas
  let other
  let d

  const makeCanvas = (id) => new SvgCanvas(document.getElementById(id), {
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
  })

  beforeEach(() => {
    document.body.innerHTML = `
      <div id="svg_editor">
        <div id="workarea"><div id="svgcanvas"></div><div id="other"></div></div>
        <div id="tools_left"></div>
      </div>
    `
    other = makeCanvas('other')
    canvas = makeCanvas('svgcanvas')
    canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <g class="layer"><title>Layer 1</title><path id="shape" d="M100 100L300 100L300 250L100 250z"/></g>
    </svg>`)
    // A step to undo
    canvas.selectOnly([shape()])
    canvas.changeSelectedAttribute('stroke-width', 3)
    canvas.pathActions.toEditMode(shape())
    canvas.pathActions.addSubPath(true)
    d = shape().getAttribute('d')
  })

  const shape = () => canvas.getElement('shape')

  const click = (x, y) => {
    const evt = { shiftKey: false, target: canvas.getSvgContent(), clientX: x, clientY: y }
    canvas.setStarted(true)
    canvas.pathActions.mouseDown(evt, canvas.getSvgContent(), x, y)
    canvas.pathActions.mouseUp(evt, null, x, y)
  }
  const drawTriangle = () => {
    click(400, 100)
    click(450, 200)
    click(350, 200)
    click(400, 100)
  }
  const paths = () => [...canvas.getSvgContent().querySelectorAll('path')]

  const addBackground = () => {
    const background = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    background.setAttribute('class', 'layer')
    const title = document.createElementNS(background.namespaceURI, 'title')
    title.textContent = 'Background'
    background.append(title)
    canvas.getSvgContent().prepend(background)
    canvas.getCurrentDrawing().identifyLayers()
  }

  it.each(['deleteCurrentLayer', 'mergeLayer', 'mergeAllLayers'])('%s discards the draft before recording history', method => {
    addBackground()
    click(400, 100)
    click(450, 200)
    expect(paths()).toHaveLength(2)
    const steps = canvas.undoMgr.getUndoStackSize()
    expect(canvas[method]()).toBe(true)
    expect(canvas.getMode()).toBe('select')
    expect(canvas.getDrawnPath()).toBeNull()
    expect(paths()).toHaveLength(method === 'deleteCurrentLayer' ? 0 : 1)
    expect(canvas.undoMgr.getUndoStackSize()).toBe(steps + 1)
    canvas.undoMgr.undo()
    expect(paths()).toHaveLength(1)
    expect(shape().getAttribute('d')).toBe(d)
  })

  it('keeps the Path tool but starts a fresh path on the new layer', () => {
    addBackground()
    canvas.setMode('select')
    canvas.setMode('path')
    click(400, 100)
    click(450, 200)
    expect(paths()).toHaveLength(2)
    const drawing = canvas.getCurrentDrawing()
    expect(drawing.setLayerLocked('Layer 1', true)).toBe(true)
    expect(canvas.getMode()).toBe('path')
    expect(canvas.getDrawnPath()).toBeNull()
    expect(paths()).toHaveLength(1)
    drawTriangle()
    expect(drawing.getCurrentLayer().querySelectorAll('path')).toHaveLength(1)
    expect(shape().getAttribute('d')).toBe(d)
  })

  it('keeps the edit when the current layer stays active', () => {
    const drawing = canvas.getCurrentDrawing()
    expect(drawing.setLayerLocked('Layer 1', true)).toBe(false)
    expect(drawing.setCurrentLayer('missing')).toBe(false)
    expect(drawing.setCurrentLayer('Layer 1')).toBe(true)
    addBackground()
    expect(drawing.setLayerLocked('Background', true)).toBe(true)
    expect(drawing.setCurrentLayer('Background')).toBe(false)
    other.createLayer('Sketch')
    drawTriangle()
    expect(shape().getAttribute('d')).not.toBe(d)
  })

  it.each(['createLayer', 'cloneLayer'])('%s leaves a partial sub-path out of both layers', method => {
    click(400, 100)
    click(450, 200)
    expect(paths()).toHaveLength(2)
    const steps = canvas.undoMgr.getUndoStackSize()
    const marker = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
    marker.id = canvas.getNextId()
    shape().after(marker)
    canvas[method]('Sketch')
    expect(marker.isConnected).toBe(true)
    expect(canvas.getMode()).toBe('select')
    expect(canvas.getDrawnPath()).toBeNull()
    expect(paths()).toHaveLength(method === 'cloneLayer' ? 2 : 1)
    expect(shape().getAttribute('d')).toBe(d)
    expect(canvas.undoMgr.getUndoStackSize()).toBe(steps + 1)
    canvas.undoMgr.undo()
    expect(paths()).toHaveLength(1)
    expect(shape().getAttribute('d')).toBe(d)
  })

  it('undoes a completed sub-path without undoing the previous edit', () => {
    const steps = canvas.undoMgr.getUndoStackSize()
    const changed = vi.fn()
    canvas.bind('changed', changed)
    drawTriangle()
    const added = shape().getAttribute('d')
    expect(added).not.toBe(d)
    expect(canvas.undoMgr.getUndoStackSize()).toBe(steps + 1)
    expect(changed).toHaveBeenCalledWith(window, [shape()])

    canvas.undoMgr.undo()
    expect(shape().getAttribute('d')).toBe(d)
    expect(shape().getAttribute('stroke-width')).toBe('3')
    canvas.undoMgr.redo()
    expect(shape().getAttribute('d')).toBe(added)
    expect(paths()).toHaveLength(1)
  })

  it.each(['recalcRotatedPath', 'toEditMode'])('keeps the sub-path undoable if %s throws', (method) => {
    const steps = canvas.undoMgr.getUndoStackSize()
    const target = method === 'toEditMode' ? canvas.pathActions : canvas
    if (method === 'recalcRotatedPath') {
      canvas.getPath_(shape()).matrix = canvas.getSvgRoot().createSVGMatrix()
    }
    const fail = vi.spyOn(target, method).mockImplementationOnce(() => {
      throw new Error('Cannot finish editing')
    })
    try {
      expect(drawTriangle).toThrow('Cannot finish editing')
    } finally {
      fail.mockRestore()
    }
    const added = shape().getAttribute('d')
    expect(added).not.toBe(d)
    expect(paths()).toHaveLength(1)
    expect(canvas.undoMgr.getUndoStackSize()).toBe(steps + 1)
    canvas.undoMgr.undo()
    expect(shape().getAttribute('d')).toBe(d)
    expect(shape().getAttribute('stroke-width')).toBe('3')
    canvas.undoMgr.redo()
    expect(shape().getAttribute('d')).toBe(added)
  })

  it('draws a new path after choosing another tool', () => {
    const selected = vi.fn()
    canvas.bind('selected', selected)
    canvas.setMode('select')
    // The editor hides the button now
    expect(selected).toHaveBeenCalled()
    canvas.setMode('path')
    drawTriangle()
    expect(shape().getAttribute('d')).toBe(d)
    expect(paths()).toHaveLength(2)
  })

  it('draws a new path after choosing another tool with a line started', () => {
    click(400, 100)
    click(450, 200)
    canvas.setMode('rect')
    expect(canvas.getMode()).toBe('rect')
    expect(paths()).toHaveLength(1)
    canvas.setMode('path')
    drawTriangle()
    expect(shape().getAttribute('d')).toBe(d)
    expect(paths()).toHaveLength(2)
  })

  it('keeps a new path after deleting the edited one', () => {
    canvas.setMode('select')
    canvas.selectOnly([shape()])
    canvas.deleteSelectedElements()
    canvas.setMode('path')
    drawTriangle()
    expect(paths()).toHaveLength(1)
  })

  it('goes on with the sub-path after panning', () => {
    canvas.setMode('ext-panning')
    canvas.setMode('path')
    drawTriangle()
    expect(paths()).toHaveLength(1)
    expect(shape().getAttribute('d')).not.toBe(d)
  })

  it.each([
    ['changes its tool', () => other.setMode('rect')],
    ['is cleared', () => other.clear()]
  ])('goes on with the sub-path when another canvas %s', (_, change) => {
    change()
    expect(canvas.getMode()).toBe('path')
    drawTriangle()
    expect(paths()).toHaveLength(1)
    expect(shape().getAttribute('d')).not.toBe(d)
  })

  it('goes back to the select tool when undoing', () => {
    const modes = []
    const listener = (evt) => modes.push(evt.detail.getMode())
    document.addEventListener('modeChange', listener)
    canvas.undoMgr.undo()
    document.removeEventListener('modeChange', listener)
    expect(modes).toEqual(['select'])
    expect(canvas.getMode()).toBe('select')
    canvas.undoMgr.redo()
    canvas.setMode('path')
    drawTriangle()
    expect(shape().getAttribute('d')).toBe(d)
    expect(paths()).toHaveLength(2)
  })

  it('draws a new path after clearing the drawing', () => {
    canvas.clear()
    expect(canvas.getMode()).toBe('select')
    canvas.setMode('path')
    drawTriangle()
    expect(paths()).toHaveLength(1)
  })

  it('goes back to the select tool when opening another drawing', () => {
    canvas.setSvgString('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"/>', { resetDocument: true })
    expect(canvas.getMode()).toBe('select')
    canvas.setMode('path')
    drawTriangle()
    expect(paths()).toHaveLength(1)
  })
})
