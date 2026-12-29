/**
 * Tools for SVG selected element operation.
 * @module selected-elem
 * @license MIT
 *
 * @copyright 2010 Alexis Deveria, 2010 Jeff Schiller
 */

import { NS } from './namespaces.js'
import * as hstry from './history.js'
import { warn, error } from '../common/logger.js'
import {
  getStrokedBBoxDefaultVisible,
  setHref,
  getHref,
  getLocalHrefId,
  resolveHrefId,
  getVisibleElements,
  findDefs,
  getRefElem,
  getBBox as utilsGetBBox,
  walkTreePost,
  assignAttributes,
  getFeGaussianBlur
} from './utilities.js'
import { convertToNum } from './units.js'
import {
  matrixMultiply,
  transformListToTransform,
  getTransformList,
  getRotationCenterFromRotateTransform
} from './math.js'
import { determinant, keepsLengths, withGradientsInPlace, withStartTransform } from './recalculate.js'
import { getParents } from '../common/util.js'
import { copySelectionStyle } from './selection.js'
import { copyNodes } from './copy-elem.js'
import { createClipboardPayload } from './clipboard.js'
import { getAutoSizes } from './coords.js'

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
  canvas.alignSelectedElements = alignSelectedElements.bind(null, canvas) // Aligns selected elements.
  canvas.updateCanvas = createUpdateCanvas(canvas)
  canvas.cycleElement = cycleElement.bind(null, canvas) // Select the next/previous element within the current layer.
  canvas.deleteSelectedElements = () => deleteSelectedElements(canvas) // Removes all selected elements from the DOM and adds the change to the history
  canvas.getElementSize = getElementSize // Gets the width and height of an element, without its stroke
  canvas.setSelectedElementSize = setSelectedElementSize.bind(null, canvas) // Sets the width and height of the selected element
  canvas.flipSelectedElements = flipSelectedElements.bind(null, canvas) // Flips selected elements horizontally or vertically
}

/**
 * Repositions the selected element to the bottom in the DOM to appear on top of
 * other elements.
 * @function module:selected-elem.SvgCanvas#moveToTopSelectedElem
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @fires module:selected-elem.SvgCanvas#event:changed
 * @returns {void}
 */
const moveToTopSelectedElem = svgCanvas => {
  const [selected] = svgCanvas.getSelectedElements()
  if (selected) {
    const t = selected
    const oldParent = t.parentNode
    const oldNextSibling = t.nextSibling
    t.parentNode.append(t)
    // If the element actually moved position, add the command and fire the changed
    // event handler.
    if (oldNextSibling !== t.nextSibling) {
      svgCanvas.addCommandToHistory(
        new MoveElementCommand(t, oldNextSibling, oldParent, 'top')
      )
      svgCanvas.call('changed', [t])
    }
  }
}

/**
 * Repositions the selected element to the top in the DOM to appear under
 * other elements.
 * @function module:selected-elem.SvgCanvas#moveToBottomSelectedElement
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @fires module:selected-elem.SvgCanvas#event:changed
 * @returns {void}
 */
const moveToBottomSelectedElem = svgCanvas => {
  const [selected] = svgCanvas.getSelectedElements()
  if (selected) {
    let t = selected
    const oldParent = t.parentNode
    const oldNextSibling = t.nextSibling
    let firstChild = t.parentNode.firstElementChild
    if (firstChild?.tagName === 'title') {
      firstChild = firstChild.nextElementSibling
    }
    // This can probably be removed, as the defs should not ever apppear
    // inside a layer group
    if (firstChild?.tagName === 'defs') {
      firstChild = firstChild.nextElementSibling
    }
    if (!firstChild) {
      return
    }
    t = t.parentNode.insertBefore(t, firstChild)
    // If the element actually moved position, add the command and fire the changed
    // event handler.
    if (oldNextSibling !== t.nextSibling) {
      svgCanvas.addCommandToHistory(
        new MoveElementCommand(t, oldNextSibling, oldParent, 'bottom')
      )
      svgCanvas.call('changed', [t])
    }
  }
}

/**
 * Moves the select element up or down the stack, based on the visibly
 * intersecting elements.
 * @function module:selected-elem.SvgCanvas#moveUpDownSelected
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {"Up"|"Down"} dir - String that's either 'Up' or 'Down'
 * @fires module:selected-elem.SvgCanvas#event:changed
 * @returns {void}
 */
