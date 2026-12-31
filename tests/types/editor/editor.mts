import type { BBox, HistoryCommand, IssueCode, RasterExportResult } from '@svgedit/svgcanvas'
import Editor, { type EditorConfig } from 'svgedit'

const container = document.getElementById('container')
const editor = new Editor(container)
const config: EditorConfig = {
  dimensions: [320, 240],
  initFill: { color: '0000ff' },
  noDefaultExtensions: true,
  extensions: [],
  userExtensions: [{ pathName: './extensions/sample.js', config: { label: 'embed' } }]
}
editor.setConfig(config, { allowInitialUserOverride: true })
const started: Promise<void> = editor.init()
await started
editor.addContextMenuItem({ id: 'inspect', label: 'Inspect', action () { editor.svgCanvas?.getSelectedElements() } })
editor.setBackground('#fff', 'tracing.png')
editor.svgCanvas?.setConfig({ show_outside_canvas: false, selectNew: false })
await editor.loadFromString('<svg xmlns="http://www.w3.org/2000/svg"/>')
const drawing: string | undefined = editor.svgCanvas?.getSvgString()
void drawing
const fragment: string | undefined = editor.svgCanvas?.getSvgFragment([])
void fragment
if (editor.svgCanvas) {
  type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends
    (<T>() => T extends B ? 1 : 2) ? true : false
  type Assert<T extends true> = T
  type CurrentIdIsString = Assert<Equal<ReturnType<typeof editor.svgCanvas.getId>, string>>
  type NextIdIsString = Assert<Equal<ReturnType<typeof editor.svgCanvas.getNextId>, string>>
  const importedShapes: Element[] | null = editor.svgCanvas.importSvgAsShapes(drawing ?? '', { centerOnPage: true })
  void importedShapes
  const aligned = editor.svgCanvas.alignSelectedElements('c', 'page', false)
  type AlignmentResult = Assert<Equal<typeof aligned, HistoryCommand | undefined>>
  const label: string | undefined = aligned?.getText()
  void label
  editor.svgCanvas.alignSelectedElements('bottom', 'largest')
  editor.svgCanvas.alignSelectedElements('dh', 'selected')
  editor.svgCanvas.alignSelectedElements('distrib_verti', 'smallest')
  editor.svgCanvas.flipSelectedElements(-1, 1)
  editor.svgCanvas.flipSelectedElements(1, -1)
  const moved = editor.svgCanvas.moveSelectedElements(10, 20)
  type MoveResult = Assert<Equal<typeof moved, HistoryCommand | undefined>>
  // @ts-expect-error Unknown alignment
  editor.svgCanvas.alignSelectedElements('diagonal', 'page')
  // @ts-expect-error Unknown reference
  editor.svgCanvas.alignSelectedElements('l', 'window')
  // @ts-expect-error Undo flag must be a boolean
  editor.svgCanvas.alignSelectedElements('t', 'page', 'false')
  // @ts-expect-error Flip factors must be numeric
  editor.svgCanvas.flipSelectedElements('horizontal', 1)
  const visible = editor.svgCanvas.getVisibleElements(editor.svgCanvas.getSvgContent())
  editor.svgCanvas.selectAllInCurrentLayer()
  const selected = editor.svgCanvas.getSelectedElements()
  type SelectedElements = Assert<Equal<typeof selected, Element[]>>
  editor.svgCanvas.removeFromSelection(selected)
  editor.svgCanvas.addToSelection(visible)
  editor.svgCanvas.addToSelection(visible, true)
  const shapes = editor.svgCanvas.getSvgContent().querySelectorAll('rect')
  editor.svgCanvas.addToSelection(shapes)
  // @ts-expect-error Selection uses the receiving canvas and takes no canvas override.
  editor.svgCanvas.addToSelection(visible, undefined, editor.svgCanvas)
  // @ts-expect-error Selection takes a list of elements.
  editor.svgCanvas.addToSelection(visible[0])
  // @ts-expect-error The resize grips flag must be boolean.
  editor.svgCanvas.addToSelection(visible, 'true')
  // @ts-expect-error Removing a selection needs elements, not IDs.
  editor.svgCanvas.removeFromSelection(['shape'])
  // @ts-expect-error Select all uses the current layer.
  editor.svgCanvas.selectAllInCurrentLayer('Layer 1')
  const bounds = editor.svgCanvas.getStrokedBBox(visible)
  type VisibleElements = Assert<Equal<typeof visible, Element[]>>
  type StrokedBounds = Assert<Equal<typeof bounds, BBox | false | null>>
  if (bounds) {
    const right: number = bounds.x + bounds.width
    void right
  }
  editor.svgCanvas.getVisibleElements()
  editor.svgCanvas.getStrokedBBox()
  const layer = editor.svgCanvas.getSvgContent()
  editor.svgCanvas.getStrokedBBox([visible[0]], layer)
  // @ts-expect-error A reference frame is supported for one target at a time.
  editor.svgCanvas.getStrokedBBox([visible[0], visible[1]], layer)
  // @ts-expect-error Pass a list of elements, not a single element.
  editor.svgCanvas.getStrokedBBox(visible[0])
  editor.svgCanvas.getId()
  editor.svgCanvas.getNextId()
  // @ts-expect-error The drawing chooses the next ID.
  editor.svgCanvas.getNextId('prefix')

  const canvas = editor.svgCanvas
  canvas.setColor('fill', '#336699')
  canvas.setColor('stroke', 'none', true)
  canvas.setStrokeWidth(1.5)
  canvas.setOpacity('0.75')
  canvas.setOpacity(1)
  canvas.setPaintOpacity('fill', 0.5)
  canvas.setPaintOpacity('stroke', 1, false)
  const fill = canvas.getColor('fill')
  const width = canvas.getStrokeWidth()
  type Color = Assert<Equal<typeof fill, string | null>>
  type Width = Assert<Equal<typeof width, number | string | null>>
  type Opacity = Assert<Equal<ReturnType<typeof canvas.getOpacity>, number | string>>
  const alpha = canvas.getPaintOpacity('stroke')
  type PaintOpacity = Assert<Equal<typeof alpha, number | string | null>>
  type FillOpacity = Assert<Equal<ReturnType<typeof canvas.getFillOpacity>, typeof alpha>>
  type StrokeOpacity = Assert<Equal<ReturnType<typeof canvas.getStrokeOpacity>, typeof alpha>>
  // @ts-expect-error Only fill and stroke have paint colors.
  canvas.setColor('background', 'red')
  // @ts-expect-error Paint opacity takes a number.
  canvas.setPaintOpacity('stroke', '50%')
  // @ts-expect-error The undo flag must be boolean.
  canvas.setColor('fill', 'red', 1)

  canvas.setDocumentDescription(canvas.getDocumentDescription())
  const textElement = canvas.addSVGElementsFromJson({
    element: 'text',
    attr: { x: 20, fill: 'blue' },
    children: ['Hello ', { element: 'tspan', children: ['world'] }]
  })
  type TextElement = Assert<Equal<typeof textElement, Element>>
  const snapshot = canvas.getJsonFromSvgElements(textElement)
  type Snapshot = Assert<Equal<typeof snapshot, import('@svgedit/svgcanvas').SVGElementSnapshot>>
  type Attribute = Assert<Equal<typeof snapshot.attr.x, string>>
  const restored = canvas.addSVGElementsFromJson(snapshot)
  type Restored = Assert<Equal<typeof restored, Element>>
  const text = canvas.addSVGElementsFromJson('plain text')
  type TextNode = Assert<Equal<typeof text, Text>>
  const contents = canvas.getJsonFromSvgElements(text)
  type Contents = Assert<Equal<typeof contents, string>>
  const child = snapshot.children[0]
  const mixed = canvas.addSVGElementsFromJson(child)
  type Child = Assert<Equal<typeof mixed, Element | Text>>
  const comment = canvas.getJsonFromSvgElements(document.createComment('note'))
  type Ignored = Assert<Equal<typeof comment, null>>
  const context: Pick<import('@svgedit/svgcanvas').EditorContext, 'addSVGElementsFromJson'> = canvas
  const group = context.addSVGElementsFromJson({ element: 'g', attr: { opacity: 1 }, children: ['label'] })
  const caption = context.addSVGElementsFromJson('text')
  type Group = Assert<Equal<typeof group, Element>>
  type Caption = Assert<Equal<typeof caption, Text>>
  // @ts-expect-error Element descriptions need a tag name.
  canvas.addSVGElementsFromJson({ attr: { x: 20 } })
  // @ts-expect-error Nested children must be text or element descriptions.
  canvas.addSVGElementsFromJson({ element: 'g', children: [42] })
}
editor.svgCanvas?.cloneSelectedElements(20, 20)
// @ts-expect-error Clone offsets must be numbers.
editor.svgCanvas?.cloneSelectedElements('20', 20)

