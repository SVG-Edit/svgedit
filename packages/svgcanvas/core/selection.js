/**
 * Tools for selection.
 * @module selection
 * @license MIT
 * @copyright 2011 Jeff Schiller
 */

import { NS } from './namespaces.js'
import {
  getBBox,
  getElementDigits,
  getStrokedBBoxDefaultVisible
} from './utilities.js'
import {
  isIdentity,
  matrixMultiply,
  transformPoint,
  transformBox,
  transformListToTransform,
  rectsIntersect,
  getTransformList,
  NEAR_ZERO,
  normalizeRotationAngle,
  getRotationTransformSummary
} from './math.js'
import { withStartTransform } from './recalculate.js'
import * as hstry from './history.js'

const { BatchCommand, ChangeElementCommand } = hstry
const TRANSFORM_GEOMETRY_ATTRS = [
  'transform',
  'x', 'y', 'width', 'height',
  'cx', 'cy', 'r', 'rx', 'ry',
  'x1', 'y1', 'x2', 'y2',
  'points', 'd'
]

const getTransformGeometryValues = (elem) => {
  const values = {}
  TRANSFORM_GEOMETRY_ATTRS.forEach((attr) => {
    values[attr] = elem.getAttribute(attr) || ''
  })
  return values
}

const hasTransformGeometryChange = (elem, oldValues) => {
  return Object.entries(oldValues).some(([attr, oldValue]) => {
    return (elem.getAttribute(attr) || '') !== oldValue
  })
}

/**
 * @function module:selection.init
 * @param {module:selection.selectionContext} selectionContext
 * @returns {void}
 */
export const init = (canvas) => {
  canvas.getMouseTarget = getMouseTargetMethod.bind(null, canvas)
  canvas.clearSelection = clearSelectionMethod.bind(null, canvas)
  canvas.addToSelection = addToSelectionMethod.bind(null, canvas)
  canvas.getIntersectionList = getIntersectionListMethod.bind(null, canvas)
  canvas.runExtensions = createRunExtensions(canvas)
  canvas.groupSvgElem = createGroupSvgElem(canvas)
  canvas.prepareSvg = createPrepareSvg(canvas)
  canvas.recalculateAllSelectedDimensions = createRecalculateAllSelectedDimensions(canvas)
  canvas.setRotationAngle = createSetRotationAngle(canvas)
}

/**
 * Clears the selection. The 'selected' handler is then optionally called.
 * This should really be an intersection applying to all types rather than a union.
 * @name module:selection.SvgCanvas#clearSelection
 * @type {module:draw.DrawCanvasInit#clearSelection|module:path.EditorContext#clearSelection}
 * @fires module:selection.SvgCanvas#event:selected
 */
const clearSelectionMethod = (canvas, noCall) => {
  canvas.scaledRectResize?.cancel()
  const selectedElements = canvas.getSelectedElements()
  selectedElements.forEach((elem) => {
    if (!elem) {
      return
    }

    canvas.selectorManager.releaseSelector(elem)
  })
  canvas?.setEmptySelectedElements()

  if (!noCall) {
    canvas.call('selected', canvas.getSelectedElements())
  }
}

/**
 * Copy a selected shape's drawing style and report whether its paint changed.
 * @param {module:svgcanvas.SvgCanvas} canvas
 * @param {Element} selected
 * @returns {boolean}
 */
export const copySelectionStyle = (canvas, selected) => {
  if (['g', 'use', 'image', 'foreignObject'].includes(selected.tagName)) return false
  if (selected.tagName === 'text') {
    canvas.setCurText('font_size', selected.getAttribute('font-size'))
    canvas.setCurText('font_family', selected.getAttribute('font-family'))
  }
  const fill = selected.getAttribute('fill')
  const stroke = selected.getAttribute('stroke') || 'none'
  const paintChanged = fill !== canvas.getColor('fill') || stroke !== canvas.getColor('stroke')
  canvas.setCurProperties('fill', fill)
  canvas.setCurProperties('fill_opacity', selected.getAttribute('fill-opacity'))
  canvas.setCurProperties('stroke', stroke)
  canvas.setCurProperties('stroke_opacity', selected.getAttribute('stroke-opacity'))
  canvas.setCurProperties('stroke_width', selected.getAttribute('stroke-width'))
  canvas.setCurProperties('stroke_dasharray', selected.getAttribute('stroke-dasharray'))
  canvas.setCurProperties('stroke_linejoin', selected.getAttribute('stroke-linejoin'))
  canvas.setCurProperties('stroke_linecap', selected.getAttribute('stroke-linecap'))
  return paintChanged
}

