import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('undo and redo restore the two states of an ungrouped symbol instance', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <defs>
      <symbol id="tile" viewBox="0 0 80 60" width="80" height="60">
        <rect width="80" height="60" fill="blue"/>
      </symbol>
    </defs>
    <use id="instance" href="#tile" x="100" y="80"/>
  </svg>`)

  const instance = page.locator('#instance')
  const symbol = page.locator('#tile')
  const artwork = page.locator('#svgcontent .layer > rect')

  await instance.click()
  await page.locator('#tool_unlink_use').click()
  await expect(instance).toHaveCount(0)
  await expect(symbol).toHaveCount(0)
  await expect(artwork).toHaveCount(1)

  await page.locator('#tool_undo').click()
  await expect(instance).toBeVisible()
  await expect(symbol).toHaveCount(1)
  await expect(artwork).toHaveCount(0)

  await page.locator('#tool_redo').click()
  await expect(instance).toHaveCount(0)
  await expect(symbol).toHaveCount(0)
  await expect(artwork).toHaveCount(1)
})

test('unlink keeps shared gradient paint when a reflection is baked into a differently sized shape', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="240"><g class="layer"><title>Layer 1</title></g></svg>')
  await page.locator('#main_button').click()
  const chooseFile = page.waitForEvent('filechooser')
  await page.locator('#tool_import').click()
  await (await chooseFile).setFiles({
    name: 'shared-gradient.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40">
      <defs><linearGradient id="fade" gradientUnits="userSpaceOnUse" gradientTransform="translate(5 2)" x1="0" y1="0" x2="100" y2="10">
        <stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/>
      </linearGradient><linearGradient id="accent" href="#fade" gradientUnits="objectBoundingBox" gradientTransform="translate(0)" x1="0" y1="0" x2="1" y2="0"/></defs>
      <line x1="5" x2="5" y1="0" y2="15" stroke="url(#fade)"/>
      <rect width="100" height="20" fill="url(#fade)"/>
      <rect x="40" y="20" width="60" height="20" transform="matrix(-1 0 0 1 140 0)" fill="url(#fade)"/>
      <circle cx="20" cy="30" r="8" fill="url(#accent)"/>
    </svg>`)
  })

  const instance = page.locator('#svgcontent .layer > use')
  await expect(instance).toBeVisible()
  // Sample the saved artwork, not the editor's temporary selection handles.
  const sample = () => page.evaluate(async () => {
    const image = new Image()
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(window.svgEditor.svgCanvas.getSvgString())
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 400
    canvas.height = 240
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, 0, 0)
    return [[200, 110], [200, 130], [176, 128]].map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data))
  })
  const before = await sample()
  const expectSamePaint = async () => {
    const after = await sample()
    for (const [i, pixel] of before.entries()) {
      for (const [j, channel] of pixel.entries()) {
        // Allow for rounding when the scaled geometry is serialized.
        expect(Math.abs(after[i][j] - channel)).toBeLessThanOrEqual(2)
      }
    }
  }
  expect(before[2][3]).toBe(255)
  expect(before[0][0]).toBeGreaterThan(90)
  expect(before[0][1]).toBe(0)
  expect(before[0][2]).toBeGreaterThan(90)
  expect(before[0][3]).toBe(255)

  await instance.click({ position: { x: 10, y: 5 } })
  await page.locator('#tool_unlink_use').click()
  await expect(instance).toHaveCount(0)
  await expect(page.locator('#svgcontent .layer > rect')).toHaveCount(2)
  await expectSamePaint()

  await page.locator('#tool_undo').click()
  await expect(instance).toBeVisible()
  await expectSamePaint()
  await page.locator('#tool_redo').click()
  await expect(instance).toHaveCount(0)
  await expectSamePaint()

  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await expectSamePaint()
})

