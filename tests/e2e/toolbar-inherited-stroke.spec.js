import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const select = (page, id) => page.evaluate((id) => {
  window.svgEditor.svgCanvas.selectOnly([document.getElementById(id)], true)
}, id)

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <style>
      .dashed {
        opacity: 0.5; stroke: #00ff00; stroke-width: 7;
        stroke-dasharray: 5, 5; stroke-linejoin: round; stroke-linecap: square
      }
    </style>
    <g class="layer">
      <title>Layer 1</title>
      <rect id="plain" x="20" y="20" width="50" height="50"/>
      <rect id="styled" class="dashed" x="100" y="20" width="50" height="50"/>
      <g id="group" stroke="#ff0000" stroke-width="9">
        <title>Two squares</title>
        <clipPath id="clip"><rect width="300" height="300" stroke-width="2"/></clipPath>
        <rect id="inside" x="20" y="100" width="50" height="50"/>
        <rect id="other" x="100" y="100" width="50" height="50"/>
      </g>
    </g>
  </svg>`)
  await expect(page.locator('#styled')).toHaveCount(1)
})

test('the stroke controls and opacity show the style of a class', async ({ page }) => {
  await select(page, 'styled')
  await expect(page.locator('#stroke_width')).toHaveJSProperty('value', '7')
  await expect(page.locator('#stroke_style')).toHaveJSProperty('value', '5,5')
  await expect(page.locator('#stroke_linejoin')).toHaveAttribute('value', 'round')
  await expect(page.locator('#stroke_linecap')).toHaveAttribute('value', 'square')
  await expect(page.locator('#opacity')).toHaveJSProperty('value', '50')

  await select(page, 'plain')
  await expect(page.locator('#stroke_width')).toHaveJSProperty('value', '1')
  await expect(page.locator('#stroke_style')).toHaveJSProperty('value', 'none')
  await expect(page.locator('#stroke_linejoin')).toHaveAttribute('value', 'miter')
  await expect(page.locator('#stroke_linecap')).toHaveAttribute('value', 'butt')
  await expect(page.locator('#opacity')).toHaveJSProperty('value', '100')
})

test('selecting a group refreshes the common dash, cap and join controls', async ({ page }) => {
  await select(page, 'styled')
  await select(page, 'group')
  await expect(page.locator('#stroke_style')).toHaveJSProperty('value', 'none')
  await expect(page.locator('#stroke_linecap')).toHaveAttribute('value', 'butt')
  await expect(page.locator('#stroke_linejoin')).toHaveAttribute('value', 'miter')

  await select(page, 'plain')
  await page.locator('#group').evaluate(group => group.classList.add('dashed'))
  await select(page, 'group')
  await expect(page.locator('#stroke_style')).toHaveJSProperty('value', '5,5')
  await expect(page.locator('#stroke_linecap')).toHaveAttribute('value', 'square')
  await expect(page.locator('#stroke_linejoin')).toHaveAttribute('value', 'round')
})

test('the opacity is the drawn one when a class overrides the attribute', async ({ page }) => {
  await page.evaluate(() => document.getElementById('styled').setAttribute('opacity', '0.2'))
  await select(page, 'styled')
  await expect(page.locator('#opacity')).toHaveJSProperty('value', '50')
})

test('changing opacity overrides a class and Undo restores the cascade', async ({ page }) => {
  await select(page, 'styled')
  const shape = page.locator('#styled')
  const field = page.locator('#opacity input')
  await field.fill('30%')
  await field.press('Enter')
  await expect(shape).toHaveCSS('opacity', '0.3')
  await page.locator('#tool_undo').click()
  await expect(shape).toHaveCSS('opacity', '0.5')
  await expect(shape).not.toHaveAttribute('opacity')
  await page.locator('#tool_redo').click()
  await expect(shape).toHaveCSS('opacity', '0.3')
})

test('opacity edits can override important CSS even when the attribute already matches', async ({ page }) => {
  await page.locator('#styled').evaluate(shape => {
    shape.setAttribute('opacity', '0.3')
    shape.style.setProperty('opacity', '0.7', 'important')
  })
  await select(page, 'styled')
  await page.evaluate(() => window.svgEditor.svgCanvas.setOpacity('30%'))
  await expect(page.locator('#styled')).toHaveCSS('opacity', '0.3')
  await page.locator('#tool_undo').click()
  await expect(page.locator('#styled')).toHaveCSS('opacity', '0.7')
})

test('the opacity of a new shape is shown while it fades in', async ({ page }) => {
  await page.evaluate(() => window.svgEditor.svgCanvas.setMode('rect'))
  const { x, y } = await page.locator('#other').boundingBox()
  await page.mouse.move(x + 100, y + 100)
  await page.mouse.down()
  await page.mouse.move(x + 140, y + 130, { steps: 3 })
  await page.mouse.up()
  await expect(page.locator('#opacity')).toHaveJSProperty('value', '100')
  await page.waitForTimeout(300)
  await expect(page.locator('#opacity')).toHaveJSProperty('value', '100')
})

test('a solid stroke overrides a dashed class and one undo restores it', async ({ page }) => {
  await select(page, 'styled')
  const shape = page.locator('#styled')
  await page.locator('#stroke_style select').selectOption('none')
  await expect(shape).toHaveCSS('stroke-dasharray', 'none')
  await page.locator('#tool_undo').click()
  await expect(shape).toHaveCSS('stroke-dasharray', '5px, 5px')
  await expect(shape).not.toHaveAttribute('stroke-dasharray')
  await page.locator('#tool_redo').click()
  await expect(shape).toHaveCSS('stroke-dasharray', 'none')
})

test('line caps and joins respect edits over important rules', async ({ page }) => {
  await page.locator('#styled').evaluate(shape => {
    shape.style.setProperty('stroke-linecap', 'square', 'important')
    shape.style.setProperty('stroke-linejoin', 'round', 'important')
  })
  await select(page, 'styled')
  await page.evaluate(() => {
    window.svgEditor.svgCanvas.setStrokeAttr('stroke-linecap', 'butt')
    window.svgEditor.svgCanvas.setStrokeAttr('stroke-linejoin', 'bevel')
  })
  const shape = page.locator('#styled')
  await expect(shape).toHaveCSS('stroke-linecap', 'butt')
  await expect(shape).toHaveCSS('stroke-linejoin', 'bevel')
  await page.locator('#tool_undo').click()
  await expect(shape).toHaveCSS('stroke-linejoin', 'round')
  await expect(shape).toHaveCSS('stroke-linecap', 'butt')
})

test('the stroke width shows what a shape takes from its group', async ({ page }) => {
  await select(page, 'inside')
  await expect(page.locator('#stroke_width')).toHaveJSProperty('value', '9')
})

test('the stroke width of a group is the one its shapes have in common', async ({ page }) => {
  await select(page, 'group')
  await expect(page.locator('#stroke_width')).toHaveJSProperty('value', '9')

  await page.evaluate(() => document.getElementById('other').setAttribute('stroke-width', '3'))
  await select(page, 'plain')
  await select(page, 'group')
  await expect(page.locator('#stroke_width')).toHaveJSProperty('value', '')
})

test('group controls ignore hidden shapes and clear mixed use styles', async ({ page }) => {
  await page.locator('#other').evaluate(node => {
    node.classList.add('dashed')
    node.style.display = 'none'
  })
  await select(page, 'group')
  await expect(page.locator('#stroke_style')).toHaveJSProperty('value', 'none')
  await expect(page.locator('#stroke_linecap')).toHaveAttribute('value', 'butt')
  await select(page, 'styled')
  await page.locator('#group').evaluate(group => {
    const use = document.createElementNS(group.namespaceURI, 'use')
    use.setAttribute('href', '#plain')
    use.setAttribute('class', 'dashed')
    group.append(use)
  })
  await select(page, 'group')
  for (const id of ['stroke_linecap', 'stroke_linejoin']) {
    const control = page.locator('#' + id)
    await expect(control).toHaveAttribute('value', '')
    await expect(control.locator('.current')).toHaveCount(0)
    await expect(control.locator('#selected-value img')).toHaveCount(0)
  }
})

test('painting a group leaves a shared marker inside it alone', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Art</title>
      <g id="art">
        <marker id="arrow" markerWidth="10" markerHeight="10">
          <path id="tip" d="M0 0L8 4L0 8Z" fill="red" stroke="red" stroke-width="1"/>
        </marker>
        <rect id="box" x="20" y="20" width="40" height="40" fill="green"/>
      </g>
      <path d="M100 50H200" stroke="red" marker-end="url(#arrow)"/>
    </g>
  </svg>`)
  const tip = page.locator('#art #tip')
  await expect(tip).toHaveCount(1)
  await select(page, 'art')
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setPaint('fill', { solidColor: '0000ff', alpha: 50 })
    canvas.setStrokeWidth('5')
    canvas.setStrokeAttr('stroke-linejoin', 'round')
  })
  const paint = node => ['fill', 'stroke-width', 'stroke-linejoin'].map(name => node.getAttribute(name))
  expect(await page.locator('#box').evaluate(paint)).toEqual(['#0000ff', '5', 'round'])
  await expect(page.locator('#box')).toHaveCSS('fill-opacity', '0.5')
  await expect(tip).toHaveCSS('fill-opacity', '1')
  expect(await tip.evaluate(paint)).toEqual(['red', '1', null])
})
