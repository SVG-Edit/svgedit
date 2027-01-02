/**
 * Numerous tools for working with the editor's "canvas".
 * @module svgcanvas
 *
 * @license MIT
 *
 * @copyright 2010 Alexis Deveria, 2010 Pavol Rusnak, 2010 Jeff Schiller, 2021 OptimistikSAS
 *
 */
import 'pathseg' // SVGPathSeg Polyfill (see https://github.com/progers/pathseg)

import Paint from './core/paint.js'
import * as pathModule from './core/path.js'
import * as history from './core/history.js'
import * as draw from './core/draw.js'
import { pasteElementsMethod } from './core/paste-elem.js'
import {
  addLabelReferences,
  addUrlReferences,
  hasClipboardElements,
  resetClipboardDocumentId,
  urlAttributes
} from './core/clipboard.js'
import { init as touchInit } from './core/touch.js'
import { svgRootElement } from './core/svgroot.js'
import {
  init as undoInit,
  changeSelectedAttributeNoUndoMethod,
  changeSelectedAttributeMethod
} from './core/undo.js'
import { init as selectionInit } from './core/selection.js'
import { init as textActionsInit } from './core/text-actions.js'
import { init as eventInit } from './core/event.js'
import {
  init as jsonInit,
  getJsonFromSvgElements,
  createElementFromJson
} from './core/json.js'
import * as elemGetSet from './core/elem-get-set.js'
import { init as selectedElemInit } from './core/selected-elem.js'
import {
  init as blurInit,
  setBlurNoUndo,
  setBlurOffsets,
  setBlur
} from './core/blur-event.js'
import { sanitizeSvg } from './core/sanitize.js'
import { getReverseNS, NS } from './core/namespaces.js'
import {
  assignAttributes,
  cleanupElement,
  getUrlFromAttr,
  findDefs,
  getHref,
  getLocalHrefId,
  resolveHrefId,
  setHref,
  getRefElem,
  getRotationAngle,
  getBBoxOfElementAsPath,
  convertToPath,
  encode64,
  decode64,
  getVisibleElements,
  isVisibleArtwork,
  init as utilsInit,
  getBBox as utilsGetBBox,
  getStrokedBBoxDefaultVisible,
  getStrokedBBoxIn,
  $id,
  $qa,
  $qq,
  $click,
  getFeGaussianBlur,
  stringToHTML,
  insertChildAtIndex
} from './core/utilities.js'
import {
  matrixMultiply,
  hasMatrixTransform,
  transformListToTransform
} from './core/math.js'
import { parseOpacity, convertToNum, init as unitsInit, getTypeMap, isValidUnit, convertUnit } from './core/units.js'
import { init as svgInit, remapIds } from './core/svg-exec.js'
import { remapElement, init as coordsInit } from './core/coords.js'
import {
  recalculateDimensions,
  init as recalculateInit
} from './core/recalculate.js'
import { getSelectorManager, Selector, init as selectInit } from './core/select.js'
import { clearSvgContentElementInit, init as clearInit } from './core/clear.js'
import {
  getClosest,
  getParents,
  mergeDeep
} from './common/util.js'

import dataStorage from './core/dataStorage.js'

const visElems =
  'a,circle,ellipse,foreignObject,g,image,line,path,polygon,polyline,rect,svg,text,tspan,use'
const refAttrs = [
  'clip-path',
  'fill',
  'filter',
  'marker-end',
  'marker-mid',
  'marker-start',
  'mask',
  'stroke'
]

const DEFAULT_ROUND_DIGITS = 2
const THRESHOLD_DIST = 0.8
const STEP_COUNT = 10
const CLIPBOARD_ID = 'svgedit_clipboard'

const tryClipboardStorage = (operation) => {
  try {
    return operation()
  } catch (error) {
    if (error.name !== 'SecurityError' && error.name !== 'QuotaExceededError') throw error
    return undefined
  }
}

/**
 * The main SvgCanvas class that manages all SVG-related functions.
 * @memberof module:svgcanvas
 *
 */
