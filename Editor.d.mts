// The browser bundle includes this workspace canvas; use the declarations shipped with it.
import type SvgCanvas from './packages/svgcanvas/svgcanvas.js'
import type { Config as CanvasConfig } from './packages/svgcanvas/svgcanvas.js'

/** Options accepted by the editor's setConfig(), not all low-level canvas options. */
export interface EditorConfig extends Pick<CanvasConfig,
  | 'canvasName' | 'canvas_expansion' | 'initFill' | 'initStroke' | 'text'
  | 'initOpacity' | 'initTool' | 'wireframe' | 'showlayers' | 'no_save_warning'
  | 'imgPath' | 'dimensions' | 'gridSnapping' | 'gridColor' | 'baseUnit'
  | 'snappingStep' | 'extensions'
> {
  extPath?: string
  userExtensions?: { pathName: string; config?: unknown }[]
  allowedOrigins?: string[]
  showRulers?: boolean
  showClipboardButtons?: boolean
  dynamicOutput?: boolean
  preventAllURLConfig?: boolean
  preventURLContentLoading?: boolean
  lockExtensions?: boolean
  noDefaultExtensions?: boolean
  noStorageOnLoad?: boolean
  forceStorage?: boolean
  emptyStorageOnDecline?: boolean
  avoidClientSide?: boolean
  avoidClientSideDownload?: boolean
  avoidClientSideOpen?: boolean
  exportWindowType?: 'new' | 'same'
  showGrid?: boolean
  layerView?: boolean
  lang?: string
  bkgd_color?: string
  img_save?: 'embed' | 'ref'
}

/** Public embedding API. The editor runs in a browser with a sized container. */
export default class Editor {
  constructor(container?: HTMLElement | null)
  /** Null until initialization creates the drawing canvas. */
  readonly svgCanvas: SvgCanvas | null
  setConfig(options: EditorConfig, settings?: { overwrite?: boolean; allowInitialUserOverride?: boolean }): void
  init(): Promise<void>
  /** Add a canvas command after init(). The optional shortcut is display text. */
  addContextMenuItem(item: { id: string; label: string; shortcut?: string; action: () => void }): void
  /** Set the background color and image after initialization. An empty URL removes the image. */
  setBackground(color: string, url: string): void
  /**
   * Queued callbacks run during initialization; their return values are not forwarded.
   * Register them before init(), not from inside another queued callback.
   */
  ready<T>(callback: () => T): Promise<Awaited<T> | void>
  loadFromString(svg: string, options?: { noAlert?: boolean }): Promise<void>
  loadFromDataURI(uri: string, options?: { noAlert?: boolean }): Promise<void>
  loadFromURL(url: string, options?: { cache?: boolean; noAlert?: boolean }): Promise<string | void>
}
