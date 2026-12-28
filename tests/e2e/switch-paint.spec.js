import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('the chosen branch of a switch keeps its paint and clipping after saving', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100">
    <defs><clipPath id="left"><rect width="60" height="100"/></clipPath></defs>
    <switch fill="teal" style="stroke: gold; stroke-width: 4" opacity="0.6" clip-path="url(#left)">
      <rect systemLanguage="zz" width="140" height="80" fill="red"/>
      <rect id="fallback" x="10" y="10" width="130" height="80"/>
    </switch>
  </svg>`)
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await setSvgSource(page, saved)
  const branch = page.locator('#fallback')
  await expect(branch).toHaveCSS('fill', 'rgb(0, 128, 128)')
  await expect(branch).toHaveCSS('stroke', 'rgb(255, 215, 0)')
  await expect(branch).toHaveCSS('stroke-width', '4px')
  await expect(page.locator('#svgcontent switch')).toHaveCSS('opacity', '0.6')
  await expect(page.locator('#svgcontent switch')).toHaveAttribute('clip-path', 'url(#left)')
  await expect(page.locator('#left')).toHaveCount(1)
})
