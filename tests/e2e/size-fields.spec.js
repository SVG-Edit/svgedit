import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const shapes = {
  path: '<path id="shape" d="M50 50h60v40z"/>',
  polygon: '<polygon id="shape" points="50,50 110,50 110,90"/>',
  polyline: '<polyline id="shape" points="50,50 110,50 110,90" fill="none" stroke="red" stroke-width="6"/>',
  group: '<g id="shape"><rect x="50" y="50" width="20" height="40"/><circle cx="100" cy="70" r="10"/></g>',
  'rotated path': '<path id="shape" d="M50 50h60v40h-60z" transform="rotate(30 80 70)"/>',
  'scaled path': '<path id="shape" d="M25 25h30v20z" transform="scale(2)"/>'
}

test.describe('Width and height fields', () => {
  const canvas = (page, name, ...args) => page.evaluate(([name, args]) => {
    const result = window.svgEditor.svgCanvas[name](...args)
    return typeof result === 'object' ? null : result
  }, [name, args])
  const open = async (page, markup) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg"><g class="layer"><title>Layer 1</title>${markup}</g></svg>`)
    await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('shape')], true))
  }
  const type = (page, field, value) => page.locator(`#${field}`).evaluate((elem, value) => {
    elem.value = value
    elem.dispatchEvent(new Event('change'))
  }, value)
  const shown = (page) => page.evaluate(() => ['selected_width', 'selected_height'].map(id => Number(document.getElementById(id).value)))
  const size = (page) => page.evaluate(() => Object.values(window.svgEditor.svgCanvas.getElementSize(document.getElementById('shape'))))
  const near = (actual, expected) => actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i], 1))
  // The top left corner on the screen, also of a rotated shape
  const corner = (page) => page.locator('#shape').evaluate((elem) => {
    const { x, y } = elem.getBBox()
    const point = new DOMPoint(x, y).matrixTransform(elem.getScreenCTM())
    return [point.x, point.y]
  })

  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  for (const [name, markup] of Object.entries(shapes)) {
    test(`change the size of a ${name}`, async ({ page }) => {
      await open(page, markup)
      await expect(page.locator('#selected_width')).toBeVisible()
      near(await shown(page), [60, 40])
      const start = await corner(page)
      const steps = await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())

      await type(page, 'selected_width', '120')
      near(await size(page), [120, 40])
      near(await shown(page), [120, 40])
      near(await corner(page), start)
      expect(await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())).toBe(steps + 1)

      await type(page, 'selected_height', '20')
      near(await size(page), [120, 20])
      near(await corner(page), start)

      await page.locator('#tool_undo').click()
      await page.locator('#tool_undo').click()
      near(await size(page), [60, 40])
      near(await corner(page), start)
      await page.locator('#tool_redo').click()
      near(await size(page), [120, 40])
      near(await corner(page), start)
    })

    test(`keep the proportions of a ${name}`, async ({ page }) => {
      await open(page, markup)
      await page.locator('#tool_keep_ratio').click()
      await type(page, 'selected_height', '80')
      near(await size(page), [120, 80])
      near(await shown(page), [120, 80])
    })
  }

  test('keep the proportions of a rectangle in one undo step', async ({ page }) => {
    await open(page, '<rect id="shape" x="50" y="50" width="60" height="40"/>')
    await expect(page.locator('#selected_width')).toBeHidden()
    await page.locator('#tool_keep_ratio').click()
    await type(page, 'rect_width', '30')
    const shape = page.locator('#shape')
    await expect(shape).toHaveAttribute('width', '30')
    await expect(shape).toHaveAttribute('height', '20')
    await page.locator('#tool_undo').click()
    await expect(shape).toHaveAttribute('width', '60')
    await expect(shape).toHaveAttribute('height', '40')
  })

  test('take a size typed with the keyboard', async ({ page }) => {
    await open(page, shapes.path)
    const input = page.locator('#selected_width input')
    await input.click()
    await input.press('ControlOrMeta+a')
    await page.keyboard.type('90')
    await page.keyboard.press('Tab')
    near(await size(page), [90, 40])
  })

  test('leave a rectangle without a height flat', async ({ page }) => {
    await open(page, '<rect id="shape" x="50" y="50" width="60" height="0" stroke="red"/>')
    await page.locator('#tool_keep_ratio').click()
    await type(page, 'rect_width', '90')
    await expect(page.locator('#shape')).toHaveAttribute('width', '90')
    await expect(page.locator('#shape')).toHaveAttribute('height', '0')
  })

  test('are hidden for an empty group', async ({ page }) => {
    await open(page, '<g id="shape"/><rect width="9" height="9"/>')
    await expect(page.locator('#selected_width')).toBeHidden()
  })

  test('accept a unit', async ({ page }) => {
    await open(page, shapes.path)
    await type(page, 'selected_width', '1in')
    near(await size(page), [96, 40])
  })

  test('show and accept the unit of the document', async ({ page }) => {
    await page.evaluate(() => window.svgEditor.setConfig({ baseUnit: 'in' }))
    await open(page, shapes.path)
    near(await shown(page), [0.625, 0.417])
    await type(page, 'selected_width', '2')
    near(await size(page), [192, 40])
  })

  test('the corner radius accepts a typed length with its own unit', async ({ page }) => {
    await open(page, '<rect id="shape" x="50" y="50" width="200" height="150" rx="10" ry="12"/>')
    const shape = page.locator('#shape')
    const radius = page.locator('#rect_rx input')
    for (const invalid of ['10%', '3bogus']) {
      await type(page, 'rect_rx', invalid)
      await expect(radius).toHaveValue('10')
      expect(await shape.getAttribute('ry')).toBe('12')
    }
    await radius.fill('0.5in')
    await radius.press('Enter')
    expect(await shape.getAttribute('rx')).toBe('48')
    expect(await shape.getAttribute('ry')).toBe('48')
    await page.locator('#tool_undo').click()
    await expect(shape).toHaveAttribute('rx', '10')
    await expect(shape).toHaveAttribute('ry', '12')
  })

  test('take the corner radius in the unit of the document', async ({ page }) => {
    await page.evaluate(() => {
      const { configObj, svgCanvas } = window.svgEditor
      configObj.curConfig.baseUnit = 'in'
      svgCanvas.setConfig(configObj.curConfig)
    })
    await open(page, '<rect id="shape" x="50" y="50" width="200" height="150" rx="24"/>')
    const shape = page.locator('#shape')
    const radius = page.locator('#rect_rx input')
    await expect(radius).toHaveValue('0.25')

    await type(page, 'rect_rx', '0.5')
    await expect(shape).toHaveAttribute('rx', '48')
    await expect(shape).toHaveAttribute('ry', '48')
    await expect(radius).toHaveValue('0.5')

    await page.locator('#tool_undo').click()
    await expect(shape).toHaveAttribute('rx', '24')
    await expect(radius).toHaveValue('0.25')
  })

  test('ignore zero and leave a flat side alone', async ({ page }) => {
    await open(page, shapes.path)
    await type(page, 'selected_width', '0')
    near(await size(page), [60, 40])
    near(await shown(page), [60, 40])

    await open(page, '<path id="shape" d="M50 50h60" stroke="red"/>')
    await type(page, 'selected_height', '20')
    near(await size(page), [60, 0])
    await type(page, 'selected_width', '90')
    near(await size(page), [90, 0])
  })

  test('are hidden while editing nodes', async ({ page }) => {
    await open(page, shapes.path)
    await page.evaluate(() => window.svgEditor.svgCanvas.pathActions.toEditMode(document.getElementById('shape')))
    await expect(page.locator('#path_node_x')).toBeVisible()
    await expect(page.locator('#selected_width')).toBeHidden()
    await expect(page.locator('#tool_keep_ratio')).toBeHidden()
  })

  test('are hidden without a selection', async ({ page }) => {
    await open(page, shapes.path)
    await canvas(page, 'clearSelection')
    await expect(page.locator('#selected_width')).toBeHidden()
    await expect(page.locator('#tool_keep_ratio')).toBeHidden()
  })
})

for (const [field, value, id, attribute, expected] of [
  ['rect_width', '5cm', 'box', 'width', 5 * 96 / 2.54],
  ['stroke_width', '2px', 'box', 'stroke-width', 2],
  ['font_size', '12px', 'words', 'font-size', 12]
]) {
  test(`a length with a unit can be pasted into ${field}`, async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', 'insertText() does not act like a paste in Firefox')
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <g class="layer"><title>Layer 1</title>
        <rect id="box" x="50" y="50" width="100" height="80" fill="red" stroke="blue" stroke-width="5"/>
        <text id="words" x="250" y="100" font-size="30">Hello</text>
      </g>
    </svg>`)
    await page.locator(`#${id}`).click()

    await page.locator(`#${field} input`).click()
    // Arrives in one input event, like a paste
    await page.keyboard.insertText(value)
    await page.keyboard.press('Enter')

    expect(parseFloat(await page.locator(`#${id}`).getAttribute(attribute))).toBeCloseTo(expected, 1)
  })
}
