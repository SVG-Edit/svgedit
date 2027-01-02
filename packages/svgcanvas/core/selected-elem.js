/**
 * Tools for SVG selected element operation.
 * @module selected-elem
 * @license MIT
 *
 * @copyright 2010 Alexis Deveria, 2010 Jeff Schiller
 */

import { removeLabelReferences } from './label-references.js'
import { NS } from './namespaces.js'
import { selectionRoots } from './draw.js'
import * as hstry from './history.js'
import { warn, error } from '../common/logger.js'
import {
  getStrokedBBoxDefaultVisible,
  getPageBounds,
  setHref,
  getHref,
  getLocalHrefId,
  resolveHrefId,
  getVisibleElements,
  isVisibleArtwork,
  hasLayerTransform,
  screenToPage,
  findDefs,
  getRefElem,
  getBBox as utilsGetBBox,
  walkTreePost,
  assignAttributes,
  getFeGaussianBlur
} from './utilities.js'
import { convertToNum, parseOpacity } from './units.js'
import {
  matrixMultiply,
  transformListToTransform,
  getTransformList,
  getRotationCenterFromRotateTransform
} from './math.js'
import { determinant, keepsLengths, withGradientsInPlace, withStartTransform } from './recalculate.js'
import { isGecko } from '../common/browser.js'
import { copySelectionStyle } from './selection.js'
import { copyNodes } from './copy-elem.js'
import { cloneOriginals, repeatCount, singleShape } from './repeat.js'
import { styleSheetMatcher } from './sanitize.js'
import { createClipboardPayload, getElementReferences, labelIdPattern, remapStyleSelectors, remapUrlReferences } from './clipboard.js'
import { getAutoSizes } from './coords.js'
import { addLinkedChanges, cancelSourceMoves, findLinkedMoves, getOwnOffset } from './linked-moves.js'

const {
  MoveElementCommand,
  BatchCommand,
  InsertElementCommand,
  RemoveElementCommand,
  ChangeElementCommand
} = hstry

/**
 * @function module:selected-elem.init
 * @param {module:svgcanvas.SvgCanvas} canvas
 * @returns {void}
 */
export const init = canvas => {
  canvas.copySelectedElements = () => copySelectedElements(canvas)
  canvas.groupSelectedElements = groupSelectedElements.bind(null, canvas) // Wraps all the selected elements in a group (`g`) element.
  canvas.pushGroupProperties = pushGroupProperty.bind(null, canvas) // Pushes all appropriate parent group properties down to its children
  canvas.ungroupSelectedElement = ungroupSelectedElement.bind(null, canvas) // Unwraps all the elements in a selected group (`g`) element
  canvas.moveToTopSelectedElement = moveToTopSelectedElem.bind(null, canvas) // Repositions the selected element to the bottom in the DOM to appear on top
  canvas.moveToBottomSelectedElement = moveToBottomSelectedElem.bind(null, canvas) // Repositions the selected element to the top in the DOM to appear under other elements
  canvas.moveUpDownSelected = moveUpDownSelected.bind(null, canvas) // Moves the select element up or down the stack, based on the visibly
  canvas.moveSelectedElements = moveOnCanvas.bind(null, canvas) // Moves selected elements on the X/Y axis.
  canvas.moveSelectedElementsInDocument = (dx, dy, undoable = true) => moveInDocument(canvas, dx, dy, undoable)
  canvas.cloneSelectedElements = cloneSelectedElements.bind(null, canvas) // Create deep DOM copies (clones) of all selected elements and move them slightly
  canvas.repeatSelection = options => repeatSelection(canvas, options)
  canvas.alignSelectedElements = alignSelectedElements.bind(null, canvas) // Aligns selected elements.
  canvas.updateCanvas = createUpdateCanvas(canvas)
  canvas.cycleElement = cycleElement.bind(null, canvas) // Select the next/previous element within the current layer.
  canvas.deleteSelectedElements = () => deleteSelectedElements(canvas) // Removes all selected elements from the DOM and adds the change to the history
  canvas.getElementSize = getElementSize // Gets the width and height of an element, without its stroke
  canvas.setSelectedElementSize = setSelectedElementSize.bind(null, canvas) // Sets the width and height of the selected element
  canvas.flipSelectedElements = flipSelectedElements.bind(null, canvas) // Flips selected elements horizontally or vertically
}

// The layer stacks a link as one object. A group around the selected
// shape can be part of that object, unless we're editing inside the group.
const stackingObject = (canvas, element) => {
  const context = canvas.getCurrentGroup()
  let node = element
  while (node.parentNode !== context && node.parentNode?.matches?.('g, a')) {
    const parent = node.parentNode
    if (parent.matches('g.layer')) break
    if (Array.from(parent.children).some(child =>
      child !== node && !child.matches('title, desc, metadata, style, defs')
    )) break
    if (parent.localName === 'a') return parent
    node = parent
  }
  return element
}

/**
 * Repositions the selected element to the bottom in the DOM to appear on top of
 * other elements.
 * @function module:selected-elem.SvgCanvas#moveToTopSelectedElem
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @fires module:selected-elem.SvgCanvas#event:changed
 * @returns {void}
 */
const moveToTopSelectedElem = svgCanvas => stackSelection(svgCanvas, 'top')

/**
 * Repositions the selected element to the top in the DOM to appear under
 * other elements.
 * @function module:selected-elem.SvgCanvas#moveToBottomSelectedElement
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @fires module:selected-elem.SvgCanvas#event:changed
 * @returns {void}
 */
const moveToBottomSelectedElem = svgCanvas => stackSelection(svgCanvas, 'bottom')

/**
 * Moves the select element up or down the stack, based on the visibly
 * intersecting elements.
 * @function module:selected-elem.SvgCanvas#moveUpDownSelected
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {"Up"|"Down"} dir - String that's either 'Up' or 'Down'
 * @fires module:selected-elem.SvgCanvas#event:changed
 * @returns {void}
 */
const moveUpDownSelected = (svgCanvas, dir) => stackSelection(svgCanvas, dir)

const stackSelection = (canvas, direction) => {
  const selected = canvas.getSelectedElements().filter(Boolean)
  const roots = new Set(selected.map(el => stackingObject(canvas, el)))
  const forward = direction === 'top' || direction === 'Up'
  const step = direction === 'Up' || direction === 'Down'
  const sibling = forward ? 'nextElementSibling' : 'previousElementSibling'
  const batch = new BatchCommand(`Move ${direction}`)
  const changed = []
  if (step) canvas.setCurBBoxes([])

  // Selection is front to back. Move the leading object first, then let
  // each follower cross the same sibling without overtaking the leader.
  for (const elem of forward ? roots : [...roots].reverse()) {
    const overlaps = step && new Set(canvas.getIntersectionList(
      getStrokedBBoxDefaultVisible([elem], canvas), elem
    ))
    let target
    for (let node = elem[sibling]; node && !roots.has(node); node = node[sibling]) {
      if (node.matches('title, desc, metadata, defs, style')) continue
      if (step && !overlaps.has(node)) continue
      target = node
      if (step) break
    }
    if (!target) continue

    const parent = elem.parentNode
    const next = elem.nextSibling
    parent.insertBefore(elem, forward ? target.nextSibling : target)
    batch.addSubCommand(new MoveElementCommand(elem, next, parent, direction))
    changed.push(elem)
  }
  if (!batch.isEmpty()) {
    canvas.addCommandToHistory(batch)
    canvas.call('changed', changed)
  }
}

/**
 * Moves selected elements on the X/Y axis.
 * @function module:selected-elem.SvgCanvas#moveSelectedElements
 * @param {Float} dx - Float with the distance to move on the x-axis
 * @param {Float} dy - Float with the distance to move on the y-axis
 * @param {boolean} undoable - Boolean indicating whether or not the action should be undoable
 * @param {boolean} [linksAdjusted] - Whether the distances already account for elements that follow their source
 * @fires module:selected-elem.SvgCanvas#event:changed
 * @returns {BatchCommand|void} Batch command for the move
 */

const moveOnCanvas = (svgCanvas, dx, dy, undoable = true, elements = svgCanvas.getSelectedElements(), linksAdjusted = false) => {
  const zoom = svgCanvas.getZoom()
  // if undoable is not sent, default to true
  // if single values, scale them to the zoom
  if (!Array.isArray(dx)) {
    dx /= zoom
    dy /= zoom
  }

  // dx and dy could be arrays
  const offsets = new Map(elements.map((elem, i) => [
    elem,
    Array.isArray(dx) ? { x: dx[i], y: dy[i] } : { x: dx, y: dy }
  ]))
  const links = findLinkedMoves(svgCanvas, linksAdjusted ? [] : elements)

  const batchCmd = new BatchCommand('position')
  elements.forEach(selected => {
    if (selected) {
      const offset = offsets.get(selected)
      const follower = links.followers.get(selected)
      const { x, y } = getOwnOffset(follower, offset, offsets.get(follower?.source))
      // Store the existing transform before modifying
      const existingTransform = selected.getAttribute('transform') || ''
      if (follower && !x && !y) {
        // It still changes its place, so whatever is attached to it has to follow on undo
        if (offset.x || offset.y) batchCmd.addSubCommand(new ChangeElementCommand(selected, { transform: existingTransform }))
        return
      }

      const xform = svgCanvas.getSvgRoot().createSVGTransform()
      const tlist = getTransformList(selected)

      xform.setTranslate(x, y)

      if (tlist.numberOfItems) {
        tlist.insertItemBefore(xform, 0)
      } else {
        tlist.appendItem(xform)
      }

      const cmd = withStartTransform(
        svgCanvas,
        existingTransform,
        () => svgCanvas.recalculateDimensions(selected)
      )
      if (cmd) {
        batchCmd.addSubCommand(cmd)
      } else if ((selected.getAttribute('transform') || '') !== existingTransform) {
        // For groups and other elements where recalculateDimensions returns null,
        // record the transform change directly
        batchCmd.addSubCommand(
          new ChangeElementCommand(selected, { transform: existingTransform })
        )
      }
    }
  })
  cancelSourceMoves(links.nested, source => offsets.get(source))
  addLinkedChanges(batchCmd, links)
  return finishMove(svgCanvas, svgCanvas.getSelectedElements(), batchCmd, undoable)
}

