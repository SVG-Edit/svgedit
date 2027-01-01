import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

for (const [size, expected] of [
  ['width="500"', [500, 70]],
  ['height="300" width="100%"', [90, 300]],
  ['width="2in" height="50%"', [192, 70]],
  ['width="100%" height="100%"', [90, 70]]
]) {
  test(`opening without a viewBox sizes each axis independently for ${size}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" ${size}>
      <rect x="10" y="20" width="80" height="50"/>
    </svg>`)
    const sizeOfPage = () => page.evaluate(() => {
      const { w, h } = window.svgEditor.svgCanvas.getResolution()
      return [w, h]
    })
    expect(await sizeOfPage()).toEqual(expected)
    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    await setSvgSource(page, saved)
    expect(await sizeOfPage()).toEqual(expected)
  })
}

test('an empty page keeps its specified width and falls back only for height', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, '<svg xmlns="http://www.w3.org/2000/svg" width="320"/>')
  const size = await page.evaluate(() => {
    const { w, h } = window.svgEditor.svgCanvas.getResolution()
    return [w, h]
  })
  expect(size).toEqual([320, 100])
})
