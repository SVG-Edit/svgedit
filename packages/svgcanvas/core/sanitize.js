/**
 * Tools for SVG sanitization.
 * @module sanitize
 * @license MIT
 *
 * @copyright 2010 Alexis Deveria, 2010 Jeff Schiller
 */

import { getReverseNS, NS } from './namespaces.js'
import { getHref, getRefElem, setHref, getUrlFromAttr } from './utilities.js'
import { normalizeOpacity } from './units.js'
import { warn } from '../common/logger.js'
import { filterFontFamily, filterHtmlStyle, unquote } from './html-style.js'

// Older SVG-Edit drawings can carry opacity="NaN". Browsers ignore it,
// but Inkscape renders the affected shape fully transparent (issue #1107).
const hasNaNOpacity = (name, value) => name === 'opacity' && value.trim() === 'NaN'

const REVERSE_NS = getReverseNS()
const FONT_ATTRIBUTES = ['font-family', 'font-size', 'font-stretch', 'font-style', 'font-variant', 'font-weight']
// How text is laid out. Like the font, text inherits most of these from the elements around it.
const TEXT_LAYOUT_ATTRIBUTES = ['direction', 'dominant-baseline', 'letter-spacing', 'text-decoration', 'unicode-bidi', 'word-spacing', 'writing-mode']
// An imported SVG becomes a symbol when saved.
const ACCESSIBILITY_ATTRIBUTES = ['aria-describedby', 'aria-hidden', 'aria-label', 'aria-labelledby', 'role']
const MARKER_ATTRIBUTES = ['marker-end', 'marker-mid', 'marker-start']
// How any drawn element is rendered
const RENDERING_ATTRIBUTES = ['image-rendering', 'paint-order', 'shape-rendering', 'text-rendering', 'vector-effect', 'visibility']
// Opening a drawing writes these into the transform
const TRANSFORM_PROPERTIES = ['transform-origin', 'transform-box']
// How a drawn element blends with what is behind it. These exist in CSS only, so they stay in the style.
const BLENDING_PROPERTIES = ['isolation', 'mix-blend-mode']
// Properties of text that stay in the style, because Chrome ignores them as attributes.
// `xml:space` can't stand in for `white-space`: it turns line breaks into spaces.
const FONT_RESETS = ['font-size-adjust', 'font-kerning', 'font-feature-settings', 'font-variation-settings', 'font-optical-sizing']
const TEXT_STYLE_PROPERTIES = [
  ...FONT_RESETS,
  'white-space', 'font-variant-caps', 'font-variant-ligatures', 'font-variant-numeric', 'text-orientation',
  'text-decoration-line', 'text-decoration-color', 'text-decoration-style', 'text-decoration-thickness', 'text-underline-offset',
  'text-shadow', 'text-transform'
]
// Attributes that every filter primitive accepts
const FILTER_PRIMITIVE_ATTRIBUTES = ['color-interpolation-filters', 'height', 'result', 'width', 'x', 'y']
const PAINT_ATTRIBUTES = [
  'clip-rule', 'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-dasharray', 'stroke-dashoffset',
  'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width'
]

// Todo: Split out into core attributes, presentation attributes, etc. so consistent
/**
 * This defines which elements and attributes that we support (or at least
 * don't remove).
 * @type {PlainObject}
 */
