/**
 * Tools for svg.
 * @module svg
 * @license MIT
 * @copyright 2011 Jeff Schiller
 */

import { jsPDF as JsPDF } from 'jspdf'
import 'svg2pdf.js/dist/svg2pdf.es.js'
import * as history from './history.js'
import { error } from '../common/logger.js'
import {
  text2xml,
  cleanupElement,
  setHref,
  getHref,
  getUrlFromAttr,
  getLocalHrefId,
  resolveHrefId,
  preventClickDefault,
  toXml,
  walkTree,
  getElementDigits,
  getBBox as utilsGetBBox
} from './utilities.js'
import {
  transformPoint,
  transformListToTransform,
  getTransformList
} from './math.js'
import { convertUnit, shortFloat, convertToNum } from './units.js'
import { isGecko, isChrome, isWebkit } from '../common/browser.js'
import * as pathModule from './path.js'
import { NS } from './namespaces.js'
import { preservesTextSpacing } from './text-content.js'
import * as draw from './draw.js'
import { ungroupIntoBatch } from './selected-elem.js'
import { inheritsGradientSpace, styleSheetMatcher, syncFormControlState } from './sanitize.js'
import {
  addLabelReferences,
  idListPattern,
  labelIdPattern,
  addUrlReferences,
  getClipboardDocumentId,
  getElementReferences,
  remapUrlReferences,
  restoreRootSelectors,
  rootScopeAttribute,
  scopeRootSelectors
} from './clipboard.js'
import { getClosest } from '../common/util.js'

const {
  InsertElementCommand,
  RemoveElementCommand,
  ChangeElementCommand,
  BatchCommand
} = history

// Filter coefficients and frequencies are not drawing coordinates. Rounding
// a small baseFrequency to zero, for example, removes the texture entirely.
const filterParameters = new Set([
  'amplitude', 'baseFrequency', 'bias', 'diffuseConstant', 'divisor', 'exponent',
  'intercept', 'k1', 'k2', 'k3', 'k4', 'kernelMatrix', 'kernelUnitLength',
  'offset', 'radius', 'scale', 'seed', 'slope', 'specularConstant', 'specularExponent',
  'stdDeviation', 'surfaceScale', 'azimuth', 'elevation', 'limitingConeAngle',
  'tableValues', 'values'
])

// Rounding an ID like "001" to "1" can point a <use> at a different shape.
const nameAttributes = new Set(['id', 'class', 'href', 'target', 'viewTarget', 'in', 'in2', 'result'])
const opacityAttributes = new Set(['opacity', 'fill-opacity', 'stroke-opacity', 'stop-opacity', 'flood-opacity'])

// A matching stylesheet can force the editor to retain an inline d override.
// Path tools and undo edit the attribute, so mirror it before the next paint.
const syncPathStyle = path => {
  const data = path.getAttribute('d')
  if (data && path.style.getPropertyValue('d').startsWith('path(')) {
    path.style.setProperty('d', 'path(' + JSON.stringify(data) + ')', path.style.getPropertyPriority('d'))
  }
}

// Dashes can be inherited and measured in fractions of a descendant's pathLength.
const dashAttributes = new Set(['pathLength', 'stroke-dasharray', 'stroke-dashoffset'])

// A sprite can be referenced entirely from other documents. Track source nodes
// so temporary symbols created by Import can still be removed.
const sourceSymbols = new WeakSet()

let svgCanvas = null

/**
 * @function module:svg-exec.init
 * @param {module:svg-exec.SvgCanvas#init} svgContext
 * @returns {void}
 */
export const init = canvas => {
  svgCanvas = canvas
  canvas.setSvgString = createSetSvgString(canvas)
  canvas.importSvgString = createImportSvgString(canvas)
  const importShapes = createImportSvgString(canvas, true)
  /**
   * Import and unlink the outer SVG in one edit, preserving nested groups.
   * @function module:svgcanvas.SvgCanvas#importSvgAsShapes
   * @param {string} xml
   * @param {PlainObject} [options]
   * @param {boolean} [options.preserveDimension=false]
   * @param {boolean} [options.centerOnPage=false]
   * @returns {Element[]|null} The editable items, or null if none were imported.
   */
  canvas.importSvgAsShapes = (xml, { preserveDimension = false, centerOnPage = false } = {}) =>
    importShapes(xml, preserveDimension, true, centerOnPage)
  canvas.uniquifyElems = createUniquifyElems(canvas)
  canvas.setUseData = createSetUseData(canvas)
  canvas.convertGradients = createConvertGradients(canvas)
  canvas.removeUnusedDefElems = () => removeUnusedDefElems(canvas, canvas.getSvgContent())
  canvas.getSvgFragment = elements => getSvgFragment(canvas, elements)
  canvas.svgCanvasToString = createSvgCanvasToString(canvas)
  canvas.svgToString = createSvgToString(canvas)
  canvas.embedImage = createEmbedImage(canvas)
  canvas.rasterExport = createRasterExport(canvas)
  canvas.exportPDF = createExportPDF(canvas)
}

// Editing a group dims everything outside it. Copy the drawing with its real
// opacities and leave the group open.
const copyWithoutDimming = canvas => {
  canvas.getDataStorage().get(canvas, 'clearLayerHighlight')?.()
  const content = canvas.getSvgContent()
  const copy = content.cloneNode(true)
  if (canvas.getCurrentGroup()) {
    const storage = canvas.getDataStorage()
    const selector = '[opacity], [style]'
    const copies = copy.querySelectorAll(selector)
    content.querySelectorAll(selector).forEach((elem, i) => {
      const original = storage.get(elem, 'orig_opac')
      if (original !== undefined) draw.restoreOpacity(copies[i], original)
    })
  }
  // Render committed artwork without ending an active path or changing
  // the default values of embedded controls on the live canvas.
  syncFormControlState(copy, content)
  const draft = canvas.getDrawnPath()
  if (draft && content.contains(draft)) copy.getElementById(draft.id)?.remove()
  return copy
}

// A selector list takes its specificity from the matching alternatives.
// Commas inside functions, attribute selectors and escapes are not separators.
const matchingSelectors = (el, text) => {
  const selectors = []
  let start = 0
  let depth = 0
  let quote = ''
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '\\') i++
    else if (quote) {
      if (c === quote) quote = ''
    } else if (c === '"' || c === "'") quote = c
    else if (c === '(' || c === '[') depth++
    else if (c === ')' || c === ']') depth--
    else if (c === ',' && !depth) {
      selectors.push(text.slice(start, i))
      start = i + 1
    }
  }
  selectors.push(text.slice(start))
  return selectors.filter(selector => el.matches(selector))
}

