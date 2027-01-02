/**
 * @module elem-get-set get and set methods.
 * @license MIT
 * @copyright 2011 Jeff Schiller
 */

import { cssEscape, decodeEscape } from './css-escapes.js'
import Paint from './paint.js'
import { removeLabelReferences } from './label-references.js'
import { remapStyleSelectors } from './clipboard.js'
import { NS } from './namespaces.js'
import {
  getVisibleElements, getStrokedBBoxDefaultVisible, getPageBounds, screenToPage, findDefs,
  walkTree, getHref, getLocalHrefId, setHref
} from './utilities.js'
import {
  convertToNum
} from './units.js'
import { getParents } from '../common/util.js'
import { getTextNodes, isFontToggleOverridden, keepsSpaces } from './text-content.js'
import { getTextValue } from './text-lines.js'
import { BatchCommand } from './history.js'
import { isZeroStrokeWidth } from './stroke-width.js'

let svgCanvas = null

/**
* @function module:elem-get-set.init
* @param {module:elem-get-set.elemContext} elemContext
* @returns {void}
*/
export const init = (canvas) => {
  svgCanvas = canvas
  canvas.getBold = createGetBold(canvas) // Check whether selected element is bold or not.
  canvas.setBold = createSetBold(canvas) // Make the selected element bold or normal.
  canvas.getItalic = createGetItalic(canvas) // Check whether selected element is in italics or not.
  canvas.setItalic = createSetItalic(canvas) // Make the selected element italic or normal.
  canvas.hasTextDecoration = createHasTextDecoration(canvas) // Check whether the selected element has the given text decoration or not.
  canvas.addTextDecoration = createSetTextDecoration(canvas, true) // Adds the given value to the text decoration
  canvas.removeTextDecoration = createSetTextDecoration(canvas, false) // Removes the given value from the text decoration
  canvas.setTextAnchor = createSetTextAnchor(canvas) // Set the new text anchor.
  canvas.setLetterSpacing = createSetLetterSpacing(canvas) // Set the new letter spacing.
  canvas.setWordSpacing = createSetWordSpacing(canvas) // Set the new word spacing.
  canvas.setTextLength = createSetTextLength(canvas) // Set the new text length.
  canvas.setLengthAdjust = createSetLengthAdjust(canvas) // Set the new length adjust.
  canvas.getFontFamily = createGetFontFamily(canvas) // The current font family
  canvas.setFontFamily = createSetFontFamily(canvas) // Set the new font family.
  canvas.setFontColor = createSetFontColor(canvas) // Set the new font color.
  canvas.getFontColor = createGetFontColor(canvas) // The current font color
  canvas.getFontSize = createGetFontSize(canvas) // The current font size
  canvas.setFontSize = createSetFontSize(canvas) // Applies the given font size to the selected element.
  canvas.getText = createGetText(canvas) // current text of the selected element, with line breaks
  canvas.setTextContent = createSetTextContent(canvas) // Updates the text element with the given string.
  canvas.setImageURL = setImageURLMethod.bind(null, canvas) // Sets the new image URL for the selected image element
  svgCanvas.setLinkURL = setLinkURLMethod // Sets the new link URL for the selected anchor element.
  svgCanvas.setRectRadius = setRectRadiusMethod // Sets the `rx` and `ry` values to the selected `rect` element
  canvas.makeHyperlink = makeHyperlinkMethod.bind(null, canvas) // Wraps the selected element(s) in an anchor element or converts group to one.
  svgCanvas.removeHyperlink = removeHyperlinkMethod
  svgCanvas.setSegType = setSegTypeMethod // Sets the new segment type to the selected segment(s).
  svgCanvas.setStrokeWidth = setStrokeWidthMethod // Sets the stroke width for the current selected elements.
  canvas.getResolution = createGetResolution(canvas)
  canvas.getTitle = createGetTitle(canvas) // the current group/SVG's title contents or `undefined` if no element
  canvas.setGroupTitle = createSetGroupTitle(canvas) // Sets the group/SVG's title content.
  svgCanvas.setStrokeAttr = setStrokeAttrMethod // Set the given stroke-related attribute the given value for selected elements.
  canvas.setBackground = createSetBackground(canvas)
  canvas.setDocumentTitle = createSetDocumentText(canvas, 'title')
  canvas.getDocumentDescription = () => canvas.getSvgContent().querySelector(':scope > desc')?.textContent ?? ''
  canvas.setDocumentDescription = createSetDocumentText(canvas, 'desc')
  svgCanvas.getEditorNS = getEditorNSMethod // Returns the editor's namespace URL, optionally adding it to the root element.
  canvas.setResolution = createSetResolution(canvas) // Changes the document's dimensions to the given size.
  svgCanvas.setBBoxZoom = setBBoxZoomMethod // Sets the zoom level on the canvas-side based on the given value.
  svgCanvas.setCurrentZoom = setZoomMethod // Sets the zoom to the given level.
  svgCanvas.setColor = setColorMethod // Change the current stroke/fill color/gradien
  svgCanvas.setGradient = setGradientMethod // Apply the current gradient to selected element's fill or stroke.
  svgCanvas.setPaint = setPaintMethod // Set a color/gradient to a fill/stroke.
}

/**
* @function module:elem-get-set.SvgCanvas#getResolution
* @returns {DimensionsAndZoom} The current dimensions and zoom level in an object
*/
const createGetResolution = canvas => () => {
  const zoom = canvas.getZoom()
  const w = canvas.getSvgContent().getAttribute('width') / zoom
  const h = canvas.getSvgContent().getAttribute('height') / zoom

  return {
    w,
    h,
    zoom
  }
}

/**
* @function module:elem-get-set.SvgCanvas#getTitle
* @param {Element} [elem]
* @returns {string|void} the current group/SVG's title contents or
* `undefined` if no element is passed nd there are no selected elements.
*/
const createGetTitle = canvas => (elem) => {
  const selectedElements = canvas.getSelectedElements()
  const dataStorage = canvas.getDataStorage()
  elem = elem || selectedElements[0]
  if (!elem) { return undefined }
  if (dataStorage.has(elem, 'gsvg')) {
    elem = dataStorage.get(elem, 'gsvg')
  } else if (dataStorage.has(elem, 'symbol')) {
    elem = dataStorage.get(elem, 'symbol')
  }
  const childs = elem.childNodes
  for (const child of childs) {
    if (child.nodeName === 'title') {
      return child.textContent
    }
  }
  return ''
}

/**
* Sets the group/SVG's title content.
* @function module:elem-get-set.SvgCanvas#setGroupTitle
* @param {string} val
* @returns {void}
*/
const createSetGroupTitle = canvas => (val) => {
  const selectedElements = canvas.getSelectedElements()
  const dataStorage = canvas.getDataStorage()
  let elem = selectedElements[0]
  if (!elem) { return }
  if (dataStorage.has(elem, 'gsvg')) {
    elem = dataStorage.get(elem, 'gsvg')
  } else if (dataStorage.has(elem, 'symbol')) {
    elem = dataStorage.get(elem, 'symbol')
  }
  if (elem) setMetadataText(canvas, elem, 'title', val, 'Set Label')
}

const createSetDocumentText = (canvas, tag) => value => {
  const command = tag === 'title' ? 'Change Image Title' : 'Change Image Description'
  setMetadataText(canvas, canvas.getSvgContent(), tag, value, command)
}

/**
 * Edit only the parent's own label. A removed title or description can
 * supply an accessible name to other elements anywhere in the drawing.
 * @param {module:svgcanvas.SvgCanvas} canvas
 * @param {Element} parent
 * @param {'title'|'desc'} tag
 * @param {string} value
 * @param {string} command
 * @returns {void}
 */
