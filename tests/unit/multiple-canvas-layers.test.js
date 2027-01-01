import { describe, expect, it, beforeEach } from 'vitest'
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

const layerNames = (canvas) => {
  const drawing = canvas.getCurrentDrawing()
  return Array.from({ length: drawing.getNumLayers() }, (_, i) => drawing.getLayerName(i))
}

describe('layers and groups on one of several canvases', () => {
  let a
  let b

  beforeEach(() => {
    document.body.textContent = ''
    a = makeCanvas('a')
    b = makeCanvas('b')
  })

  it('creates, renames and deletes a layer on the canvas that was asked', () => {
    a.createLayer('Only A')
    expect(layerNames(a)).toEqual(['Layer 1', 'Only A'])
    expect(layerNames(b)).toEqual(['Layer 1'])
    expect(a.undoMgr.getUndoStackSize()).toBe(1)
    expect(b.undoMgr.getUndoStackSize()).toBe(0)

    expect(a.renameCurrentLayer('Renamed')).toBe(true)
    expect(layerNames(a)).toEqual(['Layer 1', 'Renamed'])
    expect(layerNames(b)).toEqual(['Layer 1'])

    expect(a.deleteCurrentLayer()).toBe(true)
    expect(layerNames(a)).toEqual(['Layer 1'])
    expect(layerNames(b)).toEqual(['Layer 1'])
    expect(b.undoMgr.getUndoStackSize()).toBe(0)
  })

  it('undoes inline display without changing which layer accepts clicks', () => {
    a.createLayer('Guide')
    const drawing = a.getCurrentDrawing()
    const guide = drawing.getLayerByName('Guide')
    guide.style.setProperty('display', 'none', 'important')
    expect(drawing.getLayerVisibility('Guide')).toBe(false)
    a.setLayerVisibility('Guide', true)
    expect(drawing.getLayerVisibility('Guide')).toBe(true)
    a.setCurrentLayer('Layer 1')
    a.undoMgr.undo()
    expect(guide.style.display).toBe('none')
    expect(guide.style.getPropertyPriority('display')).toBe('important')
    expect(guide.style.pointerEvents).toBe('none')
    a.undoMgr.redo()
    expect(drawing.getLayerVisibility('Guide')).toBe(true)
    expect(guide.style.pointerEvents).toBe('none')
  })

  it('clones, moves and merges layers on the canvas that was asked', () => {
    a.cloneLayer('Copy of A')
    expect(layerNames(a)).toEqual(['Layer 1', 'Copy of A'])
    expect(layerNames(b)).toEqual(['Layer 1'])
    expect(a.indexCurrentLayer()).toBe(1)
    expect(b.indexCurrentLayer()).toBe(0)

    expect(a.setCurrentLayerPosition(0)).toBe(true)
    expect(layerNames(a)).toEqual(['Copy of A', 'Layer 1'])
    expect(a.indexCurrentLayer()).toBe(0)
    expect(b.indexCurrentLayer()).toBe(0)

    expect(a.setCurrentLayer('Layer 1')).toBe(true)
    a.mergeLayer()
    expect(layerNames(a)).toEqual(['Copy of A'])
    expect(layerNames(b)).toEqual(['Layer 1'])
    expect(b.undoMgr.getUndoStackSize()).toBe(0)

    a.createLayer('Second')
    a.mergeAllLayers()
    expect(layerNames(a)).toEqual(['Copy of A'])
    expect(b.undoMgr.getUndoStackSize()).toBe(0)
  })

  it('hides a layer and switches the current layer of the requested canvas only', () => {
    a.createLayer('Two')
    expect(a.setCurrentLayer('Layer 1')).toBe(true)
    expect(a.getCurrentDrawing().getCurrentLayerName()).toBe('Layer 1')
    expect(b.getCurrentDrawing().getCurrentLayerName()).toBe('Layer 1')

    expect(a.setLayerVisibility('Two', false)).toBe(true)
    expect(a.getCurrentDrawing().getLayerVisibility('Two')).toBe(false)
    expect(b.getCurrentDrawing().getLayerVisibility('Layer 1')).toBe(true)
    expect(a.undoMgr.getUndoStackSize()).toBe(2)
    expect(b.undoMgr.getUndoStackSize()).toBe(0)
  })

  it('moves the selection to a layer of its own canvas', () => {
    a.createLayer('Target')
    a.setCurrentLayer('Layer 1')
    const rect = a.addSVGElementsFromJson({ element: 'rect', attr: { id: 'r', width: 10, height: 10 } })
    a.selectOnly([rect], true)
    const other = b.addSVGElementsFromJson({ element: 'rect', attr: { id: 'r', width: 10, height: 10 } })
    b.selectOnly([other], true)
    const before = b.getSvgRoot().outerHTML

    expect(a.moveSelectedToLayer('Target')).toBe(true)
    expect(rect.parentNode.querySelector('title').textContent).toBe('Target')
    expect(b.getSvgRoot().outerHTML).toBe(before)
    expect(b.getSelectedElements()[0]).toBe(other)
    expect(b.undoMgr.getUndoStackSize()).toBe(0)
  })

  it('enters and leaves a group on the canvas that was asked', () => {
    const group = a.addSVGElementsFromJson({ element: 'g', attr: { id: 'grp' } })
    const sibling = a.addSVGElementsFromJson({ element: 'rect', attr: { id: 'sib', width: 5, height: 5 } })
    const stranger = b.addSVGElementsFromJson({ element: 'rect', attr: { id: 'sib', width: 5, height: 5 } })
    const before = b.getSvgRoot().outerHTML

    a.setContext(group)
    expect(a.getCurrentGroup()).toBe(group)
    expect(b.getCurrentGroup()).toBe(null)
    expect(sibling.getAttribute('opacity')).toBe('0.33')
    expect(b.getSvgRoot().outerHTML).toBe(before)

    a.leaveContext()
    expect(a.getCurrentGroup()).toBe(null)
    expect(sibling.hasAttribute('opacity')).toBe(false)
    expect(stranger.hasAttribute('opacity')).toBe(false)
  })

  it('draws on the new layer even if a contextset listener throws', () => {
    const paper = a.getCurrentDrawing().getCurrentLayer()
    a.createLayer('Ink')
    const group = a.addSVGElementsFromJson({ element: 'g', attr: { id: 'ink-group' } })
    a.setContext(group)
    a.bind('contextset', () => { throw new Error('listener failed') })

    expect(() => a.setCurrentLayer('Layer 1')).toThrow('listener failed')
    const rect = a.addSVGElementsFromJson({ element: 'rect', attr: { id: 'new-rect', width: 5, height: 5 } })
    expect(rect.parentNode).toBe(paper)
    expect(a.getCurrentGroup()).toBeNull()
  })

  it('reports a deleted layer even if a contextset listener throws', () => {
    const paper = a.getCurrentDrawing().getCurrentLayer()
    a.createLayer('Ink')
    const group = a.addSVGElementsFromJson({ element: 'g', attr: { id: 'ink-group' } })
    a.setContext(group)
    const changed = []
    a.bind('changed', (win, elems) => { changed.push(elems) })
    a.bind('contextset', () => { throw new Error('listener failed') })

    expect(() => a.deleteCurrentLayer()).toThrow('listener failed')
    expect(layerNames(a)).toEqual(['Layer 1'])
    expect(changed).toEqual([[paper.parentNode]])
    expect(a.getCurrentGroup()).toBeNull()
    const rect = a.addSVGElementsFromJson({ element: 'rect', attr: { id: 'new-rect', width: 5, height: 5 } })
    expect(rect.parentNode).toBe(paper)
  })

  it('leaves a group only when switching out of its layer on that canvas', () => {
    const paper = a.getCurrentDrawing().getCurrentLayer()
    paper.setAttribute('opacity', '0.6')
    a.createLayer('Middle')
    const middle = a.getCurrentDrawing().getCurrentLayer()
    a.createLayer('Ink')
    const group = a.addSVGElementsFromJson({ element: 'g', attr: { id: 'group-a' } })
    const other = b.addSVGElementsFromJson({ element: 'g', attr: { id: 'group-b' } })
    a.setContext(group)
    b.setContext(other)
    const history = a.undoMgr.getUndoStackSize()

    expect(a.setCurrentLayer('Missing')).toBe(false)
    expect(a.getCurrentGroup()).toBe(group)
    expect(a.setCurrentLayer('Ink')).toBe(true)
    expect(a.getCurrentGroup()).toBe(group)

    expect(a.setCurrentLayer('Layer 1')).toBe(true)
    expect(a.getCurrentGroup()).toBeNull()
    expect(paper.getAttribute('opacity')).toBe('0.6')
    expect(paper.style.pointerEvents).toBe('all')
    expect(middle.style.pointerEvents).toBe('none')
    expect(a.undoMgr.getUndoStackSize()).toBe(history)
    expect(b.getCurrentGroup()).toBe(other)
  })

  it('ignores a foreign group passed to setContext', () => {
    const group = a.addSVGElementsFromJson({ element: 'g', attr: { id: 'grp' } })
    const sibling = a.addSVGElementsFromJson({ element: 'rect', attr: { id: 'sib', width: 5, height: 5 } })

    b.setContext(group)
    expect(b.getCurrentGroup()).toBe(null)
    expect(a.getCurrentGroup()).toBe(null)
    expect(sibling.hasAttribute('opacity')).toBe(false)
  })

  it('keeps the group of a mouse double click on its own canvas', () => {
    const group = a.addSVGElementsFromJson({ element: 'g', attr: { id: 'grp' } })
    const child = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
    child.setAttribute('width', '5')
    child.setAttribute('height', '5')
    group.append(child)
    b.setCurrentGroup(null)

    a.dblClickEvent({ target: child })
    expect(a.getCurrentGroup()).toBe(group)
    expect(b.getCurrentGroup()).toBe(null)

    b.leaveContext()
    expect(a.getCurrentGroup()).toBe(group)
  })
})
