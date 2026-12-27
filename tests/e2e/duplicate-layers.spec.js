import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('selects and hides each layer independently when titles repeat', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
    <g class="layer" id="back"><title>Art</title><rect width="40" height="20"/></g>
    <g class="layer" id="front"><title>Art</title><circle r="10"/></g>
    <g class="layer" id="other"><title>Art (2)</title></g>
  </svg>`)
  await page.locator('div#sidepanel_handle').first().click()
  const rows = page.locator('#layerlist tr.layer')
  const active = () => page.evaluate(() => window.svgEditor.svgCanvas.getCurrentDrawing().getCurrentLayer().id)
  await rows.last().locator('.layername').click()
  expect(await active()).toBe('back')
  await rows.last().locator('.layervis').click()
  await expect(page.locator('#back')).toHaveCSS('display', 'none')
  await expect(page.locator('#front')).not.toHaveCSS('display', 'none')
  await rows.nth(1).locator('.layername').click()
  expect(await active()).toBe('front')
  await expect(rows.locator('.layername')).toHaveText(['Art (2)', 'Art (3)', 'Art'])
  const titles = await page.evaluate(() => {
    const saved = window.svgEditor.svgCanvas.getSvgString()
    const doc = new DOMParser().parseFromString(saved, 'image/svg+xml')
    return ['back', 'front', 'other'].map(id => doc.getElementById(id).querySelector('title').textContent)
  })
  expect(titles).toEqual(['Art', 'Art', 'Art (2)'])
})