// A link around a single shape selects the shape, not the wrapper.
export const getSelectionTarget = elem =>
  elem?.tagName === 'a' && elem.childNodes.length === 1 ? elem.firstChild : elem

// Move or delete a single linked shape with its anchor, unless the
// user is editing inside the link. Ignore formatting and metadata.
export const linkedObject = (canvas, element) => {
  const parent = element.parentNode
  if (parent?.localName !== 'a' || parent === canvas.getCurrentGroup()) return element
  const single = Array.from(parent.children).every(child =>
    child === element || child.matches('title,desc,metadata')
  )
  return single ? parent : element
}

/**
 * Adds a list of elements to the selection. The 'selected' handler is then called.
 * @name module:selection.SvgCanvas#addToSelection
 * @type {module:path.EditorContext#addToSelection}
 * @fires module:selection.SvgCanvas#event:selected
 */
const addToSelectionMethod = (canvas, elemsToAdd, showGrips) => {
  const selectedElements = canvas.getSelectedElements()
  if (!elemsToAdd.length) {
    return
  }
  // Measure new shapes before drawing any outlines. The map also keeps
  // duplicate entries (including a link and its child) out of the selection.
  const selected = new Set(selectedElements)
  const additions = new Map()
  const drawing = canvas.getCurrentDrawing?.()
  for (let i = elemsToAdd.length - 1; i >= 0; i--) {
    const elem = getSelectionTarget(elemsToAdd[i])
    if (!elem?.getBBox || drawing?.isInLockedLayer?.(elem)) continue
    if (!selected.has(elem) && !additions.has(elem)) {
      additions.set(elem, elemsToAdd.length > 1 ? getBBox(elem) : undefined)
    }
  }

  // find the first null in our selectedElements array

  let firstNull = 0
  while (firstNull < selectedElements.length) {
    if (selectedElements[firstNull] === null) {
      break
    }
    ++firstNull
  }

  const outlines = additions.size > 1 ? document.createDocumentFragment() : undefined
  for (const [elem, bbox] of additions) {
    selectedElements[firstNull++] = elem
    const sel = canvas.selectorManager.requestSelector(elem, bbox, outlines)
    if (selectedElements.length > 1) {
      sel.showGrips(false)
    }
  }
  if (outlines?.firstChild) canvas.selectorManager.selectorParentGroup.append(outlines)
  if (!selectedElements.length) {
    return
  }
  canvas.call('selected', selectedElements)

  if (selectedElements.length === 1) {
    canvas.selectorManager
      .requestSelector(selectedElements[0])
      .showGrips(showGrips)
  }

  // make sure the elements are in the correct order
  // See: https://www.w3.org/TR/DOM-Level-3-Core/core.html#Node3-compareDocumentPosition

  selectedElements.sort((a, b) => {
    if (a && b && a.compareDocumentPosition) {
      return 3 - (b.compareDocumentPosition(a) & 6)
    }
    if (!a) {
      return 1
    }
    return 0
  })

  // Make sure first elements are not null
  while (!selectedElements[0]) {
    selectedElements.shift(0)
  }
}
/**
 * @name module:svgcanvas.SvgCanvas#getMouseTarget
 * @type {module:path.EditorContext#getMouseTarget}
 */
const getMouseTargetMethod = (canvas, evt) => {
  if (!evt) {
    return null
  }
  let mouseTarget = evt.target

  // Committing a toolbar edit in Firefox can replace the text under the pointer.
  if (!mouseTarget.isConnected) {
    const text = mouseTarget.closest?.('text')
    const clone = canvas.getDataStorage().get(text, 'ffClone')
    if (clone?.isConnected) mouseTarget = clone
  }

  // if it was a <use>, Opera and WebKit return the SVGElementInstance
  if (mouseTarget.correspondingUseElement) {
    mouseTarget = mouseTarget.correspondingUseElement
  }

  // for foreign content, go up until we find the foreignObject
  // WebKit browsers set the mouse target to the svgcanvas div
  if (
    [NS.MATH, NS.HTML].includes(mouseTarget.namespaceURI) &&
    mouseTarget.id !== 'svgcanvas'
  ) {
    while (mouseTarget.nodeName !== 'foreignObject') {
      mouseTarget = mouseTarget.parentNode
      if (!mouseTarget) {
        return canvas.getSvgRoot()
      }
    }
  }

  // Get the desired mouseTarget with jQuery selector-fu
  // If it's root-like, select the root
  const currentLayer = canvas.getCurrentDrawing().getCurrentLayer()
  const svgRoot = canvas.getSvgRoot()
  const container = canvas.getDOMContainer()
  const content = canvas.getSvgContent()
  if ([svgRoot, container, content, currentLayer].includes(mouseTarget)) {
    return canvas.getSvgRoot()
  }

  // If it's a selection grip, return the grip parent
  const overlay = canvas.selectorManager.selectorParentGroup
  if (overlay.contains(mouseTarget)) return overlay

  while (
    !mouseTarget?.parentNode?.isSameNode(
      canvas.getCurrentGroup() || currentLayer
    )
  ) {
    mouseTarget = mouseTarget.parentNode
  }

  return mouseTarget
}
/**
 * @typedef {module:svgcanvas.ExtensionMouseDownStatus|module:svgcanvas.ExtensionMouseUpStatus|module:svgcanvas.ExtensionIDsUpdatedStatus|module:locale.ExtensionLocaleData[]|void} module:svgcanvas.ExtensionStatus
 * @tutorial ExtensionDocs
 */
