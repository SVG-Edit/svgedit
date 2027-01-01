/**
 * TypeScript definitions for @svgedit/svgcanvas
 * @module @svgedit/svgcanvas
 */

// Core types
export interface SVGElementJSON {
  element: string
  attr: Record<string, string>
  curStyles?: boolean
  children?: SVGElementJSON[]
  namespace?: string
}

export interface SVGElementInput extends Omit<SVGElementJSON, 'attr' | 'children'> {
  attr?: Record<string, string | number | undefined>
  children?: Array<SVGElementInput | string>
}

/** DOM attributes are read back as strings. Text nodes keep their position among the children. */
export interface SVGElementSnapshot {
  element: string
  /** Set for elements that are not SVG, such as HTML in a foreignObject */
  namespace?: string
  attr: Record<string, string>
  children: Array<SVGElementSnapshot | string>
}

export interface Config {
  canvasName?: string
  canvas_expansion?: number
  initFill?: {
    color?: string
    opacity?: number
  }
  initStroke?: {
    width?: number
    color?: string
    opacity?: number
  }
  text?: {
    stroke_width?: number
    font_size?: number
    font_family?: string
  }
  selectionColor?: string
  imgPath?: string
  extensions?: string[]
  initTool?: string
  wireframe?: boolean
  showlayers?: boolean
  no_save_warning?: boolean
  imgImport?: boolean
  baseUnit?: string
  snappingStep?: number
  gridSnapping?: boolean
  gridColor?: string
  dimensions?: [number, number]
  initOpacity?: number
  colorPickerCSS?: string | null
  initRight?: string
  initBottom?: string
  show_outside_canvas?: boolean
  selectNew?: boolean
}

export interface Resolution {
  w: number
  h: number
  zoom?: number
}

export interface BBox {
  x: number
  y: number
  width: number
  height: number
}

export interface EditorContext {
  getSvgContent(): SVGSVGElement
  addSVGElementsFromJson: SvgCanvas['addSVGElementsFromJson']
  getSelectedElements(): Element[]
  getDOMDocument(): HTMLDocument
  getDOMContainer(): HTMLElement
  getSvgRoot(): SVGSVGElement
  getBaseUnit(): string
  getSnappingStep(): number | string
}

// Paint types
export interface PaintOptions {
  alpha?: number
  solidColor?: string
  type?: 'solidColor' | 'linearGradient' | 'radialGradient' | 'none'
}

// History command types
export interface HistoryCommand {
  getText(): string
  apply(handler: HistoryEventHandler): void | true
  unapply(handler: HistoryEventHandler): void | true
  elements(): Element[]
  type(): string
}

export interface HistoryEventHandler {
  handleHistoryEvent(eventType: string, cmd: HistoryCommand): void
}

export interface UndoManager {
  undo(): void
  redo(): void
  getUndoStackSize(): number
  getRedoStackSize(): number
  getNextUndoCommandText(): string
  getNextRedoCommandText(): string
  resetUndoStack(): void
}

// Logger types
export type LogLevel = 0 | 1 | 2 | 3 | 4

export interface Logger {
  LogLevel: {
    readonly NONE: 0
    readonly ERROR: 1
    readonly WARN: 2
    readonly INFO: 3
    readonly DEBUG: 4
  }
  setLogLevel(level: LogLevel): void
  setLoggingEnabled(enabled: boolean): void
  setLogPrefix(prefix: string): void
  error(message: string, error?: Error | any, context?: string): void
  warn(message: string, data?: any, context?: string): void
  info(message: string, data?: any, context?: string): void
  debug(message: string, data?: any, context?: string): void
  getConfig(): { currentLevel: LogLevel; enabled: boolean; prefix: string }
}

export type RasterFormat = 'PNG' | 'JPEG' | 'WEBP' | 'BMP' | 'ICO'

export type IssueCode = 'feGaussianBlur' | 'foreignObject' | '[stroke-dasharray]' | 'text'

