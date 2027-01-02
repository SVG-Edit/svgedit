/* eslint-disable no-console */
/**
 * For command history tracking and undo functionality.
 * @module history
 * @license MIT
 * @copyright 2010 Jeff Schiller
 */

import { NS } from './namespaces.js'
import { alignTextLines, getTextState, isTextState, setTextState } from './text-lines.js'
import { getHref, setHref, getBBox } from './utilities.js'
import {
  getRotationCenterFromRotateTransform, getTransformList, transformListToTransform, transformPoint
} from './math.js'

// Attributes that affect an element's bounding box. Only these require
// recalculating the rotation center when changed.
export const BBOX_AFFECTING_ATTRS = new Set([
  'x', 'y', 'x1', 'y1', 'x2', 'y2',
  'cx', 'cy', 'r', 'rx', 'ry',
  'width', 'height', 'd', 'points'
])

/**
* Find the rotation that turns an element. A `rotate(0)` does not.
* @param {SVGTransformList} tlist
* @returns {number} The index of the last one, or -1
*/
const findRotation = (tlist) => {
  let n = (tlist?.numberOfItems ?? 0) - 1
  while (n >= 0 && !(tlist.getItem(n).type === 4 && tlist.getItem(n).angle)) n--
  return n
}

/**
* Find a matrix that mirrors an element, without a scale or skew.
* @param {SVGTransformList} tlist
* @returns {number} The index of the last one, or -1
*/
const findMirror = (tlist) => {
  let n = (tlist?.numberOfItems ?? 0) - 1
  const isMirror = ({ type, matrix: { a, b, c, d } }) =>
    type === 1 && Math.abs(a) === 1 && Math.abs(d) === 1 && !b && !c && (a < 0 || d < 0)
  while (n >= 0 && !isMirror(tlist.getItem(n))) n--
  return n
}

/**
* Get the center of a rotated or mirrored element before a change that may move it.
* @param {Element} elem - SVG element
* @param {string[]} attrs - names of the attributes that will change
* @returns {module:math.XYObject|null} `null` if the transform can stay as it is
*/
export const getCenterIfRotated = (elem, attrs) => {
  if (!attrs.some(attr => BBOX_AFFECTING_ATTRS.has(attr))) return null
  const tlist = getTransformList(elem)
  if (findRotation(tlist) < 0 && findMirror(tlist) < 0) return null
  const box = getBBox(elem)
  return box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : null
}

/**
* Move the rotation center, and the line in which the element is mirrored,
* along with the center of the element. An element
* that turns around another point, such as a clock hand, keeps doing so.
* Only these change in the transform list, not a translate or scale.
* @param {Element} elem - SVG element
* @param {module:math.XYObject|null} oldCenter - from `getCenterIfRotated`
* @returns {void}
*/
export const relocateRotationCenter = (elem, oldCenter) => {
  const box = oldCenter && getBBox(elem)
  if (!box) return

  const tlist = getTransformList(elem)
  const last = tlist.numberOfItems - 1
  const getMatrixAfter = n => n < last
    ? transformListToTransform(tlist, n + 1, last).matrix
    : elem.ownerSVGElement.createSVGMatrix() // identity
  const newCenter = { x: box.x + box.width / 2, y: box.y + box.height / 2 }

  const n = findRotation(tlist)
  // The rotation center is in the coordinates after the transforms that follow it
  const from = n < 0 ? null : transformPoint(oldCenter.x, oldCenter.y, getMatrixAfter(n))

  const m = findMirror(tlist)
  if (m >= 0) {
    // Without this, the element would move the opposite way
    const start = transformPoint(oldCenter.x, oldCenter.y, getMatrixAfter(m))
    const end = transformPoint(newCenter.x, newCenter.y, getMatrixAfter(m))
    const { matrix } = tlist.getItem(m)
    matrix.e += (1 - matrix.a) * (end.x - start.x)
    matrix.f += (1 - matrix.d) * (end.y - start.y)
    const mirror = elem.ownerSVGElement.createSVGTransform()
    mirror.setMatrix(matrix)
    tlist.replaceItem(mirror, m)
  }

  if (n < 0) return
  const xform = tlist.getItem(n)

  const to = transformPoint(newCenter.x, newCenter.y, getMatrixAfter(n))
  const center = getRotationCenterFromRotateTransform(xform)
  // Reading the center back is not exact, so do not let the error add up
  const move = (value, start, end) => Math.abs(value - start) < 0.001 ? end : shorten(value + end - start)

  const newrot = elem.ownerSVGElement.createSVGTransform()
  newrot.setRotate(xform.angle, move(center.x, from.x, to.x), move(center.y, from.y, to.y))
  tlist.removeItem(n)
  tlist.insertItemBefore(newrot, n)
}

