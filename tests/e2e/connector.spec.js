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

for (const { where, layerScale, linked, fixed, grouped, separate, inset } of [
  { where: 'on a scaled layer with grid snapping', layerScale: 2, inset: 0 },
  { where: 'with its connector on an unscaled layer', layerScale: 2, separate: true, inset: 0 },
  { where: 'inside a scaled link', layerScale: 1, linked: true, inset: 3 },
  { where: 'in a group inside a scaled link', layerScale: 1, linked: true, grouped: true, inset: 3 },
  { where: 'inside a scaled link with a non-scaling stroke', layerScale: 2, linked: true, fixed: true, inset: 6 }
]) {
  test(`a connector stays attached after dragging a circle ${where}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    const outline = 'stroke="black" stroke-width="12"'
    const effect = fixed ? 'vector-effect="non-scaling-stroke"' : ''
    const circle = `<circle ${grouped ? '' : 'id="right"'} cx="200" cy="100" r="20" fill="blue" ${linked && !fixed ? outline : ''} ${effect}/>`
    const target = grouped ? `<g id="right">${circle}</g>` : circle
    const points = separate ? '200,200 280,200 360,200' : `100,100 140,100 ${linked ? 177 : 180},100`
    const connector = `<polyline id="conn_line" se:connector="left right" points="${points}" fill="none" stroke="black"/>`
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg" xmlns:se="http://svg-edit.googlecode.com">
      <g class="layer"><title>Back</title><circle cx="20" cy="20" r="5"/>${separate ? connector : ''}</g>
      <g class="layer" transform="scale(${layerScale})"><title>Front</title>
        ${separate ? '' : connector}
        <circle id="left" cx="80" cy="100" r="20" fill="red"/>
        ${linked ? `<a transform="translate(90 50) scale(0.5)" ${fixed ? outline : ''}>${target}</a>` : target}
      </g>
    </svg>`)
    await page.evaluate(linked => {
      window.svgEditor.svgCanvas.setCurrentLayer('Front')
      window.svgEditor.svgCanvas.setZoom(1)
      window.svgEditor.updateCanvas(true)
      window.svgEditor.svgCanvas.setConfig({ gridSnapping: !linked, snappingStep: 10 })
    }, Boolean(linked))
    const shape = page.locator('#svgcontent #right')
    const before = await shape.boundingBox()
    const check = async delta => {
      const box = await shape.boundingBox()
      const endX = await page.locator('#svgcontent #conn_line').evaluate(el =>
        el.points.getItem(2).matrixTransform(el.getScreenCTM()).x)
      expect(box.x - before.x).toBeCloseTo(delta, 0)
      // getBBox measures the fill, even when Playwright's box includes the stroke.
      const edge = await shape.evaluate(el => {
        const { x, y } = el.getBBox()
        return new DOMPoint(x, y).matrixTransform(el.getScreenCTM()).x
      })
      expect(endX).toBeCloseTo(edge - inset, 0)
    }
    const cx = before.x + before.width / 2
    const cy = before.y + before.height / 2
    await check(0)
    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(cx + (linked ? 30 : 27), cy, { steps: 3 })
    await check(30)
    await page.mouse.up()
    await check(30)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
    await check(0)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
    await check(30)
  })
}

