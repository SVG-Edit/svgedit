/**
 * Reads and changes what a `text` element says without touching its elements,
 * such as styled parts or lines made in another program.
 * @module text-content
 * @license MIT
 */

import { NS } from './namespaces.js'

// The text panel supplies lengths in SVG user units. CSS needs a unit.
const textLengths = ['font-size', 'letter-spacing', 'word-spacing']
export const textStyleValue = (name, value) => {
  if (textLengths.includes(name)) {
    const number = String(value).trim().replace(/px$/i, '')
    if (!number || !Number.isFinite(Number(number))) return null
    return Number(number) + 'px'
  }
  if (['font-weight', 'font-style', 'font-family', 'text-anchor'].includes(name)) return value
  return null
}

// A style rule may override an already matching presentation attribute.
export const isTextStyleOverridden = (element, name, value) => {
  if (element?.localName !== 'text') return false
  if (name === 'font-weight' && (value === 'bold' || value === 'normal')) {
    const weight = getComputedStyle(element).fontWeight || element.getAttribute(name)
    return (weight === 'bold' || Number(weight) >= 600) !== (value === 'bold')
  }
  if (name === 'font-style' && (value === 'italic' || value === 'normal')) {
    return (getComputedStyle(element).fontStyle || element.getAttribute(name)) !== value
  }
  const expected = textStyleValue(name, value)
  if (!expected || name === 'font-weight' || name === 'font-style') return false
  const actual = getComputedStyle(element).getPropertyValue(name)
  if (!actual || (actual === 'normal' && expected === '0px')) return false
  return actual.toLowerCase() !== expected.toLowerCase()
}

// Retain the public toggle helper for callers that only handle bold and italic.
export const isFontToggleOverridden = (element, name, value) =>
  ((name === 'font-weight' && ['normal', 'bold'].includes(value)) ||
    (name === 'font-style' && ['normal', 'italic'].includes(value))) &&
  isTextStyleOverridden(element, name, value)

// Trimming or adding indentation between inline elements changes the words.
export const preservesTextSpacing = element => {
  if (element.namespaceURI === NS.HTML || element.localName === 'foreignObject') return true
  if (element.matches('g.layer > title')) {
    // Unwrapping unsupported markup can leave adjacent text nodes in a layer name.
    return Boolean(element.firstElementChild) || element.childNodes.length > 1
  }
  return Boolean(element.closest('text, title, desc'))
}

const segmenter = Intl.Segmenter && new Intl.Segmenter()

/**
 * SVG and the text input use UTF-16 offsets. Return the nearest legal caret
 * positions on both sides of an offset, or the offset itself at a boundary.
 * @param {string} text
 * @returns {function(Integer): {start: Integer, end: Integer}}
 */
export const getGraphemeBounds = text => {
  const parts = segmenter?.segment(text)
  return index => {
    const part = parts?.containing(index)
    if (part && part.index < index) {
      return { start: part.index, end: part.index + part.segment.length }
    }
    // Older browsers can still keep surrogate pairs intact.
    if (!parts && text.codePointAt(index - 1) > 0xFFFF) return { start: index - 1, end: index + 1 }
    return { start: index, end: index }
  }
}

/**
 * @function module:text-content.getTextNodes
 * @param {Element} elem
 * @returns {Text[]} The text nodes that belong to the drawing, in document order
 */
export const getTextNodes = (elem) => {
  return [...elem.childNodes].flatMap(node => {
    if (node.nodeType === 3 || node.nodeType === 4) return [node]
    return node.nodeType === 1 && !['title', 'desc'].includes(node.nodeName) ? getTextNodes(node) : []
  })
}

/**
 * @param {Element} elem
 * @returns {boolean} Whether `xml:space` keeps its spaces
 */
const hasPreservedSpace = (elem) => {
  const space = elem.getAttributeNS(NS.XML, 'space')
  if (space) return space === 'preserve'
  return Boolean(elem.parentElement) && hasPreservedSpace(elem.parentElement)
}

const hasPreservingStyle = (elem) => (
  /^(pre|pre-wrap|pre-line|break-spaces)$/.test(window.getComputedStyle(elem).whiteSpace)
)

/**
 * @function module:text-content.keepsLineBreaks
 * @param {Element} elem
 * @returns {boolean} Whether its style asks for a new line at each line break in
 * the source. Firefox draws these. `xml:space` turns line breaks into spaces.
 */
export const keepsLineBreaks = (elem) => hasPreservingStyle(elem) && !hasPreservedSpace(elem)

/**
 * @param {Text} node
 * @returns {boolean} Whether the spaces and line breaks in the node are content, not indentation
 */
export const keepsSpaces = ({ parentElement }) => hasPreservedSpace(parentElement) || hasPreservingStyle(parentElement)

/**
 * A character of the text as the user sees it.
 * @typedef {PlainObject} module:text-content.Character
 * @property {string} char
 * @property {Text} node - The node it comes from
 * @property {Integer} start - Its start in that node
 * @property {Integer} end - Its end in that node. A line break with its indentation is one space.
 * @property {boolean} keepSpace - Whether it is drawn after another space
 * @property {boolean} isGap - Whether it is only there to lay out the source
 */

