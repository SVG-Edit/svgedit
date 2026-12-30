import { test, expect } from './fixtures.js'
import { dismissStorageDialog, setSvgSource, visitAndApproveStorage } from './helpers.js'

test('the first connector joins two circles in either editor tab', async ({ page, context }) => {
  const secondPage = await context.newPage()
  const tabs = [page, secondPage]
  const errors = []
  for (const tab of tabs) {
    tab.on('pageerror', err => errors.push(err.message))
    await tab.goto('/index.html?lang=zh-CN')
    await tab.waitForSelector('#tool_connect')
    await dismissStorageDialog(tab)
    await setSvgSource(tab, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480">
      <circle id="left" cx="80" cy="100" r="20" fill="red"/>
      <circle id="right" cx="200" cy="100" r="20" fill="blue"/>
    </svg>`)
  }

  for (const tab of tabs) {
    await tab.bringToFront()
    await tab.locator('#tool_connect').click()
    const left = await tab.locator('#left').boundingBox()
    const right = await tab.locator('#right').boundingBox()
    const y = left.y + left.height / 2
    await tab.mouse.move(left.x + left.width / 2, y)
    await tab.mouse.down()
    if (tab === secondPage) await tab.mouse.up() // Also allow click, move, click.
    const connector = tab.locator('#svgcontent polyline')
    await tab.mouse.move((left.x + right.x + left.width) / 2, y, { steps: 4 })
    const previewEndX = () => connector.evaluate(el => el.points.getItem(2).x)
    expect(await previewEndX()).toBeCloseTo(140, 0)
    await tab.mouse.move(right.x + right.width / 2, y, { steps: 4 })
    expect(await previewEndX()).toBeCloseTo(200, 0)
    if (tab === secondPage) await tab.mouse.down()
    await tab.mouse.up()

    expect(errors).toEqual([])
    await expect(connector).toHaveAttribute('se:connector', 'left right')
    const points = await connector.evaluate(el => Array.from(el.points, p => [p.x, p.y]))
    expect(points).toHaveLength(3)
    // Join the facing edges, not the centers, and keep the midpoint centered.
    expect(points[0][0]).toBeCloseTo(100, 0)
    expect(points[1][0]).toBeCloseTo(140, 0)
    expect(points[2][0]).toBeCloseTo(180, 0)
    expect(points.map(p => p[1])).toEqual([100, 100, 100])
  }
})

test('a connector follows its shape during a grid-snapped drag', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" xmlns:se="http://svg-edit.googlecode.com" viewBox="0 0 640 480">
    <polyline id="conn_line" se:connector="left right" points="100,100 140,100 180,100" fill="none" stroke="black"/>
    <circle id="left" cx="80" cy="100" r="20" fill="red"/>
    <circle id="right" cx="200" cy="100" r="20" fill="blue"/>
  </svg>`)
  await page.evaluate(() => window.svgEditor.svgCanvas.setConfig({ gridSnapping: true, snappingStep: 10 }))
  const shape = page.locator('#right')
  // The first drag selects the shape; the return drag starts with it selected.
  for (const delta of [30, -30]) {
    const before = await shape.boundingBox()
    const cx = before.x + before.width / 2
    const cy = before.y + before.height / 2
    await page.mouse.move(cx + 3, cy)
    await page.mouse.down()
    await page.mouse.move(cx + delta - 3, cy, { steps: 3 })
    const during = await shape.boundingBox()
    const endX = await page.locator('#conn_line').evaluate(el =>
      el.points.getItem(2).matrixTransform(el.getScreenCTM()).x)
    expect(during.x - before.x).toBeCloseTo(delta, 0)
    expect(endX).toBeCloseTo(during.x, 0)
    await page.mouse.up()
  }
})

test('a connector follows its shape during a document move', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" xmlns:se="http://svg-edit.googlecode.com" viewBox="0 0 640 480">
    <polyline id="conn_line" se:connector="left right" points="100,100 140,100 180,100" fill="none" stroke="black"/>
    <circle id="left" cx="80" cy="100" r="20" fill="red"/>
    <circle id="right" cx="200" cy="100" r="20" fill="blue"/>
  </svg>`)
  const positions = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const circle = document.getElementById('right')
    canvas.selectOnly([circle])
    const start = circle.getBoundingClientRect().x
    const read = () => {
      const line = document.getElementById('conn_line')
      const end = line.points.getItem(2).matrixTransform(line.getScreenCTM()).x
      return [circle.getBoundingClientRect().x - start, end - start]
    }
    canvas.moveSelectedElementsInDocument(30, 0)
    const moved = read()
    canvas.undoMgr.undo()
    const undone = read()
    canvas.undoMgr.redo()
    return [moved, undone, read()]
  })
  for (const [i, pair] of positions.entries()) {
    for (const delta of pair) expect(delta).toBeCloseTo(i === 1 ? 0 : 30, 0)
  }
})

test('deleting a connected shape deletes its connector, and one undo restores both', async ({ page }) => {
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer"><title>Layer 1</title>
      <rect id="left" x="100" y="100" width="60" height="60" fill="red"/>
      <rect id="right" x="300" y="100" width="60" height="60" fill="blue"/>
    </g>
  </svg>`)
  await page.locator('#tool_connect').click()
  const left = await page.locator('#left').boundingBox()
  const right = await page.locator('#right').boundingBox()
  await page.mouse.move(left.x + 30, left.y + 30)
  await page.mouse.down()
  await page.mouse.move(right.x + 20, right.y + 30, { steps: 4 })
  await page.mouse.move(right.x + 30, right.y + 30)
  await page.mouse.up()
  const connector = page.locator('#svgcontent polyline')
  await expect(connector).toHaveAttribute('se:connector', 'left right')
  await expect.poll(() => page.evaluate(() => (
    window.svgEditor.svgCanvas.undoMgr.getNextUndoCommandText()
  ))).toBe('Create polyline')

  await page.locator('#tool_select').click()
  await page.locator('#left').click()
  await page.keyboard.press('Delete')
  await expect(page.locator('#left')).toHaveCount(0)
  await expect(connector).toHaveCount(0)
  await expect(page.locator('#right')).toHaveCount(1)

  await page.locator('#tool_undo').click()
  await expect(page.locator('#left')).toHaveCount(1)
  await expect(connector).toHaveCount(1)

  // The connector still follows the shape
  const before = await connector.getAttribute('points')
  await page.locator('#left').click()
  await page.keyboard.press('Shift+ArrowDown')
  await expect(connector).not.toHaveAttribute('points', before)
  expect(errors).toEqual([])
})