for (const kind of ['hidden', 'partly hidden', 'rotated']) {
  test(`a connector stays on the target of a ${kind} linked group`, async ({ page }) => {
    await visitAndApproveStorage(page)
    const peer = kind === 'partly hidden' ? '<circle cx="150" cy="100" r="10" visibility="hidden"/>' : ''
    const transform = kind === 'rotated' ? 'translate(30 0) rotate(45 200 100)' : 'translate(30 0)'
    const visibility = kind === 'hidden' ? 'hidden' : 'visible'
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg" xmlns:se="http://svg-edit.googlecode.com">
      <g class="layer"><title>Front</title>
        <polyline id="conn_line" se:connector="left item" points="100,100 140,100 210,100" fill="none" stroke="black"/>
        <circle id="left" cx="80" cy="100" r="20" fill="red"/>
        <a transform="${transform}"><g id="item"><circle id="right" cx="200" cy="100" r="20" fill="blue" visibility="${visibility}"/>${peer}</g></a>
      </g>
    </svg>`)
    await page.evaluate(() => {
      window.svgEditor.svgCanvas.setCurrentLayer('Front')
      window.svgEditor.svgCanvas.setConfig({ gridSnapping: false })
    })
    const left = page.locator('#svgcontent #left')
    const endX = () => page.locator('#svgcontent #conn_line').evaluate(el => el.points.getItem(2).x)
    const box = await left.boundingBox()
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - 20, y, { steps: 3 })
    expect(await endX()).toBeCloseTo(210, 0)
    await page.mouse.up()
    expect((await left.boundingBox()).x - box.x).toBeCloseTo(-20, 0)
    await page.locator('#svgcontent #right').evaluate(el => el.removeAttribute('visibility'))
    expect(await endX()).toBeCloseTo(210, 0)
  })
}

for (const reverse of [false, true]) {
  test(`dragging a linked group keeps the ${reverse ? 'start' : 'end'} attached to its child`, async ({ page }) => {
    await visitAndApproveStorage(page)
    const ids = reverse ? 'right left' : 'left right'
    const points = reverse ? '210,100 155,100 100,100' : '100,100 155,100 210,100'
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg" xmlns:se="http://svg-edit.googlecode.com">
      <g class="layer"><title>Front</title>
        <polyline id="conn_line" se:connector="${ids}" points="${points}" fill="none" stroke="black"/>
        <circle id="left" cx="80" cy="100" r="20" fill="red"/>
        <a transform="translate(30 0)"><g id="item">
          <rect id="right" x="180" y="80" width="40" height="40" fill="blue"/>
          <rect x="130" y="80" width="20" height="40" fill="green"/>
        </g></a>
      </g>
    </svg>`)
    await page.evaluate(() => {
      window.svgEditor.svgCanvas.setCurrentLayer('Front')
      window.svgEditor.svgCanvas.setConfig({ gridSnapping: false })
    })
    const shape = page.locator('#svgcontent #right')
    const before = await shape.boundingBox()
    const check = async delta => {
      const xs = await page.locator('#svgcontent #conn_line').evaluate(el => Array.from(el.points, p => p.x))
      expect((await shape.boundingBox()).x - before.x).toBeCloseTo(delta, 0)
      expect(xs[reverse ? 0 : 2]).toBeCloseTo(210 + delta, 0)
      expect(xs[reverse ? 2 : 0]).toBeCloseTo(100, 0)
    }
    const x = before.x + before.width / 2
    const y = before.y + before.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 30, y, { steps: 3 })
    await check(30)
    await page.mouse.up()
    await check(30)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
    await check(0)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
    await check(30)
  })
}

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

const selectRightCircle = async page => {
  const right = page.locator('#right')
  const selected = () => right.evaluate(circle => window.svgEditor.svgCanvas.getSelectedElements().includes(circle))
  expect(await selected()).toBe(false)
  await right.click()
  expect(await selected()).toBe(true)
}

for (const [kind, source] of [
  ['SVG', diagram.replace('id="conn_line"', 'id="conn_line" transform="scale(0)"')],
  ['CSS', diagram.replace('<g ', '<style>#conn_line { scale: 0 }</style><g ')]
]) {
  test(`selecting a shape leaves a connector with zero ${kind} scale untouched`, async ({ page }) => {
    await visitAndApproveStorage(page)
    // Keep a non-central midpoint so that recomputing the points is observable.
    await setSvgSource(page, source.replace('140,100', '140,73'))
    const line = page.locator('#conn_line')
    if (kind === 'CSS') await expect(line).toHaveCSS('scale', '0')
    const points = () => line.evaluate(elem => Array.from(elem.points, p => [p.x, p.y]))
    const before = await points()
    await selectRightCircle(page)
    expect(await points()).toEqual(before)
    await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
    expect(await points()).toEqual(before)
  })
}

