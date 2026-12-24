/**
 * Tools for undo.
 * @module undo
 * @license MIT
 * @copyright 2011 Jeff Schiller
 */
import * as draw from './draw.js'
import * as hstry from './history.js'
import { BBOX_AFFECTING_ATTRS } from './history.js'
import { alignTextLines, getTextLines, getTextValue, setTextValue } from './text-lines.js'
import {
  getRotationAngle, getBBox as utilsGetBBox, setHref, getStrokedBBoxDefaultVisible
} from './utilities.js'
import {
  isGecko
} from '../common/browser.js'
import {
  transformPoint, transformListToTransform, getTransformList
} from './math.js'

const {
  UndoManager, HistoryEventTypes
} = hstry

let svgCanvas = null

/**
* @function module:undo.init
* @param {module:undo.undoContext} undoContext
* @returns {void}
*/
export const init = (canvas) => {
  svgCanvas = canvas
  canvas.undoMgr = getUndoManager(canvas)
}

export const getUndoManager = (canvas = svgCanvas) => {
  return new UndoManager({
    /**
     * @param {string} eventType One of the HistoryEvent types
     * @param {module:history.HistoryCommand} cmd Fulfills the HistoryCommand interface
     * @fires module:undo.SvgCanvas#event:changed
     * @returns {void}
     */
    handleHistoryEvent (eventType, cmd) {
      const EventTypes = HistoryEventTypes
      // TODO: handle setBlurOffsets.
      if (eventType === EventTypes.BEFORE_UNAPPLY || eventType === EventTypes.BEFORE_APPLY) {
        canvas.clearSelection(false, canvas)
      } else if (eventType === EventTypes.AFTER_APPLY || eventType === EventTypes.AFTER_UNAPPLY) {
        const cmdType = cmd.type()
        const isApply = (eventType === EventTypes.AFTER_APPLY)
        // Rebind the canvas before change listeners inspect the restored root.
        if (cmd.sourceState && cmd.elem.parentNode === canvas.getSvgRoot()) {
          const { drawing, width, height } = cmd.sourceState
          canvas.setSvgContent(cmd.elem)
          canvas.current_drawing_ = drawing
          canvas.contentW = width
          canvas.contentH = height
        }
        if (cmdType === 'ChangeElementCommand' && cmd.elem === canvas.getSvgContent()) {
          const values = isApply ? cmd.newValues : cmd.oldValues
          if (values.width !== null && values.width !== undefined && values.width !== '') {
            const newContentW = Number(values.width)
            if (Number.isFinite(newContentW) && newContentW > 0) {
              canvas.contentW = newContentW
            }
          }
          if (values.height !== null && values.height !== undefined && values.height !== '') {
            const newContentH = Number(values.height)
            if (Number.isFinite(newContentH) && newContentH > 0) {
              canvas.contentH = newContentH
            }
          }
        }
        const elems = cmd.elements()
        // An element can refer to a gradient or filter that saving took out in
        // the meantime. Anything that reacts to the change may look for it.
        elems.filter(elem => elem.isConnected).forEach(elem => canvas.restoreRefElements(elem))
        if (canvas === svgCanvas) canvas.pathActions.clear()
        canvas.call('changed', elems)
        if (cmdType === 'BatchCommand' && cmd.refreshUseData) {
          canvas.setUseData(canvas.getSvgContent())
        } else if (cmdType === 'MoveElementCommand') {
          const parent = isApply ? cmd.newParent : cmd.oldParent
          if (parent === canvas.getSvgContent()) {
            draw.identifyLayers(canvas)
          }
        } else if (cmdType === 'InsertElementCommand' || cmdType === 'RemoveElementCommand') {
          if (cmd.parent === canvas.getSvgContent()) {
            draw.identifyLayers(canvas)
          }
          if (cmd.elem?.tagName === 'use') {
            canvas.setUseData(cmd.elem)
          }
        } else if (cmdType === 'ChangeElementCommand') {
          // if we are changing layer names, re-identify all layers
          if (cmd.elem.tagName === 'title' &&
            cmd.elem.parentNode.parentNode === canvas.getSvgContent()
          ) {
            draw.identifyLayers(canvas)
          }
          const values = isApply ? cmd.newValues : cmd.oldValues
          // If stdDeviation was changed, update the blur.
          if (values.stdDeviation) {
            canvas.setBlurOffsets(cmd.elem.parentNode, values.stdDeviation)
          }
          if (cmd.elem.tagName === 'text' && ('x' in values || 'y' in values) && !getTextLines(cmd.elem)) {
            const [dx, dy] = [cmd.newValues.x - cmd.oldValues.x,
              cmd.newValues.y - cmd.oldValues.y]

            const tspans = cmd.elem.children

            for (let i = 0; i < tspans.length; i++) {
              let x = Number(tspans[i].getAttribute('x'))
              let y = Number(tspans[i].getAttribute('y'))

              const unapply = (eventType === EventTypes.AFTER_UNAPPLY)
              x = unapply ? x - dx : x + dx
              y = unapply ? y - dy : y + dy

              tspans[i].setAttribute('x', x)
              tspans[i].setAttribute('y', y)
            }
          }
        }
      }
    }
  })
}

