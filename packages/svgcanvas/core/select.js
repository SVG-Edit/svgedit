/**
 * DOM element selection box tools.
 * @module select
 * @license MIT
 *
 * @copyright 2010 Alexis Deveria, 2010 Jeff Schiller
 */

import { isWebkit } from '../common/browser.js'
import { NS } from './namespaces.js'
import { assignAttributes, getRotationAngle, getBBox, groupStrokeBounds, getStrokeOffsetAtZoom } from './utilities.js'
import { transformListToTransform, transformBox, transformPoint, matrixMultiply, getTransformList } from './math.js'
import { warn } from '../common/logger.js'

// Selection UI belongs outside the drawing. The shape factory inserts into
// the current layer and can reuse or remove artwork with the requested ID.
const createOverlay = (canvas, name, attrs) => {
  const root = canvas.getSvgRoot()
  const doc = root.ownerDocument
  const element = doc.createElementNS(NS.SVG, name)
  assignAttributes(element, attrs)
  if (root.getElementById(attrs.id)) element.removeAttribute('id')
  return element
}

let defaultCanvas
// change radius if touch screen
const gripRadius = window.ontouchstart ? 10 : 4

/**
 * Private singleton manager for selector state
 */
class SelectModule {
  #selectorManager = null

  /**
   * Initialize the select module with canvas
   * @param {Object} canvas - The SVG canvas instance
   * @returns {void}
   */
  init (canvas) {
    defaultCanvas = canvas
    this.#selectorManager = new SelectorManager(canvas)
  }

  /**
   * Get the singleton SelectorManager instance
   * @returns {SelectorManager} The SelectorManager instance
   */
  getSelectorManager () {
    return this.#selectorManager
  }
}

/**
* Private class for DOM element selection boxes.
*/
export class Selector {
  /**
  * @param {Integer} id - Internally identify the selector
  * @param {Element} elem - DOM element associated with this selector
  * @param {module:utilities.BBoxObject} [bbox] - Optional bbox to use for initialization (prevents duplicate `getBBox` call).
  * @param {SelectorManager} [manager] - Manager that owns the grips for this selector
  */
  constructor (id, elem, bbox, manager = getSelectorManager()) {
    this.manager = manager
    const svgCanvas = manager.canvas
    // this is the selector's unique number
    this.id = id

    // this holds a reference to the element for which this selector is being used
    this.selectedElement = elem

    // this is a flag used internally to track whether the selector is being used or not
    this.locked = true

    // this holds a reference to the <g> element that holds all visual elements of the selector
    this.selectorGroup = createOverlay(svgCanvas, 'g', { id: `selectorGroup${this.id}` })
    this.selectorRect = createOverlay(svgCanvas, 'path', {
      id: `selectedBox${this.id}`,
      fill: 'none',
      stroke: '#22C',
      'stroke-width': '1',
      'stroke-dasharray': '5,5',
      style: 'pointer-events:none'
    })
    this.selectorGroup.append(this.selectorRect)

    // this holds a reference to the grip coordinates for this selector
    this.gripCoords = {
      nw: null,
      n: null,
      ne: null,
      e: null,
      se: null,
      s: null,
      sw: null,
      w: null
    }

    this.reset(this.selectedElement, bbox)
  }

  /**
  * Used to reset the id and element that the selector is attached to.
  * @param {Element} e - DOM element associated with this selector
  * @param {module:utilities.BBoxObject} bbox - Optional bbox to use for reset (prevents duplicate getBBox call).
  * @returns {void}
  */
  reset (e, bbox) {
    this.locked = true
    this.selectedElement = e
    this.resize(bbox)
    this.selectorGroup.setAttribute('display', 'inline')
  }

  /**
  * Show the resize grips of this selector.
  * @param {boolean} show - Indicates whether grips should be shown or not
  * @returns {void}
  */
  showGrips (show, mgr = this.manager) {
    const bShow = show ? 'inline' : 'none'
    if (show) {
      this.updateGrips()
    }
    if (mgr.selectorGripsGroup.getAttribute('display') !== bShow) {
      mgr.selectorGripsGroup.setAttribute('display', bShow)
    }
    const elem = this.selectedElement
    this.hasGrips = show
    if (elem && show) {
      this.selectorGroup.append(mgr.selectorGripsGroup)
      Selector.updateGripCursors(getRotationAngle(elem), mgr)
    }
  }