test('a drawing opens when a shape of a connector is missing', async ({ page }) => {
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" xmlns:se="http://svg-edit.googlecode.com" width="640" height="480">
    <g class="layer"><title>Layer 1</title>
      <polyline id="conn_1" se:connector="gone right" points="160,130 230,130 300,130" fill="none" stroke="black"/>
      <rect id="right" x="300" y="100" width="60" height="60" fill="blue"/>
    </g>
  </svg>`)
  await expect(page.locator('#right')).toHaveCount(1)
  await expect(page.locator('se-elix-alert-dialog')).toHaveCount(0)

  await page.locator('#tool_select').click()
  await page.locator('#right').click()
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('#right')).not.toHaveAttribute('y', '100')
  await expect(page.locator('#conn_1')).toHaveCount(1)
  expect(errors).toEqual([])
})

test('a drawing opens when a shape has an ID like a connector', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer"><title>Layer 1</title>
      <rect id="conn_box" x="100" y="100" width="60" height="60" fill="red"/>
      <rect id="other" x="300" y="100" width="60" height="60" fill="blue"/>
    </g>
  </svg>`)
  const box = page.locator('#conn_box')
  await expect(box).toHaveCount(1)
  await expect(page.locator('se-elix-alert-dialog')).toHaveCount(0)

  // It is no connector, so it can be moved and grouped like other shapes
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  await page.locator('#tool_select').click()
  await box.click()
  await page.keyboard.press('ArrowRight')
  await expect(box).toHaveAttribute('x', '110')
  await page.locator('#other').click({ modifiers: ['Shift'] })
  await page.locator('#tool_group_elements').click()
  await expect(page.locator('#svgcontent g:not(.layer) > rect')).toHaveCount(2)
  expect(errors).toEqual([])
})

