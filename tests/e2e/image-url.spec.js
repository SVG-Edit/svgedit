import { test, expect } from './fixtures.js'
import { clickDrawing, setSvgSource, visitAndApproveStorage } from './helpers.js'

test('a failed image URL does not delete the shape selected while it loaded', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="220">
    <image id="photo" href="./images/logo.svg" x="20" y="20" width="80" height="80"/>
    <rect id="box" x="160" y="20" width="80" height="80" fill="teal"/>
  </svg>`)
  let finish
  const response = new Promise(resolve => { finish = resolve })
  await page.route('**/missing.png', async route => {
    await response
    await route.fulfill({ status: 404 })
  })
  const photo = page.locator('#photo')
  await photo.click()
  const field = page.locator('#image_url input')
  const pending = page.waitForRequest('**/missing.png')
  await field.fill('/missing.png')
  await field.blur()
  await pending
  const box = page.locator('#box')
  await box.click()
  const selected = () => page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements().map(el => el.id))
  expect(await selected()).toEqual(['box'])
  finish()
  await expect(page.locator('se-elix-alert-dialog')).toContainText('cannot be embedded')
  await page.locator('se-elix-alert-dialog button').click()
  expect(await selected()).toEqual(['box'])
  await expect(box).toHaveCount(1)
  await expect(photo).toHaveAttribute('href', '/missing.png')
  await page.locator('#tool_undo').click()
  await expect(photo).toHaveAttribute('href', './images/logo.svg')
  await expect(box).toHaveCount(1)
})

test('placing an image still prompts once and records the insertion before the URL edit', async ({ page }) => {
  await visitAndApproveStorage(page)
  await page.route('**/tile.svg', route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="32"><rect width="48" height="32"/></svg>'
  }))
  const prompts = []
  page.on('dialog', dialog => {
    prompts.push(dialog.type())
    return dialog.accept('/tile.svg')
  })
  await page.locator('#tool_image').click()
  await clickDrawing(page, 50, 50)
  const image = page.locator('#svgcontent image')
  await expect(image).toHaveAttribute('width', '48')
  await expect(image).toHaveAttribute('height', '32')
  await expect(image).toHaveAttribute('href', '/tile.svg')
  expect(prompts).toEqual(['prompt'])
  await page.locator('#tool_undo').click()
  await expect(image).not.toHaveAttribute('href', '/tile.svg')
  await expect(image).toHaveCount(1)
  await page.locator('#tool_undo').click()
  await expect(image).toHaveCount(0)
  await page.locator('#tool_redo').click()
  await page.locator('#tool_redo').click()
  await expect(image).toHaveAttribute('href', '/tile.svg')
  await expect(image).toHaveAttribute('width', '48')
})

test('a failed first attempt cannot report an error for a successful retry', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="100">
    <image id="photo" href="./images/logo.svg" width="80" height="80"/>
  </svg>`)
  await page.locator('#photo').click()
  await page.evaluate(async () => {
    const { svgCanvas, topPanel } = window.svgEditor
    const embedImage = svgCanvas.embedImage
    let fail
    svgCanvas.embedImage = () => new Promise((resolve, reject) => { fail = reject })
    topPanel.setImageURL('./images/logo.svg?retry')
    svgCanvas.embedImage = () => Promise.resolve('success')
    topPanel.setImageURL('./images/logo.svg?retry')
    await Promise.resolve()
    fail(new Error('first attempt failed'))
    svgCanvas.embedImage = embedImage
  })
  await expect(page.locator('se-elix-alert-dialog')).toHaveCount(0)
})

test('the URL of an image can be typed', async ({ page }) => {
  await visitAndApproveStorage(page)
  await page.route('**/tile.svg', route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="32"><rect width="48" height="32"/></svg>'
  }))
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="220">
    <image id="photo" href="./images/logo.svg" x="20" y="20" width="80" height="80"/>
    <image id="embedded" x="160" y="20" width="80" height="80"
      href="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"/>
  </svg>`)
  const photo = page.locator('#photo')
  const field = page.locator('#image_url input')
  await photo.click()
  await expect(field).toHaveValue('./images/logo.svg')

  await field.click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('/tile.svg')
  await expect(field).toHaveValue('/tile.svg')
  // Nothing changes before the URL is complete
  await expect(photo).toHaveAttribute('href', './images/logo.svg')
  await page.keyboard.press('Enter')
  await expect(photo).toHaveAttribute('href', '/tile.svg')
  await field.blur()
  await expect(page.locator('se-elix-alert-dialog')).toHaveCount(0)

  await page.locator('#tool_undo').click()
  await expect(photo).toHaveAttribute('href', './images/logo.svg')

  const embedded = page.locator('#embedded')
  await embedded.evaluate(elem => elem.setAttribute('href', elem.getAttribute('href').replace('data:', 'DATA:')))
  const data = await embedded.getAttribute('href')
  await embedded.click()
  await expect(field).toHaveValue('')
  // Leaving the empty field, or pressing Enter in it, keeps the picture
  await field.press('Enter')
  await field.blur()
  await expect(embedded).toHaveAttribute('href', data)
})
