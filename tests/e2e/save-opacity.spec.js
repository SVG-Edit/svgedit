import { readFile } from 'node:fs/promises'
import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

test.beforeEach(async ({ page }) => {
  // Remove inherited picker APIs too so the test always uses the download fallback.
  await page.addInitScript(() => {
    for (let owner = window; owner; owner = Object.getPrototypeOf(owner)) {
      delete owner.showOpenFilePicker
      delete owner.showSaveFilePicker
      delete owner.showDirectoryPicker
    }
  })
  await visitAndApproveStorage(page)
})

const downloadSvg = async (page, button) => {
  await openMainMenu(page)
  const downloading = page.waitForEvent('download')
  await page.locator(button).click()
  const file = await downloading
  return readFile(await file.path(), 'utf8')
}

test('Save As preserves fractional opacity while rounding coordinates', async ({ page }) => {
  await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
    <g class="layer"><title>Layer 1</title>
      <rect id="shape" x="90.1234" y="90" width="100" height="100" fill="red"
        fill-opacity="0.375" stroke="blue" stroke-opacity="0.005"/>
    </g>
  </svg>`)
  const shape = page.locator('#shape')
  await shape.click()
  const field = page.locator('#opacity input')
  await field.fill('0.4%')
  await field.press('Enter')
  await expect(shape).toHaveAttribute('opacity', '0.004')

  const source = await downloadSvg(page, '#tool_save_as')
  await page.reload()
  await setSvgSource(page, source)
  await expect(shape).toHaveAttribute('x', '90.12')
  await expect(shape).toHaveAttribute('opacity', '0.004')
  await expect(shape).toHaveAttribute('fill-opacity', '0.375')
  await expect(shape).toHaveAttribute('stroke-opacity', '0.005')
})

// Use a fresh drawing and a single download for each command, as browsers
// can prompt or throttle when a page requests multiple file downloads.
for (const [command, button, digits, expectedX] of [
  ['Save As', '#tool_save_as', 4, '90.1235'],
  ['Save', '#tool_save', 0, '90'],
  ['Save', '#tool_save', -1, '90.12'],
  ['Save As', '#tool_save_as', 101, '90.12'],
  ['Save As', '#tool_save_as', 3.5, '90.12']
]) {
  test(`${command} writes x="${expectedX}" when round_digits is ${digits}`, async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <rect id="shape" x="90.123456" y="90" width="100" height="100"/>
    </svg>`)
    await page.evaluate(digits => window.svgEditor.svgCanvas.setSvgOption('round_digits', digits), digits)
    const source = await downloadSvg(page, button)
    const x = await page.evaluate(svg => new DOMParser().parseFromString(svg, 'image/svg+xml')
      .getElementById('shape').getAttribute('x'), source)
    expect(x).toBe(expectedX)
    expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSvgOption().round_digits)).toBe(digits)
  })
}

test('Save As keeps closely spaced gradient stops distinct when rounding coordinates', async ({ page }) => {
  await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="stripe">
        <stop offset="0.499" stop-color="red"/>
        <stop offset="0.501" stop-color="blue"/>
      </linearGradient>
    </defs>
    <rect id="shape" x="10.123" width="600" height="100" fill="url(#stripe)"/>
  </svg>`)

  const source = await downloadSvg(page, '#tool_save_as')
  await page.reload()
  await setSvgSource(page, source)
  await expect(page.locator('#shape')).toHaveAttribute('x', '10.12')
  const stops = page.locator('#svgcontent linearGradient stop')
  await expect(stops.nth(0)).toHaveAttribute('offset', '0.499')
  await expect(stops.nth(1)).toHaveAttribute('offset', '0.501')
})