class SvgCanvas {
  /**
   * @param {HTMLElement} container - The container HTML element that should hold the SVG root element
   * @param {module:SVGeditor.configObj.curConfig} config - An object that contains configuration data
   */
  constructor (container, config) {
    // imported function made available as methods
    this.initializeSvgCanvasMethods()
    unitsInit(this)
    const { pathActions } = pathModule

    // initialize class variables
    this.saveOptions = { round_digits: DEFAULT_ROUND_DIGITS } // Object with save options
    this.importIds = new WeakMap() // Imported symbols by drawing and SVG source
    this.extensions = {} // Object to contain all included extensions
    // Undo can return to a previous drawing with the same IDs.
    this.removedElements = new WeakMap()
    this.removedContainers = new WeakMap()
    this.started = false // Boolean indicating whether or not a draw action has been this.started
    this.startTransform = null // String with an element's initial transform attribute value
    this.currentMode = 'select' // String indicating the current editor mode
    this.currentResizeMode = 'none' // String with the current direction in which an element is being resized
    this.justSelected = null // The DOM element that was just selected
    this.rubberBox = null // DOM element for selection rectangle drawn by the user
    this.curBBoxes = [] // Array of current BBoxes, used in getIntersectionList().
    this.lastClickPoint = null // Canvas point for the most recent right click
    this.events = {} // Object to contain editor event names and callback functions
    this.rootSctm = null // Root Current Transformation Matrix in user units
    this.drawnPath = null
    this.freehand = {
      // Mouse events
      minx: null,
      miny: null,
      maxx: null,
      maxy: null
    }
    this.dAttr = null
    this.startX = null
    this.startY = null
    this.rStartX = null
    this.rStartY = null
    this.initBbox = {}
    this.sumDistance = 0
    this.controllPoint2 = { x: 0, y: 0 }
    this.controllPoint1 = { x: 0, y: 0 }
    this.start = { x: 0, y: 0 }
    this.end = { x: 0, y: 0 }
    this.bSpline = { x: 0, y: 0 }
    this.nextPos = { x: 0, y: 0 }
    this.idprefix = 'svg_' // Prefix string for element IDs

    this.curConfig = {
      // Default configuration options
      initFill: { color: 'FF0000', opacity: 1 },
      initStroke: { color: '000000', width: 5, opacity: 1 },
      initOpacity: 1,
      text: { stroke_width: 0, font_size: 24, font_family: 'Serif' },
      baseUnit: 'px',
      snappingStep: 10,
      show_outside_canvas: true,
      selectNew: true,
      dimensions: [640, 480]
    }
    // Update config with new one if given
    if (config) {
      this.curConfig = SvgCanvas.mergeDeep(this.curConfig, config, true)
    }
    // Standalone consumers don't necessarily serve the editor's assets.
    this.lastGoodImgUrl = this.curConfig.imgPath === undefined
      ? 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="48"><rect width="64" height="48" fill="#ddd"/><path d="M4 44L24 16L36 32L46 22L60 44Z" fill="#888"/></svg>')
      : `${this.curConfig.imgPath}/logo.svg`
    const { dimensions } = this.curConfig // Array with width/height of canvas

    // "document" element associated with the container (same as window.document using default svg-editor.js)
    // NOTE: This is not actually a SVG document, but an HTML document.
    this.svgdoc = window.document
    this.container = container
    // This is a container for the document being edited, not the document itself.
    this.svgroot = svgRootElement(this.svgdoc, dimensions)
    container.append(this.svgroot)
    // The actual element that represents the final output SVG element.
    this.svgContent = this.svgdoc.createElementNS(NS.SVG, 'svg')
    touchInit(this)
    clearInit(this)
    this.clearSvgContentElement()
    // Current `draw.Drawing` object.
    this.current_drawing_ = new draw.Drawing(this.svgContent, this.idprefix, this)
    // Float displaying the current zoom level (1 = 100%, .5 = 50%, etc.).
    this.zoom = 1

    // pointer to current group (for in-group editing)
    this.currentGroup = null

    // Object containing data for the currently selected styles
    const allProperties = {
      shape: {
        fill:
          (this.curConfig.initFill.color === 'none' ? '' : '#') +
          this.curConfig.initFill.color,
        fill_paint: null,
        fill_opacity: this.curConfig.initFill.opacity,
        stroke:
          (this.curConfig.initStroke.color === 'none' ? '' : '#') +
          this.curConfig.initStroke.color,
        stroke_paint: null,
        stroke_opacity: this.curConfig.initStroke.opacity,
        stroke_width: this.curConfig.initStroke.width,
        stroke_dasharray: 'none',
        stroke_linejoin: 'miter',
        stroke_linecap: 'butt',
        opacity: this.curConfig.initOpacity
      }
    }
    allProperties.text = SvgCanvas.mergeDeep({}, allProperties.shape)
    allProperties.text = SvgCanvas.mergeDeep(allProperties.text, {
      fill: '#000000',
      stroke_width: this.curConfig.text?.stroke_width,
      font_size: this.curConfig.text?.font_size,
      font_family: this.curConfig.text?.font_family
    })
    this.curText = allProperties.text // Current text style properties

    // Current shape style properties
    this.curShape = allProperties.shape
    this.curProperties = this.curShape // Current general properties

    // Array with all the currently selected elements
    // default size of 1 until it needs to grow bigger
    this.selectedElements = []

    jsonInit(this)
    utilsInit(this)
    coordsInit(this)
    recalculateInit(this)
    selectInit(this)
    undoInit(this)
    selectionInit(this)

    this.nsMap = getReverseNS()
    this.selectorManager = getSelectorManager()

    this.pathActions = pathActions
    pathModule.init(this)
    // Interface strings, usually for title elements
    this.uiStrings = {}

    // Animation element to change the opacity of any newly created element
    this.opacAni = document.createElementNS(NS.SVG, 'animate')
    this.opacAni.setAttribute('attributeName', 'opacity')
    this.opacAni.setAttribute('begin', 'indefinite')
    this.opacAni.setAttribute('dur', 1)
    this.opacAni.setAttribute('fill', 'freeze')
    this.svgroot.appendChild(this.opacAni)

    eventInit(this)
    svgInit(this)
    draw.init(this)
    elemGetSet.init(this)

    // prevent links from being followed in the canvas
    const handleLinkInCanvas = e => {
      e.preventDefault()
      return false
    }
    container.addEventListener('mousedown', this.mouseDownEvent)
    container.addEventListener('mousemove', this.mouseMoveEvent)
    $click(container, handleLinkInCanvas)
    container.addEventListener('dblclick', this.dblClickEvent)
    container.addEventListener('mouseup', this.mouseUpEvent)
    container.addEventListener('mouseleave', this.mouseOutEvent)
    container.addEventListener('mousewheel', this.DOMMouseScrollEvent)
    container.addEventListener('DOMMouseScroll', this.DOMMouseScrollEvent)

    // Alias function
    this.linkControlPoints = pathActions.linkControlPoints
    this.curCommand = null
    this.filter = null
    this.filterHidden = false

    blurInit(this)
    selectedElemInit(this)

    /**
     * Transfers sessionStorage from one tab to another.
     * @param {!Event} ev Storage event.
     * @returns {void}
     */
    const storageChange = ev => {
      if (!ev.newValue) return // This is a call from removeItem.
      if (ev.key === `${CLIPBOARD_ID}_startup`) {
        // Another tab asked for our sessionStorage.
        tryClipboardStorage(() => localStorage.removeItem(`${CLIPBOARD_ID}_startup`))
        this.flashStorage()
      } else if (ev.key === CLIPBOARD_ID) {
        // Another tab sent data.
        this.setClipboardData(ev.newValue)
        this.call('clipboardChanged')
      }
    }

    this.syncClipboard = tryClipboardStorage(() => {
      sessionStorage.getItem(CLIPBOARD_ID)
      // Ask other tabs for their session clipboard through a storage event.
      localStorage.setItem(`${CLIPBOARD_ID}_startup`, Math.random())
      return true
    })
    if (this.syncClipboard) {
      window.addEventListener('storage', storageChange, false)
    }

    this.contentW = this.getResolution().w
    this.contentH = this.getResolution().h
    this.clear()

    // creates custom modeEvent for editor
    this.modeChangeEvent()
  } // End constructor