/**
* Hack for Firefox bugs where text element features aren't updated or get
* messed up. See issue 136 and issue 137.
* This function clones the element and re-selects it.
* @function module:svgcanvas~ffClone
* @todo Test for this bug on load and add it to "support" object instead of
* browser sniffing
* @param {Element} elem - The (text) DOM element to clone
* @returns {Element} Cloned element
*/
export const ffClone = (elem) => {
  if (!isGecko()) { return elem }
  const clone = elem.cloneNode(true)
  elem.before(clone)
  svgCanvas.undoMgr.replaceElement(elem, clone)
  // A mousedown already in flight still targets the original text.
  const data = svgCanvas.getDataStorage()
  data.put(elem, 'ffClone', clone)
  setTimeout(() => data.remove(elem, 'ffClone'), 0)
  elem.remove()
  svgCanvas.selectorManager.releaseSelector(elem)
  svgCanvas.setSelectedElements(0, clone)
  svgCanvas.selectorManager.requestSelector(clone).showGrips(true)
  return clone
}

/**
* This function makes the changes to the elements. It does not add the change
* to the history stack.
* @param {string} attr - Attribute name
* @param {string|Float} newValue - String or number with the new attribute value
* @param {Element[]} elems - The DOM elements to apply the change to
* @returns {void}
*/
export const changeSelectedAttributeNoUndoMethod = (attr, newValue, elems) => {
  if (attr === 'id') {
    // if the user is changing the id, then de-select the element first
    // change the ID, then re-select it with the new ID
    // as this change can impact other extensions, a 'renamedElement' event is thrown
    const elem = elems[0]
    const oldId = elem.id
    if (oldId !== newValue) {
      svgCanvas.clearSelection()
      elem.id = newValue
      svgCanvas.addToSelection([elem], true)
      svgCanvas.call('elementRenamed', { elem, oldId, newId: newValue })
    }
    return
  }
  const selectedElements = svgCanvas.getSelectedElements()
  const zoom = svgCanvas.getZoom()
  if (svgCanvas.getCurrentMode() === 'pathedit') {
    // Editing node
    svgCanvas.pathActions.moveNode(attr, newValue)
  }
  elems = elems ?? selectedElements
  let i = elems.length
  const noXYElems = ['g', 'polyline', 'path']
  const affectsRotationCenter = BBOX_AFFECTING_ATTRS.has(attr)
  const changed = new Set()

  while (i--) {
    let elem = elems[i]
    if (!elem) { continue }

    // Set x,y vals on elements that don't have them
    if ((attr === 'x' || attr === 'y') && noXYElems.includes(elem.tagName)) {
      const bbox = getStrokedBBoxDefaultVisible([elem])
      const diffX = attr === 'x' ? parseFloat(newValue) - bbox.x : 0
      const diffY = attr === 'y' ? parseFloat(newValue) - bbox.y : 0
      svgCanvas.moveSelectedElements(diffX * zoom, diffY * zoom, true)
      continue
    }

    let oldval = attr === '#text' ? getTextValue(elem) : elem.getAttribute(attr)
    if (!oldval) { oldval = '' }
    if (oldval !== String(newValue)) {
      if (attr === '#text') {
        // const oldW = utilsGetBBox(elem).width;
        setTextValue(elem, newValue)

        // FF bug occurs on on rotated elements
        if ((/rotate/).test(elem.getAttribute('transform'))) {
          elem = ffClone(elem)
        }
        // Hoped to solve the issue of moving text with text-anchor="start",
        // but this doesn't actually fix it. Hopefully on the right track, though. -Fyrd
      } else if (attr === '#href') {
        setHref(elem, newValue)
      } else if (newValue) {
        // Number(), unlike parseFloat(), rejects a value with a trailing unit suffix
        // (e.g. "10pt", "2px") instead of silently truncating it to a bare number.
        const asNumber = Number(newValue)
        elem.setAttribute(attr, Number.isNaN(asNumber) ? newValue : asNumber)
      } else if (typeof newValue === 'number') {
        elem.setAttribute(attr, newValue)
      } else {
        elem.removeAttribute(attr)
      }
      if (attr === 'x') alignTextLines(elem)

      // Go into "select" mode for text changes
      // NOTE: Important that this happens AFTER elem.setAttribute() or else attributes like
      // font-size can get reset to their old value, ultimately by svgEditor.updateContextPanel(),
      // after calling textActions.toSelectMode() below
      if (svgCanvas.getCurrentMode() === 'textedit' && attr !== '#text' && elem.textContent.length) {
        svgCanvas.textActions.toSelectMode(elem)
      }

      // Use the Firefox ffClone hack for text elements with gradients or
      // where other text attributes are changed.
      if (isGecko() &&
        elem.nodeName === 'text' &&
        (/rotate/).test(elem.getAttribute('transform')) &&
        (String(newValue).startsWith('url') || (['font-size', 'font-family', 'x', 'y'].includes(attr) && elem.textContent))) {
        elem = ffClone(elem)
      }
      changed.add(elem)
      // Only recalculate rotation center for attributes that change element geometry.
      // Non-geometric attributes (stroke-width, fill, opacity, etc.) don't affect
      // the bbox center, so the rotation is already correct and must not be touched.
      // BBOX_AFFECTING_ATTRS is imported from history.js to keep the list in one place.
      const angle = affectsRotationCenter ? getRotationAngle(elem) : 0
      if (angle !== 0 && affectsRotationCenter) {
        const tlist = getTransformList(elem)
        let n = tlist.numberOfItems
        while (n--) {
          const xform = tlist.getItem(n)
          if (xform.type === 4) {
            // Compute bbox BEFORE removing the rotation so we can bail out
            // safely if getBBox returns nothing (avoids losing the rotation).
            const box = utilsGetBBox(elem)
            if (!box) break

            tlist.removeItem(n)

            // Transform bbox center through only the transforms that come
            // AFTER the rotation in the list (not the pre-rotation transforms).
            // After removeItem(n), what was at n+1 is now at n.
            let centerMatrix
            if (n < tlist.numberOfItems) {
              centerMatrix = transformListToTransform(tlist, n, tlist.numberOfItems - 1).matrix
            } else {
              centerMatrix = svgCanvas.getSvgRoot().createSVGMatrix() // identity
            }
            const center = transformPoint(
              box.x + box.width / 2, box.y + box.height / 2, centerMatrix
            )

            const newrot = svgCanvas.getSvgRoot().createSVGTransform()
            newrot.setRotate(angle, center.x, center.y)
            tlist.insertItemBefore(newrot, n)
            break
          }
        }
      }
    } // if oldValue != newValue
  } // for each elem

  // Explicit edits can include shapes outside the selection.
  if (!changed.size) return
  const toResize = selectedElements.filter(elem => changed.has(elem))
  if (!toResize.length) return

  // Defer for Firefox. A canvas press can change the selection before we run.
  setTimeout(() => {
    const selected = new Set(svgCanvas.getSelectedElements())
    const active = toResize.filter(elem => elem.parentNode && selected.has(elem))
    // Measure before writing outlines, as in moveSelectedElements.
    const bounds = active.map(elem => utilsGetBBox(elem))
    active.forEach((elem, i) => {
      svgCanvas.selectorManager.requestSelector(elem, bounds[i]).resize(bounds[i])
    })
  }, 0)
}

/**
* Change the given/selected element and add the original value to the history stack.
* If you want to change all `selectedElements`, ignore the `elems` argument.
* If you want to change only a subset of `selectedElements`, then send the
* subset to this function in the `elems` argument.
* @function module:svgcanvas.SvgCanvas#changeSelectedAttribute
* @param {string} attr - String with the attribute name
* @param {string|Float} val - String or number with the new attribute value
* @param {Element[]} elems - The DOM elements to apply the change to
* @returns {void}
*/
export const changeSelectedAttributeMethod = (attr, val, elems) => {
  const selectedElements = svgCanvas.getSelectedElements()
  elems = elems || selectedElements
  svgCanvas.undoMgr.beginUndoableChange(attr, elems)

  changeSelectedAttributeNoUndoMethod(attr, val, elems)

  const batchCmd = svgCanvas.undoMgr.finishUndoableChange()
  if (!batchCmd.isEmpty()) {
    // svgCanvas.addCommandToHistory(batchCmd);
    svgCanvas.undoMgr.addCommandToHistory(batchCmd)
  }
}