test('converting definitions outside an unlinked group leaves other users of its gradient alone', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
    <defs><linearGradient id="paint"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs>
    <g class="layer"><title>Layer 1</title><g id="target"><rect id="one" width="40" height="10" fill="url(#paint)"/></g>
    <rect id="other" x="50" width="90" height="20" fill="url(#paint)"/></g>
  </svg>`)
  const result = await page.evaluate(() => {
    const grad = document.getElementById('paint')
    for (const [key, val] of Object.entries({ gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: 100, y2: 10 })) grad.setAttribute(key, val)
    const original = grad.outerHTML
    window.svgEditor.svgCanvas.convertGradients(grad.parentNode, document.getElementById('target'))
    return [document.getElementById('one').getAttribute('fill'), document.getElementById('other').getAttribute('fill'), grad.outerHTML === original]
  })
  expect(result[0]).not.toBe('url(#paint)')
  expect(result[1]).toBe('url(#paint)')
  expect(result[2]).toBe(true)
})

test('a throwing gradient bounds lookup does not strand an unlink outside undo history', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="80"><defs>
    <symbol id="tile"><defs><linearGradient id="shared" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="40" y2="10"><stop stop-color="red"/></linearGradient></defs>
    <rect width="30" height="30" fill="url(#shared)"/><rect x="40" width="20" height="20" fill="url(#shared)"/></symbol>
    </defs><g class="layer"><title>Layer 1</title><use id="drawing" href="#tile"/></g></svg>`)
  // Click the painted part of the instance, away from the gap between rectangles.
  await page.locator('#drawing').click({ position: { x: 10, y: 10 } })
  await page.evaluate(() => {
    const gradient = document.getElementById('shared')
    gradient.setAttribute('gradientUnits', 'userSpaceOnUse')
    for (const rect of document.querySelectorAll('#tile rect')) rect.setAttribute('fill', `url(#${gradient.id})`)
    const canvas = window.svgEditor.svgCanvas
    // Inject the browser geometry error on the clone, not on the source
    // symbol or on the editor's bounding-box calculations during selection.
    const convert = canvas.convertGradients
    canvas.convertGradients = (...args) => {
      canvas.convertGradients = convert
      const user = args[1].querySelector('rect')
      user.getBBox = () => {
        delete user.getBBox
        window.boundsThrew = true
        throw new DOMException('No geometry is available', 'InvalidStateError')
      }
      return convert(...args)
    }
  })
  await page.locator('#tool_unlink_use').click()
  expect(await page.evaluate(() => window.boundsThrew)).toBe(true)
  await expect(page.locator('#drawing')).toHaveCount(0)
  await expect(page.locator('#svgcontent .layer > rect')).toHaveCount(2)
  await page.locator('#tool_undo').click()
  await expect(page.locator('#drawing')).toBeVisible()
})