  getSvgOption () {
    return this.saveOptions
  }

  setSvgOption (key, value) {
    this.saveOptions[key] = value
  }

  getSelectedElements () {
    return this.selectedElements
  }

  setSelectedElements (key, value) {
    this.selectedElements[key] = value
  }

  setEmptySelectedElements () {
    this.selectedElements = []
  }

  getSvgRoot () {
    return this.svgroot
  }

  getDOMDocument () {
    return this.svgdoc
  }

  getDOMContainer () {
    return this.container
  }

  getCurConfig () {
    return this.curConfig
  }

  setIdPrefix (p) {
    this.idprefix = p
  }

  getCurrentDrawing () {
    return this.current_drawing_
  }

  getCurShape () {
    return this.curShape
  }

  getCurrentGroup () {
    return this.currentGroup
  }

  getBaseUnit () {
    return this.curConfig.baseUnit
  }

  getHeight () {
    return this.svgContent.getAttribute('height') / this.zoom
  }

  getWidth () {
    return this.svgContent.getAttribute('width') / this.zoom
  }

  getRoundDigits () {
    const digits = this.saveOptions.round_digits
    return Number.isInteger(digits) && digits >= 0 && digits <= 100 ? digits : DEFAULT_ROUND_DIGITS
  }

  getSnappingStep () {
    return this.curConfig.snappingStep
  }

  getGridSnapping () {
    return this.curConfig.gridSnapping
  }

  getStartTransform () {
    return this.startTransform
  }

  setStartTransform (transform) {
    this.startTransform = transform
  }

  getZoom () {
    return this.zoom
  }

  round (val) {
    return Number.parseInt(val * this.zoom) / this.zoom
  }

  createSVGElement (jsonMap) {
    return this.addSVGElementsFromJson(jsonMap)
  }

  getContainer () {
    return this.container
  }

  setStarted (s) {
    this.started = s
  }

  getRubberBox () {
    return this.rubberBox
  }

  setRubberBox (rb) {
    this.rubberBox = rb
    return this.rubberBox
  }

  addPtsToSelection ({ closedSubpath, grips }) {
    // TODO: Correct this:
    this.pathActions.canDeleteNodes = true
    this.pathActions.closed_subpath = closedSubpath
    this.call('pointsAdded', { closedSubpath, grips })
    this.call('selected', grips)
  }

  /**
   * @param {PlainObject} changes
   * @param {ChangeElementCommand} changes.cmd
   * @param {SVGPathElement} changes.elem
   * @fires module:svgcanvas.SvgCanvas#event:changed
   * @returns {void}
   */
  endChanges ({ cmd, elem }) {
    this.addCommandToHistory(cmd)
    this.call('changed', [elem])
  }

  getCurrentMode () {
    return this.currentMode
  }

  setCurrentMode (cm) {
    this.currentMode = cm
    return this.currentMode
  }

  getDrawnPath () {
    return this.drawnPath
  }

  setDrawnPath (dp) {
    this.drawnPath = dp
    return this.drawnPath
  }

  setCurrentGroup (cg) {
    this.currentGroup = cg
  }

  changeSvgContent () {
    this.call('changed', [this.svgContent])
  }

  getStarted () {
    return this.started
  }

  getCanvas () {
    return this
  }

  getrootSctm () {
    return this.rootSctm
  }

  getStartX () {
    return this.startX
  }

  setStartX (value) {
    this.startX = value
  }

  getStartY () {
    return this.startY
  }

  setStartY (value) {
    this.startY = value
  }

  getRStartX () {
    return this.rStartX
  }

  getRStartY () {
    return this.rStartY
  }

  getInitBbox () {
    return this.initBbox
  }

  getCurrentResizeMode () {
    return this.currentResizeMode
  }

  getJustSelected () {
    return this.justSelected
  }

  getOpacAni () {
    return this.opacAni
  }

  getParameter () {
    return this.parameter
  }

  getNextParameter () {
    return this.nextParameter
  }

  getStepCount () {
    return STEP_COUNT
  }

  getThreSholdDist () {
    return THRESHOLD_DIST
  }

  getSumDistance () {
    return this.sumDistance
  }

  getStart (key) {
    return this.start[key]
  }

  getEnd (key) {
    return this.end[key]
  }

  getbSpline (key) {
    return this.bSpline[key]
  }

  getNextPos (key) {
    return this.nextPos[key]
  }

  getControllPoint1 (key) {
    return this.controllPoint1[key]
  }

  getControllPoint2 (key) {
    return this.controllPoint2[key]
  }

  getFreehand (key) {
    return this.freehand[key]
  }

  getDrawing () {
    return this.getCurrentDrawing()
  }

  getDAttr () {
    return this.dAttr
  }

  getLastGoodImgUrl () {
    return this.lastGoodImgUrl
  }

  getCurText (key) {
    return this.curText[key]
  }

  setDAttr (value) {
    this.dAttr = value
  }

  setEnd (key, value) {
    this.end[key] = value
  }

  setControllPoint1 (key, value) {
    this.controllPoint1[key] = value
  }

  setControllPoint2 (key, value) {
    this.controllPoint2[key] = value
  }

  setJustSelected (value) {
    this.justSelected = value
  }

  setParameter (value) {
    this.parameter = value
  }

  setStart (value) {
    this.start = value
  }