  /**
  * Updates the selector to match the element's size.
  * @param {module:utilities.BBoxObject} [bbox] - BBox to use for resize (prevents duplicate getBBox call).
  * @returns {void}
  */
  resize (bbox) {
    const svgCanvas = this.manager.canvas
    const dataStorage = svgCanvas.getDataStorage()
    const selectedBox = this.selectorRect
    const selected = this.selectedElement
    const zoom = svgCanvas.getZoom()
    const { tagName } = selected
    const margin = tagName === 'text' ? 3 : 1

    // find the transformations applied to the parent of the selected element
    let parentTransformationMatrix = null
    let currentElt = selected
    while (currentElt.parentNode) {
      if (currentElt.parentNode && currentElt.parentNode.tagName === 'g' && currentElt.parentNode.transform) {
        if (currentElt.parentNode.transform.baseVal.numberOfItems) {
          const parentMatrix = transformListToTransform(getTransformList(currentElt.parentNode)).matrix
          parentTransformationMatrix = parentTransformationMatrix
            ? matrixMultiply(parentMatrix, parentTransformationMatrix)
            : parentMatrix
        }
      }
      currentElt = currentElt.parentNode
    }

    // loop and transform our bounding box until we reach our first rotation
    const tlist = getTransformList(selected)

    // combines the parent transformation with that of the selected element if necessary
    const elementMatrix = !tlist || tlist.numberOfItems === 0
      ? { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }
      : transformListToTransform(tlist).matrix
    const m = parentTransformationMatrix ? matrixMultiply(parentTransformationMatrix, elementMatrix) : elementMatrix

    // This should probably be handled somewhere else, but for now
    // it keeps the selection box correctly positioned when zoomed
    m.e *= zoom
    m.f *= zoom

    if (!bbox) {
      bbox = getBBox(selected)
    }
    if (bbox && tagName === 'g' && !dataStorage.has(selected, 'gsvg')) {
      bbox = groupStrokeBounds(selected, bbox, m, zoom)
    }

    if (bbox) {
      // apply the transforms
      const l = bbox.x; const t = bbox.y; const w = bbox.width; const h = bbox.height
      // bbox = {x: l, y: t, width: w, height: h}; // Not in use

      // we need to handle temporary transforms too
      // if skewed, get its transformed box, then find its axis-aligned bbox

      const angle = getRotationAngle(selected)
      const rot = angle ? svgCanvas.getSvgRoot().createSVGTransform() : null
      rot?.setRotate(-angle, 0, 0)
      // The frame is drawn along the sides of a rotated shape
      const stroke = getStrokeOffsetAtZoom(selected, zoom, rot ? matrixMultiply(rot.matrix, m) : m)
      const offsetX = margin + stroke.x * zoom
      const offsetY = margin + stroke.y * zoom

      const nbox = transformBox(l * zoom, t * zoom, w * zoom, h * zoom, m)
      const { aabox } = nbox
      let nbax = aabox.x - offsetX
      let nbay = aabox.y - offsetY
      let nbaw = aabox.width + (offsetX * 2)
      let nbah = aabox.height + (offsetY * 2)

      // now if the shape is rotated, un-rotate it
      const cx = nbax + nbaw / 2
      const cy = nbay + nbah / 2

      if (angle) {
        rot.setRotate(-angle, cx, cy)
        const rotm = rot.matrix
        nbox.tl = transformPoint(nbox.tl.x, nbox.tl.y, rotm)
        nbox.tr = transformPoint(nbox.tr.x, nbox.tr.y, rotm)
        nbox.bl = transformPoint(nbox.bl.x, nbox.bl.y, rotm)
        nbox.br = transformPoint(nbox.br.x, nbox.br.y, rotm)

        // calculate the axis-aligned bbox
        const { tl } = nbox
        let minx = tl.x
        let miny = tl.y
        let maxx = tl.x
        let maxy = tl.y

        const { min, max } = Math

        minx = min(minx, min(nbox.tr.x, min(nbox.bl.x, nbox.br.x))) - offsetX
        miny = min(miny, min(nbox.tr.y, min(nbox.bl.y, nbox.br.y))) - offsetY
        maxx = max(maxx, max(nbox.tr.x, max(nbox.bl.x, nbox.br.x))) + offsetX
        maxy = max(maxy, max(nbox.tr.y, max(nbox.bl.y, nbox.br.y))) + offsetY

        nbax = minx
        nbay = miny
        nbaw = (maxx - minx)
        nbah = (maxy - miny)
      }

      const dstr = `M${nbax},${nbay} L${nbax + nbaw},${nbay} ${nbax + nbaw},${nbay + nbah} ${nbax},${nbay + nbah}z`

      const xform = angle ? 'rotate(' + [angle, cx, cy].join(',') + ')' : ''

      // TODO(codedread): Is this needed?
      //  if (selected === selectedElements[0]) {
      this.gripCoords = {
        nw: [nbax, nbay],
        ne: [nbax + nbaw, nbay],
        sw: [nbax, nbay + nbah],
        se: [nbax + nbaw, nbay + nbah],
        n: [nbax + (nbaw) / 2, nbay],
        w: [nbax, nbay + (nbah) / 2],
        e: [nbax + nbaw, nbay + (nbah) / 2],
        s: [nbax + (nbaw) / 2, nbay + nbah]
      }
      selectedBox.setAttribute('d', dstr)
      this.selectorGroup.setAttribute('transform', xform)
      const mgr = this.manager
      if (this.hasGrips && mgr.selectorGripsGroup.parentNode === this.selectorGroup) {
        this.updateGrips()
      }
    }
  }