const setMetadataText = (canvas, parent, tag, value, command) => {
  const {
    InsertElementCommand, RemoveElementCommand,
    ChangeElementCommand, BatchCommand
  } = canvas.history
  const content = canvas.getSvgContent()
  const node = parent.querySelector(`:scope > ${tag}`)
  const previous = node?.textContent ?? ''
  if (previous === value && (!node || value || node.firstElementChild)) return

  const batch = new BatchCommand(command)
  if (!node) {
    const created = canvas.getDOMDocument().createElementNS(NS.SVG, tag)
    created.textContent = value
    const title = tag === 'desc' && parent.querySelector(':scope > title')
    parent.insertBefore(created, title ? title.nextSibling : parent.firstChild)
    batch.addSubCommand(new InsertElementCommand(created))
  } else if (value && !node.firstElementChild) {
    node.textContent = value
    batch.addSubCommand(new ChangeElementCommand(node, { '#text': previous }))
  } else {
    const { nextSibling } = node
    node.remove()
    batch.addSubCommand(new RemoveElementCommand(node, nextSibling, parent))
    if (value) {
      // Keep the original subtree for undo when replacing formatted metadata.
      const replacement = node.cloneNode(false)
      replacement.textContent = value
      parent.insertBefore(replacement, nextSibling)
      batch.addSubCommand(new InsertElementCommand(replacement))
    }
    // The replacement keeps its own ID, but loses any IDs inside the old label.
    removeLabelReferences(content, [node], batch)
  }
  canvas.addCommandToHistory(batch)
}

/**
* Changes the document's dimensions to the given size.
* @function module:elem-get-set.SvgCanvas#setResolution
* @param {Float|"fit"} x - Number with the width of the new dimensions in user units.
* Can also be the string "fit" to indicate "fit to content".
* @param {Float} y - Number with the height of the new dimensions in user units.
* @fires module:elem-get-set.SvgCanvas#event:changed
* @returns {boolean} Indicates if resolution change was successful.
* Fitting fails if there is no content or it would move locked artwork.
*/
const createSetResolution = canvas => (x, y) => {
  const { ChangeElementCommand, BatchCommand } = canvas.history
  const { w, h, zoom } = canvas.getResolution()
  const origin = canvas.getPageOrigin()
  const batchCmd = new BatchCommand(x === 'fit' ? 'Fit Canvas to Content' : 'Change Image Dimensions')

  if (x === 'fit') {
    const elements = canvas.getVisibleElements()
    // Layer bounds include CSS transforms that the SVG attributes omit.
    const transforms = new Map()
    const targets = elements.map(el => {
      const mixed = el.localName === 'text' && el.querySelector('textPath') && el.querySelector('tspan[x][y]')
      if (!mixed && !el.matches('g, a, switch')) return el
      const css = getComputedStyle(el).transform
      if (!css || css === 'none') return el
      transforms.set(el, css)
      return el.parentElement.matches('g.layer') ? el.parentElement : el
    })
    // Several transformed groups may share one layer. Measure it once.
    const bounds = [...new Set(targets)]
    const bbox = canvas.getStrokedBBox(bounds)
    if (!bbox || !Number.isFinite(bbox.width) || !Number.isFinite(bbox.height)) return false

    // Round outward so even a subpixel shape fits on a drawable page.
    x = Math.max(1, Math.ceil(bbox.width))
    y = Math.max(1, Math.ceil(bbox.height))
    const dx = origin.x - bbox.x
    const dy = origin.y - bbox.y
    if (dx || dy) {
      // Selection skips locked objects. Moving only the rest would misalign
      // the drawing and could crop the reference out of the resized page.
      const drawing = canvas.getCurrentDrawing?.()
      if (elements.some(element => drawing?.isInLockedLayer?.(element))) return false
      canvas.selectOnly(elements)
      // A use or text on a path follows its source. Subtract the part
      // supplied by that source, in the instance's coordinate system.
      // Array distances are in drawing units, scalar distances in pixels.
      const selected = canvas.getSelectedElements()
      const moving = new Set(selected.filter(Boolean))
      const xs = selected.map(() => dx)
      const ys = selected.map(() => dy)
      const root = canvas.getSvgContent()
      const sourceMoves = link => {
        const id = getLocalHrefId(getHref(link))
        // Moving an ancestor leaves the referenced geometry unchanged.
        return id && moving.has(root.getElementById(id))
      }
      const spansToMove = new Set()
      const followsSource = element => {
        if (element?.localName === 'use') return sourceMoves(element)
        if (element?.localName !== 'text' || !element.querySelector('textPath')) return false
        // Only compensate a mixed label if every free run has its own position.
        const spans = []
        let linked = false
        for (const node of getTextNodes(element)) {
          const parent = node.parentElement
          const space = !node.data.trim()
          if ((space && !keepsSpaces(node)) || parent.closest('metadata')) continue
          const path = parent.closest('textPath')
          if (path) {
            if (path.hasAttribute('path') || !sourceMoves(path)) return false
            linked = true
          } else {
            // Inline styling can wrap the word inside its positioned span.
            let span = parent.closest('tspan[x], tspan[y]')
            if (!span && space) {
              // Unpositioned spaces follow the previous run. Leading
              // spaces instead use the label's own starting position.
              if (linked || spans.length) continue
              span = element
            }
            while (span && !(span.x.baseVal.length && span.y.baseVal.length)) {
              if (span === element) return false
              spans.push(span)
              span = span.parentElement.closest('tspan[x], tspan[y]')
            }
            if (!span) return false
            spans.push(span)
          }
        }
        if (linked) spans.forEach(span => spansToMove.add(span))
        return linked
      }
      // A stylesheet can override the SVG transform. If the attribute had
      // no effect, apply the same translation to the winning style instead.
      const correctStyle = (element, matrix) => {
        const style = element.getAttribute('style')
        element.style.setProperty('transform', matrix.toString(), 'important')
        batchCmd.addSubCommand(new ChangeElementCommand(element, { style }))
      }
      const styled = []
      let shared = false
      selected.forEach((el, i) => {
        if (!followsSource(el)) {
          // The whole element has to move with the rest. CSS can override that move.
          const transform = transforms.get(el)
          if (transform) styled.push({ el, transform, matrix: new DOMMatrix(transform), i })
          return
        }
        shared = true
        const transform = getComputedStyle(el).transform
        const matrix = transform && transform !== 'none' ? new DOMMatrix(transform) : new DOMMatrix()
        xs[i] -= matrix.a * dx + matrix.c * dy
        ys[i] -= matrix.b * dx + matrix.d * dy
        if (el.localName === 'text' && (xs[i] || ys[i])) styled.push({ el, transform, matrix, i })
      })
      const cmd = shared
        ? canvas.moveSelectedElements(xs, ys, false, undefined, true)
        : canvas.moveSelectedElements(dx * zoom, dy * zoom, false, undefined, true)
      if (cmd) batchCmd.addSubCommand(cmd)
      for (const { el, transform, matrix, i } of styled) {
        if (getComputedStyle(el).transform === transform) {
          matrix.e += xs[i]
          matrix.f += ys[i]
          correctStyle(el, matrix)
        }
      }
      // A nested instance already moved with its group. Cancel the extra
      // shift from its source before the instance's own scale or rotation.
      for (const group of moving) {
        if (!group.matches('g, a, switch')) continue
        for (const instance of group.querySelectorAll('use, text')) {
          if (instance.namespaceURI !== NS.SVG || instance.closest('defs, symbol, clipPath, mask, marker, pattern')) continue
          if (!followsSource(instance)) continue
          const transform = instance.getAttribute('transform')
          const before = instance.localName === 'text' && instance.getCTM()
          const correction = `translate(${-dx} ${-dy})`
          instance.setAttribute('transform', transform ? `${transform} ${correction}` : correction)
          const after = before && instance.getCTM()
          if (after && before.e === after.e && before.f === after.f) {
            if (transform === null) instance.removeAttribute('transform')
            else instance.setAttribute('transform', transform)
            const css = getComputedStyle(instance).transform
            const matrix = css === 'none' ? new DOMMatrix() : new DOMMatrix(css)
            correctStyle(instance, matrix.translate(-dx, -dy))
          } else {
            batchCmd.addSubCommand(new ChangeElementCommand(instance, { transform }))
          }
        }
      }
      // Match the path's local shift once per span. The label's transform
      // is already accounted for above. Keep units relative to the new page.
      const shift = (list, delta, size) => {
        for (const length of list) {
          const value = length.value + delta
          if (length.unitType === SVGLength.SVG_LENGTHTYPE_PERCENTAGE) {
            length.valueInSpecifiedUnits = value * 100 / size
          } else {
            length.value = value
          }
        }
      }
      for (const span of spansToMove) {
        const before = { x: span.getAttribute('x'), y: span.getAttribute('y') }
        shift(span.x.baseVal, dx, x)
        shift(span.y.baseVal, dy, y)
        batchCmd.addSubCommand(new ChangeElementCommand(span, before))
      }
    }
    canvas.clearSelection()
  }

  const newW = convertToNum('width', x, canvas)
  const newH = convertToNum('height', y, canvas)
  if (!Number.isFinite(newW) || !Number.isFinite(newH) || newW <= 0 || newH <= 0) return false
  const svgContent = canvas.getSvgContent()
  const resized = newW !== w || newH !== h
  if (resized) {
    const oldViewBox = svgContent.getAttribute('viewBox')
    canvas.contentW = newW
    canvas.contentH = newH
    svgContent.setAttribute('viewBox', [origin.x, origin.y, newW, newH].join(' '))

    // Record document units in history. Only the displayed size includes zoom.
    svgContent.setAttribute('width', newW)
    svgContent.setAttribute('height', newH)
    batchCmd.addSubCommand(new ChangeElementCommand(svgContent, { width: w, height: h, viewBox: oldViewBox }))
    if (zoom !== 1) {
      svgContent.setAttribute('width', newW * zoom)
      svgContent.setAttribute('height', newH * zoom)
    }
  }

  // Fitting can move the drawing without changing the page size.
  if (!batchCmd.isEmpty()) canvas.addCommandToHistory(batchCmd)
  if (resized) canvas.call('changed', [svgContent])
  return true
}

