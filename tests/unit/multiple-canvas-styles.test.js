import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'

const makeCanvas = (id) => {
  const container = document.createElement('div')
  container.id = id
  document.body.append(container)
  return new SvgCanvas(container, {
    dimensions: [160, 100],
    initFill: { color: 'FF0000', opacity: 1 },
    initStroke: { width: 5, color: '000000', opacity: 1 },
    initOpacity: 1
  })
}

const addRect = (canvas, id = 'r') => {
  const rect = canvas.addSVGElementsFromJson({
    element: 'rect',
    attr: { id, x: 10, y: 20, width: 40, height: 20, fill: '#FF0000', stroke: '#000000', 'stroke-width': 5 }
  })
  canvas.selectOnly([rect], true)
  return rect
}

describe('styles, zoom, links and blur on one of several canvases', () => {
  let a
  let b

  beforeEach(() => {
    document.body.textContent = ''
    a = makeCanvas('a')
    b = makeCanvas('b')
  })

  afterEach(() => {
    document.body.textContent = ''
  })

  it('applies colors, gradients, paint, strokes and corner radii only to the requested canvas', () => {
    const rectA = addRect(a, 'shared')
    const rectB = addRect(b, 'shared')
    a.undoMgr.resetUndoStack()
    b.undoMgr.resetUndoStack()

    a.setColor('fill', '#00ff00')
    expect(rectA.getAttribute('fill')).toBe('#00ff00')
    expect(a.getColor('fill')).toBe('#00ff00')
    expect(rectB.getAttribute('fill')).toBe('#FF0000')
    expect(b.getColor('fill')).toBe('#FF0000')
    expect(a.undoMgr.getUndoStackSize()).toBe(1)
    expect(b.undoMgr.getUndoStackSize()).toBe(0)

    a.setStrokeWidth(8)
    a.setStrokeAttr('stroke-dasharray', '4,2')
    a.setRectRadius('6')
    expect(rectA.getAttribute('stroke-width')).toBe('8')
    expect(rectA.getAttribute('stroke-dasharray')).toBe('4,2')
    expect(rectA.getAttribute('rx')).toBe('6')
    expect(rectA.getAttribute('ry')).toBe('6')
    expect(rectB.getAttribute('stroke-width')).toBe('5')
    expect(rectB.hasAttribute('stroke-dasharray')).toBe(false)
    expect(rectB.hasAttribute('rx')).toBe(false)
    expect(b.undoMgr.getUndoStackSize()).toBe(0)

    const grad = document.createElementNS(a.NS.SVG, 'linearGradient')
    const stop = document.createElementNS(a.NS.SVG, 'stop')
    stop.setAttribute('offset', '0')
    stop.setAttribute('stop-color', '#123456')
    grad.append(stop)

    a.setPaint('fill', { type: 'linearGradient', linearGradient: grad, alpha: 80 })
    const defsGradientsA = a.getSvgContent().querySelectorAll('defs linearGradient')
    const defsGradientsB = b.getSvgContent().querySelectorAll('defs linearGradient')
    expect(defsGradientsA).toHaveLength(1)
    expect(defsGradientsB).toHaveLength(0)
    expect(rectA.getAttribute('fill')).toBe(`url(#${defsGradientsA[0].id})`)
    expect(rectB.getAttribute('fill')).toBe('#FF0000')

    const rectA2 = a.addSVGElementsFromJson({
      element: 'rect',
      attr: { id: 'second', x: 60, y: 20, width: 20, height: 20 }
    })
    a.selectOnly([rectA2], true)
    a.setCurProperties('fill_paint', { type: 'linearGradient' })
    a.setCanvas('fillGrad', defsGradientsA[0])
    a.setGradient('fill')
    expect(rectA2.getAttribute('fill')).toBe(`url(#${defsGradientsA[0].id})`)
    expect(rectB.getAttribute('fill')).toBe('#FF0000')
    expect(b.undoMgr.getUndoStackSize()).toBe(0)

    const gradB = document.createElementNS(b.NS.SVG, 'linearGradient')
    const stopB = document.createElementNS(b.NS.SVG, 'stop')
    stopB.setAttribute('offset', '0')
    stopB.setAttribute('stop-color', '#654321')
    gradB.append(stopB)

    b.setPaint('fill', { type: 'linearGradient', linearGradient: gradB, alpha: 90 })
    const defsGradientsB2 = b.getSvgContent().querySelectorAll('defs linearGradient')
    expect(defsGradientsB2).toHaveLength(1)
    expect(defsGradientsB2[0].id).not.toBe(defsGradientsA[0].id)
    expect(document.querySelectorAll(`[id="${defsGradientsA[0].id}"]`)).toHaveLength(1)
    expect(document.querySelectorAll(`[id="${defsGradientsB2[0].id}"]`)).toHaveLength(1)
    expect(rectB.getAttribute('fill')).toBe(`url(#${defsGradientsB2[0].id})`)
    expect(rectA.getAttribute('fill')).toBe(`url(#${defsGradientsA[0].id})`)
    expect(rectA2.getAttribute('fill')).toBe(`url(#${defsGradientsA[0].id})`)
  })

  it('updates and removes hyperlinks only on the requested canvas', () => {
    const rectA = addRect(a, 'link-rect')
    const rectB = addRect(b, 'link-rect')
    a.makeHyperlink('https://a.example/initial')
    b.makeHyperlink('https://b.example/initial')
    a.undoMgr.resetUndoStack()
    b.undoMgr.resetUndoStack()

    a.selectOnly([rectA], true)
    a.setLinkURL('https://a.example/updated')
    expect(a.getHref(rectA.closest('a'))).toBe('https://a.example/updated')
    expect(b.getHref(rectB.closest('a'))).toBe('https://b.example/initial')
    expect(a.undoMgr.getUndoStackSize()).toBe(1)
    expect(b.undoMgr.getUndoStackSize()).toBe(0)

    a.removeHyperlink()
    expect(rectA.closest('a')).toBeNull()
    expect(rectB.closest('a')).not.toBeNull()
  })

  it('updates zoom, editor namespace and path segment type only on the requested canvas', () => {
    addRect(a)
    addRect(b)

    const initialViewBoxB = b.getSvgContent().getAttribute('viewBox')
    a.setCurrentZoom(2)
    expect(a.getZoom()).toBe(2)
    expect(a.getSvgContent().getAttribute('viewBox')).toBe('0 0 80 50')
    expect(b.getZoom()).toBe(1)
    expect(b.getSvgContent().getAttribute('viewBox')).toBe(initialViewBoxB)

    a.setBBoxZoom('canvas', 320, 200)
    expect(a.getZoom()).toBe(3.8)
    expect(b.getZoom()).toBe(1)

    a.getSvgContent().removeAttribute('xmlns:se')
    b.getSvgContent().removeAttribute('xmlns:se')
    expect(a.getEditorNS(true)).toBe(a.NS.SE)
    expect(a.getSvgContent().getAttribute('xmlns:se')).toBe(a.NS.SE)
    expect(b.getSvgContent().hasAttribute('xmlns:se')).toBe(false)

    const pathA = a.addSVGElementsFromJson({
      element: 'path',
      attr: { id: 'path-a', d: 'M10,10 L30,10 L30,30' }
    })
    const pathB = b.addSVGElementsFromJson({
      element: 'path',
      attr: { id: 'path-b', d: 'M10,10 L30,10 L30,30' }
    })
    a.undoMgr.resetUndoStack()
    b.undoMgr.resetUndoStack()

    b.pathActions.toEditMode(pathB)
    b.getPath_(pathB).selectPt(1)
    a.setSegType(6)
    expect(pathB.pathSegList.getItem(1).pathSegType).toBe(4)
    expect(pathA.pathSegList.getItem(1).pathSegType).toBe(4)
    expect(a.undoMgr.getUndoStackSize()).toBe(0)
    expect(b.undoMgr.getUndoStackSize()).toBe(0)

    b.setSegType(6)
    expect(pathB.pathSegList.getItem(1).pathSegType).toBe(6)
    expect(pathA.pathSegList.getItem(1).pathSegType).toBe(4)
    expect(a.undoMgr.getUndoStackSize()).toBe(0)
    expect(b.undoMgr.getUndoStackSize()).toBe(1)

    b.undoMgr.undo()
    expect(pathB.pathSegList.getItem(1).pathSegType).toBe(4)
  })

  it('creates, updates, reads and undoes blur filters only on the requested canvas', () => {
    const rectA = addRect(a, 'same')
    const rectB = addRect(b, 'same')
    a.undoMgr.resetUndoStack()
    b.undoMgr.resetUndoStack()

    a.setBlur(4, true)
    expect(rectA.getAttribute('filter')).toBe('url(#same_blur)')
    expect(a.getBlur(rectA)).toBe('4')
    expect(a.getSvgContent().querySelector('#same_blur')?.getAttribute('x')).toBe('-50%')
    expect(rectB.hasAttribute('filter')).toBe(false)
    expect(b.getSvgContent().querySelector('#same_blur')).toBeNull()
    expect(a.undoMgr.getUndoStackSize()).toBe(1)
    expect(b.undoMgr.getUndoStackSize()).toBe(0)

    b.setBlur(1, true)
    expect(a.getBlur(rectA)).toBe('4')
    expect(b.getBlur(rectB)).toBe('1')

    const filterA = a.getRefElem(rectA.getAttribute('filter'))
    const filterB = b.getRefElem(rectB.getAttribute('filter'))
    expect(filterA).toBeTruthy()
    expect(filterB).toBeTruthy()
    expect(filterB.id).not.toBe(filterA.id)
    expect(document.querySelectorAll(`[id="${filterA.id}"]`)).toHaveLength(1)
    expect(document.querySelectorAll(`[id="${filterB.id}"]`)).toHaveLength(1)
    expect(b.getSvgContent().querySelector('#same_blur')).toBeNull()

    a.setBlurNoUndo(5)
    expect(a.getBlur(rectA)).toBe('5')
    expect(b.getBlur(rectB)).toBe('1')

    b.setBlurNoUndo(2)
    expect(a.getBlur(rectA)).toBe('5')
    expect(b.getBlur(rectB)).toBe('2')

    a.setBlurOffsets(filterA, 1)
    expect(filterA.hasAttribute('x')).toBe(false)
    a.setBlurOffsets(filterA, 4)
    expect(filterA.getAttribute('x')).toBe('-50%')
    expect(filterB.hasAttribute('x')).toBe(false)

    a.undoMgr.undo()
    expect(rectA.hasAttribute('filter')).toBe(false)
    expect(b.getBlur(rectB)).toBe('2')
  })

  it('routes path setSegType and undo to the earlier canvas after a later canvas is created', () => {
    const pathA = a.addSVGElementsFromJson({
      element: 'path',
      attr: { id: 'path-a', d: 'M10,10 L30,10 L30,30' }
    })
    const pathB = b.addSVGElementsFromJson({
      element: 'path',
      attr: { id: 'path-b', d: 'M10,10 L30,10 L30,30' }
    })
    a.undoMgr.resetUndoStack()
    b.undoMgr.resetUndoStack()

    a.pathActions.toEditMode(pathA)
    a.getPath_(pathA).selectPt(1)
    a.setSegType(6)

    expect(pathA.pathSegList.getItem(1).pathSegType).toBe(6)
    expect(pathB.pathSegList.getItem(1).pathSegType).toBe(4)
    expect(a.undoMgr.getUndoStackSize()).toBe(1)
    expect(b.undoMgr.getUndoStackSize()).toBe(0)
    expect(b.getCurrentMode()).toBe('select')

    a.undoMgr.undo()
    expect(pathA.pathSegList.getItem(1).pathSegType).toBe(4)
    expect(b.undoMgr.getUndoStackSize()).toBe(0)

    a.undoMgr.redo()
    expect(pathA.pathSegList.getItem(1).pathSegType).toBe(6)
  })

  for (const [name, reference] of [
    ['a plain', 'url(#rect-b_blur)'],
    ['a percent-encoded', 'url(#rect-b%5Fblur)']
  ]) {
    it.each([true, false])(`keeps a blur filter with ${name} reference from another canvas (owner first: %s)`, ownerFirst => {
      const [owner, consumer] = ownerFirst ? [a, b] : [b, a]
      consumer.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100">
        <g class="layer"><title>Layer 1</title><rect id="rect-a" width="40" height="20" filter="${reference}"/></g>
      </svg>`)
      owner.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100">
        <defs><filter id="rect-b_blur"><feGaussianBlur stdDeviation="2"/></filter></defs>
        <g class="layer"><title>Layer 1</title><rect id="rect-b" width="40" height="20" filter="url(#rect-b_blur)"/></g>
      </svg>`)
      consumer.undoMgr.resetUndoStack()
      owner.undoMgr.resetUndoStack()

      const rectA = consumer.getSvgContent().querySelector('#rect-a')
      const rectB = owner.getSvgContent().querySelector('#rect-b')
      const shared = owner.getSvgContent().querySelector('#rect-b_blur')
      const sharedDeviation = () => shared.querySelector('feGaussianBlur').getAttribute('stdDeviation')

      owner.selectOnly([rectB], true)
      owner.setBlur(4, false)
      expect(sharedDeviation()).toBe('2')
      owner.setBlurNoUndo(7)
      expect(sharedDeviation()).toBe('2')
      owner.setBlur(7, true)

      expect(rectB.getAttribute('filter')).toBe('url(#rect-b_blur_1)')
      expect(owner.getBlur(rectB)).toBe('7')
      expect(rectA.getAttribute('filter')).toBe(reference)
      expect(sharedDeviation()).toBe('2')
      expect(shared.hasAttribute('x')).toBe(false)
      expect(consumer.undoMgr.getUndoStackSize()).toBe(0)

      // Saving the owner must preserve the filter that the other canvas uses.
      const saved = owner.getSvgString()
      expect(shared.isConnected).toBe(true)
      expect(document.getElementById('rect-b_blur')).toBe(shared)
      expect(sharedDeviation()).toBe('2')
      expect(saved).toContain('id="rect-b_blur_1"')
      expect(saved).toContain('id="rect-b_blur"')

      owner.undoMgr.undo()
      expect(rectB.getAttribute('filter')).toBe('url(#rect-b_blur)')
      expect(owner.getBlur(rectB)).toBe('2')
      expect(rectA.getAttribute('filter')).toBe(reference)
      owner.undoMgr.redo()
      expect(owner.getBlur(rectB)).toBe('7')
      expect(sharedDeviation()).toBe('2')
      expect(consumer.undoMgr.getUndoStackSize()).toBe(0)

      owner.setSvgString(owner.getSvgString())
      const reloaded = owner.getSvgContent().querySelector('#rect-b_blur feGaussianBlur')
      expect(reloaded?.getAttribute('stdDeviation')).toBe('2')
      expect(rectA.getAttribute('filter')).toBe(reference)
      expect(consumer.undoMgr.getUndoStackSize()).toBe(0)
    })
  }

  it('still removes a definition on save once no canvas uses it', () => {
    a.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100">
      <g class="layer"><title>Layer 1</title><rect id="rect-a" width="40" height="20" filter="url(#other)"/></g>
    </svg>`)
    b.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100">
      <defs><filter id="unused_blur"><feGaussianBlur stdDeviation="2"/></filter></defs>
      <g class="layer"><title>Layer 1</title><rect id="rect-b" width="40" height="20"/></g>
    </svg>`)

    expect(b.getSvgString()).not.toContain('unused_blur')
    expect(document.getElementById('unused_blur')).toBeNull()
  })
})