  setRStartX (value) {
    this.rStartX = value
  }

  setRStartY (value) {
    this.rStartY = value
  }

  setSumDistance (value) {
    this.sumDistance = value
  }

  setbSpline (value) {
    this.bSpline = value
  }

  setNextPos (value) {
    this.nextPos = value
  }

  setNextParameter (value) {
    this.nextParameter = value
  }

  setCurText (key, value) {
    this.curText[key] = value
  }

  setFreehand (key, value) {
    this.freehand[key] = value
  }

  setCurBBoxes (value) {
    this.curBBoxes = value
  }

  getCurBBoxes () {
    return this.curBBoxes
  }

  setInitBbox (value) {
    this.initBbox = value
  }

  setRootSctm (value) {
    this.rootSctm = value
  }

  setCurrentResizeMode (value) {
    this.currentResizeMode = value
  }

  getLastClickPoint (key) {
    return this.lastClickPoint[key]
  }

  setLastClickPoint (value) {
    this.lastClickPoint = value
  }

  getId () {
    return this.getCurrentDrawing().getId()
  }

  getUIStrings () {
    return this.uiStrings
  }

  getNsMap () {
    return this.nsMap
  }

  getSvgOptionApply () {
    return this.saveOptions.apply
  }

  getSvgOptionImages () {
    return this.saveOptions.images
  }

  getEncodableImages (key) {
    return this.getCurrentDrawing().encodableImages.get(key)
  }

  setEncodableImages (key, value, drawing = this.getCurrentDrawing()) {
    drawing.encodableImages.set(key, value)
  }

  getVisElems () {
    return visElems
  }

  getIdPrefix () {
    return this.idprefix
  }

  getDataStorage () {
    return dataStorage
  }

  setZoom (value) {
    this.zoom = value
    this.resizeStroke?.setZoom(value)
  }

  getImportIds (key) {
    return this.importIds.get(this.getSvgContent())?.get(key)
  }

  setImportIds (key, value) {
    const content = this.getSvgContent()
    let imports = this.importIds.get(content)
    if (!imports) {
      imports = new Map()
      this.importIds.set(content, imports)
    }
    // A new import clears the redo stack, so symbols that left the drawing
    // (for example by undo) can no longer be reused.
    for (const [source, { symbol }] of imports) {
      if (!content.contains(symbol)) imports.delete(source)
    }
    imports.set(key, value)
  }

  setRemovedElements (key, value) {
    // A use or textPath can point inside a definition, even if the
    // container itself has no ID. Bring back the whole subtree on undo.
    const ids = [key, ...Array.from(value.querySelectorAll('[id]'), el => el.id)].filter(Boolean)
    let cache = this.removedElements.get(this.svgContent)
    if (!cache) {
      cache = new Map()
      this.removedElements.set(this.svgContent, cache)
    }
    const removed = { elem: value, parent: value.parentNode, next: value.nextSibling, ids }
    // Cleanup visits children first. A parent removed later may have no ID.
    this.removedContainers.set(value, removed)
    for (const id of ids) cache.set(id, removed)
  }

  setSvgContent (value) {
    this.svgContent = value
  }

  getrefAttrs () {
    return refAttrs
  }

  setCanvas (key, value) {
    this[key] = value
  }

  setCurProperties (key, value) {
    this.curProperties[key] = value
  }

  getCurProperties (key) {
    return this.curProperties[key]
  }

  setCurShape (key, value) {
    this.curShape[key] = value
  }

  gettingSelectorManager () {
    return this.selectorManager
  }

  getContentW () {
    return this.contentW
  }

  getContentH () {
    return this.contentH
  }

  getClipboardID () {
    return CLIPBOARD_ID
  }

  getClipboardData () {
    return this.clipboardInMemory ?? tryClipboardStorage(() => sessionStorage.getItem(CLIPBOARD_ID)) ?? null
  }

  setClipboardData (data) {
    const stored = tryClipboardStorage(() => {
      sessionStorage.setItem(CLIPBOARD_ID, data)
      return true
    })
    this.clipboardInMemory = stored ? undefined : data
  }

  /**
   * Reports whether this tab has clipboard data that can be pasted.
   * @returns {boolean} Whether the clipboard contains at least one element.
   */
  hasClipboardData () {
    try {
      const data = JSON.parse(this.getClipboardData())
      return hasClipboardElements(data)
    } catch {
      return false
    }
  }

  getSvgContent () {
    return this.svgContent
  }

  getExtensions () {
    return this.extensions
  }

  getSelector () {
    return Selector
  }

  getMode () {
    return this.currentMode
  } // The current editor mode string

  getNextId () {
    return this.getCurrentDrawing().getNextId()
  }

  getCurCommand () {
    return this.curCommand
  }

  setCurCommand (value) {
    this.curCommand = value
  }

  getFilter () {
    return this.filter
  }

  setFilter (value) {
    this.filter = value
  }

  getFilterHidden () {
    return this.filterHidden
  }

  setFilterHidden (value) {
    this.filterHidden = value
  }

  /**
   * Sets the editor's mode to the given string.
   * @function module:svgcanvas.SvgCanvas#setMode
   * @param {string} name - String with the new mode to change to
   * @returns {void}
   */
  setMode (name) {
    this.pathActions.clear(true)
    this.textActions.clear()
    this.curProperties =
      this.selectedElements[0]?.nodeName === 'text'
        ? this.curText
        : this.curShape
    this.currentMode = name
    // Panning comes back to the path tool, which goes on with the sub-path
    if (name !== 'path' && name !== 'ext-panning') this.pathActions.leaveSubPath(this)

    // fires modeChange event for the editor
    if (this.modeEvent) {
      document.dispatchEvent(this.modeEvent)
    }
  }