/**
* Returns the editor's namespace URL, optionally adding it to the root element.
* @function module:elem-get-set.SvgCanvas#getEditorNS
* @param {boolean} [add] - Indicates whether or not to add the namespace value
* @returns {string} The editor's namespace URL
*/
const getEditorNSMethod = (add) => {
  if (add) {
    svgCanvas.getSvgContent().setAttribute('xmlns:se', NS.SE)
  }
  return NS.SE
}

/**
 * @typedef {PlainObject} module:elem-get-set.ZoomAndBBox
 * @property {Float} zoom
 * @property {module:utilities.BBoxObject} bbox
 */
/**
* Sets the zoom level on the canvas-side based on the given value.
* @function module:elem-get-set.SvgCanvas#setBBoxZoom
* @param {"selection"|"canvas"|"content"|"layer"|module:SVGEditor.BBoxObjectWithFactor} val - Bounding box object to zoom to or string indicating zoom option. Note: the object value type is defined in `svg-editor.js`
* @param {Integer} editorW - The editor's workarea box's width
* @param {Integer} editorH - The editor's workarea box's height
* @returns {module:elem-get-set.ZoomAndBBox|void}
*/
const setBBoxZoomMethod = (val, editorW, editorH) => {
  const zoom = svgCanvas.getZoom()
  const selectedElements = svgCanvas.getSelectedElements()
  let spacer = 0.85
  let elements
  let bb
  let measure = level => getStrokedBBoxDefaultVisible(elements, svgCanvas, level)
  const calcZoom = (bb) => {
    if (!bb) { return undefined }
    if (!Number.isFinite(editorW) || !Number.isFinite(editorH) || editorW <= 0 || editorH <= 0) {
      return undefined
    }
    if (!Number.isFinite(bb.width) || !Number.isFinite(bb.height) || bb.width <= 0 || bb.height <= 0) {
      return undefined
    }
    // The zoom field shows tenths of a percent. Round down so the drawing fits.
    const steps = 1000
    const width = editorW * spacer * steps
    const height = editorH * spacer * steps
    const fitSteps = box => Math.floor(Math.min(width / box.width, height / box.height))
    // When even the minimum clips, show as much as the editor permits.
    let zoom = Math.max(1, fitSteps(bb)) / steps
    // Fixed outlines occupy the same pixels at every zoom. Find the largest
    // fitting zoom without changing the live view on each step.
    const fixed = node => getComputedStyle(node).vectorEffect === 'non-scaling-stroke'
    if (elements?.some(el => fixed(el) || Array.from(el.querySelectorAll('*')).some(fixed))) {
      const geometry = measure(Infinity)
      let max = fitSteps(geometry)
      if (!Number.isSafeInteger(max)) return undefined
      let min = 0
      while (min < max) {
        const step = min + Math.ceil((max - min) / 2)
        const bounds = measure(step / steps)
        if (bounds.width * step <= width && bounds.height * step <= height) min = step
        else max = step - 1
      }
      zoom = Math.max(1, min) / steps
      bb = measure(zoom)
    }
    if (!Number.isFinite(zoom) || zoom <= 0) return undefined
    svgCanvas.setZoom(zoom)
    return { zoom, bbox: bb }
  }

  if (val && typeof val === 'object') {
    bb = val
    if (bb.width === 0 || bb.height === 0) {
      let newzoom = zoom
      if (Number.isFinite(bb.zoom) && bb.zoom > 0) {
        newzoom = bb.zoom
      } else if (Number.isFinite(bb.factor) && bb.factor > 0) {
        newzoom = zoom * bb.factor
      }
      if (Number.isFinite(newzoom) && newzoom > 0) {
        svgCanvas.setZoom(newzoom)
      }
      return { zoom: newzoom, bbox: bb }
    }
    return calcZoom(bb)
  }

  switch (val) {
    case 'selection': {
      if (!selectedElements[0]) { return undefined }
      elements = selectedElements.filter(Boolean)
      // The editor centres on page coordinates, even inside a transformed
      // group. Measure every trial zoom in the same coordinate system.
      const layer = svgCanvas.getCurrentDrawing().getCurrentLayer()
      const inverse = screenToPage(layer)
      measure = level => getPageBounds(elements, level, inverse, svgCanvas.pathActions)
      break
    } case 'canvas': {
      const res = svgCanvas.getResolution()
      spacer = 0.95
      bb = { width: res.w, height: res.h, ...svgCanvas.getPageOrigin() }
      break
    } case 'content':
      elements = getVisibleElements()
      break
    case 'layer':
      elements = [svgCanvas.getCurrentDrawing().getCurrentLayer()]
      break
    default:
      return undefined
  }
  return calcZoom(elements ? measure(zoom) : bb)
}

