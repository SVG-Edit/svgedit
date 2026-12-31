import { vi } from 'vitest'
import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'
import { getTransformList } from '../../packages/svgcanvas/core/math.js'
import { repeatCount } from '../../packages/svgcanvas/core/repeat.js'

const grid = { columns: 3, rows: 2, stepX: -22.5, stepY: 16.25 }

describe('repeat grid dimensions', () => {
  it('counts new cells and accepts zero steps along unused axes', () => {
    expect(repeatCount(grid)).toBe(5)
    expect(repeatCount({ columns: 100, rows: 1, stepX: 10, stepY: 0 })).toBe(99)
    expect(repeatCount({ columns: 1, rows: 2, stepX: 0, stepY: -1 })).toBe(1)
  })

  it.each([
    null,
    { columns: 0 },
    { columns: '2' },
    { columns: 2.5 },
    { columns: 51 },
    { rows: -1 },
    { stepX: 0 },
    { stepY: 0 },
    { stepX: '10' },
    { stepY: NaN },
    { stepY: Infinity },
    { stepX: Number.MAX_VALUE },
    { stepX: 2e38 },
    { stepX: Number.MIN_VALUE }
  ])('rejects an invalid grid change %o', patch => {
    expect(repeatCount(patch === null ? patch : { ...grid, ...patch })).toBe(0)
  })
})

