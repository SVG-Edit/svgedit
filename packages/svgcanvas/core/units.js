/**
 * Tools for working with units.
 * @module units
 * @license MIT
 *
 * @copyright 2010 Alexis Deveria, 2010 Jeff Schiller
 */

const NSSVG = 'http://www.w3.org/2000/svg'

// https://www.w3.org/TR/xml-names/#NT-NCName
const nameStart = 'A-Z_a-z\\u{C0}-\\u{D6}\\u{D8}-\\u{F6}\\u{F8}-\\u{2FF}\\u{370}-\\u{37D}\\u{37F}-\\u{1FFF}\\u{2070}-\\u{218F}\\u{2C00}-\\u{2FEF}\\u{3001}-\\u{D7FF}\\u{F900}-\\u{FDCF}\\u{FDF0}-\\u{FFFD}\\u{10000}-\\u{EFFFF}'
const ncName = new RegExp(`^(?:[${nameStart}]|[\\u{200C}\\u{200D}])(?:[${nameStart}.0-9\\u{B7}\\u{203F}\\u{2040}-]|[\\u{200C}\\u{200D}]|[\\u{300}-\\u{36F}])*$`, 'u')

const wAttrs = ['x', 'x1', 'x2', 'cx', 'rx', 'width']
const hAttrs = ['y', 'y1', 'y2', 'cy', 'ry', 'height']
const unitAttrs = ['r', 'radius', 'stroke-width', ...wAttrs, ...hAttrs]

// Container of elements.
let elementContainer_

// Stores mapping of unit type to user coordinates.
let typeMap_ = {}

/**
 * @interface module:units.ElementContainer
 */
/**
 * @function module:units.ElementContainer#getBaseUnit
 * @returns {string} The base unit type of the container ('em')
 */
/**
 * @function module:units.ElementContainer#getElement
 * @returns {?Element} An element in the container given an id
 */
/**
 * @function module:units.ElementContainer#getHeight
 * @returns {Float} The container's height
 */
/**
 * @function module:units.ElementContainer#getWidth
 * @returns {Float} The container's width
 */
/**
 * @function module:units.ElementContainer#getRoundDigits
 * @returns {Integer} The number of digits number should be rounded to
 */

/**
 * @typedef {PlainObject} module:units.TypeMap
 * @property {Float} em
 * @property {Float} ex
 * @property {Float} in
 * @property {Float} cm
 * @property {Float} mm
 * @property {Float} q
 * @property {Float} pt
 * @property {Float} pc
 * @property {Integer} px
 * @property {0} %
 */

/**
 * Initializes this module.
 *
 * @function module:units.init
 * @param {module:units.ElementContainer} elementContainer - An object implementing the ElementContainer interface.
 * @returns {void}
 */
export const init = (elementContainer) => {
  elementContainer_ = elementContainer

  // Get correct em/ex values by creating a temporary SVG.
  const svg = document.createElementNS(NSSVG, 'svg')
  document.body.append(svg)
  const rect = document.createElementNS(NSSVG, 'rect')
  rect.setAttribute('width', '1em')
  rect.setAttribute('height', '1ex')
  rect.setAttribute('x', '1in')
  svg.append(rect)
  const bb = rect.getBBox()
  svg.remove()

  const inch = bb.x
  typeMap_ = {
    em: bb.width,
    ex: bb.height,
    in: inch,
    cm: inch / 2.54,
    mm: inch / 25.4,
    q: inch / 101.6,
    pt: inch / 72,
    pc: inch / 6,
    px: 1,
    '%': 0
  }
}

/**
* Group: Unit conversion functions.
*/

/**
 * @function module:units.getTypeMap
 * @returns {module:units.TypeMap} The unit object with values for each unit
*/
export const getTypeMap = () => {
  return typeMap_
}

// SVG numbers can end in a decimal point, but CSS opacity needs a digit
// after it. Use the same spelling for rendering and for editor calculations.
export const normalizeOpacity = value =>
  value.replace(/^([+-]?\d+)\.(?=(?:e[+-]?\d+)?%?$)/i, '$1.0')

/**
 * Read an SVG opacity as a fraction, including values written as percentages.
 * @param {string|null|undefined} value
 * @returns {number} Opacity between 0 and 1, defaulting to fully opaque.
 */
export const parseOpacity = value => {
  const text = normalizeOpacity(value?.trim() ?? '')
  if (!text || !/^[+-]?(?:\d*\.)?\d+(?:e[+-]?\d+)?%?$/i.test(text)) return 1
  const number = Number.parseFloat(text)
  return Math.min(Math.max(text.endsWith('%') ? number / 100 : number, 0), 1)
}

