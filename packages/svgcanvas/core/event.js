/**
 * Tools for event.
 * @module event
 * @license MIT
 * @copyright 2011 Jeff Schiller
 */
import {
  assignAttributes, cleanupNewElement, getElement, getRotationAngle, snapToGrid as snap, walkTree,
  preventClickDefault, setHref, getBBox, getStrokeOffsetAtZoom
} from './utilities.js'
import {
  convertAttrs, convertToNum
} from './units.js'
import {
  transformPoint, hasMatrixTransform, getMatrix, snapToAngle, getTransformList, NEAR_ZERO,
  isIdentity, getSelectorParentMatrix, toSVGMatrix
} from './math.js'
import { copySelectionStyle, getSelectionTarget } from './selection.js'
import { cloneSelection } from './selected-elem.js'
import { widenZeroDrawingStroke } from './stroke-width.js'
import { determinant, withStartTransform } from './recalculate.js'
import { addLinkedChanges, cancelSourceMoves, findLinkedMoves, getOwnOffset, refreshTexts } from './linked-moves.js'
import * as draw from './draw.js'
import * as pathModule from './path.js'
import * as hstry from './history.js'
import { findPos } from '../../svgcanvas/common/util.js'

// Includes the drawing tools of the polystar and shapes extensions
const shapeTools = new Set([
  'rect', 'square', 'ellipse', 'circle', 'line', 'image', 'text', 'fhpath', 'fhrect', 'fhellipse',
  'star', 'polygon', 'shapelib'
])

const {
  InsertElementCommand,
  BatchCommand,
  ChangeElementCommand
} = hstry

// Capture the child's axes before adding the temporary resize transforms.
// Include any transforms on the child, its link wrapper and the edited group.
const getGroupResizeMatrix = (canvas, target) => {
  if (canvas.getStartTransform()) {
    const { b, c } = getMatrix(target)
    if (b || c || getRotationAngle(target)) return null
  }
  const ctm = target.getScreenCTM()
  if (!ctm) return null
  const m = canvas.getrootSctm().multiply(ctm)
  const { a, b, c, d } = m
  if (!(a * d - b * c)) return null
  // With a quarter turn the horizontal grip changes the child's height.
  // Express the matrix in the swapped frame and swap the drag axes too.
  if (Math.abs(a) <= NEAR_ZERO * Math.abs(b) && Math.abs(d) <= NEAR_ZERO * Math.abs(c)) {
    return { a: b, b: 0, c: 0, d: c, swapAxes: true }
  }
  // A scale, reflection or single skew leaves at least one axis aligned.
  // Don't divide by a vanishing projection for an arbitrary rotation.
  const aligned = Math.abs(b) <= NEAR_ZERO * Math.abs(a) || Math.abs(c) <= NEAR_ZERO * Math.abs(d)
  return aligned ? m : null
}

// A resize goes inside the transforms of the element. Rotation is handled on its own, but a scale
// or skew also changes how far the pointer has moved there, and a mirrored side is on the other end.
const getResizeMatrix = (canvas, target, tlist) => {
  const types = [SVGTransform.SVG_TRANSFORM_SCALE, SVGTransform.SVG_TRANSFORM_SKEWX, SVGTransform.SVG_TRANSFORM_SKEWY]
  let changesLengths = false
  for (let i = 0; i < tlist.numberOfItems; i++) changesLengths ||= types.includes(tlist.getItem(i).type)
  const ctm = changesLengths && target.getScreenCTM()
  if (!ctm) return null
  // With the groups around it, because a shape can be resized while its group is being edited
  const { a, b, c, d } = canvas.getrootSctm().multiply(ctm)
  if (!(a * d - b * c)) return null
  // The grips turn with the element
  const angle = getRotationAngle(target) * Math.PI / 180
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  return {
    a: a * cos + b * sin,
    b: b * cos - a * sin,
    c: c * cos + d * sin,
    d: d * cos - c * sin
  }
}

/**
 * Finds how to resize a shape so that the edges of its frame follow the pointer.
 * @param {{a: number, b: number, c: number, d: number, swapAxes?: boolean}} matrix - From the shape to the frame
 * @param {string} mode - The grip on the frame, such as `se`
 * @param {number} dx - Movement of the pointer along the frame
 * @param {number} dy
 * @returns {{mode: string, dx: number, dy: number}} The same for the shape itself
 */
const toLocalResize = ({ a, b, c, d, swapAxes }, mode, dx, dy) => {
  if (swapAxes) {
    const swapped = { n: 'w', s: 'e', w: 'n', e: 's' }
    mode = mode.replace(/[nsew]/g, side => swapped[side])
    ;[dx, dy] = [dy, dx]
  }
  let localMode = mode
  if (a < 0) localMode = localMode.replace(/[ew]/, side => side === 'e' ? 'w' : 'e')
  if (d < 0) localMode = localMode.replace(/[ns]/, side => side === 'n' ? 's' : 'n')
  // The side or corner across the grip stays, so the shape grows to these sides
  const x = localMode.includes('w') ? -1 : 1
  const y = localMode.includes('n') ? -1 : 1
  // With a skew, an edge of the frame can touch a corner that only one of the sizes moves
  const horizontal = mode.includes('w') ? Math.min : Math.max
  const vertical = mode.includes('n') ? Math.min : Math.max
  const m = { a: horizontal(a * x, 0), b: vertical(b * x, 0), c: horizontal(c * y, 0), d: vertical(d * y, 0) }
  const width = /[ew]/.test(mode)
  const height = /[ns]/.test(mode)
  const determinant = m.a * m.d - m.b * m.c
  if (width && height && determinant) {
    return { mode: localMode, dx: x * (m.d * dx - m.c * dy) / determinant, dy: y * (m.a * dy - m.b * dx) / determinant }
  }
  return { mode: localMode, dx: width && m.a ? x * dx / m.a : 0, dy: height && m.d ? y * dy / m.d : 0 }
}

// Equal computed and attribute values need not mean the attribute controls
// the size. For example a rule can set the same width as the original SVG.
const hasGeometryStyle = (rect, names) => {
  const setsGeometry = style => names.some(name => style.getPropertyValue(name))
  if (setsGeometry(rect.style)) return true
  const matches = rules => {
    for (const rule of rules) {
      if (rule.selectorText && setsGeometry(rule.style) && rect.matches(rule.selectorText)) return true
      if (rule.cssRules && matches(rule.cssRules)) return true
      if (rule.styleSheet && matches(rule.styleSheet.cssRules)) return true
    }
    return false
  }
  const root = rect.getRootNode()
  try {
    return [...root.styleSheets, ...root.adoptedStyleSheets].some(sheet => matches(sheet.cssRules))
  } catch {
    // An inaccessible stylesheet or namespaced selector may control geometry.
    return true
  }
}

// A release outside the canvas must discard the preview and its listeners.
const watchResize = (canvas, complete) => {
  const controller = new AbortController()
  const finish = commit => {
    controller.abort()
    return complete(commit)
  }
  const cancel = evt => {
    // Releasing the secondary button leaves the primary drag running.
    if (evt?.type === 'mouseup' && evt.button === 2) return
    finish(false)
    canvas.resizeStroke?.cancel()
    canvas.setStarted(false)
    canvas.setCurrentMode('select')
    canvas.setStartTransform(null)
    canvas.resizeMatrix = null
  }
  for (const type of ['mouseup', 'touchend', 'touchcancel', 'pointercancel', 'blur']) {
    // The touch adapter emits a mouseup while handling touchcancel at the SVG root.
    window.addEventListener(type, cancel, { signal: controller.signal, capture: type === 'touchcancel' })
  }
  return { finish, cancel }
}

// A rectangle can change size in its own units. Keep a scale it had before
// the drag: a single stroke-width can't reproduce two different axis scales.
const startScaledRectResize = (canvas, rect) => {
  if (rect.localName !== 'rect' || !canvas.getStartTransform()) return
  const { a, b, c, d } = getMatrix(rect)
  if (b || c || a <= 0 || d <= 0 || (a === 1 && d === 1)) return
  const style = getComputedStyle(rect)
  if (style.stroke === 'none' || style.vectorEffect !== 'none' || style.transformOrigin !== '0px 0px') return
  // Let the existing transform resize corners, markers and paint servers.
  if ([style.rx, style.ry].some(radius => parseFloat(radius) > 0)) return
  if ([style.markerStart, style.markerMid, style.markerEnd].some(value => value && value !== 'none')) return
  if ([style.fill, style.stroke, style.filter, style.clipPath, style.maskImage].some(v => v?.includes('url('))) return
  const screen = rect.getScreenCTM()
  if (!screen) return
  const scale = canvas.getrootSctm().multiply(screen)
  if (scale.a <= NEAR_ZERO || scale.d <= NEAR_ZERO || Math.abs(scale.b) > NEAR_ZERO || Math.abs(scale.c) > NEAR_ZERO) return

  const bounds = rect.getBBox()
  const names = ['x', 'y', 'width', 'height']
  if (hasGeometryStyle(rect, names)) return
  const box = Object.fromEntries(names.map(name => [name, rect[name].baseVal.value]))
  // Skip overridden geometry, allowing for Firefox rounding percentage lengths in getBBox().
  if (names.some(name => !rect[name].baseVal.unitType || Math.abs(box[name] - bounds[name]) > 1e-6 * Math.max(1, Math.abs(box[name])))) return
  const old = Object.fromEntries(names.map(name => [name, rect.getAttribute(name)]))
  const update = (sx, sy, ox, oy) => {
    // Writing the live lengths keeps the units of the source rectangle.
    const w = box.width * sx
    const h = box.height * sy
    const next = {
      x: ox + (box.x - ox) * sx + Math.min(w, 0),
      y: oy + (box.y - oy) * sy + Math.min(h, 0),
      width: Math.abs(w),
      height: Math.abs(h)
    }
    for (const name of names) {
      if (next[name] !== rect[name].baseVal.value) rect[name].baseVal.value = next[name]
    }
  }
  const finish = commit => {
    canvas.scaledRectResize = null
    if (commit) {
      if (names.some(name => old[name] !== rect.getAttribute(name))) return new ChangeElementCommand(rect, old)
    } else {
      for (const name of names) {
        if (old[name] === null) rect.removeAttribute(name)
        else rect.setAttribute(name, old[name])
      }
      if (canvas.getSvgContent().contains(rect)) canvas.selectorManager.requestSelector(rect).resize()
    }
  }
  return { rect, box, scale, update, ...watchResize(canvas, finish) }
}