  /**
   * Clears the current document. This is not an undoable action.
   * @function module:svgcanvas.SvgCanvas#clear
   * @fires module:svgcanvas.SvgCanvas#event:beforeClear|afterClear
   * @returns {void}
   */
  clear () {
    this.call('beforeClear')
    this.pathActions.clear(true)
    this.pathActions.leaveSubPath(this)
    if (this.getCurrentGroup()) this.leaveContext()
    this.clearSelection()
    // clear the svgcontent node
    this.clearSvgContentElement()
    // As when opening a drawing, the new page starts unzoomed and at its own
    // size. Otherwise setResolution compares it with the old page.
    this.setZoom(1)
    const { w, h } = this.getResolution()
    this.contentW = w
    this.contentH = h
    resetClipboardDocumentId(this.svgContent)
    // create new document
    this.current_drawing_ = new draw.Drawing(this.svgContent, undefined, this)
    // create empty first layer
    this.createLayer()
    // clear the undo stack
    this.undoMgr.resetUndoStack()
    // reset the selector manager
    this.selectorManager.initGroup()
    // reset the rubber band box
    this.rubberBox = this.selectorManager.getRubberBandBox()
    this.getSvgRoot().dispatchEvent(new Event('drawingreplaced'))
    this.call('afterClear')
  }

  async addExtension (name, extInitFunc, { importLocale }) {
    if (typeof extInitFunc !== 'function') {
      throw new TypeError(
        'Function argument expected for `svgcanvas.addExtension`'
      )
    }
    if (name in this.extensions) {
      throw new Error(
        'Cannot add extension "' +
          name +
          '", an extension by that name already exists.'
      )
    }
    const argObj = {
      importLocale,
      svgroot: this.svgroot,
      svgContent: this.svgContent,
      nonce: this.getCurrentDrawing().getNonce(),
      selectorManager: this.selectorManager
    }
    const extObj = await extInitFunc(argObj)
    if (extObj) {
      extObj.name = name
    }
    this.extensions[name] = extObj
    return this.call('extension_added', extObj)
  }

  addCommandToHistory (cmd) {
    this.undoMgr.addCommandToHistory(cmd)
  }

  /**
  * Puts back the gradients, filters, markers and symbols that an element needs
  * and `removeUnusedDefElems()` took out while nothing used them.
  * @param {Element} elem - Element whose references, and those of its content, are looked up
  * @returns {void}
  */
  restoreRefElements (elem) {
    const drawing = elem.closest('#svgcontent')
    const cache = this.removedElements.get(drawing)
    if (!cache?.size) return
    // Restored elements can refer to other removed ones, so they join the queue.
    const queue = [elem]
    const restore = (removed, requestedId) => {
      const { elem, parent, next, ids } = removed
      const ancestor = this.removedContainers.get(parent.getRootNode())
      if (ancestor) restore(ancestor)
      const container = drawing.contains(parent) ? parent : findDefs(drawing)
      // An unrelated ID may have been taken since saving. Keep the live
      // element intact and update links only within the restored subtree.
      const collisions = new Set(ids.filter(key => key !== requestedId && this.svgroot.getElementById(key)))
      container.insertBefore(elem, next?.parentNode === container ? next : null)
      if (collisions.size) remapIds(this, elem, el => collisions.has(el.id))
      this.removedContainers.delete(elem)
      for (const id of ids) {
        if (cache.get(id) === removed) cache.delete(id)
      }
      queue.push(elem)
    }
    for (const next of queue) {
      const refs = new Map()
      for (const el of [next, ...next.getElementsByTagName('*')]) {
        // Use the same URL parser as saving, including CSS escapes and filter lists.
        for (const attr of el.attributes) {
          if (urlAttributes.has(attr.name)) addUrlReferences(attr.value, refs)
          addLabelReferences(refs, attr.name, attr.value)
        }
        if (el.localName === 'style') addUrlReferences(el.textContent, refs)
        const href = getHref(el)
        if (href?.startsWith('#')) {
          // A literal UTF-8 fragment can be in the undo cache rather than the drawing.
          const literal = href.slice(1)
          const id = cache.has(literal)
            ? getLocalHrefId(href) ?? literal
            : resolveHrefId(href, drawing)
          refs.set(id, 'visual')
        }
      }
      for (const id of refs.keys()) {
        const removed = cache.get(id)
        if (removed && !drawing.getElementById(id)) restore(removed, id)
      }
    }
  }

  call (ev, arg) {
    if (this.events[ev]) {
      return this.events[ev](window, arg)
    }
    return undefined
  }

  /**
   * Attaches a callback function to an event.
   * @function module:svgcanvas.SvgCanvas#bind
   * @param  {string} ev - String indicating the name of the event
   * @param {module:svgcanvas.EventHandler} f - The callback function to bind to the event
   * @returns {module:svgcanvas.EventHandler} The previous event
   */
  bind (ev, f) {
    const old = this.events[ev]
    this.events[ev] = f
    return old
  }

  /**
   * Flash the clipboard data momentarily on localStorage so all tabs can see.
   * @returns {void}
   */
  flashStorage () {
    if (!this.syncClipboard || this.clipboardInMemory !== undefined || !this.hasClipboardData()) return

    tryClipboardStorage(() => {
      localStorage.setItem(CLIPBOARD_ID, this.getClipboardData())
      setTimeout(() => {
        tryClipboardStorage(() => localStorage.removeItem(CLIPBOARD_ID))
      }, 1)
    })
  }

  /**
   * Selects only the given elements, shortcut for `clearSelection(); addToSelection()`.
   * @function module:svgcanvas.SvgCanvas#selectOnly
   * @param {Element[]} elems - an array of DOM elements to be selected
   * @param {boolean} showGrips - Indicates whether the resize grips should be shown
   * @returns {void}
   */
  selectOnly (elems, showGrips) {
    this.clearSelection(true)
    this.addToSelection(elems, showGrips)
  }

