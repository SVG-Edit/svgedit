/**
 * Manipulating coordinates.
 * @module coords
 * @license MIT
 */

import { warn } from '../common/logger.js'

import {
  snapToGrid,
  assignAttributes,
  getBBox,
  getRefElem,
  resolveHrefId,
  getHref,
  setHref,
  findDefs
} from './utilities.js'
import {
  NEAR_ZERO,
  isIdentity,
  transformPoint,
  transformListToTransform,
  matrixMultiply,
  transformBox,
  getTransformList
} from './math.js'

/**
 * @param {Element} elem
 * @returns {string[]} Which of `width` and `height` an image takes from its picture
 */
export const getAutoSizes = (elem) => elem.localName === 'image'
  ? ['width', 'height'].filter(attr => {
      const value = elem.getAttribute(attr)
      return value === null || value.trim().toLowerCase() === 'auto'
    })
  : []

let defaultCanvas = null

const flipBoxCoordinate = (value) => {
  if (value === null || value === undefined) return null
  const str = String(value).trim()
  if (!str) return null

  if (str.endsWith('%')) {
    const num = Number.parseFloat(str.slice(0, -1))
    return Number.isNaN(num) ? str : `${100 - num}%`
  }

  const num = Number.parseFloat(str)
  return Number.isNaN(num) ? str : String(1 - num)
}

// The value of a gradient or pattern attribute, which it takes from the one it
// refers to when it has none itself
export const getGradientAttribute = (grad, attr, root = defaultCanvas.getSvgRoot()) => {
  const seen = new Set()
  while (grad && !seen.has(grad)) {
    if (grad.hasAttribute(attr)) return grad.getAttribute(attr)
    seen.add(grad)
    const href = getHref(grad)
    grad = href?.startsWith('#') ? root.getElementById(resolveHrefId(href, root)) : null
  }
  return null
}

const flipAttributeInBoxUnits = (root, elem, attr, defaultValue = null) => {
  const value = getGradientAttribute(elem, attr, root) ?? defaultValue
  if (value === null) return

  const flipped = flipBoxCoordinate(value)
  if (flipped !== null && flipped !== undefined) {
    elem.setAttribute(attr, flipped)
  }
}

/**
 * Initialize the coords module with the SVG canvas.
 * @function module:coords.init
 * @param {Object} canvas - The SVG canvas object
 * @returns {void}
 */
export const init = canvas => {
  defaultCanvas = canvas
}

// Map path segment types to their corresponding commands
const pathMap = [
  0, 'z', 'M', 'm', 'L', 'l', 'C', 'c', 'Q', 'q', 'A', 'a', 'H', 'h', 'V', 'v', 'S', 's', 'T', 't'
]

// ClosePath has no separate absolute/relative command, so pathMap only
// lists the lowercase 'z'; derive its type rather than hardcoding it.
const CLOSEPATH_TYPE = pathMap.indexOf('z')

/**
 * Applies the linear part of a matrix, which is what relative coordinates need.
 * @function module:coords.transformVector
 * @param {Float} x - The x component
 * @param {Float} y - The y component
 * @param {SVGMatrix} m - Matrix to apply
 * @returns {module:math.XYObject}
 */
const transformVector = (x, y, m) => ({
  x: m.a * x + m.c * y,
  y: m.b * x + m.d * y
})

/**
 * Applies a matrix to the ellipse of an arc segment. A scaled or skewed
 * ellipse has its axes in new directions unless they are those of the scaling.
 * @function module:coords.remapArcEllipse
 * @param {object} seg - Arc segment with r1, r2 and angle, which are updated
 * @param {SVGMatrix} m - Matrix to apply
 * @returns {void}
 */
