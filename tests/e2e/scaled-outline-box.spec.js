import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

// All outlines are drawn 12 wide around a shape from 150,150 to 330,270
const shapes = {
  'a large scale': '<rect id="shape" x="50" y="50" width="60" height="40" fill="none" stroke="red" stroke-width="4" transform="scale(3)"/>',
  'a small scale': '<rect id="shape" x="15000" y="15000" width="18000" height="12000" fill="none" stroke="red" stroke-width="1200" transform="scale(0.01)"/>',
  'no transform': '<rect id="shape" x="150" y="150" width="180" height="120" fill="none" stroke="red" stroke-width="12"/>'
}

test.describe('The box around an outline', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  for (const [name, markup] of Object.entries(shapes)) {
    test(`fits a shape with ${name}`, async ({ page }) => {
      await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg"><g class="layer"><title>Layer 1</title>${markup}</g></svg>`)
      const result = await page.evaluate(() => {
        const { svgCanvas } = window.svgEditor
        const elem = document.getElementById('shape')
        const { x, y, width, height } = svgCanvas.getStrokedBBox([elem])
        svgCanvas.selectOnly([elem], true)
        svgCanvas.alignSelectedElements('l', 'page')
        const page = document.querySelector('#canvasBackground > rect').getBoundingClientRect()
        return { box: [x, y, width, height], left: elem.getBoundingClientRect().x - page.x }
      })
      const expected = [144, 144, 192, 132]
      result.box.forEach((value, i) => expect(value).toBeCloseTo(expected[i], 1))
      expect(Math.abs(result.left)).toBeLessThan(7)
    })
  }

  const frames = {
    ...shapes,
    'a scale and a rotation': '<rect id="shape" x="50" y="50" width="60" height="40" fill="none" stroke="red" stroke-width="4" transform="rotate(30 240 210) scale(3)"/>',
    'a scale on its group': '<g transform="scale(3)"><rect id="shape" x="50" y="50" width="60" height="40" fill="none" stroke="red" stroke-width="4"/></g>'
  }
  for (const [name, markup] of Object.entries(frames)) {
    test(`draws the selection frame around a shape with ${name}`, async ({ page }) => {
      await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg"><g class="layer"><title>Layer 1</title>${markup}</g></svg>`)
      const frame = await page.evaluate(() => {
        const { svgCanvas } = window.svgEditor
        const elem = document.getElementById('shape')
        svgCanvas.selectOnly([elem], true)
        const { x, y, width, height } = svgCanvas.selectorManager.requestSelector(elem).selectorRect.getBBox()
        return [x, y, width, height]
      })
      // The frame has a margin of 1 around the outline
      const expected = [143, 143, 194, 134]
      frame.forEach((value, i) => expect(value).toBeCloseTo(expected[i], 1))
    })
  }

  test('fits a rotated outline with different scales', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg"><g class="layer"><title>Layer 1</title>
      <rect id="shape" x="50" y="50" width="60" height="40" fill="none" stroke="red" stroke-width="4" transform="matrix(0 3 -2 0 400 0)"/></g></svg>`)
    const { x, y, width, height } = await page.evaluate(() => window.svgEditor.svgCanvas.getStrokedBBox([document.getElementById('shape')]))
    expect([x, y, width, height].map(Math.round)).toEqual([216, 144, 88, 192])
  })
})