  updateGrips () {
    if (!this.gripCoords.n) {
      return
    }
    const mgr = this.manager
    Object.entries(this.gripCoords).forEach(([dir, coords]) => {
      mgr.selectorGrips[dir].setAttribute('cx', coords[0])
      mgr.selectorGrips[dir].setAttribute('cy', coords[1])
    })
    const [x, y] = this.gripCoords.n
    const rotateY = y - (gripRadius * 5)
    mgr.rotateGripConnector.setAttribute('x1', x)
    mgr.rotateGripConnector.setAttribute('y1', y)
    mgr.rotateGripConnector.setAttribute('x2', x)
    mgr.rotateGripConnector.setAttribute('y2', rotateY)
    mgr.rotateGrip.setAttribute('cx', x)
    mgr.rotateGrip.setAttribute('cy', rotateY)
  }

  // STATIC methods
  /**
  * Updates cursors for corner grips on rotation so arrows point the right way.
  * @param {Float} angle - Current rotation angle in degrees
  * @param {SelectorManager} [manager] - Manager whose grips should be updated
  * @returns {void}
  */
  static updateGripCursors (angle, manager = getSelectorManager()) {
    const dirArr = Object.keys(manager.selectorGrips)
    let steps = Math.round(angle / 45)
    if (steps < 0) { steps += 8 }
    while (steps > 0) {
      dirArr.push(dirArr.shift())
      steps--
    }
    Object.values(manager.selectorGrips).forEach((gripElement, i) => {
      gripElement.setAttribute('style', `cursor:${dirArr[i]}-resize`)
    })
  }
}

/**
* Manage all selector objects (selection boxes).
*/
export class SelectorManager {
  /**
   * Sets up properties and calls `initGroup`.
   */
  constructor (canvas = defaultCanvas) {
    this.canvas = canvas
    // this will hold the <g> element that contains all selector rects/grips
    this.selectorParentGroup = null

    // this is a special rect that is used for multi-select
    this.rubberBandBox = null

    // this will hold objects of type Selector (see above)
    this.selectors = []
    this.firstFreeSelector = 0

    // this holds a map of SVG elements to their Selector object
    this.selectorMap = {}

    // this holds a reference to the grip elements
    this.selectorGrips = {
      nw: null,
      n: null,
      ne: null,
      e: null,
      se: null,
      s: null,
      sw: null,
      w: null
    }

    this.selectorGripsGroup = null
    this.rotateGripConnector = null
    this.rotateGrip = null

    this.initGroup()
  }

