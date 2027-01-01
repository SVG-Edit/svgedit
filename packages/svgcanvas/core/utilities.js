/**
 * Miscellaneous utilities.
 * @module utilities
 * @license MIT
 *
 * @copyright 2010 Alexis Deveria, 2010 Jeff Schiller
 */

import { strokeLength } from './stroke-length.js'
import { NS } from './namespaces.js'
import { setUnitAttr, getTypeMap, shortFloat } from './units.js'
import {
  hasMatrixTransform,
  isIdentity,
  transformListToTransform,
  transformBox,
  getTransformList
} from './math.js'
import { getClosest } from '../common/util.js'
import { getTextValue } from './text-lines.js'

// Much faster than running getBBox() every time
const visElems =
  'a,circle,ellipse,foreignObject,g,image,line,path,polygon,polyline,rect,svg,text,tspan,use,clipPath'
const visElemsArr = visElems.split(',')
// const hidElems = 'defs,desc,feGaussianBlur,filter,linearGradient,marker,mask,metadata,pattern,radialGradient,stop,switch,symbol,title,textPath';

let svgCanvas = null
let svgroot_ = null

/**
 * Object with the following keys/values.
 * @typedef {PlainObject} module:utilities.SVGElementJSON
 * @property {string} element - Tag name of the SVG element to create
 * @property {PlainObject<string, string>} attr - Has key-value attributes to assign to the new element.
 *   An `id` should be set so that {@link module:utilities.EditorContext#addSVGElementsFromJson} can later re-identify the element for modification or replacement.
 * @property {boolean} [curStyles=false] - Indicates whether current style attributes should be applied first
 * @property {module:utilities.SVGElementJSON[]} [children] - Data objects to be added recursively as children
 * @property {string} [namespace="http://www.w3.org/2000/svg"] - Indicate a (non-SVG) namespace
 */

/**
 * An object that creates SVG elements for the canvas.
 *
 * @interface module:utilities.EditorContext
 * @property {module:path.pathActions} pathActions
 */
/**
 * @function module:utilities.EditorContext#getSvgContent
 * @returns {SVGSVGElement}
 */
/**
 * Create a new SVG element based on the given object keys/values and add it
 * to the current layer.
 * The element will be run through `cleanupElement` before being returned, or
 * through `cleanupNewElement` if it gets the current style attributes.
 * @function module:utilities.EditorContext#addSVGElementsFromJson
 * @param {module:utilities.SVGElementJSON} data
 * @returns {Element} The new element
 */
/**
 * @function module:utilities.EditorContext#getSelectedElements
 * @returns {Element[]} the array with selected DOM elements
 */
/**
 * @function module:utilities.EditorContext#getDOMDocument
 * @returns {HTMLDocument}
 */
/**
 * @function module:utilities.EditorContext#getDOMContainer
 * @returns {HTMLElement}
 */
/**
 * @function module:utilities.EditorContext#getSvgRoot
 * @returns {SVGSVGElement}
 */
/**
 * @function module:utilities.EditorContext#getBaseUnit
 * @returns {string}
 */
/**
 * @function module:utilities.EditorContext#getSnappingStep
 * @returns {Float|string}
 */

/**
 * @function module:utilities.init
 * @param {module:utilities.EditorContext} canvas
 * @returns {void}
 */
export const init = canvas => {
  svgCanvas = canvas
  svgroot_ = canvas.getSvgRoot()
}

/**
 * Used to prevent the [Billion laughs attack]{@link https://en.wikipedia.org/wiki/Billion_laughs_attack}.
 * @function module:utilities.dropXMLInternalSubset
 * @param {string} str String to be processed
 * @returns {string} The string with entity declarations in the internal subset removed
 * @todo This might be needed in other places `parseFromString` is used even without LGTM flagging
 */
export const dropXMLInternalSubset = str => {
  return str.replace(/(<!DOCTYPE\s+\w*\s*\[).*(\?]>)/, '$1$2')
  // return str.replace(/(?<doctypeOpen><!DOCTYPE\s+\w*\s*\[).*(?<doctypeClose>\?\]>)/, '$<doctypeOpen>$<doctypeClose>');
}

/**
 * Converts characters in a string to XML-friendly entities.
 * @function module:utilities.toXml
 * @example `&` becomes `&amp;`
 * @param {string} str - The string to be converted
 * @returns {string} The converted string
 */
