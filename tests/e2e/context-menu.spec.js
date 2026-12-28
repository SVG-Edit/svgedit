import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer"><title>Layer 1</title>
      <rect id="back" x="60" y="60" width="80" height="80" fill="red"/>
      <rect id="front" x="300" y="60" width="80" height="80" fill="blue"/>
    </g>
  </svg>`)
  await page.locator('#tool_select').click()
  await page.locator('#back').click()
  await page.locator('#back').click({ button: 'right' })
  await expect(page.locator('#cmenu_canvas')).toBeVisible()
})

test('the canvas menu closes after choosing a command', async ({ page }) => {
  await page.locator('#se-move-front').click()
  await expect(page.locator('#svgcontent rect').last()).toHaveId('back')
  await expect(page.locator('#cmenu_canvas')).toBeHidden()
})

test('Escape closes the canvas menu before it leaves the current tool', async ({ page }) => {
  const mode = () => page.evaluate(() => window.svgEditor.svgCanvas.getMode())
  await page.evaluate(() => window.svgEditor.svgCanvas.setMode('rect'))
  await page.keyboard.press('Escape')
  await expect(page.locator('#cmenu_canvas')).toBeHidden()
  expect(await mode()).toBe('rect')
  await page.keyboard.press('Escape')
  expect(await mode()).toBe('select')
})
