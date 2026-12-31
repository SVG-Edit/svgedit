import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const editSecondNode = async (page, attributes = '') => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer"><title>Layer 1</title>
      <path id="shape" d="M60 60L160 60L160 160L60 160z" fill="red" ${attributes}/>
    </g>
  </svg>`)
  await page.locator('#tool_select').click()
  await page.locator('#shape').dblclick()
  await expect.poll(() => page.evaluate(() => window.svgEditor.svgCanvas.getMode())).toBe('pathedit')
  await page.locator('#pathpointgrip_1').click()
}
const nodes = (page) => page.locator('#shape').evaluate(elem => elem.getAttribute('d')
  .match(/-?[\d.]+/g).map(number => Math.round(Number(number))).join(' '))
const square = '60 60 160 60 160 160 60 160 60 60'

test('Delete removes the selected node of a path', async ({ page }) => {
  await editSecondNode(page)
  await page.keyboard.press('Delete')
  await expect.poll(() => nodes(page)).toBe('60 60 160 160 60 160 60 60')
  await page.locator('#tool_undo').click()
  expect(await nodes(page)).toBe(square)
})

for (const [key, distance] of [['ArrowRight', 1], ['Shift+ArrowRight', 10]]) {
  test(`${key} moves the selected node of a path by ${distance}`, async ({ page }) => {
    await editSecondNode(page)
    const x = await page.evaluate(distance => {
      const { svgCanvas, configObj } = window.svgEditor
      configObj.curConfig.gridSnapping = false
      return Math.round(160 + distance / svgCanvas.getZoom())
    }, distance)
    await page.keyboard.press(key)
    await expect.poll(() => nodes(page)).toBe(`60 60 ${x} 60 160 160 60 160 60 60`)
    await page.locator('#tool_undo').click()
    expect(await nodes(page)).toBe(square)
  })
}

for (const [key, distance] of [['ArrowRight', 1], ['Shift+ArrowRight', 10]]) {
  test(`${key} nudges a transformed path node and Undo restores the path on the page`, async ({ page }) => {
    await editSecondNode(page, 'transform="translate(400 0) rotate(90) scale(2)"')
    const grip = () => page.locator('#pathpointgrip_1').evaluate(elem => {
      const { x, y } = elem.getBoundingClientRect()
      return { x: Math.round(x), y: Math.round(y) }
    })
    const bounds = () => page.locator('#shape').evaluate(elem => {
      const box = elem.getBoundingClientRect()
      const origin = elem.ownerSVGElement.getBoundingClientRect()
      return [box.left - origin.left, box.top - origin.top, box.width, box.height]
    })
    const expectBounds = async (expected) => {
      const actual = await bounds()
      actual.forEach((v, i) => expect(v).toBeCloseTo(expected[i], 1))
    }
    await page.evaluate(() => { window.svgEditor.configObj.curConfig.gridSnapping = false })
    const beforeGrip = await grip()
    const before = await bounds()
    await page.keyboard.press(key)
    await expect.poll(async () => (await grip()).x).toBe(beforeGrip.x + distance)
    expect((await grip()).y).toBe(beforeGrip.y)
    const after = await bounds()

    await page.locator('#tool_undo').click()
    await expectBounds(before)
    await page.locator('#tool_redo').click()
    await expectBounds(after)
  })
}

for (const [key, distance] of [['ArrowRight', 1], ['Shift+ArrowRight', 10]]) {
  test(`${key} moves a node in a nested viewBox by ${distance} screen pixels`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <g class="layer"><title>Layer 1</title>
        <svg x="40" y="25" width="200" height="200" viewBox="0 0 100 100">
          <g id="innerGroup"><path id="shape" d="M10 20L30 30L10 40z" fill="red"/></g>
        </svg>
      </g>
    </svg>`)
    await page.locator('#tool_select').click()
    await page.evaluate(() => {
      window.svgEditor.configObj.curConfig.gridSnapping = false
      window.svgEditor.svgCanvas.setContext('innerGroup')
    })
    const shape = page.locator('#shape')
    await shape.dblclick()
    await expect.poll(() => page.evaluate(() => window.svgEditor.svgCanvas.getMode())).toBe('pathedit')
    const grip = page.locator('#pathpointgrip_1')
    const box = await grip.boundingBox()
    const bounds = await shape.boundingBox()
    expect(box.x + box.width / 2).toBeCloseTo(bounds.x + bounds.width, 0)
    expect(box.y + box.height / 2).toBeCloseTo(bounds.y + bounds.height / 2, 0)
    await grip.click()
    // The selected node is the rightmost point; measure the drawing, not
    // just its edit overlay, which lives outside the nested viewport.
    const right = () => shape.evaluate(elem => elem.getBoundingClientRect().right)
    const before = await right()
    await page.keyboard.press(key)
    await expect.poll(right).toBeCloseTo(before + distance, 1)
    await page.locator('#tool_undo').click()
    await expect.poll(right).toBeCloseTo(before, 1)
    await page.locator('#tool_redo').click()
    await expect.poll(right).toBeCloseTo(before + distance, 1)
  })
}