// Use the SVG transforms directly. A screen CTM can include the editor's
// zoom differently on the drawing and its children in Firefox.
const moveInDocument = (canvas, dx, dy, undoable) => {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || (!dx && !dy)) return
  const selected = new Set(canvas.getSelectedElements().filter(Boolean))
  if (!selected.size) return
  const root = canvas.getSvgContent()
  const offsets = new Map([[root, { x: dx, y: dy }]])
  const links = findLinkedMoves(canvas, [...selected])
  const resting = []
  const targets = new Map()
  // Resolve each parent once, before changing any selected element.
  for (const elem of selected) {
    if (elem === root || !elem.transform?.baseVal) return
    const parents = []
    let node = elem.parentNode
    while (!offsets.has(node) && !selected.has(node)) {
      if (!node || node.localName === 'svg') return
      parents.push(node)
      node = node.parentNode
    }
    if (selected.has(node)) continue // Its selected ancestor will move it.
    let offset = offsets.get(node)
    while (parents.length) {
      const parent = parents.pop()
      // The computed transform includes CSS overrides. Avoid the editor's
      // near-zero rounding here, since an invertible scale may be tiny.
      const transform = getComputedStyle(parent).transform
      const list = parent.transform?.baseVal
      let matrix
      if (transform && transform !== 'none') {
        matrix = new DOMMatrix(transform)
        if (!matrix.is2D) return
      } else if (list?.numberOfItems && parent.getCTM) {
        // WebKit reports "none" for SVG attributes too. Use the rendered
        // parent transform so an explicit CSS reset still wins.
        matrix = parent.parentNode.getCTM().inverse().multiply(parent.getCTM())
      }
      if (matrix) {
        const { a, b, c, d } = matrix
        const det = a * d - b * c
        if (!det) return
        const { x, y } = offset
        offset = { x: (d * x - c * y) / det, y: (a * y - b * x) / det }
      }
      offsets.set(parent, offset)
    }
    targets.set(elem, offset)
  }
  const moves = []
  for (const [elem, target] of targets) {
    const follower = links.followers.get(elem)
    const offset = getOwnOffset(follower, target, targets.get(follower?.source) ?? { x: 0, y: 0 })
    if (follower && !offset.x && !offset.y) {
      resting.push(elem)
      continue
    }
    // Coalesce consecutive moves and check the final SVG float before writing.
    const list = elem.transform.baseVal
    const css = getComputedStyle(elem).transform
    const matrix = css && css !== 'none' ? new DOMMatrix(css) : null
    if (matrix && !matrix.is2D) return
    const first = list.numberOfItems && list.getItem(0)
    const shift = first && first.type === SVGTransform.SVG_TRANSFORM_TRANSLATE ? first : null
    const x = offset.x + (shift?.matrix.e ?? 0)
    const y = offset.y + (shift?.matrix.f ?? 0)
    if (!Number.isFinite(Math.fround(x)) || !Number.isFinite(Math.fround(y))) return
    const before = css === 'none' ? elem.getCTM?.() : null
    moves.push({ elem, shift, x, y, css, matrix, before, offset, transform: elem.getAttribute('transform') })
  }

  const batch = new BatchCommand('position')
  for (const { elem, shift, x, y } of moves) {
    const translation = shift || root.createSVGTransform()
    // Chromium clamps large translate() lengths under tiny parent scales.
    if (Math.max(Math.abs(x), Math.abs(y)) >= 2 ** 25) {
      const matrix = root.createSVGMatrix()
      matrix.e = x
      matrix.f = y
      translation.setMatrix(matrix)
    } else translation.setTranslate(x, y)
    if (!shift) elem.transform.baseVal.insertItemBefore(translation, 0)
  }
  // A stylesheet can override even a nonempty SVG transform list. Read the
  // results together before writing any overrides to avoid repeated layout.
  for (const move of moves) {
    const after = move.before && move.elem.getCTM()
    move.overridden = after
      ? after.e === move.before.e && after.f === move.before.f
      : move.matrix && getComputedStyle(move.elem).transform === move.css
  }
  for (const { elem, overridden, transform, matrix, offset } of moves) {
    if (overridden) {
      if (transform === null) elem.removeAttribute('transform')
      else elem.setAttribute('transform', transform)
      const style = elem.getAttribute('style')
      const moved = matrix || new DOMMatrix()
      moved.e += offset.x
      moved.f += offset.y
      elem.style.setProperty('transform', moved.toString(), 'important')
      batch.addSubCommand(new ChangeElementCommand(elem, { style }))
    } else {
      batch.addSubCommand(new ChangeElementCommand(elem, { transform }))
    }
  }
  // These only move along with their source. Whatever is attached to them has to follow on undo.
  for (const elem of resting) {
    batch.addSubCommand(new ChangeElementCommand(elem, { transform: elem.getAttribute('transform') }))
  }
  cancelSourceMoves(links.nested, source => targets.get(source))
  addLinkedChanges(batch, links)
  return finishMove(canvas, canvas.getSelectedElements(), batch, undoable)
}

const finishMove = (canvas, selectedElements, batchCmd, undoable) => {
  const selectorBounds = selectedElements.map(selected => selected ? utilsGetBBox(selected) : null)
  selectedElements.forEach((selected, i) => {
    if (selected) {
      canvas
        .gettingSelectorManager()
        .requestSelector(selected, selectorBounds[i])
        .resize(selectorBounds[i])
    }
  })
  if (!batchCmd.isEmpty()) {
    if (undoable) {
      canvas.addCommandToHistory(batchCmd)
    }
    canvas.call('changed', selectedElements)
    return batchCmd
  }
  return undefined
}

const preservePaint = (original, copy) => {
  const before = getComputedStyle(original)
  const after = getComputedStyle(copy)
  for (const prop of ['color', 'fill', 'stroke', 'fill-opacity', 'stroke-opacity', 'stroke-width']) {
    if (before[prop] !== after[prop]) copy.style.setProperty(prop, before[prop])
  }
}

const paintProperties = ['color', 'fill', 'fill-opacity', 'stroke', 'stroke-opacity', 'stroke-width',
  'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit']
const gridPaint = [...paintProperties, 'opacity', 'fill-rule', 'paint-order', 'stop-color', 'stop-opacity']

const applyLostPaint = (target, lost, isStyled) => {
  const old = {}
  for (const [name, value] of lost) {
    old[name] = target.getAttribute(name)
    target.setAttribute(name, value)
  }
  // Prefer editable presentation attributes. A surviving class selector
  // can still outrank them, in which case only override that property.
  const style = getComputedStyle(target)
  const overrides = lost.filter(([name, value]) =>
    (!isStyled || target.style.getPropertyValue(name) || isStyled(target, name)) &&
    style.getPropertyValue(name) !== value)
  if (overrides.length) {
    old.style = target.getAttribute('style')
    for (const [name, value] of overrides) target.style.setProperty(name, value)
    for (const [name, value] of overrides) {
      if (getComputedStyle(target).getPropertyValue(name) !== value) target.style.setProperty(name, value, 'important')
    }
  }
  return old
}

// A rule outside the selection can depend on the old ID of a group or
// shape. Restore its paint while keeping gradients local to each cell.
const preserveGridPaint = (root, originals, copies, isStyled) => {
  if (!root.querySelector('style')) return
  const tree = element => [element, ...element.querySelectorAll('*')]
  const sources = originals.flatMap(tree)
  withDrawingPaint(root, () => {
    for (let start = 0; start < copies.length; start += originals.length) {
      const cell = copies.slice(start, start + originals.length).flatMap(tree)
      const ids = new Map()
      sources.forEach((source, i) => {
        if (source.id) ids.set(source.id, cell[i].id)
      })
      sources.forEach((source, i) => {
        if (source.namespaceURI !== NS.SVG) return
        const before = getComputedStyle(source)
        const after = getComputedStyle(cell[i])
        const lost = []
        for (const name of gridPaint) {
          const value = before.getPropertyValue(name)
          const paint = value.includes('url(') ? remapUrlReferences(value, ids) : value
          if (paint && paint !== after.getPropertyValue(name)) lost.push([name, paint])
        }
        if (lost.length) applyLostPaint(cell[i], lost, isStyled)
      })
    }
  })
}

const cloneCopies = (canvas, drawing, originals, onMovingTarget) =>
  copyNodes(originals, () => drawing.getNextId(), canvas.getSvgContent(), onMovingTarget)

const appendClone = (parent, original, copy, batchCmd) => {
  parent.append(copy)
  if (original.localName === 'a' && original.id) {
    // A fresh ID can stop a stylesheet rule from matching the link.
    // Only carry over paint that the copy would otherwise lose.
    const wireframe = original.closest('#workarea.wireframe')
    try {
      wireframe?.classList.remove('wireframe')
      preservePaint(original, copy)
      // A selector such as #link > rect applies only to the child.
      const shape = singleShape(original)
      if (shape) preservePaint(shape, singleShape(copy))
    } finally {
      wireframe?.classList.add('wireframe')
    }
  }
  batchCmd.addSubCommand(new InsertElementCommand(copy))
}

/**
 * Create deep DOM copies (clones) of all selected elements and move them slightly
 * from their originals.
 * @function module:selected-elem.SvgCanvas#cloneSelectedElements
 * @param {Float} x Float with the distance to move on the x-axis
 * @param {Float} y Float with the distance to move on the y-axis
 * @returns {void}
 */
const cloneSelectedElements = (svgCanvas, x, y) => {
  const batch = cloneSelection(svgCanvas, x, y)
  if (batch) svgCanvas.addCommandToHistory(batch)
}

// Leave the caller to record the copies, alone or with the rest of a drag.
export const cloneSelection = (svgCanvas, x, y) => {
  const batchCmd = new BatchCommand('Clone Elements')
  const currentGroup = svgCanvas.getCurrentGroup()
  const originals = cloneOriginals(svgCanvas.getSelectedElements().filter(Boolean), currentGroup)
  svgCanvas.clearSelection(true)

  const drawing = svgCanvas.getDrawing()
  const parent = currentGroup || drawing.getCurrentLayer()
  const zoom = svgCanvas.getZoom()
  const copies = cloneCopies(svgCanvas, drawing, originals, instance => {
    // The target moves with the selection. Cancel that extra translation
    // inside the instance's own transform, including when it is scaled.
    const shift = svgCanvas.getSvgRoot().createSVGTransform()
    shift.setTranslate(-x / zoom, -y / zoom)
    getTransformList(instance).appendItem(shift)
  })
  copies.forEach((copy, i) => appendClone(parent, originals[i], copy, batchCmd))

  if (!batchCmd.isEmpty()) {
    svgCanvas.addToSelection(copies)
    // Move the link itself even when selection exposes its child.
    moveOnCanvas(svgCanvas, x, y, false, copies, true)
    return batchCmd
  }
}

const hasCssTransform = isStyled => elem =>
  ['transform', 'rotate', 'scale'].some(property => elem.style?.getPropertyValue(property) || isStyled(elem, property))

const MAX_REPEAT_NODES = 5000

const canRepeatNodes = (originals, count, hasOverride, root) => {
  const movingIds = new Set(originals.map(elem => elem.id).filter(Boolean))
  let remaining = Math.floor(MAX_REPEAT_NODES / count)
  for (const original of originals) {
    const walker = original.ownerDocument.createTreeWalker(original)
    for (let node = original; node; node = walker.nextNode()) {
      if (--remaining < 0) return false
      // Moving a mixed label as a whole cannot compensate just its curved run.
      if (node.localName === 'textPath' && !node.hasAttribute('path') && node.parentNode.childNodes.length > 1) {
        const href = getHref(node)
        if (href?.startsWith('#') && movingIds.has(resolveHrefId(href, root))) return false
      }
      // Independently moved references can get their own compensating transform.
      if ((node === original || ['use', 'text'].includes(node.localName)) && hasOverride(node)) return false
    }
  }
  return true
}

const offsetClone = (elem, x, y, before) => {
  // Retain the copy's own geometry and avoid changing any shared definitions.
  const offset = `matrix(1 0 0 1 ${x} ${y})`
  const transform = elem.getAttribute('transform')
  const transforms = before ? [offset, transform] : [transform, offset]
  elem.setAttribute('transform', transforms.filter(Boolean).join(' '))
}

/**
 * Repeat a selection in a grid within its current layer or group.
 * @function module:selected-elem.SvgCanvas#repeatSelection
 * @param {{ columns: number, rows: number, stepX: number, stepY: number }} options
 * @returns {number} Number of cells created, excluding the original.
 */
const repeatSelection = (canvas, options) => {
  const count = repeatCount(options)
  const selection = canvas.getSelectedElements().filter(Boolean)
  if (!count || !selection.length) return 0

  const currentGroup = canvas.getCurrentGroup()
  const drawing = canvas.getDrawing()
  const parent = currentGroup || drawing.getCurrentLayer()
  const originals = [...new Set(cloneOriginals(selection, currentGroup))]
  const root = canvas.getSvgContent()
  // A shared parent gives all shapes the same local drawing units and paint order.
  if (!root.contains(parent) || drawing.isInLockedLayer(parent) ||
    originals.some(elem => elem.parentNode !== parent || !elem.transform?.baseVal)) return 0
  if (!canRepeatNodes(originals, count, hasCssTransform(styleSheetMatcher(root)), root)) return 0

  const { columns, stepX, stepY } = options
  const copies = []
  const offsetNodes = new Set()
  const batch = new BatchCommand('Repeat selection')
  batch.notifySubcommands = false
  let selecting = false
  try {
    // Clone each cell from the originals so sibling references cannot cross cells.
    for (let cell = 1; cell <= count; cell++) {
      const x = (cell % columns) * stepX
      const y = Math.floor(cell / columns) * stepY
      const cellCopies = cloneCopies(canvas, drawing, originals, instance => {
        offsetClone(instance, -x, -y, false)
        offsetNodes.add(instance)
      })
      copies.push(...cellCopies)
      cellCopies.forEach(copy => {
        offsetClone(copy, x, y, true)
        offsetNodes.add(copy)
      })
    }
    for (const copy of copies) {
      parent.append(copy)
      batch.addSubCommand(new InsertElementCommand(copy))
    }
    // Fresh IDs and a new sibling position can change which CSS rules apply.
    const isStyled = styleSheetMatcher(root)
    if ([...offsetNodes].some(hasCssTransform(isStyled))) {
      copies.forEach(copy => copy.remove())
      return 0
    }
    preserveGridPaint(root, originals, copies, isStyled)
    selecting = true
    canvas.selectOnly(copies, true)
  } catch (err) {
    copies.forEach(copy => copy.remove())
    if (selecting) canvas.selectOnly(selection, true)
    warn('Could not repeat the selection.', err, 'selected-elem')
    return 0
  }

  canvas.addCommandToHistory(batch)
  canvas.call('changed', copies)
  return count
}

