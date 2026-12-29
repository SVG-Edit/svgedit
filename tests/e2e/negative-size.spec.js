import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

for (const [field, attribute, markup] of [
  ['circle_r', 'r', '<circle id="shape" cx="100" cy="100" r="40"/>'],
  ['ellipse_rx', 'rx', '<ellipse id="shape" cx="100" cy="100" rx="40" ry="20"/>'],
  ['rect_width', 'width', '<rect id="shape" x="50" y="50" width="40" height="40"/>'],
  ['image_height', 'height', '<image id="shape" x="50" y="50" width="40" height="40" href="./images/logo.svg"/>']
]) {
  test(`the ${field} field does not accept a negative size`, async ({ page }) => {
    const dialogs = []
    page.on('dialog', dialog => {
      dialogs.push(dialog.message())
      return dialog.accept()
    })
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <g class="layer"><title>Layer 1</title>${markup}</g>
    </svg>`)
    const shape = page.locator('#shape')
    await expect(shape).toHaveCount(1)
    await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('shape')], true))
    const input = page.locator(`#${field} input`)
    await input.fill('-5')
    await input.press('Enter')
    await expect(input).toHaveValue('40')
    await expect(shape).toHaveAttribute(attribute, '40')
    expect(dialogs[0]).toBe('Invalid value given')
  })
}