// Whether CSS controls the element's transform instead of (or in addition to) its SVG attribute.
const hasCssTransform = (canvas, target) => {
  const { transform, translate, rotate, scale, transformOrigin } = getComputedStyle(target)
  if ([translate, rotate, scale].some(value => value && value !== 'none')) return true
  if (canvas.getStartTransform()) {
    return transformOrigin !== '0px 0px' || hasGeometryStyle(target, ['transform'])
  }
  return Boolean(transform && transform !== 'none')
}

const hasTransformedLink = (target, root) => {
  for (let node = target.parentNode; node && node !== root; node = node.parentNode) {
    if (node.tagName === 'a' && node.transform?.baseVal?.numberOfItems) return true
  }
  return false
}

const isFiniteMatrix = matrix =>
  ['a', 'b', 'c', 'd', 'e', 'f'].every(key => Number.isFinite(matrix[key]))

// Resize a child inside a transformed group or link when its axes cannot be mapped
// to a simple local scale (e.g. a matrix/skewed/rotated child or a rotated/skewed ancestor).
// Conjugates the page-space resize through the ancestor transform: P^-1 * R_page * P * E.
const startGroupMatrixResize = (canvas, target, tlist) => {
  const parentMatrix = getSelectorParentMatrix(target)
  if (!parentMatrix || isIdentity(parentMatrix) || !isFiniteMatrix(parentMatrix)) return null
  const { a, b, c, d } = parentMatrix
  const sxParent = Math.hypot(a, b)
  const syParent = Math.hypot(c, d)
  // Compare the area to both axis lengths so a small uniform scale is valid.
  if (Math.abs(determinant(parentMatrix)) <= NEAR_ZERO * sxParent * syParent) return null

  // A translation alone does not affect a single rotation's local axes.
  if (Math.abs(a - 1) <= NEAR_ZERO && Math.abs(d - 1) <= NEAR_ZERO &&
    Math.abs(b) <= NEAR_ZERO && Math.abs(c) <= NEAR_ZERO &&
    tlist.numberOfItems === 1 && tlist.getItem(0).type === SVGTransform.SVG_TRANSFORM_ROTATE) return null

  // Keep the existing local-axis resize when a single skew leaves one
  // axis aligned. Stretching its screen box would also change the shear.
  if (!hasMatrixTransform(tlist)) {
    const local = getResizeMatrix(canvas, target, tlist)
    if (local && (Math.abs(local.b) <= NEAR_ZERO * Math.abs(local.a) ||
      Math.abs(local.c) <= NEAR_ZERO * Math.abs(local.d))) return null
  }

  // The selector is already in its unrotated frame. Its screen margin
  // and a fixed stroke stay constant, while a normal stroke scales too.
  const svgRoot = canvas.getSvgRoot()
  const angle = getRotationAngle(target)
  const { x, y, width, height } = canvas.getInitBbox()
  const zoom = canvas.getZoom()
  const margin = (target.tagName === 'text' ? 3 : 1) / zoom
  const style = getComputedStyle(target)
  const fixed = style.vectorEffect === 'non-scaling-stroke'
  const stroke = getStrokeOffsetAtZoom(target, zoom, parentMatrix)
  const bounds = inset => ({
    x: x + inset, y: y + inset, width: width - 2 * inset, height: height - 2 * inset
  })
  const box = bounds(fixed ? margin + stroke.x : margin)
  const cx = x + width / 2
  const cy = y + height / 2
  const rot = svgRoot.createSVGTransform()
  rot.setRotate(angle, cx, cy)
  const frame = parentMatrix.inverse().multiply(rot.matrix)
  const inverse = frame.inverse()
  if (!isFiniteMatrix(frame) || !isFiniteMatrix(inverse)) return null
  const startAttr = canvas.getStartTransform()
  const first = tlist.numberOfItems ? tlist.getItem(0) : null
  const prefix = first?.type === SVGTransform.SVG_TRANSFORM_MATRIX ? first.matrix : null
  let mutated = false

  const update = (sx, sy, ox, oy) => {
    if (sx === 1 && sy === 1) {
      restore()
      return
    }
    const scaleAt = (x, y) => new DOMMatrix()
      .translate(x, y)
      .scaleNonUniform(sx, sy)
      .translate(-x, -y)
    let delta
    if (sx === sy) {
      // A uniform scale commutes with any linear transform. Map just its
      // pivot so roundoff cannot turn it into a skew and prevent baking.
      const pivot = transformPoint(ox, oy, frame)
      delta = scaleAt(pivot.x, pivot.y)
    } else {
      delta = frame.multiply(scaleAt(ox, oy)).multiply(inverse)
    }
    const next = toSVGMatrix(prefix ? delta.multiply(prefix) : delta)
    if (!isFiniteMatrix(next)) return
    // Keep every original rotation editable and avoid accumulating
    // extra matrix entries across repeated resizes.
    const transform = svgRoot.createSVGTransform()
    transform.setMatrix(next)
    if (mutated || prefix) tlist.replaceItem(transform, 0)
    else tlist.insertItemBefore(transform, 0)
    mutated = true
  }

  const restore = () => {
    if (!mutated) return
    if (startAttr) {
      target.setAttribute('transform', startAttr)
    } else {
      target.removeAttribute('transform')
    }
    mutated = false
    if (canvas.getSvgContent().contains(target)) {
      canvas.selectorManager.requestSelector(target).resize()
    }
  }

  const finish = commit => {
    canvas.groupMatrixResize = null
    if (!commit) restore()
  }

  // A plain rectangle can absorb uniform scaling into its geometry at
  // mouseup. Preview that case with its original stroke thickness. Baking
  // leaves corner radii alone, so a rounded rectangle keeps the matrix.
  const uniformParent = Math.abs(a * c + b * d) <= NEAR_ZERO * sxParent * syParent &&
    Math.abs(sxParent - syParent) <= NEAR_ZERO * Math.max(sxParent, syParent)
  const canBake = !startAttr && target.tagName === 'rect' && uniformParent &&
    ![style.clipPath, style.maskImage].some(value => value && value !== 'none') &&
    !hasGeometryStyle(target, ['x', 'y', 'width', 'height']) &&
    ![style.rx, style.ry].some(value => parseFloat(value) > 0)
  const geometry = bounds(margin + stroke.x)
  // Blink clamps rectangle lengths above 2^25 - 4. A corner moves by at
  // most the diagonal times the scale change. Keep the matrix if writing
  // geometry could clip the preview on release.
  let maxDrag = 0
  if (canBake) {
    const rect = target.getBBox()
    const largest = Math.max(Math.abs(rect.x), Math.abs(rect.y), rect.width, rect.height)
    maxDrag = (2 ** 25 - 4 - largest) * Math.min(geometry.width, geometry.height) / Math.hypot(rect.width, rect.height)
  }
  const resize = {
    target,
    update,
    ...watchResize(canvas, finish),
    bake: false,
    getBox (uniform, dx, dy) {
      const bake = uniform && canBake && Math.max(Math.abs(dx), Math.abs(dy)) <= maxDrag
      if (bake !== resize.bake) {
        restore()
        if (bake) previewResizeStroke(canvas, target)
        else canvas.resizeStroke?.cancel()
        resize.bake = bake
      }
      return bake ? geometry : box
    }
  }
  return resize
}

// Keep the temporary resize transform out of the stroke without editing SVG
// attributes. A single width can represent uniform scale, but not skew.
const previewResizeStroke = (canvas, target) => {
  canvas.resizeStroke?.cancel()
  if (!target.animate || !(target instanceof SVGGeometryElement)) return
  const style = getComputedStyle(target)
  if (style.stroke === 'none' || style.vectorEffect !== 'none') return
  // Percentage lengths use the viewport's normalized diagonal. The canvas
  // converter uses the drawing viewport, so don't use it for nested viewports.
  const widthValue = style.strokeWidth
  let strokeWidth
  if (widthValue.endsWith('px')) strokeWidth = parseFloat(widthValue)
  else if (widthValue.endsWith('%') && target.viewportElement === canvas.getSvgContent()) {
    strokeWidth = convertToNum('stroke-width', widthValue, canvas)
  } else return

  const { a, b, c, d } = target.getScreenCTM()
  const scale = Math.hypot(a, b)
  if (Math.abs(scale - Math.hypot(c, d)) > 1e-6 || Math.abs(a * c + b * d) > 1e-6) return
  const width = strokeWidth * scale / canvas.getZoom()
  const frame = zoom => ({ vectorEffect: 'non-scaling-stroke', strokeWidth: `${width * zoom}px` })
  const animation = target.animate(frame(canvas.getZoom()), { fill: 'forwards' })
  const controller = new AbortController()
  const cancel = () => {
    controller.abort()
    animation.cancel()
    canvas.resizeStroke = null
  }
  canvas.resizeStroke = { cancel, setZoom: zoom => animation.effect.setKeyframes(frame(zoom)) }
  for (const type of ['mouseup', 'touchend', 'touchcancel', 'pointercancel', 'blur']) {
    window.addEventListener(type, cancel, { signal: controller.signal })
  }
}

/**
 * Bind pointer events to the drawing that owns the container.
 * @param {module:svgcanvas.SvgCanvas} canvas
 */
export const init = (canvas) => {
  const snapToGrid = value => snap(value, canvas)
  canvas.mouseDownEvent = evt => mouseDownEvent(evt, canvas, snapToGrid)
  canvas.mouseMoveEvent = evt => mouseMoveEvent(evt, canvas, snapToGrid)
  canvas.dblClickEvent = evt => dblClickEvent(evt, canvas)
  canvas.mouseUpEvent = evt => mouseUpEvent(evt, canvas)
  canvas.mouseOutEvent = evt => mouseOutEvent(evt, canvas)
  canvas.DOMMouseScrollEvent = evt => DOMMouseScrollEvent(evt, canvas)
}