/**
 * Aligns selected elements.
 * @function module:selected-elem.SvgCanvas#alignSelectedElements
 * @param {string} type - String with single character indicating the alignment type
 * @param {"selected"|"largest"|"smallest"|"page"} relativeTo
 * @param {boolean} [undoable=true] - Whether the resulting move is committed to the
 * undo history. Pass `false` to have the move applied without committing and return
 * the resulting command so a caller can bundle it into its own batch.
 * @returns {Command|undefined} The batch command describing the move, or `undefined`
 * if nothing moved
 */
const alignSelectedElements = (svgCanvas, type, relativeTo, undoable = true) => {
  const selectedElements = svgCanvas.getSelectedElements()
  const bboxes = [] // angles = [];
  const len = selectedElements.length
  if (!len) {
    return
  }
  let minx = Number.MAX_VALUE
  let maxx = Number.MIN_VALUE
  let miny = Number.MAX_VALUE
  let maxy = Number.MIN_VALUE

  const isHorizontalAlign = (type) => ['l', 'c', 'r', 'left', 'center', 'right'].includes(type)
  const isVerticalAlign = (type) => ['t', 'm', 'b', 'top', 'middle', 'bottom'].includes(type)

  // A selected shape's bounds and translations normally use its parent's
  // axes. Compare shapes in page coordinates when those axes differ.
  const frames = new Map()
  let page
  for (const elem of selectedElements) {
    if (!elem) break
    const parent = elem.parentNode
    if (!frames.has(parent)) {
      const layer = parent.closest('g.layer')
      let frame
      if (layer && (parent !== layer || hasLayerTransform(layer))) {
        page ??= screenToPage(layer)
        if (!page) return
        const screen = parent.getScreenCTM()
        if (!screen) return
        const matrix = page.multiply(screen)
        if (!matrix.is2D || matrix.a * matrix.d === matrix.b * matrix.c) return
        if (!matrix.isIdentity) frame = { page, inverse: matrix.inverse() }
      }
      frames.set(parent, frame)
    }
    const frame = frames.get(parent)
    const box = frame
      ? getPageBounds(elem, svgCanvas.getZoom(), frame.page, svgCanvas.pathActions)
      : getStrokedBBoxDefaultVisible([elem], svgCanvas)
    if (!box) return
    bboxes.push(box)
  }

  // distribute horizontal and vertical align is not support smallest and largest
  if (['smallest', 'largest'].includes(relativeTo) && ['dh', 'distrib_horiz', 'dv', 'distrib_verti'].includes(type)) {
    relativeTo = 'selected'
  }

  // Compare objects along the axis they are aligned on
  const size = isVerticalAlign(type) ? 'height' : 'width'

  switch (relativeTo) {
    case 'smallest':
      if (isHorizontalAlign(type) || isVerticalAlign(type)) {
        const sortedBboxes = bboxes.slice().sort((a, b) => a[size] - b[size])
        const minBbox = sortedBboxes[0]
        minx = minBbox.x
        miny = minBbox.y
        maxx = minBbox.x + minBbox.width
        maxy = minBbox.y + minBbox.height
      }
      break
    case 'largest':
      if (isHorizontalAlign(type) || isVerticalAlign(type)) {
        const sortedBboxes = bboxes.slice().sort((a, b) => a[size] - b[size])
        const maxBbox = sortedBboxes[bboxes.length - 1]
        minx = maxBbox.x
        miny = maxBbox.y
        maxx = maxBbox.x + maxBbox.width
        maxy = maxBbox.y + maxBbox.height
      }
      break
    case 'page':
      ({ x: minx, y: miny } = svgCanvas.getPageOrigin())
      maxx = minx + svgCanvas.getContentW()
      maxy = miny + svgCanvas.getContentH()
      break
    default:
      // 'selected'
      minx = Math.min(...bboxes.map(box => box.x))
      miny = Math.min(...bboxes.map(box => box.y))
      maxx = Math.max(...bboxes.map(box => box.x + box.width))
      maxy = Math.max(...bboxes.map(box => box.y + box.height))
      break
  } // adjust min/max

  let dx, dy
  if (['dh', 'distrib_horiz'].includes(type)) {
    dx = distribute(bboxes, 'x', 'width', minx, maxx, relativeTo === 'page')
    dy = new Array(len).fill(0)
  } else if (['dv', 'distrib_verti'].includes(type)) {
    dx = new Array(len).fill(0)
    dy = distribute(bboxes, 'y', 'height', miny, maxy, relativeTo === 'page')
  } else {
    [dx, dy] = _getNormalDistances(type, selectedElements, bboxes, minx, maxx, miny, maxy)
  }

  // A displacement is a vector. Only the linear part of the inverse applies.
  selectedElements.forEach((elem, i) => {
    const frame = elem && frames.get(elem.parentNode)
    if (!frame) return
    const { a, b, c, d } = frame.inverse
    const x = dx[i]
    const y = dy[i]
    dx[i] = a * x + c * y
    dy[i] = b * x + d * y
  })
  return moveOnCanvas(svgCanvas, dx, dy, undoable)
}

// Keep the existing order by right or bottom edge. The first shape in
// that order may be inside another, so start from the full selection.
const distribute = (boxes, axis, size, start, end, page) => {
  const offsets = new Array(boxes.length).fill(0)
  if (!page && boxes.length < 2) return offsets
  const order = boxes.map((box, index) => ({ index, edge: box[axis] + box[size] }))
  order.sort((a, b) => a.edge - b.edge)

  // Page distribution also leaves a gap at each page edge.
  const occupied = boxes.reduce((total, box) => total + box[size], 0)
  const gap = (end - start - occupied) / (page ? boxes.length + 1 : boxes.length - 1)
  let position = page ? start + gap : start
  for (const { index } of order) {
    const box = boxes[index]
    offsets[index] = position - box[axis]
    position += box[size] + gap
  }
  return offsets
}

/**
 * get normal align distances.
 * (internal call only)
 *
 * @param {string} type
 * @param {Element[]} selectedElements - the array with selected DOM elements
 * @param {module:utilities.BBoxObject} bboxes - bounding box objects
 * @param {Float} minx - selected area min-x
 * @param {Float} maxx - selected area max-x
 * @param {Float} miny - selected area min-y
 * @param {Float} maxy - selected area max-y
 * @returns {Array.Float[]} x and y distances array
 * @private
 */
const _getNormalDistances = (type, selectedElements, bboxes, minx, maxx, miny, maxy) => {
  const len = selectedElements.length
  const dx = new Array(len)
  const dy = new Array(len)

  for (let i = 0; i < len; ++i) {
    if (!selectedElements[i]) {
      break
    }
    // const elem = selectedElements[i];
    const bbox = bboxes[i]
    dx[i] = 0
    dy[i] = 0

    switch (type) {
      case 'l': // left (horizontal)
      case 'left': // left (horizontal)
        dx[i] = minx - bbox.x
        break
      case 'c': // center (horizontal)
      case 'center': // center (horizontal)
        dx[i] = (minx + maxx) / 2 - (bbox.x + bbox.width / 2)
        break
      case 'r': // right (horizontal)
      case 'right': // right (horizontal)
        dx[i] = maxx - (bbox.x + bbox.width)
        break
      case 't': // top (vertical)
      case 'top': // top (vertical)
        dy[i] = miny - bbox.y
        break
      case 'm': // middle (vertical)
      case 'middle': // middle (vertical)
        dy[i] = (miny + maxy) / 2 - (bbox.y + bbox.height / 2)
        break
      case 'b': // bottom (vertical)
      case 'bottom': // bottom (vertical)
        dy[i] = maxy - (bbox.y + bbox.height)
        break
    }
  }

  return [dx, dy]
}

// Selection exposes the shape inside a single-object hyperlink. Copy and
// Cut must agree on the object, including formatted links and edit context.
const linkedObject = (canvas, element) => {
  const parent = element.parentNode
  if (parent?.localName !== 'a' || parent === canvas.getCurrentGroup()) return element
  const single = Array.from(parent.children).every(child =>
    child === element || child.matches('title,desc,metadata')
  )
  return single ? parent : element
}

/**
 * Removes all selected elements from the DOM and adds the change to the
 * history stack.
 * @function module:selected-elem.SvgCanvas#deleteSelectedElements
 * @fires module:selected-elem.SvgCanvas#event:changed
 * @returns {void}
 */
const deleteSelectedElements = (svgCanvas) => {
  const selectedElements = svgCanvas.getSelectedElements()
  const batchCmd = new BatchCommand('Delete Elements')
  const removed = []
  const selectedCopy = [] // selectedElements is being deleted

  selectedElements.forEach(selected => {
    if (selected) {
      // this will unselect the element and remove the selectedOutline
      svgCanvas.gettingSelectorManager().releaseSelector(selected)
      // Remove the path if present.
      svgCanvas.removePath_(selected.id)
      const elem = linkedObject(svgCanvas, selected)
      const { nextSibling, parentNode: parent } = elem
      elem.remove()
      removed.push(elem)
      selectedCopy.push(selected) // for the copy
      batchCmd.addSubCommand(new RemoveElementCommand(elem, nextSibling, parent))
    }
  })
  svgCanvas.setEmptySelectedElements()

  if (!batchCmd.isEmpty()) {
    removeLabelReferences(svgCanvas.getSvgContent(), removed, batchCmd)
    svgCanvas.addCommandToHistory(batchCmd)
  }
  svgCanvas.call('changed', selectedCopy)
  svgCanvas.clearSelection()
}

/**
 * Flips selected elements horizontally or vertically by transforming actual coordinates.
 * @function module:selected-elem.SvgCanvas#flipSelectedElements
 * @param {module:svgcanvas.SvgCanvas} svgCanvas - Owner of the selection
 * @param {number} scaleX - Scale factor for X axis (-1 for horizontal flip, 1 for no flip)
 * @param {number} scaleY - Scale factor for Y axis (1 for no flip, -1 for vertical flip)
 * @fires module:selected-elem.SvgCanvas#event:changed
 * @returns {void}
 */
