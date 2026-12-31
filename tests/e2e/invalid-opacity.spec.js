import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

const artwork = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="110">
  <g class="layer"><title>Outline</title>
    <path id="fuselage" opacity="NaN" fill="none" stroke="#000" stroke-width="3" d="M10 50 Q80 5 195 50 Q80 95 10 50Z"/>
    <ellipse cx="180" cy="50" rx="6" ry="4" style="opacity:NaN"/>
    <rect id="hidden" opacity="0" width="10" height="10"/>
    <circle id="partial" opacity="0.375" cx="80" cy="45" r="12"/>
    <rect id="metadata" data-opacity="NaN" x="100" y="45" width="12" height="10"/>
  </g>
</svg>`

for (const method of ['SVG Source', 'Import']) {
  test(`${method} drops an invalid opacity on an old drawing and preserves zero and fractional opacity`, async ({ page }) => {
    await visitAndApproveStorage(page)
    if (method === 'SVG Source') {
      await setSvgSource(page, artwork)
    } else {
      await openMainMenu(page)
      const chooser = page.waitForEvent('filechooser')
      await page.locator('#tool_import').click()
      await (await chooser).setFiles({ name: 'outline.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(artwork) })
      await expect(page.locator('#svgcontent symbol path')).toHaveCount(1)
    }
    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    const values = await page.evaluate(svg => {
      const root = new DOMParser().parseFromString(svg, 'image/svg+xml')
      const path = root.querySelector('path')
      return {
        outline: path?.getAttribute('opacity'),
        stroke: path?.getAttribute('stroke'),
        inline: root.querySelector('ellipse')?.getAttribute('opacity'),
        hidden: root.querySelector('rect[opacity]')?.getAttribute('opacity'),
        fraction: root.querySelector('circle')?.getAttribute('opacity'),
        metadata: root.querySelector('[data-opacity]')?.getAttribute('data-opacity')
      }
    }, saved)
    expect(values).toEqual({ outline: null, stroke: '#000', inline: null, hidden: '0', fraction: '0.375', metadata: 'NaN' })
  })
}