const getBsplinePoint = (svgCanvas, t) => {
  const spline = { x: 0, y: 0 }
  const p0 = { x: svgCanvas.getControllPoint2('x'), y: svgCanvas.getControllPoint2('y') }
  const p1 = { x: svgCanvas.getControllPoint1('x'), y: svgCanvas.getControllPoint1('y') }
  const p2 = { x: svgCanvas.getStart('x'), y: svgCanvas.getStart('y') }
  const p3 = { x: svgCanvas.getEnd('x'), y: svgCanvas.getEnd('y') }
  const S = 1.0 / 6.0
  const t2 = t * t
  const t3 = t2 * t

  const m = [
    [-1, 3, -3, 1],
    [3, -6, 3, 0],
    [-3, 0, 3, 0],
    [1, 4, 1, 0]
  ]

  spline.x = S * (
    (p0.x * m[0][0] + p1.x * m[0][1] + p2.x * m[0][2] + p3.x * m[0][3]) * t3 +
    (p0.x * m[1][0] + p1.x * m[1][1] + p2.x * m[1][2] + p3.x * m[1][3]) * t2 +
    (p0.x * m[2][0] + p1.x * m[2][1] + p2.x * m[2][2] + p3.x * m[2][3]) * t +
    (p0.x * m[3][0] + p1.x * m[3][1] + p2.x * m[3][2] + p3.x * m[3][3])
  )
  spline.y = S * (
    (p0.y * m[0][0] + p1.y * m[0][1] + p2.y * m[0][2] + p3.y * m[0][3]) * t3 +
    (p0.y * m[1][0] + p1.y * m[1][1] + p2.y * m[1][2] + p3.y * m[1][3]) * t2 +
    (p0.y * m[2][0] + p1.y * m[2][1] + p2.y * m[2][2] + p3.y * m[2][3]) * t +
    (p0.y * m[3][0] + p1.y * m[3][1] + p2.y * m[3][2] + p3.y * m[3][3])
  )

  return {
    x: spline.x,
    y: spline.y
  }
}

// Convert a drawing-space vector to the axes of the temporary translate.
// Offsets do not affect a vector.
const getDragDelta = (svgCanvas, parent, dx, dy) => {
  const ctm = parent?.getScreenCTM()
  if (!ctm) return { x: dx, y: dy }
  const m = svgCanvas.getrootSctm().multiply(ctm)
  const det = m.a * m.d - m.b * m.c
  if (!Number.isFinite(det) || det === 0) return null
  const inverse = m.inverse()
  return {
    x: inverse.a * dx + inverse.c * dy,
    y: inverse.b * dx + inverse.d * dy
  }
}

// Record the copies immediately in case the pointer is released outside the canvas.
const beginDragCopy = (svgCanvas) => {
  const copies = cloneSelection(svgCanvas, 0, 0)
  if (!copies) return
  // A linked instance can move with its source without a drag transform of its own.
  const selection = new Set(svgCanvas.getSelectedElements())
  const { undoMgr } = svgCanvas
  svgCanvas.addCommandToHistory(copies)
  return (move, elements) => svgCanvas.undoMgr === undoMgr &&
    elements.every(elem => selection.has(elem)) && undoMgr.appendToLastBatch(copies, move)
}

const beginDragTransform = (svgCanvas, svgRoot, selectedElements) => {
  svgCanvas.dragStartTransforms = new Map()
  svgCanvas.dragLinks = findLinkedMoves(svgCanvas, selectedElements)
  for (const selectedElement of selectedElements) {
    if (!selectedElement || svgCanvas.dragLinks.followers.get(selectedElement)?.rests) { continue }
    svgCanvas.dragStartTransforms.set(
      selectedElement,
      selectedElement.getAttribute('transform') || ''
    )
    const tlist = getTransformList(selectedElement)
    if (!tlist) { continue }
    const xform = svgRoot.createSVGTransform()
    xform.setTranslate(0, 0)
    if (tlist.numberOfItems) {
      tlist.insertItemBefore(xform, 0)
    } else {
      tlist.appendItem(xform)
    }
  }
  svgCanvas.hasDragStartTransform = true
}

// Update only the temporary drag transform inserted at index 0.
const updateTransformList = (svgRoot, element, dx, dy) => {
  const xform = svgRoot.createSVGTransform()
  xform.setTranslate(dx, dy)
  const tlist = getTransformList(element)
  if (!tlist) { return }
  if (tlist.numberOfItems) {
    if (typeof tlist.replaceItem === 'function') {
      tlist.replaceItem(xform, 0)
    } else {
      tlist.removeItem(0)
      tlist.insertItemBefore(xform, 0)
    }
  } else {
    tlist.appendItem(xform)
  }
}

/**
 *
 * @param {MouseEvent} evt
 * @fires module:svgcanvas.SvgCanvas#event:transition
 * @fires module:svgcanvas.SvgCanvas#event:ext_mouseMove
 * @returns {void}
 */
