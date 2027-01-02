import { vi } from 'vitest'
import TopPanel from '../../src/editor/panels/TopPanel.js'
import Editor from '../../src/editor/Editor.js'
import { getRotationAngle } from '../../packages/svgcanvas/core/utilities.js'
import { getTransformList } from '../../packages/svgcanvas/core/math.js'
import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'

// Stand-in for any DOM element the top bar writes to
const makeField = () => ({
  value: '',
  disabled: false,
  style: {},
  classList: { add () {}, remove () {}, contains: () => false },
  setAttribute () {},
  getAttribute: () => null,
  removeAttribute () {},
  addEventListener () {},
  append () {}
})

// Unknown calls return another stand-in, so nested objects such as undoMgr work too
const standIn = (over) => new Proxy(function () {}, {
  get: (t, k) => (k in over ? over[k] : standIn({})),
  apply: () => standIn({})
})

// Builds an SVG with one element and returns the element plus the fake DOM fields
const setUp = (svgMarkup, id) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.innerHTML = svgMarkup
  document.body.append(svg)
  const elem = svg.querySelector(`#${id}`)

  const fields = new Map()
  vi.spyOn(document, 'getElementById').mockImplementation((fieldId) => {
    if (!fields.has(fieldId)) fields.set(fieldId, makeField())
    return fields.get(fieldId)
  })
  const cleanUp = () => {
    vi.restoreAllMocks()
    svg.remove()
  }
  return { elem, fields, cleanUp }
}

const svgCanvasStub = () => standIn({
  getCurrentDrawing: () => ({ getCurrentLayerName: () => 'Layer 1' }),
  getMode: () => 'select',
  getBlur: () => 0,
  getElementSize: () => ({ width: 10, height: 10 }),
  getRotationAngle: (e, toRad) => getRotationAngle(e, toRad)
})

// Runs the top bar update for one element and returns what its angle field shows
const shownAngle = (svgMarkup, id) => {
  const { elem, fields, cleanUp } = setUp(svgMarkup, id)
  const editor = { selectedElement: elem, svgCanvas: svgCanvasStub(), configObj: { curConfig: { baseUnit: 'px' } } }
  new TopPanel(editor).updateContextPanel()
  const angle = Number(fields.get('angle').value)
  cleanUp()
  return angle
}

// Runs the top bar update and returns whether its reorient button is disabled
const reorientDisabledInTopBar = (svgMarkup, id) => {
  const { elem, fields, cleanUp } = setUp(svgMarkup, id)
  const editor = { selectedElement: elem, svgCanvas: svgCanvasStub(), configObj: { curConfig: { baseUnit: 'px' } } }
  new TopPanel(editor).updateContextPanel()
  const disabled = fields.get('tool_reorient').disabled
  cleanUp()
  return disabled
}

// Runs the rotate-mode update (Editor.elementTransition) and returns whether reorient is disabled
const reorientDisabledInRotateMode = (svgMarkup, id) => {
  const { elem, fields, cleanUp } = setUp(svgMarkup, id)
  const disabledClass = new Set()
  fields.set('tool_reorient', makeField())
  fields.get('tool_reorient').classList = {
    add: (c) => disabledClass.add(c),
    remove: (c) => disabledClass.delete(c)
  }
  const svgCanvas = standIn({
    getMode: () => 'rotate',
    getRotationAngle: (e, toRad) => getRotationAngle(e, toRad)
  })
  const fakeEditor = { svgCanvas, multiselected: false }
  Editor.prototype.elementTransition.call(fakeEditor, window, [elem])
  const disabled = disabledClass.has('disabled')
  expect(fields.get('tool_reorient').disabled).toBe(disabled)
  cleanUp()
  return disabled
}