test('loading an SVG does not rewrite a shared gradient from the bounds of its one attribute user', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40">
    <defs><linearGradient id="fade" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100" y2="0">
    <stop stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs>
    <style>.gradient-paint { fill: url(#fade) }</style>
    <g class="layer"><title>Layer 1</title><rect width="100" height="20" fill="url(#fade)"/>
    <rect class="gradient-paint" x="40" y="20" width="60" height="20"/></g></svg>`)
  const sample = await page.evaluate(async () => {
    const image = new Image()
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(window.svgEditor.svgCanvas.getSvgString())
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(image, 0, 0)
    return [10, 30].map(y => Array.from(ctx.getImageData(50, y, 1, 1).data))
  })
  expect(sample[0][3]).toBe(255)
  expect(sample[0][2]).toBeGreaterThan(100)
  for (const [i, channel] of sample[0].entries()) expect(Math.abs(sample[1][i] - channel)).toBeLessThanOrEqual(2)

  // Inline paint assigned by a host/editor extension is not a presentation
  // attribute either. A scoped conversion must leave that user untouched.
  const preserved = await page.evaluate(() => {
    const gradient = document.getElementById('fade')
    const [one, other] = document.querySelectorAll('#svgcontent .layer rect')
    one.setAttribute('fill', 'url(#fade)')
    other.removeAttribute('class')
    other.style.fill = 'url(#fade)'
    const original = gradient.outerHTML
    const style = other.getAttribute('style')
    window.svgEditor.svgCanvas.convertGradients(gradient.parentNode, one)
    return gradient.outerHTML === original && other.getAttribute('style') === style
  })
  expect(preserved).toBe(true)
})

test('unlink preserves an imported radial gradient with an implicit focus through history and reload', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="240"><g class="layer"><title>Drawing</title></g></svg>')
  await page.locator('#main_button').click()
  const chooser = page.waitForEvent('filechooser')
  await page.locator('#tool_import').click()
  await (await chooser).setFiles({
    name: 'radial.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(`<svg width="100" height="100" xmlns="http://www.w3.org/2000/svg">
      <defs><radialGradient id="light" gradientUnits="userSpaceOnUse" cx="40" cy="60" r="50">
        <stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/>
      </radialGradient></defs>
      <rect width="100" height="100" fill="url(#light)"/>
    </svg>`)
  })
  const instance = page.locator('#svgcontent .layer > use')
  await expect(instance).toBeVisible()
  const save = () => page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  const checkPaint = async () => {
    const pixels = await page.evaluate(async svg => {
      const image = new Image()
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(image, 0, 0)
      // The import is centered and scaled to 80 by 80. Check the focus
      // and another point one radius to its right in the saved drawing.
      return [192, 232].map(x => Array.from(ctx.getImageData(x, 128, 1, 1).data))
    }, await save())
    expect(pixels[0][0]).toBeGreaterThan(245)
    expect(pixels[0][3]).toBe(255)
    expect(pixels[1]).toEqual([0, 0, 255, 255])
  }
  await checkPaint()
  await instance.click()
  await page.locator('#tool_unlink_use').click()
  await expect(instance).toHaveCount(0)
  await expect(page.locator('#svgcontent .layer > rect')).toHaveCount(1)
  await checkPaint()
  await page.locator('#tool_undo').click()
  await expect(instance).toBeVisible()
  await checkPaint()
  await page.locator('#tool_redo').click()
  await expect(instance).toHaveCount(0)
  await checkPaint()
  await setSvgSource(page, await save())
  await checkPaint()
})

test('an explicit zero focal coordinate survives when the other axis defaults to the center', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="300" height="200" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="left" gradientUnits="userSpaceOnUse" cx="40" cy="60" fx="0" r="80"><stop stop-color="red"/></radialGradient>
      <radialGradient id="top" gradientUnits="userSpaceOnUse" cx="40" cy="60" fy="0" r="80"><stop stop-color="blue"/></radialGradient>
    </defs>
    <rect width="100" height="100" fill="url(#left)"/>
    <rect width="100" height="100" fill="url(#top)" transform="translate(110 0)"/>
  </svg>`)
  await expect(page.locator('#left')).toHaveAttribute('fx', '0')
  await expect(page.locator('#left')).toHaveAttribute('fy', '0.6')
  await expect(page.locator('#top')).toHaveAttribute('fx', '0.4')
  await expect(page.locator('#top')).toHaveAttribute('fy', '0')
})