const mouseMoveEvent = (evt, svgCanvas, snapToGrid) => {
  // if the mouse is move without dragging an element, just return.
  if (!svgCanvas.getStarted()) { return }
  if (evt.button === 1 || svgCanvas.spaceKey) { return }

  svgCanvas.textActions.init()

  evt.preventDefault()

  let selectedElements = svgCanvas.getSelectedElements()
  const zoom = svgCanvas.getZoom()
  const svgRoot = svgCanvas.getSvgRoot()
  const selected = selectedElements[0]

  let i
  let xya
  let cx
  let cy
  let dx
  let dy
  let selectionDelta
  let angle
  let box

  const pt = transformPoint(evt.clientX, evt.clientY, svgCanvas.getrootSctm())
  const mouseX = pt.x * zoom
  const mouseY = pt.y * zoom
  const shape = getElement(svgCanvas.getId(), svgRoot)

  let realX = mouseX / zoom
  let x = realX
  let realY = mouseY / zoom
  let y = realY

  if (svgCanvas.getCurConfig().gridSnapping) {
    x = snapToGrid(x)
    y = snapToGrid(y)
  }

  let tlist
  switch (svgCanvas.getCurrentMode()) {
    case 'select': {
      // we temporarily use a translate on the element(s) being dragged
      // this transform is removed upon mousing up and the element is
      // relocated to the new location
      if (selected) {
        dx = x - svgCanvas.getStartX()
        dy = y - svgCanvas.getStartY()
        if (svgCanvas.getCurConfig().gridSnapping) {
          dx = snapToGrid(dx)
          dy = snapToGrid(dy)
        }

        // Enable moving selection only if the pointer moved more than 4 px.
        // This prevents objects from being accidentally moved when (initially) selected
        const deltaThreshold = 4
        const deltaThresholdReached = Math.abs(dx) > deltaThreshold || Math.abs(dy) > deltaThreshold
        if (svgCanvas.moveSelectionThresholdReached || deltaThresholdReached) {
          const parent = svgCanvas.getCurrentGroup?.() ||
            svgCanvas.getCurrentDrawing?.().getCurrentLayer()
          selectionDelta = getDragDelta(svgCanvas, parent, dx, dy)
          if (!selectionDelta) { return }
          svgCanvas.moveSelectionThresholdReached = true
          let finishClone
          if (svgCanvas.cloneOnDrag) {
            svgCanvas.cloneOnDrag = false
            finishClone = beginDragCopy(svgCanvas)
            selectedElements = svgCanvas.getSelectedElements()
          }
          // Fresh copies need their own transforms even if the previous drag missed mouseup.
          if (finishClone || !svgCanvas.hasDragStartTransform) {
            beginDragTransform(svgCanvas, svgRoot, selectedElements)
            if (finishClone) svgCanvas.getDataStorage().put(svgCanvas.dragStartTransforms, 'finishClone', finishClone)
          }
          const { followers, nested, texts } = svgCanvas.dragLinks
          // A link can wrap just one of the selected shapes and scale it again.
          const deltas = new Map(selectedElements.filter(Boolean).map(el => [el, parent && el.parentElement !== parent
            ? getDragDelta(svgCanvas, el.parentElement, dx, dy)
            : selectionDelta]))
          deltas.forEach((delta, el) => {
            const follower = followers.get(el)
            if (!delta || follower?.rests) return
            const own = getOwnOffset(follower, delta, deltas.get(follower?.source) ?? { x: 0, y: 0 })
            updateTransformList(svgRoot, el, own.x, own.y)
          })
          cancelSourceMoves(nested, source => deltas.get(source))
          refreshTexts(texts)
          selectedElements.forEach((el) => {
            if (el) {
              // update our internal bbox that we're tracking while dragging
              svgCanvas.selectorManager.requestSelector(el).resize()
            }
          })
          svgCanvas.call('transition', selectedElements)
        }
      }
      break
    }
    case 'multiselect': {
      realX *= zoom
      realY *= zoom
      assignAttributes(svgCanvas.getRubberBox(), {
        x: Math.min(svgCanvas.getRStartX(), realX),
        y: Math.min(svgCanvas.getRStartY(), realY),
        width: Math.abs(realX - svgCanvas.getRStartX()),
        height: Math.abs(realY - svgCanvas.getRStartY())
      }, 100)

      // Only update shapes that enter or leave the box. Hit testing sees
      // links, while the selection can hold their child shapes.
      const remaining = new Set(selectedElements)
      const elemsToAdd = []
      for (const elem of svgCanvas.getIntersectionList()) {
        const target = getSelectionTarget(elem)
        if (target?.getBBox && !remaining.delete(target)) {
          elemsToAdd.push(elem)
        }
      }

      if (remaining.size) {
        svgCanvas.removeFromSelection([...remaining])
      }

      if (elemsToAdd.length > 0) {
        svgCanvas.addToSelection(elemsToAdd)
      }

      break
    }
    case 'resize': {
      // we track the resize bounding box and translate/scale the selected element
      // while the mouse is down, when mouse goes up, we use this to recalculate
      // the shape's coordinates
      tlist = getTransformList(selected)
      if (!tlist) { break }
      const local = svgCanvas.scaledRectResize
      const groupMatrix = !local && svgCanvas.groupMatrixResize?.target === selected
        ? svgCanvas.groupMatrixResize
        : null
      const matrix = !local && !groupMatrix && svgCanvas.resizeMatrix
      const prepend = !matrix && !groupMatrix && hasMatrixTransform(tlist)
      // For images, we maintain aspect ratio by default and relax when shift pressed
      const maintainAspectRatio = (selected.tagName !== 'image' && evt.shiftKey) || (selected.tagName === 'image' && !evt.shiftKey)
      dx = x - svgCanvas.getStartX()
      dy = y - svgCanvas.getStartY()
      const snapResize = svgCanvas.getCurConfig().gridSnapping
      if (snapResize) {
        dx = snapToGrid(dx)
        dy = snapToGrid(dy)
      }
      box = local?.box ?? groupMatrix?.getBox(maintainAspectRatio, dx, dy) ?? (prepend ? svgCanvas.getInitBbox() : getBBox(selected))
      let left = box.x
      let top = box.y
      let { width, height } = box

      // Rounding the starting geometry would move the fixed edge.
      if (snapResize && !local && !groupMatrix) {
        height = snapToGrid(height)
        width = snapToGrid(width)
      }

      if (local) {
        dx /= local.scale.a
        dy /= local.scale.d
      }

      // if rotated, adjust the dx,dy values
      angle = getRotationAngle(selected)
      let mode = svgCanvas.getCurrentResizeMode()
      if (angle) {
        const r = Math.sqrt(dx * dx + dy * dy)
        const theta = Math.atan2(dy, dx) - angle * Math.PI / 180.0
        dx = r * Math.cos(theta)
        dy = r * Math.sin(theta)
      }
      // Measure the drag in the axes of the edited shape
      if (matrix) ({ mode, dx, dy } = toLocalResize(matrix, mode, dx, dy))

      // if not stretching in y direction, set dy to 0
      // if not stretching in x direction, set dx to 0
      if (!mode.includes('n') && !mode.includes('s')) {
        dy = 0
      }
      if (!mode.includes('e') && !mode.includes('w')) {
        dx = 0
      }

      let // ts = null,
        tx = 0; let ty = 0
      let sy = height ? (height + dy) / height : 1
      let sx = width ? (width + dx) / width : 1
      // if we are dragging on the north side, then adjust the scale factor and ty
      if (mode.includes('n')) {
        sy = height ? (height - dy) / height : 1
        ty = height
      }

      // if we dragging on the east side, then adjust the scale factor and tx
      if (mode.includes('w')) {
        sx = width ? (width - dx) / width : 1
        tx = width
      }

      // update the transform list with translate,scale,translate
      const translateOrigin = svgRoot.createSVGTransform()
      const scale = svgRoot.createSVGTransform()
      const translateBack = svgRoot.createSVGTransform()

      if (snapResize && !local && !groupMatrix) {
        left = snapToGrid(left)
        tx = snapToGrid(tx)
        top = snapToGrid(top)
        ty = snapToGrid(ty)
      }

      translateOrigin.setTranslate(-(left + tx), -(top + ty))
      if (maintainAspectRatio) {
        if (sx === 1) {
          sx = sy
        } else { sy = sx }
      }
      scale.setScale(sx, sy)

      translateBack.setTranslate(left + tx, top + ty)
      if (local) {
        local.update(sx, sy, left + tx, top + ty)
      } else if (groupMatrix) {
        groupMatrix.update(sx, sy, left + tx, top + ty)
      } else if (prepend) {
        const diff = angle ? 1 : 0
        tlist.replaceItem(translateOrigin, 2 + diff)
        tlist.replaceItem(scale, 1 + diff)
        tlist.replaceItem(translateBack, Number(diff))
      } else {
        const N = tlist.numberOfItems
        tlist.replaceItem(translateBack, N - 3)
        tlist.replaceItem(scale, N - 2)
        tlist.replaceItem(translateOrigin, N - 1)
      }

      svgCanvas.selectorManager.requestSelector(selected).resize()
      svgCanvas.call('transition', selectedElements)

      break
    }
    case 'zoom': {
      realX *= zoom
      realY *= zoom
      assignAttributes(svgCanvas.getRubberBox(), {
        x: Math.min(svgCanvas.getRStartX() * zoom, realX),
        y: Math.min(svgCanvas.getRStartY() * zoom, realY),
        width: Math.abs(realX - svgCanvas.getRStartX() * zoom),
        height: Math.abs(realY - svgCanvas.getRStartY() * zoom)
      }, 100)
      break
    }
    case 'text': {
      assignAttributes(shape, {
        x,
        y
      }, 1000)
      break
    }
    case 'line': {
      if (svgCanvas.getCurConfig().gridSnapping) {
        x = snapToGrid(x)
        y = snapToGrid(y)
      }

      let x2 = x
      let y2 = y

      if (evt.shiftKey) {
        xya = snapToAngle(svgCanvas.getStartX(), svgCanvas.getStartY(), x2, y2)
        x2 = xya.x
        y2 = xya.y
      }

      shape.setAttribute('x2', x2)
      shape.setAttribute('y2', y2)
      break
    }
    case 'foreignObject': // fall through
    case 'square':
    case 'rect':
    case 'image': {
      // For images, we maintain aspect ratio by default and relax when shift pressed
      const maintainAspectRatio = (svgCanvas.getCurrentMode() === 'square') ||
        (svgCanvas.getCurrentMode() === 'image' && !evt.shiftKey) ||
        (svgCanvas.getCurrentMode() !== 'image' && evt.shiftKey)

      let
        w = Math.abs(x - svgCanvas.getStartX())
      let h = Math.abs(y - svgCanvas.getStartY())
      let newX; let newY
      if (maintainAspectRatio) {
        w = h = Math.max(w, h)
        newX = svgCanvas.getStartX() < x ? svgCanvas.getStartX() : svgCanvas.getStartX() - w
        newY = svgCanvas.getStartY() < y ? svgCanvas.getStartY() : svgCanvas.getStartY() - h
      } else {
        newX = Math.min(svgCanvas.getStartX(), x)
        newY = Math.min(svgCanvas.getStartY(), y)
      }

      if (svgCanvas.getCurConfig().gridSnapping) {
        w = snapToGrid(w)
        h = snapToGrid(h)
        newX = snapToGrid(newX)
        newY = snapToGrid(newY)
      }

      assignAttributes(shape, {
        width: w,
        height: h,
        x: newX,
        y: newY
      }, 1000)

      break
    }
    case 'circle': {
      cx = Number(shape.getAttribute('cx'))
      cy = Number(shape.getAttribute('cy'))
      let rad = Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy))
      if (svgCanvas.getCurConfig().gridSnapping) {
        rad = snapToGrid(rad)
      }
      shape.setAttribute('r', rad)
      break
    }
    case 'ellipse': {
      cx = Number(shape.getAttribute('cx'))
      cy = Number(shape.getAttribute('cy'))
      if (svgCanvas.getCurConfig().gridSnapping) {
        x = snapToGrid(x)
        cx = snapToGrid(cx)
        y = snapToGrid(y)
        cy = snapToGrid(cy)
      }
      shape.setAttribute('rx', Math.abs(x - cx))
      const ry = Math.abs(evt.shiftKey ? (x - cx) : (y - cy))
      shape.setAttribute('ry', ry)
      break
    }
    case 'fhellipse':
    case 'fhrect': {
      svgCanvas.setFreehand('minx', Math.min(realX, svgCanvas.getFreehand('minx')))
      svgCanvas.setFreehand('maxx', Math.max(realX, svgCanvas.getFreehand('maxx')))
      svgCanvas.setFreehand('miny', Math.min(realY, svgCanvas.getFreehand('miny')))
      svgCanvas.setFreehand('maxy', Math.max(realY, svgCanvas.getFreehand('maxy')))
    }
    // Fallthrough
    case 'fhpath': {
      // dAttr += + realX + ',' + realY + ' ';
      // shape.setAttribute('points', dAttr);
      svgCanvas.setEnd('x', realX)
      svgCanvas.setEnd('y', realY)
      if (svgCanvas.getControllPoint2('x') && svgCanvas.getControllPoint2('y')) {
        for (i = 0; i < svgCanvas.getStepCount() - 1; i++) {
          svgCanvas.setParameter(i / svgCanvas.getStepCount())
          svgCanvas.setNextParameter((i + 1) / svgCanvas.getStepCount())
          svgCanvas.setbSpline(getBsplinePoint(svgCanvas, svgCanvas.getNextParameter()))
          svgCanvas.setNextPos({ x: svgCanvas.getbSpline('x'), y: svgCanvas.getbSpline('y') })
          svgCanvas.setbSpline(getBsplinePoint(svgCanvas, svgCanvas.getParameter()))
          svgCanvas.setSumDistance(
            svgCanvas.getSumDistance() + Math.sqrt((svgCanvas.getNextPos('x') -
              svgCanvas.getbSpline('x')) * (svgCanvas.getNextPos('x') -
                svgCanvas.getbSpline('x')) + (svgCanvas.getNextPos('y') -
                  svgCanvas.getbSpline('y')) * (svgCanvas.getNextPos('y') - svgCanvas.getbSpline('y')))
          )
          if (svgCanvas.getSumDistance() > svgCanvas.getThreSholdDist()) {
            svgCanvas.setSumDistance(svgCanvas.getSumDistance() - svgCanvas.getThreSholdDist())

            // Faster than completely re-writing the points attribute.
            const point = svgCanvas.getSvgContent().createSVGPoint()
            point.x = svgCanvas.getbSpline('x')
            point.y = svgCanvas.getbSpline('y')
            shape.points.appendItem(point)
          }
        }
      }
      svgCanvas.setControllPoint2('x', svgCanvas.getControllPoint1('x'))
      svgCanvas.setControllPoint2('y', svgCanvas.getControllPoint1('y'))
      svgCanvas.setControllPoint1('x', svgCanvas.getStart('x'))
      svgCanvas.setControllPoint1('y', svgCanvas.getStart('y'))
      svgCanvas.setStart({ x: svgCanvas.getEnd('x'), y: svgCanvas.getEnd('y') })
      break
      // update path stretch line coordinates
    }
    case 'path': // fall through
    case 'pathedit': {
      x *= zoom
      y *= zoom

      if (svgCanvas.getCurConfig().gridSnapping) {
        x = snapToGrid(x)
        y = snapToGrid(y)
        svgCanvas.setStartX(snapToGrid(svgCanvas.getStartX()))
        svgCanvas.setStartY(snapToGrid(svgCanvas.getStartY()))
      }
      if (evt.shiftKey) {
        const { path } = pathModule
        let x1; let y1
        if (path) {
          x1 = path.dragging ? path.dragging[0] : svgCanvas.getStartX()
          y1 = path.dragging ? path.dragging[1] : svgCanvas.getStartY()
        } else {
          x1 = svgCanvas.getStartX()
          y1 = svgCanvas.getStartY()
        }
        xya = snapToAngle(x1, y1, x, y);
        ({ x, y } = xya)
      }

      if (svgCanvas.getRubberBox()?.getAttribute('display') !== 'none') {
        realX *= zoom
        realY *= zoom
        assignAttributes(svgCanvas.getRubberBox(), {
          x: Math.min(svgCanvas.getRStartX() * zoom, realX),
          y: Math.min(svgCanvas.getRStartY() * zoom, realY),
          width: Math.abs(realX - svgCanvas.getRStartX() * zoom),
          height: Math.abs(realY - svgCanvas.getRStartY() * zoom)
        }, 100)
      }
      svgCanvas.pathActions.mouseMove(x, y)

      break
    }
    case 'textedit': {
      x *= zoom
      y *= zoom
      svgCanvas.textActions.mouseMove(mouseX, mouseY)

      break
    }
    case 'rotate': {
      box = getBBox(selected)
      cx = box.x + box.width / 2
      cy = box.y + box.height / 2
      const m = getMatrix(selected)
      const center = transformPoint(cx, cy, m)
      cx = center.x
      cy = center.y
      angle = ((Math.atan2(cy - y, cx - x) * (180 / Math.PI)) - 90) % 360
      if (svgCanvas.getCurConfig().gridSnapping) {
        angle = snapToGrid(angle)
      }
      if (evt.shiftKey) { // restrict rotations to nice angles (WRS)
        const snap = 45
        angle = Math.round(angle / snap) * snap
      }

      svgCanvas.setRotationAngle(angle < -180 ? (360 + angle) : angle, true)
      svgCanvas.call('transition', selectedElements)
      break
    }
    default:
      // A mode can be defined by an extenstion
      break
  }

  /**
  * The mouse has moved on the canvas area.
  * @event module:svgcanvas.SvgCanvas#event:ext_mouseMove
  * @type {PlainObject}
  * @property {MouseEvent} event The event object
  * @property {Float} mouse_x x coordinate on canvas
  * @property {Float} mouse_y y coordinate on canvas
  * @property {{x: number, y: number}} [selectionDelta] Translation applied to the selection in its parent's coordinates
  * @property {Element} selected Refers to the first selected element
  */
  svgCanvas.runExtensions('mouseMove', /** @type {module:svgcanvas.SvgCanvas#event:ext_mouseMove} */ {
    event: evt,
    mouse_x: mouseX,
    mouse_y: mouseY,
    selectionDelta,
    selected
  })
} // mouseMove()

