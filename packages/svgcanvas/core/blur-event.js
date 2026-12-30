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
  const { children } = filterElem
  return children.length === 1 && children[0].localName === 'feGaussianBlur'
    ? children[0]
    : null
}

const FILTER_OFFSET_ATTRS = ['x', 'y', 'width', 'height']

const pendingBlurChanges = new WeakMap()

const getFilterOffsets = (filter) => Object.fromEntries(
  FILTER_OFFSET_ATTRS.map(attr => [attr, filter.getAttribute(attr)])
)

const hasMatchingBlurOffsets = (filter) => {
  const blurElem = getFeGaussianBlurElem(filter)
  if (!blurElem) return false
  const stdDev = Number(blurElem.getAttribute('stdDeviation')) || 0
  if (stdDev > 3) {
    return (
      filter.getAttribute('x') === '-50%' &&
      filter.getAttribute('y') === '-50%' &&
      filter.getAttribute('width') === '200%' &&
      filter.getAttribute('height') === '200%'
    )
  }
  return (
    !filter.hasAttribute('x') &&
    !filter.hasAttribute('y') &&
    !filter.hasAttribute('width') &&
    !filter.hasAttribute('height')
  )
}

const isUnsharedBlurFilter = (canvas, elem, filter) => {
  if (!filter || !hasMatchingBlurOffsets(filter) || !filter.id) return false
  const content = canvas.getSvgContent?.()
  const root = elem?.isConnected
    ? (elem.getRootNode?.() || elem.ownerDocument)
    : (content?.isConnected ? (content.getRootNode?.() || content.ownerDocument) : null)
  if (!root && !content) return true
  const nodes = root
    ? root.querySelectorAll('[filter], [style], style')
    : [content, ...content.querySelectorAll('[filter], [style], style')]
  const refs = new Map()
  for (const node of nodes) {
    if (node !== elem) {
      addUrlReferences(node.getAttribute('filter'), refs)
    }
    addUrlReferences(node.getAttribute('style'), refs)
    if (node.localName === 'style') {
      addUrlReferences(node.textContent, refs)
    }
    if (refs.has(filter.id)) return false
  }
  return true
}

const findElementBlurFilter = (canvas, elem) => {
  const filterAttr = elem.getAttribute('filter')
  if (filterAttr) {
    const refFilter = canvas.getRefElem?.(filterAttr)
    return isUnsharedBlurFilter(canvas, elem, refFilter) ? refFilter : null
  }
  const fallback = elem.id ? canvas.getElement?.(`${elem.id}_blur`) : null
  return isUnsharedBlurFilter(canvas, elem, fallback) ? fallback : null
}

const getUniqueBlurFilterId = (canvas, elemId) => {
  const baseId = `${elemId}_blur`
  const content = canvas.getSvgContent?.()
  const root = content?.isConnected ? (content.getRootNode?.() || content.ownerDocument) : null
  const doc = canvas.getDOMDocument?.()
  let candidate = baseId
  let suffix = 1
  while (
    root?.getElementById?.(candidate) ||
    doc?.getElementById?.(candidate) ||
    canvas.getElement?.(candidate)
  ) {
    candidate = `${baseId}_${suffix++}`
  }
  return candidate
}

const createBlurFilter = (canvas, elem, val) => {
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
      id: getUniqueBlurFilterId(canvas, elem.id)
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
* @returns {void}
*/
export const setBlurNoUndo = (val, canvas = svgCanvas) => {
  const selectedElements = canvas.getSelectedElements()
  const elem = selectedElements[0]
  if (!elem) return

  let filter = canvas.getFilter()
  if (!filter) {
    filter = findElementBlurFilter(canvas, elem)
  }

  if (val === 0) {
    // Don't change the StdDev, as that will hide the element.
    // Instead, just remove the value for "filter"
    canvas.changeSelectedAttributeNoUndo('filter', '')
    canvas.setFilterHidden(true)
  } else {
    if (!filter) {
      // Create the filter if missing, but don't add history.
      filter = createBlurFilter(canvas, elem, val)
    }

    if (canvas.getFilterHidden() || canvas.getRefElem?.(elem.getAttribute('filter')) !== filter) {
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
  const pending = pendingBlurChanges.get(curCommand)
  pendingBlurChanges.delete(curCommand)
  const bCmd = canvas.undoMgr.finishUndoableChange()
  if (pending) {
    const { ChangeElementCommand } = canvas.history
    const { elem, oldElemFilter, filter, oldOffsets } = pending
    if (canvas.getFilterHidden() && filter) {
      const blurElem = getFeGaussianBlurElem(filter)
      if (blurElem) {
        canvas.setBlurOffsets(filter, blurElem.getAttribute('stdDeviation'))
      }
    }
    if (elem.getAttribute('filter') !== oldElemFilter) {
      curCommand.addSubCommand(new ChangeElementCommand(elem, { filter: oldElemFilter }))
    }
    if (oldOffsets && filter) {
      const changedOffsets = {}
      for (const attr of FILTER_OFFSET_ATTRS) {
        if (filter.getAttribute(attr) !== oldOffsets[attr]) {
          changedOffsets[attr] = oldOffsets[attr]
        }
      }
      if (Object.keys(changedOffsets).length) {
        curCommand.addSubCommand(new ChangeElementCommand(filter, changedOffsets))
      }
    }
  }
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

  stdDev = Number(stdDev) || 0

  if (stdDev > 3) {
    // TODO: Create algorithm here where size is based on expected blur
    canvas.assignAttributes(filterElem, {
      x: '-50%',
      y: '-50%',
      width: '200%',
      height: '200%'
    }, 100)
  } else {
    filterElem.removeAttribute('x')
    filterElem.removeAttribute('y')
    filterElem.removeAttribute('width')
    filterElem.removeAttribute('height')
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
  let filter = findElementBlurFilter(canvas, elem)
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

  const oldElemFilter = elem.getAttribute('filter')
  const isNewFilter = !filter

  // Ensure blur filter exists.
  if (isNewFilter) {
    filter = createBlurFilter(canvas, elem, val)
    canvas.setFilter(filter)
    batchCmd.addSubCommand(new InsertElementCommand(filter))
  }

  const oldOffsets = isNewFilter ? null : getFilterOffsets(filter)
  const nextFilter = `url(#${filter.id})`
  if (oldElemFilter !== nextFilter) {
    canvas.changeSelectedAttributeNoUndo('filter', nextFilter)
  }
  canvas.setBlurOffsets(filter, val)
  pendingBlurChanges.set(batchCmd, { elem, oldElemFilter, filter, oldOffsets })
  canvas.setCurCommand(batchCmd)

  const blurElem = getFeGaussianBlurElem(filter)
  canvas.undoMgr.beginUndoableChange('stdDeviation', [blurElem])
  if (complete) {
    canvas.setBlurNoUndo(val)
    finishChange(canvas)
  }
}
