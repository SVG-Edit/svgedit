import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('pasted artwork keeps its own title and description after the original is deleted', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <g class="layer"><title>Art</title>
      <g id="icon" role="img" aria-labelledby="__proto__" aria-describedby="description">
        <title id="__proto__">Bus stop</title><desc id="description">Routes 3 and 7</desc>
        <rect width="40" height="40"/>
      </g>
    </g>
  </svg>`)
  await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    const original = document.getElementById('icon')
    canvas.selectOnly([original])
    canvas.copySelectedElements()
    await canvas.pasteElements('in_place')
    canvas.selectOnly([original])
    canvas.deleteSelectedElements()
    const saved = canvas.getSvgString()
    canvas.clear()
    if (!canvas.setSvgString(saved)) throw new Error('Failed to reopen pasted artwork')
  })
  const copy = page.locator('#svgcontent g[role="img"]')
  await expect(copy).toHaveCount(1)
  expect(await copy.getAttribute('aria-labelledby')).toBe(await copy.locator('title').getAttribute('id'))
  expect(await copy.getAttribute('aria-describedby')).toBe(await copy.locator('desc').getAttribute('id'))
  await expect(copy).toHaveAccessibleName('Bus stop')
  await expect(copy).toHaveAccessibleDescription('Routes 3 and 7')
})

test('a cloned icon refers to the title in its own group', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <g class="layer"><title>Art</title>
      <g id="icon" role="img" aria-labelledby="caption">
        <title id="caption">Bus stop</title><rect width="40" height="40"/>
      </g>
    </g>
  </svg>`)
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const icon = document.getElementById('icon')
    canvas.selectOnly([icon])
    canvas.cloneSelectedElements(30, 10)
    canvas.selectOnly([icon])
    canvas.deleteSelectedElements()
  })
  const copy = page.locator('#svgcontent g[role="img"]')
  expect(await copy.getAttribute('aria-labelledby')).toBe(await copy.locator('title').getAttribute('id'))
  await expect(copy).toHaveAccessibleName('Bus stop')
})

test('a paste into a new drawing keeps external labels separate from existing IDs', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <g class="layer"><title>Art</title>
      <text id="caption" x="20" y="90">Bus stop</text>
      <rect id="icon" width="40" height="40" role="img" aria-labelledby="caption"/>
    </g>
  </svg>`)
  await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([document.getElementById('icon')])
    canvas.copySelectedElements()
    canvas.clear()
    canvas.setSvgString('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><text id="caption" x="10" y="90">Train</text></svg>')
    await canvas.pasteElements('in_place')
  })
  await expect(page.locator('#svgcontent #caption')).toHaveText('Train')
  const icon = page.locator('#svgcontent rect[role="img"]')
  await expect(icon).toHaveAccessibleName('Bus stop')
  expect(await icon.getAttribute('aria-labelledby')).not.toBe('caption')
})

test('a duplicated layer keeps sibling labels and descriptions after reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <g class="layer"><title>Art</title>
      <rect width="40" height="40" role="img" aria-labelledby="caption" aria-describedby="route"/>
      <text id="caption" x="10" y="90">Bus stop</text>
      <text id="route" x="10" y="120">Route 7</text>
    </g>
  </svg>`)
  const saved = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.cloneLayer('Copy')
    canvas.setCurrentLayer('Art')
    canvas.deleteCurrentLayer()
    return canvas.getSvgString()
  })
  await setSvgSource(page, saved)
  const icon = page.locator('#svgcontent rect[role="img"]')
  await expect(icon).toHaveAccessibleName('Bus stop')
  await expect(icon).toHaveAccessibleDescription('Route 7')
})

for (const action of ['delete', 'cut', 'delete layer']) {
  test(`${action} removes references to deleted labels and Undo restores them`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="300" aria-labelledby="map key">
      <title id="map">Transit map</title>
      <g class="layer"><title>Icons</title>
        <rect id="sign" role="img" aria-labelledby="key" aria-describedby="detail detail2" width="40" height="40"/>
        <text id="detail2" x="80" y="60">Stop 3</text>
      </g>
      <g class="layer"><title>Labels</title>
        <g id="legend"><text id="key" x="80" y="120">Station</text></g>
        <text id="detail" x="80" y="180">South</text>
      </g>
    </svg>`)
    const read = () => page.evaluate(() => {
      const svg = window.svgEditor.svgCanvas.getSvgContent()
      const sign = svg.querySelector('#sign')
      return [svg.getAttribute('aria-labelledby'), sign.getAttribute('aria-labelledby'), sign.getAttribute('aria-describedby')]
    })
    const before = ['map key', 'key', 'detail detail2']
    const after = ['map', null, 'detail2']
    expect(await read()).toEqual(before)
    await page.evaluate(action => {
      const canvas = window.svgEditor.svgCanvas
      canvas.setCurrentLayer('Labels')
      if (action === 'delete layer') return canvas.deleteCurrentLayer()
      canvas.selectOnly(['legend', 'detail'].map(id => document.getElementById(id)))
      if (action === 'cut') canvas.cutSelectedElements()
      else canvas.deleteSelectedElements()
    }, action)
    await expect(page.locator('#key, #detail')).toHaveCount(0)
    expect(await read()).toEqual(after)
    await page.locator('#tool_undo').click()
    await expect(page.locator('#key, #detail')).toHaveCount(2)
    expect(await read()).toEqual(before)
    await page.locator('#tool_redo').click()
    await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
    expect(await read()).toEqual(after)
  })
}

for (const method of ['clone', 'paste']) {
  test(`${method} keeps a non-breaking space inside a label ID`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
      <g class="layer"><title>Art</title>
        <g id="icon" role="img" aria-labelledby="bus&#160;stop route">
          <title id="bus&#160;stop">Bus stop</title><desc id="route">42</desc>
          <rect width="40" height="40"/>
        </g>
      </g>
    </svg>`)
    await page.evaluate(async method => {
      const canvas = window.svgEditor.svgCanvas
      const original = document.getElementById('icon')
      canvas.selectOnly([original])
      if (method === 'clone') canvas.cloneSelectedElements(30, 10)
      else {
        canvas.copySelectedElements()
        await canvas.pasteElements('in_place')
      }
    }, method)

    const source = page.locator('#svgcontent #icon')
    const copy = page.locator('#svgcontent g[role="img"]:not(#icon)')
    const readIds = locator => locator.locator('title, desc').evaluateAll(parts => parts.map(part => part.id))
    const sourceIds = await readIds(source)
    const copyIds = await readIds(copy)
    expect(sourceIds).toHaveLength(2)
    expect(copyIds).toHaveLength(2)
    expect(new Set([...sourceIds, ...copyIds]).size).toBe(4)
    await expect(copy).toHaveAttribute('aria-labelledby', copyIds.join(' '))

    await page.evaluate(() => {
      const canvas = window.svgEditor.svgCanvas
      canvas.selectOnly([document.getElementById('icon')])
      canvas.deleteSelectedElements()
    })
    await expect(source).toHaveCount(0)
    expect(await readIds(copy)).toEqual(copyIds)
    await expect(copy).toHaveAttribute('aria-labelledby', copyIds.join(' '))
  })
}