/**
*
* @returns {void}
*/
const mouseOutEvent = (evt, svgCanvas) => {
  if (svgCanvas.getCurrentMode() !== 'select' && svgCanvas.getStarted()) {
    const event = new MouseEvent('mouseup', {
      bubbles: true,
      cancelable: true,
      clientX: evt?.clientX ?? 0,
      clientY: evt?.clientY ?? 0,
      button: evt?.button ?? 0,
      buttons: evt?.buttons ?? 0,
      altKey: evt?.altKey ?? false,
      ctrlKey: evt?.ctrlKey ?? false,
      metaKey: evt?.metaKey ?? false,
      shiftKey: evt?.shiftKey ?? false
    })
    svgCanvas.getDOMContainer().dispatchEvent(event)
  }
}

// - in create mode, the element's opacity is set properly, we create an InsertElementCommand
// and store it on the Undo stack
// - in move/resize mode, the element's attributes which were affected by the move/resize are
// identified, a ChangeElementCommand is created and stored on the stack for those attrs
// this is done in when we recalculate the selected dimensions()
/**
*
* @param {MouseEvent} evt
* @fires module:svgcanvas.SvgCanvas#event:zoomed
* @fires module:svgcanvas.SvgCanvas#event:changed
* @fires module:svgcanvas.SvgCanvas#event:ext_mouseUp
* @returns {void}
*/
const mouseUpEvent = (evt, svgCanvas) => {
  evt.preventDefault()
  const didMoveSelection = svgCanvas.moveSelectionThresholdReached || Boolean(svgCanvas.dragStartTransforms)
  svgCanvas.moveSelectionThresholdReached = false
  svgCanvas.cloneOnDrag = false
  svgCanvas.resizeStroke?.cancel()
  if (evt.button === 2) { return }
  if (!svgCanvas.getStarted()) { return }

  svgCanvas.textActions.init()

  const selectedElements = svgCanvas.getSelectedElements()
  const zoom = svgCanvas.getZoom()

  const tempJustSelected = svgCanvas.getJustSelected()
  svgCanvas.setJustSelected(null)

  const pt = transformPoint(evt.clientX, evt.clientY, svgCanvas.getrootSctm())
  const mouseX = pt.x * zoom
  const mouseY = pt.y * zoom
  const x = mouseX / zoom
  const y = mouseY / zoom

  let element = getElement(svgCanvas.getId(), svgCanvas.getSvgRoot())
  let keep = false

  const realX = x
  const realY = y

  // TODO: Make true when in multi-unit mode
  const useUnit = false // (svgCanvas.getCurConfig().baseUnit !== 'px');
  svgCanvas.setStarted(false)
  let t
  const mouseUpMode = svgCanvas.getCurrentMode()
  switch (mouseUpMode) {
    // intentionally fall-through to select here
    case 'resize':
    case 'multiselect':
      if (svgCanvas.getRubberBox()) {
        svgCanvas.getRubberBox().setAttribute('display', 'none')
        svgCanvas.setCurBBoxes([])
      }
      svgCanvas.setCurrentMode('select')
    // Fallthrough
    case 'select':
      if (selectedElements[0]) {
        // if we only have one selected element
        if (!selectedElements[1]) {
          // set our current stroke/fill properties to the element's
          const selected = selectedElements[0]
          // Selection starts on pointer down, but the drawing style is copied on release.
          if (copySelectionStyle(svgCanvas, selected)) svgCanvas.call('selectionPaintChanged', selected)
          svgCanvas.selectorManager.requestSelector(selected).showGrips(true)
        }
        // if it was being dragged/resized
        const hasPointerDelta = realX !== svgCanvas.getRStartX() || realY !== svgCanvas.getRStartY()
        const shouldCommitTransform = mouseUpMode === 'select'
          ? didMoveSelection
          : hasPointerDelta
        const local = svgCanvas.scaledRectResize
        const resized = local?.finish(shouldCommitTransform)
        const groupMatrix = svgCanvas.groupMatrixResize
        groupMatrix?.finish(shouldCommitTransform)
        if (shouldCommitTransform) {
          // Only recalculate dimensions after actual dragging/resizing to avoid
          // unwanted transform flattening on simple clicks

          // Create a single batch command for all moved elements
          const batchCmd = new BatchCommand('position')
          const changedElements = []

          const links = svgCanvas.dragStartTransforms && svgCanvas.dragLinks
          const resting = []
          selectedElements.forEach((elem) => {
            if (!elem) return
            if (links?.followers.get(elem)?.rests) {
              resting.push(elem)
              return
            }

            const tlist = getTransformList(elem)
            if (!tlist || tlist.numberOfItems === 0) return

            // Get the transform from BEFORE this interaction started. `dragStartTransforms`
            // is only populated for 'select'-mode (move) drags; 'resize'/'rotate' drags fall
            // through to this same code with dragStartTransforms left null, so fall back to
            // the value captured at mousedown via setStartTransform, which correctly reflects
            // the prior transform (e.g. a matrix left by an earlier move) regardless of mode.
            const oldTransform = svgCanvas.dragStartTransforms?.has(elem)
              ? svgCanvas.dragStartTransforms.get(elem)
              : (svgCanvas.getStartTransform() || '')

            // recalculateDimensions uses startTransform when building its undo command.
            // Set it per element so multi-selection preserves every original transform.
            // Keep the frame used by the preview. Baking its matrix into a
            // path can change the local bounding box even for identical pixels.
            const keepMatrix = groupMatrix?.target === elem && !groupMatrix.bake
            const cmd = local?.rect === elem || keepMatrix
              ? resized
              : withStartTransform(
                svgCanvas,
                oldTransform,
                () => svgCanvas.recalculateDimensions(elem)
              )
            if (cmd) {
              batchCmd.addSubCommand(cmd)
              changedElements.push(elem)
            } else {
              const newTransform = elem.getAttribute('transform') || ''
              if (newTransform !== oldTransform) {
                batchCmd.addSubCommand(new ChangeElementCommand(elem, { transform: oldTransform }))
                changedElements.push(elem)
              } else if (links?.followers.has(elem)) {
                resting.push(elem)
              }
            }
          })

          if (!batchCmd.isEmpty()) {
            // These moved along with their source. Whatever is attached to them has to follow on undo.
            for (const elem of resting) {
              batchCmd.addSubCommand(new ChangeElementCommand(elem, { transform: elem.getAttribute('transform') }))
              changedElements.push(elem)
            }
          }
          if (links) addLinkedChanges(batchCmd, links)

          if (!batchCmd.isEmpty()) {
            const start = svgCanvas.dragStartTransforms
            const finishClone = mouseUpMode === 'select' && start && svgCanvas.getDataStorage().get(start, 'finishClone')
            if (!finishClone || !finishClone(batchCmd, changedElements)) {
              svgCanvas.addCommandToHistory(batchCmd)
            }
          }
          if (changedElements.length) {
            svgCanvas.call('changed', changedElements)
          }

          const len = selectedElements.length
          for (let i = 0; i < len; ++i) {
            if (!selectedElements[i]) { break }
            svgCanvas.selectorManager.requestSelector(selectedElements[i]).resize()
          }
          // no change in position/size, so maybe we should move to pathedit
        } else {
          t = evt.target
          if (selectedElements[0].nodeName === 'path' && !selectedElements[1]) {
            svgCanvas.pathActions.select(selectedElements[0])
            // if it was a path
            // else, if it was selected and this is a shift-click, remove it from selection
          } else if (evt.shiftKey && tempJustSelected !== t) {
            svgCanvas.removeFromSelection([t])
          }
        } // no change in mouse position

        // Remove the styles that the editor added, but keep those of the drawing
        const elem = selectedElements[0]
        if (elem) {
          // The contents of a foreignObject can have their own cursor
          const editorStyles = elem.localName === 'foreignObject'
            ? ['pointer-events']
            : ['pointer-events', 'cursor']
          walkTree(elem, (el) => {
            if (!el.hasAttribute('style')) return
            editorStyles.forEach(name => el.style.removeProperty(name))
            if (!el.getAttribute('style')) el.removeAttribute('style')
          })
        }
      }
      // Undo can clear the selection before the pointer is released.
      svgCanvas.dragStartTransforms = null
      svgCanvas.dragLinks = null
      svgCanvas.hasDragStartTransform = false
      if (mouseUpMode === 'multiselect' && selectedElements.some(Boolean)) {
        svgCanvas.call('selected', selectedElements)
      }
      return
    case 'zoom': {
      svgCanvas.getRubberBox()?.setAttribute('display', 'none')
      const factor = evt.shiftKey ? 0.5 : 2
      svgCanvas.call('zoomed', {
        x: Math.min(svgCanvas.getRStartX(), realX),
        y: Math.min(svgCanvas.getRStartY(), realY),
        width: Math.abs(realX - svgCanvas.getRStartX()),
        height: Math.abs(realY - svgCanvas.getRStartY()),
        factor
      })
      return
    } case 'fhpath': {
      // Check that the path contains at least 2 points; a degenerate one-point path
      // causes problems.
      // Webkit ignores how we set the points attribute with commas and uses space
      // to separate all coordinates, see https://bugs.webkit.org/show_bug.cgi?id=29870
      svgCanvas.setSumDistance(0)
      svgCanvas.setControllPoint2('x', 0)
      svgCanvas.setControllPoint2('y', 0)
      svgCanvas.setControllPoint1('x', 0)
      svgCanvas.setControllPoint1('y', 0)
      svgCanvas.setStart({ x: 0, y: 0 })
      svgCanvas.setEnd('x', 0)
      svgCanvas.setEnd('y', 0)
      const coords = element.getAttribute('points')
      const commaIndex = coords.indexOf(',')
      keep = commaIndex >= 0 ? coords.includes(',', commaIndex + 1) : coords.includes(' ', coords.indexOf(' ') + 1)
      if (keep) {
        element = svgCanvas.pathActions.smoothPolylineIntoPath(element)
      }
      break
    } case 'line': {
      const x1 = element.getAttribute('x1')
      const y1 = element.getAttribute('y1')
      const x2 = element.getAttribute('x2')
      const y2 = element.getAttribute('y2')
      keep = (x1 !== x2 || y1 !== y2)
    }
      break
    case 'foreignObject':
    case 'square':
    case 'rect':
    case 'image': {
      const width = element.getAttribute('width')
      const height = element.getAttribute('height')
      // Image should be kept regardless of size (use inherit dimensions later)
      const widthNum = Number(width)
      const heightNum = Number(height)
      keep = widthNum >= 1 || heightNum >= 1 || svgCanvas.getCurrentMode() === 'image'
    }
      break
    case 'circle':
      keep = (element.getAttribute('r') !== '0')
      break
    case 'ellipse': {
      const rx = Number(element.getAttribute('rx'))
      const ry = Number(element.getAttribute('ry'))
      keep = (rx || ry)
    }
      break
    case 'fhellipse':
      if ((svgCanvas.getFreehand('maxx') - svgCanvas.getFreehand('minx')) > 0 &&
        (svgCanvas.getFreehand('maxy') - svgCanvas.getFreehand('miny')) > 0) {
        element = svgCanvas.addSVGElementsFromJson({
          element: 'ellipse',
          curStyles: true,
          attr: {
            cx: (svgCanvas.getFreehand('minx') + svgCanvas.getFreehand('maxx')) / 2,
            cy: (svgCanvas.getFreehand('miny') + svgCanvas.getFreehand('maxy')) / 2,
            rx: (svgCanvas.getFreehand('maxx') - svgCanvas.getFreehand('minx')) / 2,
            ry: (svgCanvas.getFreehand('maxy') - svgCanvas.getFreehand('miny')) / 2,
            id: svgCanvas.getId()
          }
        })
        svgCanvas.call('changed', [element])
        keep = true
      }
      break
    case 'fhrect':
      if ((svgCanvas.getFreehand('maxx') - svgCanvas.getFreehand('minx')) > 0 &&
        (svgCanvas.getFreehand('maxy') - svgCanvas.getFreehand('miny')) > 0) {
        element = svgCanvas.addSVGElementsFromJson({
          element: 'rect',
          curStyles: true,
          attr: {
            x: svgCanvas.getFreehand('minx'),
            y: svgCanvas.getFreehand('miny'),
            width: (svgCanvas.getFreehand('maxx') - svgCanvas.getFreehand('minx')),
            height: (svgCanvas.getFreehand('maxy') - svgCanvas.getFreehand('miny')),
            id: svgCanvas.getId()
          }
        })
        svgCanvas.call('changed', [element])
        keep = true
      }
      break
    case 'text':
      keep = true
      svgCanvas.selectOnly([element])
      svgCanvas.textActions.start(element)
      break
    case 'path': {
      // set element to null here so that it is not removed nor finalized
      element = null
      // continue to be set to true so that mouseMove happens
      svgCanvas.setStarted(true)

      const res = svgCanvas.pathActions.mouseUp(evt, element, mouseX, mouseY);
      ({ element } = res);
      ({ keep } = res)
      break
    } case 'pathedit':
      keep = true
      element = null
      svgCanvas.pathActions.mouseUp(evt)
      break
    case 'textedit':
      keep = false
      element = null
      svgCanvas.textActions.mouseUp(evt, mouseX, mouseY)
      break
    case 'rotate': {
      svgCanvas.hasDragStartTransform = false
      svgCanvas.dragStartTransforms = null
      keep = true
      element = null
      svgCanvas.setCurrentMode('select')
      const batchCmd = svgCanvas.undoMgr.finishUndoableChange()
      if (!batchCmd.isEmpty()) {
        svgCanvas.addCommandToHistory(batchCmd)
      }
      // perform recalculation to weed out any stray identity transforms that might get stuck
      svgCanvas.recalculateAllSelectedDimensions()
      svgCanvas.call('changed', selectedElements)
      break
    } default:
      // This could occur in an extension
      svgCanvas.hasDragStartTransform = false
      svgCanvas.dragStartTransforms = null
      break
  }
  // Reset drag flag after any mouseUp
  svgCanvas.hasDragStartTransform = false
  svgCanvas.dragStartTransforms = null
  svgCanvas.dragLinks = null

  /**
* The main (left) mouse button is released (anywhere).
* @event module:svgcanvas.SvgCanvas#event:ext_mouseUp
* @type {PlainObject}
* @property {MouseEvent} event The event object
* @property {Float} mouse_x x coordinate on canvas
* @property {Float} mouse_y y coordinate on canvas
*/
  const extResult = svgCanvas.runExtensions('mouseUp', {
    event: evt,
    mouse_x: mouseX,
    mouse_y: mouseY
  }, true)

  extResult.forEach((r) => {
    if (r) {
      keep = r.keep || keep;
      ({ element } = r)
      svgCanvas.setStarted(r.started || svgCanvas.getStarted())
    }
  })

  if (!keep && element) {
    svgCanvas.getCurrentDrawing().releaseId(svgCanvas.getId())
    element.remove()
    element = null

    t = evt.target

    // if this element is in a group, go up until we reach the top-level group
    // just below the layer groups
    // TODO: once we implement links, we also would have to check for <a> elements
    while (t?.parentNode?.parentNode?.tagName === 'g') {
      t = t.parentNode
    }
    // if we are not in the middle of creating a path, and we've clicked on some shape,
    // then go to Select mode.
    // WebKit returns <div> when the canvas is clicked, Firefox/Opera return <svg>
    if ((svgCanvas.getCurrentMode() !== 'path' || !svgCanvas.getDrawnPath()) &&
      t &&
      t.parentNode !== svgCanvas.selectorManager.selectorParentGroup &&
      t.id !== 'svgcanvas' && t.id !== 'svgroot'
    ) {
      // switch into "select" mode if we've clicked on an element
      svgCanvas.setMode('select')
      svgCanvas.selectOnly([t], true)
    }
  } else if (element) {
    /**
* @name module:svgcanvas.SvgCanvas#addedNew
* @type {boolean}
*/
    svgCanvas.addedNew = true

    if (useUnit) { convertAttrs(element) }

    const previewOpacity = Number.parseFloat(element.getAttribute('opacity'))
    const { opacity } = svgCanvas.getStyle()
    element.setAttribute('opacity', opacity)
    element.setAttribute('style', 'pointer-events:inherit')
    cleanupNewElement(element)
    if (svgCanvas.getCurrentMode() === 'path') {
      svgCanvas.pathActions.toEditMode(element)
    } else if (svgCanvas.getCurConfig().selectNew) {
      const modes = ['circle', 'ellipse', 'square', 'rect', 'fhpath', 'line', 'fhellipse', 'fhrect', 'star', 'polygon', 'shapelib']
      if (modes.includes(svgCanvas.getCurrentMode()) && !evt.altKey) {
        svgCanvas.setMode('select')
      }
      svgCanvas.selectOnly([element], true)
    }
    svgCanvas.addCommandToHistory(new InsertElementCommand(element))

    // Keep the preview fade out of the SVG. Save and Undo must see the
    // finished shape even if they run before the next frame.
    if (Number.isFinite(previewOpacity) && previewOpacity !== Number(opacity) &&
        element.animate && !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
      const fade = element.animate({ opacity: [previewOpacity, opacity] }, 200)
      // An edit from a changed listener or the toolbar must win over the fade.
      const observer = new MutationObserver(() => {
        observer.disconnect()
        fade.cancel()
      })
      observer.observe(element, { attributeFilter: ['opacity', 'style'] })
      fade.onfinish = fade.oncancel = () => observer.disconnect()
    }
    svgCanvas.call('changed', [element])
  }
  svgCanvas.resizeMatrix = null
  svgCanvas.setStartTransform(null)
}

