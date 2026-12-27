import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('the add sub-path button also switches the tool off', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer"><title>Layer 1</title><path id="shape" d="M100 100L300 100L300 250L100 250z" fill="gold"/></g>
  </svg>`)
  const shape = page.locator('#shape')
  const button = page.locator('#tool_add_subpath')
  const mode = () => page.evaluate(() => window.svgEditor.svgCanvas.getMode())
  await shape.dblclick()
  const d = await shape.getAttribute('d')

  await button.click()
  await expect(button).toHaveAttribute('pressed')
  expect(await mode()).toBe('path')
  // Start a line, but don't finish it
  const box = await page.locator('#canvasBackground > rect').boundingBox()
  await page.mouse.click(box.x + 400, box.y + 100)
  await page.mouse.click(box.x + 450, box.y + 200)
  await expect(page.locator('#svgcontent path')).toHaveCount(2)

  await button.click()
  await expect(button).not.toHaveAttribute('pressed')
  expect(await mode()).toBe('pathedit')
  await expect(page.locator('#svgcontent path')).toHaveCount(1)
  await expect(shape).toHaveAttribute('d', d)

  // The points of the path can be moved again
  const grip = await page.locator('#pathpointgrip_1').boundingBox()
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
  await page.mouse.down()
  await page.mouse.move(grip.x + 30, grip.y + 30, { steps: 3 })
  await page.mouse.up()
  await expect(shape).not.toHaveAttribute('d', d)
})
