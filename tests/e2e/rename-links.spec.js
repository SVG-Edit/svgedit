import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('a renamed local destination stays linked through history and reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Artwork</title>
      <rect id="stop" x="20" y="20" width="40" height="40"/>
      <a id="jump" href="#stop"><circle cx="120" cy="40" r="15"/></a>
      <a id="encodedJump" href="#%73top"><circle cx="190" cy="40" r="15"/></a>
      <a id="elsewhere" href="map.svg#stop"><circle cx="250" cy="40" r="15"/></a>
    </g>
  </svg>`)
  const links = () => page.locator('#svgcontent a').evaluateAll(links => links.map(el => el.getAttribute('href')))
  const before = ['#stop', '#%73top', 'map.svg#stop']
  const after = ['#station', '#station', 'map.svg#stop']
  expect(await links()).toEqual(before)
  await page.locator('#stop').click()
  const input = page.locator('#elem_id input')
  await input.fill('station')
  await input.press('Enter')
  expect(await links()).toEqual(after)
  await page.locator('#tool_undo').click()
  expect(await links()).toEqual(before)
  await page.locator('#tool_redo').click()
  expect(await links()).toEqual(after)
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await visitAndApproveStorage(page)
  await setSvgSource(page, saved)
  expect(await links()).toEqual(after)
})

test('renaming handles UTF-8 fragments and preserves the XLink namespace on undo', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Art</title>
      <rect id="café" x="20" y="20" width="40" height="40"/>
      <a id="jump" href="#caf%C3%A9"><circle cx="120" cy="40" r="15"/></a>
      <a id="legacy"><circle cx="190" cy="40" r="15"/></a>
    </g>
  </svg>`)
  const state = () => page.evaluate(() => {
    const legacy = document.getElementById('legacy')
    return [document.getElementById('jump').getAttribute('href'), legacy.getAttribute('href'),
      legacy.getAttributeNS('http://www.w3.org/1999/xlink', 'href')]
  })
  await page.evaluate(() => {
    document.getElementById('legacy').setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', '#café')
    window.svgEditor.svgCanvas.changeSelectedAttribute('id', 'shop', [document.getElementById('café')])
  })
  expect(await state()).toEqual(['#shop', '#shop', '#shop'])
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
  expect(await state()).toEqual(['#caf%C3%A9', null, '#café'])
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
  expect(await state()).toEqual(['#shop', '#shop', '#shop'])
})

test('a literal destination keeps an ambiguous ASCII fragment unchanged', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <circle id="stop" cx="20" cy="20" r="10"/>
    <path id="%73top" d="M60 20H90"/>
    <a href="#%73top"><rect width="20" height="20"/></a>
  </svg>`)
  const saved = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.changeSelectedAttribute('id', 'station', [document.getElementById('stop')])
    return canvas.getSvgString()
  })
  await setSvgSource(page, saved)
  await expect(page.locator('#svgcontent circle')).toHaveAttribute('id', 'station')
  await expect(page.locator('#svgcontent path')).toHaveAttribute('id', '%73top')
  await expect(page.locator('#svgcontent a')).toHaveAttribute('href', '#%73top')
})

test('a shape keeps its ID styles through rename, undo, redo and reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200">
    <style>#stop { fill: red } [id="stop"] { stroke: navy } [id=stop] { stroke-width: 4px }</style>
    <rect id="stop" x="20" y="20" width="40" height="40"/>
  </svg>`)
  const rect = page.locator('#svgcontent rect')
  const check = async id => {
    await expect(rect).toHaveAttribute('id', id)
    await expect(rect).toHaveCSS('fill', 'rgb(255, 0, 0)')
    await expect(rect).toHaveCSS('stroke', 'rgb(0, 0, 128)')
    await expect(rect).toHaveCSS('stroke-width', '4px')
  }
  await check('stop')
  await rect.click()
  const input = page.locator('#elem_id input')
  await input.fill('station.1')
  await input.press('Enter')
  await check('station.1')
  await page.locator('#tool_undo').click()
  await check('stop')
  await page.locator('#tool_redo').click()
  await check('station.1')
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await check('station.1')
})

test('exact link selectors follow a renamed target through undo and reopen', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200">
    <style>a[href="#stop"] > rect { fill: red } a[href="#%73top"] > rect { fill: navy }</style>
    <circle id="stop" cx="120" cy="20" r="10"/>
    <a href="#stop"><rect width="20" height="20"/></a>
  </svg>`)
  const rename = () => page.evaluate(() => {
    window.svgEditor.svgCanvas.changeSelectedAttribute('id', 'station', [document.getElementById('stop')])
  })
  const rect = page.locator('#svgcontent a rect')
  await rename()
  await expect(rect).toHaveCSS('fill', 'rgb(255, 0, 0)')
  await expect(page.locator('#svgcontent a')).toHaveAttribute('href', '#station')
  await page.locator('#tool_undo').click()
  await expect(rect).toHaveCSS('fill', 'rgb(255, 0, 0)')
  await expect(page.locator('#svgcontent a')).toHaveAttribute('href', '#stop')
  await page.locator('#tool_redo').click()
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await expect(rect).toHaveCSS('fill', 'rgb(255, 0, 0)')
  await expect(page.locator('#svgcontent a')).toHaveAttribute('href', '#station')
})

test('quotes and backslashes survive two renames and reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200">
    <style>a[href="#stop"] > rect { fill: red } a[href='#stop'] > rect { stroke: navy }</style>
    <circle id="stop" cx="120" cy="20" r="10"/>
    <a href="#stop"><rect width="20" height="20"/></a>
  </svg>`)
  const rect = page.locator('#svgcontent a rect')
  for (const id of ['a"\'\\b', 'station']) {
    const svg = await page.evaluate(id => {
      const canvas = window.svgEditor.svgCanvas
      canvas.changeSelectedAttribute('id', id, [document.querySelector('#svgcontent circle')])
      return canvas.getSvgString()
    }, id)
    await expect(rect).toHaveCSS('fill', 'rgb(255, 0, 0)')
    await setSvgSource(page, svg)
    await expect(page.locator('#svgcontent a')).toHaveAttribute('href', '#' + id)
    await expect(rect).toHaveCSS('stroke', 'rgb(0, 0, 128)')
    await expect(rect).toHaveCSS('fill', 'rgb(255, 0, 0)')
  }
})