const dblClickEvent = (evt, canvas) => {
  const selectedElements = canvas.getSelectedElements()
  const evtTarget = evt.target
  const parent = evtTarget.parentNode

  let mouseTarget = canvas.getMouseTarget(evt)
  const { tagName } = mouseTarget

  if (tagName === 'text' && canvas.getCurrentMode() !== 'textedit') {
    const pt = transformPoint(evt.clientX, evt.clientY, canvas.getrootSctm())
    canvas.textActions.select(mouseTarget, pt.x, pt.y)
  }

  // Do nothing if already in current group
  if (parent === canvas.getCurrentGroup()) { return }

  if ((tagName === 'g' || tagName === 'a') && getRotationAngle(mouseTarget)) {
    // TODO: Allow method of in-group editing without having to do
    // this (similar to editing rotated paths)

    // Ungroup and regroup
    const cmd = canvas.pushGroupProperties(mouseTarget)
    if (cmd) canvas.addCommandToHistory(cmd)
    mouseTarget = selectedElements[0]
    canvas.clearSelection(true)
  }
  // Reset context
  if (canvas.getCurrentGroup()) {
    draw.leaveContext(canvas)
  }

  if ((parent.tagName !== 'g' && parent.tagName !== 'a') ||
    parent === canvas.getCurrentDrawing().getCurrentLayer() ||
    mouseTarget === canvas.selectorManager.selectorParentGroup
  ) {
    // Escape from in-group edit
    return
  }
  draw.setContext(mouseTarget, canvas)
}

