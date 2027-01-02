/**
 * Combine shapes into one path.
 * @module combine
 * @license MIT
 */

import {
  arcSegmentToCubics,
  commandsFromPathData,
  FillRule,
  PathBoolean,
  PathBooleanOperation,
  pathFromCommands,
  pathToCommands
} from 'path-bool'
import { NS } from './namespaces.js'
import { getGradientAttribute } from './coords.js'
import { reorientGrads } from './path.js'
import { getBBox, getHref, getLocalHrefId, getPathDFromElement, getRefElem } from './utilities.js'

const operations = {
  union: PathBooleanOperation.Union,
  subtract: PathBooleanOperation.Difference,
  intersect: PathBooleanOperation.Intersection,
  exclude: PathBooleanOperation.Exclusion
}

const shapes = ['circle', 'ellipse', 'path', 'polygon', 'polyline', 'rect']

// They describe the outline of the shape, which changes. The last ones are from stars and polygons.
const outlineAttributes = [
  'cx', 'cy', 'd', 'height', 'points', 'r', 'rx', 'ry', 'width', 'x', 'y',
  'edge', 'orient', 'point', 'r2', 'radialshift', 'shape', 'sides', 'starRadiusMultiplier', 'strokeWidth'
]

// What a style sheet can give to a shape by the name of its element, like `rect { fill: red }`
const styleProperties = [
  'clip-path', 'color', 'display', 'fill', 'fill-opacity', 'fill-rule', 'filter', 'marker-end', 'marker-mid', 'marker-start',
  'mix-blend-mode', 'opacity', 'paint-order', 'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap',
  'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width', 'transform', 'vector-effect', 'visibility'
]

/**
 * @function module:combine.init
 * @param {module:svgcanvas.SvgCanvas} canvas
 * @returns {void}
 */
export const init = canvas => {
  canvas.canCombineSelectedElements = () => canCombineSelectedElements(canvas)
  canvas.combineSelectedElements = operation => combineSelectedElements(canvas, operation)
}

const getSelection = canvas => canvas.getSelectedElements().filter(Boolean)

/**
 * @function module:combine.SvgCanvas#canCombineSelectedElements
 * @param {module:svgcanvas.SvgCanvas} canvas
 * @returns {boolean} Whether several elements are selected and all of them are shapes with an area
 */
const canCombineSelectedElements = canvas => {
  const elems = getSelection(canvas)
  return elems.length > 1 && elems.every(elem => {
    if (!shapes.includes(elem.localName)) return false
    // Without an area, there is nothing to combine
    const box = getBBox(elem)
    return Boolean(box?.width && box.height)
  })
}

const isSamePoint = (a, b) => a[0] === b[0] && a[1] === b[1]

/**
 * The area of an open sub-path is the one that it has with a line back to its start.
 * @param {string} d
 * @returns {Array} The segments of a path with only closed sub-paths
 */
const getClosedSegments = d => {
  const subPaths = []
  for (const command of commandsFromPathData(d)) {
    if (/m/i.test(command[0])) subPaths.push([])
    subPaths.at(-1).push(command)
  }

  let end = [0, 0]
  return subPaths.flatMap(([move, ...commands]) => {
    const start = move[0] === 'M' ? move[1] : [end[0] + move[1], end[1] + move[2]]
    const segments = [...pathFromCommands([['M', start], ...commands])]
    end = segments.at(-1)?.at(-1) ?? start
    if (!isSamePoint(start, end)) segments.push(['L', end, start])
    return segments
  })
}

/**
 * @param {Array} segments
 * @param {DOMMatrix|SVGMatrix} matrix
 * @returns {Array} The segments after the matrix is applied to them
 */
const transformSegments = (segments, { a, b, c, d, e, f }) => {
  const isAbout = (value, expected) => Math.abs(value - expected) < 1e-9
  if (isAbout(a, 1) && isAbout(b, 0) && isAbout(c, 0) && isAbout(d, 1)) {
    if (isAbout(e, 0) && isAbout(f, 0)) return segments
  } else {
    segments = segments.flatMap(segment => segment[0] === 'A' ? arcSegmentToCubics(segment) : [segment])
  }
  // Every array in a segment is a point
  return segments.map(segment => segment.map(value =>
    Array.isArray(value) ? [a * value[0] + c * value[1] + e, b * value[0] + d * value[1] + f] : value
  ))
}

// The calculation takes about 2 seconds when so many pairs of lines cross. A pair with a curve takes longer.
const maxCost = 15000
const curveCost = 2.5

/**
 * The time of the calculation depends on how many segments overlap, much more than on how many there are.
 * @param {Array[]} paths - The segments of each path
 * @returns {boolean} Whether so many segments overlap that the calculation would block the page for too long
 */