/**
* Sets the zoom to the given level.
* @function module:elem-get-set.SvgCanvas#setZoom
* @param {Float} zoomLevel - Float indicating the zoom level to change to
* @fires module:elem-get-set.SvgCanvas#event:ext_zoomChanged
* @returns {void}
*/
const setZoomMethod = (zoomLevel) => {
  if (!Number.isFinite(zoomLevel) || zoomLevel <= 0) {
    return
  }
  const selectedElements = svgCanvas.getSelectedElements()
  const res = svgCanvas.getResolution()
  const w = res.w / zoomLevel
  const h = res.h / zoomLevel
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return
  }
  const origin = svgCanvas.getPageOrigin()
  svgCanvas.getSvgContent().setAttribute('viewBox', `${origin.x} ${origin.y} ${w} ${h}`)
  svgCanvas.setZoom(zoomLevel)
  selectedElements.forEach((elem) => {
    if (!elem) { return }
    const selector = svgCanvas.selectorManager.requestSelector(elem)
    selector && selector.resize()
  })
  svgCanvas.pathActions.zoomChange()
  svgCanvas.runExtensions('zoomChanged', zoomLevel)
}

/**
* Change the current stroke/fill color/gradient value.
* @function module:elem-get-set.SvgCanvas#setColor
* @param {string} type - String indicating fill or stroke
* @param {string} val - The value to set the stroke attribute to
* @param {boolean} preventUndo - Boolean indicating whether or not svgCanvas should be an undoable option
* @fires module:elem-get-set.SvgCanvas#event:changed
* @returns {void}
*/
const setColorMethod = (type, val, preventUndo) => applyColor(type, val, preventUndo)

const applyColor = (type, val, preventUndo, opacity) => {
  const selectedElements = svgCanvas.getSelectedElements()
  svgCanvas.setCurShape(type, val)
  svgCanvas.setCurProperties(`${type}_paint`, { type: 'solidColor' })
  const elems = []
  /**
*
* @param {Element} e
* @returns {void}
*/
  const addNonG = (e) => {
    if (e.nodeName !== 'g') {
      elems.push(e)
    }
  }
  let i = selectedElements.length
  while (i--) {
    const elem = selectedElements[i]
    if (elem) {
      if (elem.tagName === 'g') {
        walkTree(elem, addNonG)
      } else if (type === 'fill') {
        if (elem.tagName !== 'polyline' && elem.tagName !== 'line') {
          elems.push(elem)
        }
      } else {
        elems.push(elem)
      }
    }
  }
  // A converted line can have an inline stroke that overrides a polyline
  // rule. Update it along with the presentation attribute in one undo step.
  const overrides = type === 'stroke'
    ? elems.filter(el => el.localName === 'polyline' && el.style.stroke)
    : []
  const setOverrides = () => {
    for (const el of overrides) el.style.setProperty('stroke', val, el.style.getPropertyPriority('stroke'))
  }
  if (preventUndo) {
    setOverrides()
    return svgCanvas.changeSelectedAttributeNoUndo(type, val, elems)
  }
  if (opacity !== undefined || overrides.length) {
    // A group gets the opacity, but its children get the color. Keep both
    // changes open until Firefox has finished replacing any rotated text.
    const { undoMgr } = svgCanvas
    undoMgr.beginUndoableChange(type, elems)
    if (overrides.length) {
      undoMgr.beginUndoableChange('style', overrides)
      setOverrides()
    }
    if (opacity !== undefined) {
      undoMgr.beginUndoableChange(`${type}-opacity`, selectedElements)
      svgCanvas.setPaintOpacity(type, opacity, true)
    }
    svgCanvas.changeSelectedAttributeNoUndo(type, val, elems)
    const alpha = opacity !== undefined && undoMgr.finishUndoableChange()
    const style = overrides.length && undoMgr.finishUndoableChange()
    const color = undoMgr.finishUndoableChange()
    if (alpha && !alpha.isEmpty()) color.addSubCommand(alpha)
    if (style && !style.isEmpty()) color.addSubCommand(style)
    if (!color.isEmpty()) svgCanvas.addCommandToHistory(color)
  } else if (elems.length) {
    svgCanvas.changeSelectedAttribute(type, val, elems)
  }
  if (elems.length) svgCanvas.call('changed', elems)
}

/**
* Apply the current gradient to selected element's fill or stroke.
* @function module:elem-get-set.SvgCanvas#setGradient
* @param {"fill"|"stroke"} type - String indicating "fill" or "stroke" to apply to an element
* @returns {void}
*/
const setGradientMethod = (type) => applyGradient(type)

const applyGradient = (type, opacity) => {
  if (!svgCanvas.getCurProperties(`${type}_paint`) ||
    svgCanvas.getCurProperties(`${type}_paint`).type === 'solidColor') { return }
  const canvas = svgCanvas
  let grad = canvas[type + 'Grad']
  if (!grad) { return }
  // find out if there is a duplicate gradient already in the defs
  const duplicateGrad = findDuplicateGradient(grad)
  const defs = findDefs()
  // no duplicate found, so import gradient into defs
  if (!duplicateGrad) {
    // const origGrad = grad;
    grad = svgCanvas.getDOMDocument().importNode(grad, true)
    defs.append(grad)
    // get next id and set it on the grad
    grad.id = svgCanvas.getNextId()
  } else { // use existing gradient
    grad = duplicateGrad
  }
  applyColor(type, `url(#${grad.id})`, false, opacity)
}

const gradientDefaults = {
  linearGradient: { x1: '0%', y1: '0%', x2: '100%', y2: '0%' },
  radialGradient: { r: '50%', cx: '50%', cy: '50%', fx: 'cx', fy: 'cy', fr: '0%' }
}

/**
* The coordinates a gradient paints with, so that `0.5`, `.5`, `50%` and a missing `cx` compare as equal.
* @function module:svgcanvas~getGradientCoordinates
* @param {SVGGradientElement} grad
* @returns {Array<number|string|null>} `null` for a coordinate that comes from the linked gradient
*/
const getGradientCoordinates = (grad) => {
  const defaults = gradientDefaults[grad.tagName]
  const units = grad.getAttribute('gradientUnits')
  // A linked gradient can bring its own units
  const inBox = units ? units !== 'userSpaceOnUse' : !getHref(grad)
  const getCoordinate = (attr) => {
    let value = grad.getAttribute(attr)?.trim()
    if (!value) {
      if (getHref(grad)) return null
      // The focal point defaults to the center
      if (defaults[attr] in defaults) return getCoordinate(defaults[attr])
      value = defaults[attr]
    }
    const percentage = value.endsWith('%')
    const number = Number(percentage ? value.slice(0, -1) : value)
    if (Number.isNaN(number)) return value
    if (!percentage) return number
    // In user space, a percentage depends on the size of the drawing
    return inBox ? Number((number / 100).toFixed(10)) : `${number}%`
  }
  return Object.keys(defaults).map(getCoordinate)
}

// The picker can supply a detached gradient. Compare the authored styles
// and classes on both the gradient and its stops, since computed values
// on the detached copy do not include rules from the drawing.
const sameGradientStyle = (a, b, styles) => {
  if (['class', 'style', 'color'].some(name => a.getAttribute(name) !== b.getAttribute(name))) return false
  if (a.id === b.id || !styles.length) return true

  // Reuse the selector parser so escaped IDs and [id="..."] count, but
  // colors in declarations do not. Only probe the text, never edit the sheet.
  const ids = new Map()
  for (const id of [a.id, b.id]) {
    if (id) ids.set(id, id + '-copy')
  }
  return !styles.some(css => remapStyleSelectors(css, ids, null) !== css)
}

