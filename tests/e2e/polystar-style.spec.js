import { test, expect } from './fixtures.js'
import { visitAndApproveStorage } from './helpers.js'

for (const tool of ['star', 'polygon']) {
  test(`a new ${tool} uses the outline and opacity that are set`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      svgCanvas.setColor('fill', '#00ffff')
      svgCanvas.setColor('stroke', '#0000ff')
      svgCanvas.setPaintOpacity('fill', 0.3)
      svgCanvas.setPaintOpacity('stroke', 0.6)
      svgCanvas.setStrokeAttr('stroke-dasharray', '5,5')
      svgCanvas.setStrokeAttr('stroke-linejoin', 'round')
      svgCanvas.setStrokeAttr('stroke-linecap', 'round')
      svgCanvas.setStrokeWidth(8)
      svgCanvas.setOpacity(0.5)
    })

    await page.locator('#tools_polygon .handle').click()
    await page.locator(`#tool_${tool}`).click()
    const { x, y } = await page.locator('#svgcontent').boundingBox()
    await page.mouse.move(x + 200, y + 200)
    await page.mouse.down()
    await page.mouse.move(x + 230, y + 200)
    await page.mouse.move(x + 260, y + 200)
    await page.mouse.up()

    const shape = page.locator('#svgcontent polygon')
    await expect(shape).toHaveAttribute('opacity', '0.5')
    await expect(shape).toHaveAttribute('fill', '#00ffff')
    await expect(shape).toHaveAttribute('fill-opacity', '0.3')
    await expect(shape).toHaveAttribute('stroke', '#0000ff')
    await expect(shape).toHaveAttribute('stroke-opacity', '0.6')
    await expect(shape).toHaveAttribute('stroke-width', '8')
    await expect(shape).toHaveAttribute('stroke-dasharray', '5,5')
    await expect(shape).toHaveAttribute('stroke-linejoin', 'round')
    await expect(shape).toHaveAttribute('stroke-linecap', 'round')
  })
}