const moveUpDownSelected = (svgCanvas, dir) => {
  const selectedElements = svgCanvas.getSelectedElements()
  const selected = selectedElements[0]
  if (!selected) {
    return
  }

  svgCanvas.setCurBBoxes([])
  let closest
  let foundCur
  // jQuery sorts this list
  const list = svgCanvas.getIntersectionList(
    getStrokedBBoxDefaultVisible([selected], svgCanvas), selected
  )
  if (dir === 'Down') {
    list.reverse()
  }

  Array.prototype.forEach.call(list, el => {
    if (!foundCur) {
      if (el === selected) {
        foundCur = true
      }
      return true
    }
    if (closest === undefined) {
      closest = el
    }
    return false
  })
  if (!closest) {
    return
  }

  const t = selected
  const oldParent = t.parentNode
  const oldNextSibling = t.nextSibling
  if (dir === 'Down') {
    closest.insertAdjacentElement('beforebegin', t)
  } else {
    closest.insertAdjacentElement('afterend', t)
  }
  // If the element actually moved position, add the command and fire the changed
  // event handler.
  if (oldNextSibling !== t.nextSibling) {
    svgCanvas.addCommandToHistory(
      new MoveElementCommand(t, oldNextSibling, oldParent, `Move ${dir}`)
    )
    svgCanvas.call('changed', [t])
  }
}

/**
 * Moves selected elements on the X/Y axis.
 * @function module:selected-elem.SvgCanvas#moveSelectedElements
 * @param {Float} dx - Float with the distance to move on the x-axis
 * @param {Float} dy - Float with the distance to move on the y-axis
 * @param {boolean} undoable - Boolean indicating whether or not the action should be undoable
 * @fires module:selected-elem.SvgCanvas#event:changed
 * @returns {BatchCommand|void} Batch command for the move
 */

