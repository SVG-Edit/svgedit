import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('Tool scenarios', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  test('undoing a solid Eyedropper stroke restores the original dashes', async ({ page }) => {
    await setSvgSource(page, `<svg width="480" height="280" xmlns="http://www.w3.org/2000/svg">
      <rect id="solid" x="60" y="80" width="100" height="70" fill="red" stroke="black" stroke-width="4"/>
      <rect id="dashed" x="250" y="80" width="100" height="70" fill="blue" stroke="green" stroke-width="4" stroke-dasharray="8 4"/>
    </svg>`)
    const target = page.locator('#dashed')
    const expectSolid = async () => {
      await expect(target).toHaveCSS('fill', 'rgb(255, 0, 0)')
      await expect(target).toHaveCSS('stroke', 'rgb(0, 0, 0)')
      await expect(target).toHaveCSS('stroke-dasharray', 'none')
    }

    await expect(target).toHaveAttribute('stroke-dasharray', '8 4')
    await page.locator('#solid').click()
    await page.locator('#tool_eyedropper').click()
    await target.click()
    await expectSolid()

    await page.locator('#tool_undo').click()
    await expect(target).toHaveCSS('fill', 'rgb(0, 0, 255)')
    await expect(target).toHaveCSS('stroke', 'rgb(0, 128, 0)')
    await expect(target).toHaveAttribute('stroke-dasharray', '8 4')

    await page.locator('#tool_redo').click()
    await expectSolid()
  })

  test('draws basic shapes (circle/ellipse)', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
        <circle id="svg_1" cx="200" cy="200" r="40" fill="#f00"/>
        <ellipse id="svg_2" cx="320" cy="200" rx="30" ry="20" fill="#0f0"/>
      </g>
    </svg>`)
    await expect(page.locator('#svg_1')).toHaveAttribute('r', /.+/)
    await expect(page.locator('#svg_2')).toHaveAttribute('rx', /.+/)
  })

  test('rectangle tools and transforms', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
        <rect id="svg_1" x="150" y="150" width="80" height="80" fill="#00f"/>
      </g>
    </svg>`)
    const rect = page.locator('#svg_1')
    await expect(rect).toHaveAttribute('width', /.+/)
    await page.evaluate(() => {
      const el = document.getElementById('svg_1')
      el.setAttribute('transform', 'rotate(20 190 190)')
    })
    const transform = await rect.getAttribute('transform')
    expect(transform || '').toContain('rotate')
  })

  test('freehand path editing', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
        <path id="svg_1" d="M200 200 L240 240 L260 220 z" stroke="#000" fill="none"/>
      </g>
    </svg>`)
    await expect(page.locator('#svg_1')).toHaveAttribute('d', /.+/)
  })

  test('line operations', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
        <line id="svg_1" x1="100" y1="100" x2="200" y2="140" stroke="#000" stroke-width="1"/>
      </g>
    </svg>`)
    const line = page.locator('#svg_1')
    await expect(line).toHaveAttribute('x2', /.+/)
    await page.evaluate(() => {
      document.getElementById('svg_1').setAttribute('stroke-width', '3')
    })
    await expect(line).toHaveAttribute('stroke-width', '3')
  })

  test('polygon and star tools', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
        <polygon id="svg_1" points="250 250 320 250 340 320 280 360 230 310" stroke="#000" fill="#ccc"/>
        <polygon id="svg_2" points="120 250 140 280 180 280 150 300 160 340 120 320 80 340 90 300 60 280 100 280" stroke="#000" fill="#ff0"/>
      </g>
    </svg>`)
    await expect(page.locator('#svg_1')).toHaveAttribute('points', /.+/)
    await expect(page.locator('#svg_2')).toHaveAttribute('points', /.+/)
  })

  test('shape library and image insertion', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
        <title>Layer 1</title>
        <path id="svg_1" d="M300 200c0-27.6 22.4-50 50-50s50 22.4 50 50-22.4 50-50 50-50-22.4-50-50z" fill="#f66"/>
      </g>
    </svg>`)
    await expect(page.locator('#svg_1')).toBeVisible()

    await page.evaluate(() => {
      const img = document.createElementNS('http://www.w3.org/2000/svg', 'image')
      img.setAttribute('id', 'svg_2')
      img.setAttribute('href', './images/logo.svg')
      img.setAttribute('x', '80')
      img.setAttribute('y', '80')
      img.setAttribute('width', '60')
      img.setAttribute('height', '60')
      document.querySelector('svg g').append(img)
    })
    await expect(page.locator('image[href="./images/logo.svg"]')).toBeVisible()
  })

  test('dragging rotated text commits the pending font size and moves the text', async ({ page }) => {
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.evaluate(() => window.svgEditor.setConfig({ gridSnapping: false }))
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <text id="rotated-label" x="250" y="200" font-size="40" text-anchor="middle" transform="rotate(20 250 190)">Hello</text>
    </svg>`)
    const label = page.locator('#rotated-label')
    await label.click()
    const input = page.locator('#font_size input')
    await input.click()
    await input.selectText()
    await input.pressSequentially('60')
    await expect(input).toHaveValue('60')
    await expect(label).not.toHaveAttribute('font-size', '60')

    const box = await label.boundingBox()
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    // Measure after the font change so resizing alone cannot look like a drag.
    const resized = await label.boundingBox()
    await page.mouse.move(x + 30, y + 30, { steps: 5 })
    await page.mouse.up()

    expect(errors).toEqual([])
    await expect(label).toHaveAttribute('font-size', '60')
    expect(await label.evaluate(el => window.svgEditor.svgCanvas.getSelectedElements()[0] === el)).toBe(true)
    const moved = await label.boundingBox()
    expect(moved.x - resized.x).toBeCloseTo(30, 0)
    expect(moved.y - resized.y).toBeCloseTo(30, 0)
  })

  test('a pending stroke width applies before Shift-click extends the selection', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <rect id="first" x="80" y="120" width="120" height="80" stroke="black" stroke-width="2"/>
      <rect id="second" x="300" y="120" width="120" height="80" stroke="black" stroke-width="4"/>
    </svg>`)
    const first = page.locator('#first')
    const second = page.locator('#second')
    await first.click()
    const input = page.locator('#stroke_width input')
    await input.fill('12')
    await second.click({ modifiers: ['Shift'] })

    await expect(input).not.toBeFocused()
    const selected = await page.evaluate(() =>
      window.svgEditor.svgCanvas.getSelectedElements().filter(Boolean).map(el => el.id).sort()
    )
    expect(selected).toEqual(['first', 'second'])
    await expect(first).toHaveAttribute('stroke-width', '12')
    await expect(second).toHaveAttribute('stroke-width', '4')
    await page.locator('#tool_undo').click()
    await expect(first).toHaveAttribute('stroke-width', '2')
    await expect(second).toHaveAttribute('stroke-width', '4')
  })

  for (const shift of [false, true]) {
    const gesture = shift ? 'Shift-click' : 'click'
    test(`a pending opacity edit stays on the original shape on ${gesture}`, async ({ page }) => {
      await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="265">
        <rect id="first" x="55" y="90" width="110" height="90" fill="blue" opacity="0.8"/>
        <rect id="second" x="270" y="90" width="110" height="90" fill="green" opacity="0.6"/>
      </svg>`)
      const first = page.locator('#first')
      const second = page.locator('#second')
      await first.click()
      const input = page.locator('#opacity input')
      await input.click()
      await input.selectText()
      await input.pressSequentially('25')
      await expect(first).toHaveAttribute('opacity', '0.8')
      await second.click({ modifiers: shift ? ['Shift'] : [] })

      await expect(input).not.toBeFocused()
      const selected = await page.evaluate(() =>
        window.svgEditor.svgCanvas.getSelectedElements().filter(Boolean).map(el => el.id).sort()
      )
      expect(selected).toEqual(shift ? ['first', 'second'] : ['second'])
      await expect(first).toHaveAttribute('opacity', '0.25')
      await expect(second).toHaveAttribute('opacity', '0.6')
      await expect(page.locator('[id^="selectedBox"]:visible')).toHaveCount(selected.length)
      await page.locator('#tool_undo').click()
      await expect(first).toHaveAttribute('opacity', '0.8')
      await expect(second).toHaveAttribute('opacity', '0.6')
      await expect(page.locator('[id^="selectedBox"]:visible')).toHaveCount(0)
    })
  }
})
