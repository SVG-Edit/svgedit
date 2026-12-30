import { vi } from 'vitest'
import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'

const source = id => `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="120">
  <rect id="${id}" width="40" height="40"/>
</svg>`

const makeCanvas = () => {
  document.body.innerHTML = '<div id="svg_editor"><div id="workarea"><div id="svgcanvas"></div></div></div>'
  return new SvgCanvas(document.getElementById('svgcanvas'), { dimensions: [640, 480] })
}

it('a failed source edit restores the live nodes, drawing and pending redo', () => {
  const canvas = makeCanvas()
  canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="220" height="120">
    <g id="group"><rect id="original" width="40" height="40"/></g>
  </svg>`)
  canvas.setSvgString(source('later'))
  const history = canvas.undoMgr
  history.undo()
  const original = canvas.getSvgContent()
  const drawing = canvas.getCurrentDrawing()
  const shape = canvas.getElement('original')
  const group = canvas.getElement('group')
  canvas.setContext(group)
  expect(canvas.getCurrentGroup() === group).toBe(true)
  const undo = history.getUndoStackSize()
  canvas.setZoom(2)
  const measure = vi.spyOn(canvas, 'getStrokedBBox').mockImplementationOnce(() => {
    throw new Error('Could not measure the incoming drawing')
  })
  expect(canvas.setSvgString('<svg xmlns="http://www.w3.org/2000/svg"><circle r="10"/></svg>')).toBe(false)
  expect(measure).toHaveBeenCalledOnce()
  expect(canvas.getCurrentGroup() === group).toBe(true)
  expect(canvas.getSvgContent() === original).toBe(true)
  expect(canvas.getCurrentDrawing() === drawing).toBe(true)
  expect(shape.isConnected).toBe(true)
  expect(canvas.getZoom()).toBe(2)
  expect(history.getUndoStackSize()).toBe(undo)
  expect(history.getRedoStackSize()).toBe(1)
  canvas.leaveContext()
  history.redo()
  expect(canvas.getElement('later')).toBeTruthy()
  history.undo()
  expect(canvas.getElement('original') === shape).toBe(true)
})

it('a failed notification cannot turn a committed edit into a rejected one', () => {
  const canvas = makeCanvas()
  canvas.setSvgString(source('original'))
  const listener = vi.fn(() => { throw new Error('Extension failed') })
  canvas.bind('sourcechanged', listener)
  expect(canvas.setSvgString(source('later'))).toBe(true)
  expect(listener).toHaveBeenCalledOnce()
  canvas.bind('sourcechanged', null)
  expect(canvas.getElement('later')).toBeTruthy()
  canvas.undoMgr.undo()
  expect(canvas.getElement('original')).toBeTruthy()
  canvas.undoMgr.redo()
  expect(canvas.getElement('later')).toBeTruthy()
})