const moveOnCanvas = (svgCanvas, dx, dy, undoable = true) => {
  const selectedElements = svgCanvas.getSelectedElements()
  const zoom = svgCanvas.getZoom()
  // if undoable is not sent, default to true
  // if single values, scale them to the zoom
  if (!Array.isArray(dx)) {
    dx /= zoom
    dy /= zoom
  }

  const batchCmd = new BatchCommand('position')
  selectedElements.forEach((selected, i) => {
    if (selected) {
      // Store the existing transform before modifying
      const existingTransform = selected.getAttribute('transform') || ''

      const xform = svgCanvas.getSvgRoot().createSVGTransform()
      const tlist = getTransformList(selected)

      // dx and dy could be arrays
      if (Array.isArray(dx)) {
        xform.setTranslate(dx[i], dy[i])
      } else {
        xform.setTranslate(dx, dy)
      }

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
  return finishMove(svgCanvas, selectedElements, batchCmd, undoable)
}

// Use the SVG transforms directly. A screen CTM can include the editor's
// zoom differently on the drawing and its children in Firefox.
const moveInDocument = (canvas, dx, dy, undoable) => {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || (!dx && !dy)) return
  const selected = new Set(canvas.getSelectedElements().filter(Boolean))
  if (!selected.size) return
  const root = canvas.getSvgContent()
  const offsets = new Map([[root, { x: dx, y: dy }]])
  const moves = []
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

/**
 * Create deep DOM copies (clones) of all selected elements and move them slightly
 * from their originals.
 * @function module:selected-elem.SvgCanvas#cloneSelectedElements
 * @param {Float} x Float with the distance to move on the x-axis
 * @param {Float} y Float with the distance to move on the y-axis
 * @returns {void}
 */
const cloneSelectedElements = (svgCanvas, x, y) => {
  const batchCmd = new BatchCommand('Clone Elements')
  // A shape inside a link can be selected alongside a sibling of the link.
  // Their positions within their own parents don't tell us which paints first.
  const originals = svgCanvas.getSelectedElements().filter(Boolean)
  originals.sort((a, b) => {
    if (a === b) return 0
    return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
  })
  svgCanvas.clearSelection(true)

  const drawing = svgCanvas.getDrawing()
  const parent = svgCanvas.getCurrentGroup() || drawing.getCurrentLayer()
  const zoom = svgCanvas.getZoom()
  const copies = copyNodes(originals, () => drawing.getNextId(), svgCanvas.getSvgContent(), instance => {
    // The target moves with the selection. Cancel that extra translation
    // inside the instance's own transform, including when it is scaled.
    const shift = svgCanvas.getSvgRoot().createSVGTransform()
    shift.setTranslate(-x / zoom, -y / zoom)
    getTransformList(instance).appendItem(shift)
  })
  for (const copy of copies) {
    parent.append(copy)
    batchCmd.addSubCommand(new InsertElementCommand(copy))
  }

  if (!batchCmd.isEmpty()) {
    svgCanvas.addToSelection(copies)
    svgCanvas.moveSelectedElements(x, y, false)
    svgCanvas.addCommandToHistory(batchCmd)
  }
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

  for (let i = 0; i < len; ++i) {
    if (!selectedElements[i]) {
      break
    }
    const elem = selectedElements[i]
    bboxes[i] = getStrokedBBoxDefaultVisible([elem])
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

  let dx = []
  let dy = []

  if (['dh', 'distrib_horiz'].includes(type)) { // distribute horizontal align
    [dx, dy] = _getDistributeHorizontalDistances(relativeTo, selectedElements, bboxes, minx, maxx, miny, maxy)
  } else if (['dv', 'distrib_verti'].includes(type)) { // distribute vertical align
    [dx, dy] = _getDistributeVerticalDistances(relativeTo, selectedElements, bboxes, minx, maxx, miny, maxy)
  } else { // normal align (top, left, right, ...)
    [dx, dy] = _getNormalDistances(type, selectedElements, bboxes, minx, maxx, miny, maxy)
  }

  return moveOnCanvas(svgCanvas, dx, dy, undoable)
}

/**
 * Aligns selected elements.
 * @function module:selected-elem.SvgCanvas#alignSelectedElements
 * @param {string} type - String with single character indicating the alignment type
 * @param {"selected"|"largest"|"smallest"|"page"} relativeTo
 * @returns {void}
 */

/**
 * get distribution horizontal distances.
 * (internal call only)
 *
 * @param {string} relativeTo
 * @param {Element[]} selectedElements - the array with selected DOM elements
 * @param {module:utilities.BBoxObject} bboxes - bounding box objects
 * @param {Float} minx - selected area min-x
 * @param {Float} maxx - selected area max-x
 * @param {Float} miny - selected area min-y
 * @param {Float} maxy - selected area max-y
 * @returns {Array.Float[]} x and y distances array
 * @private
 */
const _getDistributeHorizontalDistances = (relativeTo, selectedElements, bboxes, minx, maxx, miny, maxy) => {
  const dx = []
  const dy = []

  for (let i = 0; i < selectedElements.length; i++) {
    dy[i] = 0
  }

  const bboxesSortedClone = bboxes
    .slice()
    .sort((firstBox, secondBox) => {
      const firstMaxX = firstBox.x + firstBox.width
      const secondMaxX = secondBox.x + secondBox.width

      if (firstMaxX === secondMaxX) { return 0 } else if (firstMaxX > secondMaxX) { return 1 } else { return -1 }
    })

  if (relativeTo === 'page') {
    bboxesSortedClone.unshift({ x: minx, y: miny, width: 0, height: maxy - miny }) // virtual left box
    bboxesSortedClone.push({ x: maxx, y: miny, width: 0, height: maxy - miny }) // virtual right box
  }

  const totalWidth = maxx - minx
  const totalBoxWidth = bboxesSortedClone.map(b => b.width).reduce((w1, w2) => w1 + w2, 0)
  const space = (totalWidth - totalBoxWidth) / (bboxesSortedClone.length - 1)
  const _dx = []

  for (let i = 0; i < bboxesSortedClone.length; ++i) {
    _dx[i] = 0

    if (i === 0) { continue }

    const orgX = bboxesSortedClone[i].x
    bboxesSortedClone[i].x = bboxesSortedClone[i - 1].x + bboxesSortedClone[i - 1].width + space
    _dx[i] = bboxesSortedClone[i].x - orgX
  }

  bboxesSortedClone.forEach((boxClone, idx) => {
    const orgIdx = bboxes.findIndex(box => box === boxClone)
    if (orgIdx !== -1) {
      dx[orgIdx] = _dx[idx]
    }
  })

  return [dx, dy]
}

/**
 * get distribution vertical distances.
 * (internal call only)
 *
 * @param {string} relativeTo
 * @param {Element[]} selectedElements - the array with selected DOM elements
 * @param {module:utilities.BBoxObject} bboxes - bounding box objects
 * @param {Float} minx - selected area min-x
 * @param {Float} maxx - selected area max-x
 * @param {Float} miny - selected area min-y
 * @param {Float} maxy - selected area max-y
 * @returns {Array.Float[]}} x and y distances array
 * @private
 */
const _getDistributeVerticalDistances = (relativeTo, selectedElements, bboxes, minx, maxx, miny, maxy) => {
  const dx = []
  const dy = []

  for (let i = 0; i < selectedElements.length; i++) {
    dx[i] = 0
  }

  const bboxesSortedClone = bboxes
    .slice()
    .sort((firstBox, secondBox) => {
      const firstMaxY = firstBox.y + firstBox.height
      const secondMaxY = secondBox.y + secondBox.height

      if (firstMaxY === secondMaxY) { return 0 } else if (firstMaxY > secondMaxY) { return 1 } else { return -1 }
    })

  if (relativeTo === 'page') {
    bboxesSortedClone.unshift({ x: minx, y: miny, width: maxx - minx, height: 0 }) // virtual top box
    bboxesSortedClone.push({ x: minx, y: maxy, width: maxx - minx, height: 0 }) // virtual bottom box
  }

  const totalHeight = maxy - miny
  const totalBoxHeight = bboxesSortedClone.map(b => b.height).reduce((h1, h2) => h1 + h2, 0)
  const space = (totalHeight - totalBoxHeight) / (bboxesSortedClone.length - 1)
  const _dy = []

  for (let i = 0; i < bboxesSortedClone.length; ++i) {
    _dy[i] = 0

    if (i === 0) { continue }

    const orgY = bboxesSortedClone[i].y
    bboxesSortedClone[i].y = bboxesSortedClone[i - 1].y + bboxesSortedClone[i - 1].height + space
    _dy[i] = bboxesSortedClone[i].y - orgY
  }

  bboxesSortedClone.forEach((boxClone, idx) => {
    const orgIdx = bboxes.findIndex(box => box === boxClone)
    if (orgIdx !== -1) {
      dy[orgIdx] = _dy[idx]
    }
  })

  return [dx, dy]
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
      selectedCopy.push(selected) // for the copy
      batchCmd.addSubCommand(new RemoveElementCommand(elem, nextSibling, parent))
    }
  })
  svgCanvas.setEmptySelectedElements()

  if (!batchCmd.isEmpty()) {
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

    const bbox = getStrokedBBoxDefaultVisible([selected])
    if (!bbox) return

    const cx = bbox.x + bbox.width / 2
    const cy = bbox.y + bbox.height / 2
    const existingTransform = selected.getAttribute('transform') || ''

    const flipMatrix = svgRoot
      .createSVGMatrix()
      .translate(cx, cy)
      .scaleNonUniform(scaleX, scaleY)
      .translate(-cx, -cy)

    const tlist = getTransformList(selected)
    const combinedMatrix = matrixMultiply(
      flipMatrix,
      transformListToTransform(tlist).matrix
    )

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
  const selectedElements = svgCanvas.getSelectedElements()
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
  let i = selectedElements.length
  while (i--) {
    let elem = selectedElements[i]
    if (!elem) {
      continue
    }

    if (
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
 * @param {boolean} undoable
 * @returns {void}
 */
const normalizePushedGroupChild = (svgCanvas, elem, oldTransform, batchCmd, undoable) => {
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

  if (undoable && cmd) {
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
const inheritedAttributes = [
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
const getOpacityValue = elem => {
  const value = getPresentation(elem, 'opacity')
  const number = Number.parseFloat(value)
  if (!Number.isFinite(number)) return 1
  return Math.min(Math.max(value.endsWith('%') ? number / 100 : number, 0), 1)
}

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
      setPresentation(elem, 'opacity', Math.round(getOpacityValue(elem) * opacity * 100) / 100)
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
  let ref = /^url\(["']?#[^"')]+["']?\)$/.test(value) ? getRefElem(value, svgCanvas.getSvgRoot()) : null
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
  const properties = ['color', 'fill', 'fill-opacity', 'stroke', 'stroke-opacity', 'stroke-width',
    'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit']
  for (const child of group.children) {
    if (isNotDrawn(child) || isDefinition(child) || child.localName === 'style') continue
    const style = getComputedStyle(child)
    paint.set(child, properties.map(name => [name, style.getPropertyValue(name)]))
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
    const old = {}
    for (const [name, value] of lost) {
      old[name] = target.getAttribute(name)
      target.setAttribute(name, value)
    }
    // Prefer editable presentation attributes. A surviving class selector
    // can still outrank them, in which case only override that property.
    const style = getComputedStyle(target)
    const overrides = lost.filter(([name, value]) => style.getPropertyValue(name) !== value)
    if (overrides.length) {
      old.style = target.getAttribute('style')
      for (const [name, value] of overrides) target.style.setProperty(name, value)
      for (const [name, value] of overrides) {
        if (style.getPropertyValue(name) !== value) target.style.setProperty(name, value, 'important')
      }
    }
    batchCmd.addSubCommand(new ChangeElementCommand(target, old))
  }
}

/**
 * Gives the children of a group that is about to be removed the style they
 * inherit from it, unless they have their own.
 * @param {SVGAElement|SVGGElement} g
 * @param {BatchCommand} batchCmd - History for the entire ungroup operation
 * @returns {void}
 */
const pushInheritedStyle = (g, batchCmd) => {
  const getLines = elem => (getPresentation(elem, 'text-decoration') || '')
    .split(/\s+/).filter(line => line !== 'none' && !isInherited(line))
  const groupLines = getLines(g)
  const inherited = inheritedAttributes
    .map(name => [name, getPresentation(g, name)])
    .filter(([, value]) => !isInherited(value))

  for (const elem of g.children) {
    if (isNotDrawn(elem)) continue
    const oldValues = {}
    for (const [name, value] of inherited) {
      if (!isInherited(getPresentation(elem, name))) continue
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
 * the group. For an undoable change, when the group itself is about to be
 * removed, its opacity and filter are pushed as well.
 * @function module:selected-elem.SvgCanvas#pushGroupProperty
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {SVGAElement|SVGGElement} g
 * @param {boolean} undoable
 * @returns {BatchCommand|void}
 */
const pushGroupProperty = (svgCanvas, g, undoable) => {
  const children = g.childNodes
  const len = children.length
  const xform = g.getAttribute('transform')

  const glist = getTransformList(g)

  const batchCmd = new BatchCommand('Push group properties')
  const matrix = transformListToTransform(glist).matrix
  const moved = []

  // A group that is only being entered stays in place and keeps its own opacity, filter and clip
  if (undoable) {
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
            if (!undoable && g.childElementCount === 1) return
            wrapChild(svgCanvas, elem, batchCmd).setAttribute('transform', xform)
            continue
          }
          // Inside a use the viewport can otherwise scale about its center.
          const origin = elem.getAttribute('transform-origin')
          elem.setAttribute('transform-origin', '0 0')
          if (undoable) batchCmd.addSubCommand(new ChangeElementCommand(elem, { 'transform-origin': origin }))
        }
      }
      elem.setAttribute('transform', transform ? xform + ' ' + transform : xform)
      if (undoable) batchCmd.addSubCommand(new ChangeElementCommand(elem, { transform }))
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
        if (undoable) batchCmd.addSubCommand(new ChangeElementCommand(elem, { transform: oldxform }))
        moved.push(elem)
        continue
      }

      // Prepend the parent transforms in order before normalizing the result.
      // Preserve the order of the child transformations during composition.
      for (let j = glist.numberOfItems - 1; j >= 0; j--) {
        chtlist.insertItemBefore(clonePushedGroupTransform(svgCanvas, glist.getItem(j)), 0)
      }
      normalizePushedGroupChild(svgCanvas, elem, oldxform, batchCmd, undoable)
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

  if (undoable && !batchCmd.isEmpty()) {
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
 * @returns {{transform: string, viewport: {width: Float, height: Float}}} The
 * transform from the artwork of the symbol to the place where the instance shows
 * it, with the `transform` of the instance left out, and the size of the
 * viewport that percentages in the artwork refer to
 */
const getUseTransform = (use, symbol) => {
  // The browser reads units and percentages of a <use>, but not of a <symbol>
  const probe = use.cloneNode()
  for (const name of ['width', 'height']) {
    const size = [use, symbol].map(elem => elem.getAttribute(name)).find(value => value && value !== 'auto')
    probe.setAttribute(name, size || '100%')
  }
  use.before(probe)
  const [x, y, width, height] = ['x', 'y', 'width', 'height']
    .map(name => probe[name]?.baseVal.value ?? (Number(probe.getAttribute(name)) || 0))
  probe.remove()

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
    const target = elem.localName === 'use' ? svgCanvas.getSvgContent().getElementById(getHref(elem)?.slice(1)) : elem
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

    // The artwork of a symbol is its children. Any other element, such as a
    // rectangle or a group, is the artwork itself and stays in the drawing.
    const isContainer = ['symbol', 'svg'].includes(elem.localName)
    const artwork = isContainer ? elem.childNodes : [elem]

    ts = $elem.getAttribute('transform') || ''
    const { transform, viewport } = getUseTransform($elem, elem)
    ts += ` ${transform}`

    const useParent = $elem.parentNode
    const useNextSibling = $elem.nextSibling

    const paint = new Map([...linkedPaint($elem), ...linkedPaint(elem)])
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
      if (clone.nodeType === 1 && clone.matches(visibleElements)) {
        for (const [name, value] of paint) {
          const ownValue = clone.getAttribute(name)?.trim().toLowerCase()
          if (!ownValue || ownValue === 'inherit') {
            clone.setAttribute(name, value)
          }
        }
      }
      g.append(clone)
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
      if (value) g.setAttribute(name, value)
    }
    if (isContainer) resolvePercentages(svgCanvas, g, viewport)
    const opacity = styled.reduce((product, source) => product * getOpacityValue(source), 1)
    if (opacity !== 1) g.setAttribute('opacity', opacity)
    const filter = styleOf('filter')
    if (filter) g.setAttribute('filter', filter)

    svgCanvas.uniquifyElems(g)

    // Before the transform, which can be written into the size of a shape
    pushInheritedStyle(g, batchCmd)

    // now give the g itself a new id
    g.id = svgCanvas.getNextId()

    if (useParent) {
      useParent.insertBefore(g, useNextSibling)
    }

    if (parent) {
      if (!hasMore && isContainer) {
        // remove symbol/svg element
        const { nextSibling } = elem
        elem.remove()
        batchCmd.addSubCommand(
          new RemoveElementCommand(elem, nextSibling, parent)
        )
      }
      batchCmd.addSubCommand(new InsertElementCommand(g))
    }

    svgCanvas.setUseData(g)

    const finishPaint = []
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

    // Give ID for any visible element missing one
    const visElems = g.querySelectorAll(svgCanvas.getVisElems())
    Array.prototype.forEach.call(visElems, el => {
      if (!el.id) {
        el.id = svgCanvas.getNextId()
      }
    })

    svgCanvas.selectOnly([g])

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

/**
 * Unwraps all the elements in a selected group (`g`) element. This requires
 * significant recalculations to apply group's transforms, etc. to its children.
 * @function module:selected-elem.SvgCanvas#ungroupSelectedElement
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {Element} [g] - The element to ungroup, the selected one by default
 * @returns {void}
 */
const ungroupSelectedElement = (svgCanvas, g = svgCanvas.getSelectedElements()[0]) => {
  const dataStorage = svgCanvas.getDataStorage()
  if (!g) {
    return
  }
  const batchCmd = new BatchCommand('Ungroup Elements')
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
    const symbol = svgCanvas.getElement(href.slice(1))
    if (!symbol) {
      warn('Unexpected <use> without resolved reference:', g, 'selected-elem')
      return
    }
    dataStorage.put(g, 'symbol', symbol)
    dataStorage.put(g, 'ref', symbol)
    g = convertToGroup(svgCanvas, g, batchCmd)
    if (!g) { return }
  }
  const parentsA = getParents(g.parentNode, 'a')
  if (parentsA?.length) {
    g = parentsA[0]
  }

  // Look for parent "a"
  if (g.tagName === 'g' || g.tagName === 'a') {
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
      if (elem.localName !== 'defs' && !isDefinition(elem)) children.push(elem)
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

    if (paint?.size) withDrawingPaint(content, () => restoreGroupPaint(svgCanvas, paint, batchCmd))
    if (!batchCmd.isEmpty()) {
      svgCanvas.addCommandToHistory(batchCmd)
    }

    // update selection
    svgCanvas.addToSelection(children)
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
  const selectedElements = canvas.getSelectedElements()
  const currentGroup = canvas.getCurrentGroup()
  let num
  const curElem = selectedElements[0]
  let elem = false
  const allElems = getVisibleElements(
    currentGroup || canvas.getCurrentDrawing().getCurrentLayer(), canvas
  )
  if (!allElems.length) {
    return
  }
  if (!curElem) {
    num = next ? allElems.length - 1 : 0
    elem = allElems[num]
  } else {
    let i = allElems.length
    while (i--) {
      if (allElems[i] === curElem) {
        num = next ? i - 1 : i + 1
        if (num >= allElems.length) {
          num = 0
        } else if (num < 0) {
          num = allElems.length - 1
        }
        elem = allElems[num]
        break
      }
    }
  }
  if (!elem) return
  copySelectionStyle(canvas, elem)
  canvas.selectOnly([elem], true)
  canvas.call('selected', selectedElements)
}