/**
 * @function module:text-content.getCharacters
 * @param {Element} elem - A `text` element
 * @returns {module:text-content.Character[]}
 */
export const getCharacters = (elem) => {
  const chars = []
  for (const node of getTextNodes(elem)) {
    const keepSpace = keepsSpaces(node)
    const isIndentation = /^\s*[\r\n]\s*$/.test(node.data)
    // Each match is one UTF-16 unit, like in the text field and the SVG DOM.
    for (const { 0: source, index: start } of node.data.matchAll(keepSpace ? /[^]/g : /[\t\r\n][ \t\r\n]*|[^]/g)) {
      const isBreak = /^[\t\r\n]/.test(source)
      const isGap = isIndentation || (isBreak && !keepSpace)
      if (isGap && !keepSpace) {
        const last = chars.at(-1)
        if (!last || (last.isGap && last.isIndentation)) continue
        if (last.isGap) chars.pop()
      }
      chars.push({ char: isBreak ? ' ' : source, node, start, end: start + source.length, keepSpace, isGap, isIndentation })
    }
  }
  const last = chars.at(-1)
  if (last?.isGap && !last.keepSpace) chars.pop()
  return chars
}

/**
 * @function module:text-content.getVisibleText
 * @param {Element} elem - A `text` element
 * @returns {string} Its text without the indentation of the SVG source
 */
export const getVisibleText = (elem) => getCharacters(elem).map(({ char }) => char).join('')

/**
 * @param {Element} elem - A `text` element
 * @param {module:text-content.Character} [before] - The character before the caret
 * @param {module:text-content.Character} [after] - The character after the caret
 * @returns {{node: Text, start: Integer}|undefined} Where new text belongs
 */
const findInsertionPoint = (elem, before, after) => {
  const nodes = getTextNodes(elem)
  // A line or a styled part that was emptied while editing takes the text back.
  const between = nodes.slice(before ? nodes.indexOf(before.node) + 1 : 0, after ? nodes.indexOf(after.node) : undefined)
  const emptied = between.find(node => !node.data && node.parentNode !== elem)
  if (emptied) return { node: emptied, start: 0 }
  if (after && !after.isGap && (!before || before.isGap)) return after
  if (before) return { node: before.node, start: before.end }
  const node = after?.node ?? nodes.find(({ data }) => !data) ?? nodes[0]
  return node && { node, start: after?.start ?? 0 }
}

/**
 * Changes only the part of the text that differs. The lines and the styled
 * parts of the text keep their elements, also when nothing is left in them.
 * @function module:text-content.setVisibleText
 * @param {Element} elem - A `text` element
 * @param {string} text - The new text
 * @param {Integer} [caret] - Where the caret is after typing. Tells apart equal characters.
 * @returns {void}
 */
export const setVisibleText = (elem, text, caret = 0) => {
  let chars = getCharacters(elem)
  const old = getVisibleText(elem)
  if (old === text) return

  // Drop line breaks next to other text first. They would absorb a typed space.
  const mixed = new Set(chars.filter(({ isGap, isIndentation }) => isGap && !isIndentation).map(({ node }) => node))
  getTextNodes(elem).filter(node => /[\t\r\n]/.test(node.data) && /[^ \t\r\n]/.test(node.data)).forEach(node => mixed.add(node))
  mixed.forEach(node => {
    node.data = chars.filter(char => char.node === node).map(({ char }) => char).join('')
  })
  if (mixed.size) chars = getCharacters(elem)

  const shorter = Math.min(old.length, text.length)
  let tail = 0
  while (tail < Math.min(shorter, text.length - caret) && old.at(-1 - tail) === text.at(-1 - tail)) tail++
  let start = 0
  while (start < shorter - tail && old[start] === text[start]) start++

  // Keep a replacement character in one text node. Even different emoji
  // can share a trailing modifier or half of a UTF-16 surrogate pair.
  const bounds = getGraphemeBounds(text)
  start = bounds(start).start
  tail = text.length - bounds(text.length - tail).end

  const removed = chars.slice(start, old.length - tail)
  const added = text.slice(start, text.length - tail)
  const target = added && (removed.find(({ isGap }) => !isGap) ??
    findInsertionPoint(elem, chars[start - 1], chars[old.length - tail]))
  // Work backwards, so that earlier positions in the same node stay valid.
  removed.reverse().forEach(char => {
    char.node.deleteData(char.start, char.end - char.start)
    if (char === target) char.node.insertData(char.start, added)
  })
  if (target && !removed.includes(target)) {
    target.node.insertData(Math.min(target.start, target.node.length), added)
  } else if (added && !target) {
    const empty = [...elem.querySelectorAll('tspan, textPath, a')].find(part => !part.firstElementChild)
    const parent = empty ?? elem
    parent.append(added)
  }
}
