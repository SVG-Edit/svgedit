import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'

// Saving removes unused gradients, filters, markers and temporary import symbols.
// Undo and redo have to bring back those they need.
describe('undo and redo after a save', function () {
  let svgCanvas

  beforeEach(() => {
    document.body.innerHTML = `<div id="svg_editor">
      <div id="workarea"><div id="svgcanvas" style="visibility: hidden"></div></div>
      <div id="tools_left"></div>
    </div>`
    svgCanvas = new SvgCanvas(
      document.getElementById('svgcanvas'), {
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
      }
    )
  })

  const open = (defs, attributes) => {
    svgCanvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="640" height="480">
      <defs>${defs}</defs>
      <g class="layer"><title>Layer 1</title><rect id="shape" ${attributes} width="50" height="50"/></g>
    </svg>`)
    svgCanvas.selectOnly([svgCanvas.getElement('shape')])
  }
  const save = () => svgCanvas.getSvgString()
  const undo = () => svgCanvas.undoMgr.undo()
  const redo = () => svgCanvas.undoMgr.redo()

  const gradient = '<linearGradient id="gradient"><stop offset="0" stop-color="#f00"/></linearGradient>'

  it('updates the current layer before notifying change listeners', function () {
    open('', '')
    svgCanvas.createLayer('Draft')
    save()
    const layers = []
    svgCanvas.bind('changed', () => layers.push(svgCanvas.getCurrentDrawing().getCurrentLayerName()))

    undo()
    expect(new Set(layers)).toEqual(new Set(['Layer 1']))
    layers.length = 0
    redo()
    expect(new Set(layers)).toEqual(new Set(['Draft']))
  })

  it('brings back a gradient that a color had replaced', function () {
    open(gradient, 'fill="url(#gradient)"')
    svgCanvas.changeSelectedAttribute('fill', '#0f0')
    expect(save()).not.toContain('linearGradient')

    undo()
    expect(save()).toContain('<linearGradient id="gradient">')

    redo()
    expect(save()).not.toContain('linearGradient')
    undo()
    expect(save()).toContain('<linearGradient id="gradient">')
  })

  it('brings back a gradient that redo applies again', function () {
    open(gradient, 'fill="#0f0"')
    svgCanvas.changeSelectedAttribute('fill', 'url(#gradient)')
    undo()
    expect(save()).not.toContain('linearGradient')

    redo()
    expect(save()).toContain('<linearGradient id="gradient">')
  })

  it('brings back the gradient that another one takes its stops from', function () {
    open(`${gradient}<linearGradient id="turned" xlink:href="#gradient" x2="0" y2="1"/>`, 'fill="url(#turned)"')
    svgCanvas.deleteSelectedElements()
    expect(save()).not.toContain('linearGradient')

    undo()
    const saved = save()
    expect(saved).toContain('<linearGradient id="gradient">')
    expect(saved).toContain('id="turned"')
    expect(svgCanvas.getHref(svgCanvas.getElement('turned'))).toBe('#gradient')
  })

  it('follows a chain of gradients to its end', function () {
    const chain = Array.from({ length: 20 }, (_, i) => `<linearGradient id="g${i}" xlink:href="#g${i + 1}"/>`)
    open(`${chain.join('')}<linearGradient id="g20"/>`, 'fill="url(#g0)"')
    svgCanvas.deleteSelectedElements()
    expect(save()).not.toContain('linearGradient')

    undo()
    expect(save().match(/<linearGradient/g)).toHaveLength(21)
  })

  it('brings back a gradient whose id is no CSS identifier', function () {
    open(gradient.replace('"gradient"', '"1:a.b"'), 'fill="#0f0"')
    svgCanvas.changeSelectedAttribute('fill', 'url(#1:a.b)')
    undo()
    save()

    // The editor's own look-up can't handle such an id, so only the restoring runs
    const shape = svgCanvas.getElement('shape')
    shape.setAttribute('fill', 'url(#1:a.b)')
    svgCanvas.restoreRefElements(shape)
    expect(save()).toContain('<linearGradient id="1:a.b">')
  })

  it('restores both filters in a list after deleting and saving a shape', function () {
    const filters = '<filter id="soft_a"><feGaussianBlur stdDeviation="2"/></filter>' +
      '<filter id="soft_b"><feGaussianBlur stdDeviation="3"/></filter>'
    open(filters, 'filter="url(#soft_a) url(#soft%5Fb)"')
    svgCanvas.deleteSelectedElements()
    expect(save()).not.toContain('<filter')

    undo()
    expect(save().match(/<filter /g)).toHaveLength(2)
  })

  it('follows an encoded link to the gradient that supplies the stops', function () {
    open(gradient.replace('"gradient"', '"base_color"') + '<linearGradient id="derived" href="#base%5Fcolor"/>',
      'fill="url(#derived)"')
    svgCanvas.deleteSelectedElements()
    expect(save()).not.toContain('linearGradient')

    undo()
    expect(save()).toContain('id="base_color"')
  })

  it.each([
    ['paint%255Fa', 'paint%5Fa', 'paint_a'],
    ['%CF%80', '%CF%80', 'π']
  ])('restores the same gradient that saving chose for href="#%s"', function (href, target, other) {
    const defs = gradient.replace('"gradient"', `"${target}"`) + gradient.replace('"gradient"', `"${other}"`)
    open(`${defs}<linearGradient id="derived" href="#${href}"/>`, 'fill="url(#derived)"')
    svgCanvas.deleteSelectedElements()
    expect(save()).not.toContain('linearGradient')

    undo()
    expect(svgCanvas.getSvgContent().getElementById(target)).not.toBeNull()
    expect(svgCanvas.getSvgContent().getElementById(other)).toBeNull()
  })

  it('does not mix up two drawings that use the same id', function () {
    open(gradient, 'fill="#0f0"')
    save()

    open('', 'fill="url(#gradient)"')
    svgCanvas.deleteSelectedElements()
    undo()
    expect(save()).not.toContain('linearGradient')
  })

  it('keeps externally used symbols through explicit cleanup and save', function () {
    open(`<symbol id="mark"><rect width="10" height="10"/></symbol>
      <symbol id="pair"><use href="#mark"/><use href="#mark" x="16"/></symbol>
      <linearGradient id="unused"/>`, '')
    svgCanvas.removeUnusedDefElems()
    const saved = new DOMParser().parseFromString(save(), 'image/svg+xml')
    expect(saved.querySelectorAll('#pair use')).toHaveLength(2)
    expect(saved.querySelector('#mark rect')).not.toBeNull()
    expect(saved.getElementById('unused')).toBeNull()
  })

  it('keeps sprite symbols with their drawing through save, undo and redo', function () {
    open('<symbol id="clock"><svg width="8" height="8"><circle r="4"/></svg></symbol>', '')
    const depth = svgCanvas.undoMgr.getUndoStackSize()
    const read = () => new DOMParser().parseFromString(save(), 'image/svg+xml')
    expect(read().querySelector('#clock svg circle')).not.toBeNull()
    expect(svgCanvas.getSvgContent().querySelector('#clock svg circle')).not.toBeNull()
    expect(svgCanvas.undoMgr.getUndoStackSize()).toBe(depth)

    open('', '')
    expect(read().getElementById('clock')).toBeNull()
    undo()
    expect(read().querySelector('#clock svg circle')).not.toBeNull()
    redo()
    expect(read().getElementById('clock')).toBeNull()
  })

  it.each(['id="icons"', ''])('restores a nested SVG (%s) when undo brings back a use of its child', function (id) {
    svgCanvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100">
      <defs><svg ${id} width="100" height="60"><rect id="tile" width="35" height="32"/></svg></defs>
      <g class="layer"><title>Layer 1</title><use id="shape" href="#tile"/></g>
    </svg>`)
    svgCanvas.selectOnly([svgCanvas.getElement('shape')])
    svgCanvas.deleteSelectedElements()
    expect(save()).not.toContain('id="tile"')

    undo()
    expect(svgCanvas.getElement('tile')?.parentElement.localName).toBe('svg')
    expect(save()).toContain('id="tile"')
    redo()
    expect(save()).not.toContain('id="tile"')
    undo()
    expect(svgCanvas.getSvgContent().querySelectorAll('#tile')).toHaveLength(1)
  })

  it('restores the definition containing a description used by the restored shape', function () {
    open('<svg id="icons"><desc id="note">Map key</desc></svg>', 'aria-describedby="note"')
    svgCanvas.deleteSelectedElements()
    expect(save()).not.toContain('Map key')
    undo()
    expect(svgCanvas.getElement('note')?.textContent).toBe('Map key')
    expect(save()).toContain('Map key')
  })

  it('keeps the definitions of two drawings with the same nested id separate', function () {
    for (const name of ['First', 'Second']) {
      open(`<svg><title id="label">${name}</title></svg>`, 'aria-labelledby="label"')
      svgCanvas.deleteSelectedElements()
      expect(save()).not.toContain('id="label"')
    }
    undo()
    expect(svgCanvas.getElement('label')?.textContent).toBe('Second')
    undo() // Return to the previous drawing.
    undo()
    expect(svgCanvas.getElement('label')?.textContent).toBe('First')
    redo()
    redo()
    expect(svgCanvas.getElement('label')?.textContent).toBe('Second')
  })

  it('restores an inner definition under its original ancestors, even without ids', function () {
    open('<svg color="red"><g fill="currentColor"><svg><desc id="note">Map key</desc></svg></g></svg>', 'aria-describedby="note"')
    svgCanvas.deleteSelectedElements()
    expect(save()).not.toContain('Map key')

    undo()
    const selector = 'defs > svg[color="red"] > g[fill="currentColor"] > svg > desc'
    expect(svgCanvas.getSvgContent().querySelector(selector)?.textContent).toBe('Map key')
    svgCanvas.setSvgString(save())
    expect(svgCanvas.getSvgContent().querySelector(selector)?.textContent).toBe('Map key')
  })

  it('restores the missing label even if the editor has an overlay with its container id', function () {
    open('<svg id="icons"><title id="label">Map</title></svg>', 'aria-labelledby="label"')
    svgCanvas.deleteSelectedElements()
    save()
    const overlay = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    overlay.id = 'icons'
    svgCanvas.getSvgRoot().append(overlay)

    undo()
    expect(svgCanvas.getSvgContent().getElementById('label')?.textContent).toBe('Map')
    expect(overlay.id).toBe('icons')
    expect(svgCanvas.getSvgRoot().querySelectorAll('#icons')).toHaveLength(1)
  })

  it('keeps live ids and remaps links inside a restored definition on collision', function () {
    open('<svg><title id="label">Map</title><rect id="tile" width="10" height="10"/><use href="#tile"/></svg>', 'aria-labelledby="label"')
    svgCanvas.deleteSelectedElements()
    save()
    const drawing = svgCanvas.getSvgContent()
    const other = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    other.id = 'tile'
    drawing.append(other)

    undo()
    expect(drawing.getElementById('label')?.textContent).toBe('Map')
    expect(drawing.querySelectorAll('#tile')).toHaveLength(1)
    expect(drawing.getElementById('tile')).toBe(other)
    const tile = drawing.querySelector('defs rect')
    expect(svgCanvas.getHref(drawing.querySelector('defs use'))).toBe(`#${tile.id}`)
  })

  it('brings back an imported drawing', function () {
    const use = svgCanvas.importSvgString('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><circle r="4"/></svg>')
    svgCanvas.selectOnly([use])
    svgCanvas.deleteSelectedElements()
    expect(save()).not.toContain('<symbol')

    undo()
    const saved = save()
    expect(saved).toContain('<symbol')
    expect(saved).toContain('<circle')
    const symbol = svgCanvas.getSvgContent().querySelector('symbol')
    expect(svgCanvas.getHref(use)).toBe(`#${symbol.id}`)
  })

  it('brings back a filter before anything reacts to the change', function () {
    open('<filter id="blur"><feGaussianBlur stdDeviation="2"/></filter>', 'filter="url(#blur)"')
    svgCanvas.deleteSelectedElements()
    save()
    const found = []
    svgCanvas.bind('changed', () => { found.push(Boolean(svgCanvas.getElement('blur'))) })

    undo()
    expect(new Set(found)).toEqual(new Set([true]))
  })

  it('leaves the drawing alone when a reference never existed', function () {
    open('<filter><feGaussianBlur stdDeviation="2"/></filter>', 'fill="url(#missing)"')
    save()
    svgCanvas.deleteSelectedElements()
    undo()
    const saved = save()
    expect(saved).not.toContain('undefined')
    expect(saved).not.toContain('filter')
  })
})
