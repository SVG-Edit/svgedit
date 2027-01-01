import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

const open = async page => {
  await openMainMenu(page)
  await page.locator('#tool_editor_prefs').click()
  await expect(page.locator('#grid_color')).toBeVisible()
}
const close = async (page, button) => {
  await page.locator(button).click()
  await expect(page.locator('#grid_color')).toBeHidden()
  // The menu closes a moment later, and a click before that doesn't open it again
  await expect(page.locator('#tool_editor_prefs')).toBeHidden()
}
// The lines are a picture that repeats
const gridColor = page => page.locator('#gridpattern image').evaluate(async image => {
  const picture = new Image()
  picture.src = image.getAttribute('href') || image.getAttributeNS('http://www.w3.org/1999/xlink', 'href')
  await picture.decode()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const context = canvas.getContext('2d')
  context.drawImage(picture, 0, 0)
  return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3)
})

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
})

test('the grid gets the color and unit of the preferences at once', async ({ page }) => {
  await page.locator('#view_grid').click()
  const size = () => page.locator('#gridpattern').getAttribute('width').then(Number)
  expect(await gridColor(page)).toEqual([0, 0, 0])
  const before = await size()

  await open(page)
  await page.locator('#grid_color').fill('#f00')
  await page.locator('#base_unit').selectOption('in')
  await close(page, '#tool_prefs_save')
  await expect.poll(() => gridColor(page)).toEqual([255, 0, 0])
  expect(await size()).not.toBe(before)

  // Saving the preferences again keeps the color, and so does a color that doesn't exist
  await open(page)
  await expect(page.locator('#grid_color')).toHaveValue('#f00')
  await page.locator('#grid_color').fill('nocolor')
  await close(page, '#tool_prefs_save')
  expect(await gridColor(page)).toEqual([255, 0, 0])
  await open(page)
  await expect(page.locator('#grid_color')).toHaveValue('#f00')
})

test('the fields of the selected shape change to the unit of the preferences', async ({ page }) => {
  await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
    <g class="layer"><title>Layer 1</title><rect id="shape" x="48" y="48" width="192" height="96" rx="24"/></g></svg>`)
  await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('shape')], true))
  await expect(page.locator('#rect_rx input')).toHaveValue('24')

  await open(page)
  await page.locator('#base_unit').selectOption('in')
  await close(page, '#tool_prefs_save')
  await expect(page.locator('#rect_width input')).toHaveValue('2')
  await expect(page.locator('#rect_rx input')).toHaveValue('0.25')
})

test('the preferences hide and show the rulers', async ({ page }) => {
  await expect(page.locator('#ruler_x')).toBeVisible()
  await open(page)
  await page.locator('#show_rulers').uncheck()
  await close(page, '#tool_prefs_save')
  await expect(page.locator('#ruler_x')).toBeHidden()
  await expect(page.locator('#ruler_y')).toBeHidden()

  await open(page)
  await expect(page.locator('#show_rulers')).not.toBeChecked()
  await page.locator('#show_rulers').check()
  await close(page, '#tool_prefs_save')
  await expect(page.locator('#ruler_x')).toBeVisible()
  await expect(page.locator('#ruler_y')).toBeVisible()
})

test('the preferences forget changes that were cancelled', async ({ page }) => {
  const settings = () => page.evaluate(() => {
    const { configObj } = window.svgEditor
    const { gridSnapping, snappingStep, gridColor, showRulers, baseUnit } = configObj.curConfig
    return [gridSnapping, snappingStep, gridColor, showRulers, baseUnit, configObj.pref('lang'), configObj.pref('bkgd_url')].map(String)
  })
  const before = await settings()
  await open(page)
  await page.locator('#lang_select').selectOption('fr')
  await page.locator('#canvas_bg_url').fill('https://example.com/a.png')
  await page.locator('#grid_snapping_step').fill('77')
  await page.locator('#grid_color').fill('#f00')
  await page.locator('#show_rulers').uncheck()
  await page.locator('#base_unit').selectOption('cm')
  await close(page, '#tool_prefs_cancel')

  await open(page)
  await expect(page.locator('#lang_select')).toHaveValue('en')
  await expect(page.locator('#canvas_bg_url')).toHaveValue('')
  await expect(page.locator('#grid_snapping_step')).toHaveValue('10')
  await expect(page.locator('#grid_color')).toHaveValue('#000')
  await expect(page.locator('#show_rulers')).toBeChecked()
  await expect(page.locator('#base_unit')).toHaveValue('px')
  await close(page, '#tool_prefs_save')
  expect(await settings()).toEqual(before)
})

test('the preferences forget a background URL that was removed', async ({ page }) => {
  for (const url of ['./images/logo.svg', '']) {
    await open(page)
    await page.locator('#canvas_bg_url').fill(url)
    await close(page, '#tool_prefs_save')
  }
  await open(page)
  await expect(page.locator('#canvas_bg_url')).toHaveValue('')
})

test('an invalid snapping step cannot stop or reverse arrow-key movement', async ({ page }) => {
  const step = page.locator('#grid_snapping_step')
  await open(page)
  await page.locator('#grid_snapping_on').check()
  await step.fill('2.5')
  await close(page, '#tool_prefs_save')
  for (const invalid of ['0', '-5', 'abc', '']) {
    await open(page)
    await step.fill(invalid)
    await close(page, '#tool_prefs_save')
    expect(Number(await page.evaluate(() => window.svgEditor.svgCanvas.getSnappingStep()))).toBe(2.5)
  }
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const box = canvas.addSVGElementsFromJson({
      element: 'rect', attr: { id: 'sample', x: 10, y: 10, width: 20, height: 20 }
    })
    canvas.selectOnly([box], true)
    document.activeElement.blur()
  })
  await page.keyboard.press('ArrowRight')
  expect(await page.locator('#sample').evaluate(box => box.getBBox().x)).toBeCloseTo(12.5)
})
