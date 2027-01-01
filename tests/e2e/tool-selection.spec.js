import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('Tool selection', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  test('stepping a fractional angle up and back keeps the path rotation', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <path id="triangle" d="M50 50H150L100 130Z" transform="rotate(12.5 100 90)"/>
    </svg>`)
    const path = page.locator('#triangle')
    await path.click()
    const angle = page.locator('#angle input')
    await expect(angle).toHaveValue('12.5')
    const rotation = () => path.evaluate(el => el.transform.baseVal.getItem(0).angle)
    await angle.press('ArrowUp')
    expect(await rotation()).toBe(17.5)
    await angle.press('ArrowDown')
    expect(await rotation()).toBe(12.5)
    await angle.fill('170.25')
    await angle.press('ArrowUp')
    expect(await rotation()).toBe(175.25)
    await angle.press('ArrowDown')
    expect(await rotation()).toBe(170.25)
    await angle.fill('175.25')
    await angle.press('ArrowUp')
    await expect(angle).toHaveValue('175.25')
    expect(await rotation()).toBe(175.25)
    await angle.press('Tab')
    await page.evaluate(() => window.svgEditor.svgCanvas.clearSelection())
    await path.click()
    expect(await rotation()).toBe(175.25)
    await expect(angle).toHaveValue('175.25')
  })

  test('a rejected step keeps the typed rotation on the original selection', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <rect id="first" x="20" y="20" width="80" height="80"/>
      <rect id="second" x="200" y="20" width="80" height="80" transform="rotate(20 240 60)"/>
    </svg>`)
    await page.locator('#first').click()
    const angle = page.locator('#angle input')
    await angle.fill('175.25')
    await angle.press('ArrowUp')
    await page.locator('#second').evaluate(el => window.svgEditor.svgCanvas.selectOnly([el]))
    await angle.blur()
    await expect(angle).toHaveValue('20')
    await page.locator('#first').click()
    await expect(angle).toHaveValue('175.25')
  })

  test('canvas drags draw without handing panning to the browser', async ({ page }) => {
    await page.locator('#tools_rect').click()
    const canvas = page.locator('#svgroot')
    await expect(canvas).toHaveCSS('touch-action', 'pinch-zoom')
    await expect(page.locator('#workarea')).toHaveCSS('touch-action', 'auto')
    const box = await page.locator('#canvasBackground > rect').boundingBox()
    await page.mouse.move(box.x + 100, box.y + 100)
    await page.mouse.down()
    await page.mouse.move(box.x + 160, box.y + 140)
    await page.mouse.up()
    await expect(page.locator('#svgcontent g rect')).toHaveCount(1)
  })

  test('clicking the canvas blurs a dynamically added spin input', async ({ page }) => {
    await page.locator('.svg_editor').evaluate((editor) => {
      const spinInput = document.createElement('se-spin-input')
      spinInput.id = 'late-spin-input'
      editor.append(spinInput)
    })

    const input = page.locator('#late-spin-input').locator('input')
    await input.focus()
    await expect(input).toBeFocused()
    await page.locator('#svgcanvas').dispatchEvent('mousedown')
    await expect(input).not.toBeFocused()
  })

  test('adding percentage after connection still protects an unfinished edit', async ({ page }) => {
    await page.locator('.svg_editor').evaluate((editor) => {
      const spin = document.createElement('se-spin-input')
      spin.id = 'late-percentage'
      editor.append(spin)
    })
    const input = page.locator('#late-percentage input')
    await page.locator('#late-percentage').evaluate((spin) => {
      spin.setAttribute('percentage', '')
      spin.value = '80'
    })
    await expect(input).toHaveValue('80')
    await input.fill('')
    await input.press('Enter')
    await expect(input).toHaveValue('80')
  })

  test('editing opacity keeps invalid input out of the SVG', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <g class="layer">
        <title>Layer 1</title>
        <rect id="svg_1" x="80" y="70" width="180" height="120" fill="blue" opacity="0.8"/>
      </g>
    </svg>`)
    const rect = page.locator('#svg_1')
    await rect.click()
    const input = page.locator('#opacity input')
    await expect(input).toHaveValue('80')

    await input.click()
    await input.selectText()
    await input.press('Backspace')
    await input.press('Enter')
    await expect(rect).toHaveAttribute('opacity', '0.8')
    await expect(input).toHaveValue('80')

    await input.fill('.5')
    await expect(rect).toHaveAttribute('opacity', '0.8')
    await input.press('Tab')
    await expect(rect).toHaveAttribute('opacity', '0.005')

    await input.fill('50%')
    await input.press('Enter')
    await expect(rect).toHaveAttribute('opacity', '0.5')

    await input.fill('0')
    await input.press('Enter')
    await expect(rect).toHaveAttribute('opacity', '0')
  })

  for (const [value, key, finish, expected] of [
    ['0', 'ArrowDown', 'Tab', '0'],
    ['100', 'ArrowUp', 'click', '1'],
    ['97%', 'ArrowUp', 'Tab', '0.97']
  ]) {
    test(`opacity keeps ${value} when ${key} cannot step further`, async ({ page }) => {
      await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="265">
        <rect id="first" x="55" y="90" width="110" height="90" fill="blue" opacity="0.8"/>
        <rect id="second" x="270" y="90" width="110" height="90" fill="green" opacity="0.6"/>
      </svg>`)
      const first = page.locator('#first')
      const second = page.locator('#second')
      const input = page.locator('#opacity input')
      await first.click()
      await input.click()
      await input.pressSequentially(value)
      await input.press(key)
      if (finish === 'click') await second.click()
      else await input.press('Tab')

      expect(await first.getAttribute('opacity')).toBe(expected)
      await expect(second).toHaveAttribute('opacity', '0.6')
      await page.locator('#tool_undo').click()
      await expect(first).toHaveAttribute('opacity', '0.8')
      await page.locator('#tool_redo').click()
      await expect(first).toHaveAttribute('opacity', expected)
    })
  }

  test('rectangle tool toggles pressed state', async ({ page }) => {
    const rectTool = page.locator('#tools_rect')
    await expect(rectTool).not.toHaveAttribute('pressed', /./)
    await rectTool.click()
    await expect(rectTool).toHaveAttribute('pressed', /./)
  })
})

