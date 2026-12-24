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
editor.setBackground('#fff', 'tracing.png')
editor.svgCanvas?.setConfig({ show_outside_canvas: false, selectNew: false })
await editor.loadFromString('<svg xmlns="http://www.w3.org/2000/svg"/>')
const drawing: string | undefined = editor.svgCanvas?.getSvgString()
void drawing
editor.svgCanvas?.cloneSelectedElements(20, 20)
// @ts-expect-error Clone offsets must be numbers.
editor.svgCanvas?.cloneSelectedElements('20', 20)

// @ts-expect-error The override controls belong to the second argument.
editor.setConfig({ allowInitialUserOverride: true })
// @ts-expect-error A drawing needs two dimensions.
editor.setConfig({ dimensions: [320] })
// @ts-expect-error Custom extensions need their module path.
editor.setConfig({ userExtensions: ['example.js'] })
// @ts-expect-error The canvas is nullable until initialized.
editor.svgCanvas.getSvgString()
