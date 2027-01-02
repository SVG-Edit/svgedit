/**
 * Recalculate dimensions and transformations of SVG elements.
 * @module recalculate
 * @license MIT
 */

import { convertToNum } from './units.js'
import { NS } from './namespaces.js'
import {
  getElement,
  resolveHrefId,
  getUrlFromAttr,
  getRotationAngle,
  getBBox,
  getHref,
  setHref,
  getRefElem,
  findDefs
} from './utilities.js'
import { BatchCommand, ChangeElementCommand, InsertElementCommand } from './history.js'
import { getAutoSizes, getGradientAttribute, remapElement } from './coords.js'
import {
  isIdentity,
  matrixMultiply,
  transformPoint,
  transformListToTransform,
  hasMatrixTransform,
  getTransformList,
  NEAR_ZERO,
  getRotationTransformSummary
} from './math.js'
import { mergeDeep } from '../common/util.js'

let defaultCanvas
let gradientsStayInPlace = false

const geometryLimitedElements = new Set([
  'circle',
  'ellipse',
  'foreignObject',
  'image',
  'rect'
])

// Their content would not be mirrored by a new position and size
const elementsWithContent = new Set(['foreignObject', 'image'])
// Size of an image without a size of its own or a picture
const DEFAULT_SIZE = { width: 300, height: 150 }

const isMirrored = (matrix) => matrix.a < 0 || matrix.d < 0

const hasOffAxisTransform = (matrix) => {
  return Math.abs(matrix.b) > NEAR_ZERO || Math.abs(matrix.c) > NEAR_ZERO
}

const isNear = (value, target) => Math.abs(value - target) < 1e-4

// True for a move, a rotation and a mirror, along any axis
export const keepsLengths = ({ a, b, c, d }) =>
  isNear(a * a + b * b, 1) && isNear(c * c + d * d, 1) && isNear(a * c + b * d, 0)

export const determinant = ({ a, b, c, d }) => a * d - b * c

/**
 * Whether an element had a scale or skew before this change, and the change only moves,
 * rotates or mirrors it. The stroke width, dashes and rounded corners are drawn with
 * that scale, so the element needs to keep it.
 * @param {SVGMatrix} matrix - The current transform of the element
 * @param {SVGSVGElement} svgroot
 * @returns {boolean}
 */
const keepsScale = (svgCanvas, matrix, svgroot) => {
  const startTransform = svgCanvas.getStartTransform()
  if (!startTransform) return false
  const elem = svgroot.ownerDocument.createElementNS(NS.SVG, 'g')
  elem.setAttribute('transform', startTransform)
  const start = transformListToTransform(getTransformList(elem)).matrix
  if (keepsLengths(start) || !determinant(start)) return false
  return keepsLengths(matrixMultiply(matrix, start.inverse()))
}

const appendMatrixTransform = (tlist, svgroot, matrix) => {
  const transform = svgroot.createSVGTransform()
  transform.setMatrix(matrix)
  tlist.appendItem(transform)
}

const getNormalizedRotationCenter = (selected, summary, totalMatrix) => {
  return getTransformedBBoxCenter(selected, totalMatrix) ||
    summary.rotationCenter ||
    { x: 0, y: 0 }
}

const getTransformedBBoxCenter = (selected, totalMatrix) => {
  const box = getBBox(selected)
  if (!box) return null

  return transformPoint(
    box.x + box.width / 2,
    box.y + box.height / 2,
    totalMatrix
  )
}

const normalizeRetainedTransformList = (selected, tlist, svgroot) => {
  if (!tlist) return

  const totalMatrix = transformListToTransform(tlist).matrix
  const summary = getRotationTransformSummary(tlist)
  const { rotationAngle } = summary
  const rotationTransform = svgroot.createSVGTransform()
  let remainingMatrix = totalMatrix

  if (Math.abs(rotationAngle) >= NEAR_ZERO) {
    const center = getNormalizedRotationCenter(selected, summary, totalMatrix)
    rotationTransform.setRotate(rotationAngle, center.x, center.y)
    remainingMatrix = matrixMultiply(rotationTransform.matrix.inverse(), totalMatrix)
  }

  while (tlist.numberOfItems > 0) {
    tlist.removeItem(0)
  }

  if (Math.abs(rotationAngle) >= NEAR_ZERO) {
    tlist.appendItem(rotationTransform)
  }

  if (!isIdentity(remainingMatrix)) {
    appendMatrixTransform(tlist, svgroot, remainingMatrix)
  }
}

