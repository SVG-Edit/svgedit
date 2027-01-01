/**
 * @file Reads the `gradientTransform` of a radial gradient as the picker's own settings.
 * @license Apache-2.0
 */

const TOLERANCE = 1e-6

/**
 * @typedef {object} RadialGeometry
 * @property {number} cx
 * @property {number} cy
 * @property {number} fx
 * @property {number} fy
 * @property {number} r
 */

/**
 * @typedef {object} CenteredRadialGeometry
 * @property {number} cx
 * @property {number} cy
 * @property {number} fx
 * @property {number} fy
 * @property {number} r
 * @property {number} angle Rotation in degrees
 * @property {number} scaleX
 * @property {number} scaleY
 */

/**
 * The picker describes an ellipse as a circle that is made narrower along one axis and then
 * rotated, both about its center. Any transform without skew can be described that way by moving
 * the center and focus and growing the radius, which leaves the gradient looking the same.
 * @param {RadialGeometry} geometry
 * @param {{a: number, b: number, c: number, d: number, e: number, f: number}} matrix
 * @returns {CenteredRadialGeometry|null}
 *   Null if the transform skews or collapses the gradient.
 */
export function centerRadialTransform ({ cx, cy, fx, fy, r }, { a, b, c, d, e, f }) {
  const width = Math.hypot(a, b)
  const height = Math.hypot(c, d)
  if (!(width > 0 && height > 0) || Math.abs(a * c + b * d) > TOLERANCE * width * height) {
    return null
  }
  const size = Math.max(width, height)
  const scaleX = width / size
  const scaleY = height / size
  const isCircle = Math.abs(scaleX - scaleY) < TOLERANCE

  // An ellipse looks the same after half a turn, and the angle slider ends at 90 degrees.
  let angle = isCircle ? 0 : Math.atan2(b, a) * 180 / Math.PI
  if (angle > 90) angle -= 180
  if (angle <= -90) angle += 180

  const center = { x: a * cx + c * cy + e, y: b * cx + d * cy + f }
  const focus = { x: a * (fx - cx) + c * (fy - cy), y: b * (fx - cx) + d * (fy - cy) }
  const cos = Math.cos(angle * Math.PI / 180)
  const sin = Math.sin(angle * Math.PI / 180)
  return {
    cx: center.x,
    cy: center.y,
    fx: center.x + (focus.x * cos + focus.y * sin) / scaleX,
    fy: center.y + (focus.y * cos - focus.x * sin) / scaleY,
    r: r * size,
    angle,
    scaleX: isCircle ? 1 : scaleX,
    scaleY: isCircle ? 1 : scaleY
  }
}