const shorten = (value) => Number(value.toFixed(4))

/**
* Group: Undo/Redo history management.
*/
export const HistoryEventTypes = {
  BEFORE_APPLY: 'before_apply',
  AFTER_APPLY: 'after_apply',
  BEFORE_UNAPPLY: 'before_unapply',
  AFTER_UNAPPLY: 'after_unapply'
}

/**
* Base class for commands.
*/
export class Command {
  /**
  * @returns {string}
  */
  getText () {
    return this.text
  }

  /**
   * @param {module:history.HistoryEventHandler} handler
   * @param {callback} applyFunction
   * @returns {void}
  */
  apply (handler, applyFunction) {
    handler && handler.handleHistoryEvent(HistoryEventTypes.BEFORE_APPLY, this)
    applyFunction(handler)
    handler && handler.handleHistoryEvent(HistoryEventTypes.AFTER_APPLY, this)
  }

  /**
   * @param {module:history.HistoryEventHandler} handler
   * @param {callback} unapplyFunction
   * @returns {void}
  */
  unapply (handler, unapplyFunction) {
    handler && handler.handleHistoryEvent(HistoryEventTypes.BEFORE_UNAPPLY, this)
    unapplyFunction()
    handler && handler.handleHistoryEvent(HistoryEventTypes.AFTER_UNAPPLY, this)
  }

  /**
   * @returns {Element[]} Array with element associated with this command
   * This function needs to be surcharged if multiple elements are returned.
  */
  elements () {
    return [this.elem]
  }

  /**
   * Built-in commands return a fixed string, because a minified build renames the classes.
   * @returns {string} The command type
  */
  type () {
    return this.constructor.name
  }
}

// Todo: Figure out why the interface members aren't showing
//   up (with or without modules applied), despite our apparently following
//   http://usejsdoc.org/tags-interface.html#virtual-comments

/**
 * An interface that all command objects must implement.
 * @interface module:history.HistoryCommand
*/
/**
 * Applies.
 *
 * @function module:history.HistoryCommand#apply
 * @param {module:history.HistoryEventHandler} handler
 * @fires module:history~Command#event:history
 * @returns {void|true}
 */
/**
 *
 * Unapplies.
 * @function module:history.HistoryCommand#unapply
 * @param {module:history.HistoryEventHandler} handler
 * @fires module:history~Command#event:history
 * @returns {void|true}
 */
/**
 * Returns the elements.
 * @function module:history.HistoryCommand#elements
 * @returns {Element[]}
 */
/**
 * Gets the text.
 * @function module:history.HistoryCommand#getText
 * @returns {string}
 */
/**
 * Gives the type.
 * @function module:history.HistoryCommand.type
 * @returns {string}
 */

/**
 * @event module:history~Command#event:history
 * @type {module:history.HistoryCommand}
 */

/**
 * An interface for objects that will handle history events.
 * @interface module:history.HistoryEventHandler
 */
/**
 *
 * @function module:history.HistoryEventHandler#handleHistoryEvent
 * @param {string} eventType One of the HistoryEvent types
 * @param {module:history~Command#event:history} command
 * @listens module:history~Command#event:history
 * @returns {void}
 *
 */

/**
 * History command for an element that had its DOM position changed.
 * @implements {module:history.HistoryCommand}
*/
export class MoveElementCommand extends Command {
  /**
  * @param {Element} elem - The DOM element that was moved
  * @param {Element} oldNextSibling - The element's next sibling before it was moved
  * @param {Element} oldParent - The element's parent before it was moved
  * @param {string} [text] - An optional string visible to user related to this change
  */
  constructor (elem, oldNextSibling, oldParent, text) {
    super()
    this.elem = elem
    this.text = text ? `Move ${elem.tagName} to ${text}` : `Move ${elem.tagName}`
    this.oldNextSibling = oldNextSibling
    this.oldParent = oldParent
    this.newNextSibling = elem.nextSibling
    this.newParent = elem.parentNode
  }

  /**
   * Re-positions the element.
   * @param {module:history.HistoryEventHandler} handler
   * @fires module:history~Command#event:history
   * @returns {void}
  */
  apply (handler) {
    super.apply(handler, () => {
      const reference =
        this.newNextSibling && this.newNextSibling.parentNode === this.newParent
          ? this.newNextSibling
          : null
      this.elem = this.newParent.insertBefore(this.elem, reference)
    })
  }

