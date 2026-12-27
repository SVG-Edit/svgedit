import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('a pasted group keeps its own ID selectors when the original is removed', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <g class="layer"><title>Art</title>
      <g id="logo">
        <style>#logo > #fff { fill: #fff; stroke: navy }</style>
        <rect id="fff" x="20" y="20" width="40" height="40"/>
      </g>
    </g>
  </svg>`)
  const shape = page.locator('#svgcontent .layer rect')
  await expect(shape).toHaveCSS('fill', 'rgb(255, 255, 255)')
  await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    const logo = document.getElementById('logo')
    canvas.selectOnly([logo])
    canvas.copySelectedElements()
    await canvas.pasteElements('in_place')
    canvas.selectOnly([logo])
    canvas.deleteSelectedElements()
  })
  await expect(shape).toHaveCount(1)
  await expect(shape).toHaveCSS('fill', 'rgb(255, 255, 255)')
  await expect(shape).toHaveCSS('stroke', 'rgb(0, 0, 128)')
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await visitAndApproveStorage(page)
  await setSvgSource(page, saved)
  await expect(shape).toHaveCSS('fill', 'rgb(255, 255, 255)')
  await expect(shape).toHaveCSS('stroke', 'rgb(0, 0, 128)')
})
