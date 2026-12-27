import { expect, test } from './fixtures.js'
import { openMainMenu, visitAndApproveStorage } from './helpers.js'

const artwork = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40" fill="red">
  <rect width="40" height="40"/>
  <g transform="translate(50 0)"><circle cx="20" cy="20" r="15" fill="blue"/></g>
</svg>`

test('import as shapes selects independent artwork and undoes the entire import', async ({ page }) => {
  await visitAndApproveStorage(page)
  await openMainMenu(page)
  const chooser = page.waitForEvent('filechooser')
  await page.locator('#tool_import_shapes').click({ modifiers: ['Shift'] })
  await (await chooser).setFiles({
    name: 'shapes.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(artwork)
  })
  const rect = page.locator('#svgcontent .layer > rect')
  const circle = page.locator('#svgcontent .layer > g > circle')
  await expect(rect).toHaveCSS('fill', 'rgb(255, 0, 0)')
  await expect(circle).toHaveCSS('fill', 'rgb(0, 0, 255)')
  await expect(page.locator('#svgcontent use, #svgcontent symbol')).toHaveCount(0)
  expect(await rect.evaluate(r => r.getBBox().width)).toBeCloseTo(40)
  const selected = await page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements().map(el => el.localName))
  expect(selected.sort()).toEqual(['g', 'rect'])

  await page.locator('#tool_undo').click()
  await expect(page.locator('#svgcontent rect, #svgcontent circle, #svgcontent use, #svgcontent symbol')).toHaveCount(0)
  await page.locator('#tool_redo').click()
  await expect(circle).toBeVisible()
  await rect.click()
  await page.locator('#palette #js-se-palette [data-rgb="#0000ff"]').click()
  await expect(rect).toHaveCSS('fill', 'rgb(0, 0, 255)')
})

test('editable import leaves a linked copy of the same file intact', async ({ page }) => {
  await visitAndApproveStorage(page)
  const result = await page.evaluate(svg => {
    const canvas = window.svgEditor.svgCanvas
    const linked = canvas.importSvgString(svg)
    const shapes = canvas.importSvgAsShapes(svg, { centerOnPage: true })
    const root = canvas.getSvgContent()
    const bounds = canvas.getStrokedBBox(shapes)
    const offset = bounds.x + bounds.width / 2 - canvas.getContentW() / 2
    const vertical = bounds.y + bounds.height / 2 - canvas.getContentH() / 2
    canvas.undoMgr.undo()
    const stillLinked = linked.isConnected && root.querySelector('symbol')?.id === canvas.getHref(linked).slice(1)
    canvas.undoMgr.redo()
    return { offset, vertical, stillLinked, restored: shapes.every(el => el.isConnected), links: root.querySelectorAll('use').length }
  }, artwork)
  expect(result.offset).toBeCloseTo(0)
  expect(result.vertical).toBeCloseTo(0)
  expect(result).toMatchObject({ stillLinked: true, restored: true, links: 1 })
})

test('edited gradient artwork survives save and reopen', async ({ page }) => {
  await visitAndApproveStorage(page)
  const pixels = await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40">
      <defs><linearGradient id="shade">
        <stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/>
      </linearGradient></defs>
      <rect width="100" height="40" fill="url(#shade)"/>
    </svg>`
    const [rect] = canvas.importSvgAsShapes(svg, { preserveDimension: true })
    rect.setAttribute('x', '10')
    canvas.setSvgString(canvas.getSvgString())
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(canvas.getSvgString())
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(image, 0, 0)
    return [5, 20, 100].map(x => [...ctx.getImageData(x, 20, 1, 1).data])
  })
  expect(pixels[0][3]).toBe(0)
  expect(pixels[1][0]).toBeGreaterThan(200)
  expect(pixels[2][2]).toBeGreaterThan(200)
})

test('empty import adds no artwork or undo step', async ({ page }) => {
  await visitAndApproveStorage(page)
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const before = canvas.undoMgr.getUndoStackSize()
    const shapes = canvas.importSvgAsShapes('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40"/>')
    return { shapes, delta: canvas.undoMgr.getUndoStackSize() - before }
  })
  expect(result).toEqual({ shapes: null, delta: 0 })
  await expect(page.locator('#svgcontent symbol, #svgcontent use')).toHaveCount(0)
})