// Filters and masks can contain several URLs. Only inline values whose
// references all stay within this drawing.
const isLocalPaint = value => value && !/url\((?!["']?#)/i.test(value)

// A rule can style a dependency discovered later, e.g. a pattern whose
// children use a gradient. Match on the original nodes as they are copied,
// and serialize in stylesheet order only after following all references.
const fragmentStyles = styles => {
  const unmatched = new Set()
  const conditionalMarkers = new Map()
  const markerKeys = ['marker-start', 'marker-mid', 'marker-end']
  const candidates = new Map()
  const strokeKeys = [
    'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit',
    ...markerKeys
  ]
  const references = new Map()
  const collect = rules => {
    for (const rule of rules) {
      if (rule.selectorText) {
        unmatched.add(rule)
        candidates.set(rule, null)
        if (/[+~]|:has\(|:(?:first|last|only|nth)-/i.test(rule.selectorText)) {
          // An omitted descendant can change :has() without a sibling combinator.
          // Read the declared keys so custom properties and effects such as
          // masks survive even when a different rule consumes their values.
          const keys = /:has\(/i.test(rule.selectorText)
            ? Array.from(rule.style)
            : strokeKeys.filter(key => rule.style.getPropertyValue(key))
          if (keys.length) candidates.set(rule, keys)
        }
      } else if (rule.cssRules) collect(rule.cssRules)
      else addUrlReferences(rule.cssText, references)
    }
  }
  for (const style of styles) {
    if (style.sheet) collect(style.sheet.cssRules)
  }
  const include = (el, copy) => {
    for (const [rule, keys] of candidates) {
      let matches = false
      try {
        matches = el.matches(rule.selectorText)
        if (!matches) continue
      } catch {
        // matches() cannot resolve namespace prefixes. Keep the original
        // rule and capture any markers actually painted by the browser.
        if (keys?.some(key => markerKeys.includes(key))) {
          if (unmatched.delete(rule)) addUrlReferences(rule.cssText, references)
          const style = getComputedStyle(el)
          for (const key of markerKeys) {
            const value = style.getPropertyValue(key)
            if (/^url\(["']?#/i.test(value)) copy.style.setProperty(key, value, rule.style.getPropertyPriority(key))
          }
          continue
        }
      }
      if (unmatched.delete(rule)) addUrlReferences(rule.cssText, references)
      if (!matches || !keys) {
        candidates.delete(rule)
        continue
      }
      // Match every affected node, including the root. Leave unspecified
      // strokes to <use> inheritance and normal declarations below animations.
      const style = getComputedStyle(el)
      for (const key of keys) {
        // A media query can change when the fragment opens in its own
        // viewport. Keep marker declarations inside their original condition.
        if (rule.parentRule && markerKeys.includes(key)) {
          if (!conditionalMarkers.has(rule)) conditionalMarkers.set(rule, new Map())
          conditionalMarkers.get(rule).set(copy, matchingSelectors(el, rule.selectorText))
          continue
        }
        const value = style.getPropertyValue(key)
        if (!isLocalPaint(value)) continue
        const priority = copy.style.getPropertyPriority(key) || rule.style.getPropertyPriority(key)
        copy.style.setProperty(key, value, priority)
      }
    }
  }
  const serializeRule = rule => {
    if (unmatched.has(rule)) return ''
    if (conditionalMarkers.has(rule)) {
      const targets = [...conditionalMarkers.get(rule)].map(([node, selectors]) => {
        const attr = 'data-marker-rule-' + [...conditionalMarkers.keys()].indexOf(rule)
        if (!node.id) node.setAttribute(attr, '')
        const target = node.id ? '#' + CSS.escape(node.id) : '[' + attr + ']'
        // :where identifies the copy without adding weight. The universal
        // alternative keeps :is matching after the sibling is removed.
        return ':where(' + target + '):is(*,' + selectors.join(',') + ')'
      })
      const declarations = markerKeys.map(key => {
        const value = rule.style.getPropertyValue(key)
        if (!isLocalPaint(value)) return ''
        return key + ': ' + value + (rule.style.getPropertyPriority(key) ? ' !important' : '') + ';'
      }).join('')
      return rule.cssText + targets.join(',') + '{' + declarations + '}'
    }
    if (rule.selectorText || !rule.cssRules) return rule.cssText
    const nested = [...rule.cssRules].map(serializeRule).join('')
    if (!nested) return ''
    return rule.cssText.slice(0, rule.cssText.indexOf('{') + 1) + nested + '}'
  }
  const write = copied => {
    for (const style of styles) {
      if (style.sheet) {
        copied.get(style).textContent = [...style.sheet.cssRules].map(serializeRule).filter(Boolean).join('\n')
      }
    }
  }
  return { include, references, write }
}

/**
 * Serialize part of a drawing at its original page coordinates. Keep ancestor
 * transforms, styles and paint order without leaving the live edit context.
 * @param {object} canvas Owning canvas
 * @param {Element[]} elements Artwork to export
 * @returns {string} Empty for a missing or detached selection
 */
const getSvgFragment = (canvas, elements) => {
  canvas.getDataStorage().get(canvas, 'clearLayerHighlight')?.()
  const source = canvas.getSvgContent()
  const draft = canvas.getDrawnPath()
  const selected = new Set(elements.filter(el => el && el !== draft && el !== source && source.contains(el)))
  if (!selected.size) return ''
  const parents = new Set()
  for (const el of selected) {
    for (let parent = el.parentElement; parent && parent !== source; parent = parent.parentElement) {
      parents.add(parent)
    }
  }
  const storage = canvas.getCurrentGroup() && canvas.getDataStorage()
  const styles = [...source.querySelectorAll('style')]
  const cssRules = fragmentStyles(styles)
  const siblingRules = styles.some(style => /[+~]|:(?:first|last|only|nth)-/.test(style.textContent))
  const copied = new Map()
  // Only clone selected branches and their ancestor shells. The SVG root
  // allows referenced shapes to be looked up lazily by ID.
  const clone = (el, deep) => {
    const node = el.cloneNode(false)
    copied.set(el, node)
    cssRules.include(el, node)
    // Keep stylesheet text out of the unfiltered subtree reference scan.
    if (el.localName === 'style' && el.sheet) return node
    if (storage) {
      const original = storage.get(el, 'orig_opac')
      if (original !== undefined) draw.restoreOpacity(node, original)
    }
    if (selected.has(el) && canvas.isLayer(el)) {
      node.removeAttribute('display')
      const css = getComputedStyle(el)
      if (css.display === 'none') node.style.setProperty('display', 'inline', 'important')
      if (css.visibility !== 'visible') node.style.setProperty('visibility', 'visible', 'important')
    }
    // Removing a sibling can change the paint matched by a CSS combinator.
    if (siblingRules && el instanceof SVGGraphicsElement && el !== source) {
      const style = getComputedStyle(el)
      for (const key of ['fill', 'stroke', 'stroke-width', 'fill-opacity', 'stroke-opacity', 'color', 'clip-path', 'mask-image', 'filter']) {
        const value = style.getPropertyValue(key)
        if (isLocalPaint(value)) {
          node.style.setProperty(key, value, 'important')
        }
      }
    }
    for (const child of el.childNodes) {
      if (child === draft || (child.localName === 'style' && copied.has(child))) continue
      if (child.nodeType !== 1) {
        if (deep) node.append(child.cloneNode(true))
        continue
      }
      const include = deep || selected.has(child) || ['title', 'desc', 'style'].includes(child.localName)
      if (include || parents.has(child)) node.append(clone(child, include))
    }
    // Appending options can reset the selection. Match by source node since
    // controls outside this fragment are absent from the exported drawing.
    if (el.namespaceURI === NS.HTML && el.localName === 'select') {
      for (const option of el.options) {
        const item = copied.get(option)
        if (item) item.selected = option.selected
      }
    }
    return node
  }
  const copy = clone(source, false)
  for (const style of styles) {
    if (!copied.has(style)) copy.append(clone(style, true))
  }

  // A use, text path or paint server can depend on artwork in another
  // layer. Keep only reachable targets, in defs so they do not paint twice.
  const defs = source.ownerDocument.createElementNS(NS.SVG, 'defs')
  const pending = [copy]
  const labels = new Set()
  while (pending.length) {
    const node = pending.pop()
    const ids = new Set(getElementReferences(node, true).keys())
    for (const id of cssRules.references.keys()) ids.add(id)
    cssRules.references.clear()
    for (const el of [node, ...node.querySelectorAll('[aria-labelledby], [aria-describedby]')]) {
      for (const attr of ['aria-labelledby', 'aria-describedby']) {
        for (const id of el.getAttribute(attr)?.match(labelIdPattern) || []) labels.add(id)
      }
    }
    for (const id of ids) {
      const target = source.getElementById(id) || source.getElementById(resolveHrefId('#' + id, source))
      if (!target || target === draft || copied.has(target)) continue
      const dependency = clone(target, true)
      defs.append(dependency)
      pending.push(dependency)
    }
  }
  cssRules.write(copied)
  // A label alone should never pull a hidden group's geometry into the file.
  for (const id of labels) {
    const target = source.getElementById(id)
    if (!target || copied.has(target) || target === draft) continue
    const label = source.ownerDocument.createElementNS(NS.SVG, 'desc')
    label.id = id
    label.textContent = target.getAttribute('aria-label') || target.querySelector('title')?.textContent || target.textContent
    defs.append(label)
  }
  if (defs.childElementCount) copy.prepend(defs)
  syncFormControlState(copy)
  return canvas.svgToString(copy, 0)
}

/**
 * Main function to set up the SVG content for output.
 * @function module:svgcanvas.SvgCanvas#svgCanvasToString
 * @returns {string} The SVG image for output
 */
const createSvgCanvasToString = canvas => () => {
  canvas.getDataStorage().get(canvas, 'clearLayerHighlight')?.()
  // Live form-control edits exist only as properties; write them into the
  // attributes before any copy for saving is made from them.
  syncFormControlState(canvas.getSvgContent())
  const ownsTools = canvas === svgCanvas
  const content = ownsTools ? canvas.getSvgContent() : copyWithoutDimming(canvas)
  // Read the live nodes even when saving a copy for an inactive canvas.
  const symbols = canvas.getSvgContent().getElementsByTagNameNS(NS.SVG, 'symbol')
  while (removeUnusedDefElems(canvas, content, symbols) > 0) {} // eslint-disable-line no-empty

  if (ownsTools) canvas.pathActions.clear(true)

  // Keep SVG-Edit comment on top
  const childNodesElems = content.childNodes
  childNodesElems.forEach((node, i) => {
    if (i && node.nodeType === 8 && node.data.includes('Created with')) {
      content.firstChild.before(node)
    }
  })

  // Move out of in-group editing mode
  if (ownsTools && canvas.getCurrentGroup()) {
    draw.leaveContext()
    canvas.selectOnly([canvas.getCurrentGroup()])
  }

  const nakedSvgs = []

  // Unwrap gsvg if it has no special attributes (only id and style)
  const gsvgElems = content.querySelectorAll('g[data-gsvg]')
  Array.prototype.forEach.call(gsvgElems, element => {
    const attrs = element.attributes
    let len = attrs.length
    for (let i = 0; i < len; i++) {
      if (attrs[i].nodeName === 'id' || attrs[i].nodeName === 'style') {
        len--
      }
    }
    // No significant attributes, so ungroup
    if (len <= 0) {
      const svg = element.firstChild
      nakedSvgs.push(svg)
      element.replaceWith(svg)
    }
  })
  const output = canvas.svgToString(content, 0)

  // Rewrap gsvg
  if (ownsTools && nakedSvgs.length) {
    Array.prototype.forEach.call(nakedSvgs, el => {
      canvas.groupSvgElem(el)
    })
  }

  return output
}

// XML normalizes literal tabs and line breaks in attributes to spaces on read.
const preserveAttributeWhitespace = value => typeof value === 'string'
  ? value.replace(/[\t\n\r]/g, char => '&#' + char.charCodeAt(0) + ';')
  : value

/**
 * Sub function ran on each SVG element to convert it to a string as desired.
 * @function module:svgcanvas.SvgCanvas#svgToString
 * @param {Element} elem - The SVG element to convert
 * @param {Integer} indent - Number of spaces to indent this tag
 * @returns {string} The given element as an SVG tag
 */
const createSvgToString = canvas => (elem, indent) => {
  const digits = canvas.getRoundDigits()
  const curConfig = canvas.getCurConfig()
  const nsMap = canvas.getNsMap()
  const out = []
  const unit = curConfig.baseUnit
  const unitRe = new RegExp(`^-?[\\d\\.]+${unit}$`)

  if (elem) {
    cleanupElement(elem)
    const attrs = [...elem.attributes]
    const childs = elem.childNodes

    for (let i = 0; i < indent; i++) {
      out.push(' ')
    }
    out.push('<')
    out.push(elem.localName)
    if (elem.id === 'svgcontent') {
      // Process root element separately
      const res = canvas.getResolution()

      let vb = ''
      // TODO: Allow this by dividing all values by current baseVal
      // Note that this also means we should properly deal with this on import
      // if (curConfig.baseUnit !== 'px') {
      //   const unit = curConfig.baseUnit;
      //   const unitM = getTypeMap()[unit];
      //   res.w = shortFloat(res.w / unitM);
      //   res.h = shortFloat(res.h / unitM);
      //   vb = ' viewBox="' + [0, 0, res.w, res.h].join(' ') + '"';
      //   res.w += unit;
      //   res.h += unit;
      // }
      if (curConfig.dynamicOutput) {
        vb = elem.getAttribute('viewBox')
        if (!vb) {
          vb = [0, 0, res.w, res.h].join(' ')
        }
        out.push(` viewBox="${preserveAttributeWhitespace(vb)}" xmlns="${NS.SVG}"`)
      } else {
        // Without its origin, artwork outside 0,0 to width,height would be cut off.
        const { x, y } = canvas.getPageOrigin()
        if (x || y) vb = ` viewBox="${x} ${y} ${res.w} ${res.h}"`
        if (unit !== 'px') {
          res.w = convertUnit(res.w, unit, digits) + unit
          res.h = convertUnit(res.h, unit, digits) + unit
        }
        out.push(
          ' width="' + res.w + '" height="' + res.h + '"' + vb + ' xmlns="' + NS.SVG + '"'
        )
      }

      const rootId = canvas.getCurrentDrawing().getOutputRootId()
      if (rootId) out.push(` id="${toXml(rootId)}"`)

      const nsuris = {}

      // Check elements for namespaces, add if found
      const csElements = elem.querySelectorAll('*')
      const cElements = Array.prototype.slice.call(csElements)
      cElements.push(elem)
      Array.prototype.forEach.call(cElements, el => {
        // const el = this;
        // for some elements have no attribute
        const uri = el.namespaceURI
        if (
          uri &&
          !nsuris[uri] &&
          nsMap[uri] &&
          nsMap[uri] !== 'xmlns' &&
          nsMap[uri] !== 'xml'
        ) {
          nsuris[uri] = true
          out.push(` xmlns:${nsMap[uri]}="${uri}"`)
        }
        if (el.attributes.length > 0) {
          for (const [, attr] of Object.entries(el.attributes)) {
            const u = attr.namespaceURI
            if (u && !nsuris[u] && nsMap[u] !== 'xmlns' && nsMap[u] !== 'xml') {
              nsuris[u] = true
              out.push(` xmlns:${nsMap[u]}="${u}"`)
            }
          }
        }
      })

      let i = attrs.length
      const attrNames = [
        'width',
        'height',
        'xmlns',
        'x',
        'y',
        'viewBox',
        'id',
        'overflow',
        rootScopeAttribute
      ]
      while (i--) {
        const attr = attrs[i]
        const attrVal = toXml(attr.value)

        // Namespaces have already been dealt with, so skip
        if (attr.nodeName.startsWith('xmlns:')) {
          continue
        }

        // only serialize attributes we don't use internally
        if (
          (attrVal !== '' || attr.localName === 'lang' || /^data-/i.test(attr.localName)) &&
          !attrNames.includes(attr.localName) &&
          (!attr.namespaceURI || nsMap[attr.namespaceURI])
        ) {
          out.push(' ')
          out.push(attr.nodeName)
          out.push('="')
          out.push(preserveAttributeWhitespace(attrVal))
          out.push('"')
        }
      }
    } else {
      // Skip empty defs
      if (elem.nodeName === 'defs' && !elem.firstChild) {
        return ''
      }

      // Saving can run synchronously before the mutation observer.
      if (elem.localName === 'path' && elem.hasAttribute('style')) syncPathStyle(elem)
      const elemDigits = getElementDigits(elem, digits)
      const mozAttrs = ['-moz-math-font-style', '_moz-math-font-style']
      // Do not iterate attributes in reverse order!
      for (let i = 0; i < attrs.length; i++) {
        const attr = attrs[i]
        // The editor adds its own `pointer-events` to the style of what is drawn
        let attrVal = toXml(attr.localName === 'style'
          ? attr.value.replace(/(^|;)\s*pointer-events\s*:[^;]*;?/gi, '$1').replace(/^[;\s]+/, '')
          : attr.value)
        // The prefix of an element is not saved, so its default namespace has to be its own
        if (attr.nodeName === 'xmlns' && [NS.HTML, NS.MATH].includes(elem.namespaceURI)) attrVal = elem.namespaceURI
        // HTML boolean attributes are true even with an empty value. Spell them
        // out so they survive the omission of empty values below.
        if (elem.namespaceURI === NS.HTML && attrVal === '' &&
          ['checked', 'disabled', 'multiple', 'reversed', 'selected'].includes(attr.localName)) {
          attrVal = attr.localName
        }
        const isDataAttr = /^data-/i.test(attr.localName)
        // remove bogus attributes added by Gecko
        if (mozAttrs.includes(attr.localName)) {
          continue
        }
        if (attrVal === 'null') {
          const styleName = attr.localName.replace(/-[a-z]/g, s =>
            s[1].toUpperCase()
          )
          if (Object.prototype.hasOwnProperty.call(elem.style, styleName)) {
            continue
          }
        }

        // An empty language tag explicitly stops inheritance from the parent.
        if (attrVal !== '' || attr.localName === 'lang') {
          out.push(' ')
          if (attr.localName === 'd') {
            attrVal = canvas.pathActions.convertPath(elem, true, elemDigits)
          }
          // Coordinate rounding can make a shape transparent or collapse adjacent gradient stops.
          const preserveValue = isDataAttr || elem.namespaceURI === NS.HTML ||
            nameAttributes.has(attr.localName) || attr.localName.startsWith('aria-') ||
            opacityAttributes.has(attr.localName) || dashAttributes.has(attr.localName) ||
            attr.localName === 'stroke-miterlimit' ||
            (elem.localName.startsWith('fe') && filterParameters.has(attr.localName)) ||
            (elem.localName === 'stop' && attr.localName === 'offset')
          if (!preserveValue && !isNaN(attrVal) && !isNaN(parseFloat(attrVal))) {
            attrVal = shortFloat(attrVal, elemDigits)
          } else if (!preserveValue && unitRe.test(attrVal)) {
            attrVal = shortFloat(attrVal, elemDigits) + unit
          }

          // Embed images when saving
          if (
            canvas.getSvgOptionApply() &&
            elem.nodeName === 'image' &&
            attr.localName === 'href' &&
            canvas.getSvgOptionImages() === 'embed'
          ) {
            // Image loading caches the original URL, before XML escaping.
            const img = canvas.getEncodableImages(attr.value)
            if (img) {
              attrVal = toXml(img)
            }
          }

          // map various namespaces to our fixed namespace prefixes
          // (the default xmlns attribute itself does not get a prefix)
          if (
            !attr.namespaceURI ||
            attr.namespaceURI === NS.SVG ||
            nsMap[attr.namespaceURI]
          ) {
            out.push(attr.nodeName)
            out.push('="')
            out.push(preserveAttributeWhitespace(attrVal))
            out.push('"')
          }
        } else {
          // Do not skip data attribute even they are empty!
          if (isDataAttr) {
            // map various namespaces to our fixed namespace prefixes
            // (the default xmlns attribute itself does not get a prefix)
            if (
              !attr.namespaceURI ||
              attr.namespaceURI === NS.SVG ||
              nsMap[attr.namespaceURI]
            ) {
              out.push(' ')
              out.push(attr.nodeName)
              out.push('="')
              out.push(attrVal)
              out.push('"')
            }
          }
        }
      }
      // The parent that declared the namespace may be gone, because opening a drawing removes unsupported elements.
      // SVG is left out: an icon in HTML is opened inside a <g>, and an SVG <g> would hide it there.
      const parent = elem.parentElement
      if (
        [NS.HTML, NS.MATH].includes(elem.namespaceURI) &&
        parent && parent.namespaceURI !== elem.namespaceURI && !elem.hasAttribute('xmlns')
      ) {
        out.push(` xmlns="${elem.namespaceURI}"`)
      }
    }

    if (elem.localName === 'style') {
      const css = restoreRootSelectors(elem.textContent, canvas.getCurrentDrawing().getOutputRootId())
      if (css !== elem.textContent) {
        out.push('>', toXml(css), '</style>')
        return out.join('')
      }
    }

    if (elem.hasChildNodes()) {
      out.push('>')
      indent++
      const inText = preservesTextSpacing(elem)
      let bOneLine = inText

      for (let i = 0; i < childs.length; i++) {
        const child = childs.item(i)
        switch (child.nodeType) {
          case 1: // element node
            if (!inText) out.push('\n')
            out.push(canvas.svgToString(child, inText ? 0 : indent))
            break
          case 3: {
            // text node
            const str = inText ? child.nodeValue : child.nodeValue.trim()
            if (str !== '') {
              bOneLine = true
              out.push(String(toXml(str)))
            }
            break
          }
          case 4: // cdata node
            if (!inText) out.push('\n', ' '.repeat(indent))
            out.push('<![CDATA[')
            out.push(child.nodeValue)
            out.push(']]>')
            break
          case 8: // comment
            if (!inText) out.push('\n', ' '.repeat(indent))
            out.push('<!--')
            out.push(child.data)
            out.push('-->')
            break
        } // switch on node type
      }
      indent--
      if (!bOneLine) {
        out.push('\n')
        for (let i = 0; i < indent; i++) {
          out.push(' ')
        }
      }
      out.push('</')
      out.push(elem.localName)
      out.push('>')
    } else {
      out.push('/>')
    }
  }
  return out.join('')
} // end svgToString()

// The size of the box that an origin in % refers to
const getTransformBoxSize = elem => {
  const style = elem.getAttribute('style')
  elem.style.setProperty('transform-origin', '100% 100%', 'important')
  const size = getComputedStyle(elem).transformOrigin.split(' ').map(parseFloat)
  if (style === null) elem.removeAttribute('style')
  else elem.setAttribute('style', style)
  return size
}

// The point that a transform is relative to, or null for the default of 0,0
const getTransformOrigin = elem => {
  const { transformOrigin, transformBox } = getComputedStyle(elem)
  let [x, y] = (transformOrigin ?? '').split(' ').map(parseFloat)
  if (['fill-box', 'content-box', 'stroke-box', 'border-box'].includes(transformBox)) {
    const box = utilsGetBBox(elem) ?? elem.getBBox?.()
    x += box?.x
    y += box?.y
    if (box && ['stroke-box', 'border-box'].includes(transformBox)) {
      // The stroke is as wide on both sides
      const [width, height] = getTransformBoxSize(elem)
      x -= (width - box.width) / 2
      y -= (height - box.height) / 2
    }
  }
  return Number.isFinite(x) && Number.isFinite(y) && (x || y) ? { x, y } : null
}

// A transform in a style sheet replaces the attribute, and still needs its origin
const hasStyleSheetTransform = elem => {
  const transform = elem.getAttribute('transform')
  // Keep the attribute, as a selector can depend on it
  if (transform !== null) elem.setAttribute('transform', '')
  const isReplaced = getComputedStyle(elem).transform !== 'none'
  if (transform !== null) elem.setAttribute('transform', transform)
  return isReplaced
}

/**
 * Writes the origin of each transform into the transform itself. The editor
 * calculates with the `transform` attribute, which is relative to 0,0.
 * @param {SVGSVGElement} svg - The drawing, which is taken out of its document
 * @returns {void}
 */
const applyTransformOrigins = svg => {
  // The style sheet of the page resets the origins of the elements on the canvas
  const host = document.createElement('div')
  host.style.cssText = 'position: absolute; visibility: hidden'
  host.attachShadow({ mode: 'open' }).append(svg)
  document.body.append(host)

  try {
    // Read them all first, as the box of a group depends on what is inside it
    const origins = [...svg.querySelectorAll('[transform]')]
      .filter(elem => getTransformOrigin(elem) && !hasStyleSheetTransform(elem))
      .map(elem => [elem, getTransformOrigin(elem)])

    for (const elem of svg.querySelectorAll('[transform-origin], [style*="transform-"]')) {
      // A referenced SVG can default to a centered origin inside a <use>.
      // Keep an explicit zero there even when it matches the source viewport.
      if (elem.localName === 'svg' && elem.getAttribute('transform-origin') === '0 0' && !getTransformOrigin(elem)) continue
      const { transformOrigin } = getComputedStyle(elem)
      elem.removeAttribute('transform-origin')
      if (hasStyleSheetTransform(elem)) {
        // The style sheet of the page would replace the attribute
        elem.style.setProperty('transform-origin', transformOrigin)
        continue
      }
      elem.style.removeProperty('transform-origin')
      elem.style.removeProperty('transform-box')
      if (!elem.getAttribute('style')) elem.removeAttribute('style')
    }

    for (const [elem, { x, y }] of origins) {
      const transform = elem.getAttribute('transform')
      const angle = /^\s*rotate\(\s*([^\s,()]+)\s*\)\s*$/.exec(transform)?.[1]
      elem.setAttribute('transform', angle
        ? `rotate(${angle} ${x} ${y})`
        : `translate(${x} ${y}) ${transform} translate(${-x} ${-y})`)
    }

    // What is left comes from a style sheet
    for (const elem of svg.querySelectorAll('[transform]')) {
      if (!getTransformOrigin(elem) || hasStyleSheetTransform(elem)) continue
      elem.style.setProperty('transform-origin', '0 0', 'important')
      elem.style.setProperty('transform-box', 'view-box', 'important')
    }
  } finally {
    host.remove()
  }
}

/**
 * This function sets the current drawing as the input SVG XML.
 * @function module:svgcanvas.SvgCanvas#setSvgString
 * @param {string} xmlString - The SVG as XML text.
 * @param {boolean|PlainObject} [options=false] A boolean still means preventUndo.
 * @param {boolean} [options.preventUndo] Skip recording the source change.
 * @param {boolean} [options.resetDocument] Open a new document with fresh history.
 * @fires module:svgcanvas.SvgCanvas#event:setnonce
 * @fires module:svgcanvas.SvgCanvas#event:unsetnonce
 * @fires module:svgcanvas.SvgCanvas#event:changed
 * @returns {boolean} This function returns `false` if the set was
 *     unsuccessful, `true` otherwise.
 */
const createSetSvgString = canvas => (xmlString, options = false) => {
  const { preventUndo, resetDocument } = typeof options === 'boolean' ? { preventUndo: options } : options
  let rollback
  const curConfig = canvas.getCurConfig()
  const dataStorage = canvas.getDataStorage()
  try {
    // convert string into XML document
    const newDoc = text2xml(xmlString)
    // A fragment can have the SVG namespace without being a drawing.
    const docRoot = newDoc.documentElement
    if (docRoot?.tagName !== 'svg' || docRoot.namespaceURI !== NS.SVG) {
      return false
    }

    const deferredSpaces = new Set()
    canvas.prepareSvg(newDoc, deferredSpaces)
    const newContent = newDoc.documentElement
    if (/transform-/i.test(xmlString)) applyTransformOrigins(newContent)
    canvas.scaledRectResize?.cancel()

    // Processing needs a live SVG (e.g. for bounding boxes). Keep the original
    // nodes and history intact until the incoming drawing is ready.
    const current = canvas.getSvgContent()
    const { nextSibling } = current
    const root = canvas.getSvgRoot()
    const drawing = canvas.getCurrentDrawing()
    const { undoMgr, contentW, contentH } = canvas
    const zoom = canvas.getZoom()
    // EditorStartup retains the manager for its unsaved-changes check.
    const { undoStack, undoStackPointer } = undoMgr
    rollback = () => {
      canvas.getSvgContent().remove()
      root.insertBefore(current, nextSibling?.parentNode === root ? nextSibling : null)
      canvas.setSvgContent(current)
      canvas.current_drawing_ = drawing
      undoMgr.undoStack = undoStack
      undoMgr.undoStackPointer = undoStackPointer
      canvas.contentW = contentW
      canvas.contentH = contentH
      canvas.setZoom(zoom)
    }

    if (resetDocument) {
      // A successful Open can be undone to a blank page, never to the old file.
      const blank = current.cloneNode(false)
      current.replaceWith(blank)
      canvas.setSvgContent(blank)
      undoMgr.resetUndoStack()
      canvas.clearSvgContentElement()
      canvas.current_drawing_ = new draw.Drawing(blank, undefined, canvas)
      canvas.getCurrentDrawing().createLayer()
    }

    const batchCmd = new BatchCommand('Change Source')

    // A source edit swaps the entire SVG. Keep each root's drawing and
    // unzoomed dimensions with the command that can put it back.
    const recordSource = cmd => {
      cmd.sourceState = {
        drawing: canvas.getCurrentDrawing(),
        width: canvas.contentW,
        height: canvas.contentH
      }
      batchCmd.addSubCommand(cmd)
    }
    const previous = canvas.getSvgContent()
    recordSource(new RemoveElementCommand(previous, previous.nextSibling, canvas.getSvgRoot()))
    previous.remove()

    // set new svg document
    // If DOM3 adoptNode() available, use it. Otherwise fall back to DOM2 importNode()
    if (canvas.getDOMDocument().adoptNode) {
      canvas.setSvgContent(
        canvas.getDOMDocument().adoptNode(newContent)
      )
    } else {
      canvas.setSvgContent(
        canvas.getDOMDocument().importNode(newContent, true)
      )
    }

    canvas.getSvgRoot().append(canvas.getSvgContent())
    const content = canvas.getSvgContent()

    for (const path of content.querySelectorAll('path[style][d]')) {
      if (!path.style.getPropertyValue('d').startsWith('path(')) continue
      const observer = new MutationObserver(() => syncPathStyle(path))
      observer.observe(path, { attributeFilter: ['d'] })
    }

    // Resolve variables on the original container before Firefox moves the
    // gradient or the picker copies it. New fills must not inherit the fallback.
    if (deferredSpaces.size || (/color-interpolation\s*:/i.test(xmlString) && content.querySelector('style'))) {
      const isStyled = styleSheetMatcher(content)
      for (const gradient of content.querySelectorAll('linearGradient, radialGradient')) {
        // Unlink assigns new IDs, so a rule targeting the original gradient
        // won't follow the copy. Keep the winning value before the ID changes.
        if (isStyled(gradient, 'color-interpolation')) {
          const computed = getComputedStyle(gradient).colorInterpolation
          const space = ['linearRGB', 'sRGB', 'auto'].find(value => value.toLowerCase() === computed)
          if (space) gradient.setAttribute('color-interpolation', space)
        } else if (inheritsGradientSpace(gradient) &&
          getComputedStyle(gradient.parentElement).colorInterpolation === 'linearrgb') {
          gradient.setAttribute('color-interpolation', 'linearRGB')
        }
      }
      for (const node of deferredSpaces) node.removeAttribute('color-interpolation')
    }

    canvas.current_drawing_ = new draw.Drawing(
      canvas.getSvgContent(),
      canvas.getIdPrefix(),
      canvas
    )

    // retrieve or set the nonce
    const nonce = canvas.getCurrentDrawing().getNonce()
    if (nonce) {
      canvas.call('setnonce', nonce)
    } else {
      canvas.call('unsetnonce')
    }

    // Only linked images need encoding. Re-encoding a data URL would embed
    // the previous image again in the svgedit_url metadata on each save.
    const elements = content.querySelectorAll('image')
    Array.prototype.forEach.call(elements, image => {
      preventClickDefault(image)
      const val = canvas.getHref(image)
      if (val && !/^data:/i.test(val.trim())) {
        canvas.embedImage(val)
      }
    })
    // References to a duplicate resolve to the first element in document order.
    const ids = new Set()
    for (const elem of content.querySelectorAll('[id]')) {
      if (elem.localName === 'symbol') sourceSymbols.add(elem)
      if (ids.has(elem.id)) elem.id = canvas.getNextId()
      ids.add(elem.id)
    }

    // The editor assigns this ID to the root below. Remap only the colliding
    // element, including references to it from outside its own subtree.
    if (ids.has('svgcontent')) remapIds(canvas, content, n => n !== content && n.id === 'svgcontent')

    // Selectors with the document's root ID must match the editor's root ID
    // until the drawing is saved.
    if (content.id) {
      for (const style of content.querySelectorAll('style')) {
        const css = scopeRootSelectors(style.textContent, content.id, content)
        if (css === style.textContent) continue
        canvas.getCurrentDrawing().rootId = content.id
        content.setAttribute(rootScopeAttribute, getClipboardDocumentId(content))
        style.textContent = css
      }
    }

    // Keep the same ID on open across browsers that disagree on UTF-8
    // escapes. A literal ID wins if both spellings exist, as on import.
    for (const link of content.querySelectorAll('use, linearGradient, radialGradient')) {
      const href = canvas.getHref(link)
      if (!href?.startsWith('#') || !/%[89a-f][0-9a-f]/i.test(href)) continue
      const id = resolveHrefId(href, ids)
      // A literal percent sign in a gradient ID must survive URL decoding.
      if (ids.has(id) && (link.localName !== 'use' || id !== href.slice(1))) {
        canvas.setHref(link, '#' + id.replace(/[% \t\r\n]/g, encodeURIComponent))
      }
    }

    // Wrap nested SVGs without changing the IDs that other shapes refer to.
    const svgElements = content.querySelectorAll('svg')
    Array.prototype.forEach.call(svgElements, element => {
      // Skip if it's in a <defs>
      if (getClosest(element.parentNode, 'defs')) {
        return
      }

      // Check if it already has a gsvg group
      const pa = element.parentNode
      if (pa.childNodes.length === 1 && pa.nodeName === 'g') {
        dataStorage.put(pa, 'gsvg', element)
        pa.id = pa.id || canvas.getNextId()
      } else {
        canvas.groupSvgElem(element)
      }
    })

    // Firefox needs paint from hidden layers to be available to other layers.
    if (isGecko()) movePaintToDefs(content)

    // Set ref element for <use> elements

    // TODO: This should also be done if the object is re-added through "redo"
    canvas.setUseData(content)

    canvas.convertGradients(content)

    // An inline overflow on the outer SVG would override the canvas setting below.
    content.style.removeProperty('overflow')
    const attrs = {
      id: 'svgcontent',
      overflow: curConfig.show_outside_canvas ? 'visible' : 'hidden'
    }

    let percs = false

    // determine proper size
    if (content.getAttribute('viewBox')) {
      const viBox = content.getAttribute('viewBox')
      const vb = viBox.trim().split(/[\s,]+/)
      const vbWidth = Number(vb[2])
      const vbHeight = Number(vb[3])
      if (Number.isFinite(vbWidth)) {
        attrs.width = vbWidth
      }
      if (Number.isFinite(vbHeight)) {
        attrs.height = vbHeight
      }
      // handle content that doesn't have a viewBox
    } else {
      ;['width', 'height'].forEach(dim => {
        // Set to 100 if not given
        const val = content.getAttribute(dim) || '100%'
        if (String(val).slice(-1) === '%') {
          // Use user units if percentage given
          percs = true
        } else {
          attrs[dim] = convertToNum(dim, val)
        }
      })
    }

    // Keep the old group context until the incoming drawing is ready.
    canvas.getCurrentDrawing().identifyLayers()

    // Give ID for any visible layer children missing one
    const chiElems = content.children
    Array.prototype.forEach.call(chiElems, chiElem => {
      const visElems = chiElem.querySelectorAll(canvas.getVisElems())
      Array.prototype.forEach.call(visElems, elem => {
        if (!elem.id) {
          elem.id = canvas.getNextId()
        }
      })
    })

    // Infer only the missing or percentage dimension from the artwork.
    // The other dimension can be a fixed length with intentional margins.
    if (percs) {
      const bb = canvas.getStrokedBBox()
      if (bb && typeof bb === 'object') {
        attrs.width ??= bb.width + bb.x
        attrs.height ??= bb.height + bb.y
      }
    }

    // No visible artwork, invalid lengths or artwork behind the origin.
    if (!Number.isFinite(attrs.width) || attrs.width <= 0) {
      attrs.width = 100
    }
    if (!Number.isFinite(attrs.height) || attrs.height <= 0) {
      attrs.height = 100
    }

    for (const [key, value] of Object.entries(attrs)) {
      content.setAttribute(key, value)
    }
    canvas.contentW = attrs.width
    canvas.contentH = attrs.height

    recordSource(new InsertElementCommand(content))
    // update root to the correct size
    const width = content.getAttribute('width')
    const height = content.getAttribute('height')
    const changes = { width, height }
    batchCmd.addSubCommand(
      new ChangeElementCommand(canvas.getSvgRoot(), changes)
    )

    if (resetDocument) {
      canvas.call('beforeClear')
      if (canvas === svgCanvas) canvas.pathActions.clear()
      else {
        const overlay = canvas.selectorManager.selectorParentGroup
        overlay.querySelector('#pathpointgrip_container')?.remove()
        overlay.querySelector('#path_stretch_line')?.remove()
        if (canvas.getCurrentMode() === 'pathedit') canvas.setCurrentMode('select')
        canvas.setDrawnPath(null)
        canvas.setStarted(false)
      }
      canvas.undoMgr.resetUndoStack()
    }
    if (canvas.getCurrentGroup()) draw.leaveContext(canvas)

    // reset zoom
    canvas.setZoom(1)

    canvas.clearSelection(false, canvas)
    // Only the most recently initialized canvas owns the shared path tools.
    if (canvas === svgCanvas) pathModule.clearData()
    if (resetDocument && canvas === svgCanvas) {
      canvas.selectorManager.initGroup()
      canvas.rubberBox = canvas.selectorManager.getRubberBandBox()
    }
    canvas.getSvgRoot().append(canvas.selectorManager.selectorParentGroup)

    if (!preventUndo) canvas.addCommandToHistory(batchCmd)
    // Notify pending imports only after a successful source change or Open.
    canvas.getSvgRoot().dispatchEvent(new Event('drawingreplaced'))
    // Open is committed. Rolling back after an extension has already changed
    // its save destination would pair the old drawing with the new file.
    // A source edit has also committed its history entry by this point.
    const events = resetDocument ? ['sourcechanged', 'afterClear'] : ['sourcechanged']
    for (const event of events) {
      try {
        canvas.call(event, event === 'sourcechanged' ? [canvas.getSvgContent()] : undefined)
      } catch (e) {
        error('Error notifying ' + event, e, 'svg-exec')
      }
    }
  } catch (e) {
    rollback?.()
    error('Error setting SVG string', e, 'svg-exec')
    return false
  }

  return true
}

// Unlinking removes the symbol viewport. Keep a clip in the same coordinates
// as the instance when artwork crosses its edges.
const preserveImportViewport = (canvas, instance, symbol, batch) => {
  if (symbol.getAttribute('overflow') === 'visible') return
  const size = instance.cloneNode()
  for (const attr of ['width', 'height']) {
    const value = symbol.getAttribute(attr)
    size.setAttribute(attr, value && value !== 'auto' ? value : '100%')
  }
  instance.before(size)
  const width = size.width.baseVal.value
  const height = size.height.baseVal.value
  size.remove()
  // getBBox() excludes strokes, markers and filter effects. Keep the
  // viewport when paint can extend beyond the geometry, including inherited
  // strokes and stylesheets. Plain fills still use the unclipped fast path.
  const paint = '[stroke]:not([stroke="none"]), [marker-start], [marker-mid], [marker-end], [filter], [style], style'
  if (!symbol.matches(paint) && !symbol.querySelector(paint)) {
    const box = instance.getBBox()
    if (box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height) return
  }

  const doc = instance.ownerDocument
  const clip = doc.createElementNS(NS.SVG, 'clipPath')
  clip.id = canvas.getNextId()
  const rect = doc.createElementNS(NS.SVG, 'rect')
  rect.setAttribute('width', width)
  rect.setAttribute('height', height)
  const transform = instance.getAttribute('transform')
  if (transform) rect.setAttribute('transform', transform)
  clip.append(rect)
  canvas.findDefs().append(clip)
  batch.addSubCommand(new InsertElementCommand(clip))
  return `url(#${clip.id})`
}

/**
 * This function imports the input SVG XML as a `<symbol>` in the `<defs>`, then adds a
 * `<use>` to the current layer.
 * @function module:svgcanvas.SvgCanvas#importSvgString
 * @param {string} xmlString - The SVG as XML text.
 * @param {boolean} preserveDimension - A boolean to force to preserve initial dimension of the imported svg (force svgEdit don't apply a transformation on the imported svg)
 * @param {boolean} doNotUseExisting - Do not use existing imported elements.
 * @param {boolean} [centerOnPage=false] - Center the imported element on the page as part of
 * the same undoable step. This keeps the whole import (insert + centering) as a single
 * history command so a single undo fully reverses it.
 * @fires module:svgcanvas.SvgCanvas#event:changed
 * @returns {null|Element|Element[]} The linked instance or the editable shapes, or null on failure.
 * @todo
 * - properly handle if namespace is introduced by imported content (must add to svgcontent
 * and update all prefixes in the imported node)
 * - properly handle recalculating dimensions, `recalculateDimensions()` doesn't handle
 * arbitrary transform lists, but makes some assumptions about how the transform list
 * was obtained
 */
const createImportSvgString = (svgCanvas, asShapes = false) => (xmlString, preserveDimension, doNotUseExisting, centerOnPage = false) => {
  const { findDefs } = svgCanvas
  const dataStorage = svgCanvas.getDataStorage()
  let ts
  const batchCmd = new BatchCommand(asShapes ? 'Import SVG as shapes' : 'Import Image')
  const previous = asShapes ? [...svgCanvas.getSelectedElements()] : null
  let imported
  try {
    const content = svgCanvas.getSvgContent()
    const cachedImport = doNotUseExisting ? undefined : svgCanvas.getImportIds(xmlString)

    let symbol
    let rootTransform
    if (cachedImport && content.contains(cachedImport.symbol)) {
      symbol = cachedImport.symbol
      // The page may have been resized since the first import.
      ts = importTransform(svgCanvas, symbol)
      cachedImport.xform = ts
    } else {
      // convert string into XML document
      const newDoc = text2xml(xmlString)

      // DOMParser returns a document even for malformed XML. Reject it before
      // allocating IDs or creating a linked instance in the current drawing.
      const root = newDoc.documentElement
      if (root?.localName !== 'svg' || root.namespaceURI !== NS.SVG) return null

      svgCanvas.prepareSvg(newDoc)
      const newContent = newDoc.documentElement
      if (/transform-/i.test(xmlString)) applyTransformOrigins(newContent)

      // import new svg document into our document
      // If DOM3 adoptNode() available, use it. Otherwise fall back to DOM2 importNode()
      const svg = svgCanvas.getDOMDocument().adoptNode
        ? svgCanvas.getDOMDocument().adoptNode(newContent)
        : svgCanvas.getDOMDocument().importNode(newContent, true)

      let groupId
      if (asShapes) {
        const artwork = svgCanvas.getVisElems() + ',switch'
        if (![...svg.children].some(child => child.matches(artwork))) return null
        // A root transform acts outside the viewBox, before the viewport mapping.
        rootTransform = svg.getAttribute('transform')
        svg.removeAttribute('transform')
        // A root clip or mask needs one bounding box for all the artwork.
        // Keep it on the same wrapper that preserves selectors like #logo .accent
        // so the IDs and their references are remapped together.
        const effects = ['clip-path', 'mask'].filter(name => getUrlFromAttr(svg.getAttribute(name))?.startsWith('#'))
        if (effects.length || ((svg.id || svg.hasAttribute('class')) && svg.querySelector('style'))) {
          const scope = svg.ownerDocument.createElementNS(NS.SVG, 'g')
          for (const attr of ['id', 'class', ...effects]) {
            if (svg.hasAttribute(attr)) scope.setAttribute(attr, svg.getAttribute(attr))
            svg.removeAttribute(attr)
          }
          for (const name of effects) {
            const value = svg.style.getPropertyValue(name)
            if (value) scope.style.setProperty(name, value, svg.style.getPropertyPriority(name))
            svg.style.removeProperty(name)
          }
          groupId = scope.id
          while (svg.firstChild) scope.append(svg.firstChild)
          svg.append(scope)
        }
      }
      const rootId = groupId || svg.id
      if (rootId) remapIds(svgCanvas, svg, undefined, rootId, groupId ? 'g' : 'symbol')
      else svgCanvas.uniquifyElems(svg)

      ts = importTransform(svgCanvas, svg)
      symbol = svgCanvas.getDOMDocument().createElementNS(NS.SVG, 'symbol')
      while (svg.firstChild) {
        const first = svg.firstChild
        symbol.append(first)
      }
      const attrs = svg.attributes
      for (const attr of attrs) {
        // Ok for `NamedNodeMap`
        symbol.setAttribute(attr.nodeName, attr.value)
      }
      // The color of the page stays behind, only the artwork is imported
      symbol.style.removeProperty('background-color')
      // The imported root ID has already been remapped in its style sheets.
      if (!symbol.id) symbol.id = svgCanvas.getNextId()

      // A transient symbol must not replace a cached linked import.
      if (!asShapes) svgCanvas.setImportIds(xmlString, { symbol, xform: ts })

      findDefs().append(symbol)
      batchCmd.addSubCommand(new InsertElementCommand(symbol))
    }

    const useEl = svgCanvas.getDOMDocument().createElementNS(NS.SVG, 'use')
    useEl.id = svgCanvas.getNextId()
    svgCanvas.setHref(useEl, '#' + symbol.id)
    ;(
      svgCanvas.getCurrentGroup() ||
      svgCanvas.getCurrentDrawing().getCurrentLayer()
    ).append(useEl)
    batchCmd.addSubCommand(new InsertElementCommand(useEl))
    svgCanvas.clearSelection(false, svgCanvas)

    if (!preserveDimension) {
      useEl.setAttribute('transform', ts)
      svgCanvas.recalculateDimensions(useEl)
    }
    if (rootTransform) {
      useEl.setAttribute('transform', `${useEl.getAttribute('transform') || ''} ${rootTransform}`.trim())
    }
    dataStorage.put(useEl, 'symbol', symbol)
    dataStorage.put(useEl, 'ref', symbol)
    svgCanvas.addToSelection([useEl], undefined, svgCanvas)

    // Center the imported element on the page as part of this same batch, so the
    // whole import stays a single undoable step. Doing the alignment here (instead
    // of committing separate history commands afterwards) ensures a single undo
    // fully removes the imported content; otherwise the <use>/<symbol> would linger
    // in the DOM after undo and reappear when the document is saved.
    if (centerOnPage) {
      const alignVerticalCmd = svgCanvas.alignSelectedElements('m', 'page', false)
      if (alignVerticalCmd) batchCmd.addSubCommand(alignVerticalCmd)
      const alignHorizontalCmd = svgCanvas.alignSelectedElements('c', 'page', false)
      if (alignHorizontalCmd) batchCmd.addSubCommand(alignHorizontalCmd)
    }

    // TODO: Find way to add this in a recalculateDimensions-parsable way
    // if (vb[0] !== 0 || vb[1] !== 0) {
    //   ts = 'translate(' + (-vb[0]) + ',' + (-vb[1]) + ') ' + ts;
    // }
    // Unlink only the outer instance. Keep groups within the artwork intact.
    // A clip on the temporary use would make unlinking commit a separate
    // framed instance. Apply the viewport clip to the converted group instead.
    const viewportClip = asShapes && preserveImportViewport(svgCanvas, useEl, symbol, batchCmd)
    imported = asShapes ? ungroupIntoBatch(svgCanvas, useEl, batchCmd, viewportClip) : useEl
    // The temporary symbol is private to this import. Normal unlinking can
    // leave it behind if the drawing also contains unrelated instances.
    if (asShapes && symbol.parentNode) {
      batchCmd.addSubCommand(new RemoveElementCommand(symbol, symbol.nextSibling, symbol.parentNode))
      symbol.remove()
    }
    if (asShapes && !imported?.length) {
      batchCmd.unapply()
      svgCanvas.selectOnly(previous)
      return null
    }
  } catch (e) {
    if (asShapes && !batchCmd.isEmpty()) {
      batchCmd.unapply()
      svgCanvas.selectOnly(previous)
    }
    error('Error importing SVG string', e, 'svg-exec')
    return null
  }
  svgCanvas.addCommandToHistory(batchCmd)
  svgCanvas.call('changed', [svgCanvas.getSvgContent()])
  if (asShapes) svgCanvas.selectOnly(imported)
  return imported
}

// Scale the displayed viewport to a third of the current page height.
// A viewBox defines the coordinate system inside it, not the rendered size.
const importTransform = (canvas, svg) => {
  const viewBox = svg.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number)
  const dimension = (name, index) => {
    const length = convertToNum(name, svg.getAttribute(name), canvas)
    if (Number.isFinite(length) && length > 0) return length
    const span = viewBox?.[index]
    return Number.isFinite(span) && span > 0 ? span : 100
  }
  const longest = Math.max(dimension('width', 2), dimension('height', 3))
  const height = Number(canvas.getSvgContent().getAttribute('height'))
  const pageHeight = Number.isFinite(height) && height > 0
    ? height
    : (Number(canvas.getCurConfig().dimensions?.[1]) || 100)
  // Keep the transform list in the form recalculateDimensions expects.
  return `translate(0) scale(${pageHeight / 3 / longest}) translate(0)`
}

/**
 * Function to run when image data is found.
 * @callback module:svgcanvas.ImageEmbeddedCallback
 * @param {string|false} result Data URL
 * @returns {void}
 */
/**
 * Converts a given image file to a data URL when possible, then runs a given callback.
 * @function module:svgcanvas.SvgCanvas#embedImage
 * @param {string} src - The path/URL of the image
 * @returns {Promise<string|false>} Resolves to a Data URL (string|false)
 */
const createEmbedImage = canvas => src => {
  const drawing = canvas.getCurrentDrawing()
  // Todo: Remove this Promise in favor of making an async/await `Image.load` utility
  return new Promise((resolve, reject) => {
    // load in the image and once it's loaded, get the dimensions
    const imgI = new Image()
    imgI.addEventListener('load', e => {
      // create a canvas the same size as the raster image
      const cvs = document.createElement('canvas')
      cvs.width = e.currentTarget.width
      cvs.height = e.currentTarget.height
      // load the raster image into the canvas
      cvs.getContext('2d').drawImage(e.currentTarget, 0, 0)
      // retrieve the data: URL
      let data
      try {
        const hint = ';svgedit_url=' + encodeURIComponent(src)
        data = cvs.toDataURL().replace(';base64', hint + ';base64')
      } catch {
        data = false
      }
      canvas.setEncodableImages(src, data, drawing)
      if (canvas.getCurrentDrawing() === drawing) canvas.setGoodImage(src)
      resolve(data)
    })
    imgI.addEventListener('error', e => {
      reject(
        new Error(
          `error loading image: ${e.currentTarget.attributes.src.value}`
        )
      )
    })
    imgI.setAttribute('src', src)
    // Resolve the link before the host page can switch project directories.
    drawing.imageSources.set(src, imgI.src)
  })
}

/**
 * @typedef {PlainObject} module:svgcanvas.IssuesAndCodes
 * @property {string[]} issueCodes The locale-independent code names
 * @property {string[]} issues The localized descriptions
 */

/**
 * Codes only is useful for locale-independent detection.
 * @param {module:svgcanvas.SvgCanvas} svgCanvas - The drawing being exported
 * @returns {module:svgcanvas.IssuesAndCodes}
 */
const getIssues = svgCanvas => {
  // Remove the selected outline before serializing.
  svgCanvas.clearSelection()

  // PNG and PDF use the browser's SVG renderer, which draws dashed lines,
  // blur and embedded HTML. The old CanVG warnings no longer apply.
  if (!('font' in (globalThis.CanvasRenderingContext2D?.prototype ?? {})) &&
    svgCanvas.getSvgContent().querySelector('text')) {
    return { issues: [svgCanvas.getUIStrings().NoText], issueCodes: ['text'] }
  }
  return { issues: [], issueCodes: [] }
}
/**
 * @typedef {PlainObject} module:svgcanvas.ImageedResults
 * @property {string} datauri Contents as a Data URL
 * @property {string} bloburl May be the empty string
 * @property {string} svg The SVG contents as a string
 * @property {string[]} issues The localization messages of `issueCodes`
 * @property {module:svgcanvas.IssueCode[]} issueCodes Rendering issues found with the SVG
 * @property {"PNG"|"JPEG"|"BMP"|"WEBP"|"ICO"} type The chosen image type
 * @property {"image/png"|"image/jpeg"|"image/bmp"|"image/webp"} mimeType The image MIME type
 * @property {Float} quality A decimal between 0 and 1 (for use with JPEG or WEBP)
 * @property {string} WindowName A convenience for passing along a `window.name` to target a window on which the  could be added
 */

/**
 * Utility function to convert all external image links in an SVG element to Base64 data URLs.
 * @param {SVGElement} svgElement - The SVG element to process.
 * @param {module:svgcanvas.SvgCanvas} canvas - Canvas being exported
 * @returns {Promise<void>}
 */
const convertImagesToBase64 = async (svgElement, canvas) => {
  const imageElements = svgElement.querySelectorAll('image')
  await Promise.all(Array.from(imageElements, async img => {
    const href = getHref(img)
    if (!href || /^data:/i.test(href.trim())) return
    // Take the fallback from the same drawing as the export snapshot.
    // The user can replace the drawing while the request is in flight.
    const cached = canvas.getEncodableImages(href)
    try {
      const source = canvas.getCurrentDrawing().imageSources.get(href) ?? href
      const response = await fetch(source)
      if (!response.ok) throw new Error(response.statusText || String(response.status))
      const blob = await response.blob()
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(blob)
      })
      // Fetch returns the whole file. Its fragment selects the view
      // to draw, for example icons.svg#blue or #svgView(viewBox(...)).
      const hash = href.indexOf('#')
      setHref(img, hash < 0 ? data : data + href.slice(hash))
    } catch (err) {
      // Save's cached PNG already contains the selected view.
      if (cached) setHref(img, cached)
      else error('Failed to fetch image', err, 'svg-exec')
    }
  }))
}

// A browser can decode a subpixel SVG as an empty image before drawImage
// gets a chance to scale it. Map the whole page to the backing pixels on
// the copy only. The document and the PDF page keep their exact dimensions.
const sizeExportImage = (canvas, copy, { w, h }) => {
  const width = Math.ceil(w)
  const height = Math.ceil(h)
  if (width !== w || height !== h) {
    const { x, y } = canvas.getPageOrigin()
    copy.setAttribute('width', width)
    copy.setAttribute('height', height)
    copy.setAttribute('viewBox', `${x} ${y} ${w} ${h}`)
    copy.setAttribute('preserveAspectRatio', 'none')
  }
  return { width, height }
}

// The exported image is a document of its own, so it gets its own root ID back.
const restoreRootId = (canvas, copy) => {
  const rootId = canvas.getCurrentDrawing().getOutputRootId()
  if (!rootId) return
  copy.id = rootId
  copy.removeAttribute(rootScopeAttribute)
  for (const style of copy.querySelectorAll('style')) {
    style.textContent = restoreRootSelectors(style.textContent, rootId)
  }
}

const renderExportImage = async (svg, source, render) => {
  const hasHtml = svg.querySelector('foreignObject')
  const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }))
  const image = new Image()
  try {
    image.src = url
    await image.decode()
    if (hasHtml) {
      // Firefox can export directly from a blob, including on hosts that disallow
      // data URLs. Chromium decodes the blob but cannot read its pixels back.
      // Check before drawing to the export canvas, which must remain readable.
      const probe = document.createElement('canvas')
      probe.width = probe.height = 1
      const ctx = probe.getContext('2d')
      ctx.drawImage(image, 0, 0, 1, 1)
      ctx.getImageData(0, 0, 1, 1)
    }
  } catch (err) {
    if (!hasHtml || !['SecurityError', 'EncodingError'].includes(err.name)) throw err
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(source)
    await image.decode()
  } finally {
    URL.revokeObjectURL(url)
  }
  render(image)
}

// Check before creating a canvas. The RGBA pixels, padded BMP rows and
// data URL can all be in memory at once, even with a native BMP encoder.
const bitmapLayout = (width, height) => {
  const stride = Math.ceil(width * 3 / 4) * 4
  const offset = 14 + 40 // BITMAPFILEHEADER and BITMAPINFOHEADER
  const size = offset + stride * height
  if (!(width > 0 && height > 0)) throw new RangeError('Invalid bitmap size')
  if (size > 64 * 1024 * 1024) throw new RangeError('BMP export exceeds 64 MiB. Reduce the image dimensions.')
  return { stride, offset, size }
}

// Canvas falls back to PNG when its encoder does not support BMP. The
// image has already been composited on white, so 24-bit BGR is sufficient.
const bitmapBlob = (ctx, { stride, offset, size }) => {
  const { width, height } = ctx.canvas
  const bytes = new Uint8Array(size)
  const header = new DataView(bytes.buffer)
  header.setUint16(0, 0x424d) // BM
  header.setUint32(2, size, true)
  header.setUint32(10, offset, true)
  header.setUint32(14, 40, true)
  header.setUint32(18, width, true)
  header.setUint32(22, height, true)
  header.setUint16(26, 1, true)
  header.setUint16(28, 24, true)
  header.setUint32(34, stride * height, true)

  // Rows start at the bottom and are padded to a multiple of four bytes.
  const { data } = ctx.getImageData(0, 0, width, height)
  let src = 0
  for (let row = height - 1; row >= 0; row--) {
    let dest = offset + row * stride
    for (let x = 0; x < width; x++) {
      bytes[dest++] = data[src + 2]
      bytes[dest++] = data[src + 1]
      bytes[dest++] = data[src]
      src += 4
    }
  }
  return new Blob([bytes], { type: 'image/bmp' })
}

/**
 * Generates a raster image (PNG, JPEG, etc.) from the SVG content.
 * @param {string} [imgType='PNG'] - The image type to generate.
 * @param {number} [quality=1.0] - The image quality (for JPEG).
 * @param {string} [windowName='Exported Image'] - The window name.
 * @param {Object} [opts={}] - Additional options.
 * @returns {Promise<Object>} Resolves to an object containing export data.
 */
const createRasterExport = svgCanvas => (
  imgType = 'PNG',
  quality = 1.0,
  windowName = 'Exported Image',
  opts = {}
) => {
  return new Promise((resolve, reject) => {
    const type = imgType === 'ICO' ? 'BMP' : imgType
    const mimeType = `image/${type.toLowerCase()}`
    const { issues, issueCodes } = getIssues(svgCanvas)
    const svgClone = copyWithoutDimming(svgCanvas)
    const { width, height } = sizeExportImage(svgCanvas, svgClone, svgCanvas.getResolution())
    restoreRootId(svgCanvas, svgClone)

    convertImagesToBase64(svgClone, svgCanvas)
      .then(() => {
        // Canvas dimensions are whole pixels, even for fractional SVG sizes.
        const bitmap = imgType.toUpperCase() === 'BMP'
          ? bitmapLayout(Math.trunc(width), Math.trunc(height))
          : null
        const svgData = new XMLSerializer().serializeToString(svgClone)
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          reject(new Error('Canvas 2D context not available'))
          return
        }

        canvas.width = width
        canvas.height = height

        return renderExportImage(svgClone, svgData, img => {
          // These formats have no transparency, so empty areas would turn black.
          // Icons can have it, so an ICO request is left alone.
          if (['JPEG', 'BMP'].includes(imgType.toUpperCase())) {
            ctx.fillStyle = '#fff'
            ctx.fillRect(0, 0, canvas.width, canvas.height)
          }
          ctx.drawImage(img, 0, 0, width, height)

          const datauri = bitmap ? null : canvas.toDataURL(mimeType, quality)

          const onExportComplete = (blob, url) => {
            const exportObj = {
              datauri: url,
              bloburl: URL.createObjectURL(blob),
              svg: svgData,
              issues,
              issueCodes,
              type: imgType,
              mimeType,
              quality,
              windowName
            }
            if (!opts.avoidEvent) {
              svgCanvas.call('exported', exportObj)
            }
            resolve(exportObj)
          }

          canvas.toBlob(
            blob => {
              if (!blob) {
                reject(new Error('Failed to encode the exported image'))
                return
              }
              if (!bitmap) {
                onExportComplete(blob, datauri)
                return
              }
              // Both URLs must contain the same bitmap, including on Chromium.
              try {
                if (blob.type !== mimeType) blob = bitmapBlob(ctx, bitmap)
                const reader = new FileReader()
                reader.onerror = () => reject(reader.error)
                reader.onload = () => onExportComplete(blob, reader.result)
                reader.readAsDataURL(blob)
              } catch (err) {
                reject(err)
              }
            },
            mimeType,
            quality
          )
        })
      })
      .catch(reject)
  })
}

/**
 * Exports the SVG content as a PDF.
 * @param {string} [windowName='svg.pdf'] - The window name or file name.
 * @param {string} [outputType='save'|'dataurlstring'] - The output type for jsPDF.
 * @returns {Promise<Object>} Resolves to an object containing PDF export data.
 */
const createExportPDF = svgCanvas => (
  windowName = 'svg.pdf',
  outputType = isChrome() ? 'save' : 'dataurlstring'
) => {
  return new Promise((resolve, reject) => {
    const { issues, issueCodes } = getIssues(svgCanvas)
    const res = svgCanvas.getResolution()
    const docTitle = svgCanvas.getDocumentTitle()
    const orientation = res.w > res.h ? 'landscape' : 'portrait'
    const unit = 'pt'
    const svgElement = copyWithoutDimming(svgCanvas)
    const { width, height } = sizeExportImage(svgCanvas, svgElement, res)
    restoreRootId(svgCanvas, svgElement)

    convertImagesToBase64(svgElement, svgCanvas)
      .then(() => {
        const svgData = new XMLSerializer().serializeToString(svgElement)
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d')
        canvas.width = width
        canvas.height = height

        return renderExportImage(svgElement, svgData, img => {
          ctx.drawImage(img, 0, 0, width, height)

          const imgData = canvas.toDataURL('image/png')
          const doc = new JsPDF({ orientation, unit, format: [res.w, res.h] })

          doc.setProperties({ title: docTitle })
          doc.addImage(imgData, 'PNG', 0, 0, res.w, res.h)

          const obj = { issues, issueCodes, windowName, outputType }

          obj.output = doc.output(
            outputType,
            outputType === 'save' ? windowName : undefined
          )

          svgCanvas.call('exportedPDF', obj)
          resolve(obj)
        })
      })
      .catch(reject)
  })
}
/**
 * Updates ID selectors in an imported style sheet.
 * @function module:svg-exec.renameIdSelectors
 * @param {string} css
 * @param {PlainObject<string, string>} newIds - New ids by their old ones
 * @param {string} [rootId] - Original ID of the imported SVG root
 * @param {string} [rootTag] - Tag replacing the imported root
 * @returns {string}
 */
const renameIdSelectors = (css, newIds, rootId, rootTag) => {
  const rename = selector => {
    // Track the type in each compound selector. Entering :is() or :not()
    // starts a separate selector list, then restores the outer type on exit.
    const types = []
    const parts = selector.split(/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\\.|#(?:[\w-]|[^\0-\x7f]|\\.)+|[()\s>+~,])/g)
    let type
    for (const [index, part] of parts.entries()) {
      if (part === '(') {
        types.push(type)
        type = undefined
      } else if (part === ')') {
        type = types.pop()
      } else if (/^[\s>+~,]$/.test(part)) {
        type = undefined
      } else if (part.startsWith('#')) {
        const original = part.slice(1).replace(/\\(.)/g, '$1')
        if (!newIds[original]) continue
        parts[index] = '#' + newIds[original]
        if (original === rootId && type !== undefined) {
          parts[type] = parts[type].replace(/svg(?=[.:[]|$)/, rootTag)
        }
      } else if ((!index || /^[\s>+~,(]$/.test(parts[index - 1])) && /^(?:[\w*-]*\|)?svg(?=[.:[]|$)/.test(part)) {
        type = index
      }
    }
    return parts.join('')
  }
  // Only what comes right before a brace is a selector. In front of a semicolon,
  // `#fff` is a color, even if an element has that id. Quoted text stays as it is.
  return css.replace(/([^{};]+)(\{?)/g, (match, text, brace) =>
    brace && !text.trimStart().startsWith('@')
      ? rename(text) + brace
      : match
  )
}

/**
 * Ensure each element has a unique ID.
 * @function module:svgcanvas.SvgCanvas#uniquifyElems
 * @param {Element} g - The parent element of the tree to give unique IDs
 * @returns {void}
 */
const createUniquifyElems = canvas => g => remapIds(canvas, g)

export const remapIds = (canvas, g, shouldRemap, rootId, rootTag) => {
  const ids = Object.create(null)
  const urlAttrs = [...canvas.getrefAttrs(), 'style']
  const urlRefs = []
  const idLists = []
  const refElems = [
    'a',
    'filter',
    'image',
    'linearGradient',
    'pattern',
    'radialGradient',
    'symbol',
    'textPath',
    'use'
  ]

  walkTree(g, n => {
    // if it's an element node
    if (n.nodeType === 1) {
      // and the element has an ID
      if (n.id && (!shouldRemap || shouldRemap(n))) {
        // and we haven't tracked this ID yet
        if (!(n.id in ids)) {
          // add this id to our map
          ids[n.id] = { elem: null, hrefs: [] }
        }
        ids[n.id].elem = n
      }

      for (const name of urlAttrs) {
        const attr = n.getAttributeNode(name)
        if (attr?.value.includes('#')) urlRefs.push(attr)
      }

      for (const name of ['aria-labelledby', 'aria-describedby']) {
        const attr = n.getAttributeNode(name)
        if (attr) idLists.push(attr)
      }

      if (n.localName === 'polyline') {
        const connector = n.getAttributeNodeNS(NS.SE, 'connector')
        if (connector) idLists.push(connector)
      }

      const href = canvas.getHref(n)
      if (href?.startsWith('#') && refElems.includes(n.nodeName)) {
        const refid = resolveHrefId(href, g)
        if (refid) {
          if (!(refid in ids)) {
            // add this id to our map
            ids[refid] = { elem: null, hrefs: [] }
          }
          ids[refid].hrefs.push(n)
        }
      }
    }
  })

  // in ids, we now have a map of ids, elements and attributes, let's re-identify
  const newIds = Object.create(null)
  for (const oldid in ids) {
    if (!oldid) {
      continue
    }
    const { elem } = ids[oldid]
    if (elem) {
      const newid = canvas.getNextId()

      // assign element its new id
      elem.id = newid
      newIds[oldid] = newid

      // remap all href attributes
      const hreffers = ids[oldid].hrefs
      let k = hreffers.length
      while (k--) {
        const hreffer = hreffers[k]
        canvas.setHref(hreffer, '#' + newid)
      }
    }
  }

  // A filter can contain several URLs. Replace each once, after all IDs are known.
  const urlIds = { get: id => newIds[getLocalHrefId('#' + id) ?? id] }
  for (const attr of urlRefs) {
    attr.value = remapUrlReferences(attr.value, urlIds)
  }

  for (const label of g.getElementsByTagNameNS(NS.HTML, 'label')) {
    const id = newIds[label.htmlFor]
    if (id) label.htmlFor = id
  }

  // Connector endpoints and ARIA references are lists of IDs. Replace each token once.
  for (const attr of idLists) {
    attr.value = attr.value.replace(idListPattern(attr.name), id => newIds[id] ?? id)
  }

  for (const style of g.getElementsByTagName('style')) {
    const css = renameIdSelectors(style.textContent, newIds, rootId, rootTag)
    style.textContent = remapUrlReferences(css, urlIds)
  }
}

/**
 * Assigns reference data for each use element.
 * @function module:svgcanvas.SvgCanvas#setUseData
 * @param {Element} parent
 * @returns {void}
 */
const createSetUseData = canvas => parent => {
  let elems = parent

  if (parent.tagName !== 'use') {
    // elems = elems.find('use');
    elems = elems.querySelectorAll('use')
  }

  Array.prototype.forEach.call(elems, (el, _) => {
    const dataStorage = canvas.getDataStorage()
    const href = canvas.getHref(el)
    if (!href || !href.startsWith('#')) {
      return
    }
    // Keep the existing raw lookup for browser-dependent references.
    const id = getLocalHrefId(href) ?? href.slice(1)
    const refElem = canvas.getElement(id)
    if (!refElem) {
      return
    }
    dataStorage.put(el, 'ref', refElem)
    if (refElem.tagName === 'symbol' || refElem.tagName === 'svg') {
      dataStorage.put(el, 'symbol', refElem)
      dataStorage.put(el, 'ref', refElem)
    }
  })
}

/**
 * Looks at DOM elements inside the `<defs>` to see if they are referred to,
 * removes them from the DOM if they are not.
 * @function module:svgcanvas.SvgCanvas#removeUnusedDefElems
 * @returns {Integer} The number of elements that were removed
 */
const removeUnusedDefElems = (canvas, svgContent, symbols = canvas.getSvgContent().getElementsByTagNameNS(NS.SVG, 'symbol')) => {
  const defs = svgContent.getElementsByTagNameNS(NS.SVG, 'defs')
  if (!defs || !defs.length) {
    return 0
  }

  const references = new Map()
  for (const symbol of symbols) {
    if (symbol.id && sourceSymbols.has(symbol)) references.set(symbol.id, 'visual')
  }
  const attrs = [...canvas.getrefAttrs(), 'style']
  const containers = new Set()
  const elements = [svgContent, ...svgContent.querySelectorAll('*')]
  const targets = new Map()
  for (const el of elements) {
    if (el.id) targets.set(el.id, el)
  }
  const ids = new Set(targets.keys())
  const local = new Map()
  for (const el of elements) {
    local.clear()
    if (el === svgContent) {
      for (const symbol of symbols) {
        if (symbol.id && sourceSymbols.has(symbol)) local.set(symbol.id, 'visual')
      }
    }
    const href = getHref(el)
    if (href?.startsWith('#')) local.set(resolveHrefId(href, ids), 'visual')
    for (const name of attrs) addUrlReferences(el.getAttribute(name), local)
    if (el.localName === 'style') addUrlReferences(el.textContent, local)
    for (const name of ['aria-labelledby', 'aria-describedby']) {
      addLabelReferences(local, name, el.getAttribute(name))
    }
    for (const [id, kind] of local) {
      references.set(id, kind)
      // Removing the container would also remove the target. A reference
      // inside that same container doesn't require keeping the container.
      let parent = targets.get(id)?.parentElement
      while (parent && parent !== svgContent && !parent.contains(el)) {
        containers.add(parent)
        parent = parent.parentElement
      }
    }
  }
  let numRemoved = 0

  // A nested <svg> can paint as part of a referenced symbol, group or mask.
  const hasReferencedAncestor = elem => {
    let parent = elem.parentElement
    while (parent && parent.localName !== 'defs') {
      if (parent.id && references.has(parent.id)) return true
      parent = parent.parentElement
    }
    return false
  }

  Array.prototype.forEach.call(defs, (def, i) => {
    const defelems = def.querySelectorAll(
      'linearGradient, radialGradient, filter, marker, svg, symbol'
    )
    i = defelems.length
    while (i--) {
      const defelem = defelems[i]
      const { id } = defelem
      if (defelem.localName === 'svg' && hasReferencedAncestor(defelem)) continue
      if (!references.has(id) && !containers.has(defelem)) {
        // We visit children first. A gradient still inside an unused marker
        // or symbol can paint a shape elsewhere in the drawing.
        if (defelem.querySelector('linearGradient, radialGradient')) continue
        // Only live definitions belong in the undo cache.
        if (svgContent === canvas.getSvgContent()) canvas.setRemovedElements(id, defelem)
        defelem.remove()
        numRemoved++
      }
    }
  })

  return numRemoved
}

const gradientCoords = {
  linearGradient: ['x1', 'y1', 'x2', 'y2'],
  radialGradient: ['cx', 'cy', 'r', 'fx', 'fy', 'fr']
}

/**
 * @param {Element} grad - A gradient with `gradientUnits="userSpaceOnUse"`
 * @param {boolean} resolve - Whether to resolve percentages and other units
 * @returns {Object<string, Float>|null} Its coordinates, or null if one of them is not a plain number
 */
const getUserSpaceCoords = (grad, resolve) => {
  const coords = {}
  for (const attr of gradientCoords[grad.localName]) {
    const value = grad.getAttribute(attr)?.trim()
    if (value) {
      coords[attr] = Number(value)
    } else if (attr === 'fx' || attr === 'fy') {
      coords[attr] = coords[attr.replace('f', 'c')]
    } else {
      coords[attr] = ['x1', 'y1', 'y2', 'fr'].includes(attr) ? 0 : NaN
    }
    if (!Number.isFinite(coords[attr]) && resolve) coords[attr] = grad[attr]?.baseVal?.value
    if (!Number.isFinite(coords[attr])) return null
  }
  return coords
}

// These pass their paint on to elements that each have their own bounding box
const isPaintContainer = elem => ['a', 'g', 'svg', 'switch', 'symbol', 'use'].includes(elem.localName)

// Before unlinking, copy a group's inherited paint to shapes that have no closer override.
const setInheritedPaint = (root, refs) => {
  const shapes = 'circle, ellipse, line, path, polygon, polyline, rect, text'
  for (const attr of ['fill', 'stroke']) {
    for (const group of [root, ...root.querySelectorAll(`[${attr}]`)]) {
      if (!isPaintContainer(group)) continue
      const paint = group.getAttribute(attr)
      if (!refs.has(getUrlFromAttr(paint))) continue
      for (const shape of group.querySelectorAll(shapes)) {
        let source = shape
        while (source !== group && !source.style.getPropertyValue(attr) && !source.hasAttribute(attr)) {
          source = source.parentNode
        }
        if (source === group) shape.setAttribute(attr, paint)
      }
    }
  }
}

// Index by effective URL once, regardless of whitespace, quotation marks or fallback paint.
const indexPaintUsers = (content) => {
  const users = new Map()
  for (const user of content.querySelectorAll('[fill], [stroke]')) {
    for (const attr of ['fill', 'stroke']) {
      const ref = getUrlFromAttr(user.getAttribute(attr))
      if (!ref?.startsWith('#')) continue
      if (!users.has(ref)) users.set(ref, new Set())
      users.get(ref).add(user)
    }
  }
  return users
}

// Moving a pattern between defs can change the paint its children inherit.
const movePaintToDefs = (content) => {
  const users = new Map()
  const hasStyles = content.querySelector('style')
  for (const user of [content, ...content.querySelectorAll('*')]) {
    const refs = new Map()
    const href = getHref(user)
    if (href?.startsWith('#')) refs.set(href.slice(1))
    for (const { value } of user.attributes) addUrlReferences(value, refs)
    if (hasStyles) {
      const { fill, stroke } = getComputedStyle(user)
      addUrlReferences(`${fill} ${stroke}`, refs)
    }
    for (const id of refs.keys()) {
      if (!users.has(id)) users.set(id, [])
      users.get(id).push(user)
    }
  }
  let defs
  const move = paint => {
    // Hidden layers can supply paint, but explicitly hidden definitions
    // must not become visible as a side effect of moving them.
    if (paint.closest('defs[display="none"]')) return false
    if (paint.closest('defs') && !paint.closest('g[display="none"]')) return false
    const viewport = paint.parentNode.closest('svg, symbol')
    if (viewport !== content && !users.get(paint.id)?.some(user => !viewport.contains(user))) return false
    if (!defs) {
      defs = content.ownerDocument.createElementNS(NS.SVG, 'defs')
      content.prepend(defs)
    }
    defs.append(paint)
    return true
  }
  let paints = [...content.querySelectorAll('linearGradient, radialGradient, pattern')]
  let count
  do {
    count = paints.length
    paints = paints.filter(paint => !move(paint))
  } while (paints.length < count)
}

// A shared gradient needs a separate bounding-box transform for each distinct
// set of bounds. Keep the source as the template so stops and unrelated users
// (including references from other gradients) keep their original definition.
const convertSharedGradient = (canvas, grad, coords, users, paintRoot, deferred) => {
  const isRadial = grad.localName === 'radialGradient'
  const { x1, y1, x2, y2, cx, cy, r } = coords
  const span = isRadial ? 2 * r : Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1))
  let toUserSpace
  if (span > 0 && Number.isFinite(span)) {
    // Give the fill picker editable coordinates in [0, 1]. Undo this change
    // of units inside the gradient transform, before the source transform.
    // One scale for both axes preserves diagonal gradients' stop lines.
    const x = isRadial ? cx - r : Math.min(x1, x2)
    const y = isRadial ? cy - r : Math.min(y1, y2)
    coords = Object.fromEntries(Object.entries(coords).map(([attr, value]) => [
      attr, (value - (['r', 'fr'].includes(attr) ? 0 : attr.includes('x') ? x : y)) / span
    ]))
    toUserSpace = `translate(${x} ${y}) scale(${span})`
  }
  const snapshots = []
  for (const user of users) {
    // A link or group keeps its transform, so the source still fits what it paints
    if (!paintRoot.contains(user) || isPaintContainer(user)) continue
    try {
      const before = deferred ? user.getScreenCTM() : null
      if (!deferred || before) snapshots.push({ user, before })
    } catch {
      // Some SVG nodes (for example an unresolved use) have no usable geometry.
    }
  }

  const convert = () => {
    const byTransform = new Map()
    for (const { user, before } of snapshots) {
      let mapping
      try {
        const box = utilsGetBBox(user)
        if (!box?.width || !box.height) continue
        mapping = `matrix(${1 / box.width} 0 0 ${1 / box.height} ${-box.x / box.width} ${-box.y / box.height})`
        if (before) {
          // Map the old local coordinates into the shape's final coordinate
          // system. Unlink may have baked a reflection or skew into its geometry.
          const after = user.getScreenCTM()
          if (!after) continue
          const delta = after.inverse().multiply(before)
          const values = [delta.a, delta.b, delta.c, delta.d, delta.e, delta.f]
          if (!values.every(Number.isFinite)) continue
          mapping += ' matrix(' + values.join(' ') + ')'
        }
      } catch {
        // Leave this reference intact rather than aborting an undoable unlink.
        continue
      }

      let derived = byTransform.get(mapping)
      if (!derived) {
        derived = grad.ownerDocument.createElementNS(NS.SVG, grad.localName)
        derived.id = canvas.getNextId()
        canvas.setHref(derived, '#' + grad.id)
        derived.setAttribute('gradientUnits', 'objectBoundingBox')
        for (const [attr, value] of Object.entries(coords)) derived.setAttribute(attr, value)
        // This is a style, so the link does not pass it on
        const colorSpace = grad.getAttribute('color-interpolation')
        if (colorSpace) derived.setAttribute('color-interpolation', colorSpace)
        derived.setAttribute('gradientTransform', [mapping, grad.getAttribute('gradientTransform'), toUserSpace].filter(Boolean).join(' '))
        grad.after(derived)
        byTransform.set(mapping, derived)
      }
      for (const attr of ['fill', 'stroke']) {
        const paint = user.getAttribute(attr)
        if (getUrlFromAttr(paint) === '#' + grad.id) {
          user.setAttribute(attr, paint.replace('#' + grad.id, () => '#' + derived.id))
        }
      }
    }
  }
  if (deferred) deferred.push(convert)
  else convert()
}

// The attribute query below does not see paints supplied by CSS or inherited
// from an ancestor. Index those references once before normalizing a source.
const getIndirectPaintRefs = (canvas, content) => {
  const refs = new Set()
  for (const shape of content.querySelectorAll(canvas.getVisElems())) {
    const style = shape.ownerDocument.defaultView.getComputedStyle(shape)
    for (const attr of ['fill', 'stroke']) {
      const url = canvas.getUrlFromAttr(style.getPropertyValue(attr))
      const hash = url?.lastIndexOf('#') ?? -1
      if (hash < 0) continue
      const ref = url.slice(hash)
      if (getUrlFromAttr(shape.getAttribute(attr)) !== ref) refs.add(ref)
    }
  }
  for (const gradient of content.querySelectorAll('linearGradient, radialGradient')) {
    const href = getHref(gradient)
    if (href) refs.add(href)
  }
  return refs
}

// Hides rounding errors such as 0.19999999999999996
const tidy = value => Number(value.toPrecision(12))

/**
 * Converts the gradient of a single shape. The fill picker edits the
 * coordinates as fractions of the bounding box. On their own, those would
 * stretch the gradient with the box, so a transform makes up for that.
 * @param {Element} grad
 * @param {Object<string, Float>} coords - The coordinates in user space
 * @param {SVGRect} box - The bounding box of the shape
 * @returns {void}
 */
const convertSingleGradient = (grad, coords, box) => {
  const { x1, y1, x2, y2, cx, cy, r, fx, fy, fr } = coords
  const own = transformListToTransform(getTransformList(grad)).matrix
  const toFractions = (x, y) => {
    const point = transformPoint(x, y, own)
    return { x: (point.x - box.x) / box.width, y: (point.y - box.y) / box.height }
  }

  // The new coordinates are the old ones after a scale and rotation by a + bi
  let start, a, b
  let converted
  if (grad.localName === 'radialGradient') {
    start = toFractions(cx, cy)
    a = Math.hypot(own.a, own.b) / Math.max(box.width, box.height)
    b = 0
    converted = {
      cx: start.x,
      cy: start.y,
      r: r * a,
      fx: start.x + (fx - cx) * a,
      fy: start.y + (fy - cy) * a
    }
    if (fr) converted.fr = fr * a
  } else {
    start = toFractions(x1, y1)
    const end = toFractions(x2, y2)
    const [dx, dy, u, v] = [x2 - x1, y2 - y1, end.x - start.x, end.y - start.y]
    const length = dx * dx + dy * dy
    a = (dx * u + dy * v) / length
    b = (dx * v - dy * u) / length
    converted = { x1: start.x, y1: start.y, x2: end.x, y2: end.y }
  }
  for (const [attr, value] of Object.entries(converted)) grad.setAttribute(attr, tidy(value))

  // What is left of the old look after that scale and rotation
  const size = a * a + b * b
  const left = [
    (own.a * a - own.c * b) / box.width,
    (own.b * a - own.d * b) / box.height,
    (own.a * b + own.c * a) / box.width,
    (own.b * b + own.d * a) / box.height
  ].map(value => value / size)
  const isNear = (value, target) => Math.abs(value - target) < 1e-6
  const [sx, ky, kx, sy] = left
  const x = start.x - sx * start.x - kx * start.y
  const y = start.y - ky * start.x - sy * start.y

  if (!left.every(Number.isFinite) || [1, 0, 0, 1].every((value, i) => isNear(left[i], value))) {
    // A removed transform would let the one of the template through
    if (getHref(grad) && grad.hasAttribute('gradientTransform')) {
      grad.setAttribute('gradientTransform', 'translate(0 0)')
    } else {
      grad.removeAttribute('gradientTransform')
    }
  } else if (isNear(ky, 0) && isNear(kx, 0)) {
    // The form that the fill picker writes for an ellipse
    grad.setAttribute('gradientTransform', `translate(${tidy(x)} ${tidy(y)}) scale(${tidy(sx)} ${tidy(sy)})`)
  } else {
    grad.setAttribute('gradientTransform', `matrix(${[sx, ky, kx, sy, x, y].map(tidy).join(' ')})`)
  }
  if (getHref(grad)) {
    grad.setAttribute('gradientUnits', 'objectBoundingBox')
  } else {
    grad.removeAttribute('gradientUnits')
  }
}

/**
 * Converts gradients from userSpaceOnUse to objectBoundingBox.
 * @function module:svgcanvas.SvgCanvas#convertGradients
 * @param {Element} elem - Subtree containing gradient definitions.
 * @param {Element} [paintRoot] - Subtree whose shared paint should be converted; defaults to the drawing.
 * @param {Function[]} [deferred] - Collects shared paint conversions to run after normalizing unlink geometry.
 * @returns {void}
 */
const createConvertGradients = canvas => (elem, paintRoot, deferred) => {
  let indirectPaintRefs
  let elems = elem.querySelectorAll('linearGradient, radialGradient')
  if (!elems.length && isWebkit()) {
    // Bug in webkit prevents regular *Gradient selector search
    elems = Array.prototype.filter.call(elem.querySelectorAll('*'), curThis => {
      return curThis.tagName.includes('Gradient')
    })
  }
  // Resolve templates before changing their units. Some dependents have no
  // measurable shape until a later unlink, when the template may be outside it.
  for (const grad of elems) {
    const inherited = {}
    const seen = new Set([grad])
    let href = getHref(grad)
    while (href?.startsWith('#')) {
      const source = (elem.localName === 'svg' ? elem : elem.ownerSVGElement)?.getElementById(href.slice(1))
      if (!gradientCoords[source?.localName] || seen.has(source)) break
      seen.add(source)
      for (const key of [...gradientCoords[grad.localName], 'gradientTransform', 'gradientUnits']) {
        inherited[key] ??= source.getAttribute(key)
      }
      href = getHref(source)
    }
    if ((grad.getAttribute('gradientUnits') ?? inherited.gradientUnits) !== 'userSpaceOnUse') continue
    for (const [key, value] of Object.entries(inherited)) {
      if (value !== null && !grad.hasAttribute(key)) grad.setAttribute(key, value)
    }
  }
  const svgContent = canvas.getSvgContent()
  const gradients = [...elems].filter(grad => grad.getAttribute('gradientUnits') === 'userSpaceOnUse')
  if (!gradients.length) return
  if (paintRoot) setInheritedPaint(paintRoot, new Set(gradients.map(grad => '#' + grad.id)))
  const usersByRef = indexPaintUsers(svgContent)
  for (const grad of gradients) {
    const matches = usersByRef.get('#' + grad.id)
    if (!matches) continue
    const users = [...matches]
    // Percentages follow the size of the drawing, so keep them until an unlink
    const coords = getUserSpaceCoords(grad, Boolean(paintRoot))
    if (!coords) continue
    // On document load, keep the original normalized endpoints for a single
    // independent paint: the fill picker edits those endpoints directly.
    // An unlink still needs the final bounds after geometry is transformed.
    if (paintRoot || users.length > 1 || isPaintContainer(users[0]) ||
      (indirectPaintRefs ??= getIndirectPaintRefs(canvas, svgContent)).has('#' + grad.id)) {
      convertSharedGradient(canvas, grad, coords, users, paintRoot || svgContent, deferred)
      continue
    }
    let box
    try {
      box = utilsGetBBox(users[0])
    } catch {
      // Some elements (e.g. an unresolved use) have no measurable geometry.
      continue
    }
    // Without a size, there is nothing to take fractions of
    if (box?.width && box.height) convertSingleGradient(grad, coords, box)
  }
}