  /**
   * Positions the element back to its original location.
   * @param {module:history.HistoryEventHandler} handler
   * @fires module:history~Command#event:history
   * @returns {void}
  */
  unapply (handler) {
    super.unapply(handler, () => {
      const reference =
        this.oldNextSibling && this.oldNextSibling.parentNode === this.oldParent
          ? this.oldNextSibling
          : null
      this.elem = this.oldParent.insertBefore(this.elem, reference)
    })
  }

  /**
   * @returns {string} The command type
  */
  type () {
    return 'MoveElementCommand'
  }
}

/**
* History command for an element that was added to the DOM.
* @implements {module:history.HistoryCommand}
*/
export class InsertElementCommand extends Command {
  /**
   * @param {Element} elem - The newly added DOM element
   * @param {string} text - An optional string visible to user related to this change
  */
  constructor (elem, text) {
    super()
    this.elem = elem
    this.text = text || `Create ${elem.tagName}`
    this.parent = elem.parentNode
    this.nextSibling = this.elem.nextSibling
  }

  /**
  * Re-inserts the new element.
  * @param {module:history.HistoryEventHandler} handler
  * @fires module:history~Command#event:history
  * @returns {void}
  */
  apply (handler) {
    super.apply(handler, () => {
      const reference =
        this.nextSibling && this.nextSibling.parentNode === this.parent
          ? this.nextSibling
          : null
      this.elem = this.parent.insertBefore(this.elem, reference)
    })
  }

  /**
  * Removes the element.
  * @param {module:history.HistoryEventHandler} handler
  * @fires module:history~Command#event:history
  * @returns {void}
  */
  unapply (handler) {
    super.unapply(handler, () => {
      this.parent = this.elem.parentNode
      this.elem.remove()
    })
  }

  /**
   * @returns {string} The command type
  */
  type () {
    return 'InsertElementCommand'
  }
}

/**
* History command for an element removed from the DOM.
* @implements {module:history.HistoryCommand}
*/
export class RemoveElementCommand extends Command {
  /**
  * @param {Element} elem - The removed DOM element
  * @param {Node} oldNextSibling - The DOM element's nextSibling when it was in the DOM
  * @param {Element} oldParent - The DOM element's parent
  * @param {string} [text] - An optional string visible to user related to this change
  */
  constructor (elem, oldNextSibling, oldParent, text) {
    super()
    this.elem = elem
    this.text = text || `Delete ${elem.tagName}`
    this.nextSibling = oldNextSibling
    this.parent = oldParent
  }

  /**
  * Re-removes the new element.
  * @param {module:history.HistoryEventHandler} handler
  * @fires module:history~Command#event:history
  * @returns {void}
  */
  apply (handler) {
    super.apply(handler, () => {
      this.parent = this.elem.parentNode
      this.elem.remove()
    })
  }

  /**
  * Re-adds the new element.
  * @param {module:history.HistoryEventHandler} handler
  * @fires module:history~Command#event:history
  * @returns {void}
  */
  unapply (handler) {
    super.unapply(handler, () => {
      const reference =
        this.nextSibling && this.nextSibling.parentNode === this.parent
          ? this.nextSibling
          : null
      this.parent.insertBefore(this.elem, reference) // Don't use `before` or `prepend` as `reference` may be `null`
    })
  }

  /**
   * @returns {string} The command type
  */
  type () {
    return 'RemoveElementCommand'
  }
}

/**
* @typedef {"#text"|"#href"|string} module:history.CommandAttributeName
*/
/**
* @typedef {PlainObject<module:history.CommandAttributeName, module:text-lines.TextState|null>} module:history.CommandAttributes
*/

// Track only the inline display declaration. Restoring the entire style
// would also reset pointer events after the user switched layers.
const inlineDisplay = elem => [elem.style.display, elem.style.getPropertyPriority('display')]
export const getLayerDisplay = elem => ({
  display: elem.getAttribute('display'),
  '#inlineDisplay': inlineDisplay(elem)
})

// These special keys represent content, not literal DOM attribute names.
const getChangeValue = (elem, attr) => {
  if (attr === '#inlineDisplay') return inlineDisplay(elem)
  if (attr === '#text') return elem ? getTextState(elem) : ''
  if (attr === '#href') return getHref(elem)
  return elem.getAttribute(attr)
}

