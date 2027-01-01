import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const sample = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
  <g class="layer"><title>Artwork</title>
    <rect id="back" x="20" y="20" width="60" height="60" fill="blue"/>
    <a id="link" href="drawing.svg" fill="red"><rect id="box" x="20" y="20" width="60" height="60"/></a>
  </g>
</svg>`

test('paste retains a selected link, its paint and its stacking order', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, sample)
  await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([document.getElementById('back'), document.getElementById('box')])
    canvas.copySelectedElements()
    await canvas.pasteElements('in_place')
  })
  const state = () => page.locator('#svgcontent .layer rect').evaluateAll(rects =>
    rects.map(rect => [rect.closest('a')?.getAttribute('href') || '', getComputedStyle(rect).fill]))
  const original = [['', 'rgb(0, 0, 255)'], ['drawing.svg', 'rgb(255, 0, 0)']]
  expect(await state()).toEqual([...original, ...original])
  await page.locator('#tool_undo').click()
  expect(await state()).toEqual(original)
  await page.locator('#tool_redo').click()
  expect(await state()).toEqual([...original, ...original])
})

test('copying from inside a link copies just the selected child', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, sample)
  await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setContext('link')
    canvas.selectOnly([document.getElementById('box')])
    canvas.copySelectedElements()
    await canvas.pasteElements('in_place')
  })
  await expect(page.locator('#svgcontent a')).toHaveCount(1)
  await expect(page.locator('#link > rect')).toHaveCount(2)
})

test('cut and paste restore the linked shape in a single paste step', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, sample)
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([document.getElementById('box')])
    canvas.cutSelectedElements()
  })
  const link = page.locator('#svgcontent a[href="drawing.svg"] > rect')
  await expect(link).toHaveCount(0)
  await page.evaluate(() => window.svgEditor.svgCanvas.pasteElements('in_place'))
  await expect(link).toHaveCSS('fill', 'rgb(255, 0, 0)')
  await page.locator('#tool_undo').click()
  await expect(link).toHaveCount(0)
  await page.locator('#tool_undo').click()
  await expect(link).toHaveCount(1)
})

test('cutting within a link leaves the editing context attached for paste', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, sample)
  await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setContext('link')
    canvas.selectOnly([document.getElementById('box')])
    canvas.cutSelectedElements()
    await canvas.pasteElements('in_place')
  })
  await expect(page.locator('#link > rect')).toHaveCSS('fill', 'rgb(255, 0, 0)')
  await expect(page.locator('#link a')).toHaveCount(0)
})

test('cut removes the formatted anchor once and navigation does not import a hidden copy', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, sample)
  const dependencies = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const link = document.getElementById('link')
    link.prepend('\n  ')
    link.setAttribute('href', '#back')
    canvas.selectOnly([document.getElementById('box')])
    canvas.cutSelectedElements()
    return JSON.parse(sessionStorage.getItem(canvas.getClipboardID())).dependencies
  })
  expect(dependencies).toEqual([])
  await expect(page.locator('#svgcontent a')).toHaveCount(0)
  await page.evaluate(() => window.svgEditor.svgCanvas.pasteElements('in_place'))
  await expect(page.locator('#svgcontent a[href="#back"] > rect')).toHaveCount(1)
  await expect(page.locator('#svgcontent a')).toHaveCount(1)
})

test('pasted links follow copied destinations with encoded IDs after reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Art</title>
      <g id="route">
        <style>#route a[href="#%73top"] > rect { fill: red }</style>
        <a href="#%73top"><rect width="20" height="20"/></a>
        <a href="#caf%C3%A9"><rect width="20" height="20"/></a>
        <a href="#%6Fther"><rect width="20" height="20"/></a>
        <a href="#%FF"><rect width="20" height="20"/></a>
        <circle id="stop" cx="90" cy="20" r="10"/>
        <circle id="café" cx="150" cy="20" r="10"/>
      </g>
      <text id="other" x="20" y="90">Other</text>
    </g>
  </svg>`)
  const saved = await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    const original = document.getElementById('route')
    canvas.selectOnly([original])
    canvas.copySelectedElements()
    await canvas.pasteElements('in_place')
    canvas.selectOnly([original])
    canvas.deleteSelectedElements()
    return canvas.getSvgString()
  })
  await setSvgSource(page, saved)
  const links = await page.locator('#svgcontent a').evaluateAll(nodes => nodes.map(node => node.getAttribute('href')))
  const targets = await page.locator('#svgcontent circle').evaluateAll(nodes => nodes.map(node => '#' + node.id))
  await expect(page.locator('#svgcontent a > rect').first()).toHaveCSS('fill', 'rgb(255, 0, 0)')
  expect(targets).toHaveLength(2)
  expect(links).toEqual([...targets, '#%6Fther', '#%FF'])
})

test('copying one child of a grouped link keeps its paint and skips unselected siblings', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Art</title>
      <g id="outer" fill="red" style="stroke: navy">
        <a href="map.svg"><g transform="translate(20 0)">
          <rect id="piece" width="40" height="40"/>
          <circle cx="90" cy="90" r="10"/>
        </g><path d="M50 50h20"/></a>
      </g>
    </g>
  </svg>`)
  const saved = await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([document.getElementById('piece')])
    canvas.copySelectedElements()
    await canvas.pasteElements('in_place')
    document.getElementById('outer').remove()
    return canvas.getSvgString()
  })
  await setSvgSource(page, saved)
  const rect = page.locator('#svgcontent a[href="map.svg"] > g > rect')
  await expect(rect).toHaveCSS('fill', 'rgb(255, 0, 0)')
  await expect(rect).toHaveCSS('stroke', 'rgb(0, 0, 128)')
  await expect(page.locator('#svgcontent circle, #svgcontent path')).toHaveCount(0)
})

test('a copied link owns its internal target even when another drawing has the same ID', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="160">
    <a id="map" href="map.svg"><rect id="tile" width="40" height="40"/><use href="#tile" x="70"/></a>
    <use id="external" href="#tile" x="140"/>
  </svg>`)
  const data = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const copy = id => {
      canvas.selectOnly([document.getElementById(id)])
      canvas.copySelectedElements()
      return JSON.parse(canvas.getClipboardData())
    }
    return [copy('external'), copy('map')]
  })
  expect(data[0].dependencies.map(el => el.attr.id)).toContain('tile')
  expect(data[1].dependencies).toEqual([])
  await setSvgSource(page, '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="160"><circle id="tile" r="10"/></svg>')
  await page.evaluate(async payload => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setClipboardData(JSON.stringify(payload))
    await canvas.pasteElements('in_place')
  }, data[1])
  const target = await page.locator('#svgcontent a rect').getAttribute('id')
  expect(target).not.toBe('tile')
  await expect(page.locator('#svgcontent a use')).toHaveAttribute('href', '#' + target)
  await expect(page.locator('#svgcontent circle#tile')).toHaveCount(1)
})