export interface RasterExportResult {
  datauri: string
  bloburl: string
  svg: string
  issues: string[]
  issueCodes: IssueCode[]
  type: RasterFormat
  /** Requested MIME type. Browsers may encode unsupported formats as PNG. */
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/bmp'
  quality: number
  windowName: string
}

// Main SvgCanvas class
export default class SvgCanvas {
  constructor(container: HTMLElement, config?: Partial<Config>)
  
  // Core methods
  setConfig(options: Config): void
  setSvgOption(key: 'geometry_precision' | 'transform_precision', value: number | undefined): void
  setSvgOption(key: 'round_digits', value: number): void
  setSvgOption(key: 'images', value: 'embed' | 'ref'): void
  setSvgOption(key: 'apply', value: boolean): void
  getSvgOption(): {
    round_digits: number
    geometry_precision?: number
    transform_precision?: number
    images?: 'embed' | 'ref'
    apply?: boolean
  }
  getSvgOptionApply(): boolean | undefined
  getSvgOptionImages(): 'embed' | 'ref' | undefined
  getSvgContent(): SVGSVGElement
  getSvgRoot(): SVGSVGElement
  addSVGElementsFromJson(data: SVGElementInput): Element
  addSVGElementsFromJson(data: string): Text
  addSVGElementsFromJson(data: SVGElementInput | string): Element | Text
  getJsonFromSvgElements(node: Element): SVGElementSnapshot
  getJsonFromSvgElements(node: Text): string
  getJsonFromSvgElements(node: Comment | null): null
  getJsonFromSvgElements(node: Node | null): SVGElementSnapshot | string | null
  getId(): string
  getNextId(): string
  getSvgString(): string
  /** Serialize SVG; explicitly opt in to the possibly lossy SVG-save precision preferences. */
  svgCanvasToString(applyPrecision?: boolean): string
  getSvgFragment(elements: Element[]): string
  rasterExport(
    imgType?: RasterFormat,
    quality?: number,
    windowName?: string,
    opts?: { avoidEvent?: boolean }
  ): Promise<RasterExportResult>
  setSvgString(xmlString: string, options?: boolean | { preventUndo?: boolean, resetDocument?: boolean }): boolean
  /** Imports SVG into the current drawing and returns the inserted element, or null on failure. */
  importSvgString(
    xmlString: string,
    preserveDimension?: boolean,
    doNotUseExisting?: boolean,
    centerOnPage?: boolean
  ): Element | null
  /** Select editable top-level shapes in one undo step. Nested groups stay grouped. */
  importSvgAsShapes(xmlString: string, options?: { preserveDimension?: boolean, centerOnPage?: boolean }): Element[] | null
  getSelectedElements(): Element[]
  addToSelection(elements: ArrayLike<Element>, showGrips?: boolean): void
  removeFromSelection(elements: Element[]): void
  invertSelection(): void
  selectAllInCurrentLayer(): void
  clearSelection(noCall?: boolean): void
  selectOnly(elements: Element[], showGrips?: boolean): void
  getVisibleElements(parent?: Element): Element[]
  /** Measure a single nested target in another SVG element's coordinates. */
  getStrokedBBox(elements: [Element], reference: SVGGraphicsElement): BBox | false | null
  /** Defaults to visible elements. Returns false for an empty list and null if no bounds could be measured. */
  getStrokedBBox(elements?: Element[]): BBox | false | null
  getPageOrigin(): { x: number, y: number }
  getResolution(): Resolution
  getDocumentDescription(): string
  setDocumentDescription(description: string): void
  setResolution(width: number | string, height: number | string): boolean
  getZoom(): number
  setZoom(zoomLevel: number): void
  