const isTooComplex = paths => {
  const boxes = paths.flat().map(segment => {
    // Every array in a segment is a point. An arc can go further than its points.
    const points = segment.filter(Array.isArray)
    const margin = segment[0] === 'A' ? 2 * Math.max(segment[2], segment[3]) : 0
    const [xs, ys] = [0, 1].map(i => points.map(point => point[i]))
    return {
      isLine: segment[0] === 'L',
      left: Math.min(...xs) - margin,
      right: Math.max(...xs) + margin,
      top: Math.min(...ys) - margin,
      bottom: Math.max(...ys) + margin
    }
  }).sort((a, b) => a.left - b.left)

  let cost = 0
  for (const [i, { isLine, right, top, bottom }] of boxes.entries()) {
    for (let j = i + 1; j < boxes.length && boxes[j].left <= right; j++) {
      if (boxes[j].top > bottom || boxes[j].bottom < top) continue
      cost += isLine && boxes[j].isLine ? 1 : curveCost
      if (cost > maxCost) return true
    }
  }
  return false
}

// Leave out the noise of the calculation, like in 99.99999999999999
const toText = number => Number(Number(number.toPrecision(9)).toFixed(8))

/**
 * @param {Array} path - Segments of closed sub-paths
 * @returns {string} The `d` attribute
 */
const getPathData = path => {
  const subPaths = []
  for (const command of pathToCommands(path)) {
    if (command[0] === 'M') subPaths.push([])
    subPaths.at(-1).push(command)
  }
  return subPaths.map(commands => {
    // Z draws the last line
    const [letter, point] = commands.at(-1)
    if (letter === 'L' && isSamePoint(point.map(toText), commands[0][1].map(toText))) commands.pop()
    return commands.map(([letter, ...values]) => letter + values.flat().map(value => toText(Number(value))).join(' ')).join('') + 'Z'
  }).join('')
}

/**
 * @param {SVGGeometryElement} elem
 * @returns {DOMMatrix|SVGMatrix} The matrix from the coordinates of the shape to the screen
 * @throws {Error} When the shape is scaled to 0. Firefox gives the identity matrix for it.
 */
const getScreenMatrix = elem => {
  for (let node = elem; node?.namespaceURI === NS.SVG; node = node.parentNode) {
    const { transform } = getComputedStyle(node)
    if (!transform || transform === 'none') continue
    const { a, b, c, d } = new DOMMatrix(transform)
    if (a * d === b * c) throw new Error(`The element ${node.id} is scaled to 0`)
  }
  return elem.getScreenCTM()
}

/**
 * Give a path the look of the shape that it replaces. Both are in the drawing.
 * @param {SVGPathElement} path
 * @param {SVGGeometryElement} elem
 * @returns {void}
 */
const copyLook = (path, elem) => {
  const [from, to] = [getComputedStyle(elem), getComputedStyle(path)]
  for (const name of styleProperties) {
    const value = from.getPropertyValue(name)
    if (value !== to.getPropertyValue(name)) path.style.setProperty(name, value)
  }

  // Dashes are measured in it, so it changes along with the length of the outline
  const pathLength = Number(elem.getAttribute('pathLength'))
  if (pathLength > 0) {
    const scale = path.getTotalLength() / elem.getTotalLength()
    if (Number.isFinite(scale)) path.setAttribute('pathLength', toText(pathLength * scale))
  }
}

/**
 * A gradient is measured in the bounds of its shape by default. Give a path with
 * other bounds its own copy, which paints the same place.
 * @param {module:svgcanvas.SvgCanvas} canvas
 * @param {SVGPathElement} path
 * @param {module:utilities.BBoxObject} from - The bounds that the gradients are measured in now
 * @returns {SVGGradientElement[]} The copies
 */
const keepGradients = (canvas, path, from) => {
  const to = getBBox(path)
  if (['x', 'y', 'width', 'height'].every(name => Math.abs(from[name] - to[name]) < 1e-3)) return []

  const root = canvas.getSvgRoot()
  const getPaint = type => getRefElem(getComputedStyle(path).getPropertyValue(type), root)
  const types = ['fill', 'stroke'].filter(type => {
    const paint = getPaint(type)
    return /^(linear|radial)Gradient$/.test(paint?.localName) &&
      getGradientAttribute(paint, 'gradientUnits', root) !== 'userSpaceOnUse'
  })
  reorientGrads(path, root.createSVGMatrix(), from, types, canvas)
  return types.map(getPaint)
}

/**
 * @param {module:svgcanvas.SvgCanvas} canvas
 * @returns {Set<string>} The IDs that links in the drawing refer to, for example of the shapes that a `use` shows
 */