test('a radial gradient keeps its inherited focus when its center is different', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="200" height="200" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="base" fx="0"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></radialGradient>
      <radialGradient id="middle" href="#base" gradientUnits="userSpaceOnUse" cx="30" cy="40" fy="20" r="80"/>
      <radialGradient id="light" href="#middle" gradientUnits="userSpaceOnUse" cx="40" cy="60" r="80"/>
    </defs>
    <rect width="100" height="100" fill="url(#light)"/>
  </svg>`)
  await expect(page.locator('#light')).toHaveAttribute('cx', '0.4')
  await expect(page.locator('#light')).toHaveAttribute('cy', '0.6')
  await expect(page.locator('#light')).toHaveAttribute('fx', '0')
  await expect(page.locator('#light')).toHaveAttribute('fy', '0.2')
})

test('radial gradients inherit the center before defaulting the focus', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="200" height="200" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="base" gradientUnits="userSpaceOnUse" cx="30" cy="40" r="80"><stop stop-color="red"/></radialGradient>
      <radialGradient id="light" href="#base" gradientUnits="userSpaceOnUse"/>
    </defs>
    <rect width="100" height="100" fill="url(#light)"/>
  </svg>`)
  expect(await page.locator('#light').evaluate(el => ['cx', 'cy', 'fx', 'fy', 'r'].map(k => el.getAttribute(k))))
    .toEqual(['0.3', '0.4', '0.3', '0.4', '0.8'])
})

test('unlink keeps local paint and paint referenced outside the symbol', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="300" height="200" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="external" gradientUnits="userSpaceOnUse" cx="50" cy="50" fx="20" fy="30" r="50">
        <stop stop-color="red"/><stop offset="1" stop-color="blue"/>
      </radialGradient>
      <symbol id="tile" width="100" height="100" viewBox="0 0 100 100">
        <rect width="100" height="100" fill="url(#external)"/>
      </symbol>
    </defs>
    <use id="instance" href="#tile" x="100" y="50"/>
  </svg>`)
  // An imported symbol can bring its own paint into an existing drawing.
  await page.evaluate(() => {
    const svg = window.svgEditor.svgCanvas.getSvgContent()
    const tile = svg.getElementById('tile')
    const external = svg.getElementById('external')
    for (const [name, value] of Object.entries({ gradientUnits: 'userSpaceOnUse', cx: 50, cy: 50, fx: 20, fy: 30, r: 50 })) {
      external.setAttribute(name, value)
    }
    const local = document.createElementNS(svg.namespaceURI, 'radialGradient')
    local.id = 'local'
    local.setAttribute('href', '#external')
    local.setAttribute('gradientUnits', 'userSpaceOnUse')
    tile.prepend(local)
    tile.querySelector('rect').setAttribute('stroke', 'url(#local)')
  })
  await page.locator('#instance').click()
  await page.locator('#tool_unlink_use').click()
  const result = await page.locator('#svgcontent .layer rect').evaluate(rect => {
    const svg = window.svgEditor.svgCanvas.getSvgContent()
    return ['fill', 'stroke'].map(attr => {
      const paint = svg.getElementById(rect.getAttribute(attr).slice(5, -1))
      return ['cx', 'fx', 'fy'].map(k => paint.getAttribute(k))
    })
  })
  expect(result).toEqual([['0.5', '0.2', '0.3'], ['0.5', '0.2', '0.3']])
  await expect(page.locator('#external')).toHaveAttribute('fx', '20')
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements().map(el => el.localName))).toEqual(['rect'])
})

test('a later conversion inherits user coordinates even after its template was normalized', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="300" height="200" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="source" gradientUnits="userSpaceOnUse" cx="50" cy="50" fx="20" fy="30" r="50">
        <stop stop-color="red"/><stop offset="1" stop-color="blue"/>
      </radialGradient>
      <radialGradient id="late" href="#source" gradientUnits="userSpaceOnUse" cx="50" cy="50" r="50"/>
    </defs>
    <rect id="first" width="100" height="100" fill="url(#source)"/>
    <rect id="target" width="50" height="50"/>
  </svg>`)
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const svg = canvas.getSvgContent()
    svg.getElementById('target').setAttribute('fill', 'url(#late)')
    canvas.convertGradients(svg)
    return ['first', 'target'].map(id => {
      const paint = svg.getElementById(id).getAttribute('fill').slice(5, -1)
      return svg.getElementById(paint).getAttribute('fx')
    })
  })
  expect(result).toEqual(['0.2', '0.4'])
})