  /**
  * Resets the parent selector group element.
  * @returns {void}
  */
  initGroup () {
    const svgCanvas = this.canvas
    const dataStorage = svgCanvas.getDataStorage()
    // remove old selector parent group if it existed
    if (this.selectorParentGroup?.parentNode) {
      this.selectorParentGroup.remove()
    }

    // create parent selector group and add it to svgroot
    this.selectorParentGroup = svgCanvas.createSVGElement({
      element: 'g',
      attr: { id: 'selectorParentGroup' }
    })
    this.selectorGripsGroup = svgCanvas.createSVGElement({
      element: 'g',
      attr: { display: 'none' }
    })
    this.selectorParentGroup.append(this.selectorGripsGroup)
    svgCanvas.getSvgRoot().append(this.selectorParentGroup)

    this.selectorMap = {}
    this.selectors = []
    this.firstFreeSelector = 0
    this.rubberBandBox = null

    // add the corner grips
    Object.keys(this.selectorGrips).forEach((dir) => {
      const grip = svgCanvas.createSVGElement({
        element: 'circle',
        attr: {
          id: `selectorGrip_resize_${dir}`,
          fill: '#22C',
          r: gripRadius,
          style: `cursor:${dir}-resize`,
          // This expands the mouse-able area of the grips making them
          // easier to grab with the mouse.
          // This works in Opera and WebKit, but does not work in Firefox
          // see https://bugzilla.mozilla.org/show_bug.cgi?id=500174
          'stroke-width': 2,
          'pointer-events': 'all'
        }
      })

      dataStorage.put(grip, 'dir', dir)
      dataStorage.put(grip, 'type', 'resize')
      this.selectorGrips[dir] = grip
      this.selectorGripsGroup.append(grip)
    })

    // add rotator elems
    this.rotateGripConnector =
      svgCanvas.createSVGElement({
        element: 'line',
        attr: {
          id: ('selectorGrip_rotateconnector'),
          // The line ends at the center of the north resize grip.
          'pointer-events': 'none',
          stroke: '#22C',
          'stroke-width': '1'
        }
      })
    this.selectorGripsGroup.append(this.rotateGripConnector)

    this.rotateGrip =
      svgCanvas.createSVGElement({
        element: 'circle',
        attr: {
          id: 'selectorGrip_rotate',
          fill: 'lime',
          r: gripRadius,
          stroke: '#22C',
          'stroke-width': 2,
          style: svgCanvas.curConfig.imgPath === undefined
            ? 'cursor:crosshair'
            : `cursor:url(${svgCanvas.curConfig.imgPath}/rotate.svg) 12 12, auto;`
        }
      })
    this.selectorGripsGroup.append(this.rotateGrip)
    dataStorage.put(this.rotateGrip, 'type', 'rotate')

    if (svgCanvas.getSvgRoot().querySelector(':scope > #canvasBackground')) { return }

    const [width, height] = svgCanvas.curConfig.dimensions
    const canvasbg = svgCanvas.createSVGElement({
      element: 'svg',
      attr: {
        id: 'canvasBackground',
        width,
        height,
        x: 0,
        y: 0,
        overflow: (isWebkit() ? 'none' : 'visible'), // Chrome 7 has a problem with this when zooming out
        style: 'pointer-events:none'
      }
    })

    const rect = svgCanvas.createSVGElement({
      element: 'rect',
      attr: {
        width: '100%',
        height: '100%',
        x: 0,
        y: 0,
        'stroke-width': 1,
        stroke: '#000',
        fill: '#FFF',
        style: 'pointer-events:none'
      }
    })
    canvasbg.append(rect)
    svgCanvas.getSvgRoot().insertBefore(canvasbg, svgCanvas.getSvgContent())
  }