  /**
   * Removes elements from the selection.
   * @function module:svgcanvas.SvgCanvas#removeFromSelection
   * @param {Element[]} elemsToRemove - An array of elements to remove from selection
   * @returns {void}
   */
  removeFromSelection (elemsToRemove) {
    if (!this.selectedElements[0]) {
      return
    }
    if (!elemsToRemove.length) {
      return
    }

    const removed = new Set(elemsToRemove)
    const newSelectedItems = []
    const len = this.selectedElements.length
    for (let i = 0; i < len; ++i) {
      const elem = this.selectedElements[i]
      if (elem) {
        // keep the item
        if (!removed.has(elem)) {
          newSelectedItems.push(elem)
        } else {
          // remove the item and its selector
          this.selectorManager.releaseSelector(elem)
        }
      }
    }
    // the copy becomes the master now
    this.selectedElements = newSelectedItems
  }

  /**
   * Clears the selection, then selects all visible elements in the current layer,
   * or in the group that is being edited.
   * @function module:svgcanvas.SvgCanvas#selectAllInCurrentLayer
   * @returns {void}
   */
  selectAllInCurrentLayer () {
    if (!this.getCurrentDrawing().getCurrentLayer()) return
    this.currentMode = 'select'
    // Hidden shapes stay out, so that deleting or moving everything leaves them alone
    this.clearSelection(true)
    this.invertSelection()
  }

  /**
   * Toggle the selection of visible objects in the active layer or group.
   * @function module:svgcanvas.SvgCanvas#invertSelection
   * @returns {void}
   */
  invertSelection () {
    const parent = this.currentGroup || this.getCurrentDrawing().getCurrentLayer()
    if (!parent) return
    for (let node = parent; node; node = node.parentElement) {
      if (getComputedStyle(node).display === 'none') return
    }
    const selected = new Set(this.getSelectedElements())
    const remaining = []
    for (const child of parent.children) {
      if (!child.matches(visElems + ',switch')) continue
      const target = child.localName === 'a' && child.children.length === 1
        ? child.firstElementChild
        : child
      if (!target.getBBox) continue
      const visible = isVisibleArtwork(child)
      const wasSelected = selected.has(target) || selected.has(child)
      // Invert only visible objects. A hidden selection stays as it was.
      if (visible !== wasSelected) remaining.push(selected.has(child) ? child : target)
    }
    this.currentMode = 'select'
    if (remaining.length) this.selectOnly(remaining, true)
    else this.clearSelection()
  }

  getOpacity () {
    return this.curShape.opacity
  }

  /**
   * @function module:svgcanvas.SvgCanvas#getSnapToGrid
   * @returns {boolean} The current snap to grid setting
   */
  getSnapToGrid () {
    return this.curConfig.gridSnapping
  }

  /**
   * @function module:svgcanvas.SvgCanvas#getVersion
   * @returns {string} A string which describes the revision number of SvgCanvas.
   */
  getVersion () {
    return 'svgcanvas.js ($Rev$)'
  }

  /**
   * Update interface strings with given values.
   * @function module:svgcanvas.SvgCanvas#setUiStrings
   * @param {module:path.uiStrings} strs - Object with strings (see the [locales API]{@link module:locale.LocaleStrings} and the [tutorial]{@tutorial LocaleDocs})
   * @returns {void}
   */
  setUiStrings (strs) {
    Object.assign(this.uiStrings, strs.notification)
    pathModule.setUiStrings(strs)
  }

  /**
   * Update configuration options with given values.
   * @function module:svgcanvas.SvgCanvas#setConfig
   * @param {module:SVGEditor.Config} opts - Object with options
   * @returns {void}
   */
  setConfig (opts) {
    Object.assign(this.curConfig, opts)
  }

  /**
   * @function module:svgcanvas.SvgCanvas#getDocumentTitle
   * @returns {string|void} The current document title or an empty string if not found
   */
  getDocumentTitle () {
    return this.getTitle(this.svgContent)
  }

  /**
   * @function module:svgcanvas.SvgCanvas#getPageOrigin
   * @returns {module:math.XYObject} Top left corner of the page, in the drawing's own coordinates
   */
  getPageOrigin () {
    // Keep decimal coordinates intact and ignore the entire box if it is malformed.
    const box = this.svgContent.getAttribute('viewBox') || ''
    const values = box.trim().split(/\s*,\s*|\s+/).map(n => /^[+\d.e-]+$/i.test(n) ? Number(n) : NaN)
    const [x, y, width, height] = values
    return values.length === 4 && values.every(Number.isFinite) && width > 0 && height > 0
      ? { x, y }
      : { x: 0, y: 0 }
  }

  getOffset () {
    return {
      x: Number(this.svgContent.getAttribute('x')),
      y: Number(this.svgContent.getAttribute('y'))
    }
  }

  getColor (type) {
    return this.curProperties[type]
  }

  setStrokePaint (paint) {
    this.setPaint('stroke', paint)
  }

  /**
   * @function module:svgcanvas.SvgCanvas#setFillPaint
   * @param {module:jGraduate~Paint} paint
   * @returns {void}
   */
  setFillPaint (paint) {
    this.setPaint('fill', paint)
  }

  /**
   * @function module:svgcanvas.SvgCanvas#getStrokeWidth
   * @returns {Float|string} The current stroke-width value
   */
  getStrokeWidth () {
    return this.curProperties.stroke_width
  }

  /**
   * @function module:svgcanvas.SvgCanvas#getStyle
   * @returns {module:svgcanvas.StyleOptions} current style options
   */
  getStyle () {
    return this.curShape
  }

