import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('shapes with a clip path or mask', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  const load = (page, shape) => setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <defs>
      <clipPath id="clip"><rect x="110" y="90" width="20" height="20"/><circle cx="160" cy="100" r="10"/></clipPath>
      <clipPath id="box" clipPathUnits="objectBoundingBox"><rect width=".5" height=".5"/></clipPath>
      <clipPath id="a:1"><rect x="110" y="90" width="20" height="20"/></clipPath>
      <mask id="mask"><rect x="110" y="90" width="20" height="20" fill="white"/></mask>
    </defs>
    <g class="layer"><title>Layer 1</title>${shape}</g>
  </svg>`)

  const run = (page, method, ...args) => page.evaluate(([method, args]) => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.selectOnly([document.getElementById('shape')], true)
    svgCanvas[method](...args)
  }, [method, args])

  // Where a point of the clip path, which is in the coordinates of the shape, is in the drawing
  const clipPoint = page => page.locator('#shape').evaluate(elem => {
    const matrix = elem.transform.baseVal.consolidate()?.matrix ?? document.getElementById('svgroot').createSVGMatrix()
    const { x, y } = new DOMPoint(110, 90).matrixTransform(matrix)
    return [Math.round(x), Math.round(y)]
  })

  for (const [name, shape] of Object.entries({
    'a rectangle with a clip path': '<rect id="shape" x="100" y="80" width="90" height="60" fill="red" clip-path="url(#clip)"/>',
    'a path with a clip path': '<path id="shape" d="M100 80h90v60h-90z" fill="red" clip-path="url(#clip)"/>',
    'a circle with a clip path in its style': '<circle id="shape" cx="145" cy="110" r="45" fill="red" style="clip-path:url(#clip)"/>',
    'a rectangle with a clip path in a stylesheet': '<style>.clipped{clip-path:url(#clip)}</style><rect id="shape" class="clipped" x="100" y="80" width="90" height="60" fill="red"/>',
    'a rectangle with a clip path with a colon in its ID': '<rect id="shape" x="100" y="80" width="90" height="60" fill="red" clip-path="url(#a:1)"/>',
    'a rectangle with a mask': '<rect id="shape" x="100" y="80" width="90" height="60" fill="red" mask="url(#mask)"/>'
  })) {
    test(`the clip of ${name} moves and flips with it`, async ({ page }) => {
      await load(page, shape)
      const source = await page.locator('#shape').evaluate(elem => elem.outerHTML)

      await run(page, 'moveSelectedElements', 40, 20)
      expect(await clipPoint(page)).toEqual([150, 110])
      await page.locator('#tool_undo').click()
      expect(await page.locator('#shape').evaluate(elem => elem.outerHTML)).toBe(source)
      await page.locator('#tool_redo').click()
      expect(await clipPoint(page)).toEqual([150, 110])
      await page.locator('#tool_undo').click()

      await run(page, 'flipSelectedElements', -1, 1)
      expect(await clipPoint(page)).toEqual([180, 90])
    })
  }

  test('a clip path in units of the shape flips with it', async ({ page }) => {
    await load(page, '<rect id="shape" x="100" y="80" width="90" height="60" fill="red" clip-path="url(#box)"/>')
    // The left half of the shape is visible, so after the flip the right half is
    await run(page, 'flipSelectedElements', -1, 1)
    const visible = x => page.locator('#shape').evaluate((elem, x) => {
      const { left, top, width } = elem.getBoundingClientRect()
      return document.elementFromPoint(left + width * x, top + 5) === elem
    }, x)
    expect(await visible(0.75)).toBe(true)
    expect(await visible(0.25)).toBe(false)
  })

  test('undo keeps the units of the shape', async ({ page }) => {
    await load(page, '<rect id="shape" x="25%" y="2cm" width="20%" height="5em" fill="red" clip-path="url(#box)"/>')
    await run(page, 'moveSelectedElements', 40, 20)
    await expect(page.locator('#shape')).toHaveAttribute('transform', /40/)
    await page.locator('#tool_undo').click()
    await expect(page.locator('#shape')).not.toHaveAttribute('transform')
    for (const [name, value] of Object.entries({ x: '25%', y: '2cm', width: '20%', height: '5em' })) {
      await expect(page.locator('#shape')).toHaveAttribute(name, value)
    }
  })

  test('the clip path of a group moves with it', async ({ page }) => {
    await load(page, '<g id="shape" clip-path="url(#clip)"><rect x="100" y="80" width="90" height="60" fill="red"/></g>')
    await run(page, 'moveSelectedElements', 40, 20)
    expect(await clipPoint(page)).toEqual([150, 110])
  })

  test('the clip follows a shape that is dragged', async ({ page }) => {
    await load(page, '<rect id="shape" x="100" y="80" width="90" height="60" fill="red" clip-path="url(#clip)"/>')
    const box = await page.locator('#shape').boundingBox()
    // Inside the part of the shape that is not clipped
    const [x, y] = [box.x + 20, box.y + 20]
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 40, y + 20, { steps: 4 })
    await page.mouse.up()
    const [cx, cy] = await clipPoint(page)
    expect(cx).toBeGreaterThan(130)
    expect(cy).toBeGreaterThan(100)
  })
})
