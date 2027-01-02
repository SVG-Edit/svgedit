import { test, expect } from './fixtures.js'
import { clickDrawing, setSvgSource, visitAndApproveStorage } from './helpers.js'

test('a cloned group keeps its own instances after the original is deleted', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Layer 1</title>
      <circle id="outside" cx="20" cy="100" r="10"/>
      <g id="original">
        <rect id="tile" x="20" y="20" width="30" height="20" fill="red"/>
        <use href="#tile" x="60"/>
        <use href="#outside" x="120"/>
      </g>
    </g>
  </svg>`)
  await page.locator('#tile').click()
  await page.locator('#tool_clone').click()

  const copy = page.locator('#svgcontent .layer > g:not(#original)')
  const id = await copy.locator('rect').getAttribute('id')
  expect(id).not.toBe('tile')
  const check = async () => {
    await expect(copy.locator('use').first()).toHaveAttribute('href', `#${id}`)
    await expect(copy.locator('use').last()).toHaveAttribute('href', '#outside')
    expect(await copy.locator('use').first().evaluate(use => use.getBBox().width)).toBe(30)
  }
  await check()
  await expect(page.locator('#original use').first()).toHaveAttribute('href', '#tile')
  await page.locator('#tool_undo').click()
  await expect(copy).toHaveCount(0)
  await page.locator('#tool_redo').click()
  await check()

  const saved = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([canvas.getElement('original')], true)
    canvas.deleteSelectedElements()
    return canvas.getSvgString()
  })
  await visitAndApproveStorage(page)
  await setSvgSource(page, saved)
  await expect(page.locator('#original')).toHaveCount(0)
  await check()
})

test('the copy still paints just the clipped part of a gradient after reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120">
    <g class="layer"><title>Layer 1</title>
      <g id="original">
        <clipPath id="c"><rect x="20" y="20" width="20" height="60"/></clipPath>
        <rect x="20" y="20" width="80" height="60" fill="url(#paint)" clip-path="url(#c)"/>
        <defs><linearGradient id="paint"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs>
      </g>
    </g>
  </svg>`)
  await clickDrawing(page, 30, 50)
  await page.locator('#tool_clone').click()
  const saved = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([canvas.getElement('original')], true)
    canvas.deleteSelectedElements()
    return canvas.getSvgString()
  })
  await visitAndApproveStorage(page)
  await setSvgSource(page, saved)
  const width = await page.evaluate(async () => {
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(window.svgEditor.svgCanvas.getSvgString())
    await image.decode()
    const ctx = new OffscreenCanvas(200, 120).getContext('2d')
    ctx.drawImage(image, 0, 0)
    return ctx.getImageData(0, 60, 200, 1).data.filter((v, i) => i % 4 === 3 && v > 127).length
  })
  expect(width).toBe(20)
})

test('a cloned group keeps the gradient referenced by its own style sheet', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120">
    <g class="layer"><title>Layer 1</title>
      <g id="original">
        <style>#tile { fill: url(#paint) }</style>
        <rect id="tile" x="20" y="20" width="80" height="60"/>
        <defs><linearGradient id="paint"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs>
      </g>
    </g>
  </svg>`)
  await clickDrawing(page, 30, 50)
  await page.locator('#tool_clone').click()
  const copy = page.locator('#svgcontent .layer > g:not(#original)')
  const check = () => copy.evaluate(group => {
    const fill = getComputedStyle(group.querySelector('rect')).fill
    const gradient = group.querySelector('linearGradient')
    return fill.includes('#' + gradient.id + '"') || fill.includes('#' + gradient.id + ')')
  })
  expect(await check()).toBe(true)
  const saved = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([canvas.getElement('original')], true)
    canvas.deleteSelectedElements()
    return canvas.getSvgString()
  })
  await setSvgSource(page, saved)
  await expect(page.locator('#original')).toHaveCount(0)
  expect(await check()).toBe(true)
})