/**
* Check if exact gradient already exists.
* @function module:svgcanvas~findDuplicateGradient
* @param {SVGGradientElement} grad - The gradient DOM element to compare to others
* @returns {SVGGradientElement} The existing gradient if found, `null` if not
*/
const findDuplicateGradient = (grad) => {
  if (!grad) {
    return null
  }
  if (!['linearGradient', 'radialGradient'].includes(grad.tagName)) {
    return null
  }
  const defs = findDefs()
  const existingGrads = defs.querySelectorAll('linearGradient, radialGradient')
  const styles = Array.from(svgCanvas.getSvgContent().querySelectorAll('style'), el => el.textContent)
  let i = existingGrads.length
  const coordinates = getGradientCoordinates(grad)
  while (i--) {
    const og = existingGrads[i]
    if (og.tagName !== grad.tagName || !sameGradientStyle(og, grad, styles)) {
      continue
    }
    const ogCoordinates = getGradientCoordinates(og)
    if (coordinates.some((value, k) => value !== ogCoordinates[k])) {
      continue
    }

    // The same coordinates paint differently under another transform, unit or spread
    const sharedAttrs = { gradientTransform: '', gradientUnits: 'objectBoundingBox', spreadMethod: 'pad', 'color-interpolation': 'sRGB' }
    if (getHref(grad) !== getHref(og) || Object.entries(sharedAttrs).some(([attr, initial]) => (
      (grad.getAttribute(attr) || initial) !== (og.getAttribute(attr) || initial)
    ))) {
      continue
    }

    // else could be a duplicate, iterate through stops
    const stops = grad.getElementsByTagNameNS(NS.SVG, 'stop')
    const ostops = og.getElementsByTagNameNS(NS.SVG, 'stop')

    if (stops.length !== ostops.length) {
      continue
    }

    let j = stops.length
    while (j--) {
      const stop = stops[j]
      const ostop = ostops[j]

      if (!sameGradientStyle(stop, ostop, styles) ||
        stop.getAttribute('offset') !== ostop.getAttribute('offset') ||
        stop.getAttribute('stop-opacity') !== ostop.getAttribute('stop-opacity') ||
        stop.getAttribute('stop-color') !== ostop.getAttribute('stop-color')) {
        break
      }
    }

    if (j === -1) {
      return og
    }
  } // for each gradient in defs

  return null
}

/**
* Set a color/gradient to a fill/stroke.
* @function module:elem-get-set.SvgCanvas#setPaint
* @param {"fill"|"stroke"} type - String with "fill" or "stroke"
* @param {} paint - The paint object to apply
* @returns {void}
*/
const setPaintMethod = (type, paint) => {
  // make a copy
  const p = new Paint(paint)
  const opacity = p.alpha / 100

  // now set the current paint object
  svgCanvas.setCurProperties(`${type}_paint`, p)
  switch (p.type) {
    case 'solidColor':
      applyColor(type, p.solidColor !== 'none' ? `#${p.solidColor}` : 'none', false, opacity)
      break
    case 'linearGradient':
    case 'radialGradient':
      svgCanvas.setCanvas(type + 'Grad', p[p.type])
      applyGradient(type, opacity)
      break
    default:
      svgCanvas.setPaintOpacity(type, opacity)
  }
}

/**
* Sets the stroke width for the current selected elements.
* A zero width is changed to 1 for lines, two point polylines and single
* straight segment paths, whose fill paints nothing, and for polylines and
* open paths without a fill, which it would hide.
* Other selected shapes keep it.
* @function module:elem-get-set.SvgCanvas#setStrokeWidth
* @param {Float} val - A Float indicating the new stroke width value
* @fires module:elem-get-set.SvgCanvas#event:changed
* @returns {void}
*/
const setStrokeWidthMethod = (val) => {
  const selectedElements = svgCanvas.getSelectedElements()
  const elems = []
  /**
*
* @param {Element} e
* @returns {void}
*/
  const addNonG = (e) => {
    if (e.nodeName !== 'g') {
      elems.push(e)
    }
  }
  let i = selectedElements.length
  while (i--) {
    const elem = selectedElements[i]
    if (elem) {
      if (elem.tagName === 'g') {
        walkTree(elem, addNonG)
      } else {
        elems.push(elem)
      }
    }
  }

  const isZero = isZeroStrokeWidth(val)
  // The fill can come from the attribute, the style, a style sheet, an
  // ancestor, or the SVG default. Only the computed style covers all of
  // them. The wireframe view forces fill none on every shape, so lift its
  // class while reading, as the drawn style helpers do.
  const computedFill = (e) => {
    const wireframe = e.closest?.('#workarea.wireframe')
    wireframe?.classList.remove('wireframe')
    try {
      return window.getComputedStyle(e).fill || e.getAttribute('fill') || 'black'
    } finally {
      wireframe?.classList.add('wireframe')
    }
  }
  // A fill paints nothing on a straight segment, so it cannot keep the
  // shape visible the way a filled triangle does. Only the single segment
  // forms are read here, with no general area detection.
  const geometryTokens = value => {
    const tokens = (value || '').match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || []
    return (value || '').replace(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?|[\s,]/g, '')
      ? null
      : tokens
  }
  const isNumber = token => token !== undefined && !/^[a-zA-Z]$/.test(token)
  const isTwoPointPolyline = e => {
    const tokens = geometryTokens(e.getAttribute('points'))
    return tokens !== null && tokens.length > 0 && tokens.length <= 4 &&
      tokens.length % 2 === 0 && tokens.every(isNumber)
  }
  const isSingleStraightSegment = data => {
    const tokens = geometryTokens(data)
    if (!tokens || !/^[mM]$/.test(tokens[0] || '') ||
      !isNumber(tokens[1]) || !isNumber(tokens[2])) return false
    const rest = tokens.slice(3)
    const closed = /^[zZ]$/.test(rest.at(-1) || '')
    const body = closed ? rest.slice(0, -1) : rest
    if (body.length === 2 && body.every(isNumber)) return true
    if (/^[lL]$/.test(body[0] || '')) {
      return body.length === 3 && body.slice(1).every(isNumber)
    }
    if (/^[hHvV]$/.test(body[0] || '')) {
      return body.length === 2 && isNumber(body[1])
    }
    return false
  }
  const isStrokeOnly = e => {
    if (e.nodeName === 'line') return true
    if (e.nodeName === 'polyline') {
      return isTwoPointPolyline(e) || computedFill(e) === 'none'
    }
    if (e.nodeName !== 'path') return false
    // Prefer the rendered path when CSS supplies geometry.
    const computed = window.getComputedStyle(e).getPropertyValue('d')
    if (computed === 'none') return false
    const data = computed.startsWith('path("')
      ? computed.slice(6, -2).replace(cssEscape, decodeEscape)
      : e.getAttribute('d') || ''
    if (isSingleStraightSegment(data)) return true
    if (computedFill(e) !== 'none') return false
    let open = false
    for (const command of data.match(/[mMzZ]/g) || []) {
      if (command.toLowerCase() === 'm') {
        if (open) return true
        open = true
      } else {
        open = false
      }
    }
    return open
  }
  const lines = isZero ? elems.filter(isStrokeOnly) : []
  const others = elems.filter(e => !lines.includes(e))
  // The width for what comes next: widened when a line tool is active or when
  // only lines are selected, ignoring the text that describes a group.
  const onlyLines = lines.length > 0 &&
    others.every(e => ['title', 'desc', 'metadata'].includes(e.nodeName))
  const lineTool = ['line', 'path', 'fhpath', 'connector'].includes(svgCanvas.getMode())
  // With a text selected, the current properties are the text style, and a
  // widened zero stored there would outline the next text. The shape style
  // is widened when drawing starts instead.
  const textStyleCurrent = svgCanvas.curProperties === svgCanvas.curText
  svgCanvas.setCurProperties('stroke_width',
    isZero && (lineTool || onlyLines) && !textStyleCurrent ? 1 : val)

  if (!elems.length) return
  if (!lines.length) {
    svgCanvas.changeSelectedAttribute('stroke-width', val, elems)
  } else {
    // Two widths, still one step to undo
    const batchCmd = new BatchCommand('Change stroke-width')
    for (const [width, group] of [[1, lines], [val, others]]) {
      if (!group.length) continue
      svgCanvas.undoMgr.beginUndoableChange('stroke-width', group)
      svgCanvas.changeSelectedAttributeNoUndo('stroke-width', width, group)
      const cmd = svgCanvas.undoMgr.finishUndoableChange()
      if (!cmd.isEmpty()) batchCmd.addSubCommand(cmd)
    }
    if (!batchCmd.isEmpty()) svgCanvas.addCommandToHistory(batchCmd)
  }
  svgCanvas.call('changed', selectedElements)
}