export const toXml = (str) => {
  const xmlEntities = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#x27;' // Note: `&apos;` is XML only
  }

  return str.replace(/[&<>"']/g, (char) => xmlEntities[char])
}

// This code was written by Tyler Akins and has been placed in the
// public domain.  It would be nice if you left this header intact.
// Base64 code from Tyler Akins -- http://rumkin.com

// schiller: Removed string concatenation in favour of Array.join() optimization,
//        also precalculate the size of the array needed.

/**
 * Converts a string to base64.
 * @function module:utilities.encode64
 * @param {string} input
 * @returns {string} Base64 output
 */
export const encode64 = (input) => {
  const encoded = encodeUTF8(input) // convert non-ASCII characters
  return window.btoa(encoded) // Use native if available
}

/**
 * Converts a string from base64.
 * @function module:utilities.decode64
 * @param {string} input Base64-encoded input
 * @returns {string} Decoded output
 */
export const decode64 = (input) => decodeUTF8(window.atob(input))

/**
 * Compute a hashcode from a given string
 * @param {string} word - The string we want to compute the hashcode from
 * @returns {number} Hashcode of the given string
 */
export const hashCode = (word) => {
  if (word.length === 0) return 0

  let hash = 0
  for (let i = 0; i < word.length; i++) {
    const chr = word.charCodeAt(i)
    hash = ((hash << 5) - hash + chr) | 0 // Convert to 32bit integer
  }
  return hash
}

/**
 * @function module:utilities.decodeUTF8
 * @param {string} argString
 * @returns {string}
 */
export const decodeUTF8 = (argString) => decodeURIComponent(escape(argString))

/**
 * @function module:utilities.encodeUTF8
 * @param {string} argString
 * @returns {string}
 */
export const encodeUTF8 = (argString) => unescape(encodeURIComponent(argString))

/**
 * Convert dataURL to object URL.
 * @function module:utilities.dataURLToObjectURL
 * @param {string} dataurl
 * @returns {string} object URL or empty string
 */
export const dataURLToObjectURL = (dataurl) => {
  if (
    typeof Uint8Array === 'undefined' ||
    typeof Blob === 'undefined' ||
    typeof URL === 'undefined' ||
    !URL.createObjectURL
  ) {
    return ''
  }

  const [prefix, suffix] = dataurl.split(',')
  const mimeMatch = prefix?.match(/:(.*?);/)

  if (!mimeMatch?.[1] || !suffix) {
    return ''
  }

  const mime = mimeMatch[1]
  const bstr = atob(suffix)
  const u8arr = new Uint8Array(bstr.length)

  for (let i = 0; i < bstr.length; i++) {
    u8arr[i] = bstr.charCodeAt(i)
  }

  const blob = new Blob([u8arr], { type: mime })
  return URL.createObjectURL(blob)
}

/**
 * Get object URL for a blob object.
 * @function module:utilities.createObjectURL
 * @param {Blob} blob A Blob object or File object
 * @returns {string} object URL or empty string
 */
export const createObjectURL = (blob) => {
  if (!blob || typeof URL === 'undefined' || !URL.createObjectURL) {
    return ''
  }
  return URL.createObjectURL(blob)
}

/**
 * Converts a string to use XML references (for non-ASCII).
 * @function module:utilities.convertToXMLReferences
 * @param {string} input
 * @returns {string} Decimal numeric character references
 */
export const convertToXMLReferences = input => {
  let output = ''
  ;[...input].forEach(ch => {
    const c = ch.codePointAt(0)
    output += c <= 127 ? ch : `&#${c};`
  })
  return output
}

/**
 * Cross-browser compatible method of converting a string to an XML tree.
 * Found this function [here]{@link http://groups.google.com/group/jquery-dev/browse_thread/thread/c6d11387c580a77f}.
 * @function module:utilities.text2xml
 * @param {string} sXML
 * @throws {Error}
 * @returns {XMLDocument}
 */
export const text2xml = (sXML) => {
  let xmlString = sXML

  if (xmlString.includes('<svg:svg')) {
    xmlString = xmlString
      .replace(/<(\/?)svg:/g, '<$1')
      .replace('xmlns:svg', 'xmlns')
  }

  let parser
  try {
    parser = new DOMParser()
    parser.async = false
  } catch (e) {
    throw new Error('XML Parser could not be instantiated')
  }

  try {
    return parser.parseFromString(xmlString, 'text/xml')
  } catch (e) {
    throw new Error(`Error parsing XML string: ${e.message}`)
  }
}

/**
 * @typedef {PlainObject} module:utilities.BBoxObject (like `DOMRect`)
 * @property {Float} x
 * @property {Float} y
 * @property {Float} width
 * @property {Float} height
 */

/**
 * Converts a `SVGRect` into an object.
 * @function module:utilities.bboxToObj
 * @param {SVGRect} bbox - a SVGRect
 * @returns {module:utilities.BBoxObject} An object with properties names x, y, width, height.
 */
export const bboxToObj = ({ x, y, width, height }) => {
  return { x, y, width, height }
}

/**
 * @callback module:utilities.TreeWalker
 * @param {Element} elem - DOM element being traversed
 * @returns {void}
 */

/**
 * Walks the tree and executes the callback on each element in a top-down fashion.
 * @function module:utilities.walkTree
 * @param {Element} elem - DOM element to traverse
 * @param {module:utilities.TreeWalker} cbFn - Callback function to run on each element
 * @returns {void}
 */
export const walkTree = (elem, cbFn) => {
  if (elem?.nodeType === 1) {
    cbFn(elem)
    let i = elem.childNodes.length
    while (i--) {
      walkTree(elem.childNodes.item(i), cbFn)
    }
  }
}

/**
 * Walks the tree and executes the callback on each element in a depth-first fashion.
 * @function module:utilities.walkTreePost
 * @todo Shouldn't this be calling walkTreePost?
 * @param {Element} elem - DOM element to traverse
 * @param {module:utilities.TreeWalker} cbFn - Callback function to run on each element
 * @returns {void}
 */
export const walkTreePost = (elem, cbFn) => {
  if (elem?.nodeType === 1) {
    let i = elem.childNodes.length
    while (i--) {
      walkTree(elem.childNodes.item(i), cbFn)
    }
    cbFn(elem)
  }
}

/**
 * Extracts the URL from the `url(...)` syntax of some attributes.
 * Three variants:
 *  - `<circle fill="url(someFile.svg#foo)" />`
 *  - `<circle fill="url('someFile.svg#foo')" />`
 *  - `<circle fill='url("someFile.svg#foo")' />`
 * @function module:utilities.getUrlFromAttr
 * @param {string} attrVal The attribute value as a string
 * @returns {string|null} String with just the URL, like "someFile.svg#foo"
 */
export const getUrlFromAttr = (attrVal) => {
  attrVal = attrVal?.replace(/^[\t\n\f\r ]+/, '')
  if (attrVal?.slice(0, 4).toLowerCase() !== 'url(') return null

  // CSS permits whitespace around the URL, including before its opening quote.
  const value = attrVal.slice(4).replace(/^[\t\n\f\r ]+/, '')
  const quote = value[0] === '"' || value[0] === "'" ? value[0] : ''
  const end = value.indexOf(quote || ')', quote.length)
  if (end < 0) return null
  return quote ? value.slice(1, end) : value.slice(0, end).replace(/[\t\n\f\r ]+$/, '')
}

/**
 * @function module:utilities.getHref
 * @param {Element} elem
 * @returns {string} The given element's `href` value
 */
export let getHref = (elem) =>
  elem.getAttribute('href') ?? elem.getAttributeNS(NS.XLINK, 'href')

/**
 * Sets the given element's `href` value.
 * @function module:utilities.setHref
 * @param {Element} elem
 * @param {string} val
 * @returns {void}
 */
export let setHref = (elem, val) => {
  elem.setAttribute('href', val)
}

/**
 * Gets an unambiguous local fragment ID, decoding ASCII percent escapes once.
 * Browsers disagree on percent-escaped non-ASCII bytes and some raw
 * URL whitespace; leave these references alone instead of guessing.
 * @param {string|null} href - Effective href
 * @returns {string|null} A local ID, or null for other or ambiguous references
 */
export const getLocalHrefId = (href) => {
  if (!href?.startsWith('#') || /%[89a-f][0-9a-f]/i.test(href)) return null
  if (/[\t\r\n]/.test(href) || href.charCodeAt(href.length - 1) <= 0x20) return null
  return href.slice(1).replace(/%([0-7][0-9a-f])/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
}

/**
 * Resolve a local href before assigning new IDs to a tree.
 * @param {string} href - Local fragment including the leading #
 * @param {Element|Set<string>} root - Original tree or its index of literal IDs
 * @returns {string}
 */
export const resolveHrefId = (href, root) => {
  const local = getLocalHrefId(href)
  if (local !== null) return local
  // Browsers differ on non-ASCII escapes. Prefer an exact ID when both
  // spellings exist, otherwise try the UTF-8 target before renaming it.
  const raw = href.slice(1)
  if (!/%[89a-f][0-9a-f]/i.test(raw)) return raw
  if (root instanceof Set ? root.has(raw) : getElement(raw, root)) return raw
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

/**
 * @function module:utilities.findDefs
 * @returns {SVGDefsElement} The document's `<defs>` element, creating it first if necessary
 */
export const findDefs = (svgElement = svgCanvas.getSvgContent()) => {
  const existingDefs = svgElement.getElementsByTagNameNS(NS.SVG, 'defs')

  if (existingDefs.length > 0) {
    return existingDefs[0]
  }

  const defs = svgElement.ownerDocument.createElementNS(NS.SVG, 'defs')
  const insertTarget = svgElement.firstChild?.nextSibling

  if (insertTarget) {
    svgElement.insertBefore(defs, insertTarget)
  } else {
    svgElement.append(defs)
  }

  return defs
}

// TODO(codedread): Consider moving the next to functions to bbox.js

/**
 * Get correct BBox for a path in Webkit.
 * Converted from code found [here]{@link http://blog.hackers-cafe.net/2009/06/how-to-calculate-bezier-curves-bounding.html}.
 * @function module:utilities.getPathBBox
 * @param {SVGPathElement} path - The path DOM element to get the BBox for
 * @returns {module:utilities.BBoxObject} A BBox-like object
 */
export const getPathBBox = (path) => {
  const seglist = path.pathSegList
  const totalSegments = seglist.numberOfItems

  const bounds = [[], []]
  const start = seglist.getItem(0)
  let P0 = [start.x, start.y]

  const getCalc = (j, P1, P2, P3) => (t) => {
    const oneMinusT = 1 - t
    return (
      oneMinusT ** 3 * P0[j] +
      3 * oneMinusT ** 2 * t * P1[j] +
      3 * oneMinusT * t ** 2 * P2[j] +
      t ** 3 * P3[j]
    )
  }

  for (let i = 0; i < totalSegments; i++) {
    const seg = seglist.getItem(i)

    if (seg.x === undefined) continue

    // Add actual points to limits
    bounds[0].push(P0[0])
    bounds[1].push(P0[1])

    if (seg.x1) {
      const P1 = [seg.x1, seg.y1]
      const P2 = [seg.x2, seg.y2]
      const P3 = [seg.x, seg.y]

      for (let j = 0; j < 2; j++) {
        const calc = getCalc(j, P1, P2, P3)

        const b = 6 * P0[j] - 12 * P1[j] + 6 * P2[j]
        const a = -3 * P0[j] + 9 * P1[j] - 9 * P2[j] + 3 * P3[j]
        const c = 3 * P1[j] - 3 * P0[j]

        if (a === 0) {
          if (b === 0) {
            continue
          }
          const t = -c / b
          if (t > 0 && t < 1) {
            bounds[j].push(calc(t))
          }
          continue
        }
        const b2ac = b ** 2 - 4 * c * a
        if (b2ac < 0) {
          continue
        }
        const t1 = (-b + Math.sqrt(b2ac)) / (2 * a)
        if (t1 > 0 && t1 < 1) {
          bounds[j].push(calc(t1))
        }
        const t2 = (-b - Math.sqrt(b2ac)) / (2 * a)
        if (t2 > 0 && t2 < 1) {
          bounds[j].push(calc(t2))
        }
      }
      P0 = P3
    } else {
      bounds[0].push(seg.x)
      bounds[1].push(seg.y)
    }
  }

  const x = Math.min(...bounds[0])
  const y = Math.min(...bounds[1])

  return {
    x,
    y,
    width: Math.max(...bounds[0]) - x,
    height: Math.max(...bounds[1]) - y
  }
}

/**
 * Get the given/selected element's bounding box object, convert it to be more
 * usable when necessary.
 * @function module:utilities.getBBox
 * @param {Element} elem - Optional DOM element to get the BBox for
 * @returns {module:utilities.BBoxObject|null} Bounding box object
 */
export const getBBox = (elem) => {
  const selected = elem ?? svgCanvas.getSelectedElements()[0]
  if (elem.nodeType !== 1) return null

  const elname = selected.nodeName

  let ret = null
  switch (elname) {
    case 'text':
      if (!/\S/.test(selected.textContent) && !getTextValue(selected)) {
        const lines = [...selected.childNodes]
        selected.textContent = 'a' // Some character needed for the selector to use.
        ret = selected.getBBox()
        selected.replaceChildren(...lines)
      } else if (selected.getBBox) {
        ret = selected.getBBox()
      }
      break
    case 'path':
    case 'g':
    case 'switch':
    case 'a':
      if (selected.getBBox) {
        ret = selected.getBBox()
      }
      break
    default:
      if (elname === 'use') {
        ret = selected.getBBox() // , true);
      } else if (visElemsArr.includes(elname)) {
        if (selected) {
          try {
            ret = selected.getBBox()
          } catch (err) {
            // tspan (and textPath apparently) have no `getBBox` in Firefox: https://bugzilla.mozilla.org/show_bug.cgi?id=937268
            // Re: Chrome returning bbox for containing text element, see: https://bugs.chromium.org/p/chromium/issues/detail?id=349835
            const extent = selected.getExtentOfChar(0) // pos+dimensions of the first glyph
            const width = selected.getComputedTextLength() // width of the tspan
            ret = {
              x: extent.x,
              y: extent.y,
              width,
              height: extent.height
            }
          }
        } else {
          // Check if element is child of a foreignObject
          const fo = getClosest(selected.parentNode, 'foreignObject')
          if (fo.length && fo[0].getBBox) {
            ret = fo[0].getBBox()
          }
        }
      }
  }
  if (ret) {
    // JSDOM lacks SVG geometry; fall back to simple attribute-based bbox when native values are empty.
    if (ret.width === 0 && ret.height === 0) {
      const tag = elname.toLowerCase()
      const num = (name, fallback = 0) =>
        Number.parseFloat(selected.getAttribute(name) ?? fallback)
      const fromAttrs = (() => {
        switch (tag) {
          case 'path': {
            const d = selected.getAttribute('d') || ''
            const nums = (d.match(/-?\d*\.?\d+/g) || []).map(Number).filter(n => !Number.isNaN(n))
            if (nums.length >= 2) {
              const xs = nums.filter((_, i) => i % 2 === 0)
              const ys = nums.filter((_, i) => i % 2 === 1)
              return {
                x: Math.min(...xs),
                y: Math.min(...ys),
                width: Math.max(...xs) - Math.min(...xs),
                height: Math.max(...ys) - Math.min(...ys)
              }
            }
            break
          }
          case 'rect':
            return { x: num('x'), y: num('y'), width: num('width'), height: num('height') }
          case 'line': {
            const x1 = num('x1'); const x2 = num('x2'); const y1 = num('y1'); const y2 = num('y2')
            return { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) }
          }
          case 'g': {
            const boxes = Array.from(selected.children || [])
              .map(child => getBBox(child))
              .filter(Boolean)
            if (boxes.length) {
              const minX = Math.min(...boxes.map(b => b.x))
              const minY = Math.min(...boxes.map(b => b.y))
              const maxX = Math.max(...boxes.map(b => b.x + b.width))
              const maxY = Math.max(...boxes.map(b => b.y + b.height))
              return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
            }
            break
          }
          default:
            break
        }
      })()
      if (fromAttrs) {
        ret = fromAttrs
      }
    }
    ret = bboxToObj(ret)
  }

  // get the bounding box from the DOM (which is in that element's coordinate system)
  return ret
}

/**
 * @typedef {GenericArray} module:utilities.PathSegmentArray
 * @property {Integer} length 2
 * @property {"M"|"L"|"C"|"Z"} 0
 * @property {Float[]} 1
 */

/**
 * Create a path 'd' attribute from path segments.
 * Each segment is an array of the form: `[singleChar, [x,y, x,y, ...]]`
 * @function module:utilities.getPathDFromSegments
 * @param {module:utilities.PathSegmentArray[]} pathSegments - An array of path segments to be converted
 * @returns {string} The converted path d attribute.
 */
export const getPathDFromSegments = (pathSegments) => {
  return pathSegments.map(([command, points]) => {
    const coords = []
    for (let i = 0; i < points.length; i += 2) {
      coords.push(`${points[i]},${points[i + 1]}`)
    }
    return command + coords.join(' ')
  }).join(' ')
}

/**
 * Browsers disagree on where the outline of a `rect` with an `rx` and an `ry` of 0 starts.
 * @param {SVGRectElement} rect
 * @param {Float} x - The left side of the rect
 * @param {Float} rx
 * @returns {boolean} Whether it starts `rx` after the first corner instead of at the corner
 */
const startsAfterCorner = (rect, x, rx) => {
  try {
    return rect.getPointAtLength(0).x > x + rx / 2
  } catch {
    return false // It has no outline, for example because its height is 0
  }
}

/**
 * @param {SVGElement} elem
 * @param {string} attr - Name of a length attribute, such as `cx`
 * @returns {Float} The length in user units, 0 when the attribute is missing
 */
const getLength = (elem, attr) => {
  const value = elem.getAttribute(attr) ?? 0
  // Let the browser convert units and percentages
  return isNaN(value) ? elem[attr].baseVal.value : Number(value)
}

/**
 * A missing radius takes the value of the other one.
 * @param {SVGEllipseElement|SVGRectElement} elem
 * @returns {Float[]} The horizontal and the vertical radius
 */
const getRadii = (elem) => {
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
    return elem.hasAttribute(name) ? getLength(elem, name) : null
  }
  const rx = radius('rx')
  const ry = radius('ry')
  return [rx ?? ry ?? 0, ry ?? rx ?? 0]
}

/**
 * Make a path 'd' attribute from a simple SVG element shape.
 * @function module:utilities.getPathDFromElement
 * @param {Element} elem - The element to be converted
 * @returns {string|undefined} The path d attribute or `undefined` if the element type is unknown.
 */
export const getPathDFromElement = (elem) => {
  // Possibly the cubed root of 6, but 1.81 works best
  let num = 1.81
  let d
  let rx
  let ry
  switch (elem.tagName) {
    case 'ellipse':
    case 'circle': {
      const cx = getLength(elem, 'cx')
      const cy = getLength(elem, 'cy')
      if (elem.tagName === 'circle' && elem.hasAttribute('r')) {
        ry = getLength(elem, 'r')
        rx = ry
      } else {
        [rx, ry] = getRadii(elem)
      }
      // Dashes start where the outline starts: on the right, going clockwise
      d = getPathDFromSegments([
        ['M', [cx + rx, cy]],
        ['C', [cx + rx, cy + ry / num, cx + rx / num, cy + ry, cx, cy + ry]],
        ['C', [cx - rx / num, cy + ry, cx - rx, cy + ry / num, cx - rx, cy]],
        ['C', [cx - rx, cy - ry / num, cx - rx / num, cy - ry, cx, cy - ry]],
        ['C', [cx + rx / num, cy - ry, cx + rx, cy - ry / num, cx + rx, cy]],
        ['Z', []]
      ])
      break
    }
    case 'path':
      d = elem.getAttribute('d')
      break
    case 'line': {
      const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map(attr => getLength(elem, attr))
      d = `M${x1},${y1}L${x2},${y2}`
      break
    }
    case 'polyline':
      d = `M${elem.getAttribute('points')}`
      break
    case 'polygon':
      d = `M${elem.getAttribute('points')} Z`
      break
    case 'rect': {
      const b = elem.getBBox()
      const { x, y } = b
      const w = b.width
      const h = b.height
      // Neither radius exceeds half the side
      const radii = getRadii(elem)
      rx = Math.min(radii[0], w / 2)
      ry = Math.min(radii[1], h / 2)
      num = 4 - num // Why? Because!
      const startX = rx && !ry && startsAfterCorner(elem, x, rx) ? x + rx : x

      d =
        !rx || !ry // Square corners, also when only one radius is set to 0
          ? getPathDFromSegments([
            ['M', [startX, y]],
            ['L', [x + w, y]],
            ['L', [x + w, y + h]],
            ['L', [x, y + h]],
            ['L', [x, y]],
            ['Z', []]
          ])
          : getPathDFromSegments([
            // The outline of a rounded rectangle starts after its first corner
            ['M', [x + rx, y]],
            ['L', [x + w - rx, y]],
            ['C', [x + w - rx / num, y, x + w, y + ry / num, x + w, y + ry]],
            ['L', [x + w, y + h - ry]],
            [
              'C',
              [
                x + w,
                y + h - ry / num,
                x + w - rx / num,
                y + h,
                x + w - rx,
                y + h
              ]
            ],
            ['L', [x + rx, y + h]],
            ['C', [x + rx / num, y + h, x, y + h - ry / num, x, y + h - ry]],
            ['L', [x, y + ry]],
            ['C', [x, y + ry / num, x + rx / num, y, x + rx, y]],
            ['Z', []]
          ])
      break
    }
    default:
      break
  }

  return d
}

/**
 * Get a set of attributes from an element that is useful for convertToPath.
 * @function module:utilities.getExtraAttributesForConvertToPath
 * @param {Element} elem - The element to be probed
 * @returns {PlainObject<string, string>} The style, marker and reference attributes that the element has.
 */
export const getExtraAttributesForConvertToPath = (elem) => {
  // TODO: make this list global so that we can properly maintain it
  // TODO: what about @transform, etc?
  const attributeNames = [
    'class', 'style', 'color', 'opacity', 'filter', 'mask', 'clip-path', 'clip-rule',
    'fill', 'fill-opacity', 'fill-rule',
    'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-dashoffset', 'pathLength',
    'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit',
    'marker-start', 'marker-end', 'marker-mid',
    'paint-order', 'vector-effect', 'shape-rendering'
  ]

  return attributeNames.reduce((attrs, name) => {
    const value = elem.getAttribute(name)
    if (value) attrs[name] = value
    return attrs
  }, {})
}

/**
 * Get the BBox of an element-as-path.
 * @function module:utilities.getBBoxOfElementAsPath
 * @param {Element} elem - The DOM element to be probed
 * @param {module:utilities.EditorContext#addSVGElementsFromJson} addSVGElementsFromJson - Function to add the path element to the current layer. See canvas.addSVGElementsFromJson
 * @param {module:path.pathActions} pathActions - If a transform exists, `pathActions.resetOrientation()` is used. See: canvas.pathActions.
 * @param {DOMMatrix} [matrix] - Combined transform when measuring in page coordinates.
 * @returns {DOMRect|false} The resulting path's bounding box object.
 */
export const getBBoxOfElementAsPath = (
  elem,
  addSVGElementsFromJson,
  pathActions,
  matrix
) => {
  // Without its paint, because resetOrientation() adds a copy of a gradient to the drawing
  const { fill, stroke, ...attr } = getExtraAttributesForConvertToPath(elem)
  const path = addSVGElementsFromJson({ element: 'path', attr })

  const eltrans = matrix ? matrix.toString() : elem.getAttribute('transform')
  if (eltrans) {
    path.setAttribute('transform', eltrans)
  }

  const { parentNode } = elem
  elem.nextSibling ? elem.before(path) : parentNode.append(path)

  const d = getPathDFromElement(elem)
  if (d) {
    path.setAttribute('d', d)
  } else {
    path.remove()
  }

  // Get the correct BBox of the new path, then discard it
  pathActions.resetOrientation(path, false)
  let bb = false
  try {
    bb = path.getBBox()
  } catch (e) {
    // Firefox fails
  }
  if (bb && bb.width === 0 && bb.height === 0) {
    const dAttr = path.getAttribute('d') || ''
    const nums = (dAttr.match(/-?\d*\.?\d+/g) || []).map(Number).filter(n => !Number.isNaN(n))
    if (nums.length >= 2) {
      const xs = nums.filter((_, i) => i % 2 === 0)
      const ys = nums.filter((_, i) => i % 2 === 1)
      bb = {
        x: Math.min(...xs),
        y: Math.min(...ys),
        width: Math.max(...xs) - Math.min(...xs),
        height: Math.max(...ys) - Math.min(...ys)
      }
    }
  }
  path.remove()
  return bb
}

const pathPaintProperties = [
  'color', 'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity',
  'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset',
  'opacity', 'paint-order', 'vector-effect', 'marker-start', 'marker-mid', 'marker-end',
  'clip-path', 'mask', 'filter', 'visibility', 'display', 'mix-blend-mode'
]

// An element selector such as rect.badge stops matching once the same
// artwork is a path. Compare the actual paint outside the wireframe view.
const pathPaint = elem => {
  const wireframe = elem.closest('#workarea.wireframe')
  wireframe?.classList.remove('wireframe')
  try {
    const style = getComputedStyle(elem)
    return pathPaintProperties.map(name => [name, style.getPropertyValue(name)])
  } finally {
    wireframe?.classList.add('wireframe')
  }
}

/**
 * Convert selected element to a path.
 * @function module:utilities.convertToPath
 * @param {Element} elem - The DOM element to be converted
 * @param {module:utilities.SVGElementJSON} attrs - Apply attributes to new path. see canvas.convertToPath
 * @param {module:utilities.EditorContext#addSVGElementsFromJson} addSVGElementsFromJson - Function to add the path element to the current layer. See canvas.addSVGElementsFromJson
 * @param {module:path.pathActions} pathActions - If a transform exists, pathActions.resetOrientation() is used. See: canvas.pathActions.
 * @param {module:draw.DrawCanvasInit#clearSelection|module:path.EditorContext#clearSelection} clearSelection - see [canvas.clearSelection]{@link module:svgcanvas.SvgCanvas#clearSelection}
 * @param {module:path.EditorContext#addToSelection} addToSelection - see [canvas.addToSelection]{@link module:svgcanvas.SvgCanvas#addToSelection}
 * @param {module:history} hstry - see history module
 * @param {module:path.EditorContext#addCommandToHistory|module:draw.DrawCanvasInit#addCommandToHistory} addCommandToHistory - see [canvas.addCommandToHistory]{@link module:svgcanvas~addCommandToHistory}
 * @returns {SVGPathElement|null} The converted path element or null if the DOM element was not recognized.
 */
export const convertToPath = (elem, attrs, svgCanvas) => {
  const batchCmd = new svgCanvas.history.BatchCommand('Convert element to Path')
  const paint = elem.ownerSVGElement?.querySelector('style') && pathPaint(elem)

  const path = svgCanvas.addSVGElementsFromJson({
    element: 'path',
    attr: attrs
  })
  // Any attribute on the element not covered by the passed-in attributes.
  assignAttributes(path, getExtraAttributesForConvertToPath(elem))

  const eltrans = elem.getAttribute('transform')
  if (eltrans) {
    path.setAttribute('transform', eltrans)
  }

  const { id } = elem
  const { parentNode } = elem
  if (elem.nextSibling) {
    elem.before(path)
  } else {
    parentNode.append(path)
  }

  const d = getPathDFromElement(elem)
  if (d) {
    path.setAttribute('d', d)
    if (elem.localName === 'polygon') {
      // A closing line gives the first corner a node, but would also add a middle marker.
      const marker = getComputedStyle(elem).markerMid
      if (!marker || marker === 'none') svgCanvas.pathActions.fixEnd(path)
    }
    path.append(...[...elem.childNodes].map(child => child.cloneNode(true)))

    // Replace the current element with the converted one

    // Reorient if it has a matrix
    if (eltrans) {
      const tlist = getTransformList(path)
      if (hasMatrixTransform(tlist)) {
        svgCanvas.pathActions.resetOrientation(path)
      }
    }

    const { nextSibling } = elem
    batchCmd.addSubCommand(
      new svgCanvas.history.RemoveElementCommand(
        elem,
        nextSibling,
        elem.parentNode
      )
    )
    svgCanvas.clearSelection()
    elem.remove() // We need to remove this element otherwise the nextSibling of 'path' won't be null and an exception will be thrown after subsequent undo and redos.

    batchCmd.addSubCommand(new svgCanvas.history.InsertElementCommand(path))
    path.setAttribute('id', id)
    // Only the temporary path should be hidden. Restore the shape's own
    // visibility and accessible name, including links to its title and desc.
    path.removeAttribute('visibility')
    for (const { name, value, namespaceURI } of elem.attributes) {
      if (name.startsWith('aria-') || ['role', 'lang', 'xml:lang', 'visibility', 'display'].includes(name)) {
        path.setAttributeNS(namespaceURI, name, value)
      }
    }
    if (paint) {
      const current = new Map(pathPaint(path))
      const changes = paint.filter(([name, value]) => value && current.get(name) !== value)
      // The palette and width field edit presentation attributes. Avoid masking
      // edits with inline paint unless a surviving rule overrides the attribute.
      const editable = changes.filter(([name]) => ['fill', 'stroke', 'stroke-width'].includes(name))
      for (const [name, value] of editable) path.setAttribute(name, value)
      const painted = editable.length ? new Map(pathPaint(path)) : current
      const overrides = changes.filter(([name, value]) => painted.get(name) !== value)
      for (const [name, value] of overrides) path.style.setProperty(name, value)
      if (overrides.length) {
        // Escalate only properties that a path-specific !important rule overrides.
        const applied = new Map(pathPaint(path))
        for (const [name, value] of overrides) {
          if (applied.get(name) !== value) path.style.setProperty(name, value, 'important')
        }
      }
    }
    svgCanvas.addToSelection([path], true)

    svgCanvas.addCommandToHistory(batchCmd)

    return path
  }
  // the elem.tagName was not recognized, so no "d" attribute. Remove it, so we've haven't changed anything.
  path.remove()
  return null
}

// Their own numbers are fractions of a bounding box, unless they say otherwise
const boxUnits = {
  linearGradient: 'gradientUnits',
  radialGradient: 'gradientUnits',
  pattern: 'patternUnits',
  mask: 'maskUnits',
  filter: 'filterUnits'
}
// And these can use such fractions for their contents
const boxContents = 'clipPath[clipPathUnits="objectBoundingBox"], mask[maskContentUnits="objectBoundingBox"], ' +
  'pattern[patternContentUnits="objectBoundingBox"], filter[primitiveUnits="objectBoundingBox"]'
const FRACTION_DIGITS = 6

/**
 * A step of 0.01 is small for a coordinate, but it is 6 pixels for a fraction of a box of 600 pixels.
 * @function module:utilities.getElementDigits
 * @param {Element} elem
 * @param {Integer} digits - The number of decimals that coordinates get
 * @returns {Integer} The number of decimals that the numbers of `elem` need
 */
export const getElementDigits = (elem, digits) => {
  const units = boxUnits[elem.localName]
  const hasFractions = units ? elem.getAttribute(units) !== 'userSpaceOnUse' : elem.closest(boxContents)
  return hasFractions ? Math.max(digits, FRACTION_DIGITS) : digits
}

/**
 * Get bounding box that includes any transforms.
 * @function module:utilities.getBBoxWithTransform
 * @param {Element} elem - The DOM element to be converted
 * @param {module:utilities.EditorContext#addSVGElementsFromJson} addSVGElementsFromJson - Function to add the path element to the current layer. See canvas.addSVGElementsFromJson
 * @param {module:path.pathActions} pathActions - If a transform exists, pathActions.resetOrientation() is used. See: canvas.pathActions.
 * @param {Float} [zoom] - Include fixed child outlines at this zoom
 * @returns {module:utilities.BBoxObject|module:math.TransformedBox|DOMRect|null} A single bounding box object
 */
export const getBBoxWithTransform = (
  elem,
  addSVGElementsFromJson,
  pathActions,
  zoom
) => {
  // TODO: Fix issue with rotated groups. Currently they work
  // fine in FF, but not in other browsers (same problem mentioned
  // in Issue 339 comment #2).

  let bb = getBBox(elem)
  if (!bb) return null

  const tlist = getTransformList(elem)
  const { matrix } = transformListToTransform(tlist)
  const hasTransform = !isIdentity(matrix)
  if (zoom && elem.localName === 'g') bb = groupStrokeBounds(elem, bb, matrix, zoom)

  if (hasTransform) {
    let goodBb = false
    // A transformed box is tight only when each output coordinate depends
    // on a single input axis. A skew mixes axes just like an oblique rotation.
    if (matrix.a * matrix.c || matrix.b * matrix.d) {
      // Get the BBox from the raw path for these elements
      const elemNames = ['ellipse', 'circle', 'path', 'line', 'polyline', 'polygon']
      if (elemNames.includes(elem.tagName)) {
        const pathBox = getBBoxOfElementAsPath(
          elem,
          addSVGElementsFromJson,
          pathActions
        )
        if (pathBox && !(pathBox.width === 0 && pathBox.height === 0)) {
          goodBb = pathBox
          bb = pathBox
        }
      } else if (elem.tagName === 'rect') {
        // Look for radius
        const [rx, ry] = getRadii(elem)
        if (rx && ry) {
          const roundedRectBox = getBBoxOfElementAsPath(
            elem,
            addSVGElementsFromJson,
            pathActions
          )
          if (roundedRectBox && !(roundedRectBox.width === 0 && roundedRectBox.height === 0)) {
            goodBb = roundedRectBox
            bb = roundedRectBox
          }
        }
      }
    }

    if (!goodBb) {
      bb = transformBox(bb.x, bb.y, bb.width, bb.height, matrix).aabox
    }
  }
  return bb
}

const noStroke = ['image', 'foreignObject', 'title', 'desc', 'metadata', 'defs']

/**
 * The width of the outline that an element is drawn with. A group doesn't draw its
 * stroke itself, so it counts only as far as its shapes use it.
 * @param {Element} elem
 * @returns {Float}
 */
const getStrokeWidth = (elem) => {
  // The browser knows a stroke that comes from a group, and the default width
  const style = window.getComputedStyle(elem)
  const width = style.getPropertyValue('stroke-width')
  const sw = strokeLength(elem, width)
  const hasStroke = !['', 'none'].includes(style.getPropertyValue('stroke')) && !noStroke.includes(elem.tagName)
  if (!sw || !hasStroke) return 0
  if (!['g', 'a', 'svg'].includes(elem.tagName)) return sw
  return Math.min(sw, Math.max(0, ...Array.from(elem.children, getStrokeWidth)))
}

/**
 * How far the outline of an element reaches past its shape. A transform scales
 * the outline too.
 * @function module:utilities.getStrokeOffset
 * @param {Element} elem
 * @param {SVGMatrix} [matrix] - The transform the element is drawn with. Its own by default
 * @returns {{x: Float, y: Float}}
 * @todo This is problematic with large stroke-width and, for example, a single
 * horizontal line. The calculated BBox extends way beyond left and right sides.
 */
export const getStrokeOffset = (elem, matrix = transformListToTransform(getTransformList(elem)).matrix) => {
  const sw = getStrokeWidth(elem)
  if (!sw) return { x: 0, y: 0 }
  const { a, b, c, d } = matrix
  return { x: sw / 2 * Math.hypot(a, c), y: sw / 2 * Math.hypot(b, d) }
}

// Only the computed style accounts for both stylesheet and inline overrides.
const fixedStrokeRadius = elem => {
  const style = getComputedStyle(elem)
  if (style.vectorEffect !== 'non-scaling-stroke' || style.stroke === 'none') return 0
  return strokeLength(elem, style.strokeWidth) / 2 || 0
}

/**
 * Include fixed-width strokes at the edges of a group. Child geometry is
 * measured in the group's coordinates, so only the radius needs the inverse
 * scale of the group and the zoom.
 * @param {SVGGElement} group
 * @param {DOMRect} box
 * @param {SVGMatrix} matrix
 * @param {Float} zoom
 * @returns {object}
 */
export const groupStrokeBounds = (group, box, matrix, zoom) => {
  const scaleX = Math.hypot(matrix.a, matrix.b) * zoom
  const scaleY = Math.hypot(matrix.c, matrix.d) * zoom
  if (!scaleX || !scaleY || !Number.isFinite(zoom)) return box
  let { x, y } = box
  let right = x + box.width
  let bottom = y + box.height
  let inverse
  for (const child of group.querySelectorAll('rect, circle, ellipse, line, path, polygon, polyline, text')) {
    const radius = fixedStrokeRadius(child)
    if (!radius || child.closest('defs, symbol, clipPath, mask, marker, pattern') || !child.getClientRects().length) continue
    if (!inverse) {
      const screen = group.getScreenCTM()
      if (!screen || screen.a * screen.d === screen.b * screen.c) return box
      inverse = screen.inverse()
    }
    const local = inverse.multiply(child.getScreenCTM())
    const bb = child.getBBox()
    const bounds = transformBox(bb.x, bb.y, bb.width, bb.height, local).aabox
    x = Math.min(x, bounds.x - radius / scaleX)
    y = Math.min(y, bounds.y - radius / scaleY)
    right = Math.max(right, bounds.x + bounds.width + radius / scaleX)
    bottom = Math.max(bottom, bounds.y + bounds.height + radius / scaleY)
  }
  return { x, y, width: right - x, height: bottom - y }
}

/**
 * Measure an outline in drawing units at the current zoom. A non-scaling
 * stroke is painted in screen pixels, independent of the shape's transform.
 * @param {Element} elem
 * @param {Float} zoom
 * @param {SVGMatrix} [matrix]
 * @returns {{x: Float, y: Float}}
 */
export const getStrokeOffsetAtZoom = (elem, zoom, matrix) => {
  const radius = fixedStrokeRadius(elem)
  if (radius) return { x: radius / zoom, y: radius / zoom }
  return getStrokeOffset(elem, matrix)
}

/**
 * @typedef {PlainObject} BBox
 * @property {Integer} x The x value
 * @property {Integer} y The y value
 * @property {Float} width
 * @property {Float} height
 */

/**
 * Get the bounding box for one or more stroked and/or transformed elements.
 * @function module:utilities.getStrokedBBox
 * @param {Element[]} elems - Array with DOM elements to check
 * @param {module:utilities.EditorContext#addSVGElementsFromJson} addSVGElementsFromJson - Function to add the path element to the current layer. See canvas.addSVGElementsFromJson
 * @param {module:path.pathActions} pathActions - If a transform exists, pathActions.resetOrientation() is used. See: canvas.pathActions.
 * @param {Integer} [digits] - Rounding precision of the drawing
 * @param {Float} [zoom] - Screen pixels per drawing unit
 * @returns {module:utilities.BBoxObject|module:math.TransformedBox|DOMRect} A single bounding box object
 */
export const getStrokedBBox = (elems, addSVGElementsFromJson, pathActions, digits, zoom = 1) => {
  if (!elems || !elems.length) {
    return false
  }

  // A layer's bounds already include the strokes on its visible children.
  const isLayer = elem => elem.parentNode === elem.ownerSVGElement && elem.matches?.('g.layer') && typeof elem.getScreenCTM === 'function'
  const measure = elem => isLayer(elem) ? getPageBounds(elem, zoom, screenToPage(elem), pathActions) : getBBoxWithTransform(elem, addSVGElementsFromJson, pathActions, zoom)
  const padding = elem => isLayer(elem) ? { x: 0, y: 0 } : getStrokeOffsetAtZoom(elem, zoom)
  let fullBb
  elems.forEach(elem => {
    if (fullBb) {
      return
    }
    if (!elem.parentNode) {
      return
    }
    fullBb = measure(elem)
  })

  // This shouldn't ever happen...
  if (!fullBb) {
    return null
  }

  // fullBb doesn't include the stoke, so this does no good!
  // if (elems.length == 1) return fullBb;

  let maxX = fullBb.x + fullBb.width
  let maxY = fullBb.y + fullBb.height
  let minX = fullBb.x
  let minY = fullBb.y

  // If only one elem, don't call the potentially slow getBBoxWithTransform method again.
  if (elems.length === 1) {
    const offset = padding(elems[0])
    minX -= offset.x
    minY -= offset.y
    maxX += offset.x
    maxY += offset.y
  } else {
    elems.forEach(elem => {
      const curBb = measure(elem)
      if (curBb) {
        const offset = padding(elem)
        minX = Math.min(minX, curBb.x - offset.x)
        minY = Math.min(minY, curBb.y - offset.y)
        // TODO: The old code had this test for max, but not min. I suspect this test should be for both min and max
        if (elem.nodeType === 1) {
          maxX = Math.max(maxX, curBb.x + curBb.width + offset.x)
          maxY = Math.max(maxY, curBb.y + curBb.height + offset.y)
        }
      }
    })
  }

  fullBb.x = shortFloat(minX, digits)
  fullBb.y = shortFloat(minY, digits)
  fullBb.width = shortFloat(maxX - minX, digits)
  fullBb.height = shortFloat(maxY - minY, digits)
  return fullBb
}

// Visibility can be overridden by a child. Display cannot.
const artworkStyle = element => {
  if (!element.getBBox || element.localName === 'clipPath' || !element.matches(visElems + ',switch')) return null
  const style = getComputedStyle(element)
  return style.display === 'none' ? null : style
}

export const isVisibleArtwork = element => {
  const style = artworkStyle(element)
  if (!style) return false
  if (element.matches('g,a')) return Array.from(element.children).some(isVisibleArtwork)
  return style.visibility === 'visible'
}

export const hasLayerTransform = (layer, style = getComputedStyle(layer)) =>
  layer.hasAttribute('transform') || [layer.style.transform, style.transform, style.scale, style.rotate, style.translate]
    .some(value => value && value !== 'none')

// Measure from the outer SVG. The layer's computed transform can omit both
// individual CSS transforms and SVG transforms in WebKit. A requested zoom
// may not have been drawn yet, so use the rendered viewport and viewBox.
export const screenToPage = layer => {
  const page = layer.ownerSVGElement
  const root = page.ownerSVGElement?.getScreenCTM?.()
  if (root && page.viewBox.baseVal.width > 0) {
    const { x, y, width } = page.viewBox.baseVal
    const zoom = page.width.baseVal.value / width
    if (!zoom || root.a * root.d === root.b * root.c) return null
    return new DOMMatrix().multiply(root).translate(page.x.baseVal.value, page.y.baseVal.value)
      .scale(zoom).translate(-x, -y).inverse()
  }

  // A nested SVG's screen matrix may describe the viewport rather than
  // its content. Compare the children to their own layer instead.
  const screen = layer.getScreenCTM()
  if (!screen || screen.a * screen.d === screen.b * screen.c) return null
  const style = getComputedStyle(layer)
  const [x, y] = style.transformOrigin.split(' ').map(parseFloat)
  const transform = style.transform === 'none' ? new DOMMatrix() : new DOMMatrix(style.transform)
  return new DOMMatrix().translate(x, y).multiply(transform).translate(-x, -y).multiply(screen.inverse())
}

// Native group bounds include hidden geometry. Measure the visible shapes in
// page coordinates, including their strokes.
export const getPageBounds = (root, zoom, inverse, pathActions) => {
  if (!inverse) return null
  return artworkBounds(root, inverse, (element, box, matrix) => {
    // Rotating a curve's enclosing rectangle overestimates its painted bounds.
    // Measure the outline in the combined axes, without changing the source.
    let bounds
    if (pathActions && (matrix.b || matrix.c) && element.matches('path, circle, ellipse, line, polyline, polygon, rect')) {
      bounds = getBBoxOfElementAsPath(element, () => document.createElementNS(NS.SVG, 'path'), pathActions, matrix)
    }
    bounds ||= transformBox(box.x, box.y, box.width, box.height, matrix).aabox
    return { bounds, stroke: getStrokeOffsetAtZoom(element, zoom, matrix) }
  })
}

// Connectors store their points in their parent's coordinates. A target
// can be inside a group or link with its own transform.
export const getStrokedBBoxIn = (elem, reference) => {
  const screen = reference.getScreenCTM?.()
  if (!screen || screen.a * screen.d === screen.b * screen.c) return null
  const inverse = screen.inverse()
  const measure = (shape, box, matrix) => {
    const stroke = getStrokeOffset(shape, fixedStrokeRadius(shape) ? inverse : matrix)
    const bounds = transformBox(box.x, box.y, box.width, box.height, matrix).aabox
    if (shape.matches('circle,ellipse')) {
      // A rotated ellipse does not reach the corners of its rotated box.
      // Project its axes and keep the same centre.
      const width = Math.hypot(matrix.a * box.width, matrix.c * box.height)
      const height = Math.hypot(matrix.b * box.width, matrix.d * box.height)
      bounds.x += (bounds.width - width) / 2
      bounds.y += (bounds.height - height) / 2
      bounds.width = width
      bounds.height = height
    }
    return { bounds, stroke }
  }
  // Fall back to hidden geometry only when the whole target is hidden.
  return artworkBounds(elem, inverse, measure, !isVisibleArtwork(elem))
}

const artworkBounds = (root, inverse, measure, includeHidden = false) => {
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  const include = element => {
    if (Array.isArray(element)) {
      element.forEach(include)
      return
    }
    if (element.matches('g,a')) {
      if (getComputedStyle(element).display !== 'none') Array.from(element.children).forEach(include)
      return
    }
    const style = artworkStyle(element)
    if (!style || (!includeHidden && style.visibility !== 'visible')) return
    const local = element.getScreenCTM()
    const box = getBBox(element)
    if (!box || !local) return
    const matrix = inverse.multiply(local)
    const { bounds, stroke } = measure(element, box, matrix)
    left = Math.min(left, bounds.x - stroke.x)
    top = Math.min(top, bounds.y - stroke.y)
    right = Math.max(right, bounds.x + bounds.width + stroke.x)
    bottom = Math.max(bottom, bounds.y + bounds.height + stroke.y)
  }
  include(root)
  return left === Infinity ? null : { x: left, y: top, width: right - left, height: bottom - top }
}

/**
 * Get all elements that have a BBox (excludes `<defs>`, `<title>`, etc).
 * Note that 0-opacity, off-screen etc elements are still considered "visible"
 * for this function.
 * @function module:utilities.getVisibleElements
 * @param {Element} [parentElement] - Search direct children, or all visible layers if omitted
 * @param {module:svgcanvas.SvgCanvas} [canvas]
 * @returns {Element[]} All "visible" elements.
 */
export const getVisibleElements = (parentElement, canvas = svgCanvas) => {
  if (!parentElement) {
    return getVisibleElements(canvas.getSvgContent(), canvas).filter(isVisibleArtwork).flatMap(element => {
      if (!element.matches('g.layer')) return [element]
      // Move the whole layer if shifting just its children would leave
      // a transform, clipping path, mask or filter behind.
      const style = getComputedStyle(element)
      if (hasLayerTransform(element, style) ||
        [style.clipPath, style.maskImage, style.filter].some(value => value && value !== 'none')) return [element]
      return getVisibleElements(element, canvas).filter(isVisibleArtwork)
    })
  }

  const contentElems = Array.from(parentElement.children).filter(elem => elem.getBBox)
  return contentElems.reverse()
}

/**
 * Get the bounding box for one or more stroked and/or transformed elements.
 * @function module:utilities.getStrokedBBoxDefaultVisible
 * @param {Element[]} elems - Array with DOM elements to check
 * @param {module:svgcanvas.SvgCanvas} [canvas]
 * @param {Float} [zoom] - Zoom at which to measure fixed strokes
 * @returns {module:utilities.BBoxObject} A single bounding box object
 */
export const getStrokedBBoxDefaultVisible = (elems, canvas = svgCanvas, zoom = canvas.getZoom()) => {
  if (!elems) {
    elems = getVisibleElements(undefined, canvas)
  }
  // Measurement paths are inserted next to their source by getBBoxOfElementAsPath.
  // The shared JSON helper would also add them to the most recent canvas.
  const createPath = ({ attr }) => {
    const path = document.createElementNS(NS.SVG, 'path')
    assignAttributes(path, attr)
    return path
  }
  return getStrokedBBox(elems, canvas === svgCanvas ? canvas.addSVGElementsFromJson : createPath,
    canvas.pathActions, canvas.getRoundDigits(), zoom)
}

/**
 * Get the rotation angle of the given transform list.
 * @function module:utilities.getRotationAngleFromTransformList
 * @param {SVGTransformList} tlist - List of transforms
 * @param {boolean} toRad - When true returns the value in radians rather than degrees
 * @returns {Float} The angle in degrees or radians
 */
export const getRotationAngleFromTransformList = (tlist, toRad) => {
  if (!tlist) {
    return 0
  } // <svg> element have no tlist
  for (let i = 0; i < tlist.numberOfItems; ++i) {
    const xform = tlist.getItem(i)
    if (xform.type === 4) {
      return toRad ? (xform.angle * Math.PI) / 180.0 : xform.angle
    }
  }
  return 0.0
}

/**
 * Get the rotation angle of the given/selected DOM element.
 * @function module:utilities.getRotationAngle
 * @param {Element} [elem] - DOM element to get the angle for. Default to first of selected elements.
 * @param {boolean} [toRad=false] - When true returns the value in radians rather than degrees
 * @returns {Float} The angle in degrees or radians
 */
export let getRotationAngle = (elem, toRad) => {
  const selected = elem || svgCanvas.getSelectedElements()[0]
  // find the rotation transform (if any) and set it
  const tlist = getTransformList(selected)
  return getRotationAngleFromTransformList(tlist, toRad)
}

/**
 * Get the reference element associated with the given attribute value.
 * @function module:utilities.getRefElem
 * @param {string} attrVal - The attribute value as a string
 * @param {SVGSVGElement} [root] - Root of the drawing containing the reference
 * @returns {Element} Reference element
 */
export const getRefElem = (attrVal, root = svgroot_) => {
  if (!attrVal) return null
  const url = getUrlFromAttr(attrVal)
  if (!url) return null
  const id = url[0] === '#' ? url.slice(1) : url
  return getElement(id, root)
}
/**
 * Get the reference element associated with the given attribute value.
 * @function module:utilities.getFeGaussianBlur
 * @param {any} Element
 * @returns {any} Reference element
 */
export const getFeGaussianBlur = ele => {
  if (ele?.firstChild?.tagName === 'feGaussianBlur') {
    return ele.firstChild
  } else {
    const childrens = ele.children
    // eslint-disable-next-line no-unused-vars
    for (const [_, value] of Object.entries(childrens)) {
      if (value.tagName === 'feGaussianBlur') {
        return value
      }
    }
  }
  return null
}

/**
 * Get a DOM element by ID within the SVG root element.
 * @function module:utilities.getElement
 * @param {string} id - String with the element's new ID
 * @param {SVGSVGElement} [root] - Root of the drawing to search
 * @returns {?Element}
 */
export const getElement = (id, root = svgroot_) => {
  if (!root) return null
  // An ID with other characters, such as a colon or a leading digit, is not valid after a #
  if (/^[a-z_][\w-]*$/i.test(id)) return root.querySelector(`#${id}`)
  const escaped = String(id).replace(/["\\\n\r\f]/g, char => `\\${char.charCodeAt(0).toString(16)} `)
  return root.querySelector(`[id="${escaped}"]`)
}

/**
 * Assigns multiple attributes to an element.
 * @function module:utilities.assignAttributes
 * @param {Element} elem - DOM element to apply new attribute values to
 * @param {PlainObject<string, string>} attrs - Object with attribute keys/values
 * @param {Integer} [suspendLength] - Milliseconds to suspend redraw
 * @param {boolean} [unitCheck=false] - Boolean to indicate the need to use units.setUnitAttr
 * @returns {void}
 */
export const assignAttributes = (elem, attrs, suspendLength, unitCheck) => {
  for (const [key, value] of Object.entries(attrs)) {
    const ns =
      key.startsWith('xml:')
        ? NS.XML
        : key.startsWith('xlink:')
          ? NS.XLINK
          : null
    if (value === undefined) {
      if (ns) {
        elem.removeAttributeNS(ns, key)
      } else {
        elem.removeAttribute(key)
      }
      continue
    }
    if (ns) {
      elem.setAttributeNS(ns, key, value)
    } else if (!unitCheck) {
      elem.setAttribute(key, value)
    } else {
      setUnitAttr(elem, key, value)
    }
  }
}

/**
 * @param {Element} element
 * @param {PlainObject<string, string|number>} defaults
 * @returns {void}
 */
const removeDefaults = (element, defaults) => {
  Object.entries(defaults).forEach(([attr, val]) => {
    if (element.getAttribute(attr) === String(val)) {
      element.removeAttribute(attr)
    }
  })
}

/**
 * Remove unneeded (default) attributes, making resulting SVG smaller.
 * It leaves inherited ones such as `stroke="none"`, because without them
 * the element can take another value from a group, a style sheet or a `use`.
 * It also leaves a radius of 0, because a missing one takes the value of the
 * other radius, which can come from a style sheet.
 * @function module:utilities.cleanupElement
 * @param {Element} element - DOM element to clean up
 * @returns {void}
 */
export const cleanupElement = element => {
  removeDefaults(element, { opacity: 1, 'stop-opacity': 1 })
}

/**
 * Remove the default attributes that the editor gave to a new shape, except
 * those that differ from what the shape would inherit. It keeps `stroke="none"`,
 * so that the shape doesn't get an outline in another group.
 * @function module:utilities.cleanupNewElement
 * @param {Element} element - DOM element to clean up
 * @returns {void}
 */
export const cleanupNewElement = element => {
  cleanupElement(element)
  const inherited = element.parentElement && window.getComputedStyle(element.parentElement)
  const defaults = Object.entries({
    'fill-opacity': '1',
    'stroke-dasharray': 'none',
    'stroke-linejoin': 'miter',
    'stroke-linecap': 'butt',
    'stroke-opacity': '1',
    'stroke-width': '1'
  }).filter(([attr, val]) => {
    const value = inherited?.getPropertyValue(attr)
    return !value || value === val || value === `${val}px`
  })
  removeDefaults(element, Object.fromEntries(defaults))
}

/**
 * Round value to for snapping.
 * @function module:utilities.snapToGrid
 * @param {Float} value
 * @param {module:svgcanvas.SvgCanvas} [canvas] - Canvas with the grid settings
 * @returns {Integer}
 */
export const snapToGrid = (value, canvas = svgCanvas) => {
  const settings = canvas.getSnappingStep ? canvas : svgCanvas
  const unit = settings.getBaseUnit()
  let stepSize = Number(settings.getSnappingStep())
  if (unit !== 'px') {
    stepSize *= getTypeMap()[unit]
  }
  // An embedded editor can supply a step without opening Preferences.
  if (!Number.isFinite(stepSize) || stepSize <= 0) return value
  const snapped = Math.round(value / stepSize) * stepSize
  return Number.isFinite(snapped) ? snapped : value
}

/**
 * Prevents default browser click behaviour on the given element.
 * @function module:utilities.preventClickDefault
 * @param {Element} img - The DOM element to prevent the click on
 * @returns {void}
 */
export const preventClickDefault = img => {
  $click(img, e => {
    e.preventDefault()
  })
}

/**
 * @callback module:utilities.GetNextID
 * @returns {string} The ID
 */

/**
 * Whether a value is `null` or `undefined`.
 * @param {any} val
 * @returns {boolean}
 */
export const isNullish = val => {
  return val === null || val === undefined
}

/**
 * Overwrite methods for unit testing.
 * @function module:utilities.mock
 * @param {PlainObject} mockMethods
 * @param {module:utilities.getHref} mockMethods.getHref
 * @param {module:utilities.setHref} mockMethods.setHref
 * @param {module:utilities.getRotationAngle} mockMethods.getRotationAngle
 * @returns {void}
 */
export const mock = ({
  getHref: getHrefUser,
  setHref: setHrefUser,
  getRotationAngle: getRotationAngleUser
}) => {
  getHref = getHrefUser
  setHref = setHrefUser
  getRotationAngle = getRotationAngleUser
}

export const stringToHTML = str => {
  const parser = new DOMParser()
  const doc = parser.parseFromString(str, 'text/html')
  return doc.body.firstChild
}

export const insertChildAtIndex = (parent, child, index = 0) => {
  const doc = stringToHTML(child)
  if (index >= parent.children.length) {
    parent.appendChild(doc)
  } else {
    parent.insertBefore(doc, parent.children[index])
  }
}

// shortcuts to common DOM functions
export const $id = id => document.getElementById(id)
export const $qq = sel => document.querySelector(sel)
export const $qa = sel => [...document.querySelectorAll(sel)]
// A tap on a control already generates a click. Running the handler on
// touchend as well can delete two layers or undo two edits with one tap.
export const $click = (element, handler) => {
  element.addEventListener('click', handler)
}
