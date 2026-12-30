/**
 * Moving shapes together with the elements that are drawn from them.
 * @module linked-moves
 * @license MIT
 */

import { NS } from './namespaces.js'
import { getElement, getHref, resolveHrefId, setHref } from './utilities.js'
import { getTransformList, transformListToTransform } from './math.js'
import { ChangeElementCommand } from './history.js'

// Their content is only drawn where something refers to it
const definitions = 'defs, symbol, clipPath, mask, marker, pattern'

const getTarget = (link, root) => {
  const href = getHref(link)
  return href?.startsWith('#') ? getElement(resolveHrefId(href, root), root) : null
}

// The path that all of the text is on. A transform would also move words that are not on it.
const getTextSource = (text, root) => {
  const sources = new Set()
  for (const path of text.getElementsByTagNameNS(NS.SVG, 'textPath')) {
    sources.add(path.hasAttribute('path') ? null : getTarget(path, root))
  }
  if (sources.size !== 1) return null
  const walker = text.ownerDocument.createTreeWalker(text, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const { data, parentElement } = walker.currentNode
    if (data.trim() && !parentElement.closest('textPath, title, desc, metadata')) return null
  }
  return [...sources][0]
}

const getMatrix = elem => {
  const css = getComputedStyle(elem).transform
  return css && css !== 'none' ? new DOMMatrix(css) : transformListToTransform(getTransformList(elem)).matrix
}

// A distance only needs the part of a matrix without its offset
const multiply = (m, n) => ({
  a: m.a * n.a + m.c * n.b,
  b: m.b * n.a + m.d * n.b,
  c: m.a * n.c + m.c * n.d,
  d: m.b * n.c + m.d * n.d
})

const applyToOffset = ({ a, b, c, d }, { x, y }) => ({ x: a * x + c * y, y: b * x + d * y })

/**
 * A `use` and text on a path are drawn from another element, so they already move
 * along with it. This finds those that would move again by themselves or with their group.
 * @function module:linked-moves.findLinkedMoves
 * @param {module:svgcanvas.SvgCanvas} canvas
 * @param {Element[]} elems - The elements that move
 * @returns {{
 *   followers: Map<Element, {source: Element, matrix: {a: Float, b: Float, c: Float, d: Float}, rests: boolean}>,
 *   nested: Array<{elem: Element, source: Element, matrix: {a: Float, b: Float, c: Float, d: Float}, transform: string|null}>,
 *   texts: Element[]
 * }} The moving elements with a moving source, those inside of the moving elements, and
 * the text among both. The first ones can rest if the move of their source is all they need.
 * The matrix turns the move of the source into the move that the element gets from it.
 */
export const findLinkedMoves = (canvas, elems) => {
  const root = canvas.getSvgContent()
  const moving = new Set(elems.filter(Boolean))
  const followers = new Map()
  const nested = []
  const texts = []
  if (moving.size < 2) return { followers, nested, texts }

  const isInMovingGroup = elem => {
    let parent = elem.parentElement
    while (parent && !moving.has(parent)) parent = parent.parentElement
    return Boolean(parent) && !elem.closest(definitions)
  }
  const add = (elem, source) => {
    let matrix = { a: 1, b: 0, c: 0, d: 1 }
    // The source can be an instance that only moves because its own source does
    const seen = new Set([elem])
    while (source?.localName === 'use' && !moving.has(source)) {
      // One in a moving group keeps its content in place, and a loop is not drawn
      if (seen.has(source) || isInMovingGroup(source)) return false
      seen.add(source)
      matrix = multiply(matrix, getMatrix(source))
      source = getTarget(source, root)
    }
    if (source === elem || !moving.has(source)) return false
    if (moving.has(elem)) {
      matrix = multiply(getMatrix(elem), matrix)
      const { a, b, c, d } = matrix
      followers.set(elem, { source, matrix, rests: a === 1 && b === 0 && c === 0 && d === 1 })
      return true
    }
    if (!isInMovingGroup(elem)) return false
    nested.push({ elem, source, matrix, transform: elem.getAttribute('transform') })
    return true
  }
  for (const use of root.getElementsByTagNameNS(NS.SVG, 'use')) add(use, getTarget(use, root))
  const labels = new Set(Array.from(root.getElementsByTagNameNS(NS.SVG, 'textPath'), path => path.closest('text')))
  for (const text of labels) {
    if (text && add(text, getTextSource(text, root))) texts.push(text)
  }
  return { followers, nested, texts }
}