  /**
   * Sets the given opacity on the current selected elements.
   * @function module:svgcanvas.SvgCanvas#setOpacity
   * @param {string} val
   * @returns {void}
   */
  setOpacity (val) {
    this.curShape.opacity = val
    const elements = this.getSelectedElements().filter(Boolean)
    this.undoMgr.beginUndoableChange('opacity', elements)
    this.changeSelectedAttributeNoUndo('opacity', val, elements)
    const command = this.undoMgr.finishUndoableChange()

    // A class or inline style can win over the presentation attribute.
    // Read all computed values before writing styles on a large selection.
    const requested = parseOpacity(String(val))
    const overridden = elem => Math.abs(Number(getComputedStyle(elem).opacity) - requested) > 1e-6
    const styled = elements.filter(overridden)
    if (styled.length) {
      this.undoMgr.beginUndoableChange('style', styled)
      for (const elem of styled) {
        elem.style.setProperty('opacity', String(val), elem.style.getPropertyPriority('opacity'))
      }
      for (const elem of styled.filter(overridden)) elem.style.setProperty('opacity', String(val), 'important')
      const styles = this.undoMgr.finishUndoableChange()
      if (!styles.isEmpty()) command.addSubCommand(styles)
    }
    if (!command.isEmpty()) this.undoMgr.addCommandToHistory(command)
  }

  /**
   * @function module:svgcanvas.SvgCanvas#getFillOpacity
   * @returns {Float} the current fill opacity
   */
  getFillOpacity () {
    return this.curShape.fill_opacity
  }

  /**
   * @function module:svgcanvas.SvgCanvas#getStrokeOpacity
   * @returns {string} the current stroke opacity
   */
  getStrokeOpacity () {
    return this.curShape.stroke_opacity
  }

  /**
   * Sets the current fill/stroke opacity.
   * @function module:svgcanvas.SvgCanvas#setPaintOpacity
   * @param {string} type - String with "fill" or "stroke"
   * @param {Float} val - Float with the new opacity value
   * @param {boolean} preventUndo - Indicates whether or not this should be an undoable action
   * @returns {void}
   */
  setPaintOpacity (type, val, preventUndo) {
    this.curShape[`${type}_opacity`] = val
    if (!preventUndo) {
      this.changeSelectedAttribute(`${type}-opacity`, val)
    } else {
      this.changeSelectedAttributeNoUndo(`${type}-opacity`, val)
    }
  }

  /**
   * Gets the current fill/stroke opacity.
   * @function module:svgcanvas.SvgCanvas#getPaintOpacity
   * @param {"fill"|"stroke"} type - String with "fill" or "stroke"
   * @returns {Float} Fill/stroke opacity
   */
  getPaintOpacity (type) {
    return type === 'fill' ? this.getFillOpacity() : this.getStrokeOpacity()
  }

  /**
   * Gets the `stdDeviation` blur value of the given element.
   * @function module:svgcanvas.SvgCanvas#getBlur
   * @param {Element} elem - The element to check the blur value for
   * @returns {string} stdDeviation blur attribute value
   */
  getBlur (elem) {
    let val = 0
    if (elem) {
      const filterUrl = elem.getAttribute('filter')
      if (filterUrl) {
        const filterElem = getRefElem(filterUrl)
        const blurElem = filterElem && getFeGaussianBlur(filterElem)
        if (blurElem) {
          val = blurElem.getAttribute('stdDeviation')
        }
      }
    }
    return val
  }

  /**
   * Sets a given URL to be a "last good image" URL.
   * @function module:svgcanvas.SvgCanvas#setGoodImage
   * @param {string} val
   * @returns {void}
   */
  setGoodImage (val) {
    this.lastGoodImgUrl = val
  }

  /**
   * Returns the current drawing as raw SVG XML text.
   * @function module:svgcanvas.SvgCanvas#getSvgString
   * @returns {string} The current drawing as raw SVG XML text.
   */
  getSvgString () {
    this.saveOptions.apply = false
    return this.svgCanvasToString()
  }

  /**
   * This function determines whether to use a nonce in the prefix, when
   * generating IDs for future documents in SVG-Edit.
   * If you're controlling SVG-Edit externally, and want randomized IDs, call
   * this BEFORE calling `svgCanvas.setSvgString`.
   * @function module:svgcanvas.SvgCanvas#randomizeIds
   * @param {boolean} [enableRandomization] If true, adds a nonce to the prefix. Thus
   * `svgCanvas.randomizeIds() <==> svgCanvas.randomizeIds(true)`
   * @returns {void}
   */
  randomizeIds (enableRandomization) {
    if (arguments.length > 0 && enableRandomization === false) {
      draw.randomizeIds(false, this.getCurrentDrawing())
    } else {
      draw.randomizeIds(true, this.getCurrentDrawing())
    }
  }

  /**
   * Convert selected element to a path, or get the BBox of an element-as-path.
   * @function module:svgcanvas.SvgCanvas#convertToPath
   * @todo (codedread): Remove the getBBox argument and split this function into two.
   * @param {Element} elem - The DOM element to be converted
   * @param {boolean} getBBox - Boolean on whether or not to only return the path's BBox
   * @returns {void|DOMRect|false|SVGPathElement|null} If the getBBox flag is true, the resulting path's bounding box object.
   * Otherwise the resulting path element is returned.
   */
  convertToPath (elem, getBBox) {
    // if elems not given, recursively call convertPath for all selected elements.
    if (!elem) {
      const elems = this.selectedElements
      elems.forEach(el => {
        if (el) {
          this.convertToPath(el)
        }
      })
      return undefined
    }
    if (getBBox) {
      return getBBoxOfElementAsPath(
        elem,
        this.addSVGElementsFromJson,
        this.pathActions
      )
    }
    return convertToPath(elem, { visibility: 'hidden' }, this) // call convertToPath from utilities.js
  }

  /**
   * Removes all selected elements from the DOM and adds the change to the
   * history stack. Remembers removed elements on the clipboard.
   * @function module:svgcanvas.SvgCanvas#cutSelectedElements
   * @returns {void}
   */
  cutSelectedElements () {
    this.copySelectedElements()
    this.deleteSelectedElements()
  }