export const remapArcEllipse = (seg, m) => {
  const { r1, r2 } = seg
  const degrees = Number(seg.angle) || 0
  const keepsAxes = m.b === 0 && m.c === 0 &&
    (Math.abs(m.a) === Math.abs(m.d) || degrees % 180 === 0)
  if (keepsAxes) {
    seg.r1 = Math.abs(m.a * r1)
    seg.r2 = Math.abs(m.d * r2)
    if (m.a * m.d < 0) seg.angle = -degrees
    return
  }
  // Two radii of the original ellipse, at right angles to each other, and the
  // angle from the first one to a point farthest from or nearest to the center
  const radians = degrees * Math.PI / 180
  const u = transformVector(r1 * Math.cos(radians), r1 * Math.sin(radians), m)
  const v = transformVector(-r2 * Math.sin(radians), r2 * Math.cos(radians), m)
  const dot = u.x * v.x + u.y * v.y
  const uu = u.x ** 2 + u.y ** 2
  const vv = v.x ** 2 + v.y ** 2
  // Compared with the size of the ellipse, as the radii can be tiny themselves
  const t = Math.abs(dot) > NEAR_ZERO * (uu + vv) ? Math.atan2(2 * dot, uu - vv) / 2 : 0
  const cos = Math.cos(t)
  const sin = Math.sin(t)
  const axis = { x: u.x * cos + v.x * sin, y: u.y * cos + v.y * sin }
  seg.r1 = Math.hypot(axis.x, axis.y)
  seg.r2 = Math.hypot(v.x * cos - u.x * sin, v.y * cos - u.y * sin)
  // Half a turn makes no difference to an ellipse
  const angle = Math.atan2(axis.y, axis.x) * 180 / Math.PI
  seg.angle = angle > 90 ? angle - 180 : angle <= -90 ? angle + 180 : angle
}

/**
 * Applies coordinate changes to an element based on the given matrix.
 * @function module:coords.remapElement
 * @param {Element} selected - The DOM element to remap
 * @param {Object} changes - An object containing attribute changes
 * @param {SVGMatrix} m - The transformation matrix
 * @param {module:svgcanvas.SvgCanvas} [svgCanvas] - Owner of the transformed element
 * @returns {void}
 */