/**
 * Chrome does not lay out text again when only the `transform` of its path changes.
 * @function module:linked-moves.refreshTexts
 * @param {Element[]} [texts]
 * @returns {void}
 */
export const refreshTexts = (texts = []) => {
  for (const text of texts) {
    for (const path of text.getElementsByTagNameNS(NS.SVG, 'textPath')) setHref(path, getHref(path))
  }
}

/**
 * @function module:linked-moves.getOwnOffset
 * @param {{source: Element, matrix: {a: Float, b: Float, c: Float, d: Float}}|undefined} follower
 * @param {module:math.XYObject} offset - How far the element should move
 * @param {module:math.XYObject} sourceOffset - How far its source moves
 * @returns {module:math.XYObject} The part of the offset that does not come from the source
 */
export const getOwnOffset = (follower, { x, y }, sourceOffset) => {
  if (!follower) return { x, y }
  const inherited = applyToOffset(follower.matrix, sourceOffset)
  return { x: x - inherited.x, y: y - inherited.y }
}

const restoreTransform = ({ elem, transform }) => {
  // Chrome can still have to write a change of the list to the attribute, and
  // would not remove the attribute before that
  elem.setAttribute('transform', transform ?? '')
  if (transform === null) elem.removeAttribute('transform')
}

const shiftBack = (elem, { x, y }) => {
  const list = getTransformList(elem)
  const count = list.numberOfItems
  const last = count ? list.getItem(count - 1) : null
  // Extend the translate of the previous move instead of adding one for each
  if (last?.type === SVGTransform.SVG_TRANSFORM_TRANSLATE) {
    const [left, top] = [last.matrix.e - x, last.matrix.f - y]
    if (left || top) last.setTranslate(left, top)
    else if (count > 1) list.removeItem(count - 1)
    else elem.removeAttribute('transform')
    return
  }
  const shift = elem.ownerSVGElement.createSVGTransform()
  shift.setTranslate(-x, -y)
  list.appendItem(shift)
}

/**
 * An element inside of a moving group gets the whole move from that group. This
 * takes out the move of its source, in the coordinates that both of them share.
 * @function module:linked-moves.cancelSourceMoves
 * @param {Array<{elem: Element, source: Element, matrix: {a: Float, b: Float, c: Float, d: Float}, transform: string|null}>} nested
 * @param {function(Element): module:math.XYObject|undefined} getOffset - How far a source moves
 * @returns {void}
 */
export const cancelSourceMoves = (nested, getOffset) => {
  // Reading the styles in between the changes would make the browser compute them each time
  nested.forEach(restoreTransform)
  const styles = nested.map(({ elem }) => getComputedStyle(elem).transform)
  for (const { elem, source, matrix } of nested) {
    const offset = getOffset(source)
    if (offset?.x || offset?.y) shiftBack(elem, applyToOffset(matrix, offset))
  }
  // A style sheet has priority over the attribute, which would change nothing then
  nested
    .filter(({ elem }, i) => styles[i] && styles[i] !== 'none' && getComputedStyle(elem).transform === styles[i])
    .forEach(restoreTransform)
}

/**
 * @function module:linked-moves.addLinkedChanges
 * @param {module:history.BatchCommand} batchCmd - The command of the move
 * @param {{nested: Array<{elem: Element, transform: string|null}>, texts: Element[]}} links
 * @returns {void}
 */
export const addLinkedChanges = (batchCmd, { nested, texts }) => {
  for (const { elem, transform } of nested) {
    if (elem.getAttribute('transform') !== transform) {
      batchCmd.addSubCommand(new ChangeElementCommand(elem, { transform }))
    }
  }
  refreshTexts(texts)
  batchCmd.movedTexts = texts
}