describe('repeat selection', () => {
  let canvas

  const load = artwork => {
    const input = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240">
      <g class="layer"><title>Art</title>${artwork}</g>
    </svg>`
    expect(canvas.setSvgString(input, { resetDocument: true })).toBe(true)
    canvas.undoMgr.resetUndoStack()
    return canvas.getDrawing().getCurrentLayer()
  }

  beforeEach(() => {
    document.body.innerHTML = '<div id="svg_editor"><div id="workarea"><div id="svgcanvas"></div></div><div id="tools_left"></div></div>'
    canvas = new SvgCanvas(document.getElementById('svgcanvas'))
  })

  it('repeats sibling artwork in paint order with independent references and one undo step', () => {
    const layer = load(`
      <rect id="source" x="8" y="5" width="25" height="20" fill="blue"/>
      <use id="instance" href="#source" x="50" transform="scale(2)"/>
    `)
    const source = canvas.getElement('source')
    const instance = canvas.getElement('instance')
    canvas.setZoom(2.5)
    canvas.selectOnly([instance, source])
    canvas.setClipboardData('existing clipboard data')
    const before = layer.innerHTML
    const changes = vi.fn()
    canvas.bind('changed', changes)

    expect(canvas.repeatSelection(grid)).toBe(5)
    const copies = Array.from(layer.children).slice(3)
    expect(copies).toHaveLength(10)
    expect(new Set(canvas.getSelectedElements())).toEqual(new Set(copies))
    expect(new Set([source, instance, ...copies].map(elem => elem.id)).size).toBe(12)
    expect(canvas.getClipboardData()).toBe('existing clipboard data')
    expect(canvas.undoMgr.getUndoStackSize()).toBe(1)
    expect(changes).toHaveBeenCalledTimes(1)

    const offsets = [[-22.5, 0], [-45, 0], [0, 16.25], [-22.5, 16.25], [-45, 16.25]]
    for (const [i, [x, y]] of offsets.entries()) {
      const [shape, use] = copies.slice(i * 2, i * 2 + 2)
      expect([shape.localName, use.localName]).toEqual(['rect', 'use'])
      expect(use.getAttribute('href')).toBe('#' + shape.id)
      expect(canvas.getDataStorage().get(use, 'ref')).toBe(shape)
      const { e, f } = getTransformList(shape).getItem(0).matrix
      expect([e, f]).toEqual([x, y])
      const transforms = getTransformList(use)
      const start = transforms.getItem(0).matrix
      const end = transforms.getItem(transforms.numberOfItems - 1).matrix
      expect([start.e, start.f]).toEqual([x, y])
      expect([end.e, end.f]).toEqual([0 - x, 0 - y])
    }
    const after = layer.innerHTML
    canvas.undoMgr.undo()
    expect(layer.innerHTML).toBe(before)
    expect(changes).toHaveBeenCalledTimes(2)
    canvas.undoMgr.redo()
    expect(layer.innerHTML).toBe(after)
    expect(changes).toHaveBeenCalledTimes(3)
    expect(canvas.getClipboardData()).toBe('existing clipboard data')
  })

  it('repeats inside the active group in local units and retains existing shape transforms', () => {
    load('<g id="group" transform="scale(2)"><rect id="box" width="20" height="10"/></g>')
    const group = canvas.getElement('group')
    const box = canvas.getElement('box')
    box.setAttribute('transform', 'rotate(30)')
    canvas.setContext('group')
    canvas.selectOnly([box])

    expect(canvas.repeatSelection({ columns: 1, rows: 2, stepX: 0, stepY: 35 })).toBe(1)
    expect(group.children).toHaveLength(2)
    expect(group.getAttribute('transform')).toBe('scale(2)')
    const list = getTransformList(group.lastElementChild)
    expect(list.getItem(0).matrix.f).toBe(35)
    expect(list.getItem(1).angle).toBe(30)
    expect(box.getAttribute('transform')).toBe('rotate(30)')
  })

  it('keeps the selected link wrapper and legacy clone working', () => {
    const layer = load('<a id="link" href="page.svg"><rect id="box" width="20" height="10"/></a>')
    const link = canvas.getElement('link')
    const box = canvas.getElement('box')
    canvas.selectOnly([box])

    expect(canvas.repeatSelection({ columns: 2, rows: 1, stepX: 25, stepY: 0 })).toBe(1)
    const repeated = link.nextElementSibling
    expect(repeated.localName).toBe('a')
    expect(repeated.getAttribute('href')).toBe('page.svg')
    expect(canvas.getSelectedElements().filter(Boolean)).toEqual([repeated.firstElementChild])
    canvas.undoMgr.undo()
    canvas.selectOnly([box])

    canvas.cloneSelectedElements(0, 0)
    expect(layer.querySelectorAll('a')).toHaveLength(2)
    expect(link.nextElementSibling.getAttribute('href')).toBe('page.svg')
    expect(canvas.undoMgr.getUndoStackSize()).toBe(1)
  })

  it('leaves the drawing and history alone for empty, invalid, or mixed-parent selections', () => {
    const layer = load('<rect id="box" width="30" height="10"/><g><rect id="nested" width="20" height="20"/></g>')
    const box = canvas.getElement('box')
    const nested = canvas.getElement('nested')
    const before = layer.innerHTML
    expect(canvas.repeatSelection(grid)).toBe(0)
    canvas.selectOnly([box])
    expect(canvas.repeatSelection({ ...grid, columns: 1, rows: 1 })).toBe(0)
    expect(canvas.repeatSelection({ ...grid, rows: 51 })).toBe(0)
    expect(canvas.getSelectedElements().filter(Boolean)).toEqual([box])
    canvas.selectOnly([nested, box])
    const selected = [...canvas.getSelectedElements()]
    expect(selected.filter(Boolean)).toHaveLength(2)
    expect(canvas.repeatSelection(grid)).toBe(0)
    expect(canvas.getSelectedElements()).toEqual(selected)
    expect(layer.innerHTML).toBe(before)
    expect(canvas.undoMgr.getUndoStackSize()).toBe(0)
  })

  it('rejects a CSS transform that would override the repeat offset', () => {
    const layer = load('<rect id="box" width="30" height="10"/>')
    const box = canvas.getElement('box')
    box.style.transform = 'translateX(10px)'
    canvas.selectOnly([box])
    const before = layer.innerHTML

    expect(canvas.repeatSelection(grid)).toBe(0)
    expect(layer.innerHTML).toBe(before)
    expect(canvas.getSelectedElements().filter(Boolean)).toEqual([box])
    expect(canvas.undoMgr.getUndoStackSize()).toBe(0)
  })

  it('refuses to repeat artwork on a locked layer', () => {
    const layer = load('<rect id="box" width="30" height="10"/>')
    const drawing = canvas.getDrawing()
    drawing.createLayer('Other')
    drawing.setCurrentLayer('Other')
    expect(drawing.setLayerLocked('Art', true)).toBe(true)
    // Model stale API context and selection after the locking flow clears them.
    canvas.setCurrentGroup(layer)
    canvas.setSelectedElements(0, canvas.getElement('box'))
    const before = canvas.getSvgContent().innerHTML

    expect(canvas.repeatSelection(grid)).toBe(0)
    expect(canvas.getSvgContent().innerHTML).toBe(before)
    expect(layer.querySelectorAll('rect')).toHaveLength(1)
    expect(canvas.undoMgr.getUndoStackSize()).toBe(0)
  })

  it('caps the number of DOM nodes copied by a single repeat', () => {
    const children = '<rect width="20" height="10"/>'.repeat(51)
    const layer = load(`<g id="group">${children}</g>`)
    const group = canvas.getElement('group')
    canvas.selectOnly([group])
    const before = layer.innerHTML

    expect(canvas.repeatSelection({ columns: 100, rows: 1, stepX: 10, stepY: 0 })).toBe(0)
    expect(layer.innerHTML).toBe(before)
    expect(canvas.getSelectedElements().filter(Boolean)).toEqual([group])
    expect(canvas.undoMgr.getUndoStackSize()).toBe(0)
  })

  it('rejects a stylesheet transform on a repeated root', () => {
    const layer = load('<rect id="box" width="30" height="10"/>')
    const box = canvas.getElement('box')
    const style = document.createElementNS(box.namespaceURI, 'style')
    style.textContent = '#box { transform: none }'
    canvas.getSvgContent().prepend(style)
    canvas.selectOnly([box])
    const before = layer.innerHTML

    expect(canvas.repeatSelection(grid)).toBe(0)
    expect(layer.innerHTML).toBe(before)
    expect(canvas.getSelectedElements().filter(Boolean)).toEqual([box])
    expect(canvas.undoMgr.getUndoStackSize()).toBe(0)
  })

  // Use a document stylesheet for the CSS cascade that jsdom lacks on SVG style elements.
  const withDrawingStyle = (text, check) => {
    const css = document.createElement('style')
    css.textContent = text
    document.head.append(css)
    const root = canvas.getSvgContent()
    const sheet = document.createElementNS(root.namespaceURI, 'style')
    sheet.textContent = text
    root.prepend(sheet)
    vi.stubGlobal('CSSStyleSheet', class {
      replaceSync () { this.cssRules = css.sheet.cssRules }
    })
    try {
      check()
    } finally {
      vi.unstubAllGlobals()
      css.remove()
      sheet.remove()
    }
  }

  it('preserves ID-based paint on a group and its descendants with cell-local gradients', () => {
    const layer = load('<g id="label"><defs><linearGradient id="ink"><stop stop-color="red"/></linearGradient></defs><rect width="20" height="10"/></g>')
    const group = canvas.getElement('label')
    withDrawingStyle('#label { stroke: blue; opacity:.5; stroke-dasharray: 5 2 } #label > rect { fill: url(#ink) }', () => {
      canvas.selectOnly([group])
      expect(canvas.repeatSelection({ columns: 2, rows: 1, stepX: 30, stepY: 0 })).toBe(1)
      const copy = layer.lastElementChild
      const gradient = copy.querySelector('linearGradient')
      expect(gradient.id).not.toBe('ink')
      expect(copy.getAttribute('stroke')).toBe(getComputedStyle(group).stroke)
      expect(copy.getAttribute('stroke-dasharray')).toBe('5 2')
      expect(copy.getAttribute('opacity')).toBe('0.5')
      const rect = copy.querySelector('rect')
      expect(rect.getAttribute('fill')).toContain('#' + gradient.id)
      canvas.selectOnly([rect], true)
      canvas.setColor('fill', '#008800')
      expect(rect.getAttribute('fill')).toBe('#008800')
      expect(rect.style.fill).toBe('')
      expect(group.style.stroke).toBe('')
    })
  })

  it('retains the winning ID color when a class also sets an important fill', () => {
    const layer = load('<rect class="tag" id="label" width="20" height="10"/>')
    withDrawingStyle('.tag { fill: blue !important } #label { fill: red !important }', () => {
      const original = canvas.getElement('label')
      canvas.selectOnly([original])
      expect(canvas.repeatSelection(grid)).toBe(5)
      const copy = layer.lastElementChild
      expect(getComputedStyle(copy).fill).toBe(getComputedStyle(original).fill)
      expect(getComputedStyle(copy).fill).toBe('rgb(255, 0, 0)')
    })
  })

  it('leaves mixed text and its independently selected curve untouched', () => {
    const layer = load('<path id="curve" d="M0 0L50 0"/><text id="label">Prefix <textPath href="#curve">Label</textPath></text>')
    canvas.selectOnly([canvas.getElement('curve'), canvas.getElement('label')])
    const before = layer.innerHTML
    expect(canvas.repeatSelection(grid)).toBe(0)
    expect(layer.innerHTML).toBe(before)
    expect(canvas.undoMgr.getUndoStackSize()).toBe(0)
    const group = document.createElementNS(layer.namespaceURI, 'g')
    group.append(canvas.getElement('curve'), canvas.getElement('label'))
    layer.append(group)
    canvas.selectOnly([group])
    expect(canvas.repeatSelection(grid)).toBe(5)
    const copy = layer.lastElementChild
    expect(canvas.getHref(copy.querySelector('textPath'))).toBe('#' + copy.querySelector('path').id)
  })

  it('rolls back all copies when a later insertion fails', () => {
    const layer = load('<rect id="box" width="30" height="10"/>')
    const box = canvas.getElement('box')
    canvas.selectOnly([box])
    const snapshot = layer.innerHTML
    const append = layer.append.bind(layer)
    const insertion = vi.spyOn(layer, 'append')
      .mockImplementationOnce(append)
      .mockImplementationOnce(copy => {
        append(copy)
        throw new Error('Could not insert the second copy')
      })
    try {
      expect(canvas.repeatSelection(grid)).toBe(0)
    } finally {
      insertion.mockRestore()
    }
    expect(layer.innerHTML).toBe(snapshot)
    expect(canvas.getSelectedElements().filter(Boolean)).toEqual([box])
    expect(canvas.undoMgr.getUndoStackSize()).toBe(0)
  })
})
