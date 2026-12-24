/**
 * Text with several lines. SVG has no line breaks, so each line is a `tspan`
 * that starts at the `x` of the text, one line height below the line before it.
 * A single line stays plain text.
 * @module text-lines
 * @license MIT
 */

import { NS } from './namespaces.js'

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
    return i === 0 || !line.textContent || /^[\d.]+em$/.test(line.getAttribute('dy'))
  })
  return areLines ? lines : null
}

/**
 * @function module:text-lines.getTextValue
 * @param {Element} elem
 * @returns {string} The text, with a line break between its lines
 */
export const getTextValue = (elem) => {
  const lines = getTextLines(elem)
  return lines ? lines.map((line) => line.textContent).join('\n') : elem.textContent
}

/**
 * @function module:text-lines.setTextValue
 * @param {Element} elem
 * @param {string} value - May have line breaks
 * @returns {void}
 */
export const setTextValue = (elem, value) => {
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
 * Moves the lines along after the `x` of their text changed.
 * @function module:text-lines.alignTextLines
 * @param {Element} elem
 * @returns {void}
 */
export const alignTextLines = (elem) => {
  const x = elem.getAttribute('x') || '0'
  getTextLines(elem)?.forEach((line) => line.setAttribute('x', x))
}
