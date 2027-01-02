import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const chooseZoom = async (page, value) => {
  const zoom = page.locator('#zoom')
  await zoom.locator('#down').click()
  await zoom.locator(`se-text[value="${value}"]`).click()
}

const readZoom = page => page.evaluate(() => window.svgEditor.svgCanvas.getZoom())

test.describe('Zoom tool', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  test('only plain Z switches from Rectangle to the Zoom tool', async ({ page }) => {
    const mode = () => page.evaluate(() => window.svgEditor.svgCanvas.getMode())
    await expect(page.locator('#tool_zoom div[title]')).toHaveAttribute('title', /Z.*Alt.*wheel/i)
    await page.locator('#tool_select').click()
    await page.keyboard.press('r')
    expect(await mode()).toBe('rect')
    for (const key of ['Shift+z', 'Alt+z']) {
      await page.keyboard.press(key)
      expect(await mode()).toBe('rect')
    }
    await page.keyboard.press('z')
    expect(await mode()).toBe('zoom')
    await expect(page.locator('#tool_zoom')).toHaveAttribute('pressed', 'true')
  })

  test('opens zoom popup and applies selection zoom', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600">
      <rect id="small" x="50" y="40" width="30" height="20"/>
    </svg>`)
    await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('small')]))
    await chooseZoom(page, 'selection')
    const zoom = await readZoom(page)
    const coverage = await page.locator('#small').evaluate(rect => {
      const { width, height } = rect.getBoundingClientRect()
      const area = window.svgEditor.workarea
      return Math.max(width / area.clientWidth, height / area.clientHeight)
    })
    expect(coverage).toBeCloseTo(0.85, 1)
    await expect(page.locator('#zoom input')).toHaveValue((zoom * 100).toFixed(1))
    await chooseZoom(page, '50')
    expect(await readZoom(page)).toBe(0.5)
  })

  test('fit to page width starts at the top of a tall page with a nonzero origin', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="3600" viewBox="-200 400 600 3600">
      <rect id="top" x="-200" y="400" width="600" height="10"/>
    </svg>`)
    await chooseZoom(page, 'canvas')
    const wholePage = await readZoom(page)
    await chooseZoom(page, 'width')
    const fitted = await readZoom(page)
    expect(fitted).toBeGreaterThan(wholePage)
    await chooseZoom(page, '200')
    await chooseZoom(page, 'width')
    expect(await readZoom(page)).toBeCloseTo(fitted, 1)
    const fit = await page.evaluate(() => {
      const area = window.svgEditor.workarea
      const bounds = area.getBoundingClientRect()
      const row = document.getElementById('top').getBoundingClientRect()
      return {
        width: row.width / area.clientWidth,
        left: row.left - bounds.left,
        right: bounds.left + area.clientWidth - row.right,
        top: (row.top - bounds.top) / area.clientHeight
      }
    })
    expect(fit.width).toBeCloseTo(0.95, 1)
    expect(fit.left).toBeGreaterThanOrEqual(0)
    expect(fit.right).toBeGreaterThanOrEqual(0)
    expect(fit.top).toBeGreaterThanOrEqual(0)
    expect(fit.top).toBeLessThan(0.08)
    await chooseZoom(page, 'canvas')
    expect(await readZoom(page)).toBe(wholePage)
  })

  test('width fitting supports the smallest percentage shown in the zoom field', async ({ page }) => {
    await page.evaluate(() => {
      const { svgCanvas, workarea } = window.svgEditor
      svgCanvas.setResolution(workarea.clientWidth * 800, 200)
    })
    await chooseZoom(page, 'width')
    expect(await readZoom(page)).toBe(0.001)
    await expect(page.locator('#zoom input')).toHaveValue('0.1')
  })

  test('invalid zoom input keeps the current percentage and the next arrow step', async ({ page }) => {
    const input = page.locator('#zoom input')
    await input.fill('125.5')
    await input.press('Enter')
    await expect.poll(() => readZoom(page)).toBeCloseTo(1.255, 4)
    for (const value of ['0x10', '0b10', '0o10', '', 'abc', '0', '-2', 'Infinity']) {
      await input.fill(value)
      await input.press('Enter')
      await expect(input).toHaveValue('125.5', { timeout: 2500 })
      expect(await readZoom(page)).toBeCloseTo(1.255, 4)
    }
    await input.press('ArrowUp')
    await expect.poll(() => readZoom(page)).toBeCloseTo(1.355, 4)
    await input.fill('0.05')
    await input.press('Enter')
    await expect.poll(() => readZoom(page)).toBe(0.001)
  })

  test('zoom arrows step from the typed percentage before Enter or blur', async ({ page }) => {
    const input = page.locator('#zoom input')
    // Freeze the delayed change handler until the arrows have stepped.
    const start = new Date('2026-01-01T00:00:00Z')
    await page.clock.install({ time: start })
    await page.clock.pauseAt(new Date(start.getTime() + 1000))
    await input.fill('125.5')
    await input.press('ArrowUp')
    expect(await readZoom(page)).toBeCloseTo(1.355, 4)
    await input.fill('45.5')
    await input.press('ArrowDown')
    expect(await readZoom(page)).toBeCloseTo(0.355, 4)
    await input.fill('invalid')
    await input.press('ArrowUp')
    await page.clock.fastForward(600)
    expect(await readZoom(page)).toBeCloseTo(0.455, 4)
  })

  test('zoom arrows keep fractional percentages and stop at 0.1%', async ({ page }) => {
    const input = page.locator('#zoom input')
    await input.fill('10.5')
    await input.press('Enter')
    await expect.poll(() => readZoom(page)).toBeCloseTo(0.105, 4)
    await page.locator('#zoom #arrow-down').click()
    expect(await readZoom(page)).toBeCloseTo(0.005, 4)
    await input.press('ArrowUp')
    expect(await readZoom(page)).toBeCloseTo(0.105, 4)
    await input.press('ArrowDown')
    await input.press('ArrowDown')
    expect(await readZoom(page)).toBe(0.001)
    await page.locator('#zoom #arrow-down').click()
    await expect(input).toHaveValue('0.1')
    expect(await readZoom(page)).toBe(0.001)
  })

  test('zooming out again after fitting a large page respects the minimum', async ({ page }) => {
    await page.evaluate(() => {
      const { svgCanvas, workarea } = window.svgEditor
      svgCanvas.setResolution(workarea.clientWidth * 800, workarea.clientHeight * 800)
    })
    await chooseZoom(page, 'width')
    await page.locator('#tool_zoom').click()
    const area = await page.locator('#workarea').boundingBox()
    await page.keyboard.down('Shift')
    await page.mouse.click(area.x + area.width / 2, area.y + area.height / 2)
    await page.keyboard.up('Shift')
    expect.soft(await readZoom(page)).toBe(0.001)
    await page.keyboard.press('ControlOrMeta+ArrowDown')
    expect.soft(await readZoom(page)).toBe(0.001)
    await expect(page.locator('#zoom input')).toHaveValue('0.1')
    await page.keyboard.press('ControlOrMeta+ArrowUp')
    expect(await readZoom(page)).toBe(0.002)
  })

  test('Alt+wheel zoom follows vertical movement only', async ({ page }) => {
    const workarea = page.locator('#workarea')
    const initial = await readZoom(page)
    await workarea.dispatchEvent('wheel', { altKey: true, deltaX: 100, deltaY: 0 })
    expect(await readZoom(page)).toBe(initial)
    await workarea.dispatchEvent('wheel', { altKey: true, deltaY: -100 })
    expect(await readZoom(page)).toBeCloseTo(initial * 1.1)
    await workarea.dispatchEvent('wheel', { altKey: true, deltaY: 100 })
    expect(await readZoom(page)).toBeCloseTo(initial * 1.1 * 0.9)
  })

  test('wheel shortcuts cannot zoom out past a fitted 0.1% view or jump to 1%', async ({ page }) => {
    await page.evaluate(() => {
      const { svgCanvas, workarea } = window.svgEditor
      svgCanvas.setResolution(workarea.clientWidth * 800, 500)
    })
    await chooseZoom(page, 'width')
    await page.locator('#workarea').dispatchEvent('wheel', { altKey: true, deltaY: 100 })
    expect.soft(await readZoom(page)).toBe(0.001)
    await chooseZoom(page, 'width')
    await page.locator('#svgcanvas').evaluate(element => {
      element.dispatchEvent(new MouseEvent('DOMMouseScroll', { shiftKey: true, detail: 3, bubbles: true }))
    })
    expect(await readZoom(page)).toBe(0.001)
  })

  test('fit to canvas and width stop at 0.1% even when the page is larger', async ({ page }) => {
    await page.evaluate(() => {
      const { svgCanvas, workarea } = window.svgEditor
      svgCanvas.setResolution(500, workarea.clientHeight * 800)
    })
    await chooseZoom(page, 'canvas')
    expect(await readZoom(page)).toBe(0.001)
    await page.evaluate(() => {
      const { svgCanvas, workarea } = window.svgEditor
      svgCanvas.setResolution(workarea.clientWidth * 1200, 500)
    })
    for (const preset of ['canvas', 'width']) {
      await chooseZoom(page, '50')
      await chooseZoom(page, preset)
      expect(await readZoom(page)).toBe(0.001)
      await expect(page.locator('#zoom input')).toHaveValue('0.1')
    }
  })

  for (const fixed of [false, true]) {
    test(`large selections fit without clipping a ${fixed ? 'fixed' : 'scaling'} outline`, async ({ page }) => {
      const effect = fixed ? 'vector-effect="non-scaling-stroke"' : ''
      await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="10000" height="1000">
        <rect id="wide" width="10000" height="500" stroke="red" stroke-width="10" ${effect}/>
      </svg>`)
      const fit = await page.locator('#wide').evaluate(rect => {
        const canvas = window.svgEditor.svgCanvas
        canvas.selectOnly([rect], true)
        const { zoom, bbox } = canvas.setBBoxZoom('selection', 200, 200)
        const minimum = canvas.setBBoxZoom('selection', 10, 200)?.zoom
        return { zoom, width: bbox.width * zoom, minimum }
      })
      // 170px are available after padding. A fixed outline consumes 10px at any zoom.
      expect(fit.zoom).toBe(0.016)
      expect(fit.width).toBeLessThanOrEqual(170)
      expect(fit.minimum).toBe(0.001)
    })
  }

  test('the presets remain reachable on a short screen', async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 340 })
    await page.locator('#zoom #down').click()
    const menu = page.locator('#zoom #options-container')
    expect((await menu.boundingBox()).y).toBeGreaterThanOrEqual(0)
    await page.locator('#zoom se-text[value="1000"]').click()
    expect(await readZoom(page)).toBe(10)
    await chooseZoom(page, 'width')
    expect(await readZoom(page)).toBeLessThan(10)
  })

  test('fitting an empty selection keeps the percentage and the next zoom step', async ({ page }) => {
    await chooseZoom(page, '200')
    expect(await readZoom(page)).toBe(2)
    await chooseZoom(page, 'selection')
    expect(await readZoom(page)).toBe(2)
    await expect(page.locator('#zoom input')).toHaveValue('200.0')
    await page.locator('#zoom #arrow-up').click()
    expect(await readZoom(page)).toBe(2.1)
  })
})

for (const mode of ['selection', 'layer']) {
  test(`fit to ${mode} uses page coordinates for scaled artwork`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600">
      <g class="layer" transform="translate(320 220) scale(2)"><title>Art</title>
        <rect id="badge" x="40" y="20" width="100" height="60"/>
        <circle cx="210" cy="110" r="15" display="none"/>
      </g>
    </svg>`)
    const badge = page.locator('#badge')
    await badge.evaluate(el => window.svgEditor.svgCanvas.selectOnly([el], true))
    await chooseZoom(page, mode)
    const fit = await badge.evaluate(el => {
      const box = el.getBoundingClientRect()
      const area = window.svgEditor.workarea
      const view = area.getBoundingClientRect()
      return {
        dx: box.left + box.width / 2 - view.left - area.clientWidth / 2,
        dy: box.top + box.height / 2 - view.top - area.clientHeight / 2,
        coverage: Math.max(box.width / area.clientWidth, box.height / area.clientHeight)
      }
    })
    expect(fit.coverage).toBeCloseTo(0.85, 1)
    expect(Math.abs(fit.dx)).toBeLessThan(10)
    expect(Math.abs(fit.dy)).toBeLessThan(10)
  })
}