/**
* History command to make a change to an element.
* Usually an attribute change, but can also be textcontent.
* @implements {module:history.HistoryCommand}
*/
export class ChangeElementCommand extends Command {
  /**
  * @param {Element} elem - The DOM element that was changed
  * @param {module:history.CommandAttributes} attrs - Attributes to be changed with the values they had *before* the change
  * @param {string} text - An optional string visible to user related to this change
   */
  constructor (elem, attrs, text) {
    super()
    this.elem = elem
    this.text = text ? `Change ${elem.tagName} ${text}` : `Change ${elem.tagName}`
    this.newValues = {}
    this.oldValues = attrs
    for (const attr in attrs) {
      this.newValues[attr] = getChangeValue(elem, attr)
    }
  }

  /**
  * Performs the stored change action.
  * @param {module:history.HistoryEventHandler} handler
  * @fires module:history~Command#event:history
  * @returns {void}
  */
  apply (handler) {
    super.apply(handler, () => {
      let bChangedTransform = false
      const oldCenter = getCenterIfRotated(this.elem, Object.keys(this.newValues))
      Object.entries(this.newValues).forEach(([attr, value]) => {
        const isNullishOrEmpty = value === null || value === undefined || (value === '' && attr !== 'style')
        if (attr === '#text') {
          setTextState(this.elem, value)
        } else if (attr === '#inlineDisplay') {
          this.elem.style.setProperty('display', ...value)
        } else if (attr === '#href') {
          if (isNullishOrEmpty) {
            this.elem.removeAttribute('href')
            this.elem.removeAttributeNS(NS.XLINK, 'href')
          } else {
            setHref(this.elem, String(value))
          }
        } else if (isNullishOrEmpty) {
          this.elem.setAttribute(attr, '')
          this.elem.removeAttribute(attr)
        } else {
          this.elem.setAttribute(attr, value)
        }

        if (attr === 'x') { alignTextLines(this.elem) }
        if (attr === 'transform') { bChangedTransform = true }
      })

      // relocate rotational transform, if necessary
      if (!bChangedTransform) {
        relocateRotationCenter(this.elem, oldCenter)
      }
    })
  }

  /**
  * Reverses the stored change action.
  * @param {module:history.HistoryEventHandler} handler
  * @fires module:history~Command#event:history
  * @returns {void}
  */
  unapply (handler) {
    super.unapply(handler, () => {
      let bChangedTransform = false
      const oldCenter = getCenterIfRotated(this.elem, Object.keys(this.oldValues))
      Object.entries(this.oldValues).forEach(([attr, value]) => {
        const isNullishOrEmpty = value === null || value === undefined || (value === '' && attr !== 'style')
        if (attr === '#text') {
          setTextState(this.elem, value)
        } else if (attr === '#inlineDisplay') {
          this.elem.style.setProperty('display', ...value)
        } else if (attr === '#href') {
          if (isNullishOrEmpty) {
            this.elem.removeAttribute('href')
            this.elem.removeAttributeNS(NS.XLINK, 'href')
          } else {
            setHref(this.elem, String(value))
          }
        } else if (isNullishOrEmpty) {
          this.elem.removeAttribute(attr)
        } else {
          this.elem.setAttribute(attr, value)
        }
        if (attr === 'x') { alignTextLines(this.elem) }
        if (attr === 'transform') { bChangedTransform = true }
      })
      // relocate rotational transform, if necessary
      if (!bChangedTransform) {
        relocateRotationCenter(this.elem, oldCenter)
      }
    })
  }

  /**
   * @returns {string} The command type
  */
  type () {
    return 'ChangeElementCommand'
  }
}

// TODO: create a 'typing' command object that tracks changes in text
// if a new Typing command is created and the top command on the stack is also a Typing
// and they both affect the same element, then collapse the two commands into one

/**
* History command that can contain/execute multiple other commands.
* @implements {module:history.HistoryCommand}
*/
export class BatchCommand extends Command {
  /**
  * @param {string} [text] - An optional string visible to user related to this change
  */
  constructor (text) {
    super()
    this.text = text || 'Batch Command'
    this.stack = []
    // Some batches must publish only the completed, aggregate change.
    this.notifySubcommands = true
  }

  /**
  * Runs "apply" on all subcommands.
  * @param {module:history.HistoryEventHandler} handler
  * @fires module:history~Command#event:history
  * @returns {void}
  */
  apply (handler) {
    super.apply(handler, () => {
      this.stack.forEach((stackItem) => {
        console.assert(stackItem, 'stack item should not be null')
        stackItem && stackItem.apply(this.notifySubcommands ? handler : null)
      })
    })
  }

