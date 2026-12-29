import { vi } from 'vitest'
import TopPanel from '../../src/editor/panels/TopPanel.js'
import { getRotationAngle } from '../../packages/svgcanvas/core/utilities.js'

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

// Runs the top bar update for one element and returns what its angle field shows
const shownAngle = (svgMarkup, id) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.innerHTML = svgMarkup
  document.body.append(svg)
  const elem = svg.querySelector(`#${id}`)

  const fields = new Map()
  vi.spyOn(document, 'getElementById').mockImplementation((fieldId) => {
    if (!fields.has(fieldId)) fields.set(fieldId, makeField())
    return fields.get(fieldId)
  })

  const svgCanvas = standIn({
    getCurrentDrawing: () => ({ getCurrentLayerName: () => 'Layer 1' }),
    getMode: () => 'select',
    getBlur: () => 0,
    getRotationAngle: (e, toRad) => getRotationAngle(e, toRad)
  })
  const editor = { selectedElement: elem, svgCanvas, configObj: { curConfig: { baseUnit: 'px' } } }

  new TopPanel(editor).updateContextPanel()

  const angle = Number(fields.get('angle').value)
  vi.restoreAllMocks()
  svg.remove()
  return angle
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
})