test('fit to layer measures a rotated circle by its outline', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <g class="layer" transform="rotate(45 100 100)"><title>Art</title>
      <circle cx="100" cy="100" r="30"/>
    </g>
  </svg>`)
  const fit = await page.evaluate(() => window.svgEditor.svgCanvas.setBBoxZoom('layer', 300, 300))
  expect(fit.bbox.width).toBeCloseTo(60, 1)
  expect(fit.bbox.height).toBeCloseTo(60, 1)
  expect(fit.zoom).toBeCloseTo(4.25, 2)
})

test('the grid keeps space between lines when zoomed out to 0.1%', async ({ page }) => {
  await visitAndApproveStorage(page)
  await page.evaluate(() => window.svgEditor.svgCanvas.setResolution(400000, 300))
  await page.locator('#view_grid').click()
  await expect(page.locator('#canvasGrid')).toBeVisible()
  const input = page.locator('#zoom input')
  for (const percent of [0.1, 1, 10]) {
    await input.fill(String(percent))
    await input.press('Enter')
    await expect.poll(() => readZoom(page)).toBeCloseTo(percent / 100, 4)
    // Each tile has ten subdivisions, ten screen pixels apart at these zooms.
    await expect(page.locator('#gridpattern')).toHaveAttribute('width', '100')
  }
  await page.evaluate(() => { window.svgEditor.configObj.curConfig.baseUnit = 'in' })
  await input.fill('0.1')
  await input.press('Enter')
  await expect.poll(() => readZoom(page)).toBeCloseTo(0.001, 4)
  await expect(page.locator('#gridpattern')).toHaveAttribute('width', '96')
})

test('fitting artwork includes individual CSS scale at 150% zoom and a nonzero page origin', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="30 10 800 600">
    <style>#front { scale: 2 }</style>
    <g class="layer"><title>Back</title>
      <rect x="700" y="400" width="60" height="100"/>
    </g>
    <g class="layer" id="front"><title>Art</title>
      <rect id="badge" x="40" y="20" width="100" height="60"/>
      <rect x="210" y="110" width="30" height="30"/>
    </g>
  </svg>`)
  const fits = await page.locator('#badge').evaluate(rect => {
    const editor = window.svgEditor
    const canvas = editor.svgCanvas
    canvas.setZoom(1.5)
    editor.updateCanvas(true)
    canvas.selectOnly([rect], true)
    return ['selection', 'layer', 'content'].map(mode => {
      const { bbox, zoom } = canvas.setBBoxZoom(mode, 800, 600)
      return { bbox, zoom, applied: canvas.getZoom() }
    })
  })
  const expectFit = ({ bbox, zoom, applied }, width, height, expectedZoom) => {
    expect(bbox.x).toBeCloseTo(80)
    expect(bbox.y).toBeCloseTo(40)
    expect(bbox.width).toBeCloseTo(width)
    expect(bbox.height).toBeCloseTo(height)
    expect(zoom).toBeCloseTo(expectedZoom)
    expect(applied).toBe(zoom)
  }
  const [selection, layer, content] = fits
  expectFit(selection, 200, 120, 3.4)
  expectFit(layer, 400, 240, 1.7)
  expectFit(content, 680, 460, 1)
})