/* eslint-disable max-len */
const svgGenericWhiteList = ['class', 'color', 'id', 'display', 'transform', 'style', 'lang']
const svgAndMathMLAttributes = {
  // SVG Elements
  a: ['clip-path', 'clip-rule', 'fill', 'fill-opacity', 'fill-rule', 'filter', 'href', 'mask', 'opacity', 'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width', 'systemLanguage', 'xlink:href', 'xlink:title'],
  circle: ['clip-path', 'clip-rule', 'cx', 'cy', 'enable-background', 'fill', 'fill-opacity', 'fill-rule', 'filter', 'mask', 'opacity', 'r', 'requiredFeatures', 'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width', 'systemLanguage'],
  clipPath: ['clip-path', 'clipPathUnits'],
  defs: [],
  desc: [],
  ellipse: ['clip-path', 'clip-rule', 'cx', 'cy', 'fill', 'fill-opacity', 'fill-rule', 'filter', 'mask', 'opacity', 'requiredFeatures', 'rx', 'ry', 'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width', 'systemLanguage'],
  feBlend: [...FILTER_PRIMITIVE_ATTRIBUTES, 'in', 'in2', 'mode'],
  feColorMatrix: [...FILTER_PRIMITIVE_ATTRIBUTES, 'in', 'type', 'value', 'values'],
  feComposite: [...FILTER_PRIMITIVE_ATTRIBUTES, 'in', 'operator', 'in2', 'k1', 'k2', 'k3', 'k4'],
  feFlood: [...FILTER_PRIMITIVE_ATTRIBUTES, 'flood-color', 'in', 'flood-opacity'],
  feGaussianBlur: [...FILTER_PRIMITIVE_ATTRIBUTES, 'in', 'requiredFeatures', 'stdDeviation', 'edgeMode'],
  feMerge: [...FILTER_PRIMITIVE_ATTRIBUTES],
  feMergeNode: ['in'],
  feMorphology: [...FILTER_PRIMITIVE_ATTRIBUTES, 'in', 'operator', 'radius'],
  feOffset: [...FILTER_PRIMITIVE_ATTRIBUTES, 'dx', 'in', 'dy'],
  filter: ['color-interpolation-filters', 'filterRes', 'filterUnits', 'height', 'href', 'primitiveUnits', 'requiredFeatures', 'width', 'x', 'xlink:href', 'y'],
  foreignObject: ['clip-path', 'filter', 'height', 'mask', 'opacity', 'overflow', 'requiredFeatures', 'width', 'x', 'y'],
  g: [...FONT_ATTRIBUTES, 'clip-path', 'clip-rule', 'fill', 'fill-opacity', 'fill-rule', 'filter', 'mask', 'opacity', 'requiredFeatures', 'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width', 'systemLanguage', 'text-anchor'],
  image: [
    'clip-path', 'clip-rule', 'filter', 'height', 'mask', 'opacity',
    'preserveAspectRatio', 'requiredFeatures', 'systemLanguage', 'viewBox',
    'width', 'x', 'href', 'xlink:href', 'xlink:title', 'y'
  ],
  line: ['clip-path', 'clip-rule', 'fill', 'fill-opacity', 'fill-rule', 'filter', 'marker-end', 'marker-mid', 'marker-start', 'mask', 'opacity', 'requiredFeatures', 'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width', 'systemLanguage', 'x1', 'x2', 'y1', 'y2'],
  linearGradient: ['color-interpolation', 'gradientTransform', 'gradientUnits', 'requiredFeatures', 'spreadMethod', 'systemLanguage', 'x1', 'x2', 'href', 'xlink:href', 'y1', 'y2'],
  marker: ['markerHeight', 'markerUnits', 'markerWidth', 'orient', 'overflow', 'preserveAspectRatio', 'refX', 'refY', 'se_type', 'systemLanguage', 'viewBox'],
  mask: ['height', 'mask-type', 'maskContentUnits', 'maskUnits', 'width', 'x', 'y'],
  metadata: [],
  path: ['clip-path', 'clip-rule', 'd', 'enable-background', 'fill', 'fill-opacity', 'fill-rule', 'filter', 'marker-end', 'marker-mid', 'marker-start', 'mask', 'opacity', 'requiredFeatures', 'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width', 'systemLanguage'],
  pattern: ['height', 'overflow', 'patternContentUnits', 'patternTransform', 'patternUnits', 'preserveAspectRatio', 'requiredFeatures', 'systemLanguage', 'viewBox', 'width', 'x', 'href', 'xlink:href', 'y'],
  polygon: ['clip-path', 'clip-rule', 'fill', 'fill-opacity', 'fill-rule', 'filter', 'marker-end', 'marker-mid', 'marker-start', 'mask', 'opacity', 'points', 'requiredFeatures', 'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width', 'systemLanguage', 'sides', 'shape', 'edge', 'point', 'starRadiusMultiplier', 'r', 'radialshift', 'r2', 'orient', 'cx', 'cy'],
  polyline: ['clip-path', 'clip-rule', 'fill', 'fill-opacity', 'fill-rule', 'filter', 'marker-end', 'marker-mid', 'marker-start', 'mask', 'opacity', 'points', 'requiredFeatures', 'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width', 'systemLanguage', 'se:connector'],
  radialGradient: ['color-interpolation', 'cx', 'cy', 'fr', 'fx', 'fy', 'gradientTransform', 'gradientUnits', 'r', 'requiredFeatures', 'spreadMethod', 'systemLanguage', 'href', 'xlink:href'],
  rect: ['clip-path', 'clip-rule', 'fill', 'fill-opacity', 'fill-rule', 'filter', 'height', 'mask', 'opacity', 'requiredFeatures', 'rx', 'ry', 'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width', 'systemLanguage', 'width', 'x', 'y'],
  stop: ['offset', 'requiredFeatures', 'stop-opacity', 'systemLanguage', 'stop-color', 'gradientUnits', 'gradientTransform'],
  style: ['media', 'type'],
  svg: [...ACCESSIBILITY_ATTRIBUTES, ...FONT_ATTRIBUTES, 'clip-path', 'clip-rule', 'enable-background', 'fill', 'fill-opacity', 'fill-rule', 'filter', 'height', 'mask', 'oi:animations', 'opacity', 'overflow', 'preserveAspectRatio', 'requiredFeatures', 'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width', 'systemLanguage', 'text-anchor', 'version', 'viewBox', 'width', 'x', 'xml:space', 'xmlns', 'xmlns:oi', 'xmlns:se', 'xmlns:xlink', 'y'],
  switch: ['requiredFeatures', 'systemLanguage'],
  symbol: [...ACCESSIBILITY_ATTRIBUTES, ...FONT_ATTRIBUTES, 'clip-path', 'fill', 'fill-opacity', 'fill-rule', 'filter', 'mask', 'opacity', 'overflow', 'preserveAspectRatio', 'requiredFeatures', 'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width', 'systemLanguage', 'viewBox', 'width', 'height'],
  text: [...FONT_ATTRIBUTES, 'clip-path', 'clip-rule', 'dominant-baseline', 'dx', 'dy', 'fill', 'fill-opacity', 'fill-rule', 'filter', 'mask', 'opacity', 'requiredFeatures', 'rotate', 'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width', 'systemLanguage', 'text-anchor', 'letter-spacing', 'word-spacing', 'text-decoration', 'textLength', 'lengthAdjust', 'x', 'xml:space', 'y'],
  textPath: ['clip-path', 'dominant-baseline', 'fill', 'fill-opacity', 'fill-rule', 'filter', 'href', 'lengthAdjust', 'mask', 'method', 'opacity', 'path', 'requiredFeatures', 'side', 'spacing', 'startOffset', 'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width', 'systemLanguage', 'textLength', 'xlink:href'],
  title: [],
  tspan: [...FONT_ATTRIBUTES, 'clip-path', 'clip-rule', 'dx', 'dy', 'dominant-baseline', 'fill', 'fill-opacity', 'fill-rule', 'filter', 'mask', 'opacity', 'requiredFeatures', 'rotate', 'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width', 'systemLanguage', 'text-anchor', 'textLength', 'lengthAdjust', 'x', 'xml:space', 'y'],
  use: ['clip-path', 'clip-rule', 'fill', 'fill-opacity', 'fill-rule', 'filter', 'height', 'href', 'mask', 'opacity', 'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width', 'width', 'x', 'xlink:href', 'y', 'overflow'],
  // Filter Primitives
  feComponentTransfer: [...FILTER_PRIMITIVE_ATTRIBUTES, 'in'],
  feFuncR: ['type', 'tableValues', 'slope', 'intercept', 'amplitude', 'exponent', 'offset'],
  feFuncG: ['type', 'tableValues', 'slope', 'intercept', 'amplitude', 'exponent', 'offset'],
  feFuncB: ['type', 'tableValues', 'slope', 'intercept', 'amplitude', 'exponent', 'offset'],
  feFuncA: ['type', 'tableValues', 'slope', 'intercept', 'amplitude', 'exponent', 'offset'],
  feConvolveMatrix: [...FILTER_PRIMITIVE_ATTRIBUTES, 'in', 'order', 'kernelMatrix', 'divisor', 'bias', 'targetX', 'targetY', 'edgeMode', 'kernelUnitLength', 'preserveAlpha'],
  feDiffuseLighting: [...FILTER_PRIMITIVE_ATTRIBUTES, 'in', 'surfaceScale', 'diffuseConstant', 'kernelUnitLength', 'lighting-color'],
  feSpecularLighting: [...FILTER_PRIMITIVE_ATTRIBUTES, 'in', 'surfaceScale', 'specularConstant', 'specularExponent', 'kernelUnitLength', 'lighting-color'],
  feDisplacementMap: [...FILTER_PRIMITIVE_ATTRIBUTES, 'in', 'in2', 'scale', 'xChannelSelector', 'yChannelSelector'],
  feTurbulence: [...FILTER_PRIMITIVE_ATTRIBUTES, 'baseFrequency', 'numOctaves', 'seed', 'stitchTiles', 'type'],
  feTile: [...FILTER_PRIMITIVE_ATTRIBUTES, 'in'],
  feDropShadow: [...FILTER_PRIMITIVE_ATTRIBUTES, 'dx', 'dy', 'flood-color', 'flood-opacity', 'in', 'stdDeviation'],
  // Light sources
  feDistantLight: ['azimuth', 'elevation'],
  fePointLight: ['x', 'y', 'z'],
  feSpotLight: ['limitingConeAngle', 'pointsAtX', 'pointsAtY', 'pointsAtZ', 'specularExponent', 'x', 'y', 'z'],

  // MathML Elements
  annotation: ['encoding'],
  'annotation-xml': ['encoding'],
  maction: ['actiontype', 'other', 'selection'],
  math: ['xmlns'],
  menclose: ['notation'],
  merror: [],
  mfrac: ['linethickness'],
  mi: ['mathvariant'],
  mmultiscripts: [],
  mn: [],
  mo: ['fence', 'lspace', 'maxsize', 'minsize', 'rspace', 'stretchy'],
  mover: [],
  mpadded: ['lspace', 'width', 'height', 'depth', 'voffset'],
  mphantom: [],
  mprescripts: [],
  mroot: [],
  mrow: ['href', 'xlink:href', 'xlink:type', 'xmlns:xlink'],
  mspace: ['depth', 'height', 'width'],
  msqrt: [],
  mstyle: ['displaystyle', 'mathbackground', 'mathcolor', 'mathvariant', 'scriptlevel'],
  msub: [],
  msubsup: [],
  msup: [],
  mtable: ['align', 'columnalign', 'columnlines', 'columnspacing', 'displaystyle', 'equalcolumns', 'equalrows', 'frame', 'rowalign', 'rowlines', 'rowspacing', 'width'],
  mtd: ['columnalign', 'columnspan', 'rowalign', 'rowspan'],
  mtext: [],
  mtr: ['columnalign', 'rowalign'],
  munder: [],
  munderover: [],
  none: [],
  semantics: []
}