const flipSelectedElements = (svgCanvas, scaleX, scaleY) => {
  const selectedElements = svgCanvas.getSelectedElements()
  const batchCmd = new BatchCommand('Flip Elements')
  const svgRoot = svgCanvas.getSvgRoot()

  selectedElements.forEach(selected => {
    if (!selected) return

    const existingTransform = selected.getAttribute('transform') || ''
    const tlist = getTransformList(selected)
    const local = transformListToTransform(tlist).matrix
    const parent = selected.parentNode?.getScreenCTM?.()
    const root = svgRoot.getScreenCTM?.()
    const frame = root && parent && determinant(root) ? root.inverse().multiply(parent) : null
    const turned = frame && (frame.b !== 0 || frame.c !== 0)
    if (frame && (frame.is2D === false || !determinant(frame))) return

    let bbox
    if (turned) {
      // Measure the actual outline in the page axes. Rotating the corners
      // of the local box would put the pivot in the wrong place for paths.
      const transform = svgRoot.createSVGTransform()
      transform.setMatrix(frame)
      tlist.insertItemBefore(transform, 0)
      try {
        bbox = getStrokedBBoxDefaultVisible([selected], svgCanvas)
      } finally {
        tlist.removeItem(0)
      }
    } else {
      bbox = getStrokedBBoxDefaultVisible([selected], svgCanvas)
    }
    if (!bbox) return

    const cx = bbox.x + bbox.width / 2
    const cy = bbox.y + bbox.height / 2
    const flipMatrix = svgRoot
      .createSVGMatrix()
      .translate(cx, cy)
      .scaleNonUniform(scaleX, scaleY)
      .translate(-cx, -cy)

    // Apply the page reflection back in the parent’s coordinates.
    const combinedMatrix = turned
      ? matrixMultiply(frame.inverse(), flipMatrix, frame, local)
      : matrixMultiply(flipMatrix, local)

    const flipTransform = svgRoot.createSVGTransform()
    flipTransform.setMatrix(combinedMatrix)

    tlist.clear()
    tlist.appendItem(flipTransform)

    const cmd = withStartTransform(
      svgCanvas,
      existingTransform,
      () => svgCanvas.recalculateDimensions(selected)
    )

    if (cmd) {
      batchCmd.addSubCommand(cmd)
    } else if ((selected.getAttribute('transform') || '') !== existingTransform) {
      batchCmd.addSubCommand(
        new ChangeElementCommand(selected, { transform: existingTransform })
      )
    }

    svgCanvas
      .gettingSelectorManager()
      .requestSelector(selected)
      .resize()
  })

  if (!batchCmd.isEmpty()) {
    svgCanvas.addCommandToHistory(batchCmd)
    svgCanvas.call('changed', selectedElements.filter(Boolean))
  }
}

const hasSizeAttributes = elem => ['rect', 'image', 'foreignObject'].includes(elem.tagName)

/**
 * Gets the size of an element along its own axes, without its stroke. A
 * rotation does not change it.
 * @function module:selected-elem.SvgCanvas#getElementSize
 * @param {Element} elem
 * @returns {{width: Float, height: Float}|null} `null` for an empty group
 */
const getElementSize = elem => {
  const box = utilsGetBBox(elem)
  if (!box || (elem.tagName === 'g' && !box.width && !box.height)) return null
  if (hasSizeAttributes(elem)) return { width: box.width, height: box.height }
  const { a, b, c, d } = transformListToTransform(getTransformList(elem)).matrix
  return { width: box.width * Math.hypot(a, b), height: box.height * Math.hypot(c, d) }
}

/**
 * Sets the size of the selected element, as `getElementSize` gives it. The top
 * left corner stays where it is, except on a rotated rectangle or image: those
 * keep their `x` and `y`, as when setting one side. The flat side of a straight
 * path can't be changed.
 * @function module:selected-elem.SvgCanvas#setSelectedElementSize
 * @param {module:svgcanvas.SvgCanvas} svgCanvas - Owner of the selection
 * @param {Float} width
 * @param {Float} height
 * @fires module:selected-elem.SvgCanvas#event:changed
 * @returns {boolean} Whether the size changed
 */
const setSelectedElementSize = (svgCanvas, width, height) => {
  const [selected] = svgCanvas.getSelectedElements()
  const size = selected && getElementSize(selected)
  const isValid = (value, old) => value > 0 || value === old
  if (!size || !isValid(width, size.width) || !isValid(height, size.height)) return false
  if (width === size.width && height === size.height) return false
  const scaleX = size.width ? width / size.width : 1
  const scaleY = size.height ? height / size.height : 1
  const batchCmd = new BatchCommand('Resize')
  if (hasSizeAttributes(selected)) {
    for (const [attr, value] of [['width', width], ['height', height]]) {
      svgCanvas.undoMgr.beginUndoableChange(attr, [selected])
      svgCanvas.changeSelectedAttributeNoUndo(attr, value, [selected])
      const cmd = svgCanvas.undoMgr.finishUndoableChange()
      if (!cmd.isEmpty()) batchCmd.addSubCommand(cmd)
    }
  } else {
    if (scaleX === 1 && scaleY === 1) return false
    const { x, y } = utilsGetBBox(selected)
    const existingTransform = selected.getAttribute('transform') || ''
    const tlist = getTransformList(selected)
    const svgRoot = svgCanvas.getSvgRoot()
    const [back, scale, origin] = [0, 1, 2].map(() => svgRoot.createSVGTransform())
    back.setTranslate(x, y)
    scale.setScale(scaleX, scaleY)
    origin.setTranslate(-x, -y)
    for (const transform of [back, scale, origin]) tlist.appendItem(transform)
    const cmd = withStartTransform(svgCanvas, existingTransform, () => svgCanvas.recalculateDimensions(selected))
    batchCmd.addSubCommand(cmd || new ChangeElementCommand(selected, { transform: existingTransform }))
  }

  svgCanvas.addCommandToHistory(batchCmd)
  svgCanvas.gettingSelectorManager().requestSelector(selected).resize()
  svgCanvas.call('changed', [selected])
  return true
}

// Copy just the selected branches of a link. Keep one wrapper even when
// several of its descendants are selected, but never nest a link when
// editing inside that same anchor.
const linkedClipboardRoots = (canvas, selection) => {
  const context = canvas.getCurrentGroup()
  const links = new Map()
  const roots = new Set()
  for (const element of selection) {
    const link = element.closest('a')
    if (!link || (context && link.contains(context))) {
      roots.add(element)
      continue
    }
    roots.add(link)
    if (!links.has(link)) links.set(link, new Set())
    links.get(link).add(element)
  }
  return Array.from(roots, root => {
    const selected = links.get(root)
    if (!selected) return root
    const branch = element => {
      if (selected.has(element) || element.matches('title, desc, metadata, style')) return element.cloneNode(true)
      const copy = element.cloneNode(false)
      for (const child of element.children) {
        if (child.matches('title, desc, metadata, style') || [...selected].some(item => child.contains(item))) {
          copy.append(branch(child))
        }
      }
      return copy
    }
    const copy = branch(root)
    // A paste outside the original group no longer inherits its paint.
    for (const name of ['fill', 'stroke', 'stroke-width', 'fill-opacity', 'stroke-opacity', 'color']) {
      if (!isInherited(getPresentation(root, name))) continue
      for (let parent = root.parentElement; parent && parent !== canvas.getSvgContent(); parent = parent.parentElement) {
        const value = getPresentation(parent, name)
        if (!isInherited(value)) {
          copy.setAttribute(name, value)
          break
        }
      }
    }
    return copy
  })
}

/**
 * Remembers the current selected elements on the clipboard.
 * @function module:selected-elem.SvgCanvas#copySelectedElements
 * @returns {void}
 */
const copySelectedElements = (svgCanvas) => {
  const selectedElements = svgCanvas.getSelectedElements().filter(Boolean)
  const roots = linkedClipboardRoots(svgCanvas, selectedElements)
  const data = JSON.stringify(createClipboardPayload(svgCanvas, roots))
  svgCanvas.setClipboardData(data)
  svgCanvas.call('clipboardChanged')
  svgCanvas.flashStorage()
}

/**
 * Wraps all the selected elements in a group (`g`) element.
 * @function module:selected-elem.SvgCanvas#groupSelectedElements
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {"a"|"g"} [type="g"] - type of element to group into, defaults to `<g>`
 * @param {string} [urlArg]
 * @returns {void}
 */
const groupSelectedElements = (svgCanvas, type, urlArg) => {
  const selectedElements = svgCanvas.getSelectedElements().filter(Boolean)
  if (!type) {
    type = 'g'
  }
  let cmdStr = ''
  let url

  switch (type) {
    case 'a': {
      cmdStr = 'Make hyperlink'
      url = urlArg || ''
      break
    }
    default: {
      type = 'g'
      cmdStr = 'Group Elements'
      break
    }
  }

  const roots = type === 'g' ? selectionRoots(selectedElements, svgCanvas) : selectedElements
  const batchCmd = new BatchCommand(cmdStr)

  // create and insert the group element
  const g = svgCanvas.addSVGElementsFromJson({
    element: type,
    attr: {
      id: svgCanvas.getNextId()
    }
  })
  if (type === 'a') {
    setHref(g, url)
  }
  batchCmd.addSubCommand(new InsertElementCommand(g))

  // now move all children into the group
  for (let elem of roots.reverse()) {
    if (
      type === 'a' &&
      elem.parentNode.tagName === 'a' &&
      elem.parentNode.childNodes.length === 1
    ) {
      elem = elem.parentNode
    }

    const oldNextSibling = elem.nextSibling
    const oldParent = elem.parentNode
    g.append(elem)
    batchCmd.addSubCommand(
      new MoveElementCommand(elem, oldNextSibling, oldParent)
    )
  }
  if (!batchCmd.isEmpty()) {
    svgCanvas.addCommandToHistory(batchCmd)
  }

  // update selection
  svgCanvas.selectOnly([g], true)
}

/**
 * Whether a shape would look different if its scale or skew became part of its
 * position and size. An outline, dashes, markers, rounded corners, a pattern and
 * a filter would not scale with it, and a circle would not become an ellipse.
 * An image with automatic dimensions must keep sizing itself from its picture.
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {Element} elem
 * @returns {boolean}
 */
const needsScale = (svgCanvas, elem) => {
  if (getAutoSizes(elem).length) return true
  if (!elem.matches('circle, ellipse, line, path, polygon, polyline, rect')) return false
  const matrix = transformListToTransform(getTransformList(elem)).matrix
  // Nothing is left to see of a shape that is scaled to zero
  if (keepsLengths(matrix) || !determinant(matrix)) return false
  if (elem.localName === 'circle' && Math.abs(Math.abs(matrix.a) - Math.abs(matrix.d)) > 1e-4) return true
  const style = getComputedStyle(elem)
  if (elem.localName === 'rect' && [style.rx, style.ry].some(radius => Number.parseFloat(radius) > 0)) return true
  if ([style.filter, style.markerStart, style.markerMid, style.markerEnd].some(value => value && value !== 'none')) return true
  if ([style.fill, style.stroke].some(paint => getRefElem(paint, svgCanvas.getSvgRoot())?.localName === 'pattern')) return true
  return style.stroke !== 'none' && Number.parseFloat(style.strokeWidth) > 0
}

/**
 * Normalizes a child after a parent group's transform has been pushed onto it.
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {Element} elem
 * @param {string|null} oldTransform
 * @param {BatchCommand} batchCmd
 * @returns {void}
 */
const normalizePushedGroupChild = (svgCanvas, elem, oldTransform, batchCmd) => {
  const oldTransformValue = oldTransform || ''
  // Starting from the current transform makes this a change that keeps the scale
  const keepScale = needsScale(svgCanvas, elem)
  let cmd = withStartTransform(
    svgCanvas,
    keepScale ? elem.getAttribute('transform') : oldTransformValue,
    () => svgCanvas.recalculateDimensions(elem)
  )

  if ((!cmd || keepScale) && (elem.getAttribute('transform') || '') !== oldTransformValue) {
    cmd = new ChangeElementCommand(elem, { transform: oldTransformValue })
  }

  if (cmd) {
    batchCmd.addSubCommand(cmd)
  }
}

const clonePushedGroupTransform = (svgCanvas, xform) => {
  const clone = svgCanvas.getSvgRoot().createSVGTransform()

  if (xform.type === SVGTransform.SVG_TRANSFORM_ROTATE) {
    const { x, y } = getRotationCenterFromRotateTransform(xform)
    clone.setRotate(xform.angle, x, y)
  } else {
    clone.setMatrix(xform.matrix)
  }

  return clone
}

