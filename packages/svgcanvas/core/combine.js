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
import { warn } from '../common/logger.js'
import { getPathDFromElement } from './utilities.js'

const operations = {
  union: PathBooleanOperation.Union,
  subtract: PathBooleanOperation.Difference,
  intersect: PathBooleanOperation.Intersection,
  exclude: PathBooleanOperation.Exclusion
}

const shapes = ['circle', 'ellipse', 'path', 'polygon', 'polyline', 'rect']

// They describe the outline of the shape, which changes. The last ones are from stars and polygons.
const outlineAttributes = [
  'cx', 'cy', 'd', 'height', 'pathLength', 'points', 'r', 'rx', 'ry', 'width', 'x', 'y',
  'edge', 'orient', 'point', 'r2', 'radialshift', 'shape', 'sides', 'starRadiusMultiplier', 'strokeWidth'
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
  return elems.length > 1 && elems.every(({ localName }) => shapes.includes(localName))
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
 * Replace the selected shapes by one path. It has the place, the transform, the
 * ID and the look of the shape at the bottom.
 * @function module:combine.SvgCanvas#combineSelectedElements
 * @param {module:svgcanvas.SvgCanvas} canvas
 * @param {"union"|"subtract"|"intersect"|"exclude"} operation - `subtract` removes the other shapes from the one at the
 *   bottom, and `exclude` removes the areas where an even number of shapes overlap
 * @fires module:svgcanvas.SvgCanvas#event:changed
 * @returns {SVGPathElement|null} The new path, or `null` when the shapes can't be combined or nothing would be left.
 *   The drawing is not changed then.
 */
const combineSelectedElements = (canvas, operation) => {
  if (!Object.hasOwn(operations, operation) || !canCombineSelectedElements(canvas)) return null

  const elems = getSelection(canvas).sort((a, b) =>
    a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
  )
  const [bottom] = elems

  let d
  try {
    // Calculate in the coordinates of the bottom shape, so that its transform and paint can stay
    const toBottom = bottom.getScreenCTM().inverse()
    const paths = elems.map(elem => {
      const segments = getClosedSegments(getPathDFromElement(elem) ?? '')
      return {
        path: elem === bottom ? segments : transformSegments(segments, toBottom.multiply(elem.getScreenCTM())),
        fillRule: getComputedStyle(elem).fillRule === 'evenodd' ? FillRule.EvenOdd : FillRule.NonZero
      }
    })
    d = new PathBoolean(paths).get(operations[operation]).map(getPathData).join('')
  } catch (error) {
    // For example, a path with invalid data or a shape that is scaled to 0
    warn('Could not combine the selected shapes', error, 'combine')
    return null
  }
  if (!d) return null

  const { BatchCommand, InsertElementCommand, RemoveElementCommand } = canvas.history
  const batchCmd = new BatchCommand('Combine Elements')

  const path = document.createElementNS(NS.SVG, 'path')
  for (const { name, namespaceURI, value } of bottom.attributes) {
    if (!outlineAttributes.includes(name)) path.setAttributeNS(namespaceURI, name, value)
  }
  path.setAttribute('d', d)
  path.append(...[...bottom.cloneNode(true).childNodes])

  canvas.clearSelection()
  bottom.before(path)
  batchCmd.addSubCommand(new InsertElementCommand(path))
  for (const elem of elems) {
    canvas.removePath_(elem.id)
    // Don't leave an empty link behind
    const { parentNode } = elem
    const target = parentNode.localName === 'a' && parentNode.childNodes.length === 1 ? parentNode : elem
    const { nextSibling, parentNode: parent } = target
    target.remove()
    batchCmd.addSubCommand(new RemoveElementCommand(target, nextSibling, parent))
  }

  canvas.addCommandToHistory(batchCmd)
  canvas.selectOnly([path], true)
  canvas.call('changed', [path])
  return path
}
