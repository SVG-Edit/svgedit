/**
 * Text with several lines. SVG has no line breaks, so each line is a `tspan`
 * that starts at the `x` of the text, one line height below the line before it.
 * A single line stays plain text.
 * @module text-lines
 * @license MIT
 */

import { NS } from './namespaces.js'
import { getTextNodes, getVisibleText, keepsLineBreaks, setVisibleText } from './text-content.js'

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

// A title or description labels the text but does not form a line.
const isMetadata = node => node.nodeName === 'title' || node.nodeName === 'desc'

const hasTextElements = elem => [...elem.children].some(child => !isMetadata(child))

const replaceLines = (elem, lines) => {
  elem.replaceChildren(...[...elem.children].filter(isMetadata), ...lines)
}

/**
 * @function module:text-lines.getTextLines
 * @param {Element} elem
 * @returns {Element[]|null} The `tspan` of each line, or `null` for any other
 * text, such as one line or a text with styled parts
 */
export const getTextLines = (elem) => {
  if (elem?.tagName !== 'text' || elem.childNodes.length < 2) return null
  const lines = [...elem.childNodes].filter(node => !isMetadata(node))
  if (lines.length < 2) return null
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
const hasOwnElements = (elem) => elem?.tagName === 'text' &&
  hasTextElements(elem) && !getTextLines(elem)

/**
 * @function module:text-lines.getTextValue
 * @param {Element} elem
 * @returns {string} The text, with a line break between its lines. The
 * indentation of the SVG source is left out.
 */
export const getTextValue = (elem) => {
  const lines = getTextLines(elem)
  if (lines) return lines.map((line) => line.textContent).join('\n')
  if (elem.tagName !== 'text') return elem.textContent
  if (!hasTextElements(elem) && keepsLineBreaks(elem)) {
    return getTextNodes(elem).map(node => node.data).join('')
  }
  return getVisibleText(elem)
}

/**
 * @param {Element[]} lines
 * @returns {Map<Element, Integer>} How many lines the `dy` of each line goes
 * down. The browser ignores the `dy` of an empty line, so the next one has it.
 */
const getLineSteps = (lines) => {
  let steps = 0
  return new Map(lines.map((line, i) => {
    if (i && (line.textContent || !line.hasAttribute('dy'))) steps++
    if (!line.textContent) return [line, 0]
    const covered = steps
    steps = 0
    return [line, covered]
  }))
}

/**
 * Lines that are still there keep their elements, with their ids and distances.
 * @param {Element} elem
 * @param {string[]} texts - What each line says, at least two
 * @returns {void}
 */
const replaceTextLines = (elem, texts) => {
  const old = getTextLines(elem) ?? []
  const oldSteps = getLineSteps(old)
  const heights = new Map(old.filter(line => oldSteps.get(line)).map(line => (
    [line, parseFloat(line.getAttribute('dy')) / oldSteps.get(line)]
  )))
  const lineHeight = [...heights.values()].find(Boolean) ?? LINE_HEIGHT
  const x = old[0]?.getAttribute('x') ?? (elem.getAttribute('x') || '0')

  // Lines after the change move along, the changed ones are matched in order
  const max = Math.min(old.length, texts.length)
  let start = 0
  while (start < max && old[start].textContent === texts[start]) start++
  let tail = 0
  while (tail < max - start && old.at(-1 - tail).textContent === texts.at(-1 - tail)) tail++
  const rest = old.slice(old.length - tail)
  const changed = old.slice(0, old.length - tail)

  const lines = texts.map((text, i) => {
    const line = (i < texts.length - tail ? changed[i] : rest[i - texts.length + tail]) ??
      elem.ownerDocument.createElementNS(NS.SVG, 'tspan')
    if (!line.hasAttribute('x')) line.setAttribute('x', x)
    if (line.textContent !== text) {
      if (i && !text) line.removeAttribute('dy')
      line.textContent = text
    }
    return line
  })
  getLineSteps(lines).forEach((steps, line) => {
    if (steps === (oldSteps.get(line) ?? 0)) return
    if (steps) {
      line.setAttribute('dy', `${Number((steps * (heights.get(line) ?? lineHeight)).toFixed(2))}em`)
    } else {
      line.removeAttribute('dy')
    }
  })
  replaceLines(elem, lines)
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
  if (elem.tagName === 'text' && lines.length === 1 && elem.firstElementChild) {
    replaceLines(elem, lines)
    return
  }
  if (elem.tagName !== 'text' || lines.length === 1) {
    elem.textContent = lines.join('\n')
    return
  }
  replaceTextLines(elem, lines)
}

/**
 * What the undo history keeps of a text: its lines, what each text node says,
 * or its value if that is enough to bring the text back.
 * @typedef {string|string[]|{line: Element, text: string, dy: string|null}[]} module:text-lines.TextState
 */

/**
 * @function module:text-lines.getTextState
 * @param {Element} elem
 * @returns {module:text-lines.TextState}
 */
export const getTextState = (elem) => {
  const lines = getTextLines(elem)
  if (lines) return lines.map((line) => ({ line, text: line.textContent, dy: line.getAttribute('dy') }))
  const isIndented = elem.tagName === 'text' && [...elem.childNodes].some(node => /[\t\r\n]/.test(node.data ?? ''))
  return isIndented || hasOwnElements(elem) ? getTextNodes(elem).map(({ data }) => data) : getTextValue(elem)
}

/**
 * @function module:text-lines.isTextState
 * @param {Element} elem
 * @param {module:text-lines.TextState} state
 * @returns {boolean} Whether the text still says what it did in that state
 */
export const isTextState = (elem, state) => {
  const [now, then] = [getTextState(elem), state].map((value) => (
    JSON.stringify(value, (key, part) => key === 'line' ? undefined : part)
  ))
  return now === then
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
  } else if (state[0]?.line) {
    replaceLines(elem, state.map(({ line, text, dy }) => {
      line.textContent = text
      if (dy === null) line.removeAttribute('dy')
      else line.setAttribute('dy', dy)
      return line
    }))
  } else if (hasOwnElements(elem)) {
    const nodes = getTextNodes(elem)
    if (!state.length) {
      // Undo the first insertion into an empty styled element, keeping the span.
      nodes.forEach(node => node.remove())
    } else if (!nodes.length) {
      // Redo through the same insertion path as the original edit.
      setTextValue(elem, state.join(''))
    } else {
      nodes.forEach((node, i) => { node.data = state[i] ?? '' })
    }
  } else {
    replaceLines(elem, [state.join('')])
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