test('renaming an endpoint keeps the connector attached through undo, redo and reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" xmlns:se="http://svg-edit.googlecode.com" viewBox="0 0 640 480">
    <polyline id="conn_line" se:connector="port airport" points="100,100 140,100 180,100" fill="none" stroke="black"/>
    <circle id="port" cx="80" cy="100" r="20" fill="red"/>
    <circle id="airport" cx="200" cy="100" r="20" fill="blue"/>
  </svg>`)
  const ends = () => page.locator('#conn_line').evaluate(el => el.getAttributeNS('http://svg-edit.googlecode.com', 'connector'))
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.changeSelectedAttribute('id', 'harbour', [document.getElementById('port')])
  })
  expect(await ends()).toBe('harbour airport')
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
  expect(await ends()).toBe('port airport')
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
  expect(await ends()).toBe('harbour airport')
  const move = async () => {
    const delta = await page.evaluate(() => {
      const canvas = window.svgEditor.svgCanvas
      canvas.selectOnly([document.getElementById('harbour')])
      const start = () => document.getElementById('conn_line').points.getItem(0).x
      const before = start()
      canvas.moveSelectedElementsInDocument(20, 0)
      return start() - before
    })
    expect(delta).toBeCloseTo(20, 0)
  }
  await move()
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  expect(await ends()).toBe('harbour airport')
  await move()
})

test('a connector uses the outline and opacity that are set', async ({ page }) => {
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer"><title>Layer 1</title>
      <rect id="left" x="100" y="100" width="60" height="60" fill="red"/>
      <rect id="right" x="300" y="100" width="60" height="60" fill="blue"/>
    </g>
  </svg>`)
  await page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.setColor('stroke', '#00ff00')
    svgCanvas.setPaintOpacity('stroke', 0.6)
    svgCanvas.setStrokeWidth(9)
    svgCanvas.setStrokeAttr('stroke-dasharray', '5,5')
    svgCanvas.setOpacity(0.5)
  })
  await page.locator('#tool_connect').click()
  const left = await page.locator('#left').boundingBox()
  const right = await page.locator('#right').boundingBox()
  await page.mouse.move(left.x + 30, left.y + 30)
  await page.mouse.down()
  await page.mouse.move(right.x + 20, right.y + 30, { steps: 4 })
  await page.mouse.move(right.x + 30, right.y + 30)
  await page.mouse.up()

  const connector = page.locator('#svgcontent polyline')
  await expect(connector).toHaveAttribute('se:connector', 'left right')
  await expect(connector).toHaveAttribute('fill', 'none')
  await expect(connector).toHaveAttribute('stroke', '#00ff00')
  await expect(connector).toHaveAttribute('stroke-opacity', '0.6')
  await expect(connector).toHaveAttribute('stroke-width', '9')
  await expect(connector).toHaveAttribute('stroke-dasharray', '5,5')
  await expect(connector).toHaveAttribute('opacity', '0.5')
  expect(errors).toEqual([])
})

test('the connector tool gives way to the select tool when shapes have no outline', async ({ page }) => {
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  await visitAndApproveStorage(page)
  await page.locator('#tool_connect').click()
  await page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.setColor('stroke', 'none')
    svgCanvas.runExtensions('toolButtonStateUpdate', { nofill: false, nostroke: true })
  })
  await expect(page.locator('#tool_connect')).toHaveJSProperty('disabled', true)
  await expect.poll(() => page.evaluate(() => window.svgEditor.svgCanvas.getMode())).toBe('select')
  expect(errors).toEqual([])
})

