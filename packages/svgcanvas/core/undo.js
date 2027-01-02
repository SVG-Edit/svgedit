/**
 * Tools for undo.
 * @module undo
 * @license MIT
 * @copyright 2011 Jeff Schiller
 */
import { escapeCssChar, escapeCssId, remapStyleSelectors } from './clipboard.js'
import * as draw from './draw.js'
import * as hstry from './history.js'
import { NS } from './namespaces.js'
import { getCenterIfRotated, relocateRotationCenter } from './history.js'
import { refreshTexts } from './linked-moves.js'
import { isTextStyleOverridden, textStyleValue } from './text-content.js'
import { alignTextLines, getTextValue, setTextValue } from './text-lines.js'
import {
  getBBox as utilsGetBBox, getHref, setHref, getLocalHrefId, getRotationAngle, getStrokedBBoxDefaultVisible
} from './utilities.js'
import {
  isGecko
} from '../common/browser.js'

const {
  UndoManager, HistoryEventTypes
} = hstry

let activeCanvas = null

// A title edit does not change the order of layers. Rebuild the name lookup
// without switching subsequent drawing to the topmost layer.
const refreshLayerNames = canvas => {
  const drawing = canvas.getCurrentDrawing()
  const index = drawing.indexCurrentLayer()
  draw.identifyLayers(canvas)
  if (index >= 0) drawing.setCurrentLayer(drawing.getLayerName(index))
}

/**
* @function module:undo.init
* @param {module:undo.undoContext} undoContext
* @returns {void}
*/
export const init = (canvas) => {
  activeCanvas = canvas
  canvas.undoMgr = getUndoManager(canvas)
}

