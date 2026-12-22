import { expect, test } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('whitespace in a viewBox keeps the right edge on the saved page', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" viewBox=" 0 0 180&#9;100 ">
    <rect x="136" y="56" width="38" height="36" fill="purple"/>
  </svg>`)
  const saved = await page.evaluate(async () => {
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(window.svgEditor.svgCanvas.getSvgString())
    await image.decode()
    const context = document.createElement('canvas').getContext('2d')
    context.drawImage(image, 0, 0)
    return { size: [image.width, image.height], pixel: Array.from(context.getImageData(160, 80, 1, 1).data) }
  })
  expect(saved).toEqual({ size: [180, 100], pixel: [128, 0, 128, 255] })
})

test('equivalent viewBox separators give imports the same size', async ({ page }) => {
  await visitAndApproveStorage(page)
  const [plain, commas, spaces, tab] = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    return ['0 0 100 180', '0,0,100,180', ' 0 0 100 180 ', '0 0 100&#9;180'].map(viewBox => {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="50" height="90" viewBox="${viewBox}">
        <rect width="100" height="180"/>
      </svg>`
      const imported = canvas.importSvgString(svg, false, false, true)
      const { width, height } = imported.getBoundingClientRect()
      return { width, height }
    })
  })
  expect(plain.width).toBeGreaterThan(0)
  expect(plain.height).toBeGreaterThan(0)
  expect([commas, spaces, tab]).toEqual([plain, plain, plain])
})

test('breaking the link to an imported SVG keeps its viewBox origin', async ({ page }) => {
  await visitAndApproveStorage(page)
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const imported = canvas.importSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="80" viewBox=" 20 10 100 80 ">
      <rect x="20" y="10" width="100" height="80" fill="blue"/>
    </svg>`, true, false, true)
    canvas.selectOnly([imported])
  })
  const instance = page.locator('#svgcontent .layer > use')
  await expect(instance).toBeVisible()
  // The rectangle fills the viewport. Use its placement rather than the
  // browser's bounding box for a <use> with a nonzero viewBox origin.
  const before = await instance.evaluate(el => {
    const { x, y } = new DOMPoint(el.x.baseVal.value, el.y.baseVal.value).matrixTransform(el.getScreenCTM())
    return { x, y, width: 100, height: 80 }
  })
  await page.locator('#tool_unlink_use').click()
  const artwork = page.locator('#svgcontent .layer > rect')
  await expect(artwork).toBeVisible()
  expect(await artwork.boundingBox()).toEqual(before)
})