describe('top bar rotation field', () => {
  it('shows the summed angle of several rotate() transforms', () => {
    const svgMarkup = '<rect id="shape" x="0" y="0" width="100" height="50" transform="rotate(30) rotate(20)"/>'
    expect(shownAngle(svgMarkup, 'shape')).toBeCloseTo(50, 6)
  })

  it('keeps the angle of a single rotation and of an element without one', () => {
    const svgMarkup = '<rect id="one" x="0" y="0" width="10" height="10" transform="rotate(45 5 5)"/>' +
      '<rect id="none" x="0" y="0" width="10" height="10" transform="translate(3 4)"/>'
    expect(shownAngle(svgMarkup, 'one')).toBeCloseTo(45, 6)
    expect(shownAngle(svgMarkup, 'none')).toBe(0)
  })

  // Finding 1: a single rotation must show the value as written, not normalized
  it('shows a single rotation as written, without normalizing it', () => {
    const rect = (t) => `<rect id="shape" x="0" y="0" width="10" height="10" transform="${t}"/>`
    expect(shownAngle(rect('rotate(270)'), 'shape')).toBe(270)
    expect(shownAngle(rect('rotate(-180)'), 'shape')).toBe(-180)
    expect(shownAngle(rect('rotate(360)'), 'shape')).toBe(360)
  })

  // Finding 2: the reorient button follows the first rotation, as PathActions.reorient() does
  it('enables and disables the reorient button from the first rotation, as reorient() does', () => {
    // A rect keeps the top bar away from the path size code; the button rule is the same
    const path = (t) => `<rect id="p" x="0" y="0" width="10" height="10" transform="${t}"/>`
    // rotate(30) rotate(-30): reorient() acts (first rotation is 30), so the button must be enabled
    expect(reorientDisabledInTopBar(path('rotate(30) rotate(-30)'), 'p')).toBe(false)
    expect(reorientDisabledInRotateMode(path('rotate(30) rotate(-30)'), 'p')).toBe(false)
    // rotate(0) rotate(30): reorient() does nothing (first rotation is 0), so the button must be disabled
    expect(reorientDisabledInTopBar(path('rotate(0) rotate(30)'), 'p')).toBe(true)
    expect(reorientDisabledInRotateMode(path('rotate(0) rotate(30)'), 'p')).toBe(true)
  })
})

// Regression for mmy-001 (PR #1528): rotations that cancel around different centers.
// Pressing Enter on the unchanged angle must not move any corner of the rendered rect.
describe('Enter on the unchanged angle keeps the corners', () => {
  const RECT_MARKUP = 'rotate(90 240 200) matrix(1 .25 .5 1 -40 -25) rotate(-90 180 140)'
  let svgCanvas

  const createSvgCanvas = () => {
    document.body.textContent = ''
    const svgEditor = document.createElement('div')
    svgEditor.id = 'svg_editor'
    const svgcanvas = document.createElement('div')
    svgcanvas.id = 'svgcanvas'
    const workarea = document.createElement('div')
    workarea.id = 'workarea'
    workarea.append(svgcanvas)
    const toolsLeft = document.createElement('div')
    toolsLeft.id = 'tools_left'
    svgEditor.append(workarea, toolsLeft)
    document.body.append(svgEditor)
    svgCanvas = new SvgCanvas(svgcanvas, {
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
  }

  // Runs the top bar update on the real element and returns the fields it wrote
  const runTopBar = (elem) => {
    const fields = new Map()
    const spy = vi.spyOn(document, 'getElementById').mockImplementation((fieldId) => {
      if (!fields.has(fieldId)) fields.set(fieldId, makeField())
      return fields.get(fieldId)
    })
    const editor = { selectedElement: elem, svgCanvas, configObj: { curConfig: { baseUnit: 'px' } } }
    const topPanel = new TopPanel(editor)
    topPanel.updateContextPanel()
    // The mock stays on for the Enter handler, which also writes the reorient button; afterEach restores it
    expect(spy).toHaveBeenCalled()
    return { fields, topPanel }
  }

  // Rendered corners: the transform matrix (product of all transform items) applied to the current x, y, width, height
  const renderedCorners = (elem) => {
    const tlist = getTransformList(elem)
    let m = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }
    for (let i = 0; i < tlist.numberOfItems; i++) {
      const t = tlist.getItem(i).matrix
      m = {
        a: m.a * t.a + m.c * t.b,
        b: m.b * t.a + m.d * t.b,
        c: m.a * t.c + m.c * t.d,
        d: m.b * t.c + m.d * t.d,
        e: m.a * t.e + m.c * t.f + m.e,
        f: m.b * t.e + m.d * t.f + m.f
      }
    }
    const x = Number(elem.getAttribute('x'))
    const y = Number(elem.getAttribute('y'))
    const w = Number(elem.getAttribute('width'))
    const h = Number(elem.getAttribute('height'))
    return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([px, py]) => [
      m.a * px + m.c * py + m.e,
      m.b * px + m.d * py + m.f
    ])
  }

  beforeEach(() => {
    createSvgCanvas()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    document.body.textContent = ''
  })

  it('leaves all four corners in place after Enter without editing the shown angle', () => {
    const svg = svgCanvas.addSVGElementsFromJson({
      element: 'rect',
      attr: { id: 'shape', x: 180, y: 140, width: 80, height: 40, transform: RECT_MARKUP, fill: '#f00' }
    })
    svgCanvas.selectOnly([svg], true)

    const before = renderedCorners(svg)
    const { fields, topPanel } = runTopBar(svg)
    // Enter on the field: the change handler receives the shown value, as a string from the input
    const shown = fields.get('angle').value
    topPanel.changeRotationAngle({ target: { value: String(shown) } })
    const after = renderedCorners(svg)

    expect(after).toHaveLength(4)
    before.forEach(([x, y], i) => {
      expect(after[i][0]).toBeCloseTo(x, 6)
      expect(after[i][1]).toBeCloseTo(y, 6)
    })
  })
})