export const getUndoManager = (canvas = activeCanvas) => {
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
          canvas.getSvgRoot().dispatchEvent(new Event('drawingreplaced'))
        }
        if (cmdType === 'ChangeElementCommand' && cmd.elem === canvas.getSvgContent()) {
          const values = isApply ? cmd.newValues : cmd.oldValues
          const zoom = canvas.getZoom?.() ?? 1
          if (values.width !== null && values.width !== undefined && values.width !== '') {
            const newContentW = Number(values.width)
            if (Number.isFinite(newContentW) && newContentW > 0) {
              canvas.contentW = newContentW
              if (zoom !== 1) cmd.elem.setAttribute('width', newContentW * zoom)
            }
          }
          if (values.height !== null && values.height !== undefined && values.height !== '') {
            const newContentH = Number(values.height)
            if (Number.isFinite(newContentH) && newContentH > 0) {
              canvas.contentH = newContentH
              if (zoom !== 1) cmd.elem.setAttribute('height', newContentH * zoom)
            }
          }
        }
        // Undo can move XML comments along with the artwork. Only elements
        // have references to restore and belong in the change event.
        const elems = cmd.elements().filter(elem => elem.nodeType === 1)
        refreshTexts(cmd.movedTexts)
        // An element can refer to a gradient or filter that saving took out in
        // the meantime. Anything that reacts to the change may look for it.
        elems.filter(elem => elem.isConnected).forEach(elem => canvas.restoreRefElements(elem))
        if (canvas === activeCanvas) canvas.pathActions.clear()
        if (cmdType === 'BatchCommand' && cmd.refreshUseData) {
          canvas.setUseData(canvas.getSvgContent())
        } else if (cmdType === 'MoveElementCommand') {
          const parent = isApply ? cmd.newParent : cmd.oldParent
          if (parent === canvas.getSvgContent()) {
            draw.identifyLayers(canvas)
          }
        } else if (cmdType === 'InsertElementCommand' || cmdType === 'RemoveElementCommand') {
          // The first rename of an untitled layer inserts its title.
          const layerTitle = cmd.elem?.tagName === 'title' &&
            cmd.parent?.parentNode === canvas.getSvgContent() && cmd.parent.classList.contains('layer')
          if (layerTitle) refreshLayerNames(canvas)
          else if (cmd.parent === canvas.getSvgContent()) draw.identifyLayers(canvas)
          if (cmd.elem?.tagName === 'use') {
            canvas.setUseData(cmd.elem)
          }
        } else if (cmdType === 'ChangeElementCommand') {
          // if we are changing layer names, re-identify all layers
          if (cmd.elem.tagName === 'title' &&
            cmd.elem.parentNode.parentNode === canvas.getSvgContent()
          ) {
            refreshLayerNames(canvas)
          }
          const values = isApply ? cmd.newValues : cmd.oldValues
          // If stdDeviation was changed, update the blur.
          if (values.stdDeviation) {
            canvas.setBlurOffsets(cmd.elem.parentNode, values.stdDeviation)
          }
        }
        // Shapes inside a rotated group are not edited in place (see dblClickEvent),
        // so leave a group that is rotated again
        const group = canvas.getCurrentGroup?.()
        if (group && getRotationAngle(group)) draw.leaveContext(canvas)
        canvas.call('changed', elems)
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
* @param {module:svgcanvas.SvgCanvas} [svgCanvas] - Canvas that owns the edit
* @returns {Element} Cloned element
*/
export const ffClone = (elem, svgCanvas = activeCanvas) => {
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

// Local links, uses, text paths and styles must follow their target in one history step.
const renameElement = (svgCanvas, elem, newId, recordHistory) => {
  const oldId = elem.id
  if (oldId === newId) return
  const content = svgCanvas.getSvgContent()
  // API clients can bypass the editor's ID field validation. Refuse an
  // ambiguous destination before changing selection, history or references.
  if (newId && content.getElementById(newId)) return
  const relink = oldId && newId && content.getElementById(oldId) === elem
  const batch = recordHistory ? new hstry.BatchCommand('Change id') : null
  svgCanvas.clearSelection()
  elem.id = newId
  batch?.addSubCommand(new hstry.ChangeElementCommand(elem, { id: oldId }, 'id'))

  // Another element with the old ID makes the reference ambiguous.
  if (relink && !content.getElementById(oldId)) {
    let changedUse = false
    const hrefs = new Map()
    // Escape literal percent signs and ASCII whitespace, while keeping
    // Unicode IDs literal for the browsers that do not decode their escapes.
    const newHref = `#${elem.id.replace(/[% \t\r\n]/g, encodeURIComponent)}`
    const matchesTarget = (ref, href) => {
      if (ref.localName !== 'a' || !href?.startsWith('#')) return getLocalHrefId(href) === oldId
      const fragment = href.slice(1)
      // Browsers can follow the literal ID instead of the decoded one,
      // even for ASCII escapes. Avoid redirecting an ambiguous link.
      if (fragment !== oldId && content.getElementById(fragment)) return false
      const id = getLocalHrefId(href)
      if (id !== null) return id === oldId
      if (fragment === oldId || !/%[89a-f][0-9a-f]/i.test(fragment)) return false
      try {
        return decodeURIComponent(fragment) === oldId
      } catch {
        return false
      }
    }
    for (const ref of content.querySelectorAll('a, use, textPath')) {
      if (ref.namespaceURI !== NS.SVG || !matchesTarget(ref, getHref(ref))) continue
      const previous = { href: ref.getAttribute('href') }
      // Scripts can add xlink:href after import. Keep a matching fallback
      // in sync and let undo restore each spelling independently.
      const legacy = ref.getAttributeNodeNS(NS.XLINK, 'href')
      if (legacy?.prefix && matchesTarget(ref, legacy.value)) {
        previous[legacy.name] = legacy.value
        legacy.value = newHref
      }
      if (previous.href) {
        // An exact href selector contains a quoted CSS string, not an identifier.
        const quoted = newHref.slice(1).replace(/["'\\\f]/g, escapeCssChar)
        hrefs.set(previous.href.slice(1), quoted)
      }
      setHref(ref, newHref)
      if (ref.localName === 'use') changedUse = true
      if (batch) {
        batch.addSubCommand(new hstry.ChangeElementCommand(ref, previous))
        // Listeners should see the new ID and all its references together.
        batch.notifySubcommands = false
      }
    }
    // ID selectors use the literal ID, while href selectors match the encoded fragment.
    const ids = new Map([[oldId, escapeCssId(elem.id)]])
    for (const style of content.querySelectorAll('style')) {
      const css = style.textContent
      const updated = remapStyleSelectors(css, ids, hrefs)
      if (updated === css) continue
      style.textContent = updated
      batch?.addSubCommand(new hstry.ChangeElementCommand(style, { '#text': css }))
    }
    // ARIA references are lists of plain IDs, including on the outer SVG.
    // A new ID containing a separator cannot be expressed as a single token.
    if (!/[\t\n\f\r ]/.test(elem.id)) {
      // Connector endpoints are two plain IDs. Keep the pair in the same
      // undo step as the rename, even when the extension isn't loaded.
      for (const line of content.querySelectorAll('polyline')) {
        const attr = line.getAttributeNodeNS(NS.SE, 'connector')
        if (!attr) continue
        const value = attr.value
        const updated = value.replace(/\S+/g, id => id === oldId ? elem.id : id)
        if (updated === value) continue
        attr.value = updated
        if (batch) {
          batch.addSubCommand(new hstry.ChangeElementCommand(line, { [attr.name]: value }))
          batch.notifySubcommands = false
        }
      }
      const labels = content.querySelectorAll('[aria-labelledby], [aria-describedby]')
      for (const ref of [content, ...labels]) {
        if (ref.namespaceURI !== NS.SVG && ref.namespaceURI !== NS.HTML) continue
        const previous = {}
        for (const name of ['aria-labelledby', 'aria-describedby']) {
          const value = ref.getAttribute(name)
          if (!value) continue
          const updated = value.replace(/[^\t\n\f\r ]+/g, id => id === oldId ? elem.id : id)
          if (value === updated) continue
          previous[name] = value
          ref.setAttribute(name, updated)
        }
        if (batch && Object.keys(previous).length) {
          batch.addSubCommand(new hstry.ChangeElementCommand(ref, previous))
          batch.notifySubcommands = false
        }
      }
    }
    if (changedUse) {
      svgCanvas.setUseData(content)
      if (batch) batch.refreshUseData = true
    }
  }
  svgCanvas.addToSelection([elem], true)
  svgCanvas.call('elementRenamed', { elem, oldId, newId })
  if (batch) svgCanvas.undoMgr.addCommandToHistory(batch)
}

/**
* This function makes the changes to the elements. It does not add the change
* to the history stack.
* @param {string} attr - Attribute name
* @param {string|Float} newValue - String or number with the new attribute value
* @param {Element[]} elems - The DOM elements to apply the change to
* @param {module:svgcanvas.SvgCanvas} [svgCanvas] - Canvas that owns the edit
* @returns {void}
*/
export const changeSelectedAttributeNoUndoMethod = (attr, newValue, elems, svgCanvas = activeCanvas) => {
  const selectedElements = svgCanvas.getSelectedElements()
  elems = elems ?? selectedElements
  if (attr === 'id') {
    if (elems[0]) renameElement(svgCanvas, elems[0], newValue, false)
    return
  }
  const zoom = svgCanvas.getZoom()
  if (svgCanvas === activeCanvas && svgCanvas.getCurrentMode() === 'pathedit') {
    // Editing node
    svgCanvas.pathActions.moveNode(attr, newValue)
  }
  let i = elems.length
  const noXYElems = ['g', 'a', 'switch', 'polyline', 'path']
  const changed = new Set()

  while (i--) {
    let elem = elems[i]
    if (!elem) { continue }

    // Set x,y vals on elements that don't have them
    if ((attr === 'x' || attr === 'y') && noXYElems.includes(elem.tagName)) {
      const bbox = getStrokedBBoxDefaultVisible([elem], svgCanvas)
      const diffX = attr === 'x' ? parseFloat(newValue) - bbox.x : 0
      const diffY = attr === 'y' ? parseFloat(newValue) - bbox.y : 0
      svgCanvas.moveSelectedElements(diffX * zoom, diffY * zoom, true)
      continue
    }

    let oldval = attr === '#text' ? getTextValue(elem) : elem.getAttribute(attr)
    if (!oldval) { oldval = '' }
    if (oldval !== String(newValue)) {
      const oldCenter = getCenterIfRotated(elem, [attr])
      if (attr === '#text') {
        // const oldW = utilsGetBBox(elem).width;
        const isTyping = svgCanvas.textActions.isEditing()
        setTextValue(elem, newValue, isTyping ? svgCanvas.textActions.getCaret() : undefined)

        // FF bug occurs on on rotated elements
        if ((/rotate/).test(elem.getAttribute('transform'))) {
          elem = ffClone(elem, svgCanvas)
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
      if (svgCanvas.textActions.isEditing() && attr !== '#text' && elem.textContent.length) {
        svgCanvas.textActions.toSelectMode(elem)
      }

      // Use the Firefox ffClone hack for text elements with gradients or
      // where other text attributes are changed.
      if (isGecko() &&
        elem.nodeName === 'text' &&
        (/rotate/).test(elem.getAttribute('transform')) &&
        (String(newValue).startsWith('url') || (['font-size', 'font-family', 'x', 'y'].includes(attr) && elem.textContent))) {
        elem = ffClone(elem, svgCanvas)
      }
      changed.add(elem)
      relocateRotationCenter(elem, oldCenter)
    } // if oldValue != newValue
  } // for each elem

  resizeChangedSelection(svgCanvas, selectedElements, changed)
}

const resizeChangedSelection = (svgCanvas, selectedElements, changed) => {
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
* @param {string} attr
* @param {string|Float} val
* @param {Element[]} [elems]
* @param {module:svgcanvas.SvgCanvas} [svgCanvas] - Canvas that owns the edit
* @returns {void}
*/
export const changeSelectedAttributeMethod = (attr, val, elems, svgCanvas = activeCanvas) => {
  const selectedElements = svgCanvas.getSelectedElements()
  elems = elems || selectedElements
  if (attr === 'id') {
    if (elems[0]) renameElement(svgCanvas, elems[0], val, true)
    return
  }
  svgCanvas.undoMgr.beginUndoableChange(attr, elems)

  changeSelectedAttributeNoUndoMethod(attr, val, elems, svgCanvas)

  const batchCmd = svgCanvas.undoMgr.finishUndoableChange()
  // A CSS font shorthand can outrank the attribute. Override just the
  // edited longhand and restore the original inline style in the same step.
  const cssValue = textStyleValue(attr, val)
  if (cssValue) {
    const overridden = elem => isTextStyleOverridden(elem, attr, val)
    const styled = elems.filter(overridden)
    if (styled.length) {
      svgCanvas.undoMgr.beginUndoableChange('style', styled)
      for (const elem of styled) elem.style.setProperty(attr, cssValue, elem.style.getPropertyPriority(attr))
      for (const elem of styled.filter(overridden)) elem.style.setProperty(attr, cssValue, 'important')
      const styles = svgCanvas.undoMgr.finishUndoableChange()
      if (!styles.isEmpty()) {
        batchCmd.addSubCommand(styles)
        resizeChangedSelection(svgCanvas, selectedElements, new Set(styled))
      }
    }
  }
  if (!batchCmd.isEmpty()) {
    // svgCanvas.addCommandToHistory(batchCmd);
    svgCanvas.undoMgr.addCommandToHistory(batchCmd)
  }
}