// HTML elements for use in a foreignObject
const htmlAttributes = {
  div: [],
  p: [],
  li: ['value', 'type'],
  pre: [],
  ol: ['reversed', 'start', 'type'],
  ul: [],
  span: [],
  font: ['color', 'face', 'size'],
  hr: [],
  br: [],
  h1: [],
  h2: [],
  h3: [],
  h4: [],
  h5: [],
  h6: [],
  b: [],
  strong: [],
  em: [],
  i: [],
  u: [],
  s: [],
  small: [],
  sub: [],
  sup: [],
  code: [],
  blockquote: [],
  // Form elements keep only the attributes they need to be shown and filled
  // in. There is no form element, and no action, formaction or src, so a
  // drawing cannot submit anything or load a resource through them. The
  // form attribute is kept only so sanitizeNode can point it at no form:
  // a drawing embedded in a host page form must not join that form.
  input: ['checked', 'disabled', 'form', 'max', 'min', 'name', 'placeholder', 'readonly', 'step', 'type', 'value'],
  button: ['disabled', 'form', 'type'],
  textarea: ['cols', 'disabled', 'form', 'name', 'placeholder', 'readonly', 'rows'],
  select: ['disabled', 'form', 'multiple', 'name', 'size'],
  optgroup: ['disabled', 'label'],
  option: ['disabled', 'label', 'selected', 'value'],
  label: ['for']
}

const svgWhiteList_ = { ...svgAndMathMLAttributes, ...htmlAttributes }
const addAttributes = (elements, attrs) => {
  for (const element of elements) svgWhiteList_[element] = [...new Set([...svgWhiteList_[element], ...attrs])]
}
const containers = ['a', 'g', 'svg', 'switch', 'symbol', 'use']
const resourceContainers = ['defs', 'clipPath', 'marker', 'mask', 'pattern']
const gradientContainers = [...containers, ...resourceContainers]
addAttributes(gradientContainers, ['color-interpolation'])
const textElements = ['text', 'textPath', 'tspan']
const shapes = ['circle', 'ellipse', 'line', 'path', 'polygon', 'polyline', 'rect']
const graphics = [...shapes, 'foreignObject', 'image']
addAttributes([...containers, ...textElements, ...graphics], [...RENDERING_ATTRIBUTES, ...ACCESSIBILITY_ATTRIBUTES])
addAttributes(['a', 'g', 'svg', 'switch', 'use', ...textElements, ...graphics], ['transform-origin'])
addAttributes([...containers, ...textElements], [...FONT_ATTRIBUTES, ...TEXT_LAYOUT_ATTRIBUTES, 'text-anchor'])
// A label can explicitly inherit its baseline from a container.
addAttributes([...containers, ...textElements], ['alignment-baseline', 'baseline-shift'])
// Text can inherit its spacing from a group, or reset it nearer the label.
addAttributes([...containers, ...textElements, 'defs', 'clipPath', 'marker', 'mask', 'pattern'], ['xml:space'])
addAttributes(['foreignObject', ...Object.keys(htmlAttributes)], ['unicode-bidi'])
// Lengths such as 2em or 3ex depend on the element's own font.
addAttributes(graphics, FONT_ATTRIBUTES)
// SVG 2 allows markers on every shape, even though not every browser draws them
addAttributes([...containers, 'circle', 'ellipse', 'rect'], MARKER_ATTRIBUTES)
// Dashes and text on a path are measured in it
addAttributes(shapes, ['pathLength'])
// The chosen child inherits paint from its switch. The switch clips and composites it as a group.
addAttributes(['switch'], [...PAINT_ATTRIBUTES, 'clip-path', 'filter', 'mask', 'opacity'])
// Filters inherit their working color space from the surrounding SVG or definitions.
addAttributes([...containers, 'defs', 'clipPath', 'marker', 'mask', 'pattern', 'foreignObject'], ['color-interpolation-filters'])
// The shapes in these inherit from them, like the shapes in a group
addAttributes(resourceContainers, [
  ...PAINT_ATTRIBUTES, ...RENDERING_ATTRIBUTES, ...FONT_ATTRIBUTES, ...TEXT_LAYOUT_ATTRIBUTES, 'text-anchor'
])