  /**
  * Runs "unapply" on all subcommands.
  * @param {module:history.HistoryEventHandler} handler
  * @fires module:history~Command#event:history
  * @returns {void}
  */
  unapply (handler) {
    super.unapply(handler, () => {
      [...this.stack].reverse().forEach((stackItem) => {
        console.assert(stackItem, 'stack item should not be null')
        stackItem && stackItem.unapply(this.notifySubcommands ? handler : null)
      })
    })
  }

  /**
  * Iterate through all our subcommands.
  * @returns {Element[]} All the elements we are changing
  */
  elements () {
    const elems = []
    let cmd = this.stack.length
    while (cmd--) {
      if (!this.stack[cmd]) continue
      const thisElems = this.stack[cmd].elements()
      let elem = thisElems.length
      while (elem--) {
        if (!elems.includes(thisElems[elem])) { elems.push(thisElems[elem]) }
      }
    }
    return elems
  }

  /**
  * Adds a given command to the history stack.
  * @param {Command} cmd - The undo command object to add
  * @returns {void}
  */
  addSubCommand (cmd) {
    console.assert(cmd !== null, 'cmd should not be null')
    this.stack.push(cmd)
  }

  /**
  * @returns {boolean} Indicates whether or not the batch command is empty
  */
  isEmpty () {
    return !this.stack.length
  }

  /**
   * @returns {string} The command type
  */
  type () {
    return 'BatchCommand'
  }
}

/**
*
*/
export class UndoManager {
  /**
  * @param {module:history.HistoryEventHandler} historyEventHandler
  */
  constructor (historyEventHandler) {
    this.handler_ = historyEventHandler || null
    this.undoStackPointer = 0
    this.undoStack = []

    // this is the stack that stores the original values, the elements and
    // the attribute name for begin/finish
    this.undoChangeStackPointer = -1
    this.undoableChangeStack = []
  }

  /**
  * Resets the undo stack, effectively clearing the undo/redo history.
  * @returns {void}
  */
  resetUndoStack () {
    this.undoStack = []
    this.undoStackPointer = 0
  }

  /**
  * @returns {Integer} Current size of the undo history stack
  */
  getUndoStackSize () {
    return this.undoStackPointer
  }

  /**
  * @returns {Integer} Current size of the redo history stack
  */
  getRedoStackSize () {
    return this.undoStack.length - this.undoStackPointer
  }

  /**
  * @returns {string} String associated with the next undo command
  */
  getNextUndoCommandText () {
    return this.undoStackPointer > 0 ? this.undoStack[this.undoStackPointer - 1].getText() : ''
  }

  /**
  * @returns {string} String associated with the next redo command
  */
  getNextRedoCommandText () {
    return this.undoStackPointer < this.undoStack.length ? this.undoStack[this.undoStackPointer].getText() : ''
  }

  /**
  * Performs an undo step.
  * @returns {void}
  */
  undo () {
    if (this.undoStackPointer > 0) {
      const cmd = this.undoStack[--this.undoStackPointer]
      cmd.unapply(this.handler_)
    }
  }

  /**
  * Performs a redo step.
  * @returns {void}
  */
  redo () {
    if (this.undoStackPointer < this.undoStack.length && this.undoStack.length > 0) {
      const cmd = this.undoStack[this.undoStackPointer++]
      cmd.apply(this.handler_)
    }
  }

  /**
  * Adds a command object to the undo history stack.
  * @param {Command} cmd - The command object to add
  * @returns {void}
  */
  addCommandToHistory (cmd) {
    // TODO: we MUST compress consecutive text changes to the same element
    // (right now each keystroke is saved as a separate command that includes the
    // entire text contents of the text element)
    // TODO: consider limiting the history that we store here (need to do some slicing)

    // if our stack pointer is not at the end, then we have to remove
    // all commands after the pointer and insert the new command
    if (this.undoStackPointer < this.undoStack.length && this.undoStack.length > 0) {
      this.undoStack = this.undoStack.splice(0, this.undoStackPointer)
    }
    this.undoStack.push(cmd)
    this.undoStackPointer = this.undoStack.length
  }