  // Element manipulation
  /** Move by a zoom-adjusted offset along the parent axes. */
  moveSelectedElements(dx: number, dy: number, undoable?: boolean): HistoryCommand | undefined
  /** Pass false to apply the move without recording it in the undo stack. */
  alignSelectedElements(
    type: 'l' | 'left' | 'c' | 'center' | 'r' | 'right' | 't' | 'top' | 'm' | 'middle' | 'b' | 'bottom'
      | 'dh' | 'distrib_horiz' | 'dv' | 'distrib_verti',
    relativeTo: 'selected' | 'largest' | 'smallest' | 'page',
    undoable?: boolean
  ): HistoryCommand | undefined
  /** Use (-1, 1) for a horizontal flip or (1, -1) for a vertical flip. */
  flipSelectedElements(scaleX: number, scaleY: number): void
  /** Move through SVG group transforms in document units, ignoring zoom and snapping. A nested SVG viewport or singular parent cancels the move. */
  moveSelectedElementsInDocument(dx: number, dy: number, undoable?: boolean): HistoryCommand | undefined
  /** Width and height along the element's own axes, without its stroke. */
  getElementSize(elem: Element): { width: number, height: number } | null
  /** Resize the selected element from its top left corner. Returns whether the size changed. */
  setSelectedElementSize(width: number, height: number): boolean
  cloneSelectedElements(x: number, y: number): void
  deleteSelectedElements(): void
  cutSelectedElements(): void
  copySelectedElements(): void
  pasteElements(type?: string | (() => { x: number, y: number }), x?: number, y?: number): Promise<void>
  groupSelectedElements(type?: string, urlArg?: string): Element | null
  ungroupSelectedElement(g?: Element): void
  moveToTopSelectedElement(): void
  moveToBottomSelectedElement(): void
  moveUpDownSelected(dir: 'Up' | 'Down'): void
  
  // Path operations
  pathActions: {
    clear: () => void
    resetOrientation: (path: SVGPathElement) => boolean
    zoomChange: () => void
    getNodePoint: () => {x: number, y: number}
    linkControlPoints: (linkPoints: boolean) => void
    clonePathNode: () => void
    deletePathNode: () => void
    moveSelectedNodes: (dx: number, dy: number) => void
    smoothPolylineIntoPath: () => void
    setSegType: (type: number) => void
    moveNode: (attr: string, newValue: number) => void
    selectNode: (node?: Element) => void
    opencloseSubPath: () => void
  }
  
  // Layer operations
  getCurrentDrawing(): any
  getNumLayers(): number
  getLayer(name: string): any
  getCurrentLayerName(): string
  setCurrentLayer(name: string): boolean
  renameCurrentLayer(newName: string): boolean
  setCurrentLayerPosition(newPos: number): boolean
  setLayerVisibility(name: string, bVisible: boolean): void
  canMoveSelectedToLayer(layerName: string): boolean
  moveSelectedToLayer(layerName: string): boolean
  cloneLayer(name?: string): void
  deleteCurrentLayer(): boolean
  
  // Drawing modes
  setMode(name: string): void
  getMode(): string
  
  // Undo/Redo
  undoMgr: UndoManager
  
  // Events
  call(event: string, args?: any[]): void
  bind(event: string, callback: Function): void
  unbind(event: string, callback: Function): void
  
  // Drawing and selection styles. Missing SVG attributes can leave nulls after selection.
  getColor(type: 'fill' | 'stroke'): string | null
  setColor(type: 'fill' | 'stroke', value: string, preventUndo?: boolean): void
  getStrokeWidth(): number | string | null
  setStrokeWidth(value: number): void
  getOpacity(): number | string
  setOpacity(value: number | string): void
  getFillOpacity(): number | string | null
  getStrokeOpacity(): number | string | null
  getPaintOpacity(type: 'fill' | 'stroke'): number | string | null
  setPaintOpacity(type: 'fill' | 'stroke', value: number, preventUndo?: boolean): void

  // Attribute manipulation
  changeSelectedAttribute(attr: string, val: string | number, elems?: Element[]): void
  changeSelectedAttributeNoUndo(attr: string, val: string | number, elems?: Element[]): void
  
  // Canvas properties
  contentW: number
  contentH: number
  
  // Text operations
  textActions: any
  
  // Extensions
  addExtension(name: string, extFunc: Function): void
  
  // Export
  embedImage(src: string): Promise<string | false>
  
  // Other utilities
  getPrivateMethods(): any
}