addAttributes(['button', 'input', 'select', 'textarea'], ['aria-label', 'aria-labelledby', 'aria-describedby'])

// A switch shows the first child that meets these. Without them it can choose another one.
addAttributes([
  'a', 'circle', 'ellipse', 'foreignObject', 'g', 'image', 'line', 'path', 'polygon', 'polyline', 'rect', 'svg',
  'switch', ...textElements, 'use'
], ['requiredExtensions', 'systemLanguage'])

// add generic attributes to all elements of the whitelist
for (const [element, attrs] of Object.entries(svgWhiteList_)) {
  svgWhiteList_[element] = [...attrs, ...svgGenericWhiteList]
}

// Produce a Namespace-aware version of svgWhitelist
const svgWhiteListNS_ = {}
for (const [elt, atts] of Object.entries(svgWhiteList_)) {
  const attNS = {}
  for (const att of atts) {
    if (att.includes(':')) {
      const [prefix, localName] = att.split(':')
      attNS[localName] = NS[prefix.toUpperCase()]
    } else {
      attNS[att] = att === 'xmlns' ? NS.XMLNS : null
    }
  }
  svgWhiteListNS_[elt] = attNS
}

/**
 * Splits an inline style into declarations. Semicolons inside quotes or parentheses
 * are kept, and comments outside quotes are dropped.
 * @param {string} style
 * @returns {string[]}
 */
const splitDeclarations = (style) => {
  const parts = []
  let current = ''
  let quote = ''
  let depth = 0
  for (let i = 0; i < style.length; i++) {
    const char = style[i]
    if (char === '\\') {
      current += char + (style[++i] ?? '')
      continue
    }
    if (quote) {
      if (char === quote) quote = ''
    } else if (char === '/' && style[i + 1] === '*') {
      const end = style.indexOf('*/', i + 2)
      if (end === -1) break // an unclosed comment runs to the end of the style
      i = end + 1
      continue
    } else if (char === '"' || char === "'") {
      quote = char
    } else if (char === '(') {
      depth++
    } else if (char === ')') {
      depth = Math.max(0, depth - 1)
    } else if (char === ';' && depth === 0) {
      parts.push(current)
      current = ''
      continue
    }
    current += char
  }
  parts.push(current)
  return parts
}

// Keep the original rules and cascade. Rebuilding the sheet from CSSOM could
// also drop declarations and at-rules the editor's browser doesn't support.
const stripLegacyStylesheetOpacity = (css) => {
  if (!css.includes('NaN')) return css
  const comments = /\/\*[\s\S]*?\*\//g
  const tokens = /\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\])*"?|'(?:\\[\s\S]|[^'\\])*'?|\\[\s\S]|[()[\]{};]/g
  const closingTokens = []
  let rules = 0
  let statementStart = 0
  let keepFrom = 0
  let repaired = ''
  for (const { 0: token, index } of css.matchAll(tokens)) {
    if (token === '(' || token === '[') {
      closingTokens.push(token === '(' ? ')' : ']')
    } else if (token === '{') {
      if (closingTokens.length) {
        closingTokens.push('}')
        continue
      }
      // Braces can also be part of a custom property's value.
      const beforeBrace = css.slice(statementStart, index).replace(comments, ' ').trimStart()
      if (rules && /^--(?:\\.|[^\\:\s])+\s*:/.test(beforeBrace)) {
        closingTokens.push('}')
      } else {
        rules++
        statementStart = index + 1
      }
    } else if (closingTokens.length) {
      if (closingTokens.at(-1) === token) closingTokens.pop()
    } else if (token === ';' || token === '}') {
      if (rules) {
        const raw = css.slice(statementStart, index)
        const declaration = raw.replace(comments, ' ')
        const colon = declaration.indexOf(':')
        if (colon !== -1) {
          const name = declaration.slice(0, colon).trim().toLowerCase()
          const value = declaration.slice(colon + 1).trim().replace(/\s*!\s*important$/i, '')
          if (hasNaNOpacity(name, value)) {
            const leadingTrivia = raw.match(/^(?:\s+|\/\*[\s\S]*?\*\/)*/)[0]
            repaired += css.slice(keepFrom, statementStart + leadingTrivia.length)
            keepFrom = index + (token === ';' ? 1 : 0)
          }
        }
        if (token === '}') rules--
      }
      statementStart = index + 1
    }
  }
  return repaired + css.slice(keepFrom)
}

/**
 * SVG has no `font` attribute, so the shorthand is split into the attributes that exist.
 * @param {string} value
 * @returns {Array<[string, string]>} The name and value of each, none if the browser doesn't understand the shorthand
 */
const splitFontShorthand = (value) => {
  const { style } = document.createElement('span')
  style.font = value
  return [...FONT_ATTRIBUTES, ...FONT_RESETS].map(name => [name, style.getPropertyValue(name)]).filter(([, longhand]) => longhand)
}

/**
 * SVG has no `marker` attribute either. The shorthand is the same marker for the start, middle and end.
 * @param {string} value
 * @returns {Array<[string, string]>} The name and value of each, none if the browser doesn't understand the shorthand
 */
const splitMarkerShorthand = (value) => (globalThis.CSS?.supports?.('marker', value) ?? true)
  ? MARKER_ATTRIBUTES.map(name => [name, value])
  : []

const SHORTHANDS = { font: splitFontShorthand, marker: splitMarkerShorthand }

/**
 * Resolves an inline style to one value per property, following the CSS cascade:
 * later declarations win, unless an earlier one is `!important`. The `!important`
 * flag is dropped because it is not valid in a presentation attribute.
 * @param {string} style
 * @returns {Map<string, {value: string, important: boolean, valid: boolean}>}
 */