/**
* @typedef {GenericArray} module:units.CompareNumbers
* @property {Integer} length 2
* @property {Float} 0
* @property {Float} 1
*/

/**
* Rounds a given value to a float with number of digits defined in
* `round_digits` of `saveOptions`
*
* @function module:units.shortFloat
* @param {string|Float|module:units.CompareNumbers} val - The value (or Array of two numbers) to be rounded
* @param {Integer} [digits] - Precision of the canvas being saved
* @returns {Float|string} If a string/number was given, returns a Float. If an array, return a string
* with comma-separated floats
*/
export const shortFloat = (val, digits = elementContainer_.getRoundDigits()) => {
  if (!isNaN(val)) {
    return Number(Number(val).toFixed(digits))
  }
  if (Array.isArray(val)) {
    return `${shortFloat(val[0], digits)},${shortFloat(val[1], digits)}`
  }
  return Number.parseFloat(val).toFixed(digits) - 0
}

/**
* Converts the number to given unit or baseUnit.
* @function module:units.convertUnit
* @param {string|Float} val
* @param {"em"|"ex"|"in"|"cm"|"mm"|"q"|"pt"|"pc"|"px"|"%"} [unit]
* @param {Integer} [digits] - Precision of the canvas being saved
* @returns {Float}
*/
export const convertUnit = (val, unit, digits) => {
  unit = unit || elementContainer_.getBaseUnit()
  // baseVal.convertToSpecifiedUnits(unitNumMap[unit]);
  // const val = baseVal.valueInSpecifiedUnits;
  // baseVal.convertToSpecifiedUnits(1);
  return shortFloat(val / typeMap_[unit], digits)
}

/**
* Sets an element's attribute based on the unit in its current value.
*
* @function module:units.setUnitAttr
* @param {Element} elem - DOM element to be changed
* @param {string} attr - Name of the attribute associated with the value
* @param {string} val - Attribute value to convert
* @returns {void}
*/
export const setUnitAttr = (elem, attr, val) => {
  elem.setAttribute(attr, val)
}

const attrsToConvert = {
  line: ['x1', 'x2', 'y1', 'y2'],
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  foreignObject: ['x', 'y', 'width', 'height'],
  rect: ['x', 'y', 'width', 'height'],
  image: ['x', 'y', 'width', 'height'],
  use: ['x', 'y', 'width', 'height'],
  text: ['x', 'y']
}

/**
* Converts all applicable attributes to the configured baseUnit.
* @function module:units.convertAttrs
* @param {Element} element - A DOM element whose attributes should be converted
* @returns {void}
*/
export const convertAttrs = (element) => {
  const elName = element.tagName
  const unit = elementContainer_.getBaseUnit()
  const attrs = attrsToConvert[elName]
  if (!attrs) { return }

  attrs.forEach((attr) => {
    const cur = element.getAttribute(attr)
    if (cur && !isNaN(cur)) {
      element.setAttribute(attr, (cur / typeMap_[unit]) + unit)
    }
  })
}

/**
 * Lets the browser read a length, for units and functions that are not in the
 * type map, such as `rem`, `vw` and `calc()`.
 * @param {string} attr - Name of the attribute associated with the value
 * @param {string} val - Attribute value to read
 * @param {object} container - Canvas supplying the viewport for percentages
 * @param {Element} [elem] - Element with the attribute, for its font and viewport
 * @returns {Float} The length, or 0 if the browser can't read it, which is also how it draws it
 */