/**
 * @callback module:svgcanvas.ExtensionVarBuilder
 * @param {string} name The name of the extension
 * @returns {module:svgcanvas.SvgCanvas#event:ext_addLangData}
 */
/**
 * @callback module:svgcanvas.ExtensionNameFilter
 * @param {string} name
 * @returns {boolean}
 */
/* eslint-disable max-len */
/**
 * @todo Consider: Should this return an array by default, so extension results aren't overwritten?
 * @todo Would be easier to document if passing in object with key of action and vars as value; could then define an interface which tied both together
 * @function module:svgcanvas.SvgCanvas#runExtensions
 * @param {"mouseDown"|"mouseMove"|"mouseUp"|"zoomChanged"|"IDsUpdated"|"canvasUpdated"|"toolButtonStateUpdate"|"selectedChanged"|"elementTransition"|"elementChanged"|"langReady"|"langChanged"|"addLangData"|"workareaResized"} action
 * @param {module:svgcanvas.SvgCanvas#event:ext_mouseDown|module:svgcanvas.SvgCanvas#event:ext_mouseMove|module:svgcanvas.SvgCanvas#event:ext_mouseUp|module:svgcanvas.SvgCanvas#event:ext_zoomChanged|module:svgcanvas.SvgCanvas#event:ext_IDsUpdated|module:svgcanvas.SvgCanvas#event:ext_canvasUpdated|module:svgcanvas.SvgCanvas#event:ext_toolButtonStateUpdate|module:svgcanvas.SvgCanvas#event:ext_selectedChanged|module:svgcanvas.SvgCanvas#event:ext_elementTransition|module:svgcanvas.SvgCanvas#event:ext_elementChanged|module:svgcanvas.SvgCanvas#event:ext_langReady|module:svgcanvas.SvgCanvas#event:ext_langChanged|module:svgcanvas.SvgCanvas#event:ext_addLangData|module:svgcanvas.SvgCanvas#event:ext_workareaResized|module:svgcanvas.ExtensionVarBuilder} [vars]
 * @param {boolean} [returnArray]
 * @returns {GenericArray<module:svgcanvas.ExtensionStatus>|module:svgcanvas.ExtensionStatus|false} See {@tutorial ExtensionDocs} on the ExtensionStatus.
 */
/* eslint-enable max-len */
const createRunExtensions = canvas => (
  action,
  vars,
  returnArray
) => {
  let result = returnArray ? [] : false
  for (const [name, ext] of Object.entries(canvas.getExtensions())) {
    if (typeof vars === 'function') {
      vars = vars(name) // ext, action
    }
    if (ext.eventBased) {
      const event = new CustomEvent('svgedit', {
        detail: {
          action,
          vars
        }
      })
      document.dispatchEvent(event)
    } else if (ext[action]) {
      if (returnArray) {
        result.push(ext[action](vars))
      } else {
        result = ext[action](vars)
      }
    }
  }
  return result
}

/**
 * Get all elements that have a BBox (excludes `<defs>`, `<title>`, etc).
 * Note that 0-opacity, off-screen etc elements are still considered "visible"
 * for this function.
 * @function module:svgcanvas.SvgCanvas#getVisibleElementsAndBBoxes
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {Element} parent - The parent DOM element to search within
 * @returns {ElementAndBBox[]} An array with objects that include:
 */
const getVisibleElementsAndBBoxes = (svgCanvas, parent) => {
  if (!parent) {
    const svgContent = svgCanvas.getSvgContent()
    parent = svgContent.children // Prevent layers from being included
  }
  const contentElems = []
  const elements = parent.children
  Array.from(elements).forEach((elem) => {
    if (elem.getBBox) {
      contentElems.push({ elem, bbox: getStrokedBBoxDefaultVisible([elem], svgCanvas) })
    }
  })
  return contentElems.reverse()
}

