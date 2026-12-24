import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const shapes = {
  'an outline': '<path d="M20 20h60v50" fill="none" stroke="red" stroke-width="6"/>',
  'dashes on a rectangle': '<rect x="20" y="20" width="60" height="40" fill="none" stroke="red" stroke-width="4" stroke-dasharray="8 4"/>',
  'an outline from the group': '<line x1="20" y1="20" x2="80" y2="60"/>',
  'rounded corners': '<rect x="20" y="20" width="60" height="40" rx="15"/>',
  'a circle': '<circle cx="50" cy="40" r="25"/>',
  'its own scale': '<path d="M10 10h30v20" fill="none" stroke="red" stroke-width="3" transform="translate(5 5) scale(2)"/>',
  'a rotated shape': '<rect x="20" y="20" width="60" height="40" fill="none" stroke="red" stroke-width="4" transform="rotate(20 50 40)"/>'
}
const scales = { 'a scale': 'translate(20 10) scale(1.8)', 'a scale on one axis': 'scale(2.5 1)', 'a mirrored scale': 'translate(220 0) scale(-2 2)' }

test.describe('Ungrouping scaled shapes', () => {
  for (const [name, shape] of Object.entries(shapes)) {
    const style = name.includes('from the group') ? 'stroke="blue" stroke-width="5"' : ''
    for (const [scale, transform] of Object.entries(scales)) {
      test(`keeps the look of ${name} with ${scale}`, async ({ page }) => {
        await visitAndApproveStorage(page)
        // Draws the document without the editor around it
        const draw = () => page.evaluate(async () => {
          const { svgCanvas } = window.svgEditor
          svgCanvas.clearSelection()
          const image = new Image()
          image.src = `data:image/svg+xml,${encodeURIComponent(svgCanvas.getSvgString())}`
          await image.decode()
          const context = new OffscreenCanvas(300, 200).getContext('2d')
          context.drawImage(image, 0, 0)
          const { data } = context.getImageData(0, 0, 300, 200)
          return Array.from({ length: data.length / 4 }, (_, i) => data[i * 4 + 3])
        })
        for (const [button, artwork] of [
          ['#tool_ungroup', `<g id="target" ${style} transform="${transform}">${shape}</g>`],
          ['#tool_unlink_use', `<defs><symbol id="symbol" ${style} overflow="visible">${shape}</symbol></defs><use id="target" href="#symbol" transform="${transform}"/>`]
        ]) {
          await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><g class="layer"><title>Layer 1</title>${artwork}</g></svg>`)
          const before = await draw()
          expect(before.filter(alpha => alpha > 0).length).toBeGreaterThan(100)
          const countChanged = async () => (await draw()).filter((alpha, i) => Math.abs(alpha - before[i]) > 60).length

          await page.evaluate(() => {
            const { svgCanvas } = window.svgEditor
            svgCanvas.selectOnly([svgCanvas.getElement('target')], true)
          })
          await page.locator(button).click()
          await expect(page.locator('#target')).toHaveCount(0)
          // A few pixels at the edges can differ
          expect(await countChanged(), button).toBeLessThan(20)
          await page.locator('#tool_undo').click()
          await expect(page.locator('#target')).toHaveCount(1)
          expect(await countChanged(), `${button}, undone`).toBe(0)
          await page.locator('#tool_redo').click()
          expect(await countChanged(), `${button}, redone`).toBeLessThan(20)
        }
      })
    }
  }

  test('still writes the scale into a shape without an outline', async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><g class="layer"><title>Layer 1</title>
      <g id="target" transform="scale(2)"><rect id="shape" x="20" y="20" width="60" height="40"/></g>
    </g></svg>`)
    await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      svgCanvas.selectOnly([svgCanvas.getElement('target')], true)
    })
    await page.locator('#tool_ungroup').click()
    await expect(page.locator('#shape')).toHaveAttribute('width', '120')
    await expect(page.locator('#shape')).not.toHaveAttribute('transform')
  })
})