for (const [attribute, value] of [
  ['preserveAspectRatio', 'xMaxYMid meet'],
  ['preserveAspectRatio', 'xMidYMax slice'],
  ['preserveAspectRatio', 'none'],
  ['style', 'transform: translate(30px, 60px) scale(1.5) !important']
]) {
  test(`fitting and alignment use page coordinates with ${attribute}="${value}"`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="30 10 800 600">
      <g class="layer" transform="scale(2)"><title>Art</title>
        <rect id="badge" x="40" y="20" width="100" height="60"/>
      </g>
    </svg>`)
    const result = await page.locator('#badge').evaluate((rect, [attribute, value]) => {
      const canvas = window.svgEditor.svgCanvas
      const svg = canvas.getSvgContent()
      if (attribute === 'preserveAspectRatio') svg.setAttribute('width', '1200')
      svg.setAttribute(attribute, value)
      canvas.selectOnly([rect], true)
      const { bbox, zoom } = canvas.setBBoxZoom('selection', 800, 600)
      const applied = canvas.getZoom()
      canvas.alignSelectedElements('l', 'page')
      canvas.alignSelectedElements('t', 'page')
      const aligned = rect.getBBox()
      return { x: aligned.x, y: aligned.y, bbox, zoom, applied }
    }, [attribute, value])
    expect(result.bbox.width).toBeCloseTo(200)
    expect(result.bbox.height).toBeCloseTo(120)
    expect(result.bbox.x).toBeCloseTo(80)
    expect(result.bbox.y).toBeCloseTo(40)
    expect(result.zoom).toBeCloseTo(3.4)
    expect(result.applied).toBe(result.zoom)
    expect(result.x).toBeCloseTo(15)
    expect(result.y).toBeCloseTo(5)
  })
}