// The attributes of a group that its children inherit
const variantStyles = ['font-variant-caps', 'font-variant-ligatures', 'font-variant-numeric']
// Read before detaching a group, symbol or use. Keep a local shorthand reset
// even when its computed value happens to match the parent's default.
const localVariants = (element) => {
  const style = getComputedStyle(element)
  const parent = element.parentElement && getComputedStyle(element.parentElement)
  const result = new Map()
  for (const name of variantStyles) {
    const own = getPresentation(element, name)
    const shorthand = getPresentation(element, 'font-variant')
    const computed = style.getPropertyValue(name)
    if (!isInherited(own)) result.set(name, computed || own)
    else if (!isInherited(shorthand)) result.set(name, computed || (name === 'font-variant-caps' && shorthand === 'small-caps' ? shorthand : 'normal'))
    else if (computed && computed !== parent?.getPropertyValue(name)) result.set(name, computed)
  }
  return result
}

const inheritedAttributes = [
  ...variantStyles,
  'clip-rule', 'color', 'direction', 'dominant-baseline', 'fill', 'fill-opacity',
  'fill-rule', 'font-family', 'font-size', 'font-stretch', 'font-style',
  'font-variant', 'font-weight', 'image-rendering', 'letter-spacing',
  'marker-end', 'marker-mid', 'marker-start', 'paint-order', 'shape-rendering',
  'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap',
  'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width',
  'text-anchor', 'text-rendering', 'visibility', 'word-spacing', 'writing-mode'
]

const isInherited = value => !value || /^(inherit|unset)$/i.test(value)

const isNotDrawn = elem => /^(title|desc|metadata|defs)$/.test(elem.localName)

// Elements that are only drawn where something refers to them, in the coordinates of that element.
// They can be next to the shapes, and their content inherits the style of the group.
const isDefinition = elem => /^(clipPath|filter|linearGradient|marker|mask|pattern|radialGradient|symbol)$/.test(elem.localName)

// An inline style wins over the attribute
const getPresentation = (elem, name) => elem.style?.getPropertyValue(name) || elem.getAttribute(name)?.trim()

/**
 * @param {Element} elem
 * @returns {Float} The element's own opacity, 1 if it has none
 */
const getOpacityValue = elem => parseOpacity(getPresentation(elem, 'opacity'))

/**
 * @param {Element|null} filter
 * @returns {Float[]} The horizontal and vertical blur of a filter
 */
const getDeviation = filter => {
  const value = (filter && getFeGaussianBlur(filter)?.getAttribute('stdDeviation')) || '0'
  const [x, y = x] = value.trim().split(/[\s,]+/).map(number => Number(number) || 0)
  return [x, y]
}

const appendToDefs = (svgCanvas, elem, batchCmd) => {
  const isNew = !svgCanvas.getSvgContent().getElementsByTagNameNS(NS.SVG, 'defs').length
  const defs = findDefs(svgCanvas.getSvgContent())
  if (isNew) batchCmd.addSubCommand(new InsertElementCommand(defs))
  defs.append(elem)
  batchCmd.addSubCommand(new InsertElementCommand(elem))
}

/**
 * Gives the children of a group that is about to be removed its opacity and
 * filter, which they do not inherit.
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {SVGAElement|SVGGElement} g
 * @param {BatchCommand} batchCmd - History for the entire ungroup operation
 * @returns {void}
 */
const pushOpacityAndFilter = (svgCanvas, g, batchCmd) => {
  const opacity = getOpacityValue(g)
  const filterUrl = getPresentation(g, 'filter')
  const groupFilter = filterUrl ? getRefElem(filterUrl, svgCanvas.getSvgRoot()) : null
  const groupBlur = getDeviation(groupFilter)

  const setPresentation = (elem, name, value) => {
    const oldValues = { [name]: elem.getAttribute(name) }
    if (elem.style?.getPropertyValue(name)) {
      oldValues.style = elem.getAttribute('style')
      elem.style.removeProperty(name)
    }
    elem.setAttribute(name, value)
    batchCmd.addSubCommand(new ChangeElementCommand(elem, oldValues))
  }

  for (const elem of g.children) {
    if (isNotDrawn(elem) || isDefinition(elem)) continue

    if (opacity !== 1) {
      setPresentation(elem, 'opacity', getOpacityValue(elem) * opacity)
    }

    if (groupFilter) {
      // Work on a copy, as other elements can use the same filter
      const ownFilterUrl = getPresentation(elem, 'filter')
      const ownFilter = ownFilterUrl ? getRefElem(ownFilterUrl, svgCanvas.getSvgRoot()) : null
      const ownBlur = getDeviation(ownFilter)
      const hasOwnBlur = ownBlur.some(Boolean)
      const copy = svgCanvas.getDrawing().copyElem(hasOwnBlur ? ownFilter : groupFilter)
      if (hasOwnBlur) {
        const [x, y] = groupBlur.map((blur, axis) => blur + ownBlur[axis])
        getFeGaussianBlur(copy).setAttribute('stdDeviation', x === y ? x : `${x} ${y}`)
        svgCanvas.setBlurOffsets(copy, Math.max(x, y))
      }
      const id = `${elem.id}_${hasOwnBlur || groupBlur.some(Boolean) ? 'blur' : 'filter'}`
      if (elem.id && !elem.ownerDocument.getElementById(id)) copy.id = id
      appendToDefs(svgCanvas, copy, batchCmd)
      setPresentation(elem, 'filter', `url(#${copy.id})`)
    }
  }
}

/**
 * A mask is limited to an area around the element that uses it, by default.
 * Returns a mask with the area of the group, for the use on its children.
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {SVGMaskElement} mask
 * @param {SVGAElement|SVGGElement} g
 * @param {BatchCommand} batchCmd
 * @returns {SVGMaskElement}
 */
const getMaskWithGroupArea = (svgCanvas, mask, g, batchCmd) => {
  if (mask.getAttribute('maskUnits') === 'userSpaceOnUse') return mask
  const copy = svgCanvas.getDrawing().copyElem(mask)
  const box = g.getBBox()
  const area = [['x', box.x, box.width, -0.1], ['y', box.y, box.height, -0.1], ['width', 0, box.width, 1.2], ['height', 0, box.height, 1.2]]
  for (const [name, start, size, byDefault] of area) {
    const value = mask.getAttribute(name)?.trim()
    const number = Number.parseFloat(value)
    const part = Number.isNaN(number) ? byDefault : value.endsWith('%') ? number / 100 : number
    copy.setAttribute(name, start + part * size)
  }
  copy.setAttribute('maskUnits', 'userSpaceOnUse')
  appendToDefs(svgCanvas, copy, batchCmd)
  return copy
}

// The reference to the clip path or mask of an element, also from a stylesheet
const getClip = (elem, name) => {
  const value = getComputedStyle(elem).getPropertyValue(name === 'mask' ? 'mask-image' : name)
  return value && value !== 'none' ? value : null
}

const isLocalClip = value => /^url\(["']?#[^"')]+["']?\)$/.test(value)

// Keep a property outside a child's own coordinate system.
const wrapChild = (svgCanvas, elem, batchCmd) => {
  const wrapper = svgCanvas.getDOMDocument().createElementNS(NS.SVG, 'g')
  wrapper.id = svgCanvas.getNextId()
  const { nextSibling, parentNode } = elem
  elem.before(wrapper)
  batchCmd.addSubCommand(new InsertElementCommand(wrapper))
  wrapper.append(elem)
  batchCmd.addSubCommand(new MoveElementCommand(elem, nextSibling, parentNode))
  return wrapper
}

/**
 * Gives the children of a group that is about to be removed its clip path or
 * mask. One in units of the group is left out, as it has another size on a child.
 * So are basic shapes, several masks and references to another file.
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {SVGAElement|SVGGElement} g
 * @param {'clip-path'|'mask'} name
 * @param {BatchCommand} batchCmd - History for the entire ungroup operation
 * @returns {void}
 */
const pushClip = (svgCanvas, g, name, batchCmd) => {
  const value = getClip(g, name)
  let ref = isLocalClip(value) ? getRefElem(value, svgCanvas.getSvgRoot()) : null
  if (!ref || ref.getAttribute(name === 'mask' ? 'maskContentUnits' : 'clipPathUnits') === 'objectBoundingBox') return
  if (name === 'mask') ref = getMaskWithGroupArea(svgCanvas, ref, g, batchCmd)

  for (const elem of [...g.children]) {
    if (isNotDrawn(elem) || isDefinition(elem)) continue
    const ownValue = elem.getAttribute(name)
    const hasOwnClip = getClip(elem, 'clip-path') || getClip(elem, 'mask')
    elem.setAttribute(name, `url(#${ref.id})`)
    const isOverridden = !getClip(elem, name) // by a stylesheet
    ownValue === null ? elem.removeAttribute(name) : elem.setAttribute(name, ownValue)

    let target = elem
    // The clip of the group is in the coordinates of the group. A child with its own
    // coordinates or clip gets a group around it, so that it keeps both.
    if (elem.hasAttribute('transform') || hasOwnClip || isOverridden || elem.localName === 'svg') {
      target = wrapChild(svgCanvas, elem, batchCmd)
    }
    const oldValue = target.getAttribute(name)
    target.setAttribute(name, `url(#${ref.id})`)
    batchCmd.addSubCommand(new ChangeElementCommand(target, { [name]: oldValue }))
  }
}

// Wireframe substitutes the editor's own fill and stroke for the drawing's.
const withDrawingPaint = (content, read) => {
  const wireframe = content.closest('#workarea.wireframe')
  wireframe?.classList.remove('wireframe')
  try {
    return read()
  } finally {
    wireframe?.classList.add('wireframe')
  }
}

// Removing a group can stop a selector from matching the parent or a child.
// Read the paint before pushing attributes down, while those rules still apply.
const readGroupPaint = group => {
  const paint = new Map()
  for (const child of group.children) {
    if (isNotDrawn(child) || isDefinition(child) || child.localName === 'style') continue
    const style = getComputedStyle(child)
    paint.set(child, paintProperties.map(name => [name, style.getPropertyValue(name)]))
  }
  return paint
}

const restoreGroupPaint = (svgCanvas, paint, batchCmd) => {
  const changes = []
  for (const [child, properties] of paint) {
    const style = getComputedStyle(child)
    const lost = properties.filter(([name, value]) => value && style.getPropertyValue(name) !== value)
    if (lost.length) changes.push([child, lost])
  }
  if (!changes.length) return

  const content = svgCanvas.getSvgContent()
  const referenced = new Set()
  for (const use of content.querySelectorAll('use')) {
    const href = getHref(use)
    if (href?.startsWith('#')) referenced.add(resolveHrefId(href, content))
  }
  for (const [child, lost] of changes) {
    // A use inherits from its own ancestors. Keep the old group's paint
    // outside the shared shape so each instance still supplies its color.
    const target = referenced.has(child.id) ? wrapChild(svgCanvas, child, batchCmd) : child
    const old = applyLostPaint(target, lost)
    batchCmd.addSubCommand(new ChangeElementCommand(target, old))
  }
}

/**
 * Gives the children of a group that is about to be removed the style they
 * inherit from it, unless they have their own.
 * @param {SVGAElement|SVGGElement} g
 * @param {BatchCommand} batchCmd - History for the entire ungroup operation
 * @param {Map<string, string>} [paint] - Only transfer these stylesheet properties when copying a referenced group
 * @returns {void}
 */