/**
 * Follows these conditions:
 * - When we are in a create mode, the element is added to the canvas but the
 *   action is not recorded until mousing up.
 * - When we are in select mode, select the element, remember the position
 *   and do nothing else.
 * @param {MouseEvent} evt
 * @fires module:svgcanvas.SvgCanvas#event:ext_mouseDown
 * @returns {void}
 */
const mouseDownEvent = (evt, svgCanvas, snapToGrid) => {
  const dataStorage = svgCanvas.getDataStorage()
  const selectedElements = svgCanvas.getSelectedElements()
  const zoom = svgCanvas.getZoom()
  const curShape = svgCanvas.getStyle()
  const svgRoot = svgCanvas.getSvgRoot()

  if (svgCanvas.spaceKey || evt.button === 1) { return }

  // A release outside the canvas can leave the previous drag unfinished.
  if (svgCanvas.dragStartTransforms) dataStorage.remove(svgCanvas.dragStartTransforms, 'finishClone')
  const rightClick = (evt.button === 2)

  let mouseTarget = getSelectionTarget(svgCanvas.getMouseTarget(evt))
  // A transformed background must not change the threshold or grid for dragging artwork.
  const drag = !rightClick && svgCanvas.getCurrentMode() === 'select' &&
    mouseTarget !== svgRoot && mouseTarget !== svgCanvas.selectorManager.selectorParentGroup
  // Path grips are in drawing coordinates. getPointFromGrip already inverts
  // the transforms of the path and its ancestors.
  const editingPath = !rightClick && svgCanvas.getCurrentMode() === 'pathedit'
  const svgContent = svgCanvas.getSvgContent()
  const placingArtwork = rightClick || shapeTools.has(svgCanvas.getCurrentMode())
  let screenCTM
  if (drag || editingPath) {
    // Browsers disagree on whether the nested SVG's screen matrix includes
    // its viewBox. Map the drawing through the outer canvas instead.
    const offset = svgCanvas.getOffset()
    const origin = svgCanvas.getPageOrigin()
    screenCTM = svgRoot.getScreenCTM()?.translate(offset.x, offset.y)
      .scale(zoom).translate(-origin.x, -origin.y)
  } else {
    // New shapes and context menu pastes are appended to the current group or layer. Use that
    // coordinate system for the entire gesture, even if a different layer
    // or a group in <defs> happens to be first in the document.
    const parent = placingArtwork
      ? svgCanvas.getCurrentGroup() || svgCanvas.getCurrentDrawing().getCurrentLayer()
      : svgContent?.querySelector('g')
    screenCTM = parent?.getScreenCTM?.()
  }
  if (!screenCTM) return
  if (placingArtwork && screenCTM.a * screenCTM.d === screenCTM.b * screenCTM.c) return
  // A group's resize handles live on the selection overlay. Start in its
  // axes even when the first layer is mirrored or turned on its side.
  const resizeTarget = dataStorage.get(evt.target, 'type') === 'resize' ? selectedElements[0] : null
  const groupResize = resizeTarget && (svgCanvas.getCurrentGroup() || hasTransformedLink(resizeTarget, svgContent))
  const frame = groupResize
    ? svgCanvas.selectorManager.selectorParentGroup.getScreenCTM()?.scale(zoom)
    : screenCTM
  if (!frame) return
  svgCanvas.setRootSctm(frame.inverse())

  const pt = transformPoint(evt.clientX, evt.clientY, svgCanvas.getrootSctm())
  const mouseX = pt.x * zoom
  const mouseY = pt.y * zoom

  evt.preventDefault()

  if (rightClick) {
    if (svgCanvas.getCurrentMode() === 'path') {
      return
    }
    svgCanvas.setCurrentMode('select')
    svgCanvas.setLastClickPoint(pt)
  }

  let x = mouseX / zoom
  let y = mouseY / zoom
  if (!mouseTarget?.getAttribute) return

  // realX/y ignores grid-snap value
  const realX = x
  svgCanvas.setStartX(x)
  svgCanvas.setRStartX(x)
  const realY = y
  svgCanvas.setStartY(y)
  svgCanvas.setRStartY(y)

  if (svgCanvas.getCurConfig().gridSnapping) {
    x = snapToGrid(x)
    y = snapToGrid(y)
    svgCanvas.setStartX(snapToGrid(svgCanvas.getStartX()))
    svgCanvas.setStartY(snapToGrid(svgCanvas.getStartY()))
  }

  // if it is a selector grip, then it must be a single element selected,
  // set the mouseTarget to that and update the mode to rotate/resize

  if (mouseTarget === svgCanvas.selectorManager.selectorParentGroup && selectedElements[0]) {
    const grip = evt.target
    const griptype = dataStorage.get(grip, 'type')
    // rotating
    if (griptype === 'rotate') {
      svgCanvas.setCurrentMode('rotate')
      // svgCanvas.setCurrentRotateMode(dataStorage.get(grip, 'dir'));
      // resizing
    } else if (griptype === 'resize') {
      svgCanvas.setCurrentMode('resize')
      svgCanvas.setCurrentResizeMode(dataStorage.get(grip, 'dir'))
    }
    mouseTarget = selectedElements[0]
  }

  svgCanvas.setStartTransform(mouseTarget.getAttribute('transform'))

  const tlist = getTransformList(mouseTarget)
  switch (svgCanvas.getCurrentMode()) {
    case 'select':
      svgCanvas.setStarted(true)
      svgCanvas.setCurrentResizeMode('none')
      if (rightClick) { svgCanvas.setStarted(false) }

      if (mouseTarget !== svgRoot) {
        // if this element is not yet selected, clear selection and select it
        if (!selectedElements.includes(mouseTarget)) {
          // only clear selection if shift is not pressed (otherwise, add
          // element to selection)
          if (!evt.shiftKey) {
            // No need to do the call here as it will be done on addToSelection
            svgCanvas.clearSelection(true)
          }
          svgCanvas.addToSelection([mouseTarget])
          svgCanvas.setJustSelected(mouseTarget)
          svgCanvas.pathActions.clear()
        }
        // else if it's a path, go into pathedit mode in mouseup

        svgCanvas.cloneOnDrag = evt.altKey

        // Note: Dummy transform insertion moved to mouseMove to avoid triggering
        // recalculateDimensions on simple clicks. The dummy transform is only needed
        // when actually starting a drag operation.
      } else if (!rightClick) {
        svgCanvas.clearSelection()
        svgCanvas.setCurrentMode('multiselect')
        if (!svgCanvas.getRubberBox()) {
          svgCanvas.setRubberBox(svgCanvas.selectorManager.getRubberBandBox())
        }
        svgCanvas.setRStartX(svgCanvas.getRStartX() * zoom)
        svgCanvas.setRStartY(svgCanvas.getRStartY() * zoom)

        assignAttributes(svgCanvas.getRubberBox(), {
          x: svgCanvas.getRStartX(),
          y: svgCanvas.getRStartY(),
          width: 0,
          height: 0,
          display: 'inline'
        }, 100)
      }
      break
    case 'zoom':
      svgCanvas.setStarted(true)
      if (!svgCanvas.getRubberBox()) {
        svgCanvas.setRubberBox(svgCanvas.selectorManager.getRubberBandBox())
      }
      assignAttributes(svgCanvas.getRubberBox(), {
        x: realX * zoom,
        y: realY * zoom,
        width: 0,
        height: 0,
        display: 'inline'
      }, 100)
      break
    case 'resize': {
      if (!tlist) { break }
      svgCanvas.setStarted(true)
      svgCanvas.setStartX(x)
      svgCanvas.setStartY(y)

      // Getting the BBox from the selection box, since we know we
      // want to orient around it
      const outline = svgCanvas.selectorManager.requestSelector(mouseTarget).selectorRect
      svgCanvas.setInitBbox(getBBox(outline))
      const bb = {}
      for (const [key, val] of Object.entries(svgCanvas.getInitBbox())) {
        bb[key] = val / zoom
      }
      svgCanvas.setInitBbox(bb)

      svgCanvas.scaledRectResize = startScaledRectResize(svgCanvas, mouseTarget)
      if (svgCanvas.scaledRectResize) {
        previewResizeStroke(svgCanvas, mouseTarget)
        break
      }

      // Append the temporary resize in the child's own coordinates when
      // we can map the drag there, even if the child uses matrix().
      svgCanvas.groupMatrixResize = null
      svgCanvas.resizeMatrix = null
      if (groupResize && !hasCssTransform(svgCanvas, mouseTarget)) {
        svgCanvas.resizeMatrix = getGroupResizeMatrix(svgCanvas, mouseTarget)
        if (!svgCanvas.resizeMatrix) {
          svgCanvas.groupMatrixResize = startGroupMatrixResize(svgCanvas, mouseTarget, tlist)
          if (svgCanvas.groupMatrixResize) break
        }
      }
      previewResizeStroke(svgCanvas, mouseTarget)
      if (!svgCanvas.resizeMatrix && hasMatrixTransform(tlist)) {
        const pos = getRotationAngle(mouseTarget) ? 1 : 0
        tlist.insertItemBefore(svgRoot.createSVGTransform(), pos)
        tlist.insertItemBefore(svgRoot.createSVGTransform(), pos)
        tlist.insertItemBefore(svgRoot.createSVGTransform(), pos)
      } else {
        svgCanvas.resizeMatrix ??= getResizeMatrix(svgCanvas, mouseTarget, tlist)
        tlist.appendItem(svgRoot.createSVGTransform())
        tlist.appendItem(svgRoot.createSVGTransform())
        tlist.appendItem(svgRoot.createSVGTransform())
      }
      break
    }
    case 'fhellipse':
    case 'fhrect':
    case 'fhpath':
      // The other freehand tools keep a zero width, as their shapes may have it
      if (svgCanvas.getCurrentMode() === 'fhpath') widenZeroDrawingStroke(svgCanvas)
      svgCanvas.setStart({ x: realX, y: realY })
      svgCanvas.setControllPoint1('x', 0)
      svgCanvas.setControllPoint1('y', 0)
      svgCanvas.setControllPoint2('x', 0)
      svgCanvas.setControllPoint2('y', 0)
      svgCanvas.setStarted(true)
      svgCanvas.setDAttr(realX + ',' + realY + ' ')
      svgCanvas.addSVGElementsFromJson({
        element: 'polyline',
        curStyles: true,
        attr: {
          points: svgCanvas.getDAttr(),
          id: svgCanvas.getNextId(),
          fill: 'none',
          opacity: curShape.opacity / 2,
          'stroke-linecap': 'round',
          style: 'pointer-events:none'
        }
      })
      svgCanvas.setFreehand('minx', realX)
      svgCanvas.setFreehand('maxx', realX)
      svgCanvas.setFreehand('miny', realY)
      svgCanvas.setFreehand('maxy', realY)
      break
    case 'image': {
      svgCanvas.setStarted(true)
      const newImage = svgCanvas.addSVGElementsFromJson({
        element: 'image',
        attr: {
          x,
          y,
          width: 0,
          height: 0,
          id: svgCanvas.getNextId(),
          opacity: curShape.opacity / 2,
          style: 'pointer-events:inherit'
        }
      })
      setHref(newImage, svgCanvas.getLastGoodImgUrl())
      preventClickDefault(newImage)
      break
    } case 'square':
    // TODO: once we create the rect, we lose information that this was a square
    // (for resizing purposes this could be important)
    // Fallthrough
    case 'rect':
      svgCanvas.setStarted(true)
      svgCanvas.setStartX(x)
      svgCanvas.setStartY(y)
      svgCanvas.addSVGElementsFromJson({
        element: 'rect',
        curStyles: true,
        attr: {
          x,
          y,
          width: 0,
          height: 0,
          id: svgCanvas.getNextId(),
          opacity: curShape.opacity / 2
        }
      })
      break
    case 'line': {
      svgCanvas.setStarted(true)
      widenZeroDrawingStroke(svgCanvas)
      svgCanvas.addSVGElementsFromJson({
        element: 'line',
        curStyles: true,
        attr: {
          x1: x,
          y1: y,
          x2: x,
          y2: y,
          id: svgCanvas.getNextId(),
          stroke: curShape.stroke,
          'stroke-width': curShape.stroke_width,
          'stroke-dasharray': curShape.stroke_dasharray,
          'stroke-linejoin': curShape.stroke_linejoin,
          'stroke-linecap': curShape.stroke_linecap,
          'stroke-opacity': curShape.stroke_opacity,
          fill: 'none',
          opacity: curShape.opacity / 2,
          style: 'pointer-events:none'
        }
      })
      break
    } case 'circle':
      svgCanvas.setStarted(true)
      svgCanvas.addSVGElementsFromJson({
        element: 'circle',
        curStyles: true,
        attr: {
          cx: x,
          cy: y,
          r: 0,
          id: svgCanvas.getNextId(),
          opacity: curShape.opacity / 2
        }
      })
      break
    case 'ellipse':
      svgCanvas.setStarted(true)
      svgCanvas.addSVGElementsFromJson({
        element: 'ellipse',
        curStyles: true,
        attr: {
          cx: x,
          cy: y,
          rx: 0,
          ry: 0,
          id: svgCanvas.getNextId(),
          opacity: curShape.opacity / 2
        }
      })
      break
    case 'text':
      svgCanvas.setStarted(true)
      /* const newText = */ svgCanvas.addSVGElementsFromJson({
        element: 'text',
        curStyles: true,
        attr: {
          x,
          y,
          id: svgCanvas.getNextId(),
          fill: svgCanvas.getCurText('fill'),
          'stroke-width': svgCanvas.getCurText('stroke_width'),
          'font-size': svgCanvas.getCurText('font_size'),
          'font-family': svgCanvas.getCurText('font_family'),
          'text-anchor': 'middle',
          'xml:space': 'preserve',
          opacity: curShape.opacity
        }
      })
      // newText.textContent = 'text';
      break
    case 'path':
    // Fall through
    case 'pathedit':
      svgCanvas.setStartX(svgCanvas.getStartX() * zoom)
      svgCanvas.setStartY(svgCanvas.getStartY() * zoom)
      svgCanvas.pathActions.mouseDown(evt, mouseTarget, svgCanvas.getStartX(), svgCanvas.getStartY())
      svgCanvas.setStarted(true)
      break
    case 'textedit':
      svgCanvas.setStartX(svgCanvas.getStartX() * zoom)
      svgCanvas.setStartY(svgCanvas.getStartY() * zoom)
      svgCanvas.textActions.mouseDown(evt, mouseTarget, svgCanvas.getStartX(), svgCanvas.getStartY())
      svgCanvas.setStarted(true)
      break
    case 'rotate':
      svgCanvas.setStarted(true)
      // we are starting an undoable change (a drag-rotation)
      svgCanvas.undoMgr.beginUndoableChange('transform', selectedElements)
      break
    default:
      // This could occur in an extension
      break
  }

  /**
* The main (left) mouse button is held down on the canvas area.
* @event module:svgcanvas.SvgCanvas#event:ext_mouseDown
* @type {PlainObject}
* @property {MouseEvent} event The event object
* @property {Float} start_x x coordinate on canvas
* @property {Float} start_y y coordinate on canvas
* @property {Element[]} selectedElements An array of the selected Elements
*/
  const extResult = svgCanvas.runExtensions('mouseDown', {
    event: evt,
    start_x: svgCanvas.getStartX(),
    start_y: svgCanvas.getStartY(),
    selectedElements
  }, true)

  extResult.forEach((r) => {
    if (r?.started) {
      svgCanvas.setStarted(true)
    }
  })
}
/**
 * @param {Event} e
 * @fires module:event.SvgCanvas#event:updateCanvas
 * @fires module:event.SvgCanvas#event:zoomDone
 * @returns {void}
 */
