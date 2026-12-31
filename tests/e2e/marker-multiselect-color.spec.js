import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('changing two selected paths from no stroke to blue saves both arrowheads in blue', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><g class="layer">
    <title>Layer 1</title>
    <path id="one" d="M100 100H200V200Z" fill="red" stroke="none"/>
    <path id="two" d="M300 100H400V200Z" fill="red" stroke="none"/>
  </g></svg>`)
  for (const id of ['one', 'two']) {
    await page.evaluate(id => window.svgEditor.svgCanvas.selectOnly([document.getElementById(id)], true), id)
    await page.locator('#end_marker_list_opts').click()
    await page.locator('#mkr_end_rightarrow').click()
  }
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly(['one', 'two'].map(id => document.getElementById(id)), true))
  await page.locator('#palette #js-se-palette [data-rgb="#0000ff"]').click({ modifiers: ['Shift'] })
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  for (const id of ['one', 'two']) {
    await expect(page.locator('#' + id)).toHaveCSS('stroke', 'rgb(0, 0, 255)')
    const head = page.locator('#mkr_end_' + id + ' path')
    await expect(head).toHaveAttribute('fill', '#0000ff')
    await expect(head).toHaveAttribute('stroke', '#0000ff')
  }
})