const pushInheritedStyle = (g, batchCmd, paint) => {
  const getLines = elem => (getPresentation(elem, 'text-decoration') || '')
    .split(/\s+/).filter(line => line !== 'none' && !isInherited(line))
  const groupLines = paint ? [] : getLines(g)
  const variants = localVariants(g)
  const inherited = paint || inheritedAttributes
    .map(name => [name, variants.get(name) || getPresentation(g, name)])
    .filter(([, value]) => !isInherited(value))

  for (const elem of g.children) {
    if (isNotDrawn(elem)) continue
    const oldValues = {}
    for (const [name, value] of inherited) {
      if (!isInherited(getPresentation(elem, name))) continue
      if (variantStyles.includes(name)) {
        if (!isInherited(getPresentation(elem, 'font-variant'))) continue
        const current = getComputedStyle(elem).getPropertyValue(name)
        if (current && !isInherited(current) && current !== value) continue
        oldValues.style ??= elem.getAttribute('style')
        elem.style.setProperty(name, value, elem.style.getPropertyPriority(name))
        continue
      }
      // An inline `inherit` would still win over the attribute
      if (elem.style?.getPropertyValue(name)) {
        oldValues.style ??= elem.getAttribute('style')
        elem.style.removeProperty(name)
      }
      oldValues[name] = elem.getAttribute(name)
      elem.setAttribute(name, value)
    }
    // Text is not decorated by its own lines only, but by those of the group as well
    if (groupLines.length && ['a', 'g', 'switch', 'text', 'use'].includes(elem.localName)) {
      const lines = [...new Set([...groupLines, ...getLines(elem)])].join(' ')
      if (elem.style?.getPropertyValue('text-decoration')) {
        oldValues.style ??= elem.getAttribute('style')
        elem.style.removeProperty('text-decoration')
      }
      oldValues['text-decoration'] = elem.getAttribute('text-decoration')
      elem.setAttribute('text-decoration', lines)
    }
    if (Object.keys(oldValues).length) {
      batchCmd.addSubCommand(new ChangeElementCommand(elem, oldValues))
    }
  }
}

/**
 * A child that gets the transform of its group shows it in every `<use>` of the
 * child as well. This takes it out again, so the instances stay in place.
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {Element[]} targets - The children that got the transform
 * @param {DOMMatrix|SVGMatrix} matrix - The transform of the group
 * @param {BatchCommand} batchCmd
 * @returns {void}
 */
const keepInstancesInPlace = (svgCanvas, targets, matrix, batchCmd) => {
  const ids = new Set(targets.filter(({ id }) => id).map(({ id }) => id))
  if (!ids.size || !determinant(matrix)) return

  for (const use of svgCanvas.getSvgContent().getElementsByTagNameNS(NS.SVG, 'use')) {
    if (!ids.has(getLocalHrefId(getHref(use)))) continue
    const transform = use.getAttribute('transform')
    const [x, y] = ['x', 'y'].map(name => use.getAttribute(name))
    const [left, top] = ['x', 'y'].map(name => use[name]?.baseVal.value ?? (Number(use.getAttribute(name)) || 0))
    const position = svgCanvas.getSvgRoot().createSVGMatrix().translate(left, top)
    const placed = matrixMultiply(transformListToTransform(getTransformList(use)).matrix, position, matrix.inverse())
    const isMoved = [placed.a - 1, placed.b, placed.c, placed.d - 1].every(value => Math.abs(value) < 1e-6)
    // A place in other units, such as a percentage, stays as it is
    if (isMoved && !isNaN(x) && !isNaN(y)) {
      use.removeAttribute('transform')
      use.setAttribute('x', placed.e)
      use.setAttribute('y', placed.f)
    } else {
      const { a, b, c, d, e, f } = matrixMultiply(placed, position.inverse())
      if (isMoved && !e && !f) use.removeAttribute('transform')
      else use.setAttribute('transform', `matrix(${[a, b, c, d, e, f].join(' ')})`)
    }
    batchCmd.addSubCommand(new ChangeElementCommand(use, { transform, x, y }))
  }
}

/**
 * Pushes the transform of a group down to its children, then removes it from
 * the group. When the group itself is about to be removed, its opacity and
 * filter are pushed as well.
 * @function module:selected-elem.SvgCanvas#pushGroupProperty
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {SVGAElement|SVGGElement} g
 * @param {boolean} [ungrouping] - Whether the group is about to be removed
 * @returns {BatchCommand|void} The change to add to the history, if there was one
 */
const pushGroupProperty = (svgCanvas, g, ungrouping) => {
  const children = g.childNodes
  const len = children.length
  const xform = g.getAttribute('transform')

  const glist = getTransformList(g)

  const batchCmd = new BatchCommand('Push group properties')
  const matrix = transformListToTransform(glist).matrix
  const moved = []

  // A group that is only being entered stays in place and keeps its own opacity, filter and clip
  if (ungrouping) {
    pushOpacityAndFilter(svgCanvas, g, batchCmd)
    pushClip(svgCanvas, g, 'mask', batchCmd)
    pushClip(svgCanvas, g, 'clip-path', batchCmd)
  }

  let linkedIds
  for (let i = 0; i < len; i++) {
    const elem = children[i]

    if (elem.nodeType !== 1 || isDefinition(elem)) {
      continue
    }

    // Preserve the nested SVG viewport instead of flattening its transform
    // into geometry. Its x/y offsets remain relative to the parent transform.
    if (elem.localName === 'svg' && xform) {
      const transform = elem.getAttribute('transform')
      if (elem.id) {
        linkedIds ??= new Set([...svgCanvas.getSvgContent().getElementsByTagNameNS(NS.SVG, 'use')]
          .map(use => getLocalHrefId(getHref(use))))
        if (linkedIds.has(elem.id)) {
          const { transformOrigin, transformBox } = getComputedStyle(elem)
          // A rotation or skew and its inverse restore the pixels, but expand
          // the axis-aligned selection box twice. Also keep the group transform
          // separate if there is no inverse or the SVG has a pivot of its own.
          if (matrix.b || matrix.c || !determinant(matrix) || transform ||
            transformOrigin !== '0px 0px' || transformBox !== 'view-box') {
            if (!ungrouping && g.childElementCount === 1) return
            wrapChild(svgCanvas, elem, batchCmd).setAttribute('transform', xform)
            continue
          }
          // Inside a use the viewport can otherwise scale about its center.
          const origin = elem.getAttribute('transform-origin')
          elem.setAttribute('transform-origin', '0 0')
          batchCmd.addSubCommand(new ChangeElementCommand(elem, { 'transform-origin': origin }))
        }
      }
      elem.setAttribute('transform', transform ? xform + ' ' + transform : xform)
      batchCmd.addSubCommand(new ChangeElementCommand(elem, { transform }))
      moved.push(elem)
      continue
    }

    const chtlist = getTransformList(elem)

    // Hopefully not a problem to add this. Necessary for elements like <desc/>
    if (!chtlist) {
      continue
    }

    // Apparently <defs> can get get a transformlist, but we don't want it to have one!
    if (elem.tagName === 'defs') {
      continue
    }

    if (glist.numberOfItems) {
      const oldxform = elem.getAttribute('transform')

      // A single rotation needs no composition. Keep the original attribute:
      // inserting an SVGTransform can omit the center of a small rotation
      // from the string used for history and saving, even when the CTM is right.
      if (xform && glist.numberOfItems === 1 && !chtlist.numberOfItems &&
        glist.getItem(0).type === SVGTransform.SVG_TRANSFORM_ROTATE && glist.getItem(0).angle !== 0) {
        elem.setAttribute('transform', xform)
        batchCmd.addSubCommand(new ChangeElementCommand(elem, { transform: oldxform }))
        moved.push(elem)
        continue
      }

      // Prepend the parent transforms in order before normalizing the result.
      // Preserve the order of the child transformations during composition.
      for (let j = glist.numberOfItems - 1; j >= 0; j--) {
        chtlist.insertItemBefore(clonePushedGroupTransform(svgCanvas, glist.getItem(j)), 0)
      }
      normalizePushedGroupChild(svgCanvas, elem, oldxform, batchCmd)
      moved.push(elem)
    }
  }

  keepInstancesInPlace(svgCanvas, moved, matrix, batchCmd)

  // remove transform and make it undo-able
  if (xform) {
    const changes = { transform: xform }
    g.setAttribute('transform', '')
    g.removeAttribute('transform')
    batchCmd.addSubCommand(new ChangeElementCommand(g, changes))
  }

  if (!batchCmd.isEmpty()) {
    return batchCmd
  }
  return undefined
}

/**
 * Collect paint before detaching the instance. Ignore defaults inherited
 * from the definition's container, which is outside the use instance.
 * @param {SVGElement} element Symbol or linked instance
 * @returns {Map<string, string>} Paint supplied by the element
 */
const linkedPaint = (element) => {
  const style = getComputedStyle(element)
  const parentStyle = element.parentElement && getComputedStyle(element.parentElement)
  const paint = new Map()
  for (const name of ['color', 'fill', 'stroke']) {
    const declared = element.style.getPropertyValue(name) || element.getAttribute(name)?.trim()
    if (declared?.toLowerCase() === 'inherit') continue
    if (!declared && style[name] === parentStyle?.[name]) continue
    // Keep local gradient references and currentColor relative to the artwork.
    const relative = declared && /^(url\(|currentcolor$)/i.test(declared)
    const value = relative ? declared : style[name] || declared
    if (value) paint.set(name, value)
  }
  return paint
}

/**
 * @param {Element} use
 * @param {Element} symbol The element it refers to
 * @param {SVGGElement|null} frame A group for the clip or mask of the instance
 * @returns {{transform: string, viewport: {width: Float, height: Float}}} The
 * transform from the artwork of the symbol to the place where the instance shows
 * it, with the `transform` of the instance left out, and the size of the
 * viewport that percentages in the artwork refer to
 */
const getUseTransform = (use, symbol, frame) => {
  // The browser reads units and percentages of a <use>, but not of a <symbol>
  const probe = use.cloneNode()
  for (const name of ['width', 'height']) {
    const size = [use, symbol].map(elem => elem.getAttribute(name)).find(value => value && value !== 'auto')
    probe.setAttribute(name, size || '100%')
  }
  use.before(probe)
  const [leftOffset, topOffset, width, height] = ['x', 'y', 'width', 'height']
    .map(name => probe[name]?.baseVal.value ?? (Number(probe.getAttribute(name)) || 0))
  probe.remove()

  // A clip on the instance follows its x and y, but not the scale and
  // offsets imposed by the symbol's viewBox.
  if (frame) {
    const placement = `translate(${leftOffset},${topOffset})`
    frame.setAttribute('transform', ((use.getAttribute('transform') || '') + ' ' + placement).trim())
  }
  const x = frame ? 0 : leftOffset
  const y = frame ? 0 : topOffset

  // An SVG keeps its own viewport, including its viewBox and offsets.
  if (symbol.localName === 'svg') return { transform: `translate(${x},${y})`, viewport: { width, height } }

  const [minX, minY, vbWidth, vbHeight] = (symbol.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number)
  if (![vbWidth, vbHeight, width, height].every(length => length > 0)) {
    return { transform: `translate(${x - (minX || 0)},${y - (minY || 0)})`, viewport: { width, height } }
  }

  let scaleX = width / vbWidth
  let scaleY = height / vbHeight
  const [align, fit] = (symbol.getAttribute('preserveAspectRatio') || 'xMidYMid').trim().split(/\s+/)
  if (align !== 'none') {
    scaleX = scaleY = fit === 'slice' ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY)
  }
  // The space left over on each axis goes after, around or before the artwork
  const offset = (axis, space) => align.includes(`${axis}Min`) || align === 'none' ? 0 : align.includes(`${axis}Max`) ? space : space / 2
  const left = x + offset('x', width - vbWidth * scaleX) - minX * scaleX
  const top = y + offset('Y', height - vbHeight * scaleY) - minY * scaleY
  const scale = scaleX === 1 && scaleY === 1 ? '' : ` scale(${scaleX},${scaleY})`
  return { transform: `translate(${left},${top})${scale}`, viewport: { width: vbWidth, height: vbHeight } }
}

const lengthAttributes = [
  'x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'y1', 'x2', 'y2', 'dx', 'dy',
  'stroke-width', 'stroke-dasharray', 'stroke-dashoffset'
]

// A percentage in these refers to a bounding box or to a viewport of their own
const ownPercentages = [
  'svg *', 'symbol', 'symbol *', 'marker', 'marker *', 'pattern', 'pattern *', 'filter', 'filter *',
  'mask:not([maskUnits="userSpaceOnUse"])', '[maskContentUnits="objectBoundingBox"] *', '[clipPathUnits="objectBoundingBox"] *',
  'linearGradient', 'radialGradient', 'stop'
].join()

