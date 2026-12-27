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

test('exact href and id selectors still style a pasted link after reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">' +
    '<g id="logo"><style>#logo > a[href="#stop"] > rect[id="tile"] { fill: red; stroke: navy }</style>' +
    '<a href="#stop"><rect id="tile" width="40" height="40"/></a>' +
    '<circle id="stop" cx="120" cy="30" r="10"/></g></svg>')
  const saved = await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    const original = document.getElementById('logo')
    canvas.selectOnly([original])
    canvas.copySelectedElements()
    await canvas.pasteElements('in_place')
    canvas.selectOnly([original])
    canvas.deleteSelectedElements()
    return canvas.getSvgString()
  })
  await setSvgSource(page, saved)
  const tile = page.locator('#svgcontent a > rect')
  await expect(tile).toHaveCSS('fill', 'rgb(255, 0, 0)')
  await expect(tile).toHaveCSS('stroke', 'rgb(0, 0, 128)')
})
