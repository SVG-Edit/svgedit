import { vi } from 'vitest'
import * as drawnStyle from '../../src/editor/drawnStyle.js'
import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'
import extMarkers from '../../src/editor/extensions/ext-markers/ext-markers.js'

const line = (id, stroke = '#ff0000', attrs = '') => `<line id="${id}" x1="10" y1="20" x2="80" y2="90" stroke="${stroke}" ${attrs}/>`
const defs = id => `<defs><marker id="${id}" se_type="rightarrow"><path d="M0,0 L3,5 Z" fill="#ff0000" stroke="#ff0000"/></marker></defs>`
const svgSource = (body, definitions = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">${definitions}<g class="layer"><title>Layer 1</title>${body}</g></svg>`
const sharedEndMarkerDrawing = svgSource(
  line('owner', '#ff0000', 'marker-end="url(#mkr_end_owner)"') +
  line('borrower', '#00f', 'marker-end="url(#mkr_end_owner)"'),
  defs('mkr_end_owner')
)

let canvas, extension
const select = (...ids) => canvas.selectOnly(ids.map(id => canvas.getElement(id)), true)
const marker = (pos, value) => document.getElementById(`${pos}_marker_list_opts`).dispatchEvent(new CustomEvent('change', { detail: { value } }))
const attr = (id, name) => canvas.getElement(id).getAttribute(name)
const paint = (id, channel) => canvas.getElement(id).firstElementChild.getAttribute(channel)
const fill = id => paint(id, 'fill')
const undo = () => canvas.undoMgr.undo()
const redo = () => canvas.undoMgr.redo()
const reset = src => canvas.setSvgString(src)

beforeEach(async () => {
  document.body.innerHTML = '<div id="svg_editor"><div id="workarea"><div id="svgcanvas"></div></div><div id="tools_left"></div><div id="tools_top"></div></div>'
  // jsdom ignores SVG presentation attributes when computing stroke.
  const style = document.createElement('style')
  style.textContent = 'line[stroke="#ff0000"] { stroke: #ff0000 } line[stroke="#00f"] { stroke: #00f }'
  document.body.append(style)
  canvas = new SvgCanvas(document.getElementById('svgcanvas'), { dimensions: [640, 480] })
  extension = await extMarkers.init.call({ svgCanvas: canvas, i18next: { language: 'en', addResourceBundle () {}, t: key => key.endsWith('langList') ? [] : key } })
  extension.callback()
  canvas.bind('changed', (_win, elems) => extension.elementChanged({ elems }))
})

it.each([
  ['', 'fill="red" stroke="none"', 'red', 'none'],
  ['se_type="rightarrow"', 'fill="red" stroke="none"', '#ff0000', 'none'],
  ['se_type="rightarrow"', 'fill="none" stroke="red"', 'none', '#ff0000'],
  ['se_type="rightarrow_o"', 'fill="red"', '#ff0000', null],
  ['se_type="rightarrow"', 'fill="none" stroke="none"', 'none', 'none'],
  ['se_type="custom"', 'fill="none" stroke="red"', 'none', '#ff0000'],
  ['se_type="custom_o"', 'fill="blue"', '#ff0000', null]
])('keeps imported marker paint behavior with metadata %s', (type, paint, expectedFill, expectedStroke) => {
  reset(svgSource(line('shape', '#ff0000', 'marker-end="url(#mkr_end_shape)"'),
    `<defs><marker id="mkr_end_shape" ${type}><path d="M0,0 L3,5 Z" ${paint}/></marker></defs>`))
  extension.elementChanged({ elems: [canvas.getElement('shape')] })
  const child = canvas.getElement('mkr_end_shape').firstElementChild
  expect(child.getAttribute('fill')).toBe(expectedFill)
  expect(child.getAttribute('stroke')).toBe(expectedStroke)
})

it.each(['rightarrow', 'rightarrow_o'])('remembers the first stroke of a new %s across saving and undo', type => {
  // jsdom reports transparent black for stroke="none"; browsers report "none".
  const getStyle = drawnStyle.getDrawnStyle
  const spy = vi.spyOn(drawnStyle, 'getDrawnStyle').mockImplementation((el, prop) =>
    prop === 'stroke' && el.getAttribute(prop) === 'none' ? 'none' : getStyle(el, prop))
  try {
    reset(svgSource(line('shape', 'none')))
    select('shape')
    marker('end', type)
    const check = color => {
      expect(paint('mkr_end_shape', 'stroke')).toBe(color)
      expect(fill('mkr_end_shape')).toBe(type === 'rightarrow_o' ? 'none' : color)
    }
    check('none')
    reset(canvas.getSvgString())
    select('shape')
    canvas.setColor('stroke', '#ff0000')
    check('#ff0000')
    undo()
    check('none')
    redo()
    check('#ff0000')
  } finally {
    spy.mockRestore()
  }
})

it.each(['#ff0000', 'none'])('updates both selected shapes’ own end markers after reopening with stroke %s', initial => {
  const getStyle = drawnStyle.getDrawnStyle
  const spy = vi.spyOn(drawnStyle, 'getDrawnStyle').mockImplementation((el, prop) =>
    prop === 'stroke' && el.getAttribute(prop) === 'none' ? 'none' : getStyle(el, prop))
  try {
    const ids = ['one', 'two']
    reset(svgSource(ids.map(id => line(id, initial)).join('')))
    for (const id of ids) {
      select(id)
      marker('end', 'rightarrow')
    }
    reset(canvas.getSvgString())
    select(...ids)
    canvas.setColor('stroke', '#00f')
    const check = expected => {
      const saved = new DOMParser().parseFromString(canvas.getSvgString(), 'image/svg+xml')
      for (const id of ids) {
        expect(drawnStyle.getDrawnStyle(canvas.getElement(id), 'stroke')).toBe(expected)
        const child = saved.getElementById('mkr_end_' + id).firstElementChild
        expect(child.getAttribute('fill')).toBe(expected)
        expect(child.getAttribute('stroke')).toBe(expected)
      }
    }
    check('#0000ff')
    undo()
    check(initial)
    redo()
    check('#0000ff')
  } finally {
    spy.mockRestore()
  }
})

it('undo keeps the color of a shared marker whose id starts with the other line’s number', () => {
  reset(svgSource(line('shape', '#00f', 'marker-end="url(#mkr_end_2_shape)"') + line('2_shape', '#ff0000', 'marker-end="url(#mkr_end_2_shape)"'), defs('mkr_end_2_shape')))
  expect(attr('2_shape', 'marker-end')).toBe('url(#mkr_end_2_shape)')
  expect(fill('mkr_end_2_shape')).toBe('#ff0000')
  expect(paint('mkr_end_2_shape', 'stroke')).toBe('#ff0000')
  select('shape')
  marker('end', 'nomarker')
  undo()
  expect(attr('shape', 'marker-end')).toBe('url(#mkr_end_2_shape)')
  expect(fill('mkr_end_2_shape')).toBe('#ff0000')
  expect(paint('mkr_end_2_shape', 'stroke')).toBe('#ff0000')
})

it('adds a start marker in one undo step and retains the shared end marker', () => {
  reset(sharedEndMarkerDrawing)
  select('borrower')
  const before = canvas.undoMgr.getUndoStackSize()
  marker('start', 'box')
  expect(attr('borrower', 'marker-start')).toBe('url(#mkr_start_borrower)')
  expect(attr('borrower', 'marker-end')).toBe('url(#mkr_end_owner)')
  expect(canvas.undoMgr.getUndoStackSize()).toBe(before + 1)
  undo()
  expect(attr('borrower', 'marker-start')).toBeNull()
  expect(attr('borrower', 'marker-end')).toBe('url(#mkr_end_owner)')
  redo()
  expect(attr('borrower', 'marker-start')).toBe('url(#mkr_start_borrower)')
  expect(attr('borrower', 'marker-end')).toBe('url(#mkr_end_owner)')
  expect(fill('mkr_end_owner')).toBe('#ff0000')
})

it('keeps Redo available after choosing no marker for an already empty position', () => {
  reset(sharedEndMarkerDrawing)
  select('borrower')
  marker('start', 'box')
  undo()
  select('borrower')
  marker('start', 'nomarker')
  expect(attr('borrower', 'marker-start')).toBeNull()
  expect(canvas.undoMgr.getRedoStackSize()).toBe(1)
  redo()
  expect(attr('borrower', 'marker-start')).toBe('url(#mkr_start_borrower)')
  expect(attr('borrower', 'marker-end')).toBe('url(#mkr_end_owner)')
})

it('undoes and redoes marker edits at two positions after saving', () => {
  reset(sharedEndMarkerDrawing)
  select('borrower')
  marker('start', 'box')
  marker('end', 'nomarker')
  canvas.getSvgString()
  undo()
  expect(attr('borrower', 'marker-end')).toBe('url(#mkr_end_owner)')
  expect(attr('borrower', 'marker-start')).toBe('url(#mkr_start_borrower)')
  undo()
  expect(attr('borrower', 'marker-start')).toBeNull()
  canvas.getSvgString()
  redo()
  expect(attr('borrower', 'marker-start')).toBe('url(#mkr_start_borrower)')
  expect(attr('borrower', 'marker-end')).toBe('url(#mkr_end_owner)')
  redo()
  expect(attr('borrower', 'marker-end')).toBeNull()
  expect(attr('owner', 'marker-end')).toBe('url(#mkr_end_owner)')
  expect(fill('mkr_end_owner')).toBe('#ff0000')
})

it('restores a shared marker pruned on save after both lines removed it', () => {
  reset(sharedEndMarkerDrawing)
  select('borrower')
  marker('end', 'nomarker')
  select('owner')
  marker('end', 'nomarker')
  canvas.getSvgString()
  expect(canvas.getElement('mkr_end_owner')).toBeNull()
  undo()
  expect(attr('owner', 'marker-end')).toBe('url(#mkr_end_owner)')
  expect(attr('borrower', 'marker-end')).toBeNull()
  undo()
  expect(attr('borrower', 'marker-end')).toBe('url(#mkr_end_owner)')
  expect(fill('mkr_end_owner')).toBe('#ff0000')
})

it('adding, replacing, saving, and continuing a different branch works in one drawing', () => {
  reset(svgSource(line('shape')))
  select('shape')
  marker('end', 'rightarrow')
  marker('end', 'box')
  canvas.getSvgString()
  undo()
  canvas.getSvgString()
  undo()
  canvas.getSvgString()
  redo()
  redo()
  expect(attr('shape', 'marker-end')).toBe('url(#mkr2_end_shape)')
  undo()
  select('shape')
  marker('end', 'leftarrow')
  canvas.getSvgString()
  undo()
  redo()
  expect(attr('shape', 'marker-end')).toBe('url(#mkr2_end_shape)')
  expect(attr('mkr2_end_shape', 'se_type')).toBe('leftarrow')
})
