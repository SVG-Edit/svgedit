import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'
import { showRepeatSelection } from '../../src/editor/dialogs/repeatSelection.js'
import en from '../../src/editor/locale/lang.en.js'

describe('Repeat Selection dialog', () => {
  let canvas, editor, layer

  beforeEach(() => {
    document.body.innerHTML = '<div id="svg_editor"><div id="workarea"><div id="svgcanvas"></div></div><div id="tools_left"></div></div>'
    canvas = new SvgCanvas(document.getElementById('svgcanvas'), {
      dimensions: [320, 240], initFill: { opacity: 0.5 }, initStroke: { width: 2 }
    })
    layer = canvas.getCurrentDrawing().getCurrentLayer()
    canvas.setMode('select')
    editor = {
      svgCanvas: canvas,
      $container: document.getElementById('svg_editor'),
      i18next: { t: key => key.split('.').reduce((obj, part) => obj[part], en) }
    }
    const menu = document.createElement('div')
    menu.id = 'main_button'
    menu.$menu = { close () {}, closeFinished: true }
    editor.$container.append(menu)
    // jsdom does not implement the native dialog lifecycle.
    HTMLDialogElement.prototype.showModal = function () { this.open = true }
    HTMLDialogElement.prototype.close = function () { this.dispatchEvent(new Event('close')) }
  })

  afterEach(() => {
    delete HTMLDialogElement.prototype.showModal
    delete HTMLDialogElement.prototype.close
    document.body.textContent = ''
  })

  const open = async () => {
    await showRepeatSelection(editor)
    return editor.$container.lastElementChild.shadowRoot
  }

  const selectRect = () => {
    const rect = canvas.addSVGElementsFromJson({ element: 'rect', attr: { id: 'label', x: 5, y: 10, width: 30, height: 20 } })
    canvas.selectOnly([rect], true)
    return rect
  }

  it('previews signed offsets without changing artwork, then creates one undoable grid', async () => {
    selectRect()
    const before = canvas.undoMgr.getUndoStackSize()
    const root = await open()
    const form = root.querySelector('form')
    const { columns, rows, stepX, stepY } = form.elements
    expect(root.querySelector('h2').textContent).toBe('Repeat Selection')
    expect(root.querySelectorAll('svg rect')).toHaveLength(6)
    columns.value = '4'
    rows.value = '1'
    stepX.value = '-42.5'
    form.dispatchEvent(new Event('input'))
    expect(stepY.disabled).toBe(true)
    expect(root.querySelector('svg rect:last-child').getAttribute('x')).toBe('-127.5')
    expect(layer.querySelectorAll('rect')).toHaveLength(1)
    expect(canvas.undoMgr.getUndoStackSize()).toBe(before)
    root.querySelector('[type=submit]').click()
    expect(root.host.isConnected).toBe(false)
    expect(layer.querySelectorAll('rect')).toHaveLength(4)
    expect(canvas.undoMgr.getUndoStackSize()).toBe(before + 1)
    canvas.undoMgr.undo()
    expect(layer.querySelectorAll('rect')).toHaveLength(1)
    canvas.undoMgr.redo()
    expect(layer.querySelectorAll('rect')).toHaveLength(4)
    const saved = new DOMParser().parseFromString(canvas.getSvgString(), 'image/svg+xml')
    expect(saved.documentElement.getAttribute('width')).toBe('320')
    expect(saved.querySelectorAll('rect')).toHaveLength(4)
  })

  it('blocks oversized grids and lets the user cancel without a change', async () => {
    const original = selectRect()
    const root = await open()
    const form = root.querySelector('form')
    form.elements.rows.value = '100'
    form.dispatchEvent(new Event('input'))
    expect(root.querySelector('[type=submit]').disabled).toBe(true)
    expect(root.querySelector('svg').hasAttribute('hidden')).toBe(true)
    root.querySelector('[type=button]').click()
    expect(root.host.isConnected).toBe(false)
    expect(canvas.getSelectedElements()[0]).toBe(original)
    expect(layer.querySelectorAll('rect')).toHaveLength(1)
  })

  it('keeps each copied label attached to its own path after saving and reopening', async () => {
    const content = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="320" height="240">' +
      '<g class="layer"><title>Labels</title><g id="label"><path id="curve" d="M0 20L40 20"/>' +
      '<text><textPath xlink:href="#curve">Label</textPath></text></g></g></svg>'
    expect(canvas.setSvgString(content, { resetDocument: true })).toBe(true)
    canvas.selectOnly([canvas.getElement('label')], true)
    const root = await open()
    root.querySelector('[type=submit]').click()
    expect(canvas.setSvgString(canvas.getSvgString(), { resetDocument: true })).toBe(true)
    const labels = canvas.getSvgContent().querySelectorAll('g.layer > g')
    expect(labels).toHaveLength(6)
    const ids = new Set()
    for (const group of labels) {
      const path = group.querySelector('path')
      ids.add(path.id)
      expect(canvas.getHref(group.querySelector('textPath'))).toBe('#' + path.id)
    }
    expect(ids.size).toBe(6)
  })

  it('measures a linked shape in the same coordinate system as its copies', async () => {
    const rect = selectRect()
    const link = document.createElementNS(rect.namespaceURI, 'a')
    link.setAttribute('transform', 'scale(2)')
    link.setAttribute('stroke', 'none')
    link.getBBox = () => ({ x: 0, y: 0, width: 30, height: 20 })
    rect.replaceWith(link)
    link.append(rect)
    const root = await open()
    const { width } = canvas.getStrokedBBox([link])
    expect(width).toBeGreaterThanOrEqual(60)
    expect(root.querySelector('form').elements.stepX.valueAsNumber).toBe(Math.ceil(width) + 10)
    expect(root.querySelector('svg rect').getAttribute('width')).toBe(String(width))
  })

  it('cannot apply an old preview to a different selection', async () => {
    selectRect()
    const root = await open()
    canvas.clearSelection()
    root.querySelector('[type=submit]').click()
    expect(root.querySelector('output').textContent).toBe(en.repeat.unavailable)
    expect(layer.querySelectorAll('rect')).toHaveLength(1)
  })

  it('explains how to start with an empty selection', async () => {
    const root = await open()
    expect(root.querySelector('output').textContent).toBe(en.repeat.empty)
    expect(root.querySelector('[type=submit]').disabled).toBe(true)
  })
})