if (editor.svgCanvas) {
  editor.svgCanvas.setSvgOption('round_digits', 4)
  const exported: string = editor.svgCanvas.svgCanvasToString(true)
  void exported
  editor.svgCanvas.setSvgOption('geometry_precision', 3)
  editor.svgCanvas.setSvgOption('transform_precision', undefined)
  const geometry: number | undefined = editor.svgCanvas.getSvgOption().geometry_precision
  const transform: number | undefined = editor.svgCanvas.getSvgOption().transform_precision
  const applies: boolean | undefined = editor.svgCanvas.getSvgOptionApply()
  const images: 'embed' | 'ref' | undefined = editor.svgCanvas.getSvgOptionImages()
  void [geometry, transform, applies, images]
  // @ts-expect-error Precision takes a number or undefined, not a string.
  editor.svgCanvas.setSvgOption('transform_precision', '3')
  editor.svgCanvas.setSvgOption('images', 'embed')
  editor.svgCanvas.setSvgOption('images', 'ref')
  editor.svgCanvas.setSvgOption('apply', true)
  // @ts-expect-error The number of decimal places must be numeric.
  editor.svgCanvas.setSvgOption('round_digits', '4')
  // @ts-expect-error Image saving supports only embedding and referencing.
  editor.svgCanvas.setSvgOption('images', 'inline')
  // @ts-expect-error The apply flag must be boolean.
  editor.svgCanvas.setSvgOption('apply', 'true')
  const embedded = await editor.svgCanvas.embedImage('image.png')
  false satisfies typeof embedded
  '' satisfies typeof embedded
  if (embedded !== false) embedded satisfies string
  // @ts-expect-error A resolved image may also be false; it is not an element.
  embedded satisfies Element
  const pngExport = editor.svgCanvas.rasterExport()
  const jpegExport = editor.svgCanvas.rasterExport('JPEG', 0.8, 'Preview', { avoidEvent: true })
  pngExport satisfies Promise<RasterExportResult>
  jpegExport satisfies Promise<RasterExportResult>
  const png = await pngExport
  const jpeg = await jpegExport
  const codes: IssueCode[] = png.issueCodes
  void codes
  // @ts-expect-error An unknown result property must not be accepted, even via Promise<any>.
  void jpeg.unknownProperty
  const urls: string[] = [png.datauri, jpeg.bloburl]
  void urls
  URL.revokeObjectURL(png.bloburl)
  URL.revokeObjectURL(jpeg.bloburl)
  // @ts-expect-error PDF is not a raster format.
  await editor.svgCanvas.rasterExport('PDF')
  // @ts-expect-error Quality must be numeric.
  await editor.svgCanvas.rasterExport('WEBP', 'high')
}

// @ts-expect-error The override controls belong to the second argument.
editor.setConfig({ allowInitialUserOverride: true })
// @ts-expect-error A drawing needs two dimensions.
editor.setConfig({ dimensions: [320] })
// @ts-expect-error Custom extensions need their module path.
editor.setConfig({ userExtensions: ['example.js'] })
// @ts-expect-error The canvas is nullable until initialized.
editor.svgCanvas.getSvgString()