for (const [kind, source] of [
  ['SVG', diagram.replace('points="100,100 140,100 180,100"',
    'transform="translate(40 20) scale(2)" points="30,40 50,40 70,40"')],
  ['CSS fill-box', diagram.replace('100,100 140,100 180,100', '180,100 140,100 100,100')
    .replace('<g ', '<style>#conn_line { transform-box: fill-box; transform-origin: 50% 50%; transform: rotate(180deg) }</style><g ')]
]) {
  test(`selecting and moving a shape keeps a ${kind} connector attached`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, source)
    const check = async gap => {
      const result = await page.locator('#conn_line').evaluate((line, rotated) => {
        const left = document.getElementById('left').getBoundingClientRect()
        const right = document.getElementById('right').getBoundingClientRect()
        const xs = [left.right, (left.right + right.left) / 2, right.left]
        const y = left.top + left.height / 2
        const rect = line.getBoundingClientRect()
        const points = Array.from(line.points)
        // The half turn swaps the two endpoints. Firefox's screen matrix
        // omits the box offset, so check these points in the parent instead.
        if (rotated) points.reverse()
        const frame = (rotated ? line.parentElement : line).getScreenCTM()
        const errors = points.map((point, i) => {
          const actual = point.matrixTransform(frame)
          return Math.hypot(actual.x - xs[i], actual.y - y)
        })
        const center = Math.hypot(rect.left + rect.width / 2 - xs[1], rect.top + rect.height / 2 - y)
        return { gap: right.left - left.right, errors, center }
      }, kind === 'CSS fill-box')
      expect(result.gap).toBeCloseTo(gap, 0)
      expect(result.center).toBeCloseTo(0, 0)
      expect(result.errors).toHaveLength(3)
      for (const error of result.errors) expect(error).toBeCloseTo(0, 0)
    }
    await check(80)
    await selectRightCircle(page)
    await check(80)
    await page.evaluate(() => window.svgEditor.svgCanvas.moveSelectedElementsInDocument(30, 0))
    await check(110)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
    await check(80)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
    await check(110)
    await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
    await check(110)
  })
}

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

test('moving a connector respects the displayed markers and stroke width', async ({ page }) => {
  await visitAndApproveStorage(page)
  const marker = '<defs><marker id="arrow" markerWidth="5" markerHeight="5" refX="2.5" refY="2.5"><path d="M0 0L5 2.5L0 5Z"/></marker></defs>'
  await setSvgSource(page, diagram.replace('<g class=', marker + '<g class='))
  const line = page.locator('#conn_line')
  const ends = await line.evaluate(el => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([document.getElementById('right')])
    const move = () => {
      canvas.moveSelectedElementsInDocument(30, 0)
      return [el.points[0].x, el.points[2].x]
    }
    el.setAttribute('stroke-width', '4px')
    el.setAttribute('marker-end', 'url(#arrow)')
    const first = move()
    el.style.markerEnd = 'none'
    el.style.markerStart = 'url(#arrow)'
    el.style.strokeWidth = '2px'
    const second = move()
    el.style.strokeWidth = 'calc(1% + 2px)'
    const mixed = move()[0]
    el.style.strokeWidth = '4px'
    el.style.vectorEffect = 'non-scaling-stroke'
    el.ownerSVGElement.style.transform = 'scale(2)'
    const scale = el.getScreenCTM().a
    const fixed = move()[0]
    el.setAttribute('transform', 'scale(2)')
    // Convert the scaled line's points back to the parent's coordinates.
    const fixedScaled = 2 * move()[0]
    el.style.vectorEffect = 'none'
    return [first, second, mixed, fixed, scale, fixedScaled, 2 * move()[0]]
  })
  expect(ends.slice(0, 2)).toEqual([[100, 200], [105, 240]])
  expect(ends[2]).toBeCloseTo(100 + 2.5 * (2 + Math.hypot(480, 240) / Math.SQRT2 / 100), 3)
  expect(ends[3]).toBeCloseTo(100 + 10 / ends[4], 3)
  expect(ends[5]).toBeCloseTo(ends[3], 3)
  expect(ends[6]).toBeCloseTo(120, 3)
})
