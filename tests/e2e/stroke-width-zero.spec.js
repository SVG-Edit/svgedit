import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
  <g class="layer"><title>Layer 1</title>
    <rect id="box" x="50" y="50" width="100" height="80" fill="red" stroke="blue" stroke-width="5"/>
    <line id="rule" x1="50" y1="180" x2="250" y2="180" stroke="black" stroke-width="5"/>
    <path id="open_path" d="M 50 260 L 100 300" fill="none" stroke="black" stroke-width="5"/>
    <path id="filled_path" d="M 130 260 L 180 300 L 200 260" fill="red" stroke="black" stroke-width="5"/>
    <path id="closed_path" d="M 220 260 L 270 300 L 300 260 Z" fill="none" stroke="black" stroke-width="5"/>
    <g id="path_group" fill="none">
      <path id="inherited_open" d="M 50 330 L 100 370" stroke="black" stroke-width="5"/>
      <path id="group_filled" d="M 130 330 L 180 370 L 200 330" fill="red" stroke="black" stroke-width="5"/>
    </g>
    <g id="pair">
      <line id="inner_line" x1="50" y1="220" x2="250" y2="220" stroke="black" stroke-width="5"/>
      <rect id="inner_box" x="300" y="200" width="60" height="40" fill="red" stroke="blue" stroke-width="5"/>
    </g>
    <polyline id="filled_polyline" points="10,10 70,10 70,50" fill="red" stroke="blue" stroke-width="5"/>
    <path id="pair_path" d="M90 10H150V50" fill="red" stroke="blue" stroke-width="5"/>
    <polyline id="unfilled_polyline" points="170,10 230,10 230,50" fill="none" stroke="blue" stroke-width="5"/>
    <g id="filled_group" fill="red">
      <polyline id="group_polyline" points="250,10 310,10 310,50" stroke="blue" stroke-width="5"/>
    </g>
    <polyline id="styled_polyline" points="330,10 390,10 390,50" stroke="blue" stroke-width="5"/>
    <style>#styled_polyline { fill: red; }</style>
    <polyline id="straight_polyline" points="10,120 70,120" fill="red" stroke="blue" stroke-width="5"/>
    <polyline id="default_polyline" points="90,120 150,120" stroke="blue" stroke-width="5"/>
    <path id="straight_path" d="M 170 120 L 230 120" fill="red" stroke="blue" stroke-width="5"/>
    <path id="straight_h" d="M 250 120 H 310" stroke="blue" stroke-width="5"/>
  </g>
