import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('a shape with a pathLength', () => {
  // A quarter of each outline is drawn, whatever its real length is
  const dashes = 'pathLength="100" stroke-dasharray="25 75" fill="none" stroke="#000" stroke-width="12"'
  const drawing = shape => `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <g class="layer"><title>Layer 1</title>${shape}</g>
  </svg>`

  // How many pixels differ between a drawing and what the editor would save
  const changedPixels = (page, original) => page.evaluate(async original => {
    const pixels = async svg => {
      const image = new Image()
      image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`
      await image.decode()
      const context = new OffscreenCanvas(400, 300).getContext('2d')
      context.drawImage(image, 0, 0)
      return context.getImageData(0, 0, 400, 300).data
    }
    const before = await pixels(original)
    const after = await pixels(window.svgEditor.svgCanvas.svgCanvasToString())
    let count = 0
    for (let i = 3; i < before.length; i += 4) {
      if (Math.abs(before[i] - after[i]) > 128) count++
    }
    return count
  }, original)

  test('saving with rounded coordinates keeps dashes measured in fractions of the outline', async ({ page }) => {
    await visitAndApproveStorage(page)
    const original = drawing(`<path d="M20 80H380" pathLength="1" stroke="black" stroke-width="12"
      stroke-dasharray="0.025" stroke-dashoffset="0.004"/>
      <path d="M20 160H380" pathLength="0.125" stroke="black" stroke-width="12"
        stroke-dasharray="0.0125 0.0125"/>`)
    await setSvgSource(page, original)
    await page.evaluate(() => window.svgEditor.svgCanvas.setSvgOption('round_digits', 2))
    expect(await changedPixels(page, original)).toBe(0)
  })

  for (const [name, shape] of Object.entries({
    circle: `<circle id="shape" cx="150" cy="120" r="60" ${dashes}/>`,
    ellipse: `<ellipse id="shape" cx="150" cy="120" rx="80" ry="50" ${dashes}/>`,
    line: `<line id="shape" x1="50" y1="60" x2="250" y2="160" ${dashes}/>`,
    rectangle: `<rect id="shape" x="60" y="60" width="150" height="100" rx="20" ${dashes}/>`
  })) {
    test(`keeps the dashes of a ${name} when opening it and converting it to a path`, async ({ page }) => {
      await visitAndApproveStorage(page)
      const original = drawing(shape)
      await setSvgSource(page, original)
      expect(await changedPixels(page, original)).toBeLessThan(30)

      await page.evaluate(() => {
        const { svgCanvas } = window.svgEditor
        svgCanvas.selectOnly([document.getElementById('shape')], true)
        svgCanvas.convertToPath()
      })
      await expect(page.locator('path#shape')).toHaveAttribute('pathLength', '100')
      expect(await changedPixels(page, original)).toBeLessThan(30)
    })
  }
})
