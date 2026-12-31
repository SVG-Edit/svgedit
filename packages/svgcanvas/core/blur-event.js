/**
 * Tools for blur event.
 * @module blur
 * @license MIT
 * @copyright 2011 Jeff Schiller
 */

import { addUrlReferences } from './clipboard.js'

let svgCanvas = null

/**
* @function module:blur.init
* @param {module:blur.blurContext} blurContext
* @returns {void}
*/
export const init = (canvas) => {
  svgCanvas = canvas
}

/**
 * @param {Element} filterElem
 * @returns {?Element}
 */
const getFeGaussianBlurElem = (filterElem) => {
  if (!filterElem || filterElem.nodeType !== 1) return null
  return filterElem.querySelector('feGaussianBlur') || filterElem.firstElementChild
}

const expandedRegion = { x: '-50%', y: '-50%', width: '200%', height: '200%' }
const blurRegion = deviation => Number(deviation) > 3 ? expandedRegion : null

// Other canvases in the same document or shadow tree resolve url(#id)
// against the same IDs, so look for references across that whole tree.
const getReferenceRoot = (canvas) => {
  const content = canvas.getSvgContent()
  return content.getRootNode?.() ?? content
}

const referenceSelector = '[filter], [style*="url" i], style'

const getReferenceNodes = (canvas) => {
  const root = getReferenceRoot(canvas)
  const nodes = root.querySelectorAll(referenceSelector)
  return root.nodeType === 1 ? [root, ...nodes] : nodes
}

// A name derived from a shape ID may already belong to an imported
// definition. Only edit a simple blur used exclusively by this shape.
const editableBlur = (elem, canvas) => {
  const filter = canvas.getRefElem(elem.getAttribute('filter'))
  if (filter?.localName !== 'filter' || filter.childElementCount !== 1 ||
    filter.firstElementChild.localName !== 'feGaussianBlur') return null

  const base = `${elem.id}_blur`
  if (filter.id !== base && !filter.id.startsWith(`${base}_`)) return null

  // Undo recomputes the region from the old deviation. Keep an imported
  // region intact if that would not restore all four attributes.
  const region = blurRegion(filter.firstElementChild.getAttribute('stdDeviation'))
  if (Object.keys(expandedRegion).some(name => filter.getAttribute(name) !== (region?.[name] ?? null))) return null

  const refs = new Map()
  for (const other of getReferenceNodes(canvas)) {
    if (other === elem) continue
    addUrlReferences(other.getAttribute('filter'), refs)
    addUrlReferences(other.getAttribute('style'), refs)
    if (other.localName === 'style') addUrlReferences(other.textContent, refs)
    if (refs.has(filter.id)) return null
  }
  return filter
}

const freeBlurId = (elem, canvas) => {
  const base = `${elem.id}_blur`
  const root = getReferenceRoot(canvas)
  // A detached tree has no getElementById of its own.
  const taken = id => canvas.getElement(id) || (root.getElementById
    ? root.getElementById(id)
    : [...root.querySelectorAll('[id]')].some(el => el.id === id))
  let id = base
  let n = 1
  while (taken(id)) id = `${base}_${n++}`
  return id
}

const createBlurFilter = (elem, val, canvas) => {
  const blurElem = canvas.addSVGElementsFromJson({
    element: 'feGaussianBlur',
    attr: {
      in: 'SourceGraphic',
      stdDeviation: val
    }
  })
  const filter = canvas.addSVGElementsFromJson({
    element: 'filter',
    attr: {
      id: freeBlurId(elem, canvas)
    }
  })
  filter.append(blurElem)
  const defs = canvas.findDefs()
  if (defs && defs.ownerDocument === filter.ownerDocument) {
    defs.append(filter)
  }
  return filter
}

/**
* Sets the `stdDeviation` blur value on the selected element without being undoable.
* @function module:svgcanvas.SvgCanvas#setBlurNoUndo
* @param {Float} val - The new `stdDeviation` value
* @param {module:svgcanvas.SvgCanvas} [canvas]
* @returns {void}
*/
export const setBlurNoUndo = (val, canvas = svgCanvas) => {
  const selectedElements = canvas.getSelectedElements()
  const elem = selectedElements[0]
  if (!elem) return

  let filter = canvas.getFilter()
  if (!filter) {
    filter = editableBlur(elem, canvas)
  }

  if (val === 0) {
    // Don't change the StdDev, as that will hide the element.
    // Instead, just remove the value for "filter"
    canvas.changeSelectedAttributeNoUndo('filter', '')
    canvas.setFilterHidden(true)
  } else {
    if (!filter) {
      // Create the filter if missing, but don't add history.
      filter = createBlurFilter(elem, val, canvas)
    }

    if (canvas.getFilterHidden() || elem.getAttribute('filter') !== `url(#${filter.id})`) {
      canvas.changeSelectedAttributeNoUndo('filter', `url(#${filter.id})`)
      canvas.setFilterHidden(false)
    }

    const blurElem = getFeGaussianBlurElem(filter)
    if (!blurElem) {
      return
    }
    canvas.changeSelectedAttributeNoUndo('stdDeviation', val, [blurElem])
    canvas.setBlurOffsets(filter, val)
  }
}

