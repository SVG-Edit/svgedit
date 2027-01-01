import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'
import { NS } from '../../packages/svgcanvas/core/namespaces.js'
import { getTransformList } from '../../packages/svgcanvas/core/math.js'

describe('selected-elem', () => {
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
    sessionStorage.clear()
    localStorage.clear()
  })

  afterEach(() => {
    document.body.textContent = ''
    sessionStorage.clear()
    localStorage.clear()
  })

  it('renames ID selectors without changing colors or unrelated selectors', () => {
    const shape = svgCanvas.addSVGElementsFromJson({ element: 'rect', attr: { id: 'fff', width: 40, height: 40 } })
    const style = document.createElementNS(NS.SVG, 'style')
    style.textContent = '#fff, [id="fff"], [id = fff ], [id^=fff], #fff2 { fill: #fff }'
    shape.after(style)
    svgCanvas.changeSelectedAttribute('id', 'panel.1', [shape])
    svgCanvas.changeSelectedAttribute('id', 'label', [shape])
    expect(style.textContent).toBe('#label, [id="label"], [id = label ], [id^=fff], #fff2 { fill: #fff }')
  })

  it('quotes a renamed local link inside both kinds of CSS strings', () => {
    const shape = svgCanvas.addSVGElementsFromJson({ element: 'rect', attr: { id: 'stop', width: 40, height: 40 } })
    const link = document.createElementNS(NS.SVG, 'a')
    link.setAttribute('href', '#stop')
    const style = document.createElementNS(NS.SVG, 'style')
    style.textContent = 'a[href="#stop"], a[href=\'#stop\'] { fill: red }'
    shape.parentNode.append(link, style)
    svgCanvas.changeSelectedAttribute('id', 'a"\'\\b', [shape])
    expect(style.textContent).toBe(String.raw`a[href="#a\22 \27 \5c b"], a[href='#a\22 \27 \5c b'] { fill: red }`)
    svgCanvas.undoMgr.undo()
    expect(style.textContent).toBe('a[href="#stop"], a[href=\'#stop\'] { fill: red }')
  })

  it('only relinks effective local use references and restores an absent href on undo', () => {
    const shape = svgCanvas.addSVGElementsFromJson({ element: 'rect', attr: { id: 'original', width: 40, height: 40 } })
    const use = (href, legacy) => {
      const el = document.createElementNS(NS.SVG, 'use')
      if (href !== null) el.setAttribute('href', href)
      if (legacy) el.setAttributeNS(NS.XLINK, 'xlink:href', legacy)
      shape.after(el)
      return el
    }
    const legacy = use(null, '#original')
    const modern = use('#other', '#original')
    const external = use('drawing.svg#original')
    svgCanvas.changeSelectedAttribute('id', 'renamed', [shape])

    expect(svgCanvas.getHref(legacy)).toBe('#renamed')
    expect(svgCanvas.getDataStorage().get(legacy, 'ref')).toBe(shape)
    expect(modern.getAttribute('href')).toBe('#other')
    expect(modern.getAttributeNS(NS.XLINK, 'href')).toBe('#original')
    expect(svgCanvas.getHref(external)).toBe('drawing.svg#original')
    svgCanvas.undoMgr.undo()
    expect(legacy.hasAttribute('href')).toBe(false)
    expect(legacy.getAttributeNS(NS.XLINK, 'href')).toBe('#original')
    svgCanvas.undoMgr.redo()
    expect(svgCanvas.getHref(legacy)).toBe('#renamed')
  })

  it('restores legacy text paths without rewriting unrelated links on rename', () => {
    const path = svgCanvas.addSVGElementsFromJson({ element: 'path', attr: { id: 'track', d: 'M10 10 L90 20' } })
    const text = document.createElementNS(NS.SVG, 'text')
    path.after(text)
    const legacy = document.createElementNS(NS.SVG, 'textPath')
    legacy.setAttributeNS(NS.XLINK, 'xlink:href', '#%74rack')
    const other = legacy.cloneNode()
    other.setAttribute('href', '#different')
    const both = legacy.cloneNode()
    both.setAttribute('href', '#track')
    const external = document.createElementNS(NS.SVG, 'textPath')
    external.setAttribute('href', 'drawing.svg#track')
    text.append(legacy, other, both, external)

    svgCanvas.changeSelectedAttribute('id', 'route', [path])
    expect(svgCanvas.getHref(legacy)).toBe('#route')
    expect(legacy.getAttributeNS(NS.XLINK, 'href')).toBe('#route')
    expect(both.getAttributeNS(NS.XLINK, 'href')).toBe('#route')
    expect(svgCanvas.getHref(other)).toBe('#different')
    expect(other.getAttributeNS(NS.XLINK, 'href')).toBe('#%74rack')
    expect(svgCanvas.getHref(external)).toBe('drawing.svg#track')
    svgCanvas.undoMgr.undo()
    expect(legacy.hasAttribute('href')).toBe(false)
    expect(svgCanvas.getHref(legacy)).toBe('#%74rack')
    expect(both.getAttribute('href')).toBe('#track')
    expect(both.getAttributeNS(NS.XLINK, 'href')).toBe('#%74rack')
    svgCanvas.undoMgr.redo()
    expect(svgCanvas.getHref(legacy)).toBe('#route')
    expect(legacy.getAttributeNS(NS.XLINK, 'href')).toBe('#route')
  })

  it('publishes only a complete change when undoing and redoing a rename with uses', () => {
    const shape = svgCanvas.addSVGElementsFromJson({ element: 'rect', attr: { id: 'original', width: 40, height: 40 } })
    const instances = Array.from({ length: 2 }, () => {
      const use = document.createElementNS(NS.SVG, 'use')
      use.setAttribute('href', '#original')
      shape.after(use)
      return use
    })
    svgCanvas.changeSelectedAttribute('id', 'renamed', [shape])
    const content = svgCanvas.getSvgContent()
    const changes = []
    svgCanvas.bind('changed', (win, elems) => {
      changes.push({
        id: shape.id,
        hrefs: instances.map(use => svgCanvas.getHref(use)),
        resolved: instances.every(use => content.getElementById(svgCanvas.getHref(use).slice(1)) === shape),
        cached: instances.every(use => svgCanvas.getDataStorage().get(use, 'ref') === shape),
        elems: new Set(elems)
      })
    })
    const completeChange = id => ({
      id,
      hrefs: [`#${id}`, `#${id}`],
      resolved: true,
      cached: true,
      elems: new Set([shape, ...instances])
    })
    // Ensure the post-history refresh, not stale data from the initial rename,
    // supplies the cache observed by the changed listener.
    instances.forEach(use => svgCanvas.getDataStorage().remove(use, 'ref'))
    svgCanvas.undoMgr.undo()
    expect(changes).toEqual([completeChange('original')])
    changes.length = 0
    instances.forEach(use => svgCanvas.getDataStorage().remove(use, 'ref'))
    svgCanvas.undoMgr.redo()
    expect(changes).toEqual([completeChange('renamed')])
  })

  it('keeps the normal child and batch notifications for a rename without uses', () => {
    const shape = svgCanvas.addSVGElementsFromJson({ element: 'rect', attr: { id: 'original', width: 40, height: 40 } })
    svgCanvas.changeSelectedAttribute('id', 'renamed', [shape])
    const changes = []
    svgCanvas.bind('changed', (win, elems) => changes.push({ id: shape.id, elems }))
    svgCanvas.undoMgr.undo()
    expect(changes).toEqual([
      { id: 'original', elems: [shape] },
      { id: 'original', elems: [shape] }
    ])
    changes.length = 0
    svgCanvas.undoMgr.redo()
    expect(changes).toEqual([
      { id: 'renamed', elems: [shape] },
      { id: 'renamed', elems: [shape] }
    ])
  })

  it('does not relink raw whitespace that browsers interpret differently', () => {
    const shape = svgCanvas.addSVGElementsFromJson({ element: 'rect', attr: { id: 'a ', width: 40, height: 40 } })
    const other = svgCanvas.addSVGElementsFromJson({ element: 'rect', attr: { id: 'a', width: 20, height: 20 } })
    const instance = href => {
      const use = document.createElementNS(NS.SVG, 'use')
      use.setAttribute('href', href)
      other.after(use)
      return use
    }
    const trailing = instance('#%61 ')
    const embedded = instance('#a\t')
    const escaped = instance('#a%20')
    svgCanvas.changeSelectedAttribute('id', 'renamed', [shape])
    expect(svgCanvas.getHref(trailing)).toBe('#%61 ')
    expect(svgCanvas.getHref(embedded)).toBe('#a\t')
    expect(svgCanvas.getHref(escaped)).toBe('#renamed')
    svgCanvas.undoMgr.undo()
    expect(svgCanvas.getHref(escaped)).toBe('#a%20')
    expect(svgCanvas.getDataStorage().get(escaped, 'ref')).toBe(shape)
  })

  it('relinks percent-escaped local IDs without confusing literal percent IDs', () => {
    const shape = svgCanvas.addSVGElementsFromJson({ element: 'rect', attr: { id: 'foo', width: 40, height: 40 } })
    const other = svgCanvas.addSVGElementsFromJson({ element: 'rect', attr: { id: '%66oo', width: 20, height: 20 } })
    const instance = href => {
      const use = document.createElementNS(NS.SVG, 'use')
      use.setAttribute('href', href)
      other.after(use)
      return use
    }
    const encoded = instance('#%66oo')
    const literal = instance('#%2566oo')
    const unrelated = instance('other.svg#%66oo')
    svgCanvas.setUseData(svgCanvas.getSvgContent())
    expect(svgCanvas.getDataStorage().get(encoded, 'ref')).toBe(shape)
    expect(svgCanvas.getDataStorage().get(literal, 'ref')).toBe(other)

    svgCanvas.changeSelectedAttribute('id', 'new%20id', [shape])
    expect(svgCanvas.getHref(encoded)).toBe('#new%2520id')
    expect(svgCanvas.getHref(literal)).toBe('#%2566oo')
    expect(svgCanvas.getHref(unrelated)).toBe('other.svg#%66oo')
    expect(svgCanvas.getDataStorage().get(encoded, 'ref')).toBe(shape)
    svgCanvas.undoMgr.undo()
    expect(svgCanvas.getHref(encoded)).toBe('#%66oo')
    expect(svgCanvas.getDataStorage().get(encoded, 'ref')).toBe(shape)
    svgCanvas.undoMgr.redo()
    expect(svgCanvas.getHref(encoded)).toBe('#new%2520id')
    expect(svgCanvas.getDataStorage().get(literal, 'ref')).toBe(other)
  })

  it('does not guess at divergent non-ASCII escapes and safely handles malformed escapes', () => {
    const shape = svgCanvas.addSVGElementsFromJson({ element: 'rect', attr: { id: 'café', width: 40, height: 40 } })
    const literal = svgCanvas.addSVGElementsFromJson({ element: 'rect', attr: { id: 'caf%C3%A9', width: 20, height: 20 } })
    const malformed = svgCanvas.addSVGElementsFromJson({ element: 'rect', attr: { id: 'a%QZ', width: 40, height: 40 } })
    const instance = href => {
      const use = document.createElementNS(NS.SVG, 'use')
      use.setAttribute('href', href)
      malformed.after(use)
      return use
    }
    const raw = instance('#café')
    const ambiguous = instance('#caf%C3%A9')
    const literalPercent = instance('#caf%25C3%25A9')
    const partlyEscaped = instance('#%61%QZ')
    const malformedUtf8 = instance('#a%FF')
    svgCanvas.setUseData(svgCanvas.getSvgContent())
    // Preserve the pre-existing raw fallback in the editor's cache for this
    // browser-dependent reference; it must not influence relinking.
    expect(svgCanvas.getDataStorage().get(ambiguous, 'ref')).toBe(literal)
    svgCanvas.changeSelectedAttribute('id', '猫', [shape])
    expect(svgCanvas.getHref(raw)).toBe('#猫')
    expect(svgCanvas.getHref(ambiguous)).toBe('#caf%C3%A9')
    expect(svgCanvas.getHref(literalPercent)).toBe('#caf%25C3%25A9')
    svgCanvas.changeSelectedAttribute('id', 'literal', [literal])
    expect(svgCanvas.getHref(ambiguous)).toBe('#caf%C3%A9')
    expect(svgCanvas.getHref(literalPercent)).toBe('#literal')
    svgCanvas.changeSelectedAttribute('id', 'fixed', [malformed])
    expect(svgCanvas.getHref(partlyEscaped)).toBe('#fixed')
    expect(svgCanvas.getHref(malformedUtf8)).toBe('#a%FF')
    svgCanvas.undoMgr.undo()
    expect(svgCanvas.getHref(partlyEscaped)).toBe('#%61%QZ')
    expect(svgCanvas.getDataStorage().get(partlyEscaped, 'ref')).toBe(malformed)
  })

  it('keeps root and embedded labels intact on collisions and through undo', () => {
    const content = svgCanvas.getSvgContent()
    const label = svgCanvas.addSVGElementsFromJson({ element: 'text', attr: { id: 'label' } })
    const panel = document.createElementNS(NS.SVG, 'foreignObject')
    panel.id = 'taken'
    const control = document.createElement('button')
    control.setAttribute('aria-labelledby', 'label  label2')
    control.setAttribute('aria-describedby', 'help label')
    panel.append(control)
    label.after(panel)
    content.setAttribute('aria-labelledby', 'label')
    const before = svgCanvas.undoMgr.getUndoStackSize()
    const check = id => {
      expect(label.id).toBe(id)
      expect(content.getAttribute('aria-labelledby')).toBe(id)
      expect(control.getAttribute('aria-labelledby')).toBe(`${id}  label2`)
      expect(control.getAttribute('aria-describedby')).toBe(`help ${id}`)
    }
    svgCanvas.changeSelectedAttribute('id', 'taken', [label])
    check('label')
    expect(svgCanvas.undoMgr.getUndoStackSize()).toBe(before)
    svgCanvas.changeSelectedAttribute('id', 'name', [label])
    check('name')
    svgCanvas.undoMgr.undo()
    check('label')
    svgCanvas.undoMgr.redo()
    check('name')
  })

  it('does not redirect ambiguous references or record a no-undo rename', () => {
    const shape = svgCanvas.addSVGElementsFromJson({ element: 'rect', attr: { id: 'original', width: 40, height: 40 } })
    const duplicate = shape.cloneNode()
    const instance = document.createElementNS(NS.SVG, 'use')
    instance.setAttribute('href', '#original')
    shape.after(duplicate, instance)
    const before = svgCanvas.undoMgr.getUndoStackSize()

    svgCanvas.changeSelectedAttributeNoUndo('id', 'renamed', [shape])
    expect(shape.id).toBe('renamed')
    expect(svgCanvas.getHref(instance)).toBe('#original')
    svgCanvas.changeSelectedAttributeNoUndo('id', 'remaining', [duplicate])
    expect(svgCanvas.getHref(instance)).toBe('#remaining')
    svgCanvas.changeSelectedAttribute('id', 'remaining', [duplicate])
    expect(svgCanvas.undoMgr.getUndoStackSize()).toBe(before)
  })

  it('copies selection without requiring context menu DOM', () => {
    let clipboardChanges = 0
    svgCanvas.bind('clipboardChanged', () => {
      clipboardChanges++
    })
    const rect = svgCanvas.addSVGElementsFromJson({
      element: 'rect',
      attr: {
        id: 'rect-copy',
        x: 10,
        y: 20,
        width: 30,
        height: 40
      }
    })

    svgCanvas.selectOnly([rect], true)

    expect(() => svgCanvas.copySelectedElements()).not.toThrow()

    const raw = sessionStorage.getItem(svgCanvas.getClipboardID())
    expect(raw).toBeTruthy()
    const parsed = JSON.parse(raw)
    expect(parsed.version).toBe(2)
    expect(parsed.elements).toHaveLength(1)
    expect(parsed.elements[0].element).toBe('rect')
    expect(parsed.elements[0].attr.id).toBe('rect-copy')
    expect(parsed.dependencies).toEqual([])
    expect(svgCanvas.hasClipboardData()).toBe(true)
    expect(clipboardChanges).toBe(1)
  })

  it('copies recursive external dependencies for cross-document paste', () => {
    const defs = svgCanvas.findDefs()
    const gradient = document.createElementNS(NS.SVG, 'linearGradient')
    gradient.id = 'gradient-copy'
    const stop = document.createElementNS(NS.SVG, 'stop')
    stop.setAttribute('offset', '0%')
    stop.setAttribute('stop-color', '#f00')
    gradient.append(stop)

    const symbol = document.createElementNS(NS.SVG, 'symbol')
    symbol.id = 'symbol-copy'
    const rect = document.createElementNS(NS.SVG, 'rect')
    rect.setAttribute('width', '20')
    rect.setAttribute('height', '20')
    rect.setAttribute('fill', 'url(#gradient-copy)')
    symbol.append(rect)
    defs.append(gradient, symbol)

    const use = svgCanvas.addSVGElementsFromJson({
      element: 'use',
      attr: { id: 'use-copy', href: '#symbol-copy' }
    })
    svgCanvas.selectOnly([use], true)
    svgCanvas.copySelectedElements()

    const clipboard = JSON.parse(
      sessionStorage.getItem(svgCanvas.getClipboardID())
    )
    const dependencyIds = clipboard.dependencies.map((item) => item.attr.id)

    expect(dependencyIds).toEqual(expect.arrayContaining([
      'symbol-copy',
      'gradient-copy'
    ]))
    expect(clipboard.useTargetIds).toEqual(['symbol-copy'])
  })

  it('does not flash missing or invalid clipboard data', () => {
    expect(svgCanvas.hasClipboardData()).toBe(false)
    svgCanvas.flashStorage()
    expect(localStorage.getItem(svgCanvas.getClipboardID())).toBeNull()

    sessionStorage.setItem(svgCanvas.getClipboardID(), '[]')
    expect(svgCanvas.hasClipboardData()).toBe(false)

    sessionStorage.setItem(svgCanvas.getClipboardID(), 'not-json')
    expect(svgCanvas.hasClipboardData()).toBe(false)
    svgCanvas.flashStorage()
    expect(localStorage.getItem(svgCanvas.getClipboardID())).toBeNull()
  })

  it('moves element to bottom even with whitespace/title/defs nodes', () => {
    const rect1 = svgCanvas.addSVGElementsFromJson({
      element: 'rect',
      attr: {
        id: 'rect-bottom-1',
        x: 10,
        y: 10,
        width: 10,
        height: 10
      }
    })
    const rect2 = svgCanvas.addSVGElementsFromJson({
      element: 'rect',
      attr: {
        id: 'rect-bottom-2',
        x: 30,
        y: 10,
        width: 10,
        height: 10
      }
    })

    const parent = svgCanvas.addSVGElementsFromJson({
      element: 'g',
      attr: { id: 'move-bottom-container' }
    })
    parent.append(rect1, rect2)
    parent.insertBefore(document.createTextNode('\n'), parent.firstChild)
    const title = document.createElementNS(NS.SVG, 'title')
    title.textContent = 'Layer'
    parent.insertBefore(title, rect1)
    const defs = document.createElementNS(NS.SVG, 'defs')
    parent.insertBefore(defs, rect1)

    svgCanvas.selectOnly([rect2], true)
    const undoSize = svgCanvas.undoMgr.getUndoStackSize()

    expect(() => svgCanvas.moveToBottomSelectedElement()).not.toThrow()
    expect(svgCanvas.undoMgr.getUndoStackSize()).toBe(undoSize + 1)

    const order = Array.from(parent.childNodes)
      .filter((n) => n.nodeType === 1)
      .map((n) => (n.tagName === 'title' || n.tagName === 'defs') ? n.tagName : n.id)

    expect(order).toEqual(['title', 'defs', 'rect-bottom-2', 'rect-bottom-1'])
  })

  it('recenters group rotation after a programmatic move', () => {
    const group = svgCanvas.addSVGElementsFromJson({
      element: 'g',
      attr: {
        id: 'move-rotated-group',
        transform: 'rotate(30 50 25)'
      }
    })
    const rect = svgCanvas.addSVGElementsFromJson({
      element: 'rect',
      attr: { x: 0, y: 0, width: 100, height: 50 }
    })
    group.append(rect)
    svgCanvas.selectOnly([group], true)

    svgCanvas.moveSelectedElements(10, 20)

    const tlist = getTransformList(group)
    expect(tlist.numberOfItems).toBeLessThanOrEqual(2)
    expect(tlist.getItem(0).type).toBe(SVGTransform.SVG_TRANSFORM_ROTATE)
    expect(tlist.getItem(0).angle).toBeCloseTo(30, 5)
    expect(tlist.getItem(0).cx).toBeCloseTo(60, 5)
    expect(tlist.getItem(0).cy).toBeCloseTo(45, 5)
    if (tlist.numberOfItems > 1) {
      expect(tlist.getItem(1).type).toBe(SVGTransform.SVG_TRANSFORM_MATRIX)
    }
  })

  // Regression test for https://github.com/SVG-Edit/svgedit/issues/953:
  // a single Ungroup action on imported SVG content (represented as a <use>
  // referencing a local <symbol>, per importSvgString()) must fully unwrap
  // it, not just silently convert the <use> into an equivalent <g> that
  // still requires a second Ungroup to actually flatten.
  it('fully ungroups a <use> (imported SVG content) in a single call', () => {
    const defs = svgCanvas.getSvgContent().querySelector('defs') ||
      svgCanvas.getSvgContent().appendChild(document.createElementNS(NS.SVG, 'defs'))

    const symbol = document.createElementNS(NS.SVG, 'symbol')
    symbol.id = 'symbol-test'
    const symRect = document.createElementNS(NS.SVG, 'rect')
    symRect.setAttribute('x', '10')
    symRect.setAttribute('y', '20')
    symRect.setAttribute('width', '30')
    symRect.setAttribute('height', '40')
    symbol.append(symRect)
    defs.append(symbol)

    const container = svgCanvas.addSVGElementsFromJson({
      element: 'g',
      attr: { id: 'use-container' }
    })
    const use = svgCanvas.addSVGElementsFromJson({
      element: 'use',
      attr: { id: 'use-test', href: '#symbol-test' }
    })
    container.append(use)
    svgCanvas.setUseData(use)
    svgCanvas.selectOnly([use], true)

    expect(() => svgCanvas.ungroupSelectedElement()).not.toThrow()

    expect(container.querySelector('use')).toBeNull()
    expect(container.querySelector('g')).toBeNull()
    const rect = container.firstElementChild
    expect(rect).toBeTruthy()
    expect(rect.tagName).toBe('rect')
  })

  it('does not crash ungrouping a <use> without href', () => {
    const use = svgCanvas.addSVGElementsFromJson({
      element: 'use',
      attr: { id: 'use-no-href' }
    })
    svgCanvas.selectOnly([use], true)

    const originalWarn = console.warn
    console.warn = () => {}
    try {
      expect(() => svgCanvas.ungroupSelectedElement()).not.toThrow()
    } finally {
      console.warn = originalWarn
    }
    expect(svgCanvas.getSvgContent().querySelector('#use-no-href')).toBeTruthy()
  })

  it('moves comments back on undo without reporting them as changed shapes', () => {
    const group = svgCanvas.addSVGElementsFromJson({ element: 'g', attr: { id: 'art' } })
    const parent = group.parentNode
    const note = document.createComment('Drawing credit')
    const rect = document.createElementNS(NS.SVG, 'rect')
    group.append(note, rect)
    svgCanvas.selectOnly([group], true)
    svgCanvas.ungroupSelectedElement()

    const changed = []
    svgCanvas.bind('changed', (_, elems) => changed.push(...elems))
    svgCanvas.undoMgr.undo()
    expect(group.parentNode).toBe(parent)
    expect(group.firstChild).toBe(note)
    expect(note.nextSibling).toBe(rect)
    svgCanvas.undoMgr.redo()
    expect(note.parentNode).toBe(parent)
    expect(note.nextSibling).toBe(rect)
    expect(changed).toContain(rect)
    expect(changed).not.toContain(note)
  })

  it('respects child rules and inline priorities when ungrouping a styled group', () => {
    const sheet = document.createElement('style')
    sheet.textContent = '#variants { font-variant-caps: small-caps } .local { font-variant-caps: normal }'
    document.head.append(sheet)
    try {
      const group = svgCanvas.addSVGElementsFromJson({ element: 'g', attr: { id: 'variants' } })
      const add = () => group.appendChild(document.createElementNS(NS.SVG, 'text'))
      const child = add()
      child.classList.add('local')
      const inherited = add()
      const explicit = add()
      explicit.style.setProperty('font-variant-caps', 'inherit', 'important')
      svgCanvas.selectOnly([group], true)
      svgCanvas.ungroupSelectedElement()
      expect(child.style.fontVariantCaps).toBe('')
      expect(inherited.style.fontVariantCaps).toBe('small-caps')
      expect(explicit.style.getPropertyPriority('font-variant-caps')).toBe('important')
      svgCanvas.undoMgr.undo()
      expect(inherited.style.fontVariantCaps).toBe('')
    } finally {
      sheet.remove()
    }
  })

  it('keeps a symbol shorthand reset ahead of the use longhand', () => {
    const root = svgCanvas.getSvgContent()
    const symbol = root.appendChild(document.createElementNS(NS.SVG, 'symbol'))
    symbol.id = 'reset'
    symbol.setAttribute('font-variant', 'normal')
    symbol.appendChild(document.createElementNS(NS.SVG, 'text'))
    const use = svgCanvas.addSVGElementsFromJson({
      element: 'use',
      attr: { id: 'instance', href: '#reset' }
    })
    use.style.fontVariantCaps = 'small-caps'
    svgCanvas.setUseData(use)
    svgCanvas.selectOnly([use], true)
    svgCanvas.ungroupSelectedElement()
    expect(root.querySelector('g > text').style.fontVariantCaps).toBe('normal')
  })

  it('keeps inherited font variants inline when ungrouping text', () => {
    const group = svgCanvas.addSVGElementsFromJson({ element: 'g', attr: { id: 'variants' } })
    group.style.fontVariantNumeric = 'tabular-nums'
    const text = group.appendChild(document.createElementNS(NS.SVG, 'text'))
    svgCanvas.selectOnly([group], true)
    svgCanvas.ungroupSelectedElement()
    expect(text.style.fontVariantNumeric).toBe('tabular-nums')
    svgCanvas.undoMgr.undo()
    expect(text.style.fontVariantNumeric).toBe('')
  })

  it('keeps the symbol mask inside the clip on its use when unlinking', () => {
    const root = svgCanvas.getSvgContent()
    const symbol = root.appendChild(document.createElementNS(NS.SVG, 'symbol'))
    symbol.id = 'masked'
    symbol.style.maskImage = 'url(#shade)'
    symbol.setAttribute('mask', 'url(#shade)')
    symbol.appendChild(document.createElementNS(NS.SVG, 'rect'))
    const use = svgCanvas.addSVGElementsFromJson({
      element: 'use',
      attr: { id: 'instance', href: '#masked', 'clip-path': 'url(#window)' }
    })
    use.style.clipPath = 'url(#window)'
    svgCanvas.setUseData(use)
    svgCanvas.selectOnly([use], true)
    svgCanvas.ungroupSelectedElement()
    expect(root.querySelector('g[clip-path] > g[mask]')?.getAttribute('mask')).toContain('#shade')
    svgCanvas.undoMgr.undo()
    expect(root.querySelector('#instance')).toBe(use)
  })

  it('gives children the style they inherited from the group during ungroup', () => {
    const group = svgCanvas.addSVGElementsFromJson({
      element: 'g',
      attr: { id: 'ungroup-styled', fill: 'none', stroke: 'blue', 'stroke-width': 6 }
    })
    const plain = svgCanvas.addSVGElementsFromJson({
      element: 'rect',
      attr: { id: 'ungroup-plain', width: 30, height: 40 }
    })
    const own = svgCanvas.addSVGElementsFromJson({
      element: 'rect',
      attr: { id: 'ungroup-own', width: 30, height: 40, fill: 'yellow', stroke: 'inherit', style: 'stroke-width: 2' }
    })
    // Both get default paint when they are created
    for (const name of ['fill', 'stroke', 'stroke-width']) plain.removeAttribute(name)
    own.removeAttribute('stroke-width')
    group.append(plain, own)
    const style = elem => ['fill', 'stroke', 'stroke-width'].map(name => elem.getAttribute(name))
    const before = [style(plain), style(own)]

    svgCanvas.selectOnly([group], true)
    svgCanvas.ungroupSelectedElement()

    expect(plain.parentNode).not.toBe(group)
    expect(style(plain)).toEqual(['none', 'blue', '6'])
    expect(style(own)).toEqual(['yellow', 'blue', null])

    svgCanvas.undoMgr.undo()
    expect(plain.parentNode).toBe(group)
    expect([style(plain), style(own)]).toEqual(before)
  })

  it.each(['inherit', 'unset'])('replaces an inline %s with the style of the group during ungroup', value => {
    const group = svgCanvas.addSVGElementsFromJson({ element: 'g', attr: { id: 'ungroup-inline', fill: 'red' } })
    const rect = svgCanvas.addSVGElementsFromJson({ element: 'rect', attr: { id: 'ungroup-inline-rect', width: 30, height: 40 } })
    rect.removeAttribute('fill')
    rect.setAttribute('style', `fill: ${value}`)
    group.append(rect)

    svgCanvas.selectOnly([group], true)
    svgCanvas.ungroupSelectedElement()
    expect(rect.getAttribute('fill')).toBe('red')
    expect(rect.style.getPropertyValue('fill')).toBe('')

    svgCanvas.undoMgr.undo()
    expect(rect.hasAttribute('fill')).toBe(false)
    expect(rect.getAttribute('style')).toBe(`fill: ${value}`)
  })

  it('leaves the style of a group alone while its properties are pushed for editing', () => {
    const group = svgCanvas.addSVGElementsFromJson({
      element: 'g',
      attr: { id: 'edited-group', fill: 'red', transform: 'rotate(30 20 20)' }
    })
    const rect = svgCanvas.addSVGElementsFromJson({ element: 'rect', attr: { id: 'edited-rect', width: 30, height: 40 } })
    rect.removeAttribute('fill')
    group.append(rect)

    svgCanvas.pushGroupProperties(group)
    expect(rect.hasAttribute('fill')).toBe(false)
  })

  it('normalizes transforms pushed to a child group during ungroup', () => {
    const group = svgCanvas.addSVGElementsFromJson({
      element: 'g',
      attr: {
        id: 'ungroup-source-group',
        transform: 'translate(20,30) rotate(15 10 10) scale(1.2,0.8)'
      }
    })
    const childGroup = svgCanvas.addSVGElementsFromJson({
      element: 'g',
      attr: {
        id: 'ungroup-child-group',
        transform: 'rotate(10 5 5) translate(3,4)'
      }
    })
    const rect = svgCanvas.addSVGElementsFromJson({
      element: 'rect',
      attr: {
        id: 'ungroup-child-rect',
        x: 10,
        y: 20,
        width: 30,
        height: 40
      }
    })
    childGroup.append(rect)
    group.append(childGroup)

    svgCanvas.selectOnly([group], true)
    svgCanvas.ungroupSelectedElement()

    const normalized = svgCanvas.getSvgContent().querySelector('#ungroup-child-group')
    const removedGroup = svgCanvas.getSvgContent().querySelector('#ungroup-source-group')
    const tlist = getTransformList(normalized)

    expect(removedGroup).toBeNull()
    expect(tlist.numberOfItems).toBeLessThanOrEqual(2)
    expect(tlist.getItem(0).type).toBe(SVGTransform.SVG_TRANSFORM_ROTATE)
    expect(tlist.getItem(0).angle).toBeCloseTo(25, 5)
    if (tlist.numberOfItems > 1) {
      expect(tlist.getItem(1).type).toBe(SVGTransform.SVG_TRANSFORM_MATRIX)
    }
  })

  it('normalizes transforms pushed to text during ungroup without changing font-size', () => {
    const group = svgCanvas.addSVGElementsFromJson({
      element: 'g',
      attr: {
        id: 'ungroup-text-source-group',
        transform: 'translate(20,30) rotate(15 0 0) scale(1.2,0.8)'
      }
    })
    const text = svgCanvas.addSVGElementsFromJson({
      element: 'text',
      attr: {
        id: 'ungroup-text',
        x: 10,
        y: 20,
        'font-size': 18,
        transform: 'rotate(10 10 20)'
      }
    })
    text.textContent = 'Text'
    group.append(text)

    svgCanvas.selectOnly([group], true)
    svgCanvas.ungroupSelectedElement()

    const normalized = svgCanvas.getSvgContent().querySelector('#ungroup-text')
    const tlist = getTransformList(normalized)

    expect(normalized.getAttribute('font-size')).toBe('18')
    expect(normalized.getAttribute('x')).toBe('10')
    expect(normalized.getAttribute('y')).toBe('20')
    expect(tlist.numberOfItems).toBe(2)
    expect(tlist.getItem(0).type).toBe(SVGTransform.SVG_TRANSFORM_ROTATE)
    expect(tlist.getItem(1).type).toBe(SVGTransform.SVG_TRANSFORM_MATRIX)
    expect(tlist.getItem(0).angle).toBeCloseTo(25, 5)
  })

  it('normalizes transforms pushed to use during ungroup', () => {
    const group = svgCanvas.addSVGElementsFromJson({
      element: 'g',
      attr: {
        id: 'ungroup-use-source-group',
        transform: 'rotate(49.1078 556.55 387.55) matrix(1.63619 0 0 2.87547 -1096.09 180.372)'
      }
    })
    const use = svgCanvas.addSVGElementsFromJson({
      element: 'use',
      attr: {
        id: 'ungroup-use',
        x: 1017,
        y: 62,
        href: '#hmi-directive-alphanumeric',
        transform: 'translate(1017 62) scale(0.96875 1) translate(-1017 -62)'
      }
    })
    group.append(use)

    svgCanvas.selectOnly([group], true)
    svgCanvas.ungroupSelectedElement()

    const normalized = svgCanvas.getSvgContent().querySelector('#ungroup-use')
    const tlist = getTransformList(normalized)

    expect(tlist.numberOfItems).toBe(2)
    expect(tlist.getItem(0).type).toBe(SVGTransform.SVG_TRANSFORM_ROTATE)
    expect(tlist.getItem(1).type).toBe(SVGTransform.SVG_TRANSFORM_MATRIX)
    expect(tlist.getItem(0).angle).toBeCloseTo(49.1078, 5)
  })
})
