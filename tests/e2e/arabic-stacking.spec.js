import { test, expect } from './fixtures.js'
import { setSvgSource } from './helpers.js'

test('Arabic context menu distinguishes one step from moving to the front or back', async ({ page }) => {
  await page.goto('/index.html?lang=ar')
  await expect(page.locator('#svgroot')).toBeVisible()
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <g class="layer"><title>Layer 1</title>
      <rect id="shape" x="20" y="20" width="100" height="80"/>
    </g>
  </svg>`)

  const shape = page.locator('#shape')
  await shape.click()
  await shape.click({ button: 'right' })
  const menu = page.locator('#cmenu_canvas')
  await expect(menu).toBeVisible()
  await expect(menu.locator('#se-move-front')).toContainText('وضع أمام الكل')
  await expect(menu.locator('#se-move-up')).toContainText('تقديم خطوة واحدة')
  await expect(menu.locator('#se-move-down')).toContainText('تأخير خطوة واحدة')
  await expect(menu.locator('#se-move-back')).toContainText('وضع خلف الكل')
})
