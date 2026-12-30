import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('ungroup keeps copies of the group itself visible', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="440" height="240">
    <g class="layer"><title>Layer 1</title>
      <g id="badge" fill="teal" aria-labelledby="caption" aria-describedby="detail" transform="translate(15 10) scale(1.5)">
        <title id="caption">Station</title><desc id="detail">Entrance</desc>
        <rect id="tile" width="20" height="20"/>
        <use href="#tile" x="25"/>
      </g>
      <use id="first" href="#badge" x="100"/>
      <use id="second" href="#%62adge" x="200" y="40"/>
    </g>
  </svg>`)
  const boxes = () => page.locator('#first, #second').evaluateAll(copies => copies.map(copy => {
    const { x, y, width, height } = copy.getBoundingClientRect()
    return [x, y, width, height]
  }))
  const before = await boxes()
  expect(before).toHaveLength(2)
  for (const box of before) expect(box[2]).toBeGreaterThan(50)
  const check = async () => {
    await expect(page.locator('#svgcontent .layer > #tile')).toHaveCount(1)
    await expect(page.locator('#svgcontent #tile')).toHaveCount(1)
    const labels = await page.locator('#svgcontent defs > #badge').evaluate(group =>
      ['aria-labelledby', 'aria-describedby'].map(name => {
        const target = document.getElementById(group.getAttribute(name))
        return group.contains(target) && target.textContent
      }))
    expect(labels).toEqual(['Station', 'Entrance'])
    expect(await boxes()).toEqual(before)
  }
  await page.locator('#tile').click()
  await page.locator('#tool_ungroup').click()
  await check()
  await page.locator('#tool_undo').click()
  await expect(page.locator('#svgcontent .layer > #badge > #tile')).toHaveCount(1)
  await expect(page.locator('#svgcontent #badge')).toHaveCount(1)
  expect(await boxes()).toEqual(before)
  await page.locator('#tool_redo').click()
  await check()
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await check()
})

for (const [name, rule, paint] of [
  ['a shape ID', '#tile { fill: teal }', ''],
  ['a rule on the original layer', '.layer > #badge { fill: teal }', ''],
  ['the instance fill', '', 'fill="purple"']
]) {
  test(`ungrouping keeps the paint of a copy set by ${name}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="100">
      <style>${rule}</style>
      <g class="layer"><title>Layer 1</title>
        <g id="badge"><rect id="tile" x="10" y="10" width="40" height="40"/></g>
        <use id="copy" href="#badge" x="100" ${paint}/>
      </g>
    </svg>`)
    const color = () => page.evaluate(async () => {
      const { svgCanvas } = window.svgEditor
      const image = new Image()
      image.src = 'data:image/svg+xml,' + encodeURIComponent(svgCanvas.getSvgString())
      await image.decode()
      const ctx = new OffscreenCanvas(240, 100).getContext('2d')
      ctx.drawImage(image, 0, 0)
      return Array.from(ctx.getImageData(130, 30, 1, 1).data)
    })
    const before = await color()
    expect(before[3]).toBe(255)
    await page.locator('#tile').click()
    await page.locator('#tool_ungroup').click()
    expect(await color()).toEqual(before)
    await page.locator('#tool_undo').click()
    await expect(page.locator('#svgcontent .layer > #badge')).toHaveCount(1)
    expect(await color()).toEqual(before)
    await page.locator('#tool_redo').click()
    expect(await color()).toEqual(before)
  })
}

test('a UTF-8 reference supplied by the canvas API keeps its target', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="100">
    <g class="layer"><title>Layer 1</title>
      <g id="café"><rect id="tile" x="10" y="10" width="40" height="40"/></g>
      <use id="copy" href="#café" x="100"/>
    </g>
  </svg>`)
  await page.locator('#copy').evaluate(copy => window.svgEditor.svgCanvas.setHref(copy, '#caf%C3%A9'))
  await page.locator('#tile').click()
  await page.locator('#tool_ungroup').click()
  await expect(page.locator('#svgcontent .layer > #tile')).toHaveCount(1)
  await expect(page.locator('#svgcontent defs #café')).toHaveCount(1)
})

test('an external copy stays visible when ungrouping a group inside a hyperlink', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="100">
    <g class="layer"><title>Layer 1</title>
      <a href="https://example.com"><g id="badge"><rect id="tile" x="10" y="10" width="40" height="40"/></g></a>
      <use id="copy" href="#badge" x="100"/>
    </g>
  </svg>`)
  const copy = page.locator('#copy')
  const box = await copy.boundingBox()
  expect(box.width).toBeGreaterThan(0)
  await page.locator('#tile').click()
  await page.locator('#tool_ungroup').click()
  expect(await copy.boundingBox()).toEqual(box)
  await page.locator('#tool_undo').click()
  await expect(page.locator('#svgcontent a > #badge')).toHaveCount(1)
  expect(await copy.boundingBox()).toEqual(box)
})

test('ungroup keeps selectors for encoded links in the copied group', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="150">
    <style>use.detail { fill: none } use[href="#%74ile"] { fill: orange }</style>
    <g class="layer"><title>Layer 1</title>
      <g id="badge">
        <rect id="tile" x="24" y="24" width="52" height="40"/>
        <use class="detail" href="#%74ile" x="68"/>
      </g>
      <use href="#badge" x="200"/>
    </g>
  </svg>`)
  const colors = () => page.locator('#svgcontent use.detail').evaluateAll(nodes =>
    nodes.map(node => getComputedStyle(node).fill))
  const orange = 'rgb(255, 165, 0)'
  expect(await colors()).toEqual([orange])
  await page.locator('#tile').click()
  await page.locator('#tool_ungroup').click()
  expect(await colors()).toEqual([orange, orange])
  await page.locator('#tool_undo').click()
  expect(await colors()).toEqual([orange])
  await page.locator('#tool_redo').click()
  expect(await colors()).toEqual([orange, orange])
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  expect(await colors()).toEqual([orange, orange])
})

test('layer paint survives on the definition and editable shape without overriding the instance', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="100">
    <style>.layer > #badge { fill: teal; stroke: blue }</style>
    <g class="layer"><title>Art</title>
      <g id="badge"><rect id="tile" x="10" y="10" width="40" height="40"/></g>
      <use href="#badge" x="100" fill="purple"/>
    </g>
  </svg>`)
  const check = async () => {
    for (const id of ['#badge', '#tile']) {
      await expect(page.locator(id)).toHaveCSS('fill', 'rgb(0, 128, 128)')
      await expect(page.locator(id)).toHaveCSS('stroke', 'rgb(0, 0, 255)')
    }
    const pixels = await page.evaluate(async () => {
      const image = new Image()
      image.src = 'data:image/svg+xml,' + encodeURIComponent(window.svgEditor.svgCanvas.getSvgString())
      await image.decode()
      const ctx = new OffscreenCanvas(240, 100).getContext('2d')
      ctx.drawImage(image, 0, 0)
      return [30, 130].map(x => Array.from(ctx.getImageData(x, 30, 1, 1).data))
    })
    expect(pixels).toEqual([[0, 128, 128, 255], [128, 0, 128, 255]])
  }
  await check()
  await page.locator('#tile').click()
  await page.locator('#tool_ungroup').click()
  await expect(page.locator('defs #badge')).toHaveCount(1)
  await check()
  await page.locator('#tool_undo').click()
  await expect(page.locator('.layer > #badge > #tile')).toHaveCount(1)
  await check()
  await page.locator('#tool_redo').click()
  await check()
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await check()
})
