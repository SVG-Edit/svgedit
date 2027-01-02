import { test, expect } from './fixtures.js'
import { openMainMenu, visitAndApproveStorage } from './helpers.js'

test('an oversized BMP export shows its size limit without losing the drawing', async ({ page }) => {
  await visitAndApproveStorage(page)
  const pageErrors = []
  page.on('pageerror', error => pageErrors.push(error.message))

  const before = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="7" height="5">
      <rect id="shape" width="7" height="5" fill="red"/>
    </svg>`)
    const getResolution = canvas.getResolution
    const rasterExport = canvas.rasterExport
    // Exercise the actual memory guard without constructing a huge drawing or canvas.
    canvas.rasterExport = async (...args) => {
      canvas.getResolution = () => ({ ...getResolution.call(canvas), w: 9000, h: 9000 })
      try {
        return await rasterExport.apply(canvas, args)
      } finally {
        canvas.getResolution = getResolution
        canvas.rasterExport = rasterExport
      }
    }
    return {
      drawing: canvas.getSvgContent().outerHTML,
      undo: canvas.undoMgr.getUndoStackSize()
    }
  })

  await openMainMenu(page)
  await page.locator('#tool_export').click()
  await page.locator('#export_box select').selectOption('BMP')
  await page.locator('#export_ok').click()

  const alert = page.locator('se-elix-alert-dialog')
  await expect(alert).toContainText('BMP export exceeds 64 MiB. Reduce the image dimensions.')
  await alert.getByRole('button', { name: 'Ok', exact: true }).click()
  await expect(alert).toHaveCount(0)

  const result = await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    const { datauri, bloburl } = await canvas.rasterExport('BMP', 1, '', { avoidEvent: true })
    try {
      const bytes = new Uint8Array(await (await fetch(datauri)).arrayBuffer())
      const header = new DataView(bytes.buffer)
      return {
        drawing: canvas.getSvgContent().outerHTML,
        undo: canvas.undoMgr.getUndoStackSize(),
        signature: String.fromCharCode(bytes[0], bytes[1]),
        width: header.getInt32(18, true),
        height: header.getInt32(22, true)
      }
    } finally {
      URL.revokeObjectURL(bloburl)
    }
  })

  expect(result).toEqual({ ...before, signature: 'BM', width: 7, height: 5 })
  expect(pageErrors).toEqual([])
})