  /**
   * Complete a gesture only while its first change is still the latest edit.
   * @param {BatchCommand} batch - The original batch
   * @param {Command} change - The final change
   * @returns {boolean} Whether the change was appended
   */
  appendToLastBatch (batch, change) {
    if (this.getRedoStackSize() || this.undoStack[this.undoStackPointer - 1] !== batch) return false
    batch.addSubCommand(change)
    return true
  }

  /**
   * Reserve one undo step for a batch that will finish asynchronously.
   * An empty reservation must not discard Redo if the request fails.
   * @param {BatchCommand} batch
   * @returns {Function} Supply the final change, or nothing on cancellation.
   * Returns true only if the change should also be applied to the live drawing.
   */
  beginPendingBatch (batch) {
    const next = this.undoStack[this.undoStackPointer]
    if (batch.isEmpty()) {
      this.undoStack.splice(this.undoStackPointer++, 0, batch)
    } else {
      this.addCommandToHistory(batch)
    }
    return (change) => {
      const index = this.undoStack.indexOf(batch)
      if (index < 0) return false
      const applied = index < this.undoStackPointer
      if (change) {
        batch.addSubCommand(change)
        // Only a successful edit replaces the pre-existing redo branch.
        const redo = next ? this.undoStack.indexOf(next) : -1
        if (redo >= this.undoStackPointer) this.undoStack.length = redo
      }
      if (!batch.isEmpty()) return applied

      this.undoStack.splice(index, 1)
      if (applied) this.undoStackPointer--
      return false
    }
  }

  /**
  * Lets the history follow an element that was replaced by a copy, and the
  * elements inside it: coloring a group also changes the lines of its texts.
  * @param {Element} oldElem
  * @param {Element} newElem
  * @returns {void}
  */
  replaceElement (oldElem, newElem) {
    const copies = new Map([[oldElem, newElem]])
    // A command's nextSibling may be a text or comment node.
    const original = oldElem.ownerDocument.createTreeWalker(oldElem)
    const clone = newElem.ownerDocument.createTreeWalker(newElem)
    while (original.nextNode() && clone.nextNode()) {
      copies.set(original.currentNode, clone.currentNode)
    }
    const update = (cmd) => {
      for (const key of ['elem', 'parent', 'oldParent', 'newParent', 'nextSibling', 'oldNextSibling', 'newNextSibling']) {
        if (copies.has(cmd[key])) cmd[key] = copies.get(cmd[key])
      }
      cmd.stack?.forEach(update)
    }
    this.undoStack.forEach(update)
    this.undoableChangeStack.forEach((change) => {
      change?.elements.forEach((elem, i) => {
        if (copies.has(elem)) change.elements[i] = copies.get(elem)
      })
    })
  }

  /**
  * This function tells the canvas to remember the old values of the
  * `attrName` attribute for each element sent in.  The elements and values
  * are stored on a stack, so the next call to `finishUndoableChange()` will
  * pop the elements and old values off the stack, gets the current values
  * from the DOM and uses all of these to construct the undo-able command.
  * @param {string} attrName - The name of the attribute being changed
  * @param {Element[]} elems - Array of DOM elements being changed
  * @returns {void}
  */
  beginUndoableChange (attrName, elems) {
    const p = ++this.undoChangeStackPointer
    let i = elems.length
    const oldValues = new Array(i); const elements = new Array(i)
    while (i--) {
      const elem = elems[i]
      if (!elem) { continue }
      elements[i] = elem
      oldValues[i] = getChangeValue(elem, attrName)
    }
    this.undoableChangeStack[p] = {
      attrName,
      oldValues,
      elements
    }
  }

  /**
  * This function returns a `BatchCommand` object which summarizes the
  * change since `beginUndoableChange` was called.  The command can then
  * be added to the command history.
  * @returns {BatchCommand} Batch command object with resulting changes
  */
  finishUndoableChange () {
    const p = this.undoChangeStackPointer--
    const changeset = this.undoableChangeStack[p]
    const { attrName } = changeset
    const batchCmd = new BatchCommand(`Change ${attrName}`)
    let i = changeset.elements.length
    while (i--) {
      const elem = changeset.elements[i]
      if (!elem) { continue }
      const changes = {}
      changes[attrName] = changeset.oldValues[i]
      const changed = attrName === '#text'
        ? !isTextState(elem, changes[attrName])
        : changes[attrName] !== getChangeValue(elem, attrName)
      if (changed) {
        batchCmd.addSubCommand(new ChangeElementCommand(elem, changes, attrName))
      }
    }
    this.undoableChangeStack[p] = null
    return batchCmd
  }
}
