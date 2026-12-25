import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const open = async (page, markup) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg"><g class="layer"><title>Layer 1</title>${markup}</g></svg>`)
}

const round = { x: 100, y: 100, width: 50, height: 50 }
const shapes = {
  'a path with arcs': ['<path id="shape" d="M100,125 A25,25 0 0 1 150,125 A25,25 0 0 1 100,125 Z" transform="rotate(30 125 125)"/>', round],
  'a path with curves': ['<path id="shape" d="M100,100 C100,300 200,300 200,100 Z" transform="rotate(90 150 150)"/>', { x: 50, y: 100, width: 150, height: 100 }],
  'a circle': ['<circle id="shape" cx="125" cy="125" r="25" transform="rotate(45 125 125)"/>', round],
  'a rounded rectangle': ['<rect id="shape" x="100" y="100" width="50" height="50" rx="25" transform="rotate(45 125 125)"/>', round],
  'a rectangle': ['<rect id="shape" x="100" y="100" width="100" height="40" transform="rotate(90 150 120)"/>', { x: 130, y: 70, width: 40, height: 100 }]
}

for (const [name, [markup, expected]] of Object.entries(shapes)) {
  test(`the box fits ${name} after a rotation`, async ({ page }) => {
    await open(page, markup)
    const { box, left } = await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      const elem = document.getElementById('shape')
      const { x, y, width, height } = svgCanvas.getStrokedBBox([elem])
      svgCanvas.selectOnly([elem], true)
      svgCanvas.alignSelectedElements('l', 'page')
      return { box: { x, y, width, height }, left: svgCanvas.getStrokedBBox([elem]).x }
    })
    for (const [key, value] of Object.entries(expected)) expect(box[key]).toBeCloseTo(value, 0)
    expect(left).toBeCloseTo(0, 1)
  })
}

test('aligning a rectangle after a right-angle rotation adds nothing to the drawing', async ({ page }) => {
  await open(page, shapes['a rectangle'][0])
  const source = await page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.selectOnly([document.getElementById('shape')], true)
    svgCanvas.alignSelectedElements('l', 'page')
    return svgCanvas.getSvgString()
  })
  expect(source).toContain('<rect')
  expect(source).not.toContain('<path')
})
