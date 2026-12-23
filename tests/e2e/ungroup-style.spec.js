import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('ungrouping keeps the paint and font that shapes inherit from the group', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <g class="layer"><title>Layer 1</title>
      <g id="art" fill="none" stroke="blue" stroke-width="6" font-size="40">
        <path id="line" d="M50 50h100v60z"/>
        <ellipse id="own" cx="220" cy="90" rx="40" ry="20" fill="yellow"/>
        <text id="label" x="50" y="200">Text</text>
      </g>
    </g>
  </svg>`)

  // Compare the saved drawing, without selection handles
  const render = () => page.evaluate(async () => {
    const image = new Image()
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(window.svgEditor.svgCanvas.getSvgString())
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 400
    canvas.height = 300
    canvas.getContext('2d').drawImage(image, 0, 0)
    return canvas.toDataURL()
  })
  const before = await render()

  await page.locator('#own').click()
  await page.locator('#tool_ungroup').click()
  await expect(page.locator('#art')).toHaveCount(0)
  await expect(page.locator('#line')).toHaveAttribute('stroke', 'blue')
  await expect(page.locator('#own')).toHaveAttribute('fill', 'yellow')
  expect(await render()).toBe(before)

  await page.locator('#tool_undo').click()
  await expect(page.locator('#art > #line')).toHaveCount(1)
  await expect(page.locator('#line')).not.toHaveAttribute('stroke')
  expect(await render()).toBe(before)
})