/**
* Set the given stroke-related attribute the given value for selected elements.
* @function module:elem-get-set.SvgCanvas#setStrokeAttr
* @param {string} attr - String with the attribute name
* @param {string|Float} val - String or number with the attribute value
* @fires module:elem-get-set.SvgCanvas#event:changed
* @returns {void}
*/
const setStrokeAttrMethod = (attr, val) => {
  const selectedElements = svgCanvas.getSelectedElements()
  svgCanvas.setCurShape(attr.replace('-', '_'), val)
  const elems = []

  let i = selectedElements.length
  while (i--) {
    const elem = selectedElements[i]
    if (elem) {
      if (elem.tagName === 'g') {
        walkTree(elem, (e) => { if (e.nodeName !== 'g') { elems.push(e) } })
      } else {
        elems.push(elem)
      }
    }
  }
  if (!elems.length) return
  if (!['stroke-linecap', 'stroke-linejoin', 'stroke-dasharray'].includes(attr) || !val) {
    svgCanvas.changeSelectedAttribute(attr, val, elems)
  } else {
    const { undoMgr } = svgCanvas
    undoMgr.beginUndoableChange(attr, elems)
    svgCanvas.changeSelectedAttributeNoUndo(attr, val, elems)
    const command = undoMgr.finishUndoableChange()
    // A wireframe suppresses dashes even when the artwork has them.
    const wireframe = elems[0].closest('#workarea.wireframe')
    wireframe?.classList.remove('wireframe')
    try {
      // Computed dash lengths are in px and separated by commas.
      const normalize = value => value.trim().replace(/(\d)px\b/g, '$1').replace(/[,\s]+/g, ',')
      const expected = normalize(String(val))
      const overridden = elem => normalize(getComputedStyle(elem).getPropertyValue(attr)) !== expected
      const styled = elems.filter(overridden)
      if (styled.length) {
        undoMgr.beginUndoableChange('style', styled)
        for (const elem of styled) elem.style.setProperty(attr, val, elem.style.getPropertyPriority(attr))
        for (const elem of styled.filter(overridden)) elem.style.setProperty(attr, val, 'important')
        const styles = undoMgr.finishUndoableChange()
        if (!styles.isEmpty()) command.addSubCommand(styles)
      }
    } finally {
      wireframe?.classList.add('wireframe')
    }
    if (!command.isEmpty()) svgCanvas.addCommandToHistory(command)
  }
  svgCanvas.call('changed', selectedElements)
}

const getSelectedTextElements = (canvas) => {
  return canvas.getSelectedElements().filter(el => el?.tagName === 'text')
}

const getChangedTextElements = (textElements, attr, newValue) => {
  const normalizedValue = String(newValue)
  return textElements.filter((elem) => {
    const oldValue = attr === '#text' ? getTextValue(elem) : elem.getAttribute(attr)
    return (oldValue || '') !== normalizedValue || isFontToggleOverridden(elem, attr, newValue)
  })
}

const refreshEmptyTextCursor = (canvas, textElements) => {
  if (!textElements.some(el => el.textContent) && canvas.textActions.isEditing()) {
    canvas.textActions.setCursor()
  }
}

const applyTextStyle = (canvas, attr, value) => {
  const textElements = getSelectedTextElements(canvas)
  const changed = getChangedTextElements(textElements, attr, value)
  if (changed.length) canvas.changeSelectedAttribute(attr, value, changed)
  refreshEmptyTextCursor(canvas, textElements)
  if (changed.length) canvas.call('changed', changed)
}

/**
 * @param {Element} elem - A text element
 * @param {string} name - Name of the property, such as `font-weight`
 * @returns {string} The style of the text, which it can take from its group or a style sheet
 */
const getTextStyle = (elem, name) =>
  window.getComputedStyle(elem).getPropertyValue(name) || elem.getAttribute(name)

/**
 * Check if all selected text elements are in bold.
 * @function module:svgcanvas.SvgCanvas#getBold
 * @returns {boolean} `true` if all selected elements are bold, `false` otherwise.
 */
const createGetBold = canvas => () => {
  const textElements = getSelectedTextElements(canvas)
  return textElements.every(el => {
    const weight = getTextStyle(el, 'font-weight')
    return weight === 'bold' || Number(weight) >= 600
  })
}

/**
 * Make the selected element(s) bold or normal.
 * @function module:svgcanvas.SvgCanvas#setBold
 * @param {boolean} b - Indicates bold (`true`) or normal (`false`)
 * @returns {void}
 */
const createSetBold = canvas => (b) => {
  applyTextStyle(canvas, 'font-weight', b ? 'bold' : 'normal')
}

