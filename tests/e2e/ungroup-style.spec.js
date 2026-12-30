import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('ungrouping keeps the paint and font that shapes inherit from the group', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <g class="layer"><title>Layer 1</title>
      <g id="art" fill="none" stroke="blue" stroke-width="6" font-size="40">
        <path id="line" d="M50 50h100v60z"/>
        <ellipse id="own" cx="220" cy="90" rx="40" ry="20" fill="yellow"/>
        <text id="label" x="50" y="200">Text</text>
      </g>
    </g>
  </svg>`)

  // Compare the saved drawing, without selection handles
  const render = () => page.evaluate(async () => {
    const image = new Image()
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(window.svgEditor.svgCanvas.getSvgString())
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 400
    canvas.height = 300
    canvas.getContext('2d').drawImage(image, 0, 0)
    return canvas.toDataURL()
  })
  const before = await render()

  await page.locator('#own').click()
  await page.locator('#tool_ungroup').click()
  await expect(page.locator('#art')).toHaveCount(0)
  await expect(page.locator('#line')).toHaveAttribute('stroke', 'blue')
  await expect(page.locator('#own')).toHaveAttribute('fill', 'yellow')
  expect(await render()).toBe(before)

  await page.locator('#tool_undo').click()
  await expect(page.locator('#art > #line')).toHaveCount(1)
  await expect(page.locator('#line')).not.toHaveAttribute('stroke')
  expect(await render()).toBe(before)
})

test('ungrouping keeps how text and edges are drawn', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <g class="layer"><title>Layer 1</title>
      <g id="group" direction="rtl" image-rendering="pixelated" shape-rendering="crispEdges" text-decoration="underline" writing-mode="vertical-rl">
        <text id="plain" x="100" y="80" font-size="20">Plain</text>
        <text id="lined" x="200" y="80" font-size="20" text-decoration="overline">Lined</text>
        <circle id="dot" cx="50" cy="50" r="20"/>
        <image id="picture" x="50" y="150" width="20" height="20" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E"/>
      </g>
    </g>
  </svg>`)
  await page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.selectOnly([document.getElementById('group')], true)
    svgCanvas.ungroupSelectedElement()
  })
  await expect(page.locator('#group')).toHaveCount(0)
  await expect(page.locator('#plain')).toHaveAttribute('direction', 'rtl')
  await expect(page.locator('#plain')).toHaveAttribute('writing-mode', 'vertical-rl')
  await expect(page.locator('#plain')).toHaveAttribute('text-decoration', 'underline')
  await expect(page.locator('#lined')).toHaveAttribute('text-decoration', 'underline overline')
  await expect(page.locator('#dot')).toHaveAttribute('shape-rendering', 'crispEdges')
  await expect(page.locator('#picture')).toHaveAttribute('image-rendering', 'pixelated')

  await page.locator('#tool_undo').click()
  await expect(page.locator('#group > #lined')).toHaveAttribute('text-decoration', 'overline')
  await expect(page.locator('#group > #plain')).not.toHaveAttribute('text-decoration')
})