  /**
  *
  * @param {Element} elem - DOM element to get the selector for
  * @param {module:utilities.BBoxObject} [bbox] - Optional bbox to use for reset (prevents duplicate getBBox call).
  * @param {Element|DocumentFragment} [parent] - Where to append a newly created outline.
  * @returns {Selector} The selector based on the given element
  */
  requestSelector (elem, bbox, parent = this.selectorParentGroup) {
    if (!elem) { return null }

    const N = this.selectors.length
    // If we've already acquired one for this element, return it.
    if (typeof this.selectorMap[elem.id] === 'object') {
      this.selectorMap[elem.id].locked = true
      return this.selectorMap[elem.id]
    }
    for (let i = this.firstFreeSelector; i < N; ++i) {
      if (!this.selectors[i]?.locked) {
        this.firstFreeSelector = i + 1
        this.selectors[i].locked = true
        this.selectors[i].reset(elem, bbox)
        this.selectorMap[elem.id] = this.selectors[i]
        return this.selectors[i]
      }
    }
    // if we reached here, no available selectors were found, we create one
    this.selectors[N] = new Selector(N, elem, bbox, this)
    this.firstFreeSelector = N + 1
    parent.append(this.selectors[N].selectorGroup)
    this.selectorMap[elem.id] = this.selectors[N]
    return this.selectors[N]
  }

  /**
  * Removes the selector of the given element (hides selection box).
  *
  * @param {Element} elem - DOM element to remove the selector for
  * @returns {void}
  */
  releaseSelector (elem) {
    if (!elem) { return }
    const sel = this.selectorMap[elem.id]
    if (!sel?.locked) {
      // TODO(codedread): Ensure this exists in this module.
      warn('WARNING! selector was released but was already unlocked', null, 'select')
    }
    if (sel && this.selectors[sel.id] === sel) {
      delete this.selectorMap[elem.id]
      sel.locked = false
      this.firstFreeSelector = Math.min(this.firstFreeSelector, sel.id)
      sel.selectedElement = null
      sel.showGrips(false, this)

      try {
        sel.selectorGroup.setAttribute('display', 'none')
      } catch (e) {}
    }
  }

  /**
  * @returns {SVGRectElement} The rubberBandBox DOM element. This is the rectangle drawn by
  * the user for selecting/zooming
  */
  getRubberBandBox () {
    if (!this.rubberBandBox) {
      this.rubberBandBox = createOverlay(this.canvas, 'rect', {
        id: 'selectorRubberBand',
        fill: '#22C',
        'fill-opacity': 0.15,
        stroke: '#22C',
        'stroke-width': 0.5,
        display: 'none',
        style: 'pointer-events:none'
      })
      this.selectorParentGroup.append(this.rubberBandBox)
    }
    return this.rubberBandBox
  }
}

/**
 * An object that creates SVG elements for the canvas.
 *
 * @interface module:select.SVGFactory
 */
/**
 * @function module:select.SVGFactory#createSVGElement
 * @param {module:utilities.EditorContext#addSVGElementsFromJson} jsonMap
 * @returns {SVGElement}
 */
/**
 * @function module:select.SVGFactory#svgRoot
 * @returns {SVGSVGElement}
 */
/**
 * @function module:select.SVGFactory#svgContent
 * @returns {SVGSVGElement}
 */
/**
 * @function module:select.SVGFactory#getZoom
 * @returns {Float} The current zoom level
 */

/**
 * @typedef {GenericArray} module:select.Dimensions
 * @property {Integer} length 2
 * @property {Float} 0 Width
 * @property {Float} 1 Height
 */
/**
 * @typedef {PlainObject} module:select.Config
 * @property {string} imgPath
 * @property {module:select.Dimensions} dimensions
 */

// Export singleton instance for backward compatibility
const selectModule = new SelectModule()

/**
 * Initializes this module.
 * @function module:select.init
 * @param {module:select.Config} config - An object containing configurable parameters (imgPath)
 * @param {module:select.SVGFactory} svgFactory - An object implementing the SVGFactory interface.
 * @returns {void}
 */
export const init = (canvas) => {
  selectModule.init(canvas)
}

/**
 * @function module:select.getSelectorManager
 * @returns {module:select.SelectorManager} The SelectorManager instance.
 */
export const getSelectorManager = () => selectModule.getSelectorManager()