  initializeSvgCanvasMethods () {
    this.getJsonFromSvgElements = getJsonFromSvgElements
    this.addSVGElementsFromJson = data => createElementFromJson(this, data)
    this.clearSvgContentElement = () => clearSvgContentElementInit(this)
    this.textActions = textActionsInit(this)
    this.getStrokedBBox = (elems, reference) => {
      if (reference && elems?.length === 1 && elems[0].parentElement !== reference) {
        const bounds = getStrokedBBoxIn(elems[0], reference)
        if (bounds) return bounds
      }
      return getStrokedBBoxDefaultVisible(elems, this)
    }
    this.getVisibleElements = parent => getVisibleElements(parent, this)
    this.stringToHTML = stringToHTML
    this.insertChildAtIndex = insertChildAtIndex
    this.getClosest = getClosest
    this.getParents = getParents
    this.isLayer = draw.Layer.isLayer
    this.matrixMultiply = matrixMultiply
    this.hasMatrixTransform = hasMatrixTransform
    this.transformListToTransform = transformListToTransform
    // Use this drawing even after another canvas has initialized the units module.
    this.convertToNum = (attr, val, container = this, elem) => convertToNum(attr, val, container, elem)
    this.convertUnit = (val, unit, digits = this.getRoundDigits()) => convertUnit(val, unit || this.getBaseUnit(), digits)
    this.findDefs = () => findDefs(this.svgContent)
    this.getUrlFromAttr = getUrlFromAttr
    this.getHref = getHref
    this.setHref = setHref
    this.getBBox = utilsGetBBox
    this.getRotationAngle = (elem, toRad) => {
      const selected = elem || this.getSelectedElements()[0]
      return selected ? getRotationAngle(selected, toRad) : 0
    }
    this.getElement = id => this.svgroot.getElementById(id)
    this.getRefElem = getRefElem
    this.assignAttributes = assignAttributes
    this.cleanupElement = cleanupElement
    this.remapElement = (elem, changes, matrix) => remapElement(elem, changes, matrix, this)
    this.recalculateDimensions = elem => recalculateDimensions(elem, this)
    this.sanitizeSvg = sanitizeSvg
    this.pasteElements = pasteElementsMethod.bind(null, this)
    this.identifyLayers = () => draw.identifyLayers(this)
    this.createLayer = (name, hrService) => draw.createLayer(name, hrService, this)
    this.cloneLayer = (name, hrService) => draw.cloneLayer(name, hrService, this)
    this.deleteCurrentLayer = () => draw.deleteCurrentLayer(this)
    this.setCurrentLayer = name => draw.setCurrentLayer(name, this)
    this.renameCurrentLayer = newName => draw.renameCurrentLayer(newName, this)
    this.setCurrentLayerPosition = newPos => draw.setCurrentLayerPosition(newPos, this)
    this.indexCurrentLayer = () => draw.indexCurrentLayer(this)
    this.setLayerVisibility = (layerName, bVisible) => draw.setLayerVisibility(layerName, bVisible, this)
    this.canMoveSelectedToLayer = layerName => draw.canMoveSelectedToLayer(layerName, this)
    this.moveSelectedToLayer = layerName => draw.moveSelectedToLayer(layerName, this)
    this.mergeLayer = hrService => draw.mergeLayer(hrService, this)
    this.mergeAllLayers = hrService => draw.mergeAllLayers(hrService, this)
    this.leaveContext = () => draw.leaveContext(this)
    this.setContext = elem => draw.setContext(elem, this)
    this.changeSelectedAttributeNoUndo = (attr, val, elems) => changeSelectedAttributeNoUndoMethod(attr, val, elems, this)

    /**
     * Change the given/selected element and add the original value to the history stack.
     * If you want to change all `selectedElements`, ignore the `elems` argument.
     * If you want to change only a subset of `selectedElements`, then send the
     * subset to this function in the `elems` argument.
     * @function module:svgcanvas.SvgCanvas#changeSelectedAttribute
     * @param {string} attr - String with the attribute name
     * @param {string|Float} val - String or number with the new attribute value
     * @param {Element[]} [elems] - The DOM elements to apply the change to
     * @returns {void}
     */
    this.changeSelectedAttribute = (attr, val, elems) => changeSelectedAttributeMethod(attr, val, elems, this)
    this.setBlurNoUndo = setBlurNoUndo // Sets the `stdDeviation` blur value on the selected element without being undoable.
    this.setBlurOffsets = setBlurOffsets // Sets the `x`, `y`, `width`, `height` values of the filter element in order to make the blur not be clipped. Removes them if not neeeded.
    this.setBlur = setBlur // Adds/updates the blur filter to the selected element.
    this.smoothControlPoints = pathModule.smoothControlPoints
    this.getTypeMap = getTypeMap
    this.history = history // object with all histor methods
    this.NS = NS
    this.$id = $id
    this.$qq = $qq
    this.$qa = $qa
    this.$click = $click
    this.encode64 = encode64
    this.decode64 = decode64
    this.mergeDeep = mergeDeep
  }

  /**
   * Creates modeChange event, adds it as an svgCanvas property
   * **/
  modeChangeEvent () {
    const modeEvent = new CustomEvent('modeChange', { detail: { getMode: () => this.getMode() } })
    this.modeEvent = modeEvent
  }
} // End class

// attach utilities function to the class that are used by SvgEdit so
// we can avoid using the whole utilities.js file in svgEdit.js
SvgCanvas.$id = $id
SvgCanvas.$qq = $qq
SvgCanvas.$qa = $qa
SvgCanvas.$click = $click
SvgCanvas.encode64 = encode64
SvgCanvas.decode64 = decode64
SvgCanvas.mergeDeep = mergeDeep
SvgCanvas.getClosest = getClosest
SvgCanvas.getParents = getParents
SvgCanvas.Paint = Paint
SvgCanvas.getTypeMap = getTypeMap
SvgCanvas.convertToNum = convertToNum
SvgCanvas.isValidUnit = isValidUnit
SvgCanvas.convertUnit = convertUnit

export default SvgCanvas
