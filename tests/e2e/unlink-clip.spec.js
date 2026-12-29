import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const pixels = page => page.evaluate(async () => {
  const svg = window.svgEditor.svgCanvas.getSvgString()
  const image = new Image()
  image.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
  await image.decode()
  const context = new OffscreenCanvas(320, 160).getContext('2d')
  context.drawImage(image, 0, 0)
  return Array.from({ length: 30 }, (_, i) => {
    const [r, , b, a] = context.getImageData(i * 10 + 5, 65, 1, 1).data
    return a ? r > b ? 'r' : 'b' : '-'
  }).join('')
})

for (const [name, effect] of [
  ['clip path', 'clip-path="url(#cut)"'],
  ['mask', 'mask="url(#fade)"'],
  ['shared bounding box', 'clip-path="url(#half)"'],
  ['styled clip and mask', 'class="crop" mask="url(#fade)"']
]) {
  test(`unlink keeps the ${name} on a transformed instance`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="160">
      <style>.crop {clip-path:url(#cut)}</style>
      <defs>
        <clipPath id="cut"><rect x="30" width="90" height="140"/></clipPath>
        <clipPath id="half" clipPathUnits="objectBoundingBox"><rect width=".5" height="1"/></clipPath>
        <mask id="fade" maskUnits="userSpaceOnUse" width="300" height="160">
          <rect x="70" width="120" height="160" fill="white"/>
        </mask>
        <symbol id="flag" viewBox="0 0 80 40">
          <rect width="40" height="40" fill="red"/><rect x="40" width="40" height="40" fill="blue"/>
        </symbol>
      </defs>
      <g class="layer"><title>Artwork</title>
        <use id="copy" href="#flag" x="40" y="20" width="160" height="80" transform="translate(30 0)" ${effect}/>
      </g>
    </svg>`)
    const before = await pixels(page)
    const painted = before.replaceAll('-', '').length
    expect(painted).toBeGreaterThan(0)
    expect(painted).toBeLessThan(16)
    await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('copy')], true))
    await page.locator('#tool_unlink_use').click()
    await expect(page.locator('#copy')).toHaveCount(0)
    const selected = await page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements()
      .filter(Boolean).map(el => [el.localName, el.querySelectorAll('rect[id]').length]))
    expect(selected).toEqual([['g', 2]])
    expect(await pixels(page)).toBe(before)
    await page.locator('#tool_undo').click()
    await expect(page.locator('#copy')).toHaveCount(1)
    expect(await pixels(page)).toBe(before)
    await page.locator('#tool_redo').click()
    expect(await pixels(page)).toBe(before)
    await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
    expect(await pixels(page)).toBe(before)
  })
}
