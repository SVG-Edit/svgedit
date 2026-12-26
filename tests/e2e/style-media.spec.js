import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('a style sheet for print or dark mode does not apply to the drawing on screen', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
    <style>.icon { fill: rgb(0, 128, 0) }</style>
    <style media="print">.icon { fill: rgb(255, 0, 0) }</style>
    <style media="(prefers-color-scheme: dark)">.icon { fill: rgb(255, 255, 255) }</style>
    <g class="layer"><title>Layer 1</title><rect id="shape" class="icon" width="50" height="50"/></g>
  </svg>`)
  const shape = page.locator('#shape')
  await expect(shape).toHaveCSS('fill', 'rgb(0, 128, 0)')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(shape).toHaveCSS('fill', 'rgb(255, 255, 255)')

  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  expect(saved).toContain('<style media="print">')
  expect(saved).toContain('<style media="(prefers-color-scheme: dark)">')
})