const parseStyleDeclarations = (style) => {
  const isValid = (name, value) => globalThis.CSS?.supports?.(name, value) ?? true
  const fontResets = FONT_RESETS
  let importantFont = false
  const variants = ['font-variant-caps', 'font-variant-ligatures', 'font-variant-numeric']
  const declarations = new Map()
  const declare = (name, value, important) => {
    if (importantFont && !important && fontResets.includes(name)) return
    const valid = isValid(name, value)
    // A later shorthand resets earlier inline variants before it becomes an attribute.
    if (name === 'font-variant' && valid) {
      for (const prop of variants) {
        if (important || !declarations.get(prop)?.important) declarations.delete(prop)
      }
    }
    // Once the shorthand becomes an attribute, any remaining inline longhand wins.
    const shorthand = declarations.get('font-variant')
    if (!important && shorthand?.valid && shorthand.important && variants.includes(name)) return
    const previous = declarations.get(name)
    if (previous) {
      // A browser ignores values it does not understand, so a valid one always wins.
      if (previous.valid && !valid) return
      if (previous.valid === valid && previous.important && !important) return
    }
    declarations.set(name, { value, important, valid })
  }
  splitDeclarations(style).forEach((declaration) => {
    const colon = declaration.indexOf(':')
    if (colon === -1) return
    const name = declaration.slice(0, colon).trim().toLowerCase()
    const rawValue = declaration.slice(colon + 1).trim()
    const value = rawValue.replace(/\s*!\s*important$/i, '')
    if (!name || !value || hasNaNOpacity(name, value)) return

    const longhands = Object.hasOwn(SHORTHANDS, name) ? SHORTHANDS[name](value) : [[name, value]]
    // These properties are reset by font but have no corresponding SVG attribute.
    if (name === 'font' && longhands.length) {
      const important = value !== rawValue
      importantFont ||= important
      for (const prop of fontResets) {
        if (important || !declarations.get(prop)?.important) declarations.delete(prop)
      }
    }
    longhands.forEach(([longhand, longhandValue]) => declare(longhand, longhandValue, value !== rawValue))
  })
  return declarations
}

const SVG_TRANSFORM = /^(?:(?:matrix|translate|scale|rotate|skewX|skewY)\([\d.,eE+\s-]+\)[\s,]*)+$/

/**
 * CSS transforms need units and have functions that the `transform` attribute does not know.
 * @param {string} value - The value of the CSS property
 * @returns {string|null} The value for the attribute, `null` if there is no such value
 */
const toTransformAttribute = (value) => {
  if (/^(?:none|initial|unset|revert|revert-layer)$/i.test(value)) return ''
  // Keep the functions where possible, so that the editor still shows the angle of a rotation
  const plain = value.replace(/(\d)(?:px|deg)\b/gi, '$1')
  if (SVG_TRANSFORM.test(plain)) return plain
  if (!globalThis.DOMMatrix) return null
  try {
    // Not `is2D`, because Firefox says that `rotateZ()` and `translate3d(x, y, 0)` are not flat
    const { a, b, c, d, e, f, m13, m14, m23, m24, m31, m32, m33, m34, m43, m44 } = new DOMMatrix(value)
    if ([m13, m14, m23, m24, m31, m32, m34, m43].some(Boolean) || m33 !== 1 || m44 !== 1) return null
    // Not rounded, because a small scale can belong to a large shape
    return `matrix(${[a, b, c, d, e, f].join(' ')})`
  } catch {
    // The size of the element decides what a percentage means
    return null
  }
}

// An SVG being opened has no active stylesheets yet. Parse their rules once, only
// if the drawing contains inline styles, to see which of its elements and
// properties they style.
export const styleSheetMatcher = root => {
  const rules = []
  const collect = cssRules => {
    for (const rule of cssRules) {
      if (rule.media && globalThis.matchMedia?.(rule.media.mediaText).matches === false) continue
      if (globalThis.CSSSupportsRule && rule instanceof CSSSupportsRule && !CSS.supports(rule.conditionText)) continue
      if (rule.selectorText && rule.style?.length) rules.push(rule)
      if (rule.cssRules) collect(rule.cssRules)
    }
  }
  for (const style of root.querySelectorAll('style')) {
    // An inactive sheet cannot override the editable SVG attributes.
    const media = style.getAttribute('media')
    if (media && globalThis.matchMedia?.(media).matches === false) continue
    if (!globalThis.CSSStyleSheet?.prototype.replaceSync) return () => true
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(style.textContent)
    collect(sheet.cssRules)
  }
  const rulesByName = new Map()
  return (elem, name) => {
    if (!rulesByName.has(name)) rulesByName.set(name, rules.filter(({ style }) => style.getPropertyValue(name)))
    return rulesByName.get(name).some(({ selectorText }) => {
      try {
        return elem.matches(selectorText)
      } catch {
        // A sheet can declare namespace prefixes that matches() cannot resolve.
        return true
      }
    })
  }
}

// The browser writes a color in an inline style as rgb(), but the editor needs
// the hexadecimal one that the attribute still has
const isSameValue = (name, attrValue, value) => {
  const { style } = document.createElementNS(NS.HTML, 'span')
  const [before, after] = [attrValue, value].map(text => {
    style.setProperty(name, text ?? '')
    return style.getPropertyValue(name)
  })
  return before === after
}

// An escape can hide a name in CSS
const decodeCssEscapes = text => text.replace(/\\(?:([\da-f]{1,6})\s?|([^]))/gi, (match, code, character) =>
  character ?? String.fromCodePoint(Math.min(Number.parseInt(code, 16), 0x10ffff)))

