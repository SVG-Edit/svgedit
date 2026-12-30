/**
 * @module text-actions Tools for Text edit functions
 * @license MIT
 *
 * @copyright 2010 Alexis Deveria, 2010 Jeff Schiller
 */

import { NS } from './namespaces.js'
import { transformPoint, matrixMultiply, getTransformList, transformListToTransform } from './math.js'
import {
  assignAttributes,
  getElement,
  getBBox as utilsGetBBox
} from './utilities.js'
import { supportsGoodTextCharPos } from '../common/browser.js'
import { ChangeElementCommand } from './history.js'
import { getCharacters, getGraphemeBounds } from './text-content.js'
import { LINE_HEIGHT, getTextLines, getTextState, getTextValue, isTextState, setTextState } from './text-lines.js'

/**
 * @function module:text-actions.init
 * @param {module:svgcanvas.SvgCanvas} canvas
 * @returns {TextActions} Text editor for this canvas
 */
export const init = canvas => {
  textActionsMethod = new TextActions(canvas)
  return textActionsMethod
}

/**
 * Group: Text edit functions
 * Functions relating to editing text elements.
 * @class TextActions
 * @memberof module:svgcanvas.SvgCanvas#
 */
class TextActions {
  constructor (canvas) {
    this.canvas = canvas
  }

  #curtext = null
  #textinput = null
  #cursor = null
  #selblock = null
  #blinker = null
  #graphemeBounds = null
  #chardata = []
  #drawnChars = [] // The index in chardata of each character that the browser draws
  #lines = [] // First and last index of each line in chardata
  #oldText = null // Before this edit, or null when there is nothing to record
  #textbb = null // , transbb;
  #matrix = null
  #lastX = null
  #lastY = null
  #allowDbl = false

  /**
   * Get the accumulated transformation matrix from the element up to the SVG content element.
   * This includes transforms from all parent groups, fixing the issue where text cursor
   * appears in the wrong position when editing text inside a transformed group.
   * @param {Element} elem - The element to get the accumulated matrix for
   * @returns {SVGMatrix|null} The accumulated transformation matrix, or null if none
   * @private
   */
  #getAccumulatedMatrix = (elem) => {
    const svgContent = this.canvas.getSvgContent()
    const matrices = []

    let current = elem
    while (current && current !== svgContent && current.nodeType === 1) {
      const tlist = getTransformList(current)
      if (tlist && tlist.numberOfItems > 0) {
        const matrix = transformListToTransform(tlist).matrix
        matrices.unshift(matrix) // Add to beginning to maintain correct order
      }
      current = current.parentNode
    }

    if (matrices.length === 0) {
      return null
    }

    if (matrices.length === 1) {
      return matrices[0]
    }

