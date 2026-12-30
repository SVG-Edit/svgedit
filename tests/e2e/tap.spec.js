import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.use({ hasTouch: true })

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="200">
    <g class="layer"><title>Back</title><rect x="20" y="20" width="70" height="70"/></g>
    <g class="layer"><title>Middle</title><rect x="220" y="20" width="70" height="70"/></g>
    <g class="layer"><title>Front</title><circle id="dot" cx="150" cy="100" r="40"/></g>
  </svg>`)
})

const titles = page => page.locator('#svgcontent > g.layer > title').allTextContents()

test('one tap on Delete Layer removes only one of three layers', async ({ page }) => {
  await page.locator('div#sidepanel_handle').first().click()
  await page.locator('#layer_delete').tap()
  expect(await titles(page)).toEqual(['Back', 'Middle'])
})

test('each tap on Undo and Redo travels one step through history', async ({ page }) => {
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.deleteCurrentLayer()
    canvas.deleteCurrentLayer()
  })
  expect(await titles(page)).toEqual(['Back'])
  await page.locator('#tool_undo').tap()
  expect(await titles(page)).toEqual(['Back', 'Middle'])
  await page.locator('#tool_undo').tap()
  expect(await titles(page)).toEqual(['Back', 'Middle', 'Front'])
  await page.locator('#tool_redo').tap()
  expect(await titles(page)).toEqual(['Back', 'Middle'])
  await page.locator('#tool_redo').tap()
  expect(await titles(page)).toEqual(['Back'])
})

test('one tap on Clone creates a single copy', async ({ page }) => {
  await page.locator('#tool_select').tap()
  await page.locator('#dot').tap()
  await page.locator('#tool_clone').tap()
  expect(await page.locator('#svgcontent circle').count()).toBe(2)
})

test('extension tools still respond to taps and mouse clicks on a touch screen', async ({ page }) => {
  const mode = () => page.evaluate(() => window.svgEditor.svgCanvas.getMode())
  await page.locator('#ext-panning').tap()
  expect(await mode()).toBe('ext-panning')
  await page.locator('#tool_select').click()
  expect(await mode()).toBe('select')
  await page.locator('#tools_polygon .handle').tap()
  await page.locator('#tool_star').tap()
  expect(await mode()).toBe('star')
})