/**
 * This method sends back an array or a NodeList full of elements that
 * intersect the multi-select rubber-band-box on the currentLayer only.
 *
 * We brute-force `getIntersectionList` for browsers that do not support it (Firefox).
 *
 * Reference:
 * Firefox does not implement `getIntersectionList()`, see {@link https://bugzilla.mozilla.org/show_bug.cgi?id=501421}.
 * @function module:svgcanvas.SvgCanvas#getIntersectionList
 * @param {module:svgcanvas.SvgCanvas} svgCanvas
 * @param {SVGRect} rect
 * @param {Element} [anchor] - Keep the shape being stacked in the list even when it has zero area
 * @returns {Element[]|NodeList} Bbox elements
 */
const getIntersectionListMethod = (svgCanvas, rect, anchor) => {
  const zoom = svgCanvas.getZoom()
  if (!rect && !svgCanvas.getRubberBox()) {
    return null
  }

  const parent =
    svgCanvas.getCurrentGroup() ||
    svgCanvas.getCurrentDrawing().getCurrentLayer()

  let rubberBBox
  if (!rect) {
    rubberBBox = getBBox(svgCanvas.getRubberBox())
    const bb = svgCanvas.getSvgContent().createSVGRect();

    ['x', 'y', 'width', 'height', 'top', 'right', 'bottom', 'left'].forEach(
      (o) => {
        bb[o] = rubberBBox[o] / zoom
      }
    )
    rubberBBox = bb
  } else {
    rubberBBox = svgCanvas.getSvgContent().createSVGRect()
    rubberBBox.x = rect.x
    rubberBBox.y = rect.y
    rubberBBox.width = rect.width
    rubberBBox.height = rect.height
  }

  if (!rect && !rubberBBox.width) return []

  // Stacking commands pass a box in the parent's coordinates. Only cache
  // boxes for a drag, where the rubber band is in drawing coordinates.
  let boxes = rect ? getVisibleElementsAndBBoxes(svgCanvas, parent) : svgCanvas.getCurBBoxes()
  if (!rect && !boxes.length) {
    boxes = getVisibleElementsAndBBoxes(svgCanvas, parent)
    const groupCTM = svgCanvas.getCurrentGroup()?.getScreenCTM()
    const matrix = groupCTM && svgCanvas.getrootSctm().multiply(groupCTM)
    if (matrix && !isIdentity(matrix)) {
      for (const item of boxes) {
        if (!item.bbox) continue
        const { x, y, width, height } = item.bbox
        item.bbox = transformBox(x, y, width, height, matrix).aabox
      }
    }
    svgCanvas.setCurBBoxes(boxes)
  }

  const resultList = []
  let i = boxes.length
  while (i--) {
    const { elem, bbox } = boxes[i]
    // A line may intersect other shapes but has no area to intersect itself.
    if (bbox && (elem === anchor || rectsIntersect(rubberBBox, bbox))) {
      resultList.push(elem)
    }
  }

  // addToSelection expects an array, but it's ok to pass a NodeList
  // because using square-bracket notation is allowed:
  // https://www.w3.org/TR/DOM-Level-2-Core/ecma-script-binding.html
  return resultList
}

/**
 * @typedef {PlainObject} ElementAndBBox
 * @property {Element} elem - The element
 * @property {module:utilities.BBoxObject} bbox - The element's BBox as retrieved from `getStrokedBBoxDefaultVisible`
 */

/**
 * Wrap an SVG element into a group element, mark the group as 'gsvg'.
 * @function module:svgcanvas.SvgCanvas#groupSvgElem
 * @param {Element} elem - SVG element to wrap
 * @returns {void}
 */
const createGroupSvgElem = canvas => (elem) => {
  const dataStorage = canvas.getDataStorage()
  const g = document.createElementNS(NS.SVG, 'g')
  elem.replaceWith(g)
  g.appendChild(elem)
  dataStorage.put(g, 'gsvg', elem)
  g.id = canvas.getNextId()
}

/**
 * Runs the SVG Document through the sanitizer and then updates its paths.
 * @function module:svgcanvas.SvgCanvas#prepareSvg
 * @param {XMLDocument} newDoc - The SVG DOM document
 * @returns {void}
 */
