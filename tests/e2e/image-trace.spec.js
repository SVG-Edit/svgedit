import { expect, test } from './fixtures.js'
import { openMainMenu, visitAndApproveStorage } from './helpers.js'

async function openTrace (page) {
  await visitAndApproveStorage(page)
  await openMainMenu(page)
  await page.locator('#tool_image_trace').click()
  const dialog = page.getByRole('dialog', { name: 'Trace image' })
  await expect(dialog).toBeVisible()
  return dialog
}

async function chooseLogo (dialog, mimeType = 'image/png') {
  const base64 = await dialog.evaluate((element, mime) => {
    const canvas = document.createElement('canvas')
    canvas.width = 100
    canvas.height = 80
    const context = canvas.getContext('2d')
    context.fillStyle = 'white'
    context.fillRect(0, 0, 100, 80)
    context.fillStyle = '#1246a8'
    context.fillRect(10, 10, 40, 60)
    context.fillStyle = 'white'
    context.fillRect(20, 20, 20, 40)
    context.fillStyle = '#d93524'
    context.fillRect(60, 10, 30, 60)
    return canvas.toDataURL(mime).split(',')[1]
  }, mimeType)
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'logo.' + mimeType.split('/')[1],
    mimeType,
    buffer: Buffer.from(base64, 'base64')
  })
}

test('trace previews, recolors and inserts independent editable paths as one undo step', async ({ page }) => {
  const dialog = await openTrace(page)
  await chooseLogo(dialog)
  await expect(dialog.locator('svg path')).toHaveCount(4)
  await dialog.getByLabel('Remove background').check()
  await expect(dialog.locator('svg path')).toHaveCount(3)
  await dialog.locator('input[type=color]').first().fill('#009966')
  await expect(dialog.locator('svg path').first()).toHaveAttribute('fill', '#009966')
  const paths = page.locator('#svgcontent .layer > path')
  await expect(paths).toHaveCount(0)
  await dialog.getByText('Insert paths').click()
  await expect(dialog).toHaveCount(0)
  await expect(paths).toHaveCount(3)
  await expect(paths.first()).toHaveCSS('fill', 'rgb(0, 153, 102)')
  await expect(paths.first()).toHaveCSS('fill-rule', 'evenodd')
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements().length)).toBe(3)
  await page.locator('#tool_undo').click()
  await expect(paths).toHaveCount(0)
  await page.locator('#tool_redo').click()
  await expect(paths).toHaveCount(3)
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const saved = canvas.getSvgString()
    canvas.clear()
    if (!canvas.setSvgString(saved)) throw new Error('Failed to reopen traced artwork')
  })
  await expect(paths).toHaveCount(3)
  await expect(paths.first()).toHaveCSS('fill', 'rgb(0, 153, 102)')
  await expect(paths.first()).toHaveCSS('fill-rule', 'evenodd')
  await expect(page.locator('#svgcontent image, #svgcontent use')).toHaveCount(0)
})

test('black and white tracing handles a replacement file, empty results and cancel', async ({ page }) => {
  const dialog = await openTrace(page)
  await dialog.getByLabel('Mode').selectOption('ink')
  await chooseLogo(dialog, 'image/jpeg')
  const insert = dialog.getByText('Insert paths')
  await expect(insert).toBeEnabled()
  await expect(dialog.locator('svg path').first()).toHaveAttribute('fill', '#000000')
  await dialog.getByLabel('Threshold').fill('0')
  await expect(insert).toBeDisabled()
  await expect(dialog.getByRole('status')).toContainText('No shapes')
  await dialog.getByLabel('Trace light areas').check()
  await expect(insert).toBeEnabled()
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'fake.png', mimeType: 'image/png', buffer: Buffer.from('<svg/>')
  })
  await expect(insert).toBeDisabled()
  await expect(dialog.locator('svg path')).toHaveCount(0)
  await expect(dialog.getByRole('status')).toContainText('valid PNG')
  await chooseLogo(dialog)
  await expect(insert).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('#svgcontent .layer > path')).toHaveCount(0)
})

test('a new trace replaces a pending preview and retains palette edits', async ({ page }) => {
  const dialog = await openTrace(page)
  await chooseLogo(dialog, 'image/webp')
  await expect(dialog.locator('svg path').first()).toBeVisible()
  await dialog.locator('input[type=color]').first().fill('#0abbcc')
  const first = dialog.locator('svg path').first()
  await first.evaluate(node => node.setAttribute('data-old', 'yes'))
  await dialog.getByLabel('Detail').selectOption('160')
  await expect(dialog.locator('svg [data-old]')).toHaveCount(0)
  await expect(first).toHaveAttribute('fill', '#0abbcc')
  await first.evaluate(node => node.setAttribute('data-old', 'yes'))
  await dialog.getByLabel('Smooth and simplify').fill('0')
  await expect(dialog.locator('svg [data-old]')).toHaveCount(0)
  await expect(dialog.locator('svg path').first()).toHaveAttribute('fill', '#0abbcc')
  await dialog.getByText('Cancel').click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('#svgcontent .layer > path')).toHaveCount(0)
})

test('clearing a drawing in place invalidates the trace before insertion', async ({ page }) => {
  const dialog = await openTrace(page)
  await chooseLogo(dialog)
  await expect(dialog.getByText('Insert paths')).toBeEnabled()
  await dialog.evaluate(node => {
    window.svgEditor.svgCanvas.clear()
    node.querySelector('#insert').click()
  })
  await expect(page.locator('#svgcontent .layer > path')).toHaveCount(0)
  await expect(dialog).toHaveCount(0)
})

test('oversized headers are rejected before decode and large inputs request a scaled bitmap', async ({ page }) => {
  const dialog = await openTrace(page)
  const base64 = await page.evaluate(() => {
    const decode = window.createImageBitmap
    window.sizes = []
    window.createImageBitmap = (file, options) => {
      window.sizes.push(options)
      return decode(file, options)
    }
    const source = document.createElement('canvas')
    source.width = 1280
    source.height = 720
    source.getContext('2d').fillRect(0, 0, 1280, 720)
    return source.toDataURL().split(',')[1]
  })
  const png = Buffer.from(base64, 'base64')
  const file = dialog.locator('input[type=file]')
  const oversized = Buffer.from(png)
  oversized.writeUInt32BE(100000, 16)
  await file.setInputFiles({ name: 'huge.png', mimeType: 'image/png', buffer: oversized })
  await expect(dialog.getByRole('status')).toContainText('too large')
  expect(await page.evaluate(() => window.sizes)).toEqual([])
  await file.setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: png })
  await expect(dialog.getByText('Insert paths')).toBeEnabled()
  expect(await page.evaluate(() => window.sizes[0].resizeWidth)).toBe(640)
  await expect(dialog.locator('#source')).toContainText('1280 × 720')
  await expect(dialog.locator('svg')).toHaveAttribute('viewBox', '0 0 320 180')
})