test('cloning a class-based paint rule leaves the original gradient in use after reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <g class="layer"><title>Art</title>
      <style>#paint stop { stop-color: red }</style>
      <g id="original">
        <style>.tile { fill: url(#paint) }</style>
        <rect class="tile" x="20" y="20" width="80" height="60"/>
        <defs><linearGradient id="paint"><stop stop-color="blue"/></linearGradient></defs>
      </g>
    </g>
  </svg>`)
  const original = page.locator('#original')
  const copy = page.locator('#svgcontent .layer > g:not(#original)')
  const usesOwnPaint = group => group.evaluate(g => {
    const fill = getComputedStyle(g.querySelector('rect')).fill
    const id = g.querySelector('linearGradient').id
    return fill.includes('#' + id + '"') || fill.includes('#' + id + ')')
  })
  const originalPixel = () => page.evaluate(async () => {
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(window.svgEditor.svgCanvas.getSvgString())
    await image.decode()
    const ctx = new OffscreenCanvas(400, 300).getContext('2d')
    ctx.drawImage(image, 0, 0)
    return Array.from(ctx.getImageData(22, 22, 1, 1).data)
  })
  await expect(original.locator('stop')).toHaveCSS('stop-color', 'rgb(255, 0, 0)')
  expect(await originalPixel()).toEqual([255, 0, 0, 255])
  await clickDrawing(page, 30, 50)
  await page.locator('#tool_clone').click()
  const check = async () => {
    expect(await usesOwnPaint(original)).toBe(true)
    expect(await usesOwnPaint(copy)).toBe(true)
    expect(await originalPixel()).toEqual([255, 0, 0, 255])
  }
  await check()
  for (let i = 0; i < 2; i++) {
    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    await setSvgSource(page, saved)
    await check()
  }
})

for (const selector of ['#tile', '.tile']) {
  test(`ungrouping a clone preserves paint from the copied ${selector} rule`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <g class="layer"><title>Art</title>
        <g id="original">
          <style>${selector} { fill: url(#paint) }</style>
          <rect class="tile" id="tile" x="20" y="20" width="80" height="60"/>
          <defs><linearGradient id="paint"><stop stop-color="red"/></linearGradient></defs>
        </g>
      </g>
    </svg>`)
    await clickDrawing(page, 30, 50)
    await page.locator('#tool_clone').click()
    const { id, gradient, saved } = await page.evaluate(() => {
      const canvas = window.svgEditor.svgCanvas
      const copy = document.querySelector('#svgcontent .layer > g:not(#original)')
      const id = copy.querySelector('rect').id
      const gradient = copy.querySelector('linearGradient').id
      canvas.selectOnly([copy], true)
      canvas.ungroupSelectedElement()
      return { id, gradient, saved: canvas.getSvgString() }
    })
    const check = async () => {
      await expect(page.locator('#svgcontent .layer > g:not(#original)')).toHaveCount(0)
      const fill = await page.locator('#' + id).evaluate(el => getComputedStyle(el).fill)
      expect(fill).toContain('#' + gradient)
    }
    await check()
    await setSvgSource(page, saved)
    await check()
  })
}

test('duplicating a layer keeps the embedded HTML after deleting the original and reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Original</title>
      <foreignObject x="10" y="20" width="260" height="150">
        <div xmlns="http://www.w3.org/1999/xhtml"><h2>Notes</h2><label for="flag">Done</label><input id="flag" type="checkbox"/></div>
      </foreignObject>
    </g>
  </svg>`)
  await page.evaluate(() => window.svgEditor.svgCanvas.cloneLayer('Copy'))
  const copy = page.locator('#svgcontent foreignObject').last()
  const check = async () => {
    const result = await copy.evaluate(note => {
      const control = note.querySelector('label')?.control
      return [note.querySelector('h2')?.textContent, control?.closest('foreignObject') === note]
    })
    expect(result).toEqual(['Notes', true])
  }
  await check()
  const saved = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setCurrentLayer('Original')
    canvas.deleteCurrentLayer()
    return canvas.getSvgString()
  })
  await setSvgSource(page, saved)
  await expect(page.locator('#svgcontent .layer > title')).toHaveText(['Copy'])
  await check()
})

test('duplicated radio groups stay independent after saving and reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Original</title>
      <foreignObject width="260" height="150">
        <div xmlns="http://www.w3.org/1999/xhtml">
          <input type="radio" name="choice" checked="checked"/><input type="radio" name="choice"/>
        </div>
      </foreignObject>
    </g>
  </svg>`)
  const radios = page.locator('#svgcontent foreignObject input')
  const checked = () => radios.evaluateAll(inputs => inputs.map(input => input.checked))
  await radios.nth(1).evaluate(input => { input.checked = true })
  await page.evaluate(() => window.svgEditor.svgCanvas.cloneLayer('Copy'))
  expect(await checked()).toEqual([false, true, false, true])
  await radios.nth(2).evaluate(input => { input.checked = true })
  expect(await checked()).toEqual([false, true, true, false])
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await setSvgSource(page, saved)
  expect(await checked()).toEqual([false, true, true, false])
})