const createPrepareSvg = canvas => (newDoc) => {
  canvas.sanitizeSvg(newDoc.documentElement)

  // convert paths into absolute commands
  const paths = [...newDoc.getElementsByTagNameNS(NS.SVG, 'path')]
  paths.forEach((path) => {
    const convertedPath = canvas.pathActions.convertPath(path, false, getElementDigits(path, canvas.getRoundDigits()))
    path.setAttribute('d', convertedPath)
    canvas.pathActions.fixEnd(path)
  })
}

/**
 * Removes any old rotations if present, prepends a new rotation at the
 * transformed center.
 * @function module:svgcanvas.SvgCanvas#setRotationAngle
 * @param {string|Float} val - The new rotation angle in degrees
 * @param {boolean} preventUndo - Indicates whether the action should be undoable or not
 * @fires module:svgcanvas.SvgCanvas#event:changed
 * @returns {void}
 */
const createSetRotationAngle = svgCanvas => (val, preventUndo) => {
  const selectedElements = svgCanvas.getSelectedElements()
  // ensure val is the proper type
  val = normalizeRotationAngle(val)
  const elem = selectedElements[0]
  if (!elem) return
  const bbox = getBBox(elem)
  if (!bbox) return
  const cx = bbox.x + bbox.width / 2
  const cy = bbox.y + bbox.height / 2
  const tlist = getTransformList(elem)
  const { rotationAngle: currentAngle } = getRotationTransformSummary(tlist)
  if (Math.abs(val - currentAngle) < NEAR_ZERO) return

  const oldValues = getTransformGeometryValues(elem)
  const svgroot = svgCanvas.getSvgRoot()
  const totalMatrix = transformListToTransform(tlist).matrix
  const visualCenter = transformPoint(
    cx,
    cy,
    totalMatrix
  )
  const centerX = Number.isFinite(visualCenter.x) ? visualCenter.x : cx
  const centerY = Number.isFinite(visualCenter.y) ? visualCenter.y : cy
  let remainingMatrix = totalMatrix

  if (Math.abs(currentAngle) >= NEAR_ZERO) {
    const currentRotation = svgroot.createSVGTransform()
    currentRotation.setRotate(currentAngle, centerX, centerY)
    remainingMatrix = matrixMultiply(currentRotation.matrix.inverse(), totalMatrix)
  }

  while (tlist.numberOfItems > 0) {
    tlist.removeItem(0)
  }

  if (val !== 0) {
    const Rnc = svgroot.createSVGTransform()
    Rnc.setRotate(val, centerX, centerY)
    tlist.appendItem(Rnc)
  }

  if (!isIdentity(remainingMatrix)) {
    const matrixTransform = svgroot.createSVGTransform()
    matrixTransform.setMatrix(remainingMatrix)
    tlist.appendItem(matrixTransform)
  }

  if (tlist.numberOfItems === 0) {
    elem.removeAttribute('transform')
  }

  if (!preventUndo) {
    // Recalculation may bake transforms into geometry. Its returned command is
    // intentionally not added separately: the command below captures the
    // complete old-to-final geometry and transform state as one undo step.
    withStartTransform(svgCanvas, oldValues.transform, () => svgCanvas.recalculateDimensions(elem))
    if (hasTransformGeometryChange(elem, oldValues)) {
      svgCanvas.addCommandToHistory(
        new ChangeElementCommand(elem, oldValues, 'transform')
      )
    }
    svgCanvas.call('changed', selectedElements)
  }
  // const pointGripContainer = getElement('pathpointgrip_container');
  // if (elem.nodeName === 'path' && pointGripContainer) {
  //   pathActions.setPointContainerTransform(elem.getAttribute('transform'));
  // }
  const selector = svgCanvas.selectorManager.requestSelector(
    selectedElements[0]
  )
  selector.resize()
  svgCanvas.getSelector().updateGripCursors(val, svgCanvas.selectorManager)
}

/**
 * Runs `recalculateDimensions` on the selected elements,
 * adding the changes to a single batch command.
 * @function module:svgcanvas.SvgCanvas#recalculateAllSelectedDimensions
 * @fires module:svgcanvas.SvgCanvas#event:changed
 * @returns {void}
 */
const createRecalculateAllSelectedDimensions = svgCanvas => () => {
  const text =
    svgCanvas.getCurrentResizeMode() === 'none' ? 'position' : 'size'
  const batchCmd = new BatchCommand(text)
  const selectedElements = svgCanvas.getSelectedElements()

  selectedElements.forEach((elem) => {
    const cmd = svgCanvas.recalculateDimensions(elem)
    if (cmd) {
      batchCmd.addSubCommand(cmd)
    }
  })

  if (!batchCmd.isEmpty()) {
    svgCanvas.addCommandToHistory(batchCmd)
    svgCanvas.call('changed', selectedElements)
  }
}
