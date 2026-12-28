import { test, expect } from './fixtures.js'
import { clickDrawing, setSvgSource, visitAndApproveStorage } from './helpers.js'

test('unlinking the only copy of a visible nested SVG keeps the original and the copy in place', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <g class="layer"><title>Layer 1</title>
      <svg id="badge" x="20" y="30" width="60" height="40" viewBox="0 0 30 20">
        <rect id="tile" width="30" height="20" fill="teal"/>
      </svg>
      <use id="copy" href="#badge" x="120" y="50"/>
    </g>
  </svg>`)
  const original = page.locator('#badge > #tile')
  const box = await original.boundingBox()
  const check = async () => {
    await expect(page.locator('#copy')).toHaveCount(0)
    await expect(original).toBeVisible()
    expect(await original.boundingBox()).toEqual(box)
    const copy = page.locator('#svgcontent .layer rect:not(#tile)')
    await expect(copy).toHaveCount(1)
    const moved = await copy.boundingBox()
    expect(moved.x - box.x).toBeCloseTo(120, 1)
    expect(moved.y - box.y).toBeCloseTo(50, 1)
    expect(moved.width).toBeCloseTo(box.width, 1)
    expect(moved.height).toBeCloseTo(box.height, 1)
  }
  await clickDrawing(page, 165, 95)
  await page.locator('#tool_unlink_use').click()
  await check()
  await page.locator('#tool_undo').click()
  await expect(page.locator('#copy')).toHaveAttribute('href', '#badge')
  await expect(page.locator('#svgcontent .layer rect')).toHaveCount(1)
  await page.locator('#tool_redo').click()
  await check()
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await check()
})

for (const [name, attributes, placement = ''] of [
  ['a transformed viewport', 'transform="translate(12 5) rotate(12 30 20)"'],
  ['a rotated instance', 'transform="rotate(8)"', 'transform="rotate(15 100 80)"'],
  ['a clipped viewport', 'overflow="hidden"'],
  ['visible overflow', 'overflow="visible"']
]) {
  test(`unlinking a nested SVG preserves ${name} and removes the unused definition`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
      <defs><g><svg id="badge" x="20" y="10" width="50" height="30" viewBox="0 0 50 30" ${attributes}>
        <linearGradient id="fade" gradientUnits="userSpaceOnUse" x2="100%">
          <stop stop-color="red"/><stop offset="1" stop-color="blue"/>
        </linearGradient>
        <rect x="-10" y="-5" width="70" height="40" fill="url(#fade)"/>
      </svg></g></defs>
      <g class="layer"><title>Layer 1</title>
        <use id="copy" href="#badge" x="70" y="50" width="100" height="60" ${placement}/>
      </g>
    </svg>`)
    const difference = () => page.evaluate(async () => {
      const { svgCanvas } = window.svgEditor
      const image = new Image()
      image.src = 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(svgCanvas.getSvgContent()))
      await image.decode()
      const ctx = new OffscreenCanvas(300, 200).getContext('2d')
      ctx.drawImage(image, 0, 0)
      const { data } = ctx.getImageData(0, 0, 300, 200)
      const before = window.originalPixels
      window.originalPixels ??= data
      let count = 0
      for (let i = 0; i < data.length; i += 4) {
        if ([0, 1, 2, 3].some(c => Math.abs(data[i + c] - (before?.[i + c] || 0)) > 50)) count++
      }
      return count
    })
    expect(await difference()).toBeGreaterThan(1000)
    await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      svgCanvas.selectOnly([svgCanvas.getElement('copy')], true)
    })
    await page.locator('#tool_unlink_use').click()
    await expect(page.locator('#copy')).toHaveCount(0)
    expect(await difference()).toBeLessThan(20)
    await expect(page.locator('#svgcontent #badge')).toHaveCount(0)
    await page.locator('#tool_undo').click()
    await expect(page.locator('#copy')).toHaveAttribute('href', '#badge')
    expect(await difference()).toBe(0)
    await page.locator('#tool_redo').click()
    expect(await difference()).toBeLessThan(20)
  })
}
