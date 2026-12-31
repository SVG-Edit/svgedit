/**
 * Moving shapes together with the elements that are drawn from them.
 * @module linked-moves
 * @license MIT
 */

import { NS } from './namespaces.js'
import { getElement, getHref, getRefElem, resolveHrefId, setHref } from './utilities.js'
import { getTransformList, transformListToTransform } from './math.js'
import { ChangeElementCommand } from './history.js'
import { isChrome, isWebkit } from '../common/browser.js'

// Their content is only drawn where something refers to it
const definitions = 'defs, symbol, clipPath, mask, marker, pattern'
const artwork = 'a, circle, ellipse, foreignObject, g, image, line, path, polygon, polyline, rect, svg, switch, text, use'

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

// The elements that one is drawn from. A symbol, nested SVG or switch can scale, clip or hide some of them.
const getParts = (elem, root) => {
  if (elem.matches('g, a')) return Array.from(elem.children).filter(child => child.matches(artwork))
  if (elem.localName === 'use') return [getTarget(elem, root)]
  return elem.localName === 'text' ? [getTextSource(elem, root)] : []
}

// Whether a clip path, mask or filter stays in place while the content of the element
// moves. Only one in units of the bounding box is sure to move along.
const hasFixedArea = (elem, root) => {
  const { clipPath, maskImage, filter } = getComputedStyle(elem)
  const isFixed = (value, isInBoxUnits) => {
    if (!value || value === 'none') return false
    const ref = getRefElem(value, root)
    return !ref || !isInBoxUnits(ref)
  }
  return isFixed(clipPath, ref => ref.getAttribute('clipPathUnits') === 'objectBoundingBox') ||
    isFixed(maskImage, ref => ref.getAttribute('maskContentUnits') === 'objectBoundingBox' && ref.getAttribute('maskUnits') !== 'userSpaceOnUse') ||
    isFixed(filter, ref => ref.getAttribute('filterUnits') !== 'userSpaceOnUse')
}

const getMatrix = elem => {
  const css = getComputedStyle(elem).transform
  if (css && css !== 'none') return new DOMMatrix(css)
  // A style can reset the attribute, but Safari always reports "none" for an attribute
  if (css && !(isWebkit() && !isChrome())) return { a: 1, b: 0, c: 0, d: 1 }
  return transformListToTransform(getTransformList(elem)).matrix
}

// A distance only needs the part of a matrix without its offset
const multiply = (m, n) => ({
  a: m.a * n.a + m.c * n.b,
  b: m.b * n.a + m.d * n.b,
  c: m.a * n.c + m.c * n.d,
  d: m.b * n.c + m.d * n.d
})

const isSameCarrier = (m, n) => m && n && m.source === n.source && ['a', 'b', 'c', 'd'].every(key => m.matrix[key] === n.matrix[key])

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
  // An element that does not move itself is still drawn in another place if all of its
  // parts move along with the same source by the same distance, and nothing crops them
  const carriers = new Map()
  const getPartsCarrier = elem => {
    const [carrier, ...others] = getParts(elem, root).map(getCarrier)
    return carrier && others.every(other => isSameCarrier(carrier, other)) && !hasFixedArea(elem, root) ? carrier : null
  }
  const getCarrier = elem => {
    if (!elem) return null
    if (moving.has(elem)) return { source: elem, matrix: { a: 1, b: 0, c: 0, d: 1 } }
    if (carriers.has(elem)) return carriers.get(elem)
    carriers.set(elem, null) // Ends a loop of references, which is not drawn
    // The parts of a moving group stay in place inside of it
    const carrier = isInMovingGroup(elem) ? null : getPartsCarrier(elem)
    if (!carrier) return null
    if (elem.localName === 'text') texts.push(elem)
    const result = { source: carrier.source, matrix: multiply(getMatrix(elem), carrier.matrix) }
    carriers.set(elem, result)
    return result
  }

  const labels = new Set(Array.from(root.getElementsByTagNameNS(NS.SVG, 'textPath'), path => path.closest('text')))
  for (const elem of [...root.getElementsByTagNameNS(NS.SVG, 'use'), ...labels]) {
    if (!elem || (!moving.has(elem) && !isInMovingGroup(elem))) continue
    const carrier = getPartsCarrier(elem)
    if (!carrier || carrier.source === elem) continue
    const { source, matrix } = carrier
    if (moving.has(elem)) {
      const own = multiply(getMatrix(elem), matrix)
      // A drag can move elements with other parents by another distance
      const rests = elem.parentElement === source.parentElement && own.a === 1 && own.b === 0 && own.c === 0 && own.d === 1
      followers.set(elem, { source, matrix: own, rests })
    } else {
      nested.push({ elem, source, matrix, transform: elem.getAttribute('transform') })
    }
    if (elem.localName === 'text') texts.push(elem)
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