test('disabled stroke tools explain how to restore a stroke from the palette', async ({ page }) => {
  await visitAndApproveStorage(page)
  const palette = page.locator('#palette #js-se-palette')
  const tools = ['#tool_line', '#tool_fhpath'].map(id => page.locator(id))
  const titles = await Promise.all(tools.map(tool => tool.locator('div').getAttribute('title')))
  await palette.locator('[data-rgb="none"]').click({ modifiers: ['Shift'] })
  for (const tool of tools) {
    await expect(tool).toHaveAttribute('disabled', 'true')
    await expect(tool.locator('div')).toHaveAttribute('title', /shift-click to change stroke color/i)
  }

  await palette.locator('[data-rgb="#ff0000"]').click({ modifiers: ['Shift'] })
  for (const [index, tool] of tools.entries()) {
    await expect(tool).not.toHaveAttribute('disabled')
    await expect(tool.locator('div')).toHaveAttribute('title', titles[index])
  }
})

test('disabled tools cannot be chosen by click or shortcut', async ({ page }) => {
  await visitAndApproveStorage(page)
  const palette = page.locator('#palette #js-se-palette')
  const getMode = () => page.evaluate(() => window.svgEditor.svgCanvas.getMode())
  await palette.locator('[data-rgb="none"]').click({ modifiers: ['Shift'] })
  await expect(page.locator('#tool_line')).toHaveAttribute('disabled', 'true')

  await page.locator('#tool_line').click()
  await page.locator('#tool_fhpath').click()
  await page.locator('#tool_connect').click()
  await page.locator('body').press('l')
  await page.locator('body').press('q')
  expect(await getMode()).toBe('select')
  await expect(page.locator('#tool_select')).toHaveAttribute('pressed', /./)
  await expect(page.locator('#tool_line')).not.toHaveAttribute('pressed', /./)
  await expect(page.locator('#tool_fhpath')).not.toHaveAttribute('pressed', /./)

  await palette.locator('[data-rgb="none"]').click()
  await expect(page.locator('#tool_text')).toHaveAttribute('disabled', 'true')
  await page.locator('#tool_text').click()
  await page.locator('body').press('t')
  expect(await getMode()).toBe('select')

  await palette.locator('[data-rgb="#ff0000"]').click({ modifiers: ['Shift'] })
  for (const [key, mode] of [['l', 'line'], ['q', 'fhpath'], ['t', 'text']]) {
    await page.locator('#tool_select').click()
    await page.locator('body').press(key)
    expect(await getMode()).toBe(mode)
  }
  await page.locator('#tool_select').click()
  await page.locator('#tool_line').click()
  expect(await getMode()).toBe('line')
})