// Consume even unterminated comments and strings in one pass. Quoted
// parentheses must not change the nesting depth of function arguments.
const literal = /\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\])*(?:"|$)|'(?:\\[\s\S]|[^'\\])*(?:'|$)/
const word = '(?:[\\w-]|[^\\0-\\x7f]|' + cssEscape.source + ')+'
const decorationTokens = new RegExp([literal.source, '[()]', '(' + word + ')\\s*'].join('|'), 'gi')

const withoutDecoration = (decoration, value) => {
  let depth = 0
  return decoration.replace(decorationTokens, (token, name) => {
    if (token === '(') depth++
    if (token === ')') depth--
    if (depth || !name) return token
    return name.replace(cssEscape, decodeEscape).toLowerCase() === value.toLowerCase() ? '' : token
  })
}

const hasLine = (lines, value) => withoutDecoration(lines, value) !== lines

// A missing custom property invalidates the computed shorthand. Recover only
// explicit line keywords, never colors, styles or tokens inside var().
const authoredDecoration = elem => {
  if (elem.style.textDecorationLine) return ''
  if (elem.style.textDecoration) return elem.style.textDecoration
  let value = elem.getAttribute('text-decoration') || ''
  let important = false
  const visit = rules => {
    for (const rule of rules || []) {
      if (rule.media && !window.matchMedia(rule.media.mediaText).matches) continue
      if (rule.cssRules) visit(rule.cssRules)
      if (!rule.style || !rule.selectorText || !elem.matches(rule.selectorText)) continue
      const prop = rule.style.textDecoration ? 'text-decoration' : 'text-decoration-line'
      const priority = rule.style.getPropertyPriority(prop) === 'important'
      if (rule.style.getPropertyValue(prop) && (priority || !important)) {
        important = priority
        value = rule.style.textDecoration
      }
    }
  }
  for (const style of elem.ownerSVGElement?.querySelectorAll('style') || []) visit(style.sheet?.cssRules)
  return value
}

const decorationLines = elem => {
  const lines = getComputedStyle(elem).textDecorationLine
  if (lines !== 'none') return lines || elem.getAttribute('text-decoration') || ''
  const authored = authoredDecoration(elem)
  if (!/var\(/i.test(authored)) return lines
  return ['underline', 'overline', 'line-through'].filter(line => hasLine(authored, line)).join(' ') || lines
}

const createHasTextDecoration = canvas => value =>
  getSelectedTextElements(canvas).every(elem => hasLine(decorationLines(elem), value))

const createSetTextDecoration = (canvas, add) => value => {
  const { ChangeElementCommand, BatchCommand } = canvas.history
  const textElements = getSelectedTextElements(canvas)
  const batchCmd = new BatchCommand()
  const edit = lines => add
    ? (withoutDecoration(lines, 'none').trim() + ' ' + value).trim()
    : withoutDecoration(lines, value).trim()

  for (const elem of textElements) {
    const lines = decorationLines(elem)
    if (hasLine(lines, value) === add) continue
    const oldValue = elem.getAttribute('text-decoration') || ''
    if (hasLine(oldValue, value) !== add) {
      canvas.changeSelectedAttributeNoUndo('text-decoration', edit(oldValue), [elem])
      batchCmd.addSubCommand(new ChangeElementCommand(elem, { 'text-decoration': oldValue }))
    }
    // When a rule wins, change only the lines. The shorthand also sets color and style.
    const next = edit(lines) || 'none'
    // Import can convert an inline shorthand into a presentation attribute.
    // Removing one line may leave the others invalidated by an unresolved var().
    const remainingHidden = next !== 'none' && getComputedStyle(elem).textDecorationLine === 'none'
    if (remainingHidden || hasLine(decorationLines(elem), value) !== add) {
      const style = elem.getAttribute('style')
      const property = 'text-decoration-line'
      const priority = elem.style.getPropertyPriority(property)
      elem.style.removeProperty(property)
      elem.style.setProperty(property, next, priority)
      if (hasLine(decorationLines(elem), value) !== add) elem.style.setProperty(property, next, 'important')
      batchCmd.addSubCommand(new ChangeElementCommand(elem, { style }))
    }
  }
  if (!batchCmd.isEmpty()) {
    canvas.undoMgr.addCommandToHistory(batchCmd)
    canvas.call('changed', textElements)
  }
  refreshEmptyTextCursor(canvas, textElements)
}

/**
 * Check if all selected elements have an italic font style.
 * @function module:svgcanvas.SvgCanvas#getItalic
 * @returns {boolean} `true` if all selected elements are in italics, `false` otherwise.
 */
const createGetItalic = canvas => () => {
  const textElements = getSelectedTextElements(canvas)
  return textElements.every(el => getTextStyle(el, 'font-style') === 'italic')
}

/**
 * Make the selected element(s) italic or normal.
 * @function module:svgcanvas.SvgCanvas#setItalic
 * @param {boolean} i - Indicates italic (`true`) or normal (`false`)
 * @returns {void}
 */
const createSetItalic = canvas => (i) => {
  applyTextStyle(canvas, 'font-style', i ? 'italic' : 'normal')
}

/**
 * @function module:svgcanvas.SvgCanvas#setTextAnchorMethod Set the new text anchor
 * @param {string} value - The text anchor value (start, middle or end)
 * @returns {void}
 */
const createSetTextAnchor = canvas => (value) => {
  applyTextStyle(canvas, 'text-anchor', value)
}

/**
 * @function module:svgcanvas.SvgCanvas#setLetterSpacingMethod Set the new letter spacing
 * @param {string} value - The letter spacing value
 * @returns {void}
 */
const createSetLetterSpacing = canvas => (value) => {
  applyTextStyle(canvas, 'letter-spacing', value)
}

/**
 * @function module:svgcanvas.SvgCanvas#setWordSpacingMethod Set the new word spacing
 * @param {string} value - The word spacing value
 * @returns {void}
 */
const createSetWordSpacing = canvas => (value) => {
  applyTextStyle(canvas, 'word-spacing', value)
}

/**
 * @function module:svgcanvas.SvgCanvas#setTextLengthMethod Set the new text length
 * @param {string} value - The text length value
 * @returns {void}
 */
const createSetTextLength = canvas => (value) => {
  applyTextStyle(canvas, 'textLength', value)
}

/**
 * @function module:svgcanvas.SvgCanvas#setLengthAdjustMethod Set the new length adjust
 * @param {string} value - The length adjust value
 * @returns {void}
 */
const createSetLengthAdjust = canvas => (value) => {
  applyTextStyle(canvas, 'lengthAdjust', value)
}

/**
* @function module:svgcanvas.SvgCanvas#getFontFamily
* @returns {string} The current font family
*/
const createGetFontFamily = canvas => () => {
  return canvas.getCurText('font_family')
}

/**
* Set the new font family.
* @function module:svgcanvas.SvgCanvas#setFontFamily
* @param {string} val - String with the new font family
* @returns {void}
*/
const createSetFontFamily = canvas => (val) => {
  canvas.setCurText('font_family', val)
  applyTextStyle(canvas, 'font-family', val)
}

/**
* Set the new font color.
* @function module:svgcanvas.SvgCanvas#setFontColor
* @param {string} val - String with the new font color
* @returns {void}
*/
const createSetFontColor = canvas => (val) => {
  canvas.setCurText('fill', val)
  applyTextStyle(canvas, 'fill', val)
}

/**
* @function module:svgcanvas.SvgCanvas#getFontColor
* @returns {string} The current font color
*/
const createGetFontColor = canvas => () => {
  return canvas.getCurText('fill')
}

/**
* @function module:svgcanvas.SvgCanvas#getFontSize
* @returns {Float} The current font size
*/
const createGetFontSize = canvas => () => {
  return canvas.getCurText('font_size')
}

/**
* Applies the given font size to the selected element.
* @function module:svgcanvas.SvgCanvas#setFontSize
* @param {Float} val - Float with the new font size
* @returns {void}
*/
const createSetFontSize = canvas => (val) => {
  canvas.setCurText('font_size', val)
  applyTextStyle(canvas, 'font-size', val)
}

/**
* @function module:svgcanvas.SvgCanvas#getText
* @returns {string} The current text of the selected element, with a line break between its lines
*/
const createGetText = canvas => () => {
  const selectedElements = canvas.getSelectedElements()
  const selected = selectedElements[0]
  return (selected) ? getTextValue(selected) : ''
}

/**
* Updates the text element with the given string.
* @function module:svgcanvas.SvgCanvas#setTextContent
* @param {string} val - String with the new text. A line break starts a new line
* @returns {void}
*/
const createSetTextContent = canvas => (val) => {
  if (canvas.textActions.isEditing()) {
    // TextActions records the whole edit (or the insertion) as one undo step.
    canvas.changeSelectedAttributeNoUndo('#text', val)
    canvas.textActions.init(val)
    canvas.textActions.setCursor()
  } else {
    canvas.changeSelectedAttribute('#text', val)
  }
}

const imageRequests = new WeakMap()

/**
* Sets the new image URL for the selected image element. Updates its size if
* a new URL is given.
* @function module:svgcanvas.SvgCanvas#setImageURL
* @param {string} val - String with the image URL/path
* @fires module:svgcanvas.SvgCanvas#event:changed
* @returns {void}
*/
const setImageURLMethod = (canvas, val) => {
  const { ChangeElementCommand, BatchCommand } = canvas.history
  const elem = canvas.getSelectedElements()[0]
  if (elem?.localName !== 'image') return

  const attrs = {
    width: elem.getAttribute('width'),
    height: elem.getAttribute('height')
  }
  const setsize = (!attrs.width || !attrs.height)

  const curHref = getHref(elem)
  const hrefChanged = curHref !== val

  // A repeated selection callback can ask for the same missing size.
  if (!hrefChanged && (!setsize || imageRequests.has(elem))) return
  imageRequests.get(elem)?.()

  const batchCmd = new BatchCommand('Change Image URL')
  if (hrefChanged) {
    setHref(elem, val)
    batchCmd.addSubCommand(new ChangeElementCommand(elem, { '#href': curHref }))
  }
  const finish = canvas.undoMgr.beginPendingBatch(batchCmd)

  // A resize followed by a resize back still takes precedence over the load.
  const cancel = () => complete()
  const observer = new MutationObserver(cancel)
  const complete = (change) => {
    if (imageRequests.get(elem) !== cancel) return false
    imageRequests.delete(elem)
    observer.disconnect()
    return finish(change)
  }
  imageRequests.set(elem, cancel)
  observer.observe(elem, { attributeFilter: ['width', 'height'] })
  if (hrefChanged) canvas.call('changed', [elem])

  const img = new Image()
  img.onerror = cancel
  img.onload = () => {
    if (observer.takeRecords().length || !canvas.getSvgContent().contains(elem)) return cancel()

    // If the edit was undone, keep the dimensions for Redo without changing the drawing.
    const size = new ChangeElementCommand(elem, attrs)
    size.newValues = { width: String(img.width), height: String(img.height) }
    if (!complete(size) || getHref(elem) !== val) return
    size.apply(null)
    if (canvas.getSelectedElements().includes(elem)) {
      canvas.selectorManager.requestSelector(elem)?.resize()
    }
    canvas.call('changed', [elem])
  }
  img.src = val
}

/**
* Sets the new link URL for the selected anchor element.
* @function module:svgcanvas.SvgCanvas#setLinkURL
* @param {string} val - String with the link URL/path
* @returns {void}
*/
const setLinkURLMethod = (val) => {
  const { ChangeElementCommand, BatchCommand } = svgCanvas.history
  const selectedElements = svgCanvas.getSelectedElements()
  let elem = selectedElements[0]
  if (!elem) { return }
  if (elem.tagName !== 'a') {
    // See if parent is an anchor
    const parentsA = getParents(elem.parentNode, 'a')
    if (parentsA?.length) {
      elem = parentsA[0]
    } else {
      return
    }
  }

  const curHref = getHref(elem)

  if (curHref === val) { return }

  const batchCmd = new BatchCommand('Change Link URL')

  setHref(elem, val)
  batchCmd.addSubCommand(new ChangeElementCommand(elem, {
    '#href': curHref
  }))

  svgCanvas.addCommandToHistory(batchCmd)
}

/**
* Sets the `rx` and `ry` values to the selected `rect` element
* to change its corner radius.
* @function module:svgcanvas.SvgCanvas#setRectRadius
* @param {string|Float} val - The new radius
* @fires module:svgcanvas.SvgCanvas#event:changed
* @returns {void}
*/
const setRectRadiusMethod = (val) => {
  const { ChangeElementCommand } = svgCanvas.history
  const selectedElements = svgCanvas.getSelectedElements()
  const selected = selectedElements[0]
  if (selected?.tagName !== 'rect') { return }

  const radius = Number(val)
  if (!Number.isFinite(radius) || radius < 0) {
    return
  }

  const oldRx = selected.getAttribute('rx')
  const oldRy = selected.getAttribute('ry')
  const currentRx = Number(oldRx)
  const currentRy = Number(oldRy)
  const hasCurrentRx = oldRx !== null && Number.isFinite(currentRx)
  const hasCurrentRy = oldRy !== null && Number.isFinite(currentRy)
  const already = (radius === 0 && oldRx === null && oldRy === null) ||
    (hasCurrentRx && hasCurrentRy && currentRx === radius && currentRy === radius)
  if (already) { return }

  selected.setAttribute('rx', radius)
  selected.setAttribute('ry', radius)
  svgCanvas.addCommandToHistory(new ChangeElementCommand(selected, { rx: oldRx, ry: oldRy }, 'Radius'))
  svgCanvas.call('changed', [selected])
}

/**
* Wraps the selected element(s) in an anchor element or converts group to one.
* @function module:svgcanvas.SvgCanvas#makeHyperlink
* @param {module:svgcanvas.SvgCanvas} canvas
* @param {string} url
* @returns {void}
*/
const makeHyperlinkMethod = (canvas, url) => {
  canvas.groupSelectedElements('a', url)
}

/**
* @function module:svgcanvas.SvgCanvas#removeHyperlink
* @returns {void}
*/
const removeHyperlinkMethod = () => {
  // A link around a single element is not selected itself, its content is
  const link = svgCanvas.getSelectedElements()[0]?.closest('a')
  if (link) svgCanvas.ungroupSelectedElement(link)
}

/**
* Group: Element manipulation.
*/

/**
* Sets the new segment type to the selected segment(s).
* @function module:svgcanvas.SvgCanvas#setSegType
* @param {Integer} newType - New segment type. See {@link https://www.w3.org/TR/SVG/paths.html#InterfaceSVGPathSeg} for list
* @returns {void}
*/
const setSegTypeMethod = (newType) => {
  svgCanvas.pathActions.setSegType(newType)
}

/**
* Set the background of the editor (NOT the actual document).
* @function module:svgcanvas.SvgCanvas#setBackground
* @param {string} color - String with fill color to apply
* @param {string} url - URL or path to image to use
* @returns {void}
*/
const createSetBackground = canvas => (color, url) => {
  const bg = canvas.getSvgRoot().querySelector(':scope > #canvasBackground')
  if (!bg) { return }
  const border = bg.querySelector('rect')
  if (!border) { return }
  let bgImg = bg.querySelector('#background_image')
  let bgPattern = bg.querySelector('#background_pattern')
  border.setAttribute('fill', color === 'chessboard' ? '#fff' : color)
  if (color === 'chessboard') {
    if (!bgPattern) {
      bgPattern = canvas.getDOMDocument().createElementNS(NS.SVG, 'foreignObject')
      canvas.assignAttributes(bgPattern, {
        id: 'background_pattern',
        width: '100%',
        height: '100%',
        preserveAspectRatio: 'xMinYMin',
        style: 'pointer-events:none'
      })
      const div = document.createElement('div')
      canvas.assignAttributes(div, {
        style: 'pointer-events:none;width:100%;height:100%;' +
          'background-image:url(data:image/gif;base64,' +
          'R0lGODlhEAAQAIAAAP///9bW1iH5BAAAAAAALAAAAAAQABAAAAIfjG+' +
          'gq4jM3IFLJgpswNly/XkcBpIiVaInlLJr9FZWAQA7);'
      })
      bgPattern.append(div)
      bg.append(bgPattern)
    }
  } else if (bgPattern) {
    bgPattern.remove()
  }
  if (url) {
    if (!bgImg) {
      bgImg = canvas.getDOMDocument().createElementNS(NS.SVG, 'image')
      canvas.assignAttributes(bgImg, {
        id: 'background_image',
        width: '100%',
        height: '100%',
        preserveAspectRatio: 'xMinYMin',
        style: 'pointer-events:none'
      })
    }
    setHref(bgImg, url)
    bg.append(bgImg)
  } else if (bgImg) {
    bgImg.remove()
  }
}