export const remapElement = (selected, changes, m, svgCanvas = defaultCanvas) => {
  const remap = (x, y) => transformPoint(x, y, m)
  const remapVector = (x, y) => transformVector(x, y, m)
  const scalew = (w) => m.a * w
  const scaleh = (h) => m.d * h
  let doSnapping =
    svgCanvas.getGridSnapping?.() &&
    selected?.parentNode?.parentNode?.localName === 'svg'

  // A drag is already snapped in the pointer's coordinate system. Snapping
  // again in a scaled layer would move the shape on release.
  if (doSnapping && svgCanvas.dragStartTransforms?.has(selected)) {
    const screen = selected.parentNode.getScreenCTM()
    if (screen) doSnapping = isIdentity(svgCanvas.getrootSctm().multiply(screen))
  }

  const movingRect = doSnapping && selected.tagName === 'rect' &&
    (m.e !== 0 || m.f !== 0) &&
    isIdentity({ a: m.a, b: m.b, c: m.c, d: m.d, e: 0, f: 0 })

  // A move can bake an existing scale into the rectangle. Apply that scale,
  // but snap only the position. Resize handles don't set dragStartTransforms.
  const keepSize = movingRect || (selected.tagName === 'rect' && svgCanvas.dragStartTransforms?.has(selected))

  const finishUp = () => {
    if (doSnapping) {
      for (const [attr, value] of Object.entries(changes)) {
        if (keepSize && (attr === 'width' || attr === 'height')) continue
        changes[attr] = snapToGrid(value, svgCanvas)
      }
    }
    assignAttributes(selected, changes, 1000, true)
  }

  const box = getBBox(selected)

  // Handle gradients and patterns
  ;['fill', 'stroke'].forEach(type => {
    const attrVal = selected.getAttribute(type)
    if (m.a < 0 || m.d < 0) {
      const root = svgCanvas.getSvgRoot?.()
      const grad = getRefElem(attrVal, root)
      if (!grad) return

      const tagName = (grad.tagName || '').toLowerCase()
      if (!['lineargradient', 'radialgradient'].includes(tagName)) return

      // userSpaceOnUse gradients do not need object-bounding-box correction.
      if (getGradientAttribute(grad, 'gradientUnits', root) === 'userSpaceOnUse') return

      // Share stops with the original so their IDs and CSS selectors stay valid.
      const newgrad = grad.cloneNode(false)
      if (grad.childElementCount) setHref(newgrad, `#${grad.id}`)
      // A template supplies stops, but animations targeting the gradient
      // itself must remain children of the flipped paint server.
      for (const child of grad.children) {
        if (!['animate', 'animateTransform', 'set'].includes(child.localName)) continue
        if (getHref(child)) continue
        const animation = child.cloneNode(true)
        animation.removeAttribute('id')
        newgrad.append(animation)
      }
      const transform = getGradientAttribute(grad, 'gradientTransform', root)
      if (transform) {
        // The transform applies to the coordinates, so flip its result
        const [a, e] = m.a < 0 ? [-1, 1] : [1, 0]
        const [d, f] = m.d < 0 ? [-1, 1] : [1, 0]
        newgrad.setAttribute('gradientTransform', `matrix(${a} 0 0 ${d} ${e} ${f}) ${transform}`)
      } else {
        for (const [axis, flip] of [['x', m.a < 0], ['y', m.d < 0]]) {
          if (!flip) continue
          if (tagName === 'lineargradient') {
            flipAttributeInBoxUnits(root, newgrad, `${axis}1`, '0%')
            flipAttributeInBoxUnits(root, newgrad, `${axis}2`, axis === 'x' ? '100%' : '0%')
          } else {
            // Without values, both are in the center, where a flip keeps them
            flipAttributeInBoxUnits(root, newgrad, `c${axis}`)
            flipAttributeInBoxUnits(root, newgrad, `f${axis}`)
          }
        }
      }

      const drawing = svgCanvas.getCurrentDrawing?.() || svgCanvas.getDrawing?.()
      const generatedId = drawing?.getNextId?.() ??
        (grad.id ? `${grad.id}-mirrored` : `mirrored-grad-${Date.now()}`)
      if (!generatedId) {
        warn('Unable to mirror gradient: no drawing context available', null, 'coords')
        return
      }
      newgrad.id = generatedId
      findDefs(svgCanvas.getSvgContent?.()).append(newgrad)
      // Replace only the reference so the fallback paint survives a flip.
      selected.setAttribute(type, attrVal.replace('#' + grad.id, () => '#' + newgrad.id))
    }
  })

  const elName = selected.tagName

  // Skip remapping for '<use>' elements
  if (elName === 'use') {
    // Do not remap '<use>' elements; transformations are handled via 'transform' attribute
    return
  }

  // Now we have a set of changes and an applied reduced transform list
  // We apply the changes directly to the DOM
  switch (elName) {
    case 'foreignObject':
    case 'rect':
    case 'image': {
      // Allow images to be inverted (give them matrix when flipped)
      if (elName === 'image' && (m.a < 0 || m.d < 0)) {
        // Convert to matrix if flipped
        const chlist = getTransformList(selected)
        const mt = svgCanvas.getSvgRoot().createSVGTransform()
        mt.setMatrix(matrixMultiply(transformListToTransform(chlist).matrix, m))
        chlist.clear()
        chlist.appendItem(mt)
      } else {
        const pt1 = remap(changes.x, changes.y)
        const autoSizes = getAutoSizes(selected)
        if (!movingRect) {
          changes.width = scalew(changes.width)
          changes.height = scaleh(changes.height)
        }
        changes.x = pt1.x + Math.min(0, changes.width)
        changes.y = pt1.y + Math.min(0, changes.height)
        changes.width = Math.abs(changes.width)
        changes.height = Math.abs(changes.height)
        // Keep these automatic on a move
        if (isIdentity({ a: m.a, b: m.b, c: m.c, d: m.d, e: 0, f: 0 })) {
          for (const attr of autoSizes) delete changes[attr]
        }
      }
      finishUp()
      break
    }
    case 'ellipse': {
      const c = remap(changes.cx, changes.cy)
      changes.cx = c.x
      changes.cy = c.y
      changes.rx = Math.abs(scalew(changes.rx))
      changes.ry = Math.abs(scaleh(changes.ry))
      finishUp()
      break
    }
    case 'circle': {
      const c = remap(changes.cx, changes.cy)
      changes.cx = c.x
      changes.cy = c.y
      // Take the minimum of the new dimensions for the new circle radius
      const tbox = transformBox(box.x, box.y, box.width, box.height, m)
      const w = tbox.tr.x - tbox.tl.x
      const h = tbox.bl.y - tbox.tl.y
      changes.r = Math.min(Math.abs(w / 2), Math.abs(h / 2))
      finishUp()
      break
    }
    case 'line': {
      const pt1 = remap(changes.x1, changes.y1)
      const pt2 = remap(changes.x2, changes.y2)
      changes.x1 = pt1.x
      changes.y1 = pt1.y
      changes.x2 = pt2.x
      changes.y2 = pt2.y
      finishUp()
      break
    }
    case 'text': {
      // Read every positioned span before scaling its parent. SVGLength resolves
      // each entry in a character position list against its own viewport.
      for (const span of selected.querySelectorAll('tspan')) {
        const xs = Array.from(span.x.baseVal, length => length.value)
        const ys = Array.from(span.y.baseVal, length => length.value)
        const attrs = {}
        if (xs.length) attrs.x = xs.map((x, i) => remap(x, ys[i] ?? changes.y).x).join(' ')
        if (ys.length) attrs.y = ys.map((y, i) => remap(xs[i] ?? changes.x, y).y).join(' ')
        if (xs.length || ys.length) assignAttributes(span, attrs, 1000, true)
      }

      const pt = remap(changes.x, changes.y)
      changes.x = pt.x
      changes.y = pt.y

      // Inherited sizes scale with the parent. Scale explicit sizes only once.
      const scale = Math.abs(m.a)
      if (scale !== 1) {
        for (const span of selected.querySelectorAll('tspan[font-size]')) {
          const size = span.getAttribute('font-size').trim()
          // Relative units such as em and % already follow the parent.
          if (/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:px|pt|pc|cm|mm|in|q)?$/i.test(size)) {
            const pixels = Number.parseFloat(window.getComputedStyle(span).fontSize)
            if (Number.isFinite(pixels)) span.setAttribute('font-size', pixels * scale)
          }
        }
        const size = Number.parseFloat(window.getComputedStyle(selected).fontSize)
        if (Number.isFinite(size)) changes['font-size'] = size * scale
      }
      finishUp()
      break
    }
    case 'tspan': {
      const pt = remap(changes.x, changes.y)
      changes.x = pt.x
      changes.y = pt.y

      // Handle tspan font-size scaling
      let tspanFS = selected.getAttribute('font-size')
      if (!tspanFS) {
        tspanFS = window.getComputedStyle(selected).fontSize
      }
      const tspanFSNum = parseFloat(tspanFS)
      if (!isNaN(tspanFSNum)) {
        changes['font-size'] = tspanFSNum * Math.abs(m.a)
      }

      finishUp()
      break
    }
    case 'g': {
      const dataStorage = svgCanvas.getDataStorage()
      const gsvg = dataStorage.get(selected, 'gsvg')
      if (gsvg) {
        assignAttributes(gsvg, changes, 1000, true)
      }
      break
    }
    case 'polyline':
    case 'polygon': {
      if (Number.isFinite(changes.cx) && Number.isFinite(changes.cy)) {
        const center = remap(changes.cx, changes.cy)
        changes.cx = center.x
        changes.cy = center.y
        selected.setAttribute('cx', center.x)
        selected.setAttribute('cy', center.y)
      }
      changes.points.forEach(pt => {
        const { x, y } = remap(pt.x, pt.y)
        pt.x = x
        pt.y = y
      })
      const pstr = changes.points.map(pt => `${pt.x},${pt.y}`).join(' ')
      selected.setAttribute('points', pstr)
      break
    }
    case 'path': {
      const supportsPathData =
        typeof selected.getPathData === 'function' &&
        typeof selected.setPathData === 'function'

      // Handle path segments
      const segList = supportsPathData ? null : selected.pathSegList
      const len = supportsPathData ? selected.getPathData().length : segList.numberOfItems
      const det = m.a * m.d - m.b * m.c
      const shouldToggleArcSweep = det < 0
      changes.d = []
      if (supportsPathData) {
        const pathDataSegments = selected.getPathData()
        for (let i = 0; i < len; ++i) {
          const seg = pathDataSegments[i]
          const t = seg.type
          const type = t === 'Z' ? CLOSEPATH_TYPE : pathMap.indexOf(t)
          if (type === -1) continue
          const values = seg.values || []
          const entry = { type }
          switch (t.toUpperCase()) {
            case 'M':
            case 'L':
            case 'T':
              [entry.x, entry.y] = values
              break
            case 'H':
              [entry.x] = values
              break
            case 'V':
              [entry.y] = values
              break
            case 'C':
              [entry.x1, entry.y1, entry.x2, entry.y2, entry.x, entry.y] = values
              break
            case 'S':
              [entry.x2, entry.y2, entry.x, entry.y] = values
              break
            case 'Q':
              [entry.x1, entry.y1, entry.x, entry.y] = values
              break
            case 'A':
              [
                entry.r1,
                entry.r2,
                entry.angle,
                entry.largeArcFlag,
                entry.sweepFlag,
                entry.x,
                entry.y
              ] = values
              break
            default:
              break
          }
          changes.d[i] = entry
        }
      } else {
        for (let i = 0; i < len; ++i) {
          const seg = segList.getItem(i)
          changes.d[i] = {
            type: seg.pathSegType,
            x: seg.x,
            y: seg.y,
            x1: seg.x1,
            y1: seg.y1,
            x2: seg.x2,
            y2: seg.y2,
            r1: seg.r1,
            r2: seg.r2,
            angle: seg.angle,
            largeArcFlag: seg.largeArcFlag,
            sweepFlag: seg.sweepFlag
          }
        }
      }

      // Where the pen and the start of the subpath are in the original path
      let pen = { x: 0, y: 0 }
      let subpathStart = pen
      changes.d.forEach((seg, i) => {
        const { type } = seg
        if (type === CLOSEPATH_TYPE) {
          pen = subpathStart
          return
        }
        // The first point of a path is absolute, even after a lowercase m
        const isRelative = i > 0 && type % 2 === 1
        const remapPoint = isRelative ? remapVector : remap
        const x = seg.x ?? (isRelative ? 0 : pen.x) // For V commands
        const y = seg.y ?? (isRelative ? 0 : pen.y) // For H commands
        const start = pen
        pen = isRelative ? { x: pen.x + x, y: pen.y + y } : { x, y }
        if (type === 2 || type === 3) subpathStart = pen
        ;({ x: seg.x, y: seg.y } = remapPoint(x, y))
        if (seg.x1 !== undefined && seg.y1 !== undefined) {
          ;({ x: seg.x1, y: seg.y1 } = remapPoint(seg.x1, seg.y1))
        }
        if (seg.x2 !== undefined && seg.y2 !== undefined) {
          ;({ x: seg.x2, y: seg.y2 } = remapPoint(seg.x2, seg.y2))
        }
        if (type >= 12 && type <= 15) {
          // H and V can only stay what they are while the line stays level or upright
          const line = remapVector(pen.x - start.x, pen.y - start.y)
          const drift = type <= 13 ? line.y : line.x
          if (Math.abs(drift) > NEAR_ZERO) seg.type = isRelative ? 5 : 4
        } else if (type === 10 || type === 11) {
          remapArcEllipse(seg, m)
          if (shouldToggleArcSweep) seg.sweepFlag = Number(seg.sweepFlag) ? 0 : 1
        }
      })
      let dstr = ''
      const newPathData = []
      changes.d.forEach(seg => {
        const { type } = seg
        const letter = pathMap[type]
        dstr += letter
        switch (type) {
          case CLOSEPATH_TYPE: // closepath (Z/z)
            newPathData.push({ type: letter, values: [] })
            break
          case 13: // relative horizontal line (h)
          case 12: // absolute horizontal line (H)
            dstr += `${seg.x} `
            newPathData.push({ type: letter, values: [seg.x] })
            break
          case 15: // relative vertical line (v)
          case 14: // absolute vertical line (V)
            dstr += `${seg.y} `
            newPathData.push({ type: letter, values: [seg.y] })
            break
          case 3: // relative move (m)
          case 5: // relative line (l)
          case 19: // relative smooth quad (t)
          case 2: // absolute move (M)
          case 4: // absolute line (L)
          case 18: // absolute smooth quad (T)
            dstr += `${seg.x},${seg.y} `
            newPathData.push({ type: letter, values: [seg.x, seg.y] })
            break
          case 7: // relative cubic (c)
          case 6: // absolute cubic (C)
            dstr += `${seg.x1},${seg.y1} ${seg.x2},${seg.y2} ${seg.x},${seg.y} `
            newPathData.push({
              type: letter,
              values: [seg.x1, seg.y1, seg.x2, seg.y2, seg.x, seg.y]
            })
            break
          case 9: // relative quad (q)
          case 8: // absolute quad (Q)
            dstr += `${seg.x1},${seg.y1} ${seg.x},${seg.y} `
            newPathData.push({ type: letter, values: [seg.x1, seg.y1, seg.x, seg.y] })
            break
          case 11: // relative elliptical arc (a)
          case 10: // absolute elliptical arc (A)
            dstr +=
              seg.r1 +
              ',' +
              seg.r2 +
              ' ' +
              seg.angle +
              ' ' +
              Number(seg.largeArcFlag) +
              ' ' +
              Number(seg.sweepFlag) +
              ' ' +
              seg.x +
              ',' +
              seg.y +
              ' '
            newPathData.push({
              type: letter,
              values: [
                seg.r1,
                seg.r2,
                seg.angle,
                Number(seg.largeArcFlag),
                Number(seg.sweepFlag),
                seg.x,
                seg.y
              ]
            })
            break
          case 17: // relative smooth cubic (s)
          case 16: // absolute smooth cubic (S)
            dstr += `${seg.x2},${seg.y2} ${seg.x},${seg.y} `
            newPathData.push({ type: letter, values: [seg.x2, seg.y2, seg.x, seg.y] })
            break
          default:
            break
        }
      })

      const d = dstr.trim()
      selected.setAttribute('d', d)
      if (supportsPathData) {
        try {
          selected.setPathData(newPathData)
        } catch (e) {
          // Fallback to 'd' attribute if setPathData is unavailable or throws.
        }
      }
      break
    }
    default:
      break
  }
}