// Whether a style value can refer to something outside the drawing.
const hasExternalUrl = value =>
  /(?:image|image-set|src)\(|url\([\s"']*(?![\s"'#])/i.test(decodeCssEscapes(value))

// A value with a variable or a custom function takes its content from a style sheet,
// so it can also refer to something outside the drawing if one of the sheets does.
const hasExternalReference = (value, context) => {
  if (hasExternalUrl(value)) return true
  if (!decodeCssEscapes(value).includes('--')) return false
  context.hasExternalSheet ??= [...context.root.querySelectorAll('style')].some(({ textContent }) =>
    hasExternalUrl(textContent) || /@import/i.test(decodeCssEscapes(textContent)))
  return context.hasExternalSheet
}

// A file that is part of a style sheet, such as an embedded font, is not requested.
const namesOutsideFile = css => hasExternalUrl(css.replace(/url\(\s*["']?data:/gi, 'url(#'))

/**
 * Finds what the style sheets of a drawing load from somewhere else. A browser waits with the request until an element
 * uses the file, so the inline style of a label can cause it.
 * @param {Element} root
 * @returns {module:html-style.SheetFiles}
 */
const findSheetFiles = (root) => {
  const sheets = Array.from(root.querySelectorAll('style'), ({ textContent }) => textContent)
  // An imported style sheet can load any font
  if (sheets.some(css => /@import/i.test(decodeCssEscapes(css)))) return { exist: true, fonts: null }
  if (!sheets.some(namesOutsideFile)) return { exist: false, fonts: [] }
  if (!globalThis.CSSStyleSheet?.prototype.replaceSync) return { exist: true, fonts: null }
  const fonts = []
  const collect = (rules) => {
    for (const { style, cssRules } of rules) {
      if (namesOutsideFile(style?.getPropertyValue('src') ?? '')) fonts.push(unquote(style.getPropertyValue('font-family')))
      if (cssRules) collect(cssRules)
    }
  }
  for (const css of sheets) {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(css)
    collect(sheet.cssRules)
  }
  return { exist: true, fonts }
}

/**
* Sanitizes the input node and its children.
* It only keeps what is allowed from our whitelist defined above.
* @function module:sanitize.sanitizeSvg
* @param {Text|Element} node - The DOM element to be checked (we'll also check its children) or text node to be cleaned up
* @param {Set<Element>} [deferredSpaces] - Containers awaiting live color resolution
* @returns {void}
*/
export const sanitizeSvg = (node, deferredSpaces) => {
  sanitizeNode(node, { root: node, deferredSpaces })
}

/**
 * Writes the live state of retained form controls back into the attributes
 * and text that serialization reads, so edits made after opening a drawing
 * survive saving and reopening it.
 * @function module:sanitize.syncFormControlState
 * @param {Element} root - The drawing element to check, controls included
 * @param {Element} [source] - The original drawing when root is a deep copy
 * @returns {void}
 */
export const syncFormControlState = (root, source = root) => {
  const controls = root.querySelectorAll?.('input, textarea, option') ?? []
  // cloneNode does not preserve all live state, notably selected options.
  const originals = source === root ? controls : source.querySelectorAll('input, textarea, option')
  for (const [index, control] of controls.entries()) {
    if (control.namespaceURI !== NS.HTML) continue
    const original = originals[index]
    if (control.localName === 'textarea') {
      control.textContent = original.value
    } else if (control.localName === 'option') {
      // Empty boolean attributes are dropped by the serializer
      if (original.selected) control.setAttribute('selected', 'selected')
      else control.removeAttribute('selected')
    } else {
      // A file input value is a fake path, never the chosen file, and a
      // typed password must never be persisted into the saved drawing:
      // drop any value attribute instead of syncing the live one.
      if (control.type === 'password') control.removeAttribute('value')
      else if (control.type !== 'file') control.setAttribute('value', original.value)
      if (control.type === 'checkbox' || control.type === 'radio') {
        if (original.checked) control.setAttribute('checked', 'checked')
        else control.removeAttribute('checked')
      }
    }
  }
}

export const inheritsGradientSpace = node => {
  const space = node.getAttribute('color-interpolation')?.trim()
  const keyword = space?.toLowerCase()
  // Invalid declarations leave the inherited color in effect. Let the
  // browser recognize values such as var(--space, sRGB) as well.
  const valid = space && (globalThis.CSS?.supports?.('color-interpolation', space) ??
    (['linearrgb', 'srgb', 'auto', 'initial'].includes(keyword) || keyword.startsWith('var(')))
  return !valid || ['inherit', 'unset', 'revert', 'revert-layer'].includes(keyword)
}

const sanitizeNode = (node, context) => {
  // Cleanup text nodes
  if (node.nodeType === 3) { // 3 === TEXT_NODE
    // Spaces between spans matter in both SVG text and embedded HTML.
    const parent = node.parentElement
    if (parent?.namespaceURI !== NS.HTML && parent?.localName !== 'foreignObject' && !parent?.closest('text')) {
      node.nodeValue = node.nodeValue.trim()
    }
    // Remove if empty
    if (!node.nodeValue.length) {
      node.remove()
    }
  }

  // We only care about element nodes.
  // Automatically return for all non-element nodes, such as comments, etc.
  if (node.nodeType !== 1) { // 1 == ELEMENT_NODE
    return
  }

  const doc = node.ownerDocument
  const parent = node.parentNode
  // can parent ever be null here?  I think the root node's parent is the document...
  if (!doc || !parent) {
    return
  }

  // HTML elements in a live document report an upper-case nodeName, while
  // the same elements in an XML document keep the case they were written in.
  const elementName = node.namespaceURI === NS.HTML ? node.localName : node.nodeName
  const allowedAttrs = svgWhiteList_[elementName]
  const allowedAttrsNS = svgWhiteListNS_[elementName]
  // if this element is supported, sanitize it
  if (typeof allowedAttrs !== 'undefined') {
    // Remove invalid presentation opacity before inline style can replace it.
    const opacity = node.getAttribute('opacity')
    if (opacity !== null && hasNaNOpacity('opacity', opacity)) node.removeAttribute('opacity')
    if (node.namespaceURI === NS.SVG && elementName === 'style') {
      const type = node.getAttribute('type')?.trim().toLowerCase()
      if (!type || type === 'text/css') {
        const css = node.textContent
        const repaired = stripLegacyStylesheetOpacity(css)
        if (repaired !== css) node.textContent = repaired
      }
    }

    const seAttrs = []
    // The color of the page is a style, there is no attribute for it
    const pageColor = node === context.root && node.nodeName === 'svg' ? node.style.backgroundColor : ''
    const pagePriority = pageColor && node.style.getPropertyPriority('background-color')
    let i = node.attributes.length
    while (i--) {
      // if the attribute is not in our whitelist, then remove it
      const attr = node.attributes.item(i)
      // A style that says `transform: none` also removes the attribute
      if (!attr) continue
      const attrName = attr.nodeName
      const attrLocalName = attr.localName
      const attrNsURI = attr.namespaceURI
      // Check that an attribute with the correct localName in the correct namespace is on
      // our whitelist or is a namespace declaration for one of our allowed namespaces
      if (attrNsURI !== allowedAttrsNS[attrLocalName] && attrNsURI !== NS.XMLNS &&
       !(attrNsURI === NS.XMLNS && REVERSE_NS[attr.value])) {
        // Special case: allow href attribute even without namespace if it's in the whitelist
        const isHrefAttribute = (attrLocalName === 'href' && allowedAttrs.includes('href'))
        // lang and xml:lang have the same local name but may appear together.
        const isXmlLang = attrLocalName === 'lang' && attrNsURI === NS.XML
        if (!isHrefAttribute && !isXmlLang) {
          // Bypassing the whitelist to allow se: and oi: prefixes
          // We can add specific namepaces on demand for now.
          // Is there a more appropriate way to do this?
          if (attrName.startsWith('se:') || attrName.startsWith('oi:') || attrName.startsWith('data-')) {
            // We should bypass the namespace aswell
            const seAttrNS = (attrName.startsWith('se:')) ? NS.SE : ((attrName.startsWith('oi:')) ? NS.OI : null)
            seAttrs.push([attrName, attr.value, seAttrNS])
          } else {
            warn(`attribute ${attrName} in element ${node.nodeName} not in whitelist is removed: ${node.outerHTML}`, null, 'sanitize')
            node.removeAttributeNS(attrNsURI, attrLocalName)
          }
        }
      }

      if (attrName === 'opacity' && node.namespaceURI === NS.SVG) {
        const value = attr.value.trim()
        const normalized = normalizeOpacity(value)
        if (normalized !== value) attr.value = normalized
      }

      // The `font` element of HTML takes the same names as `font-family`
      if (attrName === 'face') {
        context.sheetFiles ??= findSheetFiles(context.root)
        const face = filterFontFamily(attr.value, context.sheetFiles)
        if (face) attr.value = face
        else node.removeAttribute('face')
      }

      // For the style attribute, rewrite it in terms of XML presentational attributes
      if (attrName === 'style') {
        // HTML has no presentation attributes, so its style has to stay a style
        if (node.namespaceURI === NS.HTML) {
          context.sheetFiles ??= findSheetFiles(context.root)
          const style = filterHtmlStyle(splitDeclarations(attr.value), context.sheetFiles)
          if (style) attr.value = style
          else node.removeAttribute('style')
          continue
        }
        const declarations = parseStyleDeclarations(attr.value)
        node.removeAttribute('style')
        declarations.forEach(({ value, valid, important }, name) => {
          // A presentation attribute would lose to competing rules in the drawing.
          if ((name === 'vector-effect' || name === 'unicode-bidi') && allowedAttrs.includes(name) && valid) {
            node.style.setProperty(name, value, important ? 'important' : '')
            return
          }
          if (TRANSFORM_PROPERTIES.includes(name) && allowedAttrs.includes('transform-origin')) {
            node.style.setProperty(name, value, important ? 'important' : '')
            return
          }
          const embeddedHtml = node.namespaceURI === NS.HTML && node.closest('foreignObject')
          if (TEXT_STYLE_PROPERTIES.includes(name) && valid &&
            (allowedAttrs.includes('letter-spacing') || ['a', 'defs', 'foreignObject', 'switch'].includes(elementName) || embeddedHtml)) {
            node.style.setProperty(name, value, important ? 'important' : '')
            return
          }
          if (BLENDING_PROPERTIES.includes(name)) {
            if (valid && (allowedAttrs.includes('visibility') || embeddedHtml)) {
              node.style.setProperty(name, value, important ? 'important' : '')
            }
            return
          }
          // Now check that this attribute is supported, and do not let a value the
          // browser would ignore replace an existing attribute
          if (allowedAttrs.includes(name) && (valid || !node.hasAttribute(name))) {
            // Rolling back the inline layer exposes the presentation attribute.
            if (name === 'color-interpolation') {
              if (value.toLowerCase() === 'revert-layer') return
              context.isStyled ??= styleSheetMatcher(context.root)
              if (valid && context.isStyled(node, name) && !hasExternalReference(value, context)) {
                node.style.setProperty(name, value, important ? 'important' : '')
                return
              }
            }
            // CSS turns the root around its center, but the attribute turns it around 0,0,
            // which can move the whole drawing off the page
            if (name === 'transform' && node === context.root && node.localName === 'svg') {
              warn(`transform ${value} of the drawing itself is not supported and is removed`, null, 'sanitize')
              return
            }
            // Keep the inline override only where a stylesheet would win on reopen.
            // Otherwise the editor needs an editable SVG transform attribute.
            if (name === 'transform' && important && valid && /^matrix\([\d.,eE+\s-]+\)$/.test(value)) {
              context.isStyled ??= styleSheetMatcher(context.root)
              if (context.isStyled(node, name)) {
                node.style.setProperty(name, value, 'important')
                return
              }
            }
            if (name === 'transform' && valid) {
              const transform = toTransformAttribute(value)
              if (transform === null) {
                warn(`transform ${value} in element ${node.nodeName} is not supported and is removed`, null, 'sanitize')
              } else if (transform) {
                node.setAttribute(name, transform)
              } else {
                node.removeAttribute(name)
              }
              return
            }
            // A style sheet has priority over the attribute, but not over the inline style
            if (name !== 'transform' && valid && !hasExternalReference(value, context)) {
              context.isStyled ??= styleSheetMatcher(context.root)
              if (context.isStyled(node, name)) {
                node.style.setProperty(name, value, important ? 'important' : '')
                if (isSameValue(name, node.getAttribute(name), value)) return
              }
            }
            // CSS wraps path data in path("..."), but the editable SVG attribute
            // takes only the commands. Let the browser parse quotes and escapes.
            if (name === 'd' && elementName === 'path' && valid) {
              const { style } = document.createElement('span')
              style.setProperty('d', value)
              const data = /^path\(["'](.+)["']\)$/.exec(style.getPropertyValue('d'))
              if (!data) {
                // CSS d: none hides the fallback geometry without erasing it.
                if (style.getPropertyValue('d').toLowerCase() === 'none') node.style.setProperty('d', 'none', important ? 'important' : '')
                return
              }
              value = decodeCssEscapes(data[1])
            }
            node.setAttribute(name, value)
          }
        })
      }
    }

    // The picker and duplicate check read the gradient itself. Keep the
    // inherited value there, so new gradients added to defs stay independent.
    if (gradientContainers.includes(elementName) && (context.gradientSpace || node.hasAttribute('color-interpolation'))) {
      context.isStyled ??= styleSheetMatcher(context.root)
      const space = node.getAttribute('color-interpolation')?.trim().toLowerCase()
      // Variables resolve on the original container, not on the gradient.
      // If substitution fails, the outer color still needs to be inherited.
      if (space?.startsWith('var(')) {
        context.deferredSpaces?.add(node)
        if (context.gradientSpace) {
          context.gradientSource.setAttribute('color-interpolation', context.gradientSpace)
          context.deferredSpaces?.add(context.gradientSource)
        }
        context = { ...context, gradientSpace: null }
      } else if (context.isStyled(node, 'color-interpolation')) {
        context = { ...context, gradientSpace: null }
      } else if (space !== undefined) {
        const value = ['linearRGB', 'sRGB', 'auto'].find(value => value.toLowerCase() === space)
        if (value || space === 'initial') {
          context = { ...context, gradientSpace: value || 'sRGB', gradientSource: node }
        }
        node.removeAttribute('color-interpolation')
      }
    }
    if (context.gradientSpace && (elementName === 'linearGradient' || elementName === 'radialGradient')) {
      if (inheritsGradientSpace(node)) {
        node.setAttribute('color-interpolation', context.gradientSpace)
      }
    }

    // SVG 2 gives href precedence even when it is empty.
    const xlinkHref = node.getAttributeNS(NS.XLINK, 'href')
    if (xlinkHref !== null) {
      if (!node.hasAttribute('href')) setHref(node, xlinkHref)
      node.removeAttributeNS(NS.XLINK, 'href')
    }

    Object.values(seAttrs).forEach(([att, val, ns]) => {
      node.setAttributeNS(ns, att, val)
    })
    if (pageColor) node.style.setProperty('background-color', pageColor, pagePriority)

    // for some elements that have a xlink:href or href, ensure the URI refers to a local element
    // (but not for links and other elements where external hrefs are allowed)
    const href = getHref(node)
    if (href &&
      ['filter', 'linearGradient', 'pattern',
        'radialGradient', 'textPath', 'use'].includes(node.nodeName) && href[0] !== '#') {
      // remove the attribute (but keep the element)
      setHref(node, '')
      warn(`attribute href in element ${node.nodeName} pointing to a non-local reference (${href}) is removed: ${node.outerHTML}`, null, 'sanitize')
      node.removeAttributeNS(NS.XLINK, 'href')
      node.removeAttribute('href')
    }

    // Safari crashes on a <use> without a xlink:href, so we just remove the node here
    if (node.nodeName === 'use' && !getHref(node)) {
      warn(`element ${node.nodeName} without a xlink:href or href is removed: ${node.outerHTML}`, null, 'sanitize')
      node.remove()
      return
    }
    // For <use> elements with missing width/height, derive defaults from referenced viewBox/size for proper sizing/selection
    if (node.nodeName === 'use') {
      const ref = getRefElem(getHref(node))
      if (ref) {
        const refViewBox = ref.getAttribute('viewBox')
        const viewBoxParts = refViewBox ? refViewBox.trim().split(/[\s,]+/).map(Number) : null
        const refWidth = Number(ref.getAttribute('width'))
        const refHeight = Number(ref.getAttribute('height'))
        if (!node.hasAttribute('width')) {
          const width = viewBoxParts?.[2] || refWidth
          if (width) node.setAttribute('width', width)
        }
        if (!node.hasAttribute('height')) {
          const height = viewBoxParts?.[3] || refHeight
          if (height) node.setAttribute('height', height)
        }
      }
    }
    // if the element has attributes pointing to a non-local reference,
    // need to remove the attribute
    ['clip-path', 'fill', 'filter', 'marker-end', 'marker-mid', 'marker-start', 'mask', 'stroke'].forEach((attr) => {
      const val = node.getAttribute(attr)
      if (val) {
        const url = getUrlFromAttr(val)
        // simply check for first character being a '#'
        if ((url && url[0] !== '#') || hasExternalUrl(val)) {
          node.setAttribute(attr, '')
          warn(`attribute ${attr} in element ${node.nodeName} pointing to a non-local reference (${val}) is removed: ${node.outerHTML}`, null, 'sanitize')
          node.removeAttribute(attr)
        }
      }
    })

    // A boolean HTML attribute can be written as an empty string in XML.
    // Give it a value so serialization does not drop the enabled flag.
    if (node.namespaceURI === NS.HTML) {
      for (const name of ['disabled', 'readonly', 'multiple']) {
        if (node.getAttribute(name) === '') node.setAttribute(name, name)
      }
    }
    // A file or image input acts on whoever opens the drawing, so it keeps
    // the element but loses the type that makes it active.
    const controlType = (node.getAttribute('type') || '').toLowerCase()
    if (elementName === 'input' && ['file', 'image'].includes(controlType)) {
      warn(`attribute type in element ${node.nodeName} is removed: ${node.outerHTML}`, null, 'sanitize')
      node.removeAttribute('type')
    }
    // Submit and reset controls would act on a form around the drawing in
    // the host page, and a button without a type submits by default. They
    // keep their look and label as plain buttons. Pointing form at an id
    // no form has also keeps every retained control out of a host form, so
    // Enter in a text field cannot submit it and named controls add no
    // fields to it.
    if (['input', 'button', 'textarea', 'select'].includes(elementName)) {
      node.setAttribute('form', 'svgedit-no-form')
      if ((elementName === 'input' && ['submit', 'reset'].includes(controlType)) ||
        (elementName === 'button' && controlType !== 'button')) {
        node.setAttribute('type', 'button')
      }
    }

    // recurse to children
    i = node.childNodes.length
    while (i--) { sanitizeNode(node.childNodes.item(i), context) }
  // else (element not supported), remove it
  } else {
    // remove all children from this node and insert them before this node
    // TODO: in the case of animation elements this will hardly ever be correct
    warn(`element ${node.nodeName} not supported is removed: ${node.outerHTML}`, null, 'sanitize')
    const children = []
    while (node.hasChildNodes()) {
      children.push(parent.insertBefore(node.firstChild, node))
    }

    // remove this node from the document altogether
    node.remove()

    // call sanitizeSvg on each of those children
    let i = children.length
    while (i--) { sanitizeNode(children[i], context) }
  }
}