const loadStrokeTools = async page => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <rect id="plain" x="80" y="80" width="100" height="60" fill="red"/>
    <rect id="outlined" x="220" y="80" width="100" height="60" fill="red" stroke="green"/>
  </svg>`)
  return ['#tool_line', '#tool_fhpath'].map(id => page.locator(id))
}

test('Line and Pencil follow the stroke of the selected shape', async ({ page }) => {
  const tools = await loadStrokeTools(page)
  await page.locator('#plain').click()
  for (const tool of tools) {
    await expect(tool).toHaveAttribute('disabled', 'true')
    await expect(tool.locator('div')).toHaveAttribute('title', /shift-click to change stroke color/i)
  }

  await page.locator('#outlined').click()
  for (const tool of tools) {
    await expect(tool).not.toHaveAttribute('disabled')
  }
  await page.locator('#tool_line').click()
  const box = await page.locator('#outlined').boundingBox()
  await page.mouse.move(box.x, box.y + box.height + 40)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width, box.y + box.height + 65)
  await page.mouse.up()
  await expect(page.locator('#svgcontent line')).toHaveCSS('stroke', 'rgb(0, 128, 0)')
  await expect(page.locator('#plain')).toHaveCSS('stroke', 'none')
})

test('cycling the selection updates the stroke tools in both directions', async ({ page }) => {
  const tools = await loadStrokeTools(page)
  await page.locator('#outlined').click()
  await page.keyboard.press('Shift+o')
  await expect.poll(() => page.evaluate(() => window.svgEditor.svgCanvas.getColor('stroke'))).toBe('none')
  for (const tool of tools) {
    await expect(tool).toHaveAttribute('disabled', 'true')
  }
  await page.keyboard.press('Shift+p')
  for (const tool of tools) {
    await expect(tool).not.toHaveAttribute('disabled')
  }
  await expect.poll(() => page.evaluate(() => window.svgEditor.svgCanvas.getColor('stroke'))).toBe('green')
})

for (const hasTouch of [true, false]) {
  test.describe(hasTouch ? 'Touch input' : 'Mouse input', () => {
    test.use({ hasTouch })

    test('selection handles match the input and leave room to rotate', async ({ page }) => {
      await visitAndApproveStorage(page)
      await setSvgSource(page, '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect id="tile" x="160" y="120" width="200" height="140"/></svg>')
      await page.locator('#tile').click()
      const resize = page.locator('#selectorGrip_resize_n')
      const rotate = page.locator('#selectorGrip_rotate')
      await expect(resize).toBeVisible()
      const radius = hasTouch ? 10 : 4
      expect(await resize.getAttribute('r')).toBe(String(radius))
      expect(await rotate.getAttribute('r')).toBe(String(radius))
      const north = Number(await resize.getAttribute('cy'))
      const top = Number(await rotate.getAttribute('cy'))
      expect(north - top).toBeCloseTo(radius * 5)
    })
  })
}

for (const drags of [0, 2]) {
  test(`Space restores the drawing tool after ${drags} pan drags`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await page.locator('#tools_rect').click()
    const mode = () => page.evaluate(() => window.svgEditor.svgCanvas.getMode())
    expect(await mode()).toBe('rect')
    const box = await page.locator('#canvasBackground > rect').boundingBox()
    await page.keyboard.down('Space')
    for (let i = 0; i < drags; i++) {
      await page.mouse.move(box.x + 100, box.y + 100)
      await page.mouse.down()
      await page.mouse.move(box.x + 125, box.y + 125)
      await page.mouse.up()
    }
    await page.keyboard.up('Space')
    expect(await page.evaluate(() => window.svgEditor.svgCanvas.spaceKey)).toBe(false)
    await expect(page.locator('#svgcontent g rect')).toHaveCount(0)
    expect(await mode()).toBe('rect')
  })
}

test('releasing Space in a field ends keyboard panning', async ({ page }) => {
  await visitAndApproveStorage(page)
  await page.locator('#tools_rect').click()
  await page.keyboard.down('Space')
  await page.locator('#zoom input').focus()
  await page.keyboard.up('Space')
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.spaceKey)).toBe(false)
})

test('releasing Space during a middle-button pan restores the drawing tool', async ({ page }) => {
  await visitAndApproveStorage(page)
  await page.locator('#tools_rect').click()
  const box = await page.locator('#canvasBackground > rect').boundingBox()
  await page.mouse.move(box.x + 100, box.y + 100)
  await page.keyboard.down('Space')
  await page.mouse.down()
  await page.mouse.move(box.x + 125, box.y + 125)
  await page.mouse.up()
  await page.mouse.down({ button: 'middle' })
  await page.mouse.move(box.x + 150, box.y + 150)
  await page.keyboard.up('Space')
  await page.mouse.up({ button: 'middle' })
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.getMode())).toBe('rect')
})

test('a middle click outside the canvas leaves the drawing tool alone', async ({ page }) => {
  await visitAndApproveStorage(page)
  await page.locator('#tools_rect').click()
  await page.locator('#zoom input').click({ button: 'middle' })
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.getMode())).toBe('rect')
})

test('losing window focus during a Space pan releases the canvas for drawing', async ({ page }) => {
  await visitAndApproveStorage(page)
  await page.locator('#tools_rect').click()
  const box = await page.locator('#canvasBackground > rect').boundingBox()
  await page.mouse.move(box.x + 100, box.y + 100)
  await page.keyboard.down('Space')
  await page.mouse.down()
  await page.mouse.move(box.x + 125, box.y + 125)
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  const area = page.locator('#workarea')
  const scroll = () => area.evaluate(el => [el.scrollLeft, el.scrollTop])
  const before = await scroll()
  await page.mouse.move(box.x + 85, box.y + 85)
  expect(await scroll()).toEqual(before)
  await page.mouse.up()
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.spaceKey)).toBe(false)
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.getMode())).toBe('rect')
  await page.mouse.down()
  await page.mouse.move(box.x + 175, box.y + 175)
  await page.mouse.up()
  await expect(page.locator('#svgcontent g rect')).toHaveCount(1)
})

test('Space during a drawing drag does not enable Escape on blur', async ({ page }) => {
  await visitAndApproveStorage(page)
  await page.locator('#tools_rect').click()
  const box = await page.locator('#canvasBackground > rect').boundingBox()
  await page.mouse.move(box.x + 100, box.y + 100)
  await page.mouse.down()
  await page.keyboard.down('Space')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await page.keyboard.press('Escape')
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.getMode())).toBe('rect')
  await page.keyboard.up('Space')
  await page.mouse.up()
})

test('rectangle and ellipse tools cannot draw invisible shapes without fill or stroke', async ({ page }) => {
  await visitAndApproveStorage(page)
  const palette = page.locator('#palette #js-se-palette')
  const none = palette.locator('[data-rgb="none"]')
  const mode = () => page.evaluate(() => window.svgEditor.svgCanvas.getMode())
  await none.click({ modifiers: ['Shift'] })
  await page.locator('#tools_rect').click()
  expect(await mode()).toBe('rect')
  await none.click()
  expect.soft(await mode()).toBe('select')
  for (const [button, key] of [['rect', 'r'], ['ellipse', 'e']]) {
    const group = page.locator('#tools_' + button)
    await expect(group).toHaveAttribute('disabled', 'true')
    const other = page.locator(button === 'rect' ? '#tools_ellipse' : '#tools_rect')
    await other.evaluate(tool => { tool.opened = true })
    await group.click()
    await expect(other).not.toHaveAttribute('opened')
    expect.soft(await mode()).toBe('select')
    await page.locator('body').press(key)
    expect.soft(await mode()).toBe('select')
    await expect(group).not.toHaveAttribute('pressed')
  }
  await palette.locator('[data-rgb="#ff0000"]').click()
  await page.locator('body').press('e')
  expect(await mode()).toBe('ellipse')
})
