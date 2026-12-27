import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('linked clone stays clickable and inherits its paint', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Layer 1</title>
      <rect x="20" y="20" width="60" height="60" fill="blue"/>
      <a href="drawing.svg" fill="red"><rect x="20" y="20" width="60" height="60"/></a>
    </g>
  </svg>`)
  await page.evaluate(() => window.svgEditor.svgCanvas.selectAllInCurrentLayer())
  await page.locator('#tool_clone_multi').click()
  const state = () => page.locator('#svgcontent .layer rect').evaluateAll(rects =>
    rects.map(rect => [rect.closest('a')?.getAttribute('href') || '', getComputedStyle(rect).fill]))
  const original = [['', 'rgb(0, 0, 255)'], ['drawing.svg', 'rgb(255, 0, 0)']]
  expect(await state()).toEqual([...original, ...original])
  await page.locator('#tool_undo').click()
  expect(await state()).toEqual(original)
  await page.locator('#tool_redo').click()
  expect(await state()).toEqual([...original, ...original])
})

test('cloning inside a link does not nest a second link', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <a id="link" href="drawing.svg"><rect id="box" width="40" height="40"/></a>
  </svg>`)
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setContext('link')
    canvas.selectOnly([document.getElementById('box')])
    canvas.cloneSelectedElements(10, 10)
  })
  await expect(page.locator('#link > rect')).toHaveCount(2)
  await expect(page.locator('#link a')).toHaveCount(0)
})

test('a transformed link moves by the requested distance and keeps ID-based paint', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <style>#link { fill: red; stroke: navy }</style>
    <g class="layer"><title>Layer 1</title>
      <a id="link" href="drawing.svg" transform="scale(2)"><rect id="box" x="20" y="20" width="40" height="40"/></a>
    </g>
  </svg>`)
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const box = document.getElementById('box')
    const link = box.parentNode
    const before = box.getBoundingClientRect()
    canvas.selectOnly([box])
    canvas.cloneSelectedElements(20, 10)
    const copy = link.nextElementSibling.querySelector('rect')
    const after = copy.getBoundingClientRect()
    return [after.x - before.x, after.y - before.y, getComputedStyle(copy).fill, getComputedStyle(copy).stroke]
  })
  expect(result).toEqual([20, 10, 'rgb(255, 0, 0)', 'rgb(0, 0, 128)'])
})

test('formatting whitespace around the selected shape keeps its link', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <a id="link" href="drawing.svg"><rect id="box" width="40" height="40"/></a>
  </svg>`)
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    document.getElementById('link').prepend('\n  ')
    canvas.selectOnly([document.getElementById('box')])
    canvas.cloneSelectedElements(10, 10)
  })
  await expect(page.locator('#svgcontent a[href="drawing.svg"] > rect')).toHaveCount(2)
})

test('cloning preserves paint applied directly to a link child after reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <style>#link > rect { fill: red; stroke: navy }</style>
    <g class="layer"><title>Art</title>
      <rect width="40" height="20" fill="blue"/>
      <a id="link" href="drawing.svg"><title>Open the map</title><rect width="40" height="20"/><desc>Local map</desc></a>
    </g>
  </svg>`)
  const saved = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectAllInCurrentLayer()
    canvas.cloneSelectedElements(20, 10)
    canvas.undoMgr.undo()
    canvas.undoMgr.redo()
    return canvas.getSvgString()
  })
  await setSvgSource(page, saved)
  const linked = page.locator('#svgcontent a > rect')
  await expect(linked).toHaveCount(2)
  await expect(page.locator('#svgcontent a > title').last()).toHaveText('Open the map')
  await expect(page.locator('#svgcontent a > desc').last()).toHaveText('Local map')
  await expect(linked.last()).toHaveCSS('fill', 'rgb(255, 0, 0)')
  await expect(linked.last()).toHaveCSS('stroke', 'rgb(0, 0, 128)')
})