test('ungrouping keeps paint inherited from a style sheet and child overrides', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <style>.art { fill: teal; stroke: navy; stroke-width: 4px } .art .spot { fill: gold } .fixed { fill: red }</style>
    <g class="layer" fill="purple"><title>Layer 1</title>
      <g id="drawing" class="art" fill="black">
        <rect id="base" x="10" y="10" width="100" height="60"/>
        <circle class="spot" cx="40" cy="40" r="10"/>
        <path class="fixed" d="M140 30h50v50z"/>
      </g>
    </g>
  </svg>`)
  const colors = () => page.locator('#base, .spot, .fixed').evaluateAll(shapes => shapes.map(shape => {
    const { fill, stroke, strokeWidth } = getComputedStyle(shape)
    return [fill, stroke, strokeWidth]
  }))
  const before = await colors()
  expect(before[0]).toEqual(['rgb(0, 128, 128)', 'rgb(0, 0, 128)', '4px'])
  await page.locator('#base').click({ position: { x: 70, y: 30 } })
  await page.locator('#tool_ungroup').click()
  await expect(page.locator('#drawing')).toHaveCount(0)
  expect(await colors()).toEqual(before)
  await expect(page.locator('.fixed')).not.toHaveAttribute('style', /fill:/)
  await page.locator('#tool_undo').click()
  await expect(page.locator('#drawing > #base')).not.toHaveAttribute('fill')
  expect(await colors()).toEqual(before)
  await page.locator('#tool_redo').click()
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  expect(await colors()).toEqual(before)
})

for (const wireframe of [false, true]) {
  test(`ungroup preserves competing fill and dashed strokes in ${wireframe ? 'wireframe' : 'normal'} view`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150">
      <style>.spot { fill: blue } .art { stroke: navy; stroke-dasharray: 5 3 } .art .spot { fill: gold }</style>
      <g class="layer"><title>Art</title>
        <g class="art" id="drawing"><rect id="tile" class="spot" width="60" height="40"/></g>
      </g>
    </svg>`)
    const paint = () => page.locator('#tile').evaluate(el => {
      const { fill, stroke, strokeDasharray } = getComputedStyle(el)
      return [fill, stroke, strokeDasharray]
    })
    const before = await paint()
    expect(before[0]).toBe('rgb(255, 215, 0)')
    await page.locator('#tile').click()
    if (wireframe) await page.locator('#workarea').evaluate(el => el.classList.add('wireframe'))
    await page.locator('#tool_ungroup').click()
    if (wireframe) {
      await expect(page.locator('#workarea')).toHaveClass(/wireframe/)
      await page.locator('#workarea').evaluate(el => el.classList.remove('wireframe'))
    }
    await expect(page.locator('#drawing')).toHaveCount(0)
    expect(await paint()).toEqual(before)
    await page.locator('#tool_undo').click()
    await expect(page.locator('#drawing > #tile')).not.toHaveAttribute('style')
    expect(await paint()).toEqual(before)
    await page.locator('#tool_redo').click()
    expect(await paint()).toEqual(before)
    await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
    expect(await paint()).toEqual(before)
  })
}

test('ungroup leaves a referenced child free to inherit each instance color', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="120">
    <style>.sign { fill: none }</style>
    <g class="layer"><title>Art</title>
      <g class="sign" id="sign">
        <rect id="tile" x="24" y="24" width="52" height="40"/>
        <circle id="dot" cx="120" cy="45" r="16" fill="orange"/>
      </g>
      <use href="#tile" x="200" fill="crimson"/>
    </g>
  </svg>`)
  const pixels = () => page.evaluate(async () => {
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(window.svgEditor.svgCanvas.getSvgString())
    await image.decode()
    const ctx = new OffscreenCanvas(360, 120).getContext('2d')
    ctx.drawImage(image, 0, 0)
    return [50, 250].map(x => Array.from(ctx.getImageData(x, 40, 1, 1).data))
  })
  const before = await pixels()
  expect(before[0][3]).toBe(0)
  expect(before[1]).toEqual([220, 20, 60, 255])
  await page.locator('#dot').click()
  await page.locator('#tool_ungroup').click()
  await expect(page.locator('#sign')).toHaveCount(0)
  expect(await pixels()).toEqual(before)
  await page.locator('#tool_undo').click()
  await expect(page.locator('#sign > #tile')).toHaveCount(1)
  expect(await pixels()).toEqual(before)
  await page.locator('#tool_redo').click()
  expect(await pixels()).toEqual(before)
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  expect(await pixels()).toEqual(before)
})

test('ungroup keeps a gradient and dashed outline over competing rules on reopen', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150">
    <defs><linearGradient id="ink"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs>
    <style>
      .face { fill: none; stroke: navy; stroke-width: 2px; stroke-dasharray: none }
      .sign .face { fill: url(#ink); stroke-width: 6px; stroke-dasharray: 5 3 }
    </style>
    <g class="layer"><title>Art</title>
      <g id="sign" class="sign"><rect id="face" class="face" x="20" y="20" width="100" height="80"/></g>
    </g>
  </svg>`)
  const face = page.locator('#face')
  const paint = () => face.evaluate(elem => {
    const { fill, strokeWidth, strokeDasharray } = getComputedStyle(elem)
    return [fill, strokeWidth, strokeDasharray]
  })
  const before = await paint()
  expect(before[0]).toContain('#ink')
  expect(before[1]).toBe('6px')
  expect(before[2]).not.toBe('none')
  await face.click()
  await page.locator('#tool_ungroup').click()
  await expect(page.locator('#sign')).toHaveCount(0)
  expect(await paint()).toEqual(before)
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  expect(await paint()).toEqual(before)
})
