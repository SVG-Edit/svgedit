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
