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
