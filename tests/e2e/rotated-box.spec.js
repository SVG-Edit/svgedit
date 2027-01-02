import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const open = async (page, markup) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg"><g class="layer"><title>Layer 1</title>${markup}</g></svg>`)
}

const round = { x: 100, y: 100, width: 50, height: 50 }
const shapes = {
  'a path with arcs': ['<path id="shape" d="M100,125 A25,25 0 0 1 150,125 A25,25 0 0 1 100,125 Z" transform="rotate(30 125 125)"/>', round],
  'a path with elliptical arcs': ['<path id="shape" d="M100,125 A50,20 0 0 1 200,125 A50,20 0 0 1 100,125 Z" transform="rotate(30 150 125)"/>', { x: 105.6, y: 94.6, width: 88.9, height: 60.8 }],
  'a path with curves': ['<path id="shape" d="M100,100 C100,300 200,300 200,100 Z" transform="rotate(90 150 150)"/>', { x: 50, y: 100, width: 150, height: 100 }],
  'a circle': ['<circle id="shape" cx="125" cy="125" r="25" transform="rotate(45 125 125)"/>', round],
  'a rounded rectangle': ['<rect id="shape" x="100" y="100" width="50" height="50" rx="25" transform="rotate(45 125 125)"/>', round],
  'a rounded rectangle with a radius in pixels': ['<rect id="shape" x="100" y="100" width="50" height="50" rx="25px" transform="rotate(45 125 125)"/>', round],
  'a rectangle rounded by a style sheet': ['<style>#shape { ry: 25px }</style><rect id="shape" x="100" y="100" width="50" height="50" transform="rotate(45 125 125)"/>', round],
  'a rectangle rounded with percentage radii': ['<style>#shape { rx: 5%; ry: 6% }</style><rect id="shape" x="100" y="100" width="50" height="50" transform="rotate(45 125 125)"/>', round],
  'a rectangle whose radius is reset by CSS': ['<style>#shape { rx: auto }</style><rect id="shape" x="100" y="100" width="50" height="50" rx="25" transform="rotate(45 125 125)"/>', { x: 89.64, y: 89.64, width: 70.71, height: 70.71 }],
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

test('a rotated rectangle with a size in inches can be flipped', async ({ page }) => {
  await open(page, '<rect id="shape" x="1in" y="1in" width="1in" height="0.5in" transform="rotate(30 144 120)"/>')
  await page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.selectOnly([document.getElementById('shape')], true)
    svgCanvas.flipSelectedElements(-1, 1)
  })
  await expect(page.locator('#shape')).toHaveAttribute('transform', /^matrix\(-0\.866/)
})

test('measuring a rotated shape adds no gradients to the drawing', async ({ page }) => {
  await open(page, `<defs><linearGradient id="paint"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs>
    <circle id="shape" cx="125" cy="125" r="25" fill="url(#paint)" stroke="url(#paint)" transform="rotate(45 125 125)"/>`)
  const count = await page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.getStrokedBBox([document.getElementById('shape')])
    return svgCanvas.getSvgContent().querySelectorAll('linearGradient').length
  })
  expect(count).toBe(1)
})

test('reorienting a rotated path keeps the shape of its arcs', async ({ page }) => {
  await open(page, '<path id="shape" d="M100,125 A50,20 0 0 1 200,125 A50,20 0 0 1 100,125 Z" fill="green" transform="rotate(30 150 125)"/>')
  const outline = () => page.locator('#shape').evaluate(elem => {
    const length = elem.getTotalLength()
    const matrix = elem.parentNode.getCTM().inverse().multiply(elem.getCTM())
    return Array.from({ length: 10 }, (_, i) => elem.getPointAtLength(length * i / 10).matrixTransform(matrix)).flatMap(({ x, y }) => [x, y])
  })
  const before = await outline()
  await page.locator('#shape').click()
  await page.locator('#tool_reorient').click()
  await expect(page.locator('#shape')).not.toHaveAttribute('transform')
  const after = await outline()
  after.forEach((value, i) => expect(value).toBeCloseTo(before[i], 0))
})

for (const [transform, direction, edge] of [['skewX(45)', 'r', 640], ['skewY(45)', 'b', 480]]) {
  test(`aligning a triangle with ${transform} puts its actual tip on the page edge`, async ({ page }) => {
    await open(page, `<polygon id="shape" points="20,20 120,20 20,100" transform="${transform}"/>`)
    const shape = page.locator('#shape')
    const read = () => shape.evaluate((el, horizontal) => {
      const inverse = el.parentElement.getScreenCTM().inverse()
      return Math.max(...Array.from(el.points, point => {
        const pt = point.matrixTransform(el.getScreenCTM()).matrixTransform(inverse)
        return horizontal ? pt.x : pt.y
      }))
    }, direction === 'r')
    const before = await read()
    await shape.evaluate((el, direction) => {
      const canvas = window.svgEditor.svgCanvas
      canvas.selectOnly([el], true)
      canvas.alignSelectedElements(direction, 'page')
    }, direction)
    expect(await read()).toBeCloseTo(edge, 1)
    await page.locator('#tool_undo').click()
    expect(await read()).toBeCloseTo(before, 1)
    await page.locator('#tool_redo').click()
    expect(await read()).toBeCloseTo(edge, 1)
    await expect(page.locator('#svgcontent path')).toHaveCount(0)
  })
}

test('a fractional angle leaves Reorient Path available', async ({ page }) => {
  await open(page, '<path id="shape" d="M20 20H130V70H20Z"/>')
  const path = page.locator('#shape')
  await path.click()
  const angle = page.locator('#angle input')
  await angle.fill('0.5')
  await angle.press('Enter')
  await expect(path).toHaveAttribute('transform', /rotate\(0\.5/)
  const reorient = page.locator('#tool_reorient')
  expect(await reorient.evaluate(el => el.disabled || el.classList.contains('disabled'))).toBe(false)
  await reorient.click()
  await expect(path).not.toHaveAttribute('transform', /rotate/)
  await page.locator('#tool_undo').click()
  await expect(path).toHaveAttribute('transform', /rotate\(0\.5/)
})
