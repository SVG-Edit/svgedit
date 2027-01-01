import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const open = async (page, content) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <style>.lime { stroke: #00ff00; stroke-width: 5 }</style>
    <g class="layer">
      <title>Layer 1</title>
      ${content}
    </g>
  </svg>`)
}

const clickLine = async (page) => {
  const { x, y } = await page.locator('#shape').evaluate(line => {
    const point = line.getPointAtLength(20).matrixTransform(line.getScreenCTM())
    return { x: point.x, y: point.y }
  })
  await page.mouse.click(x, y)
}

const addArrowhead = async (page) => {
  await page.locator('#end_marker_list_opts').click()
  await page.locator('#mkr_end_rightarrow').click()
}

test('an arrowhead takes the color its line gets from a style sheet', async ({ page }) => {
  await open(page, '<line id="shape" class="lime" x1="100" y1="100" x2="200" y2="100"/>')
  await clickLine(page)
  await addArrowhead(page)

  const arrow = page.locator('#mkr_end_shape path')
  await expect(arrow).toHaveAttribute('fill', '#00ff00')
  await expect(arrow).toHaveAttribute('stroke', '#00ff00')
})

for (const [source, attributes, color] of [
  ['a style sheet', 'class="lime"', '#00ff00'],
  ['a stroke attribute', 'stroke="#0000ff" stroke-width="5"', '#0000ff']
]) {
  test(`undoing line deletion keeps the arrowhead color from ${source}`, async ({ page }) => {
    await open(page, `<line id="shape" ${attributes} x1="100" y1="100" x2="200" y2="100"/>`)
    const line = page.locator('#shape')
    await clickLine(page)
    await addArrowhead(page)
    const arrow = page.locator('#mkr_end_shape path')
    const checkColor = async () => {
      await expect(line).toHaveAttribute('marker-end', 'url(#mkr_end_shape)')
      await expect(arrow).toHaveAttribute('fill', color)
      await expect(arrow).toHaveAttribute('stroke', color)
    }
    await checkColor()
    await page.locator('#tool_delete').click()
    await expect(line).toHaveCount(0)
    await page.locator('#tool_undo').click()
    await checkColor()
    await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
    await checkColor()
  })
}

test('an arrowhead takes the color its line gets from a group', async ({ page }) => {
  await open(page, `<g id="group" stroke="#ff0000" stroke-width="5">
    <line id="shape" x1="100" y1="100" x2="200" y2="100"/>
  </g>`)
  await page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.setContext(document.getElementById('group'))
    svgCanvas.selectOnly([document.getElementById('shape')], true)
  })
  await addArrowhead(page)

  const arrow = page.locator('#mkr_end_shape path')
  await expect(arrow).toHaveAttribute('fill', '#ff0000')
  await expect(arrow).toHaveAttribute('stroke', '#ff0000')

  // A color of its own still goes to the arrowhead, also after undo
  await page.evaluate(() => window.svgEditor.svgCanvas.setColor('stroke', '#0000ff'))
  await expect(arrow).toHaveAttribute('fill', '#0000ff')
  await expect(arrow).toHaveAttribute('stroke', '#0000ff')
  await page.locator('#tool_undo').click()
  await expect(arrow).toHaveAttribute('fill', '#ff0000')
  await expect(arrow).toHaveAttribute('stroke', '#ff0000')
})

for (const type of ['rightarrow', 'rightarrow_o']) {
  test(`${type} follows the first stroke through undo, redo and reopening`, async ({ page }) => {
    await open(page, '<path id="shape" d="M100 100H200V200Z" fill="red" stroke="none"/>')
    await page.locator('#shape').click({ position: { x: 80, y: 20 } })
    await page.locator('#end_marker_list_opts').click()
    await page.locator('#mkr_end_' + type).click()
    const arrow = page.locator('#mkr_end_shape path')
    const check = async color => {
      await expect(arrow).toHaveAttribute('stroke', color)
      await expect(arrow).toHaveAttribute('fill', type === 'rightarrow' ? color : 'none')
    }
    await check('none')
    await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
    await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      svgCanvas.selectOnly([document.getElementById('shape')], true)
      svgCanvas.setColor('stroke', '#0000ff')
    })
    await check('#0000ff')
    await page.locator('#tool_undo').click()
    await check('none')
    await page.locator('#tool_redo').click()
    await check('#0000ff')
    await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
    await check('#0000ff')
  })
}

test('changing a line stroke preserves imported marker paint choices', async ({ page }) => {
  await open(page, `<defs>
    <marker id="mkr_start_shape"><path d="M0 0L3 5Z" fill="red" stroke="none"/></marker>
    <marker id="mkr_end_shape" se_type="custom_o"><path d="M0 0L3 5Z" fill="red"/></marker>
  </defs>
  <line id="shape" stroke="green" x1="100" y1="100" x2="200" y2="100"
    marker-start="url(#mkr_start_shape)" marker-end="url(#mkr_end_shape)"/>`)
  await page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.selectOnly([document.getElementById('shape')], true)
    svgCanvas.setColor('stroke', '#0000ff')
  })
  await expect(page.locator('#shape')).toHaveAttribute('stroke', '#0000ff')
  await expect(page.locator('#mkr_start_shape path')).toHaveAttribute('fill', 'red')
  await expect(page.locator('#mkr_start_shape path')).toHaveAttribute('stroke', 'none')
  const custom = page.locator('#mkr_end_shape path')
  await expect(custom).toHaveAttribute('fill', '#0000ff')
  expect(await custom.getAttribute('stroke')).toBeNull()
})

test('a recognized imported arrowhead keeps its intentionally absent outline', async ({ page }) => {
  await open(page, `<defs><marker id="mkr_end_shape" se_type="rightarrow">
    <path d="M0 0L3 5Z" fill="red" stroke="none"/>
  </marker></defs>
  <line id="shape" stroke="red" x1="100" y1="100" x2="200" y2="100" marker-end="url(#mkr_end_shape)"/>`)
  await page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.selectOnly([document.getElementById('shape')], true)
    svgCanvas.setColor('stroke', '#0000ff')
  })
  const arrow = page.locator('#mkr_end_shape path')
  await expect(arrow).toHaveAttribute('fill', '#0000ff')
  await expect(arrow).toHaveAttribute('stroke', 'none')
  await page.evaluate(() => window.svgEditor.svgCanvas.setColor('stroke', 'none'))
  await expect(arrow).toHaveAttribute('fill', 'none')
  await expect(arrow).toHaveAttribute('stroke', 'none')
  await page.locator('#tool_undo').click()
  await expect(arrow).toHaveAttribute('fill', '#0000ff')
  await expect(arrow).toHaveAttribute('stroke', 'none')
  await page.locator('#tool_undo').click()
  await expect(arrow).toHaveAttribute('fill', '#ff0000')
  await expect(arrow).toHaveAttribute('stroke', 'none')
})