test('setting the stroke to none cancels a connector that is being drawn', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer"><title>Layer 1</title>
      <rect id="left" x="100" y="100" width="60" height="60" fill="red"/>
      <rect id="right" x="300" y="100" width="60" height="60" fill="blue"/>
    </g>
  </svg>`)
  await expect(page.locator('#left')).toHaveCount(1)
  const update = (stroke) => page.evaluate((stroke) => {
    window.svgEditor.svgCanvas.setColor('stroke', stroke)
    window.svgEditor.bottomPanel.updateToolButtonState()
  }, stroke)
  const connector = page.locator('#svgcontent polyline')
  const right = await page.locator('#right').boundingBox()

  // Click, move, click also draws a connector
  await page.locator('#tool_connect').click()
  await page.locator('#left').click()
  await page.mouse.move(right.x - 40, right.y + 30, { steps: 4 })
  await expect(connector).toHaveCount(1)
  await update('none')
  await expect(connector).toHaveCount(0)

  await update('#00ff00')
  await page.locator('#tool_connect').click()
  await page.locator('#left').click()
  await page.mouse.move(right.x + 30, right.y + 30, { steps: 4 })
  await page.mouse.down()
  await page.mouse.up()
  await expect(connector).toHaveAttribute('se:connector', 'left right')
})

const diagram = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:se="http://svg-edit.googlecode.com" width="480" height="240">
  <g class="layer"><title>Original</title>
    <polyline id="conn_line" se:connector="left right" points="100,100 140,100 180,100" fill="none" stroke="black"/>
    <circle id="left" cx="80" cy="100" r="20" fill="red"/>
    <circle id="right" cx="200" cy="100" r="20" fill="blue"/>
  </g>
</svg>`

test('duplicating a layer keeps each connector attached to its own shapes', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, diagram)
  await page.evaluate(() => window.svgEditor.svgCanvas.cloneLayer('Copy'))
  const move = () => page.locator('#svgcontent .layer').last().evaluate(layer => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([layer.querySelectorAll('circle')[1]])
    canvas.moveSelectedElementsInDocument(30, 0)
  })
  const ends = () => page.locator('#svgcontent .layer polyline').evaluateAll(lines =>
    lines.map(line => line.points.getItem(2).x))
  await move()
  expect(await ends()).toEqual([180, 210])
  await page.locator('#tool_undo').click()
  expect(await ends()).toEqual([180, 180])
  await page.locator('#tool_redo').click()
  expect(await ends()).toEqual([180, 210])
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await move()
  expect(await ends()).toEqual([180, 240])
})

test('deleting a shape removes a renamed connector in the same undo step', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, diagram)
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.changeSelectedAttribute('id', 'route', [document.getElementById('conn_line')])
  })
  await expect(page.locator('#route')).toHaveCount(1)
  await page.locator('#right').click()
  await page.keyboard.press('Delete')
  await expect(page.locator('#right')).toHaveCount(0)
  expect(await page.locator('#route').count()).toBe(0)
  await page.locator('#tool_undo').click()
  await expect(page.locator('#right')).toHaveCount(1)
  await expect(page.locator('#route')).toHaveAttribute('se:connector', 'left right')
})

test('a two-point connector keeps both ends when its shape moves', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, diagram.replace('conn_line', 'route').replace('140,100 ', ''))
  const points = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([document.getElementById('right')])
    canvas.moveSelectedElementsInDocument(30, 0)
    return Array.from(document.getElementById('route').points, point => [point.x, point.y])
  })
  expect(points).toEqual([[100, 100], [210, 100]])
})

test('deleting a shape leaves polylines with malformed endpoint pairs alone', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, diagram.replace('</g>', `
    <polyline id="extra" se:connector="left middle right" points="90,120 160,120 220,120" fill="none" stroke="black"/>
    <polyline id="partial" se:connector="left" points="90,140 160,140 220,140" fill="none" stroke="black"/>
    <circle id="middle" cx="150" cy="100" r="20" fill="blue"/>
  </g>`))
  await page.locator('#left').click()
  await page.keyboard.press('Delete')
  await expect(page.locator('#left, #conn_line')).toHaveCount(0)
  await expect(page.locator('#extra, #partial')).toHaveCount(2)
})

for (const [pair, both] of [['left&#9;right', true], ['left  right', false]]) {
  test(`pasting a connector with extra whitespace and ${both ? 'both endpoints' : 'one endpoint'}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, diagram.replace('left right', pair).replace('conn_line', 'route'))
    const copied = await page.evaluate(async both => {
      const canvas = window.svgEditor.svgCanvas
      const ids = both ? ['left', 'right', 'route'] : ['left', 'route']
      canvas.selectOnly(ids.map(id => document.getElementById(id)))
      canvas.copySelectedElements()
      await canvas.pasteElements('in_place')
      const pasted = canvas.getSelectedElements().filter(Boolean)
      const circles = pasted.filter(el => el.localName === 'circle')
      const left = circles.find(el => el.getAttribute('fill') === 'red')
      const right = circles.find(el => el.getAttribute('fill') === 'blue')
      return [left?.id, right?.id].filter(Boolean)
    }, both)
    expect(copied).toHaveLength(both ? 2 : 1)
    const line = page.locator('#svgcontent polyline:not(#route)')
    expect(await line.count()).toBe(both ? 1 : 0)
    if (both) await expect(line).toHaveAttribute('se:connector', copied.join(' '))
    await page.locator('#tool_undo').click()
    await expect(page.locator('#svgcontent circle')).toHaveCount(2)
    await expect(page.locator('#svgcontent polyline')).toHaveCount(1)
  })
}
