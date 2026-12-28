import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('the chosen branch of a switch keeps its paint and clipping after saving', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100">
    <defs><clipPath id="left"><rect width="60" height="100"/></clipPath></defs>
    <switch fill="teal" style="stroke: gold; stroke-width: 4" opacity="0.6" clip-path="url(#left)">
      <rect systemLanguage="zz" width="140" height="80" fill="red"/>
      <rect id="fallback" x="10" y="10" width="130" height="80"/>
    </switch>
  </svg>`)
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await setSvgSource(page, saved)
  // Computed styles alone cannot tell which branch the browser painted.
  const pixels = await page.evaluate(async source => {
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(source)
    await image.decode()
    const ctx = new OffscreenCanvas(160, 100).getContext('2d')
    ctx.drawImage(image, 0, 0)
    const sample = (x, y) => [...ctx.getImageData(x, y, 1, 1).data]
    return [sample(30, 30), sample(5, 5), sample(90, 30)]
  }, saved)
  const [inside, firstOnly, clipped] = pixels
  expect(inside[0]).toBe(0)
  expect(inside[1]).toBeCloseTo(128, -1)
  expect(inside[2]).toBeCloseTo(128, -1)
  expect(inside[3]).toBeCloseTo(153, -1)
  expect(firstOnly[3]).toBe(0)
  expect(clipped[3]).toBe(0)
  const branch = page.locator('#fallback')
  await expect(branch).toHaveCSS('fill', 'rgb(0, 128, 128)')
  await expect(branch).toHaveCSS('stroke', 'rgb(255, 215, 0)')
  await expect(branch).toHaveCSS('stroke-width', '4px')
  await expect(page.locator('#svgcontent switch')).toHaveCSS('opacity', '0.6')
  await expect(page.locator('#svgcontent switch')).toHaveAttribute('clip-path', 'url(#left)')
  await expect(page.locator('#left')).toHaveCount(1)
})
