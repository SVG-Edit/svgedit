import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const open = async (page, content) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <style>.lime { stroke: #00ff00; stroke-width: 5 }</style>
    <g class="layer">
      <title>Layer 1</title>
      ${content}
    </g>
  </svg>`)
}

const addArrowhead = async (page) => {
  await page.locator('#end_marker_list_opts').click()
  await page.locator('#mkr_end_rightarrow').click()
}

test('an arrowhead takes the color its line gets from a style sheet', async ({ page }) => {
  await open(page, '<line id="shape" class="lime" x1="100" y1="100" x2="200" y2="100"/>')
  await page.locator('#shape').click({ force: true, position: { x: 20, y: 0 } })
  await addArrowhead(page)

  const arrow = page.locator('#mkr_end_shape path')
  await expect(arrow).toHaveAttribute('fill', '#00ff00')
  await expect(arrow).toHaveAttribute('stroke', '#00ff00')
})

test('an arrowhead takes the color its line gets from a group', async ({ page }) => {
  await open(page, `<g id="group" stroke="#ff0000" stroke-width="5">
    <line id="shape" x1="100" y1="100" x2="200" y2="100"/>
  </g>`)
  await page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.setContext(document.getElementById('group'))
    svgCanvas.selectOnly([document.getElementById('shape')], true)
  })
  await addArrowhead(page)

  const arrow = page.locator('#mkr_end_shape path')
  await expect(arrow).toHaveAttribute('fill', '#ff0000')
  await expect(arrow).toHaveAttribute('stroke', '#ff0000')

  // A color of its own still goes to the arrowhead, also after undo
  await page.evaluate(() => window.svgEditor.svgCanvas.setColor('stroke', '#0000ff'))
  await expect(arrow).toHaveAttribute('fill', '#0000ff')
  await page.locator('#tool_undo').click()
  await expect(arrow).toHaveAttribute('fill', '#ff0000')
})