/**
* Finishes the blur change command and adds it to history if not empty.
* @param {module:svgcanvas.SvgCanvas} [canvas]
* @returns {void}
*/
const finishChange = (canvas = svgCanvas) => {
  const curCommand = canvas.getCurCommand()
  if (!curCommand) {
    canvas.setCurCommand(null)
    canvas.setFilter(null)
    canvas.setFilterHidden(false)
    return
  }
  const bCmd = canvas.undoMgr.finishUndoableChange()
  if (!bCmd.isEmpty()) {
    curCommand.addSubCommand(bCmd)
  }
  if (!curCommand.isEmpty()) {
    canvas.addCommandToHistory(curCommand)
  }
  canvas.setCurCommand(null)
  canvas.setFilter(null)
  canvas.setFilterHidden(false)
}

/**
* Sets the `x`, `y`, `width`, `height` values of the filter element in order to
* make the blur not be clipped. Removes them if not neeeded.
* @function module:svgcanvas.SvgCanvas#setBlurOffsets
* @param {Element} filterElem - The filter DOM element to update
* @param {Float} stdDev - The standard deviation value on which to base the offset size
* @param {module:svgcanvas.SvgCanvas} [canvas]
* @returns {void}
*/
export const setBlurOffsets = (filterElem, stdDev, canvas = svgCanvas) => {
  if (!filterElem || filterElem.nodeType !== 1) {
    return
  }

  const region = blurRegion(stdDev)
  if (region) {
    canvas.assignAttributes(filterElem, region, 100)
  } else {
    for (const name of Object.keys(expandedRegion)) filterElem.removeAttribute(name)
  }
}

/**
* Adds/updates the blur filter to the selected element.
* @function module:svgcanvas.SvgCanvas#setBlur
* @param {Float} val - Float with the new `stdDeviation` blur value
* @param {boolean} complete - Whether or not the action should be completed (to add to the undo manager)
* @param {module:svgcanvas.SvgCanvas} [canvas]
* @returns {void}
*/
export const setBlur = (val, complete, canvas = svgCanvas) => {
  const {
    InsertElementCommand, ChangeElementCommand, BatchCommand
  } = canvas.history

  const selectedElements = canvas.getSelectedElements()
  if (canvas.getCurCommand()) {
    finishChange(canvas)
    return
  }

  // Looks for associated blur, creates one if not found
  const elem = selectedElements[0]
  if (!elem) {
    return
  }
  let filter = editableBlur(elem, canvas)
  canvas.setFilter(filter)

  val = Number(val) || 0

  const batchCmd = new BatchCommand('Change blur')

  if (val === 0) {
    const oldFilter = elem.getAttribute('filter')
    if (!oldFilter) {
      return
    }
    const changes = { filter: oldFilter }
    elem.removeAttribute('filter')
    batchCmd.addSubCommand(new ChangeElementCommand(elem, changes))
    canvas.addCommandToHistory(batchCmd)
    canvas.setFilter(null)
    canvas.setFilterHidden(true)
    return
  }

  // Ensure blur filter exists.
  if (!filter) {
    filter = createBlurFilter(elem, val, canvas)
    canvas.setFilter(filter)
    batchCmd.addSubCommand(new InsertElementCommand(filter))
  }

  const oldFilter = elem.getAttribute('filter')
  const newFilter = `url(#${filter.id})`
  if (oldFilter !== newFilter) {
    canvas.changeSelectedAttributeNoUndo('filter', newFilter)
    batchCmd.addSubCommand(new ChangeElementCommand(elem, { filter: oldFilter }))
  }
  canvas.setBlurOffsets(filter, val)
  canvas.setCurCommand(batchCmd)

  const blurElem = getFeGaussianBlurElem(filter)
  canvas.undoMgr.beginUndoableChange('stdDeviation', [blurElem])
  if (complete) {
    canvas.setBlurNoUndo(val)
    finishChange(canvas)
  }
}
