import { test, expect } from './fixtures.js'
import { clickDrawing, setSvgSource, visitAndApproveStorage } from './helpers.js'

for (const format of ['PNG', 'PDF']) {
  test(`${format} includes edited form values and leaves the unfinished path on the canvas`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="200">
      <path id="done" d="M10 180H260" stroke="red"/>
      <foreignObject width="160" height="120">
        <div xmlns="http://www.w3.org/1999/xhtml">
          <input type="text" value="Before"/>
          <input type="checkbox"/>
          <textarea>East</textarea>
          <select><option>First</option><option>Second</option></select>
        </div>
      </foreignObject>
    </svg>`)
    await page.locator('#tool_path').click()
    await clickDrawing(page, 200, 40)
    await clickDrawing(page, 280, 80)
    const result = await page.evaluate(async format => {
      const canvas = window.svgEditor.svgCanvas
      const root = canvas.getSvgContent()
      const draft = canvas.getDrawnPath()
      const d = draft.getAttribute('d')
      root.querySelector('input').value = 'After'
      root.querySelector('[type=checkbox]').checked = true
      root.querySelector('textarea').value = 'West'
      root.querySelector('select').selectedIndex = 1
      const before = root.outerHTML
      const depth = canvas.undoMgr.getUndoStackSize()
      // Inspect the SVG used to render each output, including the PDF's image.
      const create = URL.createObjectURL
      let image
      URL.createObjectURL = blob => {
        if (blob.type.startsWith('image/svg+xml')) image = blob
        return create.call(URL, blob)
      }
      try {
        if (format === 'PDF') await canvas.exportPDF('', 'arraybuffer')
        else {
          const png = await canvas.rasterExport('PNG', 1, '', { avoidEvent: true })
          URL.revokeObjectURL(png.bloburl)
        }
      } finally {
        URL.createObjectURL = create
      }
      const svg = new DOMParser().parseFromString(await image.text(), 'image/svg+xml')
      return {
        paths: Array.from(svg.querySelectorAll('path'), el => el.id),
        editing: canvas.getDrawnPath() === draft && draft.getAttribute('d') === d,
        unchanged: before === root.outerHTML && canvas.undoMgr.getUndoStackSize() === depth,
        value: svg.querySelector('input').getAttribute('value'),
        checked: svg.querySelector('[type=checkbox]').hasAttribute('checked'),
        note: svg.querySelector('textarea').textContent,
        choice: svg.querySelector('option[selected]')?.textContent
      }
    }, format)
    expect(result).toEqual({
      paths: ['done'],
      editing: true,
      unchanged: true,
      value: 'After',
      checked: true,
      note: 'West',
      choice: 'Second'
    })
  })
}
