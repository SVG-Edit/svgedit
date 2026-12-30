import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'

describe('blur-event', () => {
  let svgCanvas

  const createSvgCanvas = () => {
    document.body.textContent = ''
    const svgEditor = document.createElement('div')
    svgEditor.id = 'svg_editor'
    const svgcanvas = document.createElement('div')
    svgcanvas.style.visibility = 'hidden'
    svgcanvas.id = 'svgcanvas'
    const workarea = document.createElement('div')
    workarea.id = 'workarea'
    workarea.append(svgcanvas)
    const toolsLeft = document.createElement('div')
    toolsLeft.id = 'tools_left'
    svgEditor.append(workarea, toolsLeft)
    document.body.append(svgEditor)

    svgCanvas = new SvgCanvas(document.getElementById('svgcanvas'), {
      canvas_expansion: 3,
      dimensions: [640, 480],
      initFill: {
        color: 'FF0000',
        opacity: 1
      },
      initStroke: {
        width: 5,
        color: '000000',
        opacity: 1
      },
      initOpacity: 1,
      imgPath: '../editor/images',
      langPath: 'locale/',
      extPath: 'extensions/',
      extensions: [],
      initTool: 'select',
      wireframe: false
    })
  }

  beforeEach(() => {
    createSvgCanvas()
  })

  afterEach(() => {
    document.body.textContent = ''
  })

  it('does not create a filter or history when setting blur to 0 on a new element', () => {
    const rect = svgCanvas.addSVGElementsFromJson({
      element: 'rect',
      attr: {
        id: 'rect-blur-zero',
        x: 10,
        y: 20,
        width: 30,
        height: 40
      }
    })

    svgCanvas.selectOnly([rect], true)
    const undoSize = svgCanvas.undoMgr.getUndoStackSize()

    svgCanvas.setBlur(0, true)

    expect(rect.hasAttribute('filter')).toBe(false)
    expect(svgCanvas.getSvgContent().querySelector('#rect-blur-zero_blur')).toBeNull()
    expect(svgCanvas.undoMgr.getUndoStackSize()).toBe(undoSize)
  })

  it('creates a blur filter and records a single history entry', () => {
    const rect = svgCanvas.addSVGElementsFromJson({
      element: 'rect',
      attr: {
        id: 'rect-blur-create',
        x: 10,
        y: 20,
        width: 30,
        height: 40
      }
    })

    svgCanvas.selectOnly([rect], true)
    const undoSize = svgCanvas.undoMgr.getUndoStackSize()

    svgCanvas.setBlur(1.2, true)

    expect(rect.getAttribute('filter')).toBe('url(#rect-blur-create_blur)')
    const filter = svgCanvas.getSvgContent().querySelector('#rect-blur-create_blur')
    expect(filter).toBeTruthy()
    expect(filter.querySelector('feGaussianBlur').getAttribute('stdDeviation')).toBe('1.2')
    expect(svgCanvas.undoMgr.getUndoStackSize()).toBe(undoSize + 1)
  })

  it('removes blur and supports undo/redo', () => {
    const rect = svgCanvas.addSVGElementsFromJson({
      element: 'rect',
      attr: {
        id: 'rect-blur-undo',
        x: 10,
        y: 20,
        width: 30,
        height: 40
      }
    })

    svgCanvas.selectOnly([rect], true)
    svgCanvas.setBlur(2, true)

    const undoSize = svgCanvas.undoMgr.getUndoStackSize()
    svgCanvas.setBlur(0, true)

    expect(rect.hasAttribute('filter')).toBe(false)
    expect(svgCanvas.undoMgr.getUndoStackSize()).toBe(undoSize + 1)

    svgCanvas.undoMgr.undo()
    expect(rect.getAttribute('filter')).toBe('url(#rect-blur-undo_blur)')

    svgCanvas.undoMgr.redo()
    expect(rect.hasAttribute('filter')).toBe(false)
  })

  it('creates a separate blur filter when sharing a blur filter and keeps other shapes unchanged', () => {
    svgCanvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <defs><filter id="soft"><feGaussianBlur stdDeviation="2"/></filter></defs>
      <g class="layer"><title>Layer 1</title>
        <rect id="one" width="30" height="30" filter="url(#soft)"/>
        <rect id="two" x="60" width="30" height="30" filter="url(#soft)"/>
      </g>
    </svg>`)

    const one = svgCanvas.getSvgContent().querySelector('#one')
    const two = svgCanvas.getSvgContent().querySelector('#two')
    const soft = svgCanvas.getSvgContent().querySelector('#soft')

    svgCanvas.selectOnly([one], true)
    svgCanvas.setBlurNoUndo(5)
    expect(one.getAttribute('filter')).not.toBe('url(#soft)')
    expect(svgCanvas.getBlur(one)).toBe('5')
    expect(two.getAttribute('filter')).toBe('url(#soft)')
    expect(soft.querySelector('feGaussianBlur').getAttribute('stdDeviation')).toBe('2')
    expect(svgCanvas.getBlur(two)).toBe('2')

    // Reset to shared filter and test preview, commit, undo, and redo
    one.setAttribute('filter', 'url(#soft)')
    svgCanvas.getSvgContent().querySelector(`#${one.id}_blur`)?.remove()
    svgCanvas.undoMgr.resetUndoStack()

    svgCanvas.setBlur(4, false)
    expect(one.getAttribute('filter')).not.toBe('url(#soft)')
    expect(svgCanvas.getBlur(one)).toBe('4')
    expect(svgCanvas.getBlur(two)).toBe('2')

    svgCanvas.setBlurNoUndo(7)
    expect(svgCanvas.getBlur(one)).toBe('7')
    expect(svgCanvas.getBlur(two)).toBe('2')

    svgCanvas.setBlur(7, true)
    expect(svgCanvas.getBlur(one)).toBe('7')
    expect(svgCanvas.getBlur(two)).toBe('2')
    expect(soft.querySelector('feGaussianBlur').getAttribute('stdDeviation')).toBe('2')

    svgCanvas.undoMgr.undo()
    expect(one.getAttribute('filter')).toBe('url(#soft)')
    expect(svgCanvas.getBlur(one)).toBe('2')
    expect(svgCanvas.getBlur(two)).toBe('2')

    svgCanvas.undoMgr.redo()
    expect(one.getAttribute('filter')).not.toBe('url(#soft)')
    expect(svgCanvas.getBlur(one)).toBe('7')
    expect(svgCanvas.getBlur(two)).toBe('2')

    // Also verify single-step setBlur(7, true) on a shared filter
    one.setAttribute('filter', 'url(#soft)')
    svgCanvas.getSvgContent().querySelector(`#${one.id}_blur`)?.remove()
    svgCanvas.undoMgr.resetUndoStack()
    svgCanvas.selectOnly([one], true)
    svgCanvas.setBlur(7, true)
    expect(one.getAttribute('filter')).not.toBe('url(#soft)')
    expect(svgCanvas.getBlur(one)).toBe('7')
    expect(svgCanvas.getBlur(two)).toBe('2')
    expect(soft.querySelector('feGaussianBlur').getAttribute('stdDeviation')).toBe('2')
    svgCanvas.undoMgr.undo()
    expect(one.getAttribute('filter')).toBe('url(#soft)')
    expect(svgCanvas.getBlur(two)).toBe('2')
    svgCanvas.undoMgr.redo()
    expect(svgCanvas.getBlur(one)).toBe('7')
    expect(svgCanvas.getBlur(two)).toBe('2')
  })

  it('creates a separate blur filter instead of mutating a non-blur filter', () => {
    svgCanvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <defs>
        <filter id="offset"><feOffset dx="1" dy="1"/></filter>
        <filter id="composite"><feGaussianBlur stdDeviation="2"/><feOffset dx="2" dy="2"/></filter>
      </defs>
      <g class="layer"><title>Layer 1</title>
        <rect id="shifted" width="30" height="30" filter="url(#offset)"/>
        <rect id="shadowed" x="50" width="30" height="30" filter="url(#composite)"/>
      </g>
    </svg>`)

    const rect = svgCanvas.getSvgContent().querySelector('#shifted')
    const offset = svgCanvas.getSvgContent().querySelector('#offset')
    const feOffset = offset.querySelector('feOffset')

    svgCanvas.selectOnly([rect], true)
    svgCanvas.setBlur(7, true)

    expect(rect.getAttribute('filter')).toBe('url(#shifted_blur)')
    expect(svgCanvas.getBlur(rect)).toBe('7')
    expect(feOffset.hasAttribute('stdDeviation')).toBe(false)
    expect(feOffset.getAttribute('dx')).toBe('1')
    expect(feOffset.getAttribute('dy')).toBe('1')

    svgCanvas.undoMgr.undo()
    expect(rect.getAttribute('filter')).toBe('url(#offset)')
    expect(feOffset.hasAttribute('stdDeviation')).toBe(false)

    // Also verify direct setBlurNoUndo attaches a new blur filter instead of leaving url(#offset)
    svgCanvas.selectOnly([rect], true)
    svgCanvas.setBlurNoUndo(6)
    expect(rect.getAttribute('filter')).toBe('url(#shifted_blur)')
    expect(svgCanvas.getBlur(rect)).toBe('6')
    expect(feOffset.hasAttribute('stdDeviation')).toBe(false)

    // A composite filter (feGaussianBlur + feOffset) is also left untouched
    const shadowed = svgCanvas.getSvgContent().querySelector('#shadowed')
    const compositeBlur = svgCanvas.getSvgContent().querySelector('#composite feGaussianBlur')
    svgCanvas.selectOnly([shadowed], true)
    svgCanvas.setBlur(5, true)
    expect(shadowed.getAttribute('filter')).toBe('url(#shadowed_blur)')
    expect(svgCanvas.getBlur(shadowed)).toBe('5')
    expect(compositeBlur.getAttribute('stdDeviation')).toBe('2')
  })

  it('preserves authored filter region attributes across preview, commit, undo, and redo', () => {
    svgCanvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <defs>
        <filter id="custom" x="-10%" y="-15%" width="120%" height="130%">
          <feGaussianBlur stdDeviation="2"/>
        </filter>
        <filter id="tight">
          <feGaussianBlur stdDeviation="5"/>
        </filter>
      </defs>
      <g class="layer"><title>Layer 1</title>
        <rect id="framed" width="30" height="30" filter="url(#custom)"/>
        <rect id="unexpanded" x="50" width="30" height="30" filter="url(#tight)"/>
      </g>
    </svg>`)

    const framed = svgCanvas.getSvgContent().querySelector('#framed')
    const custom = svgCanvas.getSvgContent().querySelector('#custom')
    svgCanvas.undoMgr.resetUndoStack()
    svgCanvas.selectOnly([framed], true)

    svgCanvas.setBlur(5, false)
    svgCanvas.setBlurNoUndo(7)
    svgCanvas.setBlur(7, true)

    expect(framed.getAttribute('filter')).toBe('url(#framed_blur)')
    expect(svgCanvas.getBlur(framed)).toBe('7')
    expect(custom.getAttribute('x')).toBe('-10%')
    expect(custom.getAttribute('y')).toBe('-15%')
    expect(custom.getAttribute('width')).toBe('120%')
    expect(custom.getAttribute('height')).toBe('130%')
    expect(custom.querySelector('feGaussianBlur').getAttribute('stdDeviation')).toBe('2')

    svgCanvas.undoMgr.undo()
    expect(framed.getAttribute('filter')).toBe('url(#custom)')
    expect(svgCanvas.getBlur(framed)).toBe('2')
    expect(custom.getAttribute('x')).toBe('-10%')
    expect(custom.getAttribute('y')).toBe('-15%')
    expect(custom.getAttribute('width')).toBe('120%')
    expect(custom.getAttribute('height')).toBe('130%')

    svgCanvas.undoMgr.redo()
    expect(framed.getAttribute('filter')).toBe('url(#framed_blur)')
    expect(svgCanvas.getBlur(framed)).toBe('7')

    // Imported filter with stdDeviation > 3 and no authored region attributes also stays untouched
    const unexpanded = svgCanvas.getSvgContent().querySelector('#unexpanded')
    const tight = svgCanvas.getSvgContent().querySelector('#tight')
    svgCanvas.selectOnly([unexpanded], true)
    svgCanvas.setBlur(2, true)
    expect(unexpanded.getAttribute('filter')).toBe('url(#unexpanded_blur)')
    expect(tight.hasAttribute('x')).toBe(false)
    expect(tight.hasAttribute('y')).toBe(false)
    expect(tight.hasAttribute('width')).toBe(false)
    expect(tight.hasAttribute('height')).toBe(false)
    expect(tight.querySelector('feGaussianBlur').getAttribute('stdDeviation')).toBe('5')

    svgCanvas.undoMgr.undo()
    expect(unexpanded.getAttribute('filter')).toBe('url(#tight)')
    expect(tight.hasAttribute('x')).toBe(false)
    expect(svgCanvas.getBlur(unexpanded)).toBe('5')
  })

  it('tracks filter region attributes across the threshold for undo and redo', () => {
    svgCanvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <defs>
        <filter id="soft"><feGaussianBlur stdDeviation="2"/></filter>
        <filter id="wide" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="5"/>
        </filter>
      </defs>
      <g class="layer"><title>Layer 1</title>
        <rect id="one" width="30" height="30" filter="url(#soft)"/>
        <rect id="two" x="50" width="30" height="30" filter="url(#wide)"/>
      </g>
    </svg>`)

    const one = svgCanvas.getSvgContent().querySelector('#one')
    const soft = svgCanvas.getSvgContent().querySelector('#soft')
    const regionAttrs = ['x', 'y', 'width', 'height']

    // Direct <= 3 -> > 3
    svgCanvas.undoMgr.resetUndoStack()
    svgCanvas.selectOnly([one], true)
    svgCanvas.setBlur(7, true)

    expect(one.getAttribute('filter')).toBe('url(#soft)')
    expect(svgCanvas.getBlur(one)).toBe('7')
    expect(soft.getAttribute('x')).toBe('-50%')
    expect(soft.getAttribute('y')).toBe('-50%')
    expect(soft.getAttribute('width')).toBe('200%')
    expect(soft.getAttribute('height')).toBe('200%')

    // Verify the recorded BatchCommand itself tracks the filter region attributes
    const recordedCmd = svgCanvas.undoMgr.undoStack[svgCanvas.undoMgr.undoStackPointer - 1]
    const filterOffsetCmd = recordedCmd.stack.find((cmd) => cmd.elem === soft)
    expect(filterOffsetCmd).toBeTruthy()
    expect(filterOffsetCmd.oldValues).toEqual({ x: null, y: null, width: null, height: null })
    expect(filterOffsetCmd.newValues).toEqual({ x: '-50%', y: '-50%', width: '200%', height: '200%' })

    svgCanvas.undoMgr.undo()
    expect(one.getAttribute('filter')).toBe('url(#soft)')
    expect(svgCanvas.getBlur(one)).toBe('2')
    regionAttrs.forEach((attr) => {
      expect(soft.hasAttribute(attr)).toBe(false)
      expect(soft.getAttribute(attr)).toBeNull()
    })

    svgCanvas.undoMgr.redo()
    expect(one.getAttribute('filter')).toBe('url(#soft)')
    expect(svgCanvas.getBlur(one)).toBe('7')
    expect(soft.getAttribute('x')).toBe('-50%')
    expect(soft.getAttribute('y')).toBe('-50%')
    expect(soft.getAttribute('width')).toBe('200%')
    expect(soft.getAttribute('height')).toBe('200%')

    // Preview -> commit <= 3 -> > 3
    svgCanvas.undoMgr.undo()
    svgCanvas.undoMgr.resetUndoStack()
    svgCanvas.selectOnly([one], true)
    svgCanvas.setBlur(5, false)
    svgCanvas.setBlurNoUndo(7)
    svgCanvas.setBlur(7, true)

    expect(one.getAttribute('filter')).toBe('url(#soft)')
    expect(svgCanvas.getBlur(one)).toBe('7')
    expect(soft.getAttribute('x')).toBe('-50%')
    expect(soft.getAttribute('height')).toBe('200%')

    svgCanvas.undoMgr.undo()
    expect(svgCanvas.getBlur(one)).toBe('2')
    regionAttrs.forEach((attr) => {
      expect(soft.getAttribute(attr)).toBeNull()
    })

    svgCanvas.undoMgr.redo()
    expect(svgCanvas.getBlur(one)).toBe('7')
    expect(soft.getAttribute('x')).toBe('-50%')
    expect(soft.getAttribute('y')).toBe('-50%')
    expect(soft.getAttribute('width')).toBe('200%')
    expect(soft.getAttribute('height')).toBe('200%')

    // Preview across threshold and back down to original value produces no net region attributes or history
    svgCanvas.undoMgr.undo()
    svgCanvas.selectOnly([one], true)
    const baseUndoSize = svgCanvas.undoMgr.getUndoStackSize()
    svgCanvas.setBlur(5, false)
    svgCanvas.setBlurNoUndo(2)
    svgCanvas.setBlur(2, true)
    expect(svgCanvas.getBlur(one)).toBe('2')
    regionAttrs.forEach((attr) => {
      expect(soft.getAttribute(attr)).toBeNull()
    })
    expect(svgCanvas.undoMgr.getUndoStackSize()).toBe(baseUndoSize)

    // Reverse: > 3 with default region attributes going down to <= 3
    const two = svgCanvas.getSvgContent().querySelector('#two')
    const wide = svgCanvas.getSvgContent().querySelector('#wide')
    svgCanvas.undoMgr.resetUndoStack()
    svgCanvas.selectOnly([two], true)
    svgCanvas.setBlur(2.5, false)
    svgCanvas.setBlurNoUndo(2)
    svgCanvas.setBlur(2, true)

    expect(two.getAttribute('filter')).toBe('url(#wide)')
    expect(svgCanvas.getBlur(two)).toBe('2')
    regionAttrs.forEach((attr) => {
      expect(wide.getAttribute(attr)).toBeNull()
    })

    svgCanvas.undoMgr.undo()
    expect(two.getAttribute('filter')).toBe('url(#wide)')
    expect(svgCanvas.getBlur(two)).toBe('5')
    expect(wide.getAttribute('x')).toBe('-50%')
    expect(wide.getAttribute('y')).toBe('-50%')
    expect(wide.getAttribute('width')).toBe('200%')
    expect(wide.getAttribute('height')).toBe('200%')

    svgCanvas.undoMgr.redo()
    expect(svgCanvas.getBlur(two)).toBe('2')
    regionAttrs.forEach((attr) => {
      expect(wide.getAttribute(attr)).toBeNull()
    })
  })

  it('does not mutate a shared blur filter when the canvas is inside a connected shadow root', () => {
    const host = document.createElement('div')
    document.body.append(host)
    const shadow = host.attachShadow({ mode: 'open' })
    const shadowContainer = document.createElement('div')
    shadow.append(shadowContainer)

    try {
      const shadowCanvas = new SvgCanvas(shadowContainer, {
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

      shadowCanvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
        <defs><filter id="soft"><feGaussianBlur stdDeviation="2"/></filter></defs>
        <g class="layer"><title>Layer 1</title>
          <rect id="one" width="30" height="30" filter="url(#soft)"/>
          <rect id="two" x="60" width="30" height="30" filter="url(#soft)"/>
        </g>
      </svg>`)

      const one = shadowCanvas.getSvgContent().querySelector('#one')
      const two = shadowCanvas.getSvgContent().querySelector('#two')
      const soft = shadowCanvas.getSvgContent().querySelector('#soft')

      shadowCanvas.undoMgr.resetUndoStack()
      shadowCanvas.selectOnly([one], true)
      shadowCanvas.setBlur(7, true)

      expect(one.getAttribute('filter')).not.toBe('url(#soft)')
      expect(shadowCanvas.getBlur(one)).toBe('7')
      expect(shadowCanvas.getBlur(two)).toBe('2')
      expect(soft.querySelector('feGaussianBlur').getAttribute('stdDeviation')).toBe('2')

      shadowCanvas.undoMgr.undo()
      expect(one.getAttribute('filter')).toBe('url(#soft)')
      expect(shadowCanvas.getBlur(two)).toBe('2')

      shadowCanvas.undoMgr.redo()
      expect(shadowCanvas.getBlur(one)).toBe('7')
      expect(shadowCanvas.getBlur(two)).toBe('2')
    } finally {
      host.remove()
    }
  })
})