test('links and their styles point into the duplicate after deleting the original layer', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Map</title>
      <style>#route a[href="#%73top"] > rect { fill: red }</style>
      <g id="route">
        <a href="#%73top"><rect width="30" height="20"/></a>
        <a href="#café"><rect x="40" width="30" height="20"/></a>
        <a href="map.svg#stop"><rect x="80" width="30" height="20"/></a>
      </g>
      <circle id="stop" cx="150" cy="20" r="10"/>
      <circle id="café" cx="200" cy="20" r="10"/>
    </g>
  </svg>`)
  const saved = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.cloneLayer('Copy')
    canvas.setCurrentLayer('Map')
    canvas.deleteCurrentLayer()
    return canvas.getSvgString()
  })
  await setSvgSource(page, saved)
  const layer = page.locator('#svgcontent .layer')
  await expect(layer).toHaveCount(1)
  const ids = await layer.locator('circle').evaluateAll(nodes => nodes.map(node => node.id))
  expect(ids).toHaveLength(2)
  const links = await layer.locator('a').evaluateAll(nodes => nodes.map(node => node.getAttribute('href')))
  expect(links).toEqual(['#' + ids[0], '#' + ids[1], 'map.svg#stop'])
  await expect(layer.locator('a rect').first()).toHaveCSS('fill', 'rgb(255, 0, 0)')
})

test('a copied layer still renders links to its other children after reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Original</title>
      <use href="#tile" x="80"/>
      <g><rect id="tile" width="40" height="20"/></g>
      <path id="curve" d="M10 60H200"/>
      <text><textPath href="#curve">Hello</textPath></text>
    </g>
  </svg>`)
  const saved = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.cloneLayer('Copy')
    canvas.setCurrentLayer('Original')
    canvas.deleteCurrentLayer()
    return canvas.getSvgString()
  })
  await visitAndApproveStorage(page)
  await setSvgSource(page, saved)
  const layer = page.locator('#svgcontent .layer')
  await expect(layer).toHaveCount(1)
  await expect(layer.locator('title')).toHaveText('Copy')
  const target = await layer.locator('path').getAttribute('id')
  await expect(layer.locator('textPath')).toHaveAttribute('href', '#' + target)
  expect(await layer.locator('use').evaluate(use => use.getBBox().width)).toBe(40)
})

test('a duplicate keeps its layer transform, opacity and inherited fill', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer" transform="translate(50 8)" opacity="0.4" fill="#cc0033">
      <title>Original</title><rect width="30" height="20"/>
    </g>
  </svg>`)
  const layers = page.locator('#svgcontent .layer')
  const original = await layers.locator('rect').boundingBox()
  expect(original).not.toBeNull()
  await page.evaluate(() => window.svgEditor.svgCanvas.cloneLayer('Copy'))
  await expect(layers).toHaveCount(2)
  await page.locator('#tool_undo').click()
  await expect(layers).toHaveCount(1)
  await page.locator('#tool_redo').click()
  await expect(layers).toHaveCount(2)
  const copy = layers.last()
  await expect(copy.locator('title')).toHaveText('Copy')
  await expect(copy).toHaveCSS('opacity', '0.4')
  await expect(copy.locator('rect')).toHaveCSS('fill', 'rgb(204, 0, 51)')
  expect(await copy.locator('rect').boundingBox()).toEqual(original)
})
