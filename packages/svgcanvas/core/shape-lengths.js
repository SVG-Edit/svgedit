import { convertToNum } from './units.js'

/**
 * @param {SVGElement} elem
 * @param {string} attr - Name of a length attribute, such as `cx`
 * @returns {Float} The length in user units, 0 when the attribute is missing
 */
export const getLength = (elem, attr) => {
  const value = elem.getAttribute(attr) ?? 0
  // Let the browser convert units and percentages
  return isNaN(value) ? elem[attr].baseVal.value : Number(value)
}

/**
 * A missing radius takes the value of the other one.
 * @param {SVGEllipseElement|SVGRectElement} elem
 * @returns {Float[]} The horizontal and the vertical radius
 */
export const getRadii = (elem) => {
  const style = elem.isConnected && elem.localName === 'rect' && elem.rx ? getComputedStyle(elem) : null
  const radius = name => {
    const value = style?.getPropertyValue(name)
    if (value === 'auto') return null
    // A percentage is relative to the viewport, before clamping to half a side.
    if (value?.endsWith('%')) {
      const viewport = elem.ownerSVGElement
      const dimension = name === 'rx' ? 'width' : 'height'
      const size = viewport.viewBox.baseVal[dimension] || viewport[dimension].baseVal.value
      return parseFloat(value) * size / 100
    }
    if (value?.endsWith('px')) return parseFloat(value)
    if (value) return convertToNum(name, value, undefined, elem)
    return elem.hasAttribute(name) ? getLength(elem, name) : null
  }
  const rx = radius('rx')
  const ry = radius('ry')
  return [rx ?? ry ?? 0, ry ?? rx ?? 0]
}