const getLinkedIds = canvas => new Set(
  [...canvas.getSvgContent().querySelectorAll('*')].map(elem => getLocalHrefId(getHref(elem))).filter(Boolean)
)

/**
 * Replace the selected shapes by one path. It has the place, the transform, the
 * ID and the look of the shape at the bottom.
 * @function module:combine.SvgCanvas#combineSelectedElements
 * @param {module:svgcanvas.SvgCanvas} canvas
 * @param {"union"|"subtract"|"intersect"|"exclude"} operation - `subtract` removes the other shapes from the one at the
 *   bottom, and `exclude` removes the areas where an even number of shapes overlap
 * @fires module:svgcanvas.SvgCanvas#event:changed
 * @throws {Error} When the outline of a shape can't be read, or a `RangeError` when the outlines are too complex.
 *   The drawing is not changed then.
 * @returns {SVGPathElement|null} The new path, or `null` when other elements are selected or nothing would be left.
 *   The drawing is not changed then.
 */
const combineSelectedElements = (canvas, operation) => {
  if (!Object.hasOwn(operations, operation) || !canCombineSelectedElements(canvas)) return null

  const elems = getSelection(canvas).sort((a, b) =>
    a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
  )
  const [bottom] = elems

  // Calculate in the coordinates of the bottom shape, so that its transform can stay
  const toBottom = getScreenMatrix(bottom).inverse()
  const paths = elems.map(elem => {
    const segments = getClosedSegments(getPathDFromElement(elem) ?? '')
    return {
      path: elem === bottom ? segments : transformSegments(segments, toBottom.multiply(getScreenMatrix(elem))),
      fillRule: getComputedStyle(elem).fillRule === 'evenodd' ? FillRule.EvenOdd : FillRule.NonZero
    }
  })
  if (isTooComplex(paths.map(({ path }) => path))) throw new RangeError('The shapes are too complex to combine')
  const d = new PathBoolean(paths).get(operations[operation]).map(getPathData).join('')
  if (!d) return null

  const { BatchCommand, InsertElementCommand, MoveElementCommand, RemoveElementCommand } = canvas.history
  const batchCmd = new BatchCommand('Combine Elements')

  const path = document.createElementNS(NS.SVG, 'path')
  for (const { name, namespaceURI, value } of bottom.attributes) {
    if (!outlineAttributes.includes(name)) path.setAttributeNS(namespaceURI, name, value)
  }
  path.setAttribute('d', d)
  path.append(...[...bottom.cloneNode(true).childNodes])

  canvas.clearSelection()
  bottom.before(path)
  copyLook(path, bottom)
  for (const gradient of keepGradients(canvas, path, getBBox(bottom))) {
    batchCmd.addSubCommand(new InsertElementCommand(gradient))
  }
  batchCmd.addSubCommand(new InsertElementCommand(path))

  const remove = elem => {
    const { nextSibling, parentNode } = elem
    elem.remove()
    batchCmd.addSubCommand(new RemoveElementCommand(elem, nextSibling, parentNode))
  }
  const linkedIds = getLinkedIds(canvas)
  // Linked copies of an `a` that only shows removed shapes need all of it, also its styles and definitions
  const removed = new Set(elems.map(elem => {
    const { parentNode } = elem
    return parentNode.localName === 'a' && linkedIds.has(parentNode.id) &&
      [...parentNode.children].every(node => elems.includes(node) || !node.matches(`${canvas.getVisElems()},switch`))
      ? parentNode
      : elem
  }))
  for (const { id } of elems) canvas.removePath_(id)
  for (const elem of removed) {
    const { nextSibling, parentNode } = elem
    if (elem !== bottom && linkedIds.has(elem.id)) {
      // A linked copy still needs it
      const content = canvas.getSvgContent()
      // Not the first `defs` in the drawing, as that can be inside of `elem`
      let defs = [...content.children].find(({ localName }) => localName === 'defs')
      if (!defs) {
        defs = document.createElementNS(NS.SVG, 'defs')
        content.insertBefore(defs, content.firstElementChild?.nextSibling ?? null)
        batchCmd.addSubCommand(new InsertElementCommand(defs))
      }
      defs.append(elem)
      batchCmd.addSubCommand(new MoveElementCommand(elem, nextSibling, parentNode))
    } else {
      remove(elem)
    }
    // Don't leave an empty link behind
    if (parentNode.localName === 'a' && [...parentNode.children].every(node => node.matches('title,desc,metadata'))) {
      remove(parentNode)
    }
  }

  canvas.addCommandToHistory(batchCmd)
  canvas.selectOnly([path], true)
  canvas.call('changed', [path])
  return path
}