/**
 * Artwork that leaves its symbol also leaves the viewport that its percentages
 * refer to, so this replaces them with numbers.
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {Element} root The group with the copied artwork, not in the drawing yet
 * @param {{width: Float, height: Float}} viewport
 * @returns {void}
 */
const resolvePercentages = (svgCanvas, root, { width, height }) => {
  const container = { getWidth: () => width, getHeight: () => height }
  for (const elem of [root, ...root.querySelectorAll('*')]) {
    if (elem.matches(ownPercentages)) continue
    // Without a size, a nested viewport is as large as the one around it
    const href = elem.localName === 'use' && getHref(elem)
    const target = href && href.startsWith('#') ? svgCanvas.getElement(resolveHrefId(href, svgCanvas.getSvgContent())) : elem
    if (['svg', 'symbol'].includes(target?.localName)) {
      for (const name of ['width', 'height']) {
        const size = [elem, target].map(source => source.getAttribute(name)).find(Boolean)
        const isAuto = !size || (size === 'auto' && elem.localName === 'svg')
        if (isAuto || size.includes('%')) elem.setAttribute(name, isAuto ? '100%' : size)
      }
    }
    for (const name of lengthAttributes) {
      const value = elem.getAttribute(name)
      if (!value?.includes('%')) continue
      const axis = name.replace(/^d(?=[xy]$)/, '')
      // In a function such as calc(), only a length with a unit can replace a percentage
      const unit = value.includes('(') ? 'px' : ''
      elem.setAttribute(name, value.replace(/[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?%/gi, length => convertToNum(axis, length, container) + unit))
    }
  }
}

const paintLengths = {
  linearGradient: { x1: '0%', y1: '0%', x2: '100%', y2: '0%' },
  radialGradient: { cx: '50%', cy: '50%', r: '50%', fx: null, fy: null, fr: null },
  pattern: { x: null, y: null, width: null, height: null }
}

const resolvePaintPercentages = (svgCanvas, symbol, copy, { width, height }) => {
  if (!isGecko()) return
  const container = { getWidth: () => width, getHeight: () => height }
  const getById = id => id ? svgCanvas.getSvgContent().getElementById(id) : null
  const references = getElementReferences(copy)
  for (const paint of copy.querySelectorAll(Object.keys(paintLengths).join())) {
    const original = getById(paint.id)
    if (!original || paint.closest('svg')) continue
    const isNested = original.closest('svg, symbol') === symbol
    if (isNested && paint.localName === 'pattern') {
      const artwork = paint.ownerDocument.createElementNS(NS.SVG, 'g')
      artwork.append(...paint.childNodes)
      resolvePercentages(svgCanvas, artwork, { width, height })
      paint.append(...artwork.childNodes)
    }
    if (!references.has(paint.id)) continue

    const chain = []
    const content = svgCanvas.getSvgContent()
    const getTemplate = elem => {
      const href = getHref(elem)
      return href?.startsWith('#') ? getById(resolveHrefId(href, content)) : null
    }
    for (let source = original; source && !chain.includes(source); source = getTemplate(source)) chain.push(source)
    const getOwner = name => chain.find(elem => elem.hasAttribute(name))
    const units = paint.localName === 'pattern' ? 'patternUnits' : 'gradientUnits'
    if (getOwner(units)?.getAttribute(units) !== 'userSpaceOnUse') continue

    for (const [name, defaultValue] of Object.entries(paintLengths[paint.localName])) {
      const owner = getOwner(name)
      const value = owner ? owner.getAttribute(name) : defaultValue
      if (!value?.includes('%')) continue
      const axis = name === 'fr' ? 'r' : name.replace('f', 'c')
      const length = convertToNum(axis, value, container)
      if (length !== undefined) paint.setAttribute(name, length)
    }
  }
}

/**
 * Converts a linked `<use>` element to a group.
 * @function module:selected-elem.SvgCanvas#convertToGroup
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {Element} elem
 * @param {BatchCommand} batchCmd - History for the entire ungroup operation
 * @fires module:selected-elem.SvgCanvas#event:selected
 * @returns {Element|null|void}
 */
const convertToGroup = (svgCanvas, elem, batchCmd) => {
  const $elem = elem
  let ts
  const dataStorage = svgCanvas.getDataStorage()
  if (dataStorage.has($elem, 'symbol')) {
    elem = dataStorage.get($elem, 'symbol')
    if (!elem) {
      warn('Unable to convert <use>: missing symbol reference', null, 'selected-elem')
      return
    }

    // A symbol is not drawn on its own. Keep an SVG as a viewport so
    // its transform, clipping and percentage sizes still apply to its children.
    const isContainer = elem.localName === 'symbol'
    const artwork = isContainer ? elem.childNodes : [elem]

    // Read the computed values before detaching the instance. One shared
    // bounding box is important for objectBoundingBox clips and masks.
    let frame = null
    for (const name of ['clip-path', 'mask']) {
      const value = getClip($elem, name)
      if (!isLocalClip(value)) continue
      frame ??= svgCanvas.getDOMDocument().createElementNS(NS.SVG, 'g')
      frame.setAttribute(name, value)
    }
    ts = frame ? '' : $elem.getAttribute('transform') || ''
    const { transform, viewport } = getUseTransform($elem, elem, frame)
    ts += ` ${transform}`

    const useParent = $elem.parentNode
    const useNextSibling = $elem.nextSibling

    const paint = new Map([...linkedPaint($elem), ...linkedPaint(elem)])
    const variants = localVariants($elem)
    if (isContainer) {
      for (const [name, value] of localVariants(elem)) variants.set(name, value)
    }
    const styled = isContainer ? [elem, $elem] : [$elem]
    const styleOf = name => styled.map(source => getPresentation(source, name)).find(value => !isInherited(value))

    // Remove <use> element
    batchCmd.addSubCommand(
      new RemoveElementCommand(
        $elem,
        useNextSibling,
        useParent
      )
    )
    $elem.remove()

    // See if other elements reference this symbol
    const svgContent = svgCanvas.getSvgContent()
    // const hasMore = svgContent.querySelectorAll('use:data(symbol)').length;
    // @todo review this logic
    const hasMore = svgContent.querySelectorAll('use').length

    const g = svgCanvas.getDOMDocument().createElementNS(NS.SVG, 'g')
    const visibleElements = svgCanvas.getVisElems() + ',switch'

    for (const child of artwork) {
      const clone = child.cloneNode(true)
      if (child === elem && elem.localName === 'svg') {
        // Inside a use the SVG rotates about the center of the view box.
        if (clone.hasAttribute('transform') && !getPresentation(clone, 'transform-origin')) {
          clone.setAttribute('transform-origin', '50% 50%')
        }
        for (const name of ['width', 'height']) {
          const size = $elem.getAttribute(name)
          if (size && size !== 'auto') clone.setAttribute(name, size)
        }
      }
      if (clone.nodeType === 1 && clone.matches(visibleElements)) {
        for (const [name, value] of paint) {
          const ownValue = clone.getAttribute(name)?.trim().toLowerCase()
          if (!ownValue || ownValue === 'inherit') {
            clone.setAttribute(name, value)
          }
        }
      }
      if (elem.localName === 'svg' && $elem.hasAttribute('transform')) {
        // The instance and the viewport can have different rotation centers.
        const wrapper = svgCanvas.getDOMDocument().createElementNS(NS.SVG, 'g')
        wrapper.append(clone)
        g.append(wrapper)
      } else {
        g.append(clone)
      }
    }

    // A symbol can mix its own paint with definitions from the drawing.
    // Copy referenced paint into the group before IDs and units change.
    const refs = new Set()
    for (const node of g.querySelectorAll('[fill], [stroke], linearGradient, radialGradient, pattern')) {
      for (const attr of ['fill', 'stroke']) {
        const url = svgCanvas.getUrlFromAttr(node.getAttribute(attr))
        if (url?.startsWith('#')) refs.add(url.slice(1))
      }
      const href = getHref(node)
      if (href?.startsWith('#')) refs.add(href.slice(1))
    }
    let defs
    for (const id of refs) {
      const paint = svgContent.getElementById(id)
      if (!paint?.matches('linearGradient, radialGradient, pattern') || elem.contains(paint)) continue
      if (!defs) {
        defs = svgCanvas.getDOMDocument().createElementNS(NS.SVG, 'defs')
        g.prepend(defs)
      }
      defs.append(paint.cloneNode(true))
      const href = getHref(paint)
      if (href?.startsWith('#')) refs.add(href.slice(1))
    }

    if (ts) {
      g.setAttribute('transform', ts)
    }

    const parent = elem.parentNode

    // Set these before the IDs change, as they can refer to a filter or marker
    // of the symbol. The code above has already set fill, stroke and color.
    for (const name of inheritedAttributes) {
      const value = !paint.has(name) && styleOf(name)
      if (variantStyles.includes(name)) {
        const variant = variants.get(name)
        if (variant) g.style.setProperty(name, variant)
      } else if (value) g.setAttribute(name, value)
    }
    if (isContainer) {
      resolvePercentages(svgCanvas, g, viewport)
      resolvePaintPercentages(svgCanvas, elem, g, viewport)
    }
    const opacity = styled.reduce((product, source) => product * getOpacityValue(source), 1)
    if (opacity !== 1) g.setAttribute('opacity', opacity)
    const filter = styleOf('filter')
    if (filter) g.setAttribute('filter', filter)

    // The symbol's effects belong inside the instance's frame, in viewBox coordinates.
    let symbolClipped = false
    if (isContainer) {
      for (const name of ['clip-path', 'mask']) {
        const value = getClip(elem, name)
        if (!isLocalClip(value)) continue
        g.setAttribute(name, value)
        symbolClipped = true
      }
    }
    svgCanvas.uniquifyElems(g)

    // Before the transform, which can be written into the size of a shape
    pushInheritedStyle(g, batchCmd)

    if (frame) {
      // Keep the placement and the viewBox transform separate.
      frame.id = svgCanvas.getNextId()
      frame.append(g)
    }
    const replacement = frame || g
    g.id = svgCanvas.getNextId()

    if (useParent) {
      useParent.insertBefore(replacement, useNextSibling)
    }

    if (parent) {
      // A nested SVG on the canvas is artwork even without a single use.
      if (!hasMore && (isContainer || (elem.localName === 'svg' && elem.closest('defs')))) {
        const { nextSibling } = elem
        elem.remove()
        batchCmd.addSubCommand(
          new RemoveElementCommand(elem, nextSibling, parent)
        )
      }
      batchCmd.addSubCommand(new InsertElementCommand(replacement))
    }

    svgCanvas.setUseData(g)
    const finishPaint = []
    // A cloned SVG keeps its viewport. Flattening it would shift the rotation
    // center and resolve percentage gradients against the outer drawing.
    if (!frame && !symbolClipped && elem.localName !== 'svg') {
      svgCanvas.convertGradients(g, g, finishPaint)

      // recalculate dimensions on the top-level children so that unnecessary transforms
      // are removed
      withGradientsInPlace(() => walkTreePost(g, n => {
        // The transform of a gradient is paint, not a redundant transform on the geometry
        if (/^(linear|radial)Gradient$/.test(n.localName)) return
        try {
          withStartTransform(
            svgCanvas,
            needsScale(svgCanvas, n) ? n.getAttribute('transform') : svgCanvas.getStartTransform(),
            () => svgCanvas.recalculateDimensions(n)
          )
        } catch (e) {
          error('Error recalculating dimensions', e, 'selected-elem')
        }
      }))
    }

    // Give ID for any visible element missing one
    const visElems = g.querySelectorAll(svgCanvas.getVisElems())
    Array.prototype.forEach.call(visElems, el => {
      if (!el.id) {
        el.id = svgCanvas.getNextId()
      }
    })

    svgCanvas.selectOnly([replacement])
    if (frame || symbolClipped) {
      // The instance is now editable. Stop before Ungroup would split the
      // effect across children with different bounds or coordinates.
      svgCanvas.addCommandToHistory(batchCmd)
      return
    }

    const cm = withGradientsInPlace(() => pushGroupProperty(svgCanvas, g, true))
    if (cm) {
      batchCmd.addSubCommand(cm)
    }
    // The artwork has these now, and the rest of the ungroup operation would add them again
    g.removeAttribute('opacity')
    g.removeAttribute('filter')

    for (const convert of finishPaint) convert()
    return g
  } else {
    warn('Unexpected element to ungroup:', elem, 'selected-elem')
    return null
  }
}

// Take the snapshot before pushing the group transform and paint onto its
// children. Internal links in the definition must point to its own children.
const copyReferencedGroup = (canvas, group, batchCmd) => {
  if (!group.id || group.localName !== 'g') return null
  const content = canvas.getSvgContent()
  const referenced = [...content.getElementsByTagNameNS(NS.SVG, 'use')].some(use => {
    const href = getHref(use)
    if (!href?.startsWith('#') || group.contains(use)) return false
    return resolveHrefId(href, content) === group.id
  })
  if (!referenced) return null

  const definition = group.cloneNode(false)
  const copies = copyNodes([...group.childNodes], () => canvas.getNextId(), content)
  for (const copy of copies) definition.append(copy)

  // The shallow clone is outside copyNodes' label remapping. Only labels
  // inside the group move to fresh IDs. External labels keep their IDs.
  const children = definition.querySelectorAll('*')
  const originals = group.querySelectorAll('*')
  const copiedIds = new Map()
  originals.forEach((child, i) => {
    if (child.id) copiedIds.set(child.id, children[i].id)
  })
  for (const name of ['aria-labelledby', 'aria-describedby']) {
    const value = group.getAttribute(name)
    if (value) definition.setAttribute(name, value.replace(labelIdPattern, id => copiedIds.get(id) ?? id))
  }

  const styles = content.querySelectorAll('style')
  if (styles.length) {
    const ids = new Map()
    for (const [id, copy] of copiedIds) ids.set(id, new Set([id, CSS.escape(copy)]))

    // Selectors match the literal fragment spelling, even when the browser
    // decodes it to resolve an ID. Keep href and xlink:href independent.
    const hrefs = namespace => {
      const links = new Map()
      originals.forEach((child, i) => {
        const from = child.getAttributeNS(namespace, 'href')
        const to = children[i].getAttributeNS(namespace, 'href')
        if (!from?.startsWith('#') || !to?.startsWith('#') || from === to) return
        const id = from.slice(1)
        links.set(id, new Set([id, CSS.escape(to.slice(1))]))
      })
      return links
    }
    const plain = hrefs(null)
    const legacy = hrefs(NS.XLINK)
    for (const style of styles) {
      const css = style.textContent
      const updated = remapStyleSelectors(css, ids, plain, legacy)
      if (updated === css) continue
      style.textContent = updated
      batchCmd.addSubCommand(new ChangeElementCommand(style, { '#text': css }))
    }
  }
  // A rule such as .layer > #badge stops matching in defs. Keep its
  // paint outside the referenced subtree so each use can still supply
  // its own fill and stroke. Attributes and inline styles are already cloned.
  if (styles.length) {
    const paint = new Map([...linkedPaint(group)].filter(([name]) => !getPresentation(group, name)))
    if (paint.size) {
      const wrapper = group.ownerDocument.createElementNS(NS.SVG, 'g')
      for (const [name, value] of paint) wrapper.setAttribute(name, value)
      wrapper.append(definition)
      // The editable children are leaving the same CSS context. Transfer
      // only the missing paint now, after taking the independent snapshot.
      pushInheritedStyle(group, batchCmd, paint)
      return wrapper
    }
  }
  return definition
}

/**
 * Unwraps all the elements in a selected group (`g`) element. This requires
 * significant recalculations to apply group's transforms, etc. to its children.
 * @function module:selected-elem.SvgCanvas#ungroupSelectedElement
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {Element} [g] - The element to ungroup, the selected one by default
 * @returns {void}
 */
const ungroupSelectedElement = (svgCanvas, g = svgCanvas.getSelectedElements()[0]) => {
  if (!g) return
  const batchCmd = new BatchCommand('Ungroup Elements')
  const children = ungroupIntoBatch(svgCanvas, g, batchCmd)
  if (!children) return
  if (!batchCmd.isEmpty()) svgCanvas.addCommandToHistory(batchCmd)
  svgCanvas.addToSelection(children)
}

/**
 * Let an import include unlinking in its own undo command.
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {Element} g
 * @param {BatchCommand} batchCmd
 * @param {string} [viewportClip] Clip for the imported viewport after unlinking.
 * @returns {Element[]|undefined} Children to select after committing the batch
 */
export const ungroupIntoBatch = (svgCanvas, g, batchCmd, viewportClip) => {
  const dataStorage = svgCanvas.getDataStorage()
  // Nested SVG wrappers are already groups. Moving their children below
  // keeps the SVG viewport intact and lets Undo restore the original wrapper.
  if (dataStorage.has(g, 'symbol')) {
    g = convertToGroup(svgCanvas, g, batchCmd)
    if (!g) { return }
  } else if (g.tagName === 'use') {
    // Somehow doesn't have data set, so retrieve
    const href = getHref(g)
    if (!href || !href.startsWith('#')) {
      warn('Unexpected <use> without local reference:', g, 'selected-elem')
      return
    }
    const symbol = svgCanvas.getElement(resolveHrefId(href, svgCanvas.getSvgContent()))
    if (!symbol) {
      warn('Unexpected <use> without resolved reference:', g, 'selected-elem')
      return
    }
    dataStorage.put(g, 'symbol', symbol)
    dataStorage.put(g, 'ref', symbol)
    g = convertToGroup(svgCanvas, g, batchCmd)
    if (!g) { return }
  }
  if (viewportClip) g.setAttribute('clip-path', viewportClip)

  // Removing a hyperlink passes the anchor itself. Never promote a child
  // to its anchor, even if Ungroup is invoked again on the remaining shape.
  if (g.tagName === 'g' || g.tagName === 'a') {
    const definition = copyReferencedGroup(svgCanvas, g, batchCmd)
    // Before the transform, which can be written into the size of a shape
    const content = g.ownerSVGElement
    const paint = content?.querySelector('style') && withDrawingPaint(content, () => readGroupPaint(g))
    pushInheritedStyle(g, batchCmd)
    const cmd = pushGroupProperty(svgCanvas, g, true)
    if (cmd) {
      batchCmd.addSubCommand(cmd)
    }

    const parent = g.parentNode
    const anchor = g.nextSibling
    const children = []

    while (g.firstChild) {
      const elem = g.firstChild
      const oldNextSibling = elem.nextSibling
      const oldParent = elem.parentNode

      // Remove child title elements
      if (elem.tagName === 'title') {
        const { nextSibling } = elem
        batchCmd.addSubCommand(
          new RemoveElementCommand(elem, nextSibling, oldParent)
        )
        elem.remove()
        continue
      }

      parent.insertBefore(elem, anchor)
      if (elem.nodeType === 1 && elem.matches(svgCanvas.getVisElems() + ',switch')) children.push(elem)
      batchCmd.addSubCommand(
        new MoveElementCommand(elem, oldNextSibling, oldParent)
      )
    }

    // remove the group from the selection
    svgCanvas.clearSelection()

    // delete the group element (but make undo-able)
    const gNextSibling = g.nextSibling
    g.remove()
    batchCmd.addSubCommand(new RemoveElementCommand(g, gNextSibling, parent))
    if (definition) appendToDefs(svgCanvas, definition, batchCmd)

    if (paint?.size) withDrawingPaint(content, () => restoreGroupPaint(svgCanvas, paint, batchCmd))
    return children
  }
}
/**
 * Updates the editor canvas width/height/position after a zoom has occurred.
 * @function module:svgcanvas.SvgCanvas#updateCanvas
 * @param {Float} w - Float with the new width
 * @param {Float} h - Float with the new height
 * @fires module:svgcanvas.SvgCanvas#event:ext_canvasUpdated
 * @returns {module:svgcanvas.CanvasInfo}
 */
const createUpdateCanvas = canvas => (w, h) => {
  const root = canvas.getSvgRoot()
  const content = canvas.getSvgContent()
  root.setAttribute('width', w)
  root.setAttribute('height', h)
  const zoom = canvas.getZoom()
  const bg = root.querySelector(':scope > #canvasBackground')
  const oldX = Number(content.getAttribute('x'))
  const oldY = Number(content.getAttribute('y'))
  const x = (w - canvas.contentW * zoom) / 2
  const y = (h - canvas.contentH * zoom) / 2
  const origin = canvas.getPageOrigin()

  assignAttributes(content, {
    width: canvas.contentW * zoom,
    height: canvas.contentH * zoom,
    x,
    y,
    viewBox: `${origin.x} ${origin.y} ${canvas.contentW} ${canvas.contentH}`
  })

  assignAttributes(bg, {
    width: content.getAttribute('width'),
    height: content.getAttribute('height'),
    x,
    y
  })

  // The page color of the drawing goes before the background that the editor is set to
  const { backgroundColor } = getComputedStyle(content)
  const hasPageColor = backgroundColor !== 'rgba(0, 0, 0, 0)'
  bg.querySelector('rect').style.fill = hasPageColor ? backgroundColor : ''
  bg.classList.toggle('page_color', hasPageColor)

  const bgImg = bg.querySelector('#background_image')
  if (bgImg) {
    assignAttributes(bgImg, {
      width: '100%',
      height: '100%'
    })
  }

  canvas.selectorManager.selectorParentGroup.setAttribute(
    'transform',
    `translate(${x - origin.x * zoom},${y - origin.y * zoom})`
  )

  /**
   * Invoked upon updates to the canvas.
   * @event module:svgcanvas.SvgCanvas#event:ext_canvasUpdated
   * @type {PlainObject}
   * @property {Integer} new_x
   * @property {Integer} new_y
   * @property {string} old_x (Of Integer)
   * @property {string} old_y (Of Integer)
   * @property {Integer} d_x
   * @property {Integer} d_y
   */
  canvas.runExtensions(
    'canvasUpdated',
    /**
     * @type {module:svgcanvas.SvgCanvas#event:ext_canvasUpdated}
     */
    {
      new_x: x,
      new_y: y,
      old_x: oldX,
      old_y: oldY,
      d_x: x - oldX,
      d_y: y - oldY
    }
  )
  return { x, y, old_x: oldX, old_y: oldY, d_x: x - oldX, d_y: y - oldY }
}
/**
 * Select the next/previous element within the current layer.
 * @function module:svgcanvas.SvgCanvas#cycleElement
 * @param {boolean} next - true = next and false = previous element
 * @fires module:svgcanvas.SvgCanvas#event:selected
 * @returns {void}
 */
const cycleElement = (canvas, next) => {
  const drawing = canvas.getCurrentDrawing()
  const parent = canvas.getCurrentGroup() || drawing.getCurrentLayer()
  if (!parent || drawing.isInLockedLayer(parent)) return
  for (let node = parent; node; node = node.parentElement) {
    if (getComputedStyle(node).display === 'none') return
  }

  // Selection can expose a shape inside a hyperlink. Resume from its
  // wrapper in the active layer or group, including after a visibility change.
  let current = canvas.getSelectedElements()[0]
  while (current && current.parentNode !== parent) current = current.parentElement
  const children = getVisibleElements(parent, canvas)
  if (next) children.reverse()
  const index = children.indexOf(current)
  for (let step = 1; step <= children.length; step++) {
    const child = children[(index + step) % children.length]
    if (!isVisibleArtwork(child)) continue
    const target = child.localName === 'a' && child.children.length === 1
      ? child.firstElementChild
      : child
    copySelectionStyle(canvas, target)
    canvas.selectOnly([target], true)
    return
  }
}
