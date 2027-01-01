import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { NS } from '../../packages/svgcanvas/core/namespaces.js'
import * as history from '../../packages/svgcanvas/core/history.js'
import dataStorage from '../../packages/svgcanvas/core/dataStorage.js'
import { init as initElemGetSet } from '../../packages/svgcanvas/core/elem-get-set.js'
import * as undo from '../../packages/svgcanvas/core/undo.js'

const createSvgElement = (name) => {
  return document.createElementNS(NS.SVG, name)
}

describe('elem-get-set', () => {
  /** @type {any} */
  let canvas
  /** @type {any[]} */
  let historyStack
  /** @type {SVGSVGElement} */
  let svgContent

  beforeEach(() => {
    const undoMgr = new history.UndoManager()
    historyStack = undoMgr.undoStack
    svgContent = /** @type {SVGSVGElement} */ (createSvgElement('svg'))
    canvas = {
      history,
      undoMgr,
      zoom: 1,
      contentW: 100,
      contentH: 100,
      selectorManager: {
        requestSelector () {
          return { resize () {} }
        }
      },
      pathActions: {
        zoomChange () {},
        clear () {}
      },
      runExtensions () {},
      call: vi.fn(),
      changeSelectedAttribute: vi.fn(),
      getDOMDocument () { return document },
      getSvgContent () { return svgContent },
      getSelectedElements () { return this.selectedElements || [] },
      getDataStorage () { return dataStorage },
      getZoom () { return this.zoom },
      setZoom (value) { this.zoom = value },
      getResolution () {
        return {
          w: Number(svgContent.getAttribute('width')) / this.zoom,
          h: Number(svgContent.getAttribute('height')) / this.zoom,
          zoom: this.zoom
        }
      },
      addCommandToHistory (cmd) {
        undoMgr.addCommandToHistory(cmd)
      },
      setCurText () {},
      textActions: {
        setCursor () {}
      }
    }
    svgContent.setAttribute('width', '100')
    svgContent.setAttribute('height', '100')
    initElemGetSet(canvas)
  })

  afterEach(() => {
    while (svgContent.firstChild) {
      svgContent.firstChild.remove()
    }
  })

  it('setGroupTitle() inserts title and undo removes it', () => {
    const g = createSvgElement('g')
    svgContent.append(g)
    canvas.selectedElements = [g]

    canvas.setGroupTitle('Hello')
    expect(g.firstChild?.nodeName).toBe('title')
    expect(g.firstChild?.textContent).toBe('Hello')
    expect(historyStack).toHaveLength(1)

    historyStack[0].unapply(null)
    expect(g.querySelector('title')).toBeNull()

    historyStack[0].apply(null)
    expect(g.querySelector('title')?.textContent).toBe('Hello')
  })

  it('setGroupTitle() updates title text with undo/redo', () => {
    const g = createSvgElement('g')
    const title = createSvgElement('title')
    title.textContent = 'Old'
    g.append(title)
    svgContent.append(g)
    canvas.selectedElements = [g]

    canvas.setGroupTitle('New')
    expect(g.querySelector('title')?.textContent).toBe('New')
    expect(historyStack).toHaveLength(1)

    historyStack[0].unapply(null)
    expect(g.querySelector('title')?.textContent).toBe('Old')

    historyStack[0].apply(null)
    expect(g.querySelector('title')?.textContent).toBe('New')
  })

  it('setGroupTitle() removes title and undo restores it', () => {
    const g = createSvgElement('g')
    const title = createSvgElement('title')
    title.textContent = 'Label'
    g.append(title)
    svgContent.append(g)
    canvas.selectedElements = [g]

    canvas.setGroupTitle('')
    expect(g.querySelector('title')).toBeNull()
    expect(historyStack).toHaveLength(1)

    historyStack[0].unapply(null)
    expect(g.querySelector('title')?.textContent).toBe('Label')

    historyStack[0].apply(null)
    expect(g.querySelector('title')).toBeNull()
  })

  it('edits only the document description and preserves its ID and position through history', () => {
    const shape = createSvgElement('rect')
    const nested = createSvgElement('desc')
    nested.textContent = 'Entrance'
    shape.append(nested)
    svgContent.append(shape)
    expect(canvas.getDocumentDescription()).toBe('')
    canvas.setDocumentTitle('Park')
    canvas.setDocumentDescription('Walking map')
    const description = svgContent.children[1]
    expect(description.localName).toBe('desc')
    description.id = 'map-summary'
    canvas.setDocumentDescription('Walking map')
    expect(historyStack).toHaveLength(2)
    canvas.setDocumentDescription('Bike map')
    expect(canvas.getDocumentDescription()).toBe('Bike map')
    historyStack[2].unapply(null)
    expect(canvas.getDocumentDescription()).toBe('Walking map')
    historyStack[2].apply(null)
    canvas.setDocumentDescription('')
    expect(canvas.getDocumentDescription()).toBe('')
    historyStack[3].unapply(null)
    expect(svgContent.children[1]).toBe(description)
    expect(description.id).toBe('map-summary')
    expect(canvas.getDocumentDescription()).toBe('Bike map')
    expect(nested.textContent).toBe('Entrance')
  })

  it('restores formatted descriptions and their label references on undo', () => {
    const desc = createSvgElement('desc')
    desc.id = 'summary'
    const span = createSvgElement('tspan')
    span.id = 'detail'
    span.textContent = 'Hills'
    desc.append(span)
    svgContent.append(desc)
    svgContent.setAttribute('aria-describedby', 'summary  summary2')
    svgContent.setAttribute('aria-labelledby', 'summary')
    canvas.setDocumentDescription('Forest')
    expect(canvas.getDocumentDescription()).toBe('Forest')
    historyStack[0].unapply(null)
    expect(svgContent.querySelector('#detail')).toBe(span)
    historyStack[0].apply(null)
    canvas.setDocumentDescription('')
    expect(svgContent.hasAttribute('aria-labelledby')).toBe(false)
    expect(svgContent.getAttribute('aria-describedby')).toBe('summary2')
    historyStack[1].unapply(null)
    expect(canvas.getDocumentDescription()).toBe('Forest')
    expect(svgContent.getAttribute('aria-labelledby')).toBe('summary')
    expect(svgContent.getAttribute('aria-describedby')).toBe('summary  summary2')
    historyStack[1].apply(null)
    expect(svgContent.hasAttribute('aria-labelledby')).toBe(false)
  })

  it('removes an existing empty description without adding one to an empty document', () => {
    canvas.setDocumentDescription('')
    expect(historyStack).toHaveLength(0)
    svgContent.append(createSvgElement('desc'))
    canvas.setDocumentDescription('')
    expect(svgContent.querySelector('desc')).toBeNull()
    expect(historyStack).toHaveLength(1)
  })

  it('setDocumentTitle() inserts and removes title with undo/redo', () => {
    canvas.setDocumentTitle('Doc')
    const docTitle = svgContent.querySelector(':scope > title')
    expect(docTitle?.textContent).toBe('Doc')
    expect(historyStack).toHaveLength(1)

    historyStack[0].unapply(null)
    expect(svgContent.querySelector(':scope > title')).toBeNull()

    historyStack[0].apply(null)
    expect(svgContent.querySelector(':scope > title')?.textContent).toBe('Doc')
  })

  it('setDocumentTitle() does nothing when empty and no title exists', () => {
    canvas.setDocumentTitle('')
    expect(svgContent.querySelector(':scope > title')).toBeNull()
    expect(historyStack).toHaveLength(0)
  })

  it('rejects unusable page dimensions without updating history or the drawing', () => {
    canvas.getPageOrigin = () => ({ x: 0, y: 0 })
    for (const size of [0, -1, Infinity, '']) {
      expect(canvas.setResolution(size, 200)).toBe(false)
      expect(canvas.setResolution(200, size)).toBe(false)
    }
    expect(canvas.getResolution()).toMatchObject({ w: 100, h: 100 })
    expect(historyStack).toHaveLength(0)
    expect(canvas.call).not.toHaveBeenCalled()
  })

  it('setBBoxZoom() returns the computed zoom for zero-size bbox', () => {
    canvas.zoom = 1
    canvas.selectedElements = [createSvgElement('rect')]

    const bbox = { width: 0, height: 0, x: 0, y: 0, factor: 2 }
    const result = canvas.setBBoxZoom(bbox, 100, 100)

    expect(result?.zoom).toBe(2)
    expect(canvas.getZoom()).toBe(2)
  })

  it('setImageURL() records undo even when image fails to load', () => {
    const originalImage = globalThis.Image
    try {
      globalThis.Image = class FakeImage {
        constructor () {
          this.width = 10
          this.height = 10
          this.onload = null
          this.onerror = null
        }

        get src () {
          return this._src
        }

        set src (value) {
          this._src = value
          this.onerror && this.onerror(new Error('load failed'))
        }
      }

      const image = createSvgElement('image')
      image.setAttribute('href', 'old.png')
      svgContent.append(image)
      canvas.selectedElements = [image]

      canvas.setImageURL('bad.png')
      expect(image.getAttribute('href')).toBe('bad.png')
      expect(historyStack).toHaveLength(1)

      historyStack[0].unapply(null)
      expect(image.getAttribute('href')).toBe('old.png')

      historyStack[0].apply(null)
      expect(image.getAttribute('href')).toBe('bad.png')
    } finally {
      globalThis.Image = originalImage
    }
  })

  describe('pending image URLs', () => {
    let image, requests
    const state = () => ['href', 'width', 'height'].map(name => image.getAttribute(name))
    const load = (index, width, height) => Object.assign(requests[index], { width, height }).onload()

    beforeEach(() => {
      requests = []
      vi.stubGlobal('Image', class {
        constructor () { requests.push(this) }
      })
      image = createSvgElement('image')
      image.setAttribute('href', 'original.png')
      image.setAttribute('width', '60')
      image.setAttribute('height', '40')
      svgContent.append(image)
      canvas.selectedElements = [image]
    })

    afterEach(() => vi.unstubAllGlobals())

    it('undo follows edit order even when the first image loads last', () => {
      canvas.setImageURL('slow.png')
      canvas.setImageURL('fast.png')
      canvas.selectedElements = []
      const selector = vi.spyOn(canvas.selectorManager, 'requestSelector')
      load(1, 90, 70)
      load(0, 10, 20)
      expect(state()).toEqual(['fast.png', '90', '70'])
      expect(selector).not.toHaveBeenCalled()
      expect(historyStack).toHaveLength(2)
      canvas.undoMgr.undo()
      expect(state()).toEqual(['slow.png', '60', '40'])
      canvas.undoMgr.undo()
      expect(state()).toEqual(['original.png', '60', '40'])
      canvas.undoMgr.redo()
      canvas.undoMgr.redo()
      expect(state()).toEqual(['fast.png', '90', '70'])
    })

    it('only the newest request can size an image when a URL is reused', () => {
      canvas.setImageURL('slow.png')
      canvas.setImageURL('other.png')
      canvas.setImageURL('slow.png')
      load(0, 10, 20)
      expect(state()).toEqual(['slow.png', '60', '40'])
      load(2, 90, 70)
      expect(state()).toEqual(['slow.png', '90', '70'])
    })

    it('respects a resize back to the original dimensions', async () => {
      canvas.setImageURL('slow.png')
      image.setAttribute('width', '75')
      await Promise.resolve()
      image.setAttribute('width', '60')
      load(0, 10, 20)
      expect(state()).toEqual(['slow.png', '60', '40'])
    })

    it('remembers a load that finishes while the URL edit is undone', () => {
      canvas.setImageURL('slow.png')
      canvas.undoMgr.undo()
      load(0, 10, 20)
      expect(state()).toEqual(['original.png', '60', '40'])
      canvas.undoMgr.redo()
      expect(state()).toEqual(['slow.png', '10', '20'])
      canvas.undoMgr.undo()
      expect(state()).toEqual(['original.png', '60', '40'])
    })

    it('does not add a resize to Redo when the image loads after deletion', () => {
      canvas.setImageURL('slow.png')
      image.remove()
      canvas.addCommandToHistory(new history.RemoveElementCommand(image, null, svgContent))
      load(0, 100, 70)

      canvas.undoMgr.undo()
      expect(svgContent.contains(image)).toBe(true)
      expect(state()).toEqual(['slow.png', '60', '40'])
      canvas.undoMgr.undo()
      expect(state()).toEqual(['original.png', '60', '40'])
      canvas.undoMgr.redo()
      expect(state()).toEqual(['slow.png', '60', '40'])
    })

    it('fills missing dimensions before a later edit in the undo history', () => {
      image.removeAttribute('height')
      canvas.setImageURL('original.png')
      image.setAttribute('x', '25')
      canvas.addCommandToHistory(new history.ChangeElementCommand(image, { x: null }))
      load(0, 10, 20)
      expect(state()).toEqual(['original.png', '10', '20'])
      canvas.undoMgr.undo()
      expect(image.hasAttribute('x')).toBe(false)
      expect(state()).toEqual(['original.png', '10', '20'])
      canvas.undoMgr.undo()
      expect(state()).toEqual(['original.png', '60', null])
    })

    it.each([true, false])('only a successful size-only edit replaces redo (loaded: %s)', loaded => {
      image.removeAttribute('height')
      image.setAttribute('x', '25')
      canvas.addCommandToHistory(new history.ChangeElementCommand(image, { x: null }))
      canvas.undoMgr.undo()
      canvas.setImageURL('original.png')
      if (loaded) load(0, 10, 20)
      else requests[0].onerror()
      expect(canvas.undoMgr.getUndoStackSize()).toBe(loaded ? 1 : 0)
      expect(canvas.undoMgr.getRedoStackSize()).toBe(loaded ? 0 : 1)
      canvas.undoMgr.redo()
      expect(image.getAttribute('x')).toBe(loaded ? null : '25')
    })

    it.each([
      ['undo', () => canvas.undoMgr.undo()],
      ['a manual resize', () => image.setAttribute('width', '75')],
      ['removal', () => image.remove()]
    ])('a late load leaves the image alone after %s', (name, edit) => {
      canvas.setImageURL('slow.png')
      edit()
      const before = state()
      canvas.call.mockClear()
      load(0, 10, 20)
      expect(state()).toEqual(before)
      expect(canvas.call).not.toHaveBeenCalled()
      expect(historyStack).toHaveLength(1)
    })
  })

  it('setRectRadius() preserves attribute absence on undo', () => {
    const rect = createSvgElement('rect')
    svgContent.append(rect)
    canvas.selectedElements = [rect]

    canvas.setRectRadius('5')
    expect(rect.getAttribute('rx')).toBe('5')
    expect(rect.getAttribute('ry')).toBe('5')
    expect(historyStack).toHaveLength(1)

    historyStack[0].unapply(null)
    expect(rect.hasAttribute('rx')).toBe(false)
    expect(rect.hasAttribute('ry')).toBe(false)
  })

  it('undo updates contentW/contentH for svgContent size changes', () => {
    const svg = createSvgElement('svg')

    const localCanvas = {
      contentW: 100,
      contentH: 100,
      getSvgContent () { return svg },
      clearSelection () {},
      pathActions: { clear () {} },
      call () {}
    }
    undo.init(localCanvas)

    svg.setAttribute('width', '200')
    svg.setAttribute('height', '150')
    localCanvas.contentW = 200
    localCanvas.contentH = 150
    const cmd = new history.ChangeElementCommand(svg, { width: 100, height: 100 })
    localCanvas.undoMgr.addCommandToHistory(cmd)

    localCanvas.undoMgr.undo()
    expect(localCanvas.contentW).toBe(100)
    expect(localCanvas.contentH).toBe(100)

    localCanvas.undoMgr.redo()
    expect(localCanvas.contentW).toBe(200)
    expect(localCanvas.contentH).toBe(150)
  })

  it.each([
    ['none', 'overline'],
    ['dotted NONE red', 'dotted red overline'],
    ['rgb(0 none 0)', 'rgb(0 none 0) overline']
  ])('adds an overline to %s without changing the color', (original, expected) => {
    const text = createSvgElement('text')
    text.textContent = 'Hello'
    text.setAttribute('text-decoration', original)
    svgContent.append(text)
    canvas.selectedElements = [text]
    canvas.changeSelectedAttributeNoUndo = vi.fn()
    canvas.addTextDecoration('overline')
    expect(canvas.changeSelectedAttributeNoUndo).toHaveBeenCalledWith('text-decoration', expected, [text])
  })

  it('setBold() emits changed only for modified text elements', () => {
    const text = createSvgElement('text')
    text.textContent = 'Hello'
    const rect = createSvgElement('rect')
    svgContent.append(text, rect)
    canvas.selectedElements = [text, rect]

    canvas.setBold(true)

    expect(canvas.changeSelectedAttribute).toHaveBeenCalledWith('font-weight', 'bold', [text])
    expect(canvas.call).toHaveBeenCalledWith('changed', [text])
  })

  it('setBold() skips changed event for no-op text updates', () => {
    const text = createSvgElement('text')
    text.textContent = 'Hello'
    text.setAttribute('font-weight', 'bold')
    svgContent.append(text)
    canvas.selectedElements = [text]

    canvas.setBold(true)

    expect(canvas.changeSelectedAttribute).not.toHaveBeenCalled()
    expect(canvas.call).not.toHaveBeenCalled()
  })

  it('setFontColor() ignores non-text selections when emitting changed', () => {
    const text = createSvgElement('text')
    text.textContent = 'Hello'
    const rect = createSvgElement('rect')
    svgContent.append(text, rect)
    canvas.selectedElements = [text, rect]

    canvas.setFontColor('#f00')

    expect(canvas.changeSelectedAttribute).toHaveBeenCalledWith('fill', '#f00', [text])
    expect(canvas.call).toHaveBeenCalledWith('changed', [text])
  })
})
