/**
 * Text with several lines. SVG has no line breaks, so each line is a `tspan`
 * that starts at the `x` of the text, one line height below the line before it.
 * A single line stays plain text.
 * @module text-lines
 * @license MIT
 */

import { NS } from './namespaces.js'
import { getTextNodes, getVisibleText, setVisibleText } from './text-content.js'

/** Distance between two lines, in `em`. */
export const LINE_HEIGHT = 1.2

/**
 * Any other attribute is a style or position that would be lost in an edit.
 * The editor itself adds an `id` and `pointer-events` to elements it opens.
 * @param {Attr} attr
 * @returns {boolean}
 */
const isLineAttribute = ({ name, value }) => ['x', 'dy', 'id'].includes(name) ||
  (name === 'style' && /^\s*pointer-events:[^;]*;?\s*$/.test(value))

/**
 * @function module:text-lines.getTextLines
 * @param {Element} elem
 * @returns {Element[]|null} The `tspan` of each line, or `null` for any other
 * text, such as one line or a text with styled parts
 */
export const getTextLines = (elem) => {
  if (elem?.tagName !== 'text' || elem.childNodes.length < 2) return null
  const lines = [...elem.childNodes]
  const x = lines[0].getAttribute?.('x')
  const areLines = Boolean(x) && lines.every((line, i) => {
    if (line.nodeType !== 1 || line.tagName !== 'tspan' || line.children.length) return false
    if (line.getAttribute('x') !== x || ![...line.attributes].every(isLineAttribute)) return false
    // The browser ignores the dy of an empty line, so the next one has it.
    return i === 0 || /^[\d.]+em$/.test(line.getAttribute('dy')) || !(line.textContent || line.hasAttribute('dy'))
  })
  return areLines ? lines : null
}

/**
 * @param {Element} elem
 * @returns {boolean} Whether the text has elements that an edit has to keep,
 * such as styled parts or lines made in another program
 */
const hasOwnElements = (elem) => elem?.tagName === 'text' && Boolean(elem.firstElementChild) && !getTextLines(elem)

/**
 * @function module:text-lines.getTextValue
 * @param {Element} elem
 * @returns {string} The text, with a line break between its lines. The
 * indentation of the SVG source is left out.
 */
export const getTextValue = (elem) => {
  const lines = getTextLines(elem)
  if (lines) return lines.map((line) => line.textContent).join('\n')
  return elem.tagName === 'text' ? getVisibleText(elem) : elem.textContent
}

/**
 * @function module:text-lines.setTextValue
 * @param {Element} elem
 * @param {string} value - May have line breaks. They become spaces in a text
 * with styled parts or lines made in another program.
 * @param {Integer} [caret] - Where the caret is after typing
 * @returns {void}
 */
export const setTextValue = (elem, value, caret) => {
  if (hasOwnElements(elem)) {
    setVisibleText(elem, String(value ?? '').replace(/\r\n?|\n/g, ' '), caret)
    return
  }
  const lines = String(value ?? '').replace(/\r\n?/g, '\n').split('\n')
  if (elem.tagName !== 'text' || lines.length === 1) {
    elem.textContent = lines.join('\n')
    return
  }
  const x = elem.getAttribute('x') || '0'
  let skipped = 0
  elem.replaceChildren(...lines.map((line, i) => {
    const tspan = elem.ownerDocument.createElementNS(NS.SVG, 'tspan')
    tspan.setAttribute('x', x)
    if (i) skipped++
    if (line && skipped) {
      tspan.setAttribute('dy', `${Number((skipped * LINE_HEIGHT).toFixed(2))}em`)
      skipped = 0
    }
    tspan.textContent = line
    return tspan
  }))
}

/**
 * What the undo history keeps of a text: its value, or what each text node says
 * if the value alone can't bring the text back.
 * @typedef {string|string[]} module:text-lines.TextState
 */

/**
 * @function module:text-lines.getTextState
 * @param {Element} elem
 * @returns {module:text-lines.TextState}
 */
export const getTextState = (elem) => {
  const isIndented = elem.tagName === 'text' && !elem.firstElementChild && /[\t\r\n]/.test(elem.textContent)
  return isIndented || hasOwnElements(elem) ? getTextNodes(elem).map(({ data }) => data) : getTextValue(elem)
}

/**
 * @function module:text-lines.setTextState
 * @param {Element} elem
 * @param {module:text-lines.TextState|null} [state]
 * @returns {void}
 */
export const setTextState = (elem, state) => {
  if (!Array.isArray(state)) {
    setTextValue(elem, state)
  } else if (hasOwnElements(elem)) {
    getTextNodes(elem).forEach((node, i) => { node.data = state[i] ?? '' })
  } else {
    elem.textContent = state.join('')
  }
}

/**
 * Moves the lines along after the `x` of their text changed.
 * @function module:text-lines.alignTextLines
 * @param {Element} elem
 * @returns {void}
 */
export const alignTextLines = (elem) => {
  const x = elem.getAttribute('x') || '0'
  getTextLines(elem)?.forEach((line) => line.setAttribute('x', x))
}
