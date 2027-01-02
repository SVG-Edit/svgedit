import { test, expect } from './fixtures.js'
import { clickDrawing, setSvgSource, visitAndApproveStorage } from './helpers.js'

async function expectOutlineMidpoint (page, index, midpoint) {
  await page.locator(`#pathpointgrip_${index}`).click({ force: true })
  const outline = page.locator(`#segline_${index}`)
  await expect(outline).toBeVisible()
  const point = await outline.evaluate(el => {
    const p = el.getPointAtLength(el.getTotalLength() / 2).matrixTransform(el.getScreenCTM())
    return { x: p.x, y: p.y }
  })
  expect(point.x).toBeCloseTo(midpoint.x, 0)
  expect(point.y).toBeCloseTo(midpoint.y, 0)
}

test.describe('Control points', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  for (const scaled of ['active', 'background']) {
    test(`dragging a path node follows the pointer with a scaled ${scaled} layer`, async ({ page }) => {
      const back = scaled === 'background'
        ? '<g class="layer" transform="scale(2)"><title>Back</title><rect width="10" height="10"/></g>'
        : ''
      await setSvgSource(page, `<svg width="480" height="320" xmlns="http://www.w3.org/2000/svg">
        ${back}
        <g class="layer" transform="scale(${back ? 1 : 2})"><title>Front</title>
          <path id="route" d="M50 80L180 80" stroke="blue" stroke-width="8" fill="none"/>
        </g>
      </svg>`)
      await page.evaluate(() => window.svgEditor.svgCanvas.setConfig({ gridSnapping: false }))
      const end = () => page.locator('#route').evaluate(path => {
        const p = path.getPointAtLength(path.getTotalLength()).matrixTransform(path.getScreenCTM())
        return { x: p.x, y: p.y }
      })
      const { x, y } = await end()
      await page.mouse.dblclick(x - 30, y)
      await expect(page.locator('#pathpointgrip_1')).toBeVisible()
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + 30, y + 16, { steps: 4 })
      await page.mouse.up()
      const moved = await end()
      expect(moved.x - x).toBeCloseTo(30, 0)
      expect(moved.y - y).toBeCloseTo(16, 0)
      await page.locator('#tool_undo').click()
      expect(await end()).toEqual({ x, y })
      await page.locator('#tool_redo').click()
      expect(await end()).toEqual(moved)
    })
  }

  test('deleting a node on a line keeps the separate dot', async ({ page }) => {
    await setSvgSource(page, `<svg width="480" height="360" xmlns="http://www.w3.org/2000/svg">
      <path id="line" d="M60 60z M100 100L200 100L300 100" fill="none"
        stroke="black" stroke-width="12" stroke-linecap="round"/>
    </svg>`)
    const line = page.locator('#line')
    const commands = async () => (await line.getAttribute('d')).match(/[a-z]|-?[\d.]+/gi)
    const before = await commands()
    await clickDrawing(page, 200, 100, { clickCount: 2 })
    await page.locator('#pathpointgrip_3').click()
    await page.locator('#tool_node_delete').click()
    expect(await commands()).toEqual('M 60 60 z M 100 100 L 300 100'.split(' '))
    await page.locator('#tool_undo').click()
    expect(await commands()).toEqual(before)
  })

  test('deleting a node on a line keeps a separate loop after reopening', async ({ page }) => {
    await setSvgSource(page, `<svg width="400" height="235" xmlns="http://www.w3.org/2000/svg">
      <path id="route" d="M60 60C5 5 115 5 60 60z M100 100L200 100L300 100"
        fill="none" stroke="black" stroke-width="12"/>
    </svg>`)
    await clickDrawing(page, 200, 100, { clickCount: 2 })
    await page.locator('#pathpointgrip_4').click()
    await page.locator('#tool_node_delete').click()
    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    await setSvgSource(page, saved)
    const d = await page.locator('#route').getAttribute('d')
    expect(d.match(/[a-z]|-?[\d.]+/gi)).toEqual('M 60 60 C 5 5 115 5 60 60 z M 100 100 L 300 100'.split(' '))
  })

  test('dragging arc path control points keeps path valid', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
        <title>Layer 1</title>
        <path d="m187,194a114,62 0 1 0 219,2" id="svg_1" fill="#FF0000" stroke="#000000" stroke-width="5"/>
      </g>
    </svg>`)

    const d = await page.locator('#svg_1').getAttribute('d')
    expect(d).toBeTruthy()
    expect(d).not.toContain('NaN')
  })

  test('mixed relative and absolute cubic outlines follow the painted curve after ungrouping', async ({ page }) => {
    await setSvgSource(page, `<svg width="480" height="360" xmlns="http://www.w3.org/2000/svg">
      <g class="layer"><title>Layer 1</title><g id="group" transform="translate(25 15)">
        <path id="wave" fill="red" d="m40 100 c0 -80 40 -80 40 0 S120 180 120 100 s40 -80 40 0 v100 h-120z"/>
      </g></g>
    </svg>`)
    const path = page.locator('#wave')
    // Loading a path normalizes both relative curve commands before node editing.
    expect(await path.evaluate(el => [1, 2, 3].map(i => el.pathSegList.getItem(i).pathSegType))).toEqual([6, 16, 16])
    const screenPoint = (x, y) => path.evaluate((el, [x, y]) => {
      const p = new DOMPoint(x, y).matrixTransform(el.getScreenCTM())
      return { x: p.x, y: p.y }
    }, [x, y])
    const inside = await screenPoint(90, 185)
    // These symmetric cubics reach their highest or lowest point halfway along.
    const midpoints = [await screenPoint(100, 160), await screenPoint(140, 40)]
    await page.mouse.click(inside.x, inside.y)
    await page.locator('#tool_ungroup').click()
    await expect(page.locator('#group')).toHaveCount(0)
    await page.locator('#canvasBackground').click({ force: true })
    await page.mouse.dblclick(inside.x, inside.y)
    const d = await path.getAttribute('d')
    for (const [i, midpoint] of midpoints.entries()) {
      await expectOutlineMidpoint(page, i + 2, midpoint)
    }
    expect(await path.getAttribute('d')).toBe(d)
  })

  test('smooth cubic outlines reset after a move or a straight line', async ({ page }) => {
    await setSvgSource(page, `<svg width="480" height="360" xmlns="http://www.w3.org/2000/svg">
      <g class="layer"><title>Layer 1</title><path id="loops" fill="red"
        d="M20 40C20 20 50 20 50 40 M80 100S110 110 140 120L140 170S110 160 80 150C30 150 30 100 80 100Z"/>
      </g></svg>`)
    const path = page.locator('#loops')
    const [inside, first, afterLine] = await path.evaluate(el =>
      [[100, 125], [110, 110], [110, 160]].map(([x, y]) => {
        const p = new DOMPoint(x, y).matrixTransform(el.getScreenCTM())
        return { x: p.x, y: p.y }
      })
    )
    await page.mouse.dblclick(inside.x, inside.y)
    // Both S commands trace straight lines, despite the cubic before the subpath
    // and the cubic that closes it. Neither curve supplies their first control.
    await expectOutlineMidpoint(page, 3, first)
    await expectOutlineMidpoint(page, 5, afterLine)
  })

  test('smooth cubic outlines refresh before releasing the pointer after changing the preceding segment', async ({ page }) => {
    await setSvgSource(page, `<svg width="480" height="360" xmlns="http://www.w3.org/2000/svg">
      <g class="layer"><title>Layer 1</title><path id="wave" fill="red"
        d="M40 100 C40 20 80 20 80 100 S120 180 120 100 L120 200 L40 200Z"/>
      </g></svg>`)
    const path = page.locator('#wave')
    const inside = await path.evaluate(el => {
      const p = new DOMPoint(90, 185).matrixTransform(el.getScreenCTM())
      return { x: p.x, y: p.y }
    })
    await page.mouse.dblclick(inside.x, inside.y)
    await page.locator('#pathpointgrip_1').click({ force: true })
    await page.locator('#seg_type select').selectOption('4')
    expect(await path.evaluate(el => el.pathSegList.getItem(1).pathSegType)).toBe(4)

    // A type edit changes S's implicit first control. The outline must match
    // as soon as the next grip is pressed, not only after mouseup refreshes it.
    const grip = await page.locator('#pathpointgrip_2').boundingBox()
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
    await page.mouse.down()
    try {
      const outline = page.locator('#segline_2')
      await expect(outline).toBeVisible()
      const expected = await path.evaluate(el => {
        const m = el.getScreenCTM()
        // The first segment is now a 40-unit straight line. Read the actual
        // following S length by measuring the original path through that segment.
        const scratch = document.createElementNS(el.namespaceURI, 'path')
        scratch.setAttribute('d', 'M40 100 L80 100 S120 180 120 100')
        const p = el.getPointAtLength(40 + (scratch.getTotalLength() - 40) / 2).matrixTransform(m)
        return { x: p.x, y: p.y }
      })
      const actual = await outline.evaluate(el => {
        const p = el.getPointAtLength(el.getTotalLength() / 2).matrixTransform(el.getScreenCTM())
        return { x: p.x, y: p.y }
      })
      expect(actual.x).toBeCloseTo(expected.x, 0)
      expect(actual.y).toBeCloseTo(expected.y, 0)
    } finally {
      await page.mouse.up()
    }
  })

  test('dragging linked cubic handles preserves the adjacent arc and smooth cubic', async ({ page }) => {
    await setSvgSource(page, `<svg width="520" height="320" xmlns="http://www.w3.org/2000/svg">
      <path id="mixed" d="M40 160 A50 35 15 0 1 140 160 C160 80 240 80 260 160 S360 240 380 160"
        fill="none" stroke="black" stroke-width="6"/>
    </svg>`)
    await page.evaluate(() => window.svgEditor.svgCanvas.setConfig({ gridSnapping: false }))
    const path = page.locator('#mixed')
    const commands = async () => (await path.getAttribute('d')).match(/[a-z]|-?[\d.]+/gi)
    const before = await commands()
    await clickDrawing(page, 200, 100, { clickCount: 2 })
    await expect(page.locator('#tool_node_link')).toHaveAttribute('pressed')

    for (const [handle, dx, dy] of [[1, 20, -16], [2, -16, -12]]) {
      const box = await page.locator(`#ctrlpointgrip_2c${handle}`).boundingBox()
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + dx, y + dy, { steps: 4 })
      await page.mouse.up()
    }
    const after = 'M 40 160 A 50 35 15 0 1 140 160 C 180 64 224 68 260 160 S 360 240 380 160'.split(' ')
    expect(await commands()).toEqual(after)
    await page.locator('#tool_undo').click()
    await page.locator('#tool_undo').click()
    expect(await commands()).toEqual(before)
    await page.locator('#tool_redo').click()
    await page.locator('#tool_redo').click()
    expect(await commands()).toEqual(after)
  })
})