</svg>`

test.describe('Zero stroke width', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, markup)
  })

  const select = (page, ...ids) => page.evaluate(ids => {
    window.svgEditor.svgCanvas.selectOnly(ids.map(id => document.getElementById(id)), true)
  }, ids)
  const enter = async (page, value) => {
    await page.locator('#stroke_width input').click()
    await page.keyboard.type(value)
    await page.keyboard.press('Enter')
  }
  // A new element loses stroke-width="1", which is the SVG default
  const width = async (page, selector) =>
    await page.locator(selector).getAttribute('stroke-width') ?? '1'
  const field = page => page.locator('#stroke_width')
  test('width edits override CSS and undo together for a mixed selection', async ({ page }) => {
    await page.locator('#box').evaluate(box => { box.style.strokeWidth = '8px' })
    await page.locator('#svgcontent style').first().evaluate(style => { style.textContent += '#rule { stroke-width: 8px !important }' })
    await select(page, 'box', 'rule')
    await enter(page, '0')
    const widths = () => page.locator('#box, #rule').evaluateAll(nodes => nodes.map(node => getComputedStyle(node).strokeWidth))
    expect(await widths()).toEqual(['0px', '1px'])
    await page.locator('#tool_undo').click()
    expect(await widths()).toEqual(['8px', '8px'])
    await page.locator('#tool_redo').click()
    expect(await widths()).toEqual(['0px', '1px'])
  })

  test('zero width follows the path drawn by CSS', async ({ page }) => {
    await page.locator('#filled_path').evaluate(path => { path.style.d = 'path("M130 260 H180")' })
    await page.locator('#straight_path').evaluate(path => { path.style.d = 'path("M170 120 H230 V150 Z")' })
    await select(page, 'filled_path', 'straight_path')
    await enter(page, '0')
    expect(await width(page, '#filled_path')).toBe('1')
    expect(await width(page, '#straight_path')).toBe('0')
    await page.locator('#tool_undo').click()
    expect(await width(page, '#filled_path')).toBe('5')
    expect(await width(page, '#straight_path')).toBe('5')
  })

  test('zero width respects hidden and escaped CSS paths', async ({ page }) => {
    await page.locator('#straight_path').evaluate(path => { path.style.d = 'none' })
    await page.locator('#filled_path').evaluate(path => { path.style.d = 'path("M130 260\\a H180")' })
    await select(page, 'filled_path', 'straight_path')
    await enter(page, '0')
    expect(await width(page, '#straight_path')).toBe('0')
    expect(await width(page, '#filled_path')).toBe('1')
  })

  // A rect allows zero, and the next tool starts with that width
  const keepZeroFromRect = async (page, mode) => {
    await select(page, 'box')
    await enter(page, '0')
    await expect(page.locator('#box')).toHaveAttribute('stroke-width', '0')
    await page.evaluate(mode => {
      window.svgEditor.svgCanvas.clearSelection()
      window.svgEditor.svgCanvas.setMode(mode)
    }, mode)
  }
  const drag = async (page, release = true) => {
    const box = await page.locator('#canvasBackground').boundingBox()
    const x = box.x + box.width * 0.3
    const y = box.y + box.height * 0.7
    await page.mouse.move(x, y)
    await page.mouse.down()
    for (let i = 1; i <= 8; i++) {
      await page.mouse.move(x + i * 20, y + (i % 2) * 25, { steps: 5 })
    }
    if (release) await page.mouse.up()
  }
  const drawn = '#svgcontent .layer > :last-child'

  test('widens only the lines of a multiple selection, undone in one step', async ({ page }) => {
    await select(page, 'box', 'rule')
    await enter(page, '0')

    expect(await width(page, '#rule')).toBe('1')
    expect(await width(page, '#box')).toBe('0')
    await page.locator('#tool_undo').click()
    expect(await width(page, '#rule')).toBe('5')
    expect(await width(page, '#box')).toBe('5')
  })

  test('widens only the lines inside a group', async ({ page }) => {
    await select(page, 'pair')
    await enter(page, '0')

    expect(await width(page, '#inner_line')).toBe('1')
    expect(await width(page, '#inner_box')).toBe('0')
  })

  test('keeps an open unfilled path visible and leaves filled and closed paths at zero', async ({ page }) => {
    await select(page, 'open_path', 'filled_path', 'closed_path')
    await enter(page, '0')
    await expect(page.locator('#open_path')).toHaveAttribute('stroke-width', '1')
    await expect(page.locator('#filled_path')).toHaveAttribute('stroke-width', '0')
    await expect(page.locator('#closed_path')).toHaveAttribute('stroke-width', '0')
    await page.locator('#tool_undo').click()
    for (const id of ['open_path', 'filled_path', 'closed_path']) {
      await expect(page.locator(`#${id}`)).toHaveAttribute('stroke-width', '5')
    }
  })

  test('uses the inherited fill of paths inside a group', async ({ page }) => {
    await select(page, 'path_group')
    await enter(page, '0')
    await expect(page.locator('#inherited_open')).toHaveAttribute('stroke-width', '1')
    await expect(page.locator('#group_filled')).toHaveAttribute('stroke-width', '0')
  })

  test('keeps zero on a filled polyline selected with a filled path, after save and reopen', async ({ page }) => {
    await select(page, 'filled_polyline', 'pair_path')
    await enter(page, '0')
    await expect(page.locator('#filled_polyline')).toHaveAttribute('stroke-width', '0')
    await expect(page.locator('#pair_path')).toHaveAttribute('stroke-width', '0')

    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    await setSvgSource(page, saved)
    await expect(page.locator('#filled_polyline')).toHaveAttribute('stroke-width', '0')
    await expect(page.locator('#pair_path')).toHaveAttribute('stroke-width', '0')
  })

  test('widens straight segments whatever the fill, after save and reopen', async ({ page }) => {
    await select(page, 'straight_polyline', 'default_polyline', 'straight_path', 'straight_h', 'filled_polyline')
    await enter(page, '0')
    for (const id of ['straight_polyline', 'default_polyline', 'straight_path', 'straight_h']) {
      await expect(page.locator(`#${id}`)).toHaveAttribute('stroke-width', '1')
    }
    await expect(page.locator('#filled_polyline')).toHaveAttribute('stroke-width', '0')
    await page.locator('#tool_undo').click()
    for (const id of ['straight_polyline', 'default_polyline', 'straight_path', 'straight_h', 'filled_polyline']) {
      await expect(page.locator(`#${id}`)).toHaveAttribute('stroke-width', '5')
    }

    await select(page, 'straight_polyline', 'default_polyline', 'straight_path', 'straight_h', 'filled_polyline')
    await enter(page, '0')
    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    await setSvgSource(page, saved)
    for (const id of ['straight_polyline', 'default_polyline', 'straight_path', 'straight_h']) {
      await expect(page.locator(`#${id}`)).toHaveAttribute('stroke-width', '1')
    }
    await expect(page.locator('#filled_polyline')).toHaveAttribute('stroke-width', '0')
  })

  test('widens an unfilled polyline and keeps zero on group and stylesheet filled polylines', async ({ page }) => {
    await select(page, 'unfilled_polyline', 'group_polyline', 'styled_polyline')
    await enter(page, '0')
    await expect(page.locator('#unfilled_polyline')).toHaveAttribute('stroke-width', '1')
    await expect(page.locator('#group_polyline')).toHaveAttribute('stroke-width', '0')
    await expect(page.locator('#styled_polyline')).toHaveAttribute('stroke-width', '0')
  })

  test('reads polyline and path fills past the wireframe view', async ({ page }) => {
    await page.locator('#tool_wireframe').click()
    await select(page, 'filled_polyline', 'pair_path', 'unfilled_polyline', 'straight_polyline')
    await enter(page, '0')
    await expect(page.locator('#filled_polyline')).toHaveAttribute('stroke-width', '0')
    await expect(page.locator('#pair_path')).toHaveAttribute('stroke-width', '0')
    await expect(page.locator('#unfilled_polyline')).toHaveAttribute('stroke-width', '1')
    await expect(page.locator('#straight_polyline')).toHaveAttribute('stroke-width', '1')
  })

  test('applies a unit-suffixed zero received from the field', async ({ page, browserName }) => {
    await select(page, 'rule')
    if (browserName === 'firefox') {
      // Firefox does not deliver insertText like a paste; exercise the field change directly.
      await page.locator('#stroke_width').evaluate(field => {
        field.value = '0rem'
        field.dispatchEvent(new Event('change'))
      })
    } else {
      await page.locator('#stroke_width input').click()
      await page.keyboard.insertText('0rem')
      await page.keyboard.press('Enter')
    }

    expect(await width(page, '#rule')).toBe('1')
    await expect(field(page)).toHaveJSProperty('value', '1')
  })

  test('lets a width below 1 be typed for a line', async ({ page }) => {
    await select(page, 'rule')
    await enter(page, '0.5')

    await expect(page.locator('#rule')).toHaveAttribute('stroke-width', '0.5')
    await expect(field(page)).toHaveJSProperty('value', '0.5')
  })

  test('shows 1 once a zero typed for a line is committed', async ({ page }) => {
    await select(page, 'rule')
    await enter(page, '0')

    expect(await width(page, '#rule')).toBe('1')
    await expect(field(page)).toHaveJSProperty('value', '1')
  })

  for (const [name, step] of [
    ['the down arrow key', page => page.locator('#stroke_width input').press('ArrowDown')],
    ['the down button', page => page.locator('#stroke_width').getByRole('button', { name: 'Decrease' }).click()]
  ]) {
    test(`keeps a line visible when ${name} reaches zero`, async ({ page }) => {
      await select(page, 'rule')
      await enter(page, '1')
      await expect(page.locator('#rule')).toHaveAttribute('stroke-width', '1')
      await step(page)

      await expect(field(page)).toHaveJSProperty('value', '1')
      expect(await width(page, '#rule')).toBe('1')
    })
  }

  test('draws a visible freehand stroke and shows its width', async ({ page }) => {
    await keepZeroFromRect(page, 'fhpath')
    await drag(page)

    await expect(page.locator(drawn)).toHaveJSProperty('tagName', 'path')
    expect(await width(page, drawn)).toBe('1')
    await expect(field(page)).toHaveJSProperty('value', '1')
  })

  test('draws a visible line and shows its width', async ({ page }) => {
    await keepZeroFromRect(page, 'line')
    await drag(page)

    await expect(page.locator(drawn)).toHaveJSProperty('tagName', 'line')
    expect(await width(page, drawn)).toBe('1')
    await expect(field(page)).toHaveJSProperty('value', '1')
  })

  test('draws a visible path with the path tool', async ({ page }) => {
    await keepZeroFromRect(page, 'path')
    const box = await page.locator('#canvasBackground').boundingBox()
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.7)
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.8)

    expect(await width(page, drawn)).toBe('1')
    await expect(field(page)).toHaveJSProperty('value', '1')
  })

  test('shows the width the next shape will get after a line is not dragged', async ({ page }) => {
    await keepZeroFromRect(page, 'line')
    const box = await page.locator('#canvasBackground').boundingBox()
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.8)

    const stored = await page.evaluate(() => String(window.svgEditor.svgCanvas.getStrokeWidth()))
    expect(stored).toBe('1')
    await expect(field(page)).toHaveJSProperty('value', '1')
  })

  test('previews a freehand rectangle as it will be drawn', async ({ page }) => {
    await keepZeroFromRect(page, 'fhrect')
    await drag(page, false)

    expect(await width(page, drawn)).toBe('0')
    await page.mouse.up()
    await expect(page.locator(drawn)).toHaveJSProperty('tagName', 'rect')
    expect(await width(page, drawn)).toBe('0')
  })

  test('draws a visible connector', async ({ page }) => {
    await select(page, 'box')
    await enter(page, '0')
    await page.evaluate(() => window.svgEditor.svgCanvas.clearSelection())
    await page.locator('#tool_connect').click()
    const from = await page.locator('#box').boundingBox()
    const to = await page.locator('#inner_box').boundingBox()
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 })
    await page.mouse.up()

    await expect(page.locator('#svgcontent polyline[id^="conn_"]')).toHaveCount(1)
    expect(await width(page, '#svgcontent polyline[id^="conn_"]')).toBe('1')
    await expect(field(page)).toHaveJSProperty('value', '1')
  })
})
