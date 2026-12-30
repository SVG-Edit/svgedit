import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('labels from draw.io keep the color, size and typeface of a font element', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <rect width="300" height="200" fill="#000000"/>
    <foreignObject x="20" y="20" width="260" height="60">
      <div xmlns="http://www.w3.org/1999/xhtml"><font color="#ffffff" size="5" face="Courier New">White on black</font></div>
    </foreignObject>
  </svg>`)
  const label = page.locator('#svgcontent font')
  for (const reopen of [false, true]) {
    if (reopen) {
      const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
      await page.reload()
      await setSvgSource(page, saved)
    }
    await expect(label).toHaveText('White on black')
    await expect(label).toHaveCSS('color', 'rgb(255, 255, 255)')
    await expect(label).toHaveCSS('font-size', '24px')
    await expect(label).toHaveCSS('font-family', /Courier New/)
  }
})