// These regions follow the transform, but can stay behind when the
// translation is applied directly to the shape's coordinates.
const hasFixedRegion = (elem, svgroot) => {
  const { clipPath, maskImage, filter } = getComputedStyle(elem)
  if ([clipPath, maskImage].some(value => value && value !== 'none')) return true
  // A filter list can mix functions and multiple local SVG references.
  for (const [url] of (filter || '').matchAll(/url\((?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^"'()]*)\)/gi)) {
    let href = getUrlFromAttr(url)
    const seen = new Set()
    while (href?.startsWith('#')) {
      const node = getElement(resolveHrefId(href, svgroot), svgroot)
      if (node?.localName !== 'filter' || seen.has(node)) break
      seen.add(node)
      if (node.hasAttribute('filterUnits')) {
        if (node.getAttribute('filterUnits') === 'userSpaceOnUse') return true
        break
      }
      href = getHref(node)?.trim()
    }
  }
  return false
}

// The names of the attributes of a pattern or gradient start with this
const paintPrefixes = { pattern: 'pattern', linearGradient: 'gradient', radialGradient: 'gradient' }

const getPaintMatrix = (svgroot, paint) => {
  const attr = `${paintPrefixes[paint.localName]}Transform`
  const elem = svgroot.ownerDocument.createElementNS(NS.SVG, paint.localName)
  elem.setAttribute(attr, getGradientAttribute(paint, attr, svgroot) ?? '')
  return transformListToTransform(getTransformList(elem)).matrix
}

const isInBoxUnits = (svgroot, paint) =>
  getGradientAttribute(paint, `${paintPrefixes[paint.localName]}Units`, svgroot) !== 'userSpaceOnUse'

const hasBoxPaint = (svgroot, elem) => ['fill', 'stroke'].some(type => {
  const paint = getRefElem(getComputedStyle(elem)[type], svgroot)
  return paintPrefixes[paint?.localName] && isInBoxUnits(svgroot, paint)
})

const setPaintMatrix = (svgroot, paint, matrix) => {
  const transform = svgroot.createSVGTransform()
  transform.setMatrix(matrix)
  getTransformList(paint).initialize(transform)
}

// A pattern in fractions of the box follows the box of the element, but is not
// mirrored with it. The transform of the pattern has to keep its place in the box.
const getMatrixInBox = (svgroot, patternMatrix, matrix, from, to) => {
  const translate = (x, y) => svgroot.createSVGMatrix().translate(x, y)
  return matrixMultiply(
    translate(to.x, to.y).scaleNonUniform(matrix.a < 0 ? -1 : 1, matrix.d < 0 ? -1 : 1),
    translate(-from.x, -from.y),
    patternMatrix,
    translate(from.x - to.x, from.y - to.y)
  )
}

// The transform of a gradient in fractions of the box works in these fractions
const getGradientMatrixInBox = (svgroot, gradientMatrix, matrix) => {
  const [mirrorX, mirrorY] = [matrix.a < 0, matrix.d < 0]
  return matrixMultiply(getMirror(svgroot, { x: 0, y: 0, width: 1, height: 1 }, mirrorX, mirrorY), gradientMatrix)
}

const isSameMatrix = (m, n) => ['a', 'b', 'c', 'd', 'e', 'f'].every(key => isNear(m[key], n[key]))

// Whether only this element refers to a definition
const isOnlyUser = (svgCanvas, elem, { id }) => {
  // A style sheet can refer to other IDs with escapes, so do not rely on those
  if (!/^[a-z_][\w-]*$/i.test(id)) return false
  // An escape can also hide a reference to this one
  const isReference = value => value.includes('\\') || value.split(`#${id}`).slice(1).some(rest => !/^[\w-]/.test(rest))
  const root = svgCanvas.getSvgContent()
  return ![root, ...root.querySelectorAll('*')].some(other =>
    other !== elem && (
      [...other.attributes].some(({ value }) => isReference(value)) ||
      (other.localName === 'style' && isReference(other.textContent))
    ))
}

// A pattern or gradient in `userSpaceOnUse` units is drawn in the coordinates of
// the element, so it stays behind when these change. Give the element a moved one
// instead. The matrix takes the center of the element from one point to the other.
const movePaints = (svgCanvas, selected, matrix, from, to, initial, batchCmd) => {
  const root = svgCanvas.getSvgRoot()
  const movedPaints = new Map()
  for (const type of ['fill', 'stroke']) {
    const paint = getRefElem(getComputedStyle(selected)[type], root)
    const prefix = paintPrefixes[paint?.localName]
    if (!prefix) continue

    if (!movedPaints.has(paint)) {
      const isPattern = prefix === 'pattern'
      const paintMatrix = getPaintMatrix(root, paint)
      let newMatrix
      if (isInBoxUnits(root, paint)) {
        // remapElement() has already flipped the gradient of the attribute itself
        if (!isPattern && getRefElem(selected.getAttribute(type), root) === paint) continue
        newMatrix = isPattern
          ? getMatrixInBox(root, paintMatrix, matrix, from, to)
          : getGradientMatrixInBox(root, paintMatrix, matrix)
        if (isSameMatrix(newMatrix, paintMatrix)) continue
      } else {
        // Resizing an element shows more or less of its pattern, but a gradient
        // is resized with it, unless that leaves nothing of the gradient
        if (isPattern ? !keepsLengths(matrix) : !determinant(matrix)) continue
        if (!isPattern && gradientsStayInPlace && getRefElem(selected.getAttribute(type), root) === paint) continue
        newMatrix = matrixMultiply(matrix, paintMatrix)
      }
      const attr = `${prefix}Transform`
      let moved = paint
      // One that was made here before can move itself
      if (!paint.childElementCount && paint.hasAttribute(attr) && isOnlyUser(svgCanvas, selected, paint)) {
        const before = paint.getAttribute(attr)
        setPaintMatrix(root, paint, newMatrix)
        batchCmd.addSubCommand(new ChangeElementCommand(paint, { [attr]: before }))
      } else {
        moved = paint.cloneNode(false)
        moved.id = svgCanvas.getNextId()
        // Without content of its own it draws that of the original
        if (paint.childElementCount) setHref(moved, `#${paint.id}`)
        setPaintMatrix(root, moved, newMatrix)
        findDefs(svgCanvas.getSvgContent?.()).append(moved)
        batchCmd.addSubCommand(new InsertElementCommand(moved))
      }
      movedPaints.set(paint, moved)
    }
    const moved = movedPaints.get(paint)
    if (moved === paint) continue

    const url = `url(#${moved.id})`
    if (!selected.style[type]) {
      if (!(type in initial)) initial[type] = selected.getAttribute(type)
      selected.setAttribute(type, url)
    }
    // The style attribute and a style sheet have priority over the attribute
    for (const priority of ['', ' !important']) {
      if (getRefElem(getComputedStyle(selected)[type], root) === moved) break
      if (!('style' in initial)) initial.style = selected.getAttribute('style')
      selected.style.removeProperty(type)
      selected.setAttribute('style', `${type}: ${url}${priority}; ${selected.getAttribute('style') ?? ''}`)
    }
  }
}

// Dashes start at a fixed point of these outlines and run clockwise. New
// attributes cannot mirror them, unlike those of a path.
const hasFixedDashes = elem => ['circle', 'ellipse', 'rect'].includes(elem.tagName) &&
  !['', 'none'].includes(getComputedStyle(elem).strokeDasharray ?? '')

const getMirror = (svgroot, { x, y, width, height }, mirrorX, mirrorY) => {
  const cx = x + width / 2
  const cy = y + height / 2
  return svgroot.createSVGMatrix()
    .translate(cx, cy)
    .scaleNonUniform(mirrorX ? -1 : 1, mirrorY ? -1 : 1)
    .translate(-cx, -cy)
}

const bakeTransformsIntoAttributes = (svgCanvas, selected, changes, tlist, svgroot, initial, batchCmd) => {
  if (!tlist?.numberOfItems) return false

  const totalMatrix = transformListToTransform(tlist).matrix
  const summary = getRotationTransformSummary(tlist)
  const { rotationAngle } = summary
  let bakeMatrix = totalMatrix
  let rotationTransform = null

  if (Math.abs(rotationAngle) > NEAR_ZERO) {
    rotationTransform = svgroot.createSVGTransform()
    const center = getNormalizedRotationCenter(selected, summary, totalMatrix)
    rotationTransform.setRotate(rotationAngle, center.x, center.y)
    bakeMatrix = matrixMultiply(rotationTransform.matrix.inverse(), totalMatrix)
  }

  if (
    hasFixedRegion(selected, svgroot) ||
    (hasOffAxisTransform(bakeMatrix) && (
      geometryLimitedElements.has(selected.tagName) ||
      // The box around new coordinates would have other proportions
      hasBoxPaint(svgroot, selected)
    )) ||
    (elementsWithContent.has(selected.tagName) && isMirrored(bakeMatrix)) ||
    keepsScale(svgCanvas, totalMatrix, svgroot)
  ) {
    normalizeRetainedTransformList(selected, tlist, svgroot)
    return true
  }

  const oldBox = getBBox(selected)
  // Mirror in place, so that the position and size stay those that are shown
  const [mirrorX, mirrorY] = [bakeMatrix.a < 0, bakeMatrix.d < 0]
  const box = (mirrorX || mirrorY) && hasFixedDashes(selected) && oldBox
  if (box) bakeMatrix = matrixMultiply(bakeMatrix, getMirror(svgroot, box, mirrorX, mirrorY))

  const paints = ['fill', 'stroke'].map(type => [type, selected.getAttribute(type)])
  remapElement(selected, changes, bakeMatrix, svgCanvas)
  tlist.clear()

  // Mirroring gives the element flipped copies of its gradients
  for (const [type, paint] of paints) {
    const newPaint = selected.getAttribute(type)
    if (newPaint === paint) continue
    initial[type] = paint
    batchCmd.addSubCommand(new InsertElementCommand(getRefElem(newPaint, svgroot)))
  }

  // Snapping to the grid can change how far the element moves
  const newBox = getBBox(selected)
  if (oldBox && newBox) {
    const center = ({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 })
    const from = center(oldBox)
    const to = center(newBox)
    // A rotation or skew can also move the center of the box, except for a line,
    // but it only applies to shapes that do not snap
    const { x, y } = hasOffAxisTransform(bakeMatrix) && selected.tagName !== 'line'
      ? to
      : transformPoint(from.x, from.y, bakeMatrix)
    const move = svgroot.createSVGMatrix().translate(to.x - x, to.y - y)
    movePaints(svgCanvas, selected, matrixMultiply(move, bakeMatrix), from, to, initial, batchCmd)
  }

  if (rotationTransform) {
    tlist.appendItem(rotationTransform)
  }
  if (box) {
    appendMatrixTransform(tlist, svgroot, getMirror(svgroot, getBBox(selected), mirrorX, mirrorY))
  }

  return true
}

const transformListSignature = (tlist) => {
  if (!tlist) return ''
  const parts = []
  for (let i = 0; i < tlist.numberOfItems; i++) {
    const xform = tlist.getItem(i)
    const m = xform.matrix
    parts.push([
      xform.type,
      xform.angle,
      xform.cx,
      xform.cy,
      m.a,
      m.b,
      m.c,
      m.d,
      m.e,
      m.f
    ].map(value => Number.isFinite(value) ? Number(value).toFixed(8) : '').join(','))
  }
  return parts.join('|')
}

const elementTransformStateSignature = (selected, tlist, attributes) => {
  return JSON.stringify([
    transformListSignature(tlist),
    attributes.map(attribute => [attribute, selected.getAttribute(attribute)])
  ])
}

/**
 * Initialize the recalculate module with the SVG canvas.
 * @function module:recalculate.init
 * @param {Object} canvas - The SVG canvas object
 * @returns {void}
 */
export const init = canvas => {
  defaultCanvas = canvas
}

export const withStartTransform = (canvas, transform, callback) => {
  const previousTransform = canvas.getStartTransform()
  canvas.setStartTransform(transform)
  try {
    return callback()
  } finally {
    canvas.setStartTransform(previousTransform)
  }
}

/**
 * Unlinking a symbol converts the gradients of its shapes after their coordinates
 * have changed, so these should not move along with the shapes before that.
 * @function module:recalculate.withGradientsInPlace
 * @param {Function} callback
 * @returns {*} What the callback returns
 */
export const withGradientsInPlace = callback => {
  gradientsStayInPlace = true
  try {
    return callback()
  } finally {
    gradientsStayInPlace = false
  }
}

/**
 * Updates a `<clipPath>` element's values based on the given translation.
 * @function module:recalculate.updateClipPath
 * @param {string} attr - The clip-path attribute value containing the clipPath's ID
 * @param {number} tx - The translation's x value
 * @param {number} ty - The translation's y value
 * @param {Element} elem - The element referencing the clipPath
 * @returns {string|undefined} The clip-path attribute used after updates.
 */
export const updateClipPath = (attr, tx, ty, elem, svgCanvas = defaultCanvas) => {
  const clipPath = getRefElem(attr, svgCanvas.getSvgRoot())
  if (!clipPath) return undefined
  if (elem && clipPath.id) {
    const svgContent = svgCanvas.getSvgContent?.()
    if (svgContent) {
      const refSelector = `[clip-path="url(#${clipPath.id})"]`
      const users = svgContent.querySelectorAll(refSelector)
      if (users.length > 1) {
        const newClipPath = clipPath.cloneNode(true)
        newClipPath.id = svgCanvas.getNextId()
        findDefs(svgCanvas.getSvgContent?.()).append(newClipPath)
        elem.setAttribute('clip-path', `url(#${newClipPath.id})`)
        return updateClipPath(`url(#${newClipPath.id})`, tx, ty, null, svgCanvas)
      }
    }
  }
  const path = clipPath.firstElementChild
  if (!path) return attr
  const cpXform = getTransformList(path)
  if (!cpXform) {
    const tag = (path.tagName || '').toLowerCase()
    if (tag === 'rect') {
      const x = convertToNum('x', path.getAttribute('x') || 0, svgCanvas, path) + tx
      const y = convertToNum('y', path.getAttribute('y') || 0, svgCanvas, path) + ty
      path.setAttribute('x', x)
      path.setAttribute('y', y)
    } else if (tag === 'circle' || tag === 'ellipse') {
      const cx = convertToNum('cx', path.getAttribute('cx') || 0, svgCanvas, path) + tx
      const cy = convertToNum('cy', path.getAttribute('cy') || 0, svgCanvas, path) + ty
      path.setAttribute('cx', cx)
      path.setAttribute('cy', cy)
    } else if (tag === 'line') {
      path.setAttribute('x1', convertToNum('x1', path.getAttribute('x1') || 0, svgCanvas, path) + tx)
      path.setAttribute('y1', convertToNum('y1', path.getAttribute('y1') || 0, svgCanvas, path) + ty)
      path.setAttribute('x2', convertToNum('x2', path.getAttribute('x2') || 0, svgCanvas, path) + tx)
      path.setAttribute('y2', convertToNum('y2', path.getAttribute('y2') || 0, svgCanvas, path) + ty)
    } else if (tag === 'polyline' || tag === 'polygon') {
      const points = (path.getAttribute('points') || '').trim()
      if (points) {
        const updated = points.split(/\s+/).map((pair) => {
          const [x, y] = pair.split(',')
          const nx = Number(x) + tx
          const ny = Number(y) + ty
          return `${nx},${ny}`
        })
        path.setAttribute('points', updated.join(' '))
      }
    } else {
      path.setAttribute('transform', `translate(${tx},${ty})`)
    }
    return attr
  }
  if (cpXform.numberOfItems) {
    const translate = svgCanvas.getSvgRoot().createSVGMatrix()
    translate.e = tx
    translate.f = ty
    const combined = matrixMultiply(transformListToTransform(cpXform).matrix, translate)
    const merged = svgCanvas.getSvgRoot().createSVGTransform()
    merged.setMatrix(combined)
    cpXform.clear()
    cpXform.appendItem(merged)
    return attr
  }
  const tag = (path.tagName || '').toLowerCase()
  if ((tag === 'polyline' || tag === 'polygon') && !path.points?.numberOfItems) {
    const points = (path.getAttribute('points') || '').trim()
    if (points) {
      const updated = points.split(/\s+/).map((pair) => {
        const [x, y] = pair.split(',')
        const nx = Number(x) + tx
        const ny = Number(y) + ty
        return `${nx},${ny}`
      })
      path.setAttribute('points', updated.join(' '))
    }
    return
  }
  const newTranslate = svgCanvas.getSvgRoot().createSVGTransform()
  newTranslate.setTranslate(tx, ty)

  cpXform.appendItem(newTranslate)
  recalculateDimensions(path, svgCanvas)
  return attr
}

/**
 * Recalculates the dimensions and transformations of a selected element.
 * @function module:recalculate.recalculateDimensions
 * @param {Element} selected - The DOM element to recalculate
 * @param {module:svgcanvas.SvgCanvas} [svgCanvas] - Owner of the transformed element
 * @returns {Command|null} Undo command object with the resulting change, or null if no change
 */
export const recalculateDimensions = (selected, svgCanvas = defaultCanvas) => {
  if (!selected) return null

  if (['a', 'g', 'switch'].includes(selected.tagName)) {
    const tlist = getTransformList(selected)
    if (!tlist?.numberOfItems) return null

    const summary = getRotationTransformSummary(tlist)
    if (
      Math.abs(summary.rotationAngle) < NEAR_ZERO &&
      tlist.numberOfItems === 1 &&
      tlist.getItem(0).type === SVGTransform.SVG_TRANSFORM_MATRIX
    ) {
      return null
    }

    const before = transformListSignature(tlist)
    const initial = { transform: svgCanvas.getStartTransform() || '' }
    normalizeRetainedTransformList(selected, tlist, svgCanvas.getSvgRoot())
    if (tlist.numberOfItems === 0) {
      selected.removeAttribute('transform')
    }
    if (transformListSignature(tlist) !== before) {
      const batchCmd = new BatchCommand('Transform')
      batchCmd.addSubCommand(new ChangeElementCommand(selected, initial))
      return batchCmd
    }
    return null
  }

  if (
    (selected.getAttribute?.('clip-path')) &&
    selected.querySelector?.('[clip-path]')
  ) {
    // Keep transforms when clip-paths are present to avoid mutating defs.
    return null
  }
  const svgroot = svgCanvas.getSvgRoot()
  const dataStorage = svgCanvas.getDataStorage()
  const tlist = getTransformList(selected)
  const preservesMatrix = ['text', 'tspan', 'use'].includes(selected.tagName)

  // Remove any unnecessary transforms (identity matrices, zero-degree rotations)
  if (tlist?.numberOfItems > 0) {
    let k = tlist.numberOfItems
    const noi = k
    while (k--) {
      const xform = tlist.getItem(k)
      if (xform.type === SVGTransform.SVG_TRANSFORM_MATRIX) {
        if (isIdentity(xform.matrix)) {
          if (noi === 1) {
            // Remove the 'transform' attribute if only identity matrix remains
            selected.removeAttribute('transform')
            return null
          }
          tlist.removeItem(k)
        }
      } else if (
        xform.type === SVGTransform.SVG_TRANSFORM_ROTATE &&
        xform.angle === 0
      ) {
        tlist.removeItem(k) // Remove zero-degree rotations
      } else if (
        xform.type === SVGTransform.SVG_TRANSFORM_TRANSLATE &&
        xform.matrix.e === 0 &&
        xform.matrix.f === 0
      ) {
        tlist.removeItem(k) // Remove zero translations
      }
    }

    // End here if all it has is a rotation
    if (tlist.numberOfItems === 1 && getRotationAngle(selected)) {
      return null
    }
  }

  // If this element had no transforms, we are done
  if (!tlist || tlist.numberOfItems === 0) {
    selected.removeAttribute('transform')
    return null
  }

  // Set up undo command
  const batchCmd = new BatchCommand('Transform')

  // Handle special cases for specific elements
  switch (selected.tagName) {
    // Ignore these elements, as they can absorb the [M] transformation
    case 'line':
    case 'polyline':
    case 'polygon':
    case 'path':
      break
    default:
      break
  }

  // Grouped SVG element (special handling for 'gsvg')
  const gsvg = dataStorage.has(selected, 'gsvg')
    ? dataStorage.get(selected, 'gsvg')
    : undefined

  // Store initial values affected by reducing the transform list
  let changes = {}
  let sizeIsUnknown = false
  let initial = null
  let attrs = []

  // Determine which attributes to adjust based on element type
  switch (selected.tagName) {
    case 'line':
      attrs = ['x1', 'y1', 'x2', 'y2']
      break
    case 'circle':
      attrs = ['cx', 'cy', 'r']
      break
    case 'ellipse':
      attrs = ['cx', 'cy', 'rx', 'ry']
      break
    case 'foreignObject':
    case 'rect':
    case 'image':
      attrs = ['width', 'height', 'x', 'y']
      break
    case 'text':
    case 'tspan':
      attrs = ['x', 'y']
      break
    case 'polygon':
    case 'polyline': {
      initial = {}
      initial.points = selected.getAttribute('points')
      // A one-tip star needs its saved center as well as its two vertices.
      if (selected.getAttribute('shape') === 'star' && Number(selected.getAttribute('point')) === 1 &&
        selected.hasAttribute('cx') && selected.hasAttribute('cy')) {
        attrs = ['cx', 'cy']
        for (const attr of attrs) initial[attr] = selected.getAttribute(attr)
      }
      const list = selected.points
      const len = list.numberOfItems
      changes.points = new Array(len)
      for (let i = 0; i < len; ++i) {
        const pt = list.getItem(i)
        changes.points[i] = { x: pt.x, y: pt.y }
      }
      break
    }
    case 'path':
      initial = {}
      initial.d = selected.getAttribute('d')
      changes.d = selected.getAttribute('d')
      break
  }

  // Collect initial attribute values
  if (attrs.length) {
    const autoSizes = getAutoSizes(selected)
    attrs.forEach(attr => {
      if (autoSizes.includes(attr)) return
      // An ellipse takes a missing radius from the other one
      const otherRadius = { rx: 'ry', ry: 'rx' }[attr]
      const source = otherRadius && !selected.hasAttribute(attr) ? otherRadius : attr
      changes[attr] = convertToNum(source, selected.getAttribute(source), svgCanvas, selected)
    })
    // An image with automatic dimensions takes them from the picture
    if (autoSizes.length) {
      const box = getBBox(selected)
      for (const attr of autoSizes) changes[attr] = box?.[attr] ?? 0
      // Chrome reports the default size until the picture is loaded
      sizeIsUnknown = autoSizes.some(attr => !changes[attr]) ||
        autoSizes.every(attr => changes[attr] === DEFAULT_SIZE[attr])
    }
  } else if (gsvg) {
    // Special case for GSVG elements
    changes = {
      x: Number(gsvg.getAttribute('x')) || 0,
      y: Number(gsvg.getAttribute('y')) || 0
    }
  }

  // If initial values were not set for polygon/polyline/path, create a copy
  if (!initial) {
    // As they are written, so that undo does not lose a unit such as % or cm
    initial = gsvg
      ? mergeDeep({}, changes)
      : Object.fromEntries(attrs.map(attr => [attr, selected.getAttribute(attr)]))
  }
  // Save the start transform value
  initial.transform = svgCanvas.getStartTransform() || ''

  // A picture that isn't loaded has no size to scale yet, so its transform stays as well
  if (sizeIsUnknown || ['text', 'tspan', 'use'].includes(selected.tagName)) {
    const before = transformListSignature(tlist)
    normalizeRetainedTransformList(selected, tlist, svgroot)
    if (tlist.numberOfItems === 0) {
      selected.removeAttribute('transform')
    }
    if (transformListSignature(tlist) !== before) {
      batchCmd.addSubCommand(new ChangeElementCommand(selected, initial))
      return batchCmd
    }
    return null
  }

  let oldcenter, newcenter

  // Handle group elements ('g' or 'a')
  if ((selected.tagName === 'g' && !gsvg) || selected.tagName === 'a') {
    const box = getBBox(selected)

    oldcenter = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    newcenter = transformPoint(
      box.x + box.width / 2,
      box.y + box.height / 2,
      transformListToTransform(tlist).matrix
    )

    const gangle = getRotationAngle(selected)
    if (gangle) {
      const a = gangle * Math.PI / 180
      const s = Math.abs(a) > (1.0e-10) ? Math.sin(a) / (1 - Math.cos(a)) : 2 / a
      for (let i = 0; i < tlist.numberOfItems; ++i) {
        const xform = tlist.getItem(i)
        if (xform.type === SVGTransform.SVG_TRANSFORM_ROTATE) {
          const rm = xform.matrix
          oldcenter.y = (s * rm.e + rm.f) / 2
          oldcenter.x = (rm.e - s * rm.f) / 2
          tlist.removeItem(i)
          break
        }
      }
    }

    const N = tlist.numberOfItems
    let tx = 0
    let ty = 0
    let operation = 0

    let firstM
    if (N) {
      firstM = tlist.getItem(0).matrix
    }

    let oldStartTransform
    if (
      N >= 3 &&
      tlist.getItem(N - 2).type === SVGTransform.SVG_TRANSFORM_SCALE &&
      tlist.getItem(N - 3).type === SVGTransform.SVG_TRANSFORM_TRANSLATE &&
      tlist.getItem(N - 1).type === SVGTransform.SVG_TRANSFORM_TRANSLATE
    ) {
      operation = 3 // scale

      const tm = tlist.getItem(N - 3).matrix
      const sm = tlist.getItem(N - 2).matrix
      const tmn = tlist.getItem(N - 1).matrix

      const children = selected.childNodes
      let c = children.length
      while (c--) {
        const child = children.item(c)
        if (child.nodeType !== 1) continue

        const childTlist = getTransformList(child)
        if (!childTlist) continue

        const m = transformListToTransform(childTlist).matrix

        const angle = getRotationAngle(child)
        oldStartTransform = svgCanvas.getStartTransform()
        svgCanvas.setStartTransform(child.getAttribute('transform'))

        if (angle || hasMatrixTransform(childTlist)) {
          const e2t = svgroot.createSVGTransform()
          e2t.setMatrix(matrixMultiply(tm, sm, tmn, m))
          childTlist.clear()
          childTlist.appendItem(e2t)
        } else {
          const t2n = matrixMultiply(m.inverse(), tmn, m)
          const t2 = svgroot.createSVGMatrix()
          t2.e = -t2n.e
          t2.f = -t2n.f

          const s2 = matrixMultiply(
            t2.inverse(),
            m.inverse(),
            tm,
            sm,
            tmn,
            m,
            t2n.inverse()
          )

          const translateOrigin = svgroot.createSVGTransform()
          const scale = svgroot.createSVGTransform()
          const translateBack = svgroot.createSVGTransform()
          translateOrigin.setTranslate(t2n.e, t2n.f)
          scale.setScale(s2.a, s2.d)
          translateBack.setTranslate(t2.e, t2.f)
          childTlist.appendItem(translateBack)
          childTlist.appendItem(scale)
          childTlist.appendItem(translateOrigin)
        }

        const recalculatedDimensions = recalculateDimensions(child, svgCanvas)
        if (recalculatedDimensions) {
          batchCmd.addSubCommand(recalculatedDimensions)
        }
        svgCanvas.setStartTransform(oldStartTransform)
      }

      tlist.removeItem(N - 1)
      tlist.removeItem(N - 2)
      tlist.removeItem(N - 3)
    } else if (N >= 3 && tlist.getItem(N - 1).type === SVGTransform.SVG_TRANSFORM_MATRIX) {
      operation = 3 // scale (matrix imposition)
      const m = transformListToTransform(tlist).matrix
      const e2t = svgroot.createSVGTransform()
      e2t.setMatrix(m)
      tlist.clear()
      tlist.appendItem(e2t)
    } else if (
      (N === 1 ||
        (N > 1 && tlist.getItem(1).type !== SVGTransform.SVG_TRANSFORM_SCALE)) &&
      tlist.getItem(0).type === SVGTransform.SVG_TRANSFORM_TRANSLATE
    ) {
      operation = 2 // translate
      const tM = transformListToTransform(tlist).matrix
      tlist.removeItem(0)
      const mInv = transformListToTransform(tlist).matrix.inverse()
      const m2 = matrixMultiply(mInv, tM)

      tx = m2.e
      ty = m2.f

      if (tx !== 0 || ty !== 0) {
        const selectedClipPath = selected.getAttribute?.('clip-path')
        if (selectedClipPath) {
          updateClipPath(selectedClipPath, tx, ty, selected, svgCanvas)
        }

        const children = selected.childNodes
        let c = children.length

        const clipPathsDone = []
        while (c--) {
          const child = children.item(c)
          if (child.nodeType !== 1) continue

          const clipPathAttr = child.getAttribute('clip-path')
          if (clipPathAttr && !clipPathsDone.includes(clipPathAttr)) {
            const updatedAttr = updateClipPath(clipPathAttr, tx, ty, child, svgCanvas)
            clipPathsDone.push(updatedAttr || clipPathAttr)
          }

          const childTlist = getTransformList(child)
          if (!childTlist) continue

          oldStartTransform = svgCanvas.getStartTransform()
          svgCanvas.setStartTransform(child.getAttribute('transform'))

          const newxlate = svgroot.createSVGTransform()
          newxlate.setTranslate(tx, ty)
          if (childTlist.numberOfItems) {
            childTlist.insertItemBefore(newxlate, 0)
          } else {
            childTlist.appendItem(newxlate)
          }
          const recalculatedDimensions = recalculateDimensions(child, svgCanvas)
          if (recalculatedDimensions) {
            batchCmd.addSubCommand(recalculatedDimensions)
          }

          const uses = selected.getElementsByTagNameNS(NS.SVG, 'use')
          const href = `#${child.id}`
          let u = uses.length
          while (u--) {
            const useElem = uses.item(u)
            if (href === getHref(useElem)) {
              const usexlate = svgroot.createSVGTransform()
              usexlate.setTranslate(-tx, -ty)
              const useTlist = getTransformList(useElem)
              useTlist?.insertItemBefore(usexlate, 0)
              const useRecalc = recalculateDimensions(useElem, svgCanvas)
              if (useRecalc) {
                batchCmd.addSubCommand(useRecalc)
              }
            }
          }

          svgCanvas.setStartTransform(oldStartTransform)
        }
      }
    } else if (
      N === 1 &&
      tlist.getItem(0).type === SVGTransform.SVG_TRANSFORM_MATRIX &&
      !gangle
    ) {
      operation = 1
      const m = tlist.getItem(0).matrix
      if (keepsScale(svgCanvas, m, svgroot)) {
        batchCmd.addSubCommand(new ChangeElementCommand(selected, initial))
        return batchCmd
      }
      const children = selected.childNodes
      let c = children.length
      while (c--) {
        const child = children.item(c)
        if (child.nodeType !== 1) continue

        const childTlist = getTransformList(child)
        if (!childTlist) continue

        oldStartTransform = svgCanvas.getStartTransform()
        svgCanvas.setStartTransform(child.getAttribute('transform'))

        const em = matrixMultiply(m, transformListToTransform(childTlist).matrix)
        const e2m = svgroot.createSVGTransform()
        e2m.setMatrix(em)
        childTlist.clear()
        childTlist.appendItem(e2m)

        const recalculatedDimensions = recalculateDimensions(child, svgCanvas)
        if (recalculatedDimensions) {
          batchCmd.addSubCommand(recalculatedDimensions)
        }
        svgCanvas.setStartTransform(oldStartTransform)

        const sw = child.getAttribute('stroke-width')
        // A transform that stays on the child already scales its stroke
        if (!hasMatrixTransform(childTlist) && getComputedStyle(child).vectorEffect !== 'non-scaling-stroke' &&
          child.getAttribute('stroke') !== 'none' && !Number.isNaN(Number(sw))) {
          const avg = (Math.abs(em.a) + Math.abs(em.d)) / 2
          child.setAttribute('stroke-width', Number(sw) * avg)
        }
      }
      tlist.clear()
    } else {
      if (gangle) {
        const newRot = svgroot.createSVGTransform()
        newRot.setRotate(gangle, newcenter.x, newcenter.y)
        if (tlist.numberOfItems) {
          tlist.insertItemBefore(newRot, 0)
        } else {
          tlist.appendItem(newRot)
        }
      }
      if (tlist.numberOfItems === 0) {
        selected.removeAttribute('transform')
      }
      return null
    }

    if (operation === 2) {
      if (gangle) {
        newcenter = {
          x: oldcenter.x + firstM.e,
          y: oldcenter.y + firstM.f
        }

        const newRot = svgroot.createSVGTransform()
        newRot.setRotate(gangle, newcenter.x, newcenter.y)
        if (tlist.numberOfItems) {
          tlist.insertItemBefore(newRot, 0)
        } else {
          tlist.appendItem(newRot)
        }
      }
    } else if (operation === 3) {
      const m = transformListToTransform(tlist).matrix
      const roldt = svgroot.createSVGTransform()
      roldt.setRotate(gangle, oldcenter.x, oldcenter.y)
      const rold = roldt.matrix
      const rnew = svgroot.createSVGTransform()
      rnew.setRotate(gangle, newcenter.x, newcenter.y)
      const rnewInv = rnew.matrix.inverse()
      const mInv = m.inverse()
      const extrat = matrixMultiply(mInv, rnewInv, rold, m)

      tx = extrat.e
      ty = extrat.f

      if (tx !== 0 || ty !== 0) {
        const children = selected.childNodes
        let c = children.length
        while (c--) {
          const child = children.item(c)
          if (child.nodeType !== 1) continue

          const childTlist = getTransformList(child)
          if (!childTlist) continue

          oldStartTransform = svgCanvas.getStartTransform()
          svgCanvas.setStartTransform(child.getAttribute('transform'))

          const newxlate = svgroot.createSVGTransform()
          newxlate.setTranslate(tx, ty)
          if (childTlist.numberOfItems) {
            childTlist.insertItemBefore(newxlate, 0)
          } else {
            childTlist.appendItem(newxlate)
          }

          const recalculatedDimensions = recalculateDimensions(child, svgCanvas)
          if (recalculatedDimensions) {
            batchCmd.addSubCommand(recalculatedDimensions)
          }
          svgCanvas.setStartTransform(oldStartTransform)
        }
      }

      if (gangle) {
        if (tlist.numberOfItems) {
          tlist.insertItemBefore(rnew, 0)
        } else {
          tlist.appendItem(rnew)
        }
      }
    }
  } else {
    // Non-group elements

    const deferBBox = ['rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'image', 'path'].includes(selected.tagName)
    let box = deferBBox ? null : getBBox(selected)
    if (!deferBBox && !box && selected.tagName !== 'path') return null

    let m // Transformation matrix

    // Adjust for elements with x and y attributes
    let x = 0
    let y = 0
    if (['use', 'image', 'text', 'tspan'].includes(selected.tagName)) {
      x = convertToNum('x', selected.getAttribute('x') || '0', svgCanvas, selected)
      y = convertToNum('y', selected.getAttribute('y') || '0', svgCanvas, selected)
    }

    if (!preservesMatrix) {
      const geometryAttributes = Object.keys(initial).filter(attribute => attribute !== 'transform')
      const before = elementTransformStateSignature(selected, tlist, geometryAttributes)

      if (bakeTransformsIntoAttributes(svgCanvas, selected, changes, tlist, svgroot, initial, batchCmd)) {
        if (tlist.numberOfItems === 0) {
          selected.removeAttribute('transform')
        }
        const after = elementTransformStateSignature(selected, tlist, geometryAttributes)
        if (after === before) {
          return null
        }
        batchCmd.addSubCommand(new ChangeElementCommand(selected, initial))
        return batchCmd
      }
    }

    if (deferBBox) {
      box = getBBox(selected)
      if (!box && selected.tagName !== 'path') return null
    }

    // Handle rotation transformations
    const angle = getRotationAngle(selected)
    if (angle) {
      if (selected.localName === 'image') {
        // Use the center of the image as the rotation center
        const xAttr = convertToNum('x', selected.getAttribute('x') || '0', svgCanvas, selected)
        const yAttr = convertToNum('y', selected.getAttribute('y') || '0', svgCanvas, selected)
        const width = convertToNum('width', selected.getAttribute('width') || '0', svgCanvas, selected)
        const height = convertToNum('height', selected.getAttribute('height') || '0', svgCanvas, selected)
        const cx = xAttr + width / 2
        const cy = yAttr + height / 2
        oldcenter = { x: cx, y: cy }
        const transform = transformListToTransform(tlist).matrix
        newcenter = transformPoint(cx, cy, transform)
      } else if (selected.localName === 'text') {
        // Use the center of the bounding box as the rotation center for text
        const cx = box.x + box.width / 2
        const cy = box.y + box.height / 2
        oldcenter = { x: cx, y: cy }
        newcenter = transformPoint(cx, cy, transformListToTransform(tlist).matrix)
      } else {
        // Include x and y in the rotation center calculation for other elements
        oldcenter = {
          x: box.x + box.width / 2 + x,
          y: box.y + box.height / 2 + y
        }
        newcenter = transformPoint(
          box.x + box.width / 2 + x,
          box.y + box.height / 2 + y,
          transformListToTransform(tlist).matrix
        )
      }

      // Remove the rotation transform from the list
      for (let i = 0; i < tlist.numberOfItems; ++i) {
        const xform = tlist.getItem(i)
        if (xform.type === SVGTransform.SVG_TRANSFORM_ROTATE) {
          tlist.removeItem(i)
          break
        }
      }
    }

    const N = tlist.numberOfItems

    // Handle specific transformation cases
    if (
      N >= 3 &&
      tlist.getItem(N - 3).type === SVGTransform.SVG_TRANSFORM_TRANSLATE &&
      tlist.getItem(N - 2).type === SVGTransform.SVG_TRANSFORM_SCALE &&
      tlist.getItem(N - 1).type === SVGTransform.SVG_TRANSFORM_TRANSLATE
    ) {
      // Scaling operation
      m = transformListToTransform(tlist, N - 3, N - 1).matrix
      tlist.removeItem(N - 1)
      tlist.removeItem(N - 2)
      tlist.removeItem(N - 3)

      // Handle remapping for scaling
      if (selected.tagName === 'use') {
        // For '<use>' elements, adjust the transform attribute directly
        const mExisting = transformListToTransform(
          getTransformList(selected)
        ).matrix
        const mNew = matrixMultiply(mExisting, m)

        // Clear the transform list and set the new transform
        tlist.clear()
        const newTransform = svgroot.createSVGTransform()
        newTransform.setMatrix(mNew)
        tlist.appendItem(newTransform)
      } else {
        // Remap other elements normally
        remapElement(selected, changes, m, svgCanvas)
      }

      // Restore rotation if needed
      if (angle) {
        const matrix = transformListToTransform(tlist).matrix
        const oldRotation = svgroot.createSVGTransform()
        oldRotation.setRotate(angle, oldcenter.x, oldcenter.y)
        const oldRotMatrix = oldRotation.matrix
        const newRotation = svgroot.createSVGTransform()
        newRotation.setRotate(angle, newcenter.x, newcenter.y)
        const newRotInvMatrix = newRotation.matrix.inverse()
        const matrixInv = matrix.inverse()
        const extraTransform = matrixMultiply(
          matrixInv,
          newRotInvMatrix,
          oldRotMatrix,
          matrix
        )

        // Remap the element with the extra transformation
        remapElement(selected, changes, extraTransform, svgCanvas)

        if (tlist.numberOfItems) {
          tlist.insertItemBefore(newRotation, 0)
        } else {
          tlist.appendItem(newRotation)
        }
      }
    } else if (
      (N === 1 ||
        (N > 1 &&
          tlist.getItem(1).type !== SVGTransform.SVG_TRANSFORM_SCALE)) &&
      tlist.getItem(0).type === SVGTransform.SVG_TRANSFORM_TRANSLATE
    ) {
      // Translation operation
      const oldTranslate = tlist.getItem(0).matrix
      const remainingTransforms = transformListToTransform(tlist, 1).matrix
      const remainingTransformsInv = remainingTransforms.inverse()
      m = matrixMultiply(
        remainingTransformsInv,
        oldTranslate,
        remainingTransforms
      )
      tlist.removeItem(0)

      // Handle remapping for translation
      if (selected.tagName === 'use') {
        // For '<use>' elements, adjust the transform attribute directly
        const mExisting = transformListToTransform(
          getTransformList(selected)
        ).matrix
        const mNew = matrixMultiply(mExisting, m)

        // Clear the transform list and set the new transform
        tlist.clear()
        const newTransform = svgroot.createSVGTransform()
        newTransform.setMatrix(mNew)
        tlist.appendItem(newTransform)
      } else {
        // Remap other elements normally
        remapElement(selected, changes, m, svgCanvas)
      }

      // Restore rotation if needed
      if (angle) {
        if (!hasMatrixTransform(tlist)) {
          newcenter = {
            x: oldcenter.x + m.e,
            y: oldcenter.y + m.f
          }
        }
        const newRot = svgroot.createSVGTransform()
        newRot.setRotate(angle, newcenter.x, newcenter.y)
        if (tlist.numberOfItems) {
          tlist.insertItemBefore(newRot, 0)
        } else {
          tlist.appendItem(newRot)
        }
      }
    } else if (
      N === 1 &&
      tlist.getItem(0).type === SVGTransform.SVG_TRANSFORM_MATRIX
    ) {
      // Matrix operation
      m = transformListToTransform(tlist).matrix
      tlist.clear()

      // Handle remapping for matrix operation
      if (selected.tagName === 'use') {
        // For '<use>' elements, adjust the transform attribute directly
        const mExisting = transformListToTransform(
          getTransformList(selected)
        ).matrix
        const mNew = matrixMultiply(mExisting, m)

        // Clear the transform list and set the new transform
        tlist.clear()
        const newTransform = svgroot.createSVGTransform()
        newTransform.setMatrix(mNew)
        tlist.appendItem(newTransform)
      } else {
        // Remap other elements normally
        remapElement(selected, changes, m, svgCanvas)
      }

      if (angle) {
        const newRot = svgroot.createSVGTransform()
        newRot.setRotate(angle, newcenter.x, newcenter.y)
        tlist.appendItem(newRot)
      }
    } else {
      // Rotation or other transformations
      if (angle) {
        const newRot = svgroot.createSVGTransform()
        newRot.setRotate(angle, newcenter.x, newcenter.y)

        if (tlist.numberOfItems) {
          tlist.insertItemBefore(newRot, 0)
        } else {
          tlist.appendItem(newRot)
        }
      }
      if (tlist.numberOfItems === 0) {
        selected.removeAttribute('transform')
      }
      return null
    }
  } // End of non-group elements handling

  // Remove the 'transform' attribute if no transforms remain
  if (tlist.numberOfItems === 0) {
    selected.removeAttribute('transform')
  }

  // Record the changes for undo functionality
  batchCmd.addSubCommand(new ChangeElementCommand(selected, initial))

  return batchCmd
}