const DOMMouseScrollEvent = (e, svgCanvas) => {
  const zoom = svgCanvas.getZoom()
  if (!e.shiftKey) { return }
  const workarea = svgCanvas.getDOMContainer().closest('#workarea')
  if (!workarea) return

  e.preventDefault()

  // Get screenCTM from the first child group of svgcontent
  // Note: svgcontent itself has x/y offset attributes, so we use its first child
  const svgContent = svgCanvas.getSvgContent()
  const rootGroup = svgContent?.querySelector('g')
  const screenCTM = rootGroup?.getScreenCTM?.()
  if (!screenCTM) { return }
  svgCanvas.setRootSctm(screenCTM.inverse())

  const scrbar = 15
  const rulerwidth = svgCanvas.getCurConfig().showRulers ? 16 : 0

  // mouse relative to content area in content pixels
  const pt = transformPoint(e.clientX, e.clientY, svgCanvas.getrootSctm())

  // full work area width in screen pixels
  const editorFullW = parseFloat(getComputedStyle(workarea, null).width.replace('px', ''))
  const editorFullH = parseFloat(getComputedStyle(workarea, null).height.replace('px', ''))

  // work area width minus scroll and ruler in screen pixels
  const editorW = editorFullW - scrbar - rulerwidth
  const editorH = editorFullH - scrbar - rulerwidth

  // work area width in content pixels
  const workareaViewW = editorW * svgCanvas.getrootSctm().a
  const workareaViewH = editorH * svgCanvas.getrootSctm().d

  // content offset from canvas in screen pixels
  const wOffset = findPos(workarea)
  const wOffsetLeft = wOffset.left + rulerwidth
  const wOffsetTop = wOffset.top + rulerwidth

  const delta = (e.wheelDelta) ? e.wheelDelta : (e.detail) ? -e.detail : 0
  if (!delta) { return }

  let factor = Math.max(3 / 4, Math.min(4 / 3, (delta)))

  // Match the tenths of a percent available in the zoom field. Rounding
  // to whole percentages here could zoom *in* on a wheel-down at 0.1%.
  const round = factor > 1 ? Math.ceil : Math.floor
  const wZoom = round(editorW / workareaViewW * factor * 1000) / 1000
  const hZoom = round(editorH / workareaViewH * factor * 1000) / 1000
  const zoomlevel = Math.min(10, Math.max(0.001, Math.min(wZoom, hZoom)))
  if (zoomlevel === zoom) {
    return
  }
  factor = zoomlevel / zoom

  // top left of workarea in content pixels before zoom
  const topLeftOld = transformPoint(wOffsetLeft, wOffsetTop, svgCanvas.getrootSctm())

  // top left of workarea in content pixels after zoom
  const topLeftNew = {
    x: pt.x - (pt.x - topLeftOld.x) / factor,
    y: pt.y - (pt.y - topLeftOld.y) / factor
  }

  // top left of workarea in canvas pixels relative to content after zoom
  const topLeftNewCanvas = {
    x: topLeftNew.x * zoomlevel,
    y: topLeftNew.y * zoomlevel
  }

  // new center in canvas pixels
  const newCtr = {
    x: topLeftNewCanvas.x - rulerwidth + editorFullW / 2,
    y: topLeftNewCanvas.y - rulerwidth + editorFullH / 2
  }

  svgCanvas.setZoom(zoomlevel)
  const zoomInput = workarea.closest('.svg_editor')?.querySelector('#zoom')
  if (zoomInput) zoomInput.value = (zoomlevel * 100).toFixed(1)

  svgCanvas.call('updateCanvas', { center: false, newCtr })
  svgCanvas.call('zoomDone')
}
