import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const picture = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" width="60" height="40"><rect width="60" height="40" fill="gold"/></svg>')}`
const shapes = {
  group: '<g id="item" TRANSFORM><rect x="60" y="50" width="60" height="40" fill="teal"/></g>',
  use: '<defs><rect id="source" width="60" height="40" fill="teal"/></defs><use id="item" href="#source" x="60" y="50" TRANSFORM/>',
  image: `<image id="item" x="60" y="50" width="60" height="40" preserveAspectRatio="none" href="${picture}" TRANSFORM/>`
}

test.describe('Resizing with a scale of its own', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  const grip = async (page, name) => {
    const { x, y, width, height } = await page.locator(`#selectorGrip_resize_${name}`).boundingBox()
    return [x + width / 2, y + height / 2]
  }

  for (const [name, shape] of Object.entries(shapes)) {
    for (const transform of ['scale(2)', 'translate(20 10) scale(1.5 2)', 'rotate(90 90 70) scale(1.5)', 'scale(.5)', 'skewX(20)']) {
      test(`the corner of a ${name} with ${transform} follows the pointer`, async ({ page }) => {
        await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg"><g class="layer"><title>Layer 1</title>
          ${shape.replace('TRANSFORM', `transform="${transform}"`)}</g></svg>`)
        await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('item')], true))
        // Where the corner of the shape itself is on the screen
        const corner = () => page.locator('#item').evaluate(elem => {
          const { x, y, width, height } = elem.getBBox()
          const point = new DOMPoint(x + width, y + height).matrixTransform(elem.getScreenCTM())
          return [point.x, point.y]
        })
        const before = await corner()
        const [x, y] = await grip(page, 'se')
        // An image keeps its proportions without Shift
        if (name === 'image') await page.keyboard.down('Shift')
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(x + 24, y + 30, { steps: 4 })
        await page.mouse.up()
        if (name === 'image') await page.keyboard.up('Shift')
        const after = await corner()
        expect(after[0] - before[0]).toBeCloseTo(24, 0)
        expect(after[1] - before[1]).toBeCloseTo(30, 0)
      })
    }
  }

  for (const transform of ['skewX(-20)', 'skewY(-20)', 'skewX(20)', 'translate(300 0) scale(-1 1) skewX(-20)']) {
    for (const [name, moveX, moveY] of [['se', 24, 30], ['nw', -24, -30], ['e', 24, 0], ['s', 0, 30]]) {
      test(`the ${name} grip of a group with ${transform} stays under the pointer`, async ({ page }) => {
        await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg"><g class="layer"><title>Layer 1</title>
          <g transform="translate(100 100)"><rect width="5" height="5"/></g>
          ${shapes.group.replace('TRANSFORM', `transform="translate(60 60) ${transform}"`)}</g></svg>`)
        await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('item')], true))
        const [x, y] = await grip(page, name)
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(x + 24 * Math.sign(moveX || 1), y + 30 * Math.sign(moveY || 1), { steps: 4 })
        const [gripX, gripY] = await grip(page, name)
        if (moveX) expect(gripX - x).toBeCloseTo(moveX, 0)
        if (moveY) expect(gripY - y).toBeCloseTo(moveY, 0)
        await page.mouse.up()
      })
    }
  }

  // Drags the bottom right grip of the first shape, and returns how much its box on the screen grew
  const dragGrip = async (page, content, inside = false) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg"><g class="layer"><title>Layer 1</title>${content}</g></svg>`)
    const item = page.locator('#item')
    if (inside) {
      const { x, y } = await item.boundingBox()
      await page.mouse.dblclick(x + 5, y + 5)
      await page.mouse.click(x + 5, y + 5)
      expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements()[0].id)).toBe('item')
    } else await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('item')], true))
    const before = await item.boundingBox()
    const [x, y] = await grip(page, 'se')
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 24, y + 30, { steps: 4 })
    await page.mouse.up()
    const after = await item.boundingBox()
    return ['x', 'y', 'width', 'height'].map(name => Math.round(after[name] - before[name]))
  }

  for (const transform of ['translate(300 0) scale(-1 1)', 'translate(300 300) scale(-1.5)', 'translate(0 300) scale(1 -2)']) {
    test(`the visible corner of a mirrored group with ${transform} follows the pointer`, async ({ page }) => {
      expect(await dragGrip(page, shapes.group.replace('TRANSFORM', `transform="${transform}"`))).toEqual([0, 0, 24, 30])
    })
  }

  test('a scaled shape in a scaled group follows the pointer', async ({ page }) => {
    expect(await dragGrip(page, `<g transform="scale(1.5)">${shapes.use.replace('TRANSFORM', 'transform="scale(2)"')}
      <rect x="10" y="10" width="20" height="20"/></g>`, true)).toEqual([0, 0, 24, 30])
  })

  test('a very small scale follows the pointer', async ({ page }) => {
    expect(await dragGrip(page, '<g id="item" transform="scale(.00001)"><rect x="6000000" y="5000000" width="6000000" height="4000000" fill="teal"/></g>')).toEqual([0, 0, 24, 30])
  })
})
