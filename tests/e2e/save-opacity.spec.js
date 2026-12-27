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

test('Save As keeps references to IDs and classes that look like numbers', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40">
    <style>[class="003"] { fill: blue }</style>
    <defs>
      <rect id="001" width="20" height="20" fill="red"/>
      <rect id="1" width="20" height="20" fill="lime"/>
      <linearGradient id="1e2"><stop stop-color="gold"/></linearGradient>
    </defs>
    <use href="#001"/><use href="#1" x="30"/>
    <rect class="003" x="60" width="20" height="20"/>
    <rect x="90" width="20" height="20" fill="url(#1e2)"/>
  </svg>`)

  const colors = source => page.evaluate(async svg => {
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
    await image.decode()
    const context = document.createElement('canvas').getContext('2d')
    context.drawImage(image, 0, 0)
    return [10, 40, 70, 100].map(x => Array.from(context.getImageData(x, 10, 1, 1).data))
  }, source)
  const expected = [[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [255, 215, 0, 255]]
  const saved = await downloadSvg(page, '#tool_save_as')
  expect(await colors(saved)).toEqual(expected)

  await setSvgSource(page, saved)
  expect(await colors(await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))).toEqual(expected)
})
