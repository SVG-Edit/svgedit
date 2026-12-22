import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('undo and redo restore the two states of an ungrouped symbol instance', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <defs>
      <symbol id="tile" viewBox="0 0 80 60" width="80" height="60">
        <rect width="80" height="60" fill="blue"/>
      </symbol>
    </defs>
    <use id="instance" href="#tile" x="100" y="80"/>
  </svg>`)

  const instance = page.locator('#instance')
  const symbol = page.locator('#tile')
  const artwork = page.locator('#svgcontent .layer > rect')

  await instance.click()
  await page.locator('#tool_unlink_use').click()
  await expect(instance).toHaveCount(0)
  await expect(symbol).toHaveCount(0)
  await expect(artwork).toHaveCount(1)

  await page.locator('#tool_undo').click()
  await expect(instance).toBeVisible()
  await expect(symbol).toHaveCount(1)
  await expect(artwork).toHaveCount(0)

  await page.locator('#tool_redo').click()
  await expect(instance).toHaveCount(0)
  await expect(symbol).toHaveCount(0)
  await expect(artwork).toHaveCount(1)
})

test('unlink preserves a user-space gradient shared by shapes of different widths', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="240"><g class="layer"><title>Layer 1</title></g></svg>')
  await page.locator('#main_button').click()
  const chooseFile = page.waitForEvent('filechooser')
  await page.locator('#tool_import').click()
  await (await chooseFile).setFiles({
    name: 'shared-gradient.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40">
      <defs><linearGradient id="fade" gradientUnits="userSpaceOnUse" gradientTransform="translate(5 2)" x1="0" y1="0" x2="100" y2="10">
        <stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/>
      </linearGradient><linearGradient id="accent" href="#fade" gradientUnits="objectBoundingBox" gradientTransform="translate(0)" x1="0" y1="0" x2="1" y2="0"/></defs>
      <line x1="5" x2="5" y1="0" y2="15" stroke="url(#fade)"/>
      <rect width="100" height="20" fill="url(#fade)"/>
      <rect x="40" y="20" width="60" height="20" fill="url(#fade)"/>
      <circle cx="20" cy="30" r="8" fill="url(#accent)"/>
    </svg>`)
  })

  const instance = page.locator('#svgcontent .layer > use')
  await expect(instance).toBeVisible()
  // Sample the saved artwork, not the editor's temporary selection handles.
  const sample = () => page.evaluate(async () => {
    const image = new Image()
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(window.svgEditor.svgCanvas.getSvgString())
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 400
    canvas.height = 240
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, 0, 0)
    return [[200, 110], [200, 130], [176, 128]].map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data))
  })
  const before = await sample()
  const expectSamePaint = async () => {
    const after = await sample()
    for (const [i, pixel] of before.entries()) {
      for (const [j, channel] of pixel.entries()) {
        // Allow for rounding when the scaled geometry is serialized.
        expect(Math.abs(after[i][j] - channel)).toBeLessThanOrEqual(2)
      }
    }
  }
  expect(before[2][3]).toBe(255)
  expect(before[0][0]).toBeGreaterThan(90)
  expect(before[0][1]).toBe(0)
  expect(before[0][2]).toBeGreaterThan(90)
  expect(before[0][3]).toBe(255)

  await instance.click({ position: { x: 10, y: 5 } })
  await page.locator('#tool_unlink_use').click()
  await expect(instance).toHaveCount(0)
  await expect(page.locator('#svgcontent .layer > rect')).toHaveCount(2)
  await expectSamePaint()

  await page.locator('#tool_undo').click()
  await expect(instance).toBeVisible()
  await expectSamePaint()
  await page.locator('#tool_redo').click()
  await expect(instance).toHaveCount(0)
  await expectSamePaint()

  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await expectSamePaint()
})

test('converting definitions outside an unlinked group leaves other users of its gradient alone', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
    <defs><linearGradient id="paint"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs>
    <g class="layer"><title>Layer 1</title><g id="target"><rect id="one" width="40" height="10" fill="url(#paint)"/></g>
    <rect id="other" x="50" width="90" height="20" fill="url(#paint)"/></g>
  </svg>`)
  const result = await page.evaluate(() => {
    const grad = document.getElementById('paint')
    for (const [key, val] of Object.entries({ gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: 100, y2: 10 })) grad.setAttribute(key, val)
    const original = grad.outerHTML
    window.svgEditor.svgCanvas.convertGradients(grad.parentNode, document.getElementById('target'))
    return [document.getElementById('one').getAttribute('fill'), document.getElementById('other').getAttribute('fill'), grad.outerHTML === original]
  })
  expect(result[0]).not.toBe('url(#paint)')
  expect(result[1]).toBe('url(#paint)')
  expect(result[2]).toBe(true)
})