const measureLength = (attr, val, container, elem) => {
  const isPosition = [...wAttrs, ...hAttrs].includes(attr)
  const property = !isPosition ? 'r' : wAttrs.includes(attr) ? 'x' : 'y'
  const probe = document.createElementNS(NSSVG, isPosition ? 'rect' : 'circle')
  let parent = elem?.isConnected && (elem.closest('text') || elem).parentNode
  let svg
  if (!parent) {
    svg = document.createElementNS(NSSVG, 'svg')
    svg.setAttribute('viewBox', `0 0 ${container.getWidth()} ${container.getHeight()}`)
    document.body.append(svg)
    parent = svg
  }
  // Stylesheets in the drawing also match the probe, so it needs its own styles
  const setStyle = (name, value) => probe.style.setProperty(name, value, 'important')
  setStyle('all', 'initial')
  const computed = window.getComputedStyle(svg || elem)
  parent.append(probe)
  // The probe is a sibling, so it misses variables declared on the shape itself.
  // An escape can spell part of the var() function name.
  if (/var\(|\\/i.test(val)) {
    // Firefox omits guaranteed-invalid variables from the computed list.
    // Clear any drawing rules that supply those variables on the probe alone.
    const names = new Set(computed)
    for (const name of Array.from(window.getComputedStyle(probe))) {
      if (name.startsWith('--') && !names.has(name)) setStyle(name, 'initial')
    }
    for (const name of names) {
      if (!name.startsWith('--')) continue
      const value = computed.getPropertyValue(name)
      // setProperty with '' removes the override. A valid empty variable blocks
      // the fallback, whereas a guaranteed-invalid one must allow it.
      const invalid = !value && (svg || elem).computedStyleMap?.().has(name) === false
      setStyle(name, value || (invalid ? 'initial' : ' '))
    }
  }
  for (const name of ['font-family', 'font-size', 'font-stretch', 'font-style', 'font-weight', 'line-height']) {
    setStyle(name, computed.getPropertyValue(name))
  }
  if (isPosition) {
    setStyle('width', '1px')
    setStyle('height', '1px')
  }
  setStyle(property, val)
  // Not `baseVal`, because Chromium leaves out the percentages in a calc() there
  const box = probe.getBBox()
  probe.remove()
  svg?.remove()
  return isPosition ? box[property] : box.width / 2
}

/**
* Converts given values to numbers. Attributes must be supplied in
* case a percentage is given.
*
* @function module:units.convertToNum
* @param {string} attr - Name of the attribute associated with the value
* @param {string} val - Attribute value to convert
* @param {object} [container] - Canvas supplying the viewport for percentages
* @param {Element} [elem] - Element with the attribute, for units that depend on its font or viewport
* @returns {Float} The converted number
*/
export const convertToNum = (attr, val, container = elementContainer_, elem = undefined) => {
  // Return a number if that's what it already is
  if (!isNaN(val)) { return val - 0 }
  if (val.substr(-1) === '%') {
    // A nested <svg> has its own viewport
    if (elem?.parentNode?.closest('svg')?.parentNode?.closest('#svgcontent')) {
      return measureLength(attr, val, container, elem)
    }
    // Deal with percentage, depends on attribute
    const num = val.substr(0, val.length - 1) / 100
    const width = container.getWidth()
    const height = container.getHeight()

    if (wAttrs.includes(attr)) {
      return num * width
    }
    if (hAttrs.includes(attr)) {
      return num * height
    }
    return num * Math.sqrt((width * width) + (height * height)) / Math.sqrt(2)
  }
  // Q is one character; the other units in the conversion table use two.
  const unitLength = /q$/i.test(val) ? 1 : 2
  const unit = val.slice(-unitLength).toLowerCase()
  const num = val.slice(0, -unitLength)
  // The cached em and ex use the editor's font, which can differ from the shape's.
  if ((unit === 'em' || unit === 'ex') && isFinite(num) && elem?.isConnected && elem.ownerSVGElement) {
    // A probe inside a hidden group can have a zero bounding box. Read the
    // shape's length directly when available (text positions can be lists).
    const length = elem[attr]?.baseVal
    if (elem.getAttribute(attr) === val && Number.isFinite(length?.value)) {
      return length.value
    }
    return measureLength(attr, val, container, elem)
  }
  // Note that this multiplication turns the string into a number
  const result = num * typeMap_[unit]
  return Number.isNaN(result) ? measureLength(attr, val, container, elem) : result
}

/**
* Check if an attribute's value is in a valid format.
* @function module:units.isValidUnit
* @param {string} attr - The name of the attribute associated with the value
* @param {string} val - The attribute value to check
* @param {Element} selectedElement
* @returns {boolean} Whether the unit is valid
*/
export const isValidUnit = (attr, val, selectedElement) => {
  if (unitAttrs.includes(attr)) {
    if (typeof val === 'number') return Number.isFinite(val)
    if (typeof val !== 'string') return false

    // JavaScript also accepts empty strings and base-prefixed integers as
    // numbers. SVG lengths use decimal notation with an optional exponent.
    const value = val.trim()
    const match = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?([a-z]*|%)$/i.exec(value)
    if (!match) return false
    const unit = match[1].toLowerCase()
    if (!unit) return Number.isFinite(Number(value))
    return val === value && Object.hasOwn(typeMap_, unit) && Number.isFinite(convertToNum(attr, val))
  }
  if (attr === 'id') {
    // if we're trying to change the id, make sure it's not already present in the doc
    // and the id value is valid.

    // According to https://www.w3.org/TR/xml-id/ IDs must be a NCName
    if (!ncName.test(val)) return false
    const elem = elementContainer_.getElement(val)
    return !elem || elem === selectedElement
  }
  return true
}
