import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('transform-origin', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  const drawing = content => `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300"><g class="layer"><title>Layer 1</title>${content}</g></svg>`
  const rect = attributes => `<rect id="shape" x="120" y="100" width="100" height="50" fill="red" ${attributes}/>`

  // The pixels of a drawing, by default of the one that would be saved
  const picture = (page, source) => page.evaluate(async source => {
    const image = new Image()
    image.src = `data:image/svg+xml,${encodeURIComponent(source ?? window.svgEditor.svgCanvas.svgCanvasToString())}`
    await image.decode()
    const context = new OffscreenCanvas(400, 300).getContext('2d')
    context.drawImage(image, 0, 0)
    return [...context.getImageData(0, 0, 400, 300).data]
  }, source)

  const changedPixels = (before, after) => {
    let count = 0
    for (let i = 3; i < before.length; i += 4) {
      if (Math.abs(before[i] - after[i]) > 128) count++
    }
    return count
  }

  for (const [name, content] of Object.entries({
    'an attribute': rect('transform="rotate(30)" transform-origin="170 125"'),
    'the style attribute': rect('transform="rotate(30)" style="transform-origin: 170px 125px"'),
    'the center of the drawing': rect('transform="scale(0.5)" transform-origin="center"'),
    'the center of the shape': rect('transform="rotate(30)" style="transform-box: fill-box; transform-origin: center"'),
    'a style sheet': `<style>rect { transform-box: fill-box; transform-origin: 50% 50% }</style>${rect('transform="skewX(20)"')}`,
    'a group and a shape in it': `<g transform="rotate(20)" transform-origin="170 125">${rect('transform="scale(1.5 1)" transform-origin="120 100"')}</g>`,
    'a style sheet with a transform': `<style>rect { transform: rotate(30deg); transform-origin: 170px 125px }</style>${rect('transform="scale(2)"')}`,
    'an attribute with a transform in a style sheet': `<style>rect { transform: rotate(30deg) }</style>${rect('transform-origin="170 125"')}`,
    'a style attribute with a transform in a style sheet': `<style>rect { transform: rotate(30deg) }</style>${rect('style="transform-origin: 170px 125px"')}`,
    'a style sheet for shapes with a transform': `<style>rect[transform] { transform: rotate(30deg); transform-origin: 170px 125px }</style>${rect('transform="scale(2)"')}`,
    'a style sheet in capital letters': `<style>rect { TRANSFORM-ORIGIN: 170px 125px }</style>${rect('transform="rotate(30)"')}`,
    'a corner of the outline': rect('stroke="blue" stroke-width="20" transform="rotate(30)" style="transform-box: stroke-box; transform-origin: 0 0"'),
    'the center of a switch': `<switch transform="rotate(30)" style="transform-box: fill-box; transform-origin: center">${rect('')}</switch>`,
    'a nested drawing': `<svg transform="rotate(30)" transform-origin="170 125">${rect('')}</svg>`
  })) {
    test(`keeps a shape in place with an origin in ${name}`, async ({ page }) => {
      const source = drawing(content)
      const before = await picture(page, source)
      await setSvgSource(page, source)
      expect(changedPixels(before, await picture(page))).toBeLessThan(20)

      // Also after opening the saved drawing again
      await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.svgCanvasToString()))
      expect(changedPixels(before, await picture(page))).toBeLessThan(20)
    })
  }

  test('shows a shape in place that has its origin in a style sheet', async ({ page }) => {
    const box = async () => {
      const { x, y } = await page.locator('#shape').boundingBox()
      return [Math.round(x), Math.round(y)]
    }
    await setSvgSource(page, drawing(rect('transform="rotate(30 170 125)"')))
    const expected = await box()
    await setSvgSource(page, drawing(`<style>rect { transform-origin: 170px 125px }</style>${rect('transform="rotate(30)"')}`))
    expect(await box()).toEqual(expected)
  })

  for (const [name, content] of Object.entries({
    'its origin': `<style>rect { transform-origin: 120px 80px }</style>${rect('transform="rotate(30)"')}`,
    'its transform': `<style>rect { transform: rotate(30deg) }</style>${rect('transform-origin="170 125"')}`
  })) {
    test(`keeps a shape in place after a click when a style sheet sets ${name}`, async ({ page }) => {
      const source = drawing(content)
      const before = await picture(page, source)
      await setSvgSource(page, source)
      await page.locator('#shape').click()
      expect(changedPixels(before, await picture(page))).toBeLessThan(20)
    })
  }

  test('moves a shape that had an origin by the distance it is dragged', async ({ page }) => {
    await setSvgSource(page, drawing(rect('transform="rotate(30)" transform-origin="170 125"')))
    await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      svgCanvas.selectOnly([document.getElementById('shape')], true)
      svgCanvas.moveSelectedElements(40 * svgCanvas.getZoom(), 20 * svgCanvas.getZoom(), true)
    })
    const moved = await picture(page, drawing(rect('transform="translate(40 20) rotate(30 170 125)"')))
    expect(changedPixels(moved, await picture(page))).toBeLessThan(20)
  })

  test('keeps a shape in place when importing a drawing', async ({ page }) => {
    const pictures = []
    for (const transform of ['transform="rotate(30)" transform-origin="50% 50%"', 'transform="rotate(30 200 150)"']) {
      await setSvgSource(page, drawing(''))
      await page.evaluate(source => window.svgEditor.svgCanvas.importSvgString(source, true), drawing(rect(transform)))
      pictures.push(await picture(page))
    }
    expect(pictures[1].filter(Boolean).length).toBeGreaterThan(1000)
    expect(changedPixels(...pictures)).toBeLessThan(20)
  })
})