    // Multiply all matrices together
    return matrixMultiply(...matrices)
  }

  /**
   *
   * @param {Integer} index
   * @returns {void}
   * @private
   */
  #setCursor = (index = undefined) => {
    const empty = this.#textinput.value === ''
    this.#textinput.focus()

    if (index === undefined) {
      if (empty) {
        index = 0
      } else {
        if (this.#textinput.selectionEnd !== this.#textinput.selectionStart) {
          return
        }
        index = this.#textinput.selectionEnd
      }
    }

    const charbb = this.#chardata[index]
    if (!empty) {
      this.#textinput.setSelectionRange(index, index)
    }
    this.#cursor = getElement('text_cursor', this.canvas.getSvgRoot())
    if (!this.#cursor) {
      this.#cursor = document.createElementNS(NS.SVG, 'line')
      assignAttributes(this.#cursor, {
        id: 'text_cursor',
        'pointer-events': 'none',
        stroke: '#333',
        'stroke-width': 1
      })
      this.canvas.selectorManager.selectorParentGroup.append(this.#cursor)
    }

    if (!this.#blinker) {
      this.#blinker = setInterval(() => {
        const show = this.#cursor.getAttribute('display') === 'none'
        this.#cursor.setAttribute('display', show ? 'inline' : 'none')
      }, 600)
    }

    const startPt = this.#ptToScreen(charbb.x, charbb.y)
    const endPt = this.#ptToScreen(charbb.x, charbb.y + charbb.height)

    assignAttributes(this.#cursor, {
      x1: startPt.x,
      y1: startPt.y,
      x2: endPt.x,
      y2: endPt.y,
      visibility: 'visible',
      display: 'inline'
    })

    if (this.#selblock) {
      this.#selblock.setAttribute('d', '')
    }
  }

  /**
   *
   * @param {Integer} start
   * @param {Integer} end
   * @param {boolean} skipInput
   * @returns {void}
   * @private
   */
  #setSelection = (start, end, skipInput) => {
    if (start === end) {
      this.#setCursor(end)
      return
    }

    if (!skipInput) {
      this.#textinput.setSelectionRange(start, end)
    }

    this.#selblock = getElement('text_selectblock', this.canvas.getSvgRoot())
    if (!this.#selblock) {
      this.#selblock = document.createElementNS(NS.SVG, 'path')
      assignAttributes(this.#selblock, {
        id: 'text_selectblock',
        fill: 'green',
        opacity: 0.5,
        style: 'pointer-events:none'
      })
      this.canvas.selectorManager.selectorParentGroup.append(this.#selblock)
    }

    this.#cursor.setAttribute('visibility', 'hidden')

    const dstr = this.#lines
      .filter(({ first, last }) => first < end && last >= start)
      .map(({ first, last }) => {
        const { x: x1, y, height } = this.#chardata[Math.max(first, start)]
        // A selected line break shows as a small block after its line
        const x2 = end > last ? this.#chardata[last].x + height / 4 : this.#chardata[end].x
        return 'M' + [[x1, y], [x2, y], [x2, y + height], [x1, y + height]]
          .map((corner) => this.#ptToScreen(...corner))
          .map(({ x, y }) => `${x},${y}`)
          .join(' L') + 'z'
      })
      .join(' ')

    assignAttributes(this.#selblock, {
      d: dstr,
      display: 'inline'
    })
  }

  /**
   *
   * @param {Float} mouseX
   * @param {Float} mouseY
   * @returns {Integer}
   * @private
   */
  #getIndexFromPoint = (mouseX, mouseY) => {
    const index = this.#getCodeUnitFromPoint(mouseX, mouseY)
    if (!index) return index
    this.#graphemeBounds ??= getGraphemeBounds(this.#textinput.value)
    const { start, end } = this.#graphemeBounds(index)
    if (start === end) return index

    // A hit inside one visible character belongs at its nearer edge.
    const first = this.#chardata[start]
    const last = this.#chardata[end - 1]
    return Math.abs(mouseX - first.x) <= Math.abs(mouseX - (last.x + last.width)) ? start : end
  }

  /**
   * @param {Float} mouseX
   * @param {Float} mouseY
   * @returns {Integer}
   * @private
   */
  #getCodeUnitFromPoint = (mouseX, mouseY) => {
    const pt = this.canvas.getSvgRoot().createSVGPoint()
    pt.x = mouseX
    pt.y = mouseY

    // No content, so return 0
    if (this.#chardata.length === 1) {
      return 0
    }
    if (this.#lines.length > 1) {
      return this.#getIndexOnLines(mouseX, mouseY)
    }
    // Determine if cursor should be on left or right of character
    let charpos = this.#drawnChars[this.#curtext.getCharNumAtPosition(pt)] ?? -1
    if (charpos < 0) {
      // Out of text range, look at mouse coords
      charpos = this.#chardata.length - 2
      if (mouseX <= this.#chardata[0].x) {
        charpos = 0
      }
    } else if (charpos >= this.#chardata.length - 2) {
      charpos = this.#chardata.length - 2
    }
    const charbb = this.#chardata[charpos]
    const mid = charbb.x + charbb.width / 2
    // Right-to-left characters end to the left of their start.
    if (charbb.width < 0 ? mouseX < mid : mouseX > mid) {
      charpos++
    }
    return charpos
  }

  /**
   * The index nearest to a point, on the line nearest to it.
   * @param {Float} mouseX
   * @param {Float} mouseY
   * @returns {Integer}
   * @private
   */
  #getIndexOnLines = (mouseX, mouseY) => {
    const nearest = (items, distance) =>
      items.reduce((best, item) => distance(item) < distance(best) ? item : best)
    const { first, last } = nearest(this.#lines, (line) => {
      const { y, height } = this.#chardata[line.first]
      return Math.abs(y + height / 2 - mouseY)
    })
    const indexes = Array.from({ length: last - first + 1 }, (_, i) => first + i)
    return nearest(indexes, (index) => Math.abs(this.#chardata[index].x - mouseX))
  }

  /**
   * Whether a point is in the area of several lines. Empty and short lines
   * leave room there, and a click on it moves the cursor.
   * @param {module:math.XYObject} pt
   * @returns {boolean}
   * @private
   */
  #isOnLines = ({ x, y }) => {
    const { x: left, width } = this.#textbb
    const top = this.#chardata[0].y
    const { y: lastY, height } = this.#chardata.at(-1)
    return this.#lines.length > 1 &&
      x >= left && x <= left + width && y >= top && y <= lastY + height
  }

  /**
   *
   * @param {Float} mouseX
   * @param {Float} mouseY
   * @returns {void}
   * @private
   */
  #setCursorFromPoint = (mouseX, mouseY) => {
    this.#setCursor(this.#getIndexFromPoint(mouseX, mouseY))
  }

  /**
   *
   * @param {Float} x
   * @param {Float} y
   * @param {boolean} apply
   * @returns {void}
   * @private
   */
  #setEndSelectionFromPoint = (x, y, apply) => {
    const i1 = this.#textinput.selectionStart
    const i2 = this.#getIndexFromPoint(x, y)

    const start = Math.min(i1, i2)
    const end = Math.max(i1, i2)
    this.#setSelection(start, end, !apply)
  }

  /**
   *
   * @param {Float} xIn
   * @param {Float} yIn
   * @returns {module:math.XYObject}
   * @private
   */
  #screenToPt = (xIn, yIn) => {
    const out = {
      x: xIn,
      y: yIn
    }
    const zoom = this.canvas.getZoom()
    out.x /= zoom
    out.y /= zoom

    if (this.#matrix) {
      const pt = transformPoint(out.x, out.y, this.#matrix.inverse())
      out.x = pt.x
      out.y = pt.y
    }

    return out
  }

  /**
   *
   * @param {Float} xIn
   * @param {Float} yIn
   * @returns {module:math.XYObject}
   * @private
   */
  #ptToScreen = (xIn, yIn) => {
    const out = {
      x: xIn,
      y: yIn
    }

    if (this.#matrix) {
      const pt = transformPoint(out.x, out.y, this.#matrix)
      out.x = pt.x
      out.y = pt.y
    }
    const zoom = this.canvas.getZoom()
    out.x *= zoom
    out.y *= zoom

    return out
  }

  /**
   * Get a "bbox" equivalent for each character of a line, and a last one for
   * the cursor at its end.
   * @param {Element} line - The text, or the `tspan` of one of its lines
   * @param {Float} emptyX - Where the cursor goes when the line is empty
   * @param {Float} y
   * @param {Float} height
   * @returns {void}
   * @private
   */
  #addLine = (line, emptyX, y, height) => {
    const first = this.#chardata.length
    const chars = getCharacters(line)
    const len = chars.length
    const drawnCount = len ? line.getNumberOfChars() : 0
    // Some browsers report character positions in the outer SVG.
    const local = supportsGoodTextCharPos()
    const zoom = local ? 1 : this.canvas.getZoom()
    const offset = local ? 0 : this.canvas.getOffset().x - this.canvas.getPageOrigin().x * zoom
    let endX = emptyX
    let drawn = 0

    for (let i = 0; i < len; i++) {
      const { char, keepSpace } = chars[i]
      const isRepeatedSpace = !keepSpace && char === ' ' && (chars[i - 1]?.char ?? ' ') === ' '
      if (isRepeatedSpace || drawn >= drawnCount) {
        // The browser gives no position to a space that it doesn't draw
        const x = drawn || !drawnCount ? endX : (line.getStartPositionOfChar(0).x - offset) / zoom
        this.#chardata.push({ x, y, width: 0, height })
        endX = x
        continue
      }
      this.#drawnChars.push(first + i)
      const start = (line.getStartPositionOfChar(drawn).x - offset) / zoom
      const end = (line.getEndPositionOfChar(drawn).x - offset) / zoom
      drawn++
      this.#chardata.push({ x: start, y, width: end - start, height })
      endX = end
    }

    this.#chardata.push({ x: endX, y, width: 0, height })
    this.#lines.push({ first, last: first + len })
  }

  /**
   *
   * @param {Event} evt
   * @returns {void}
   * @private
   */
  #selectAll = (evt) => {
    this.#setSelection(0, getTextValue(this.#curtext).length)
    evt.target.removeEventListener('click', this.#selectAll)
  }

  /**
   *
   * @param {Event} evt
   * @returns {void}
   * @private
   */
  #selectWord = (evt) => {
    if (!this.#allowDbl || !this.#curtext) {
      return
    }
    const zoom = this.canvas.getZoom()
    const ept = transformPoint(evt.pageX, evt.pageY, this.canvas.getrootSctm())
    const mouseX = ept.x * zoom
    const mouseY = ept.y * zoom
    const pt = this.#screenToPt(mouseX, mouseY)

    // The nearest caret can already be in the next word when there is no space.
    const index = this.#drawnChars[this.#curtext.getCharNumAtPosition(pt)] ?? this.#getIndexFromPoint(pt.x, pt.y)
    const str = getTextValue(this.#curtext)
    const word = new Intl.Segmenter(undefined, { granularity: 'word' }).segment(str).containing(index)
    // Firefox can report isWordLike=false for Chinese and combining marks.
    if (word && /[\p{L}\p{N}]/u.test(word.segment)) this.#setSelection(word.index, word.index + word.segment.length)

    // Set tripleclick
    this.canvas.$click(evt.target, this.#selectAll)

    setTimeout(() => {
      evt.target.removeEventListener('click', this.#selectAll)
    }, 300)
  }

  /**
   * @param {Element} target
   * @param {Float} x
   * @param {Float} y
   * @returns {void}
   */
  select (target, x, y) {
    this.#curtext = target
    this.toEditMode(x, y)
  }

  /**
   * @param {Element} elem
   * @returns {void}
   */
  start (elem) {
    this.#curtext = elem
    this.toEditMode()
    // The step that adds this new text covers what is typed now
    this.#oldText = null
  }

  /**
   * @returns {boolean} Whether the text changed in this edit
   * @private
   */
  #isEdited = () => this.#oldText !== null && !isTextState(this.#curtext, this.#oldText)

  /**
   * @returns {boolean} Whether typing has changed the text since editing began.
   */
  hasPendingEdit () {
    return this.isEditing() && this.#isEdited()
  }

  /**
   * Adds everything typed in this edit to the undo history, as one step.
   * Call it before an undo or redo, so these see the edit.
   * @fires module:svgcanvas.SvgCanvas#event:changed
   * @returns {void}
   */
  recordEdit () {
    const isEdited = this.#isEdited()
    const oldText = this.#oldText
    this.#oldText = null
    if (isEdited) {
      this.canvas.addCommandToHistory(new ChangeElementCommand(this.#curtext, { '#text': oldText }))
      this.canvas.call('changed', [this.#curtext])
    }
  }

  /**
   * @param {external:MouseEvent} evt
   * @param {Element} mouseTarget
   * @param {Float} startX
   * @param {Float} startY
   * @returns {void}
   */
  mouseDown (evt, mouseTarget, startX, startY) {
    if (!this.#curtext) return
    const pt = this.#screenToPt(startX, startY)

    this.#textinput.focus()
    this.#setCursorFromPoint(pt.x, pt.y)
    this.#lastX = startX
    this.#lastY = startY

    // TODO: Find way to block native selection
  }

  /**
   * @param {Float} mouseX
   * @param {Float} mouseY
   * @returns {void}
   */
  mouseMove (mouseX, mouseY) {
    if (!this.#curtext) return
    const pt = this.#screenToPt(mouseX, mouseY)
    this.#setEndSelectionFromPoint(pt.x, pt.y)
  }

  /**
   * @param {external:MouseEvent} evt
   * @param {Float} mouseX
   * @param {Float} mouseY
   * @returns {void}
   */
  mouseUp (evt, mouseX, mouseY) {
    if (!this.#curtext) return
    const pt = this.#screenToPt(mouseX, mouseY)

    this.#setEndSelectionFromPoint(pt.x, pt.y, true)

    // TODO: Find a way to make this work: Use transformed BBox instead of evt.target
    // if (lastX === mouseX && lastY === mouseY
    //   && !rectsIntersect(transbb, {x: pt.x, y: pt.y, width: 0, height: 0})) {
    //   this.toSelectMode(true);
    // }

    if (
      !this.#curtext.contains(evt.target) &&
      !this.#isOnLines(pt) &&
      mouseX < this.#lastX + 2 &&
      mouseX > this.#lastX - 2 &&
      mouseY < this.#lastY + 2 &&
      mouseY > this.#lastY - 2
    ) {
      this.toSelectMode(true)
    }
  }

  /**
   * @param {Integer} index
   * @returns {void}
   */
  setCursor (index) {
    this.#setCursor(index)
  }

  /**
   * @returns {boolean} Whether this canvas has a live text input
   */
  isEditing () {
    return Boolean(this.#curtext && this.#textinput && this.canvas.getCurrentMode() === 'textedit')
  }

  /**
   * @returns {Integer} The position of the caret in the text
   */
  getCaret () {
    return this.#textinput.selectionEnd
  }

  /**
   * @param {Float} x
   * @param {Float} y
   * @returns {void}
   */
  toEditMode (x, y) {
    this.#allowDbl = false
    this.canvas.setCurrentMode('textedit')
    this.canvas.selectorManager.requestSelector(this.#curtext).showGrips(false)
    // Make selector group accept clicks
    /* const selector = */ this.canvas.selectorManager.requestSelector(this.#curtext) // Do we need this? Has side effect of setting lock, so keeping for now, but next line wasn't being used
    // const sel = selector.selectorRect;

    this.init()

    this.#curtext.style.cursor = 'text'
    this.#oldText = getTextState(this.#curtext)

    // if (supportsEditableText()) {
    //   curtext.setAttribute('editable', 'simple');
    //   return;
    // }

    if (arguments.length === 0) {
      this.#setCursor()
    } else {
      const pt = this.#screenToPt(x, y)
      this.#setCursorFromPoint(pt.x, pt.y)
    }

    setTimeout(() => {
      this.#allowDbl = true
    }, 300)
  }

  /**
   * @param {boolean|Element} selectElem
   * @fires module:svgcanvas.SvgCanvas#event:selected
   * @returns {void}
   */
  toSelectMode (selectElem) {
    if (!this.#curtext) return
    clearInterval(this.#blinker)
    this.#blinker = null
    if (this.#selblock) {
      this.#selblock.setAttribute('display', 'none')
    }
    if (this.#cursor) {
      this.#cursor.setAttribute('visibility', 'hidden')
    }
    this.#curtext.style.cursor = 'move'
    // A text that only has a title stays, unless its words were deleted just now
    const isEmpty = !this.#curtext.textContent || (this.#isEdited() && !getTextValue(this.#curtext))
    if (isEmpty && this.#oldText) {
      // The empty text gets deleted, and undoing that brings the words back
      setTextState(this.#curtext, this.#oldText)
      this.#oldText = null
    } else {
      this.recordEdit()
    }
    // Only now: in select mode, the change would press the select tool, also
    // when the edit ends because another tool was picked.
    this.canvas.setCurrentMode('select')

    if (selectElem) {
      this.canvas.clearSelection()
      this.#curtext.style.cursor = 'move'

      this.canvas.call('selected', [this.#curtext])
      this.canvas.addToSelection([this.#curtext], true)
    }
    if (isEmpty) {
      // No content, so delete
      this.canvas.deleteSelectedElements()
    }

    this.#textinput.blur()

    this.#curtext = false

    // if (supportsEditableText()) {
    //   curtext.removeAttribute('editable');
    // }
  }

  /**
   * @param {Element} elem
   * @returns {void}
   */
  setInputElem (elem) {
    this.#textinput = elem
  }

  /**
   * @returns {void}
   */
  clear () {
    if (this.isEditing()) {
      this.toSelectMode()
    }
  }

  /**
   * @param {string} [value] Text supplied by setTextContent
   * @returns {void}
   */
  init (value) {
    if (!this.#curtext) {
      return
    }
    // if (supportsEditableText()) {
    //   curtext.select();
    //   return;
    // }

    if (!this.#curtext.parentNode) {
      // Result of the ffClone, need to get correct element
      const selectedElements = this.canvas.getSelectedElements()
      this.#curtext = selectedElements[0]
      this.canvas.selectorManager.requestSelector(this.#curtext).showGrips(false)
    }

    // Typing already updated the input. Preserve its selection in that case.
    if (value !== undefined && this.#textinput.value !== value) this.#textinput.value = value
    this.#textbb = utilsGetBBox(this.#curtext)

    // Calculate accumulated transform matrix including all parent groups
    // This fixes the issue where text cursor appears in wrong position
    // when editing text inside a group with transforms
    this.#matrix = this.#getAccumulatedMatrix(this.#curtext)

    this.#graphemeBounds = null
    this.#chardata = []
    this.#drawnChars = []
    this.#lines = []
    this.#textinput.focus()

    this.#curtext.removeEventListener('dblclick', this.#selectWord)
    this.#curtext.addEventListener('dblclick', this.#selectWord)

    const lines = getTextLines(this.#curtext)
    if (lines) {
      const lineHeight = LINE_HEIGHT * parseFloat(window.getComputedStyle(this.#curtext).fontSize)
      const filled = lines.findIndex((line) => line.textContent)
      const box = filled < 0 ? this.#textbb : lines[filled].getExtentOfChar(0)
      lines.forEach((line, i) => {
        const y = line.textContent
          ? line.getExtentOfChar(0).y
          : box.y + (i - Math.max(filled, 0)) * lineHeight
        this.#addLine(line, line.x.baseVal.getItem(0).value, y, box.height)
      })
    } else {
      const { x, y, width, height } = this.#textbb
      this.#addLine(this.#curtext, x + width / 2, y, height)
    }
    this.#setSelection(this.#textinput.selectionStart, this.#textinput.selectionEnd, true)
  }
}

// Keep the most recently initialized editor available to direct module users.
export let textActionsMethod = new TextActions()
