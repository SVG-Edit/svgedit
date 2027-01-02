import { readFile } from 'node:fs/promises'
import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('Shapes and images', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  test('a failed category keeps usable tiles and an old menu cannot cancel a new index', async ({ page }) => {
    const library = page.locator('#tool_shapelib')
    await library.click()
    await expect(library.locator('[data-shape="heart"]')).toBeVisible()
    await page.route('**/shapelib/arrow.json', route => route.fulfill({ body: 'invalid JSON' }))
    await library.evaluate(el => el.updateLib('arrow'))
    await expect(library.locator('[data-shape="heart"]')).toBeVisible()
    const { promise, resolve } = Promise.withResolvers()
    await page.route('**/alternate/index.json', resolve)
    await page.route('**/alternate/new.json', route => route.fulfill({ json: { data: { square: 'M0 0H20V20H0Z' } } }))
    await library.evaluate(el => el.setAttribute('lib', '/alternate/'))
    const index = await promise
    await library.locator('[data-menu="animal"]').click()
    await index.fulfill({ json: { lib: ['new'] } })
    await expect(library.locator('[data-menu="new"]')).toHaveClass(/pressed/)
    await expect(library.locator('[data-shape="square"]')).toBeVisible()
  })

  test('a late response cannot replace the selected shape library', async ({ page }) => {
    const library = page.locator('#tool_shapelib')
    await library.click()
    await expect(library.locator('[data-shape="heart"]')).toBeVisible()
    const { promise, resolve } = Promise.withResolvers()
    await page.route('**/shapelib/arrow.json', resolve)
    await library.evaluate(el => {
      const load = el.updateLib.bind(el)
      el.updateLib = (name, ...args) => {
        const pending = load(name, ...args)
        if (name === 'arrow') el.arrowsLoaded = pending
        return pending
      }
    })
    await library.locator('[data-menu="arrow"]').click()
    const arrows = await promise
    await library.locator('[data-menu="animal"]').click()
    await expect(library.locator('[data-shape="bat"]')).toBeVisible()
    const bat = await library.evaluate(el => el.data.bat)
    await arrows.continue()
    await library.evaluate(el => el.arrowsLoaded)
    await expect(library.locator('[data-menu="animal"]')).toHaveClass(/pressed/)
    expect(await library.locator('[data-shape="bat"]').count()).toBe(1)
    await library.locator('[data-shape="bat"]').click()
    expect(await library.getAttribute('data-draw')).toBe(bat)
  })

  test('edits a heart drawn from the shape library without reopening the drawing', async ({ page }) => {
    const library = page.locator('#tool_shapelib')
    await library.click()
    await library.locator('[data-shape="heart"]').click()
    const canvas = await page.locator('#canvasBackground > rect').boundingBox()
    await page.mouse.move(canvas.x + 100, canvas.y + 100)
    await page.mouse.down()
    await page.mouse.move(canvas.x + 300, canvas.y + 300, { steps: 3 })
    await page.mouse.up()
    await page.locator('#tool_select').click()
    const heart = page.locator('#svgcontent path')
    const d = await heart.getAttribute('d')
    await heart.dblclick()
    expect(await page.evaluate(() => window.svgEditor.svgCanvas.getMode())).toBe('pathedit')
    await expect(heart).toHaveAttribute('d', d)
    const tip = page.locator('#pathpointgrip_1')
    await expect(tip).toBeVisible()
    const box = await tip.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + 30, box.y + 15, { steps: 3 })
    await page.mouse.up()
    await expect(heart).not.toHaveAttribute('d', d)
    await page.locator('#tool_undo').click()
    await expect(heart).toHaveAttribute('d', d)
  })

  test('renders a shape and image', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
        <title>Layer 1</title>
        <rect id="svg_1" x="50" y="50" width="80" height="80" fill="#00ff00" />
        <image id="svg_2" href="./images/logo.svg" x="150" y="150" width="80" height="80" />
      </g>
    </svg>`)
    await expect(page.locator('#svg_1')).toHaveAttribute('width', /.+/)
    await expect(page.locator('#svg_2')).toHaveAttribute('href', './images/logo.svg')
    await page.locator('#svg_2').click()
  })

  async function importPng (page, width, height) {
    const png = await page.evaluate(([w, h]) => {
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      canvas.getContext('2d').fillRect(0, 0, w, h)
      return canvas.toDataURL()
    }, [width, height])
    await openMainMenu(page)
    const chooser = page.waitForEvent('filechooser')
    await page.locator('#tool_import').click()
    await (await chooser).setFiles({
      name: 'tile.png',
      mimeType: 'image/png',
      buffer: Buffer.from(png.split(',')[1], 'base64')
    })
    await expect(page.locator('#svgcontent image')).toBeVisible()
    await page.locator('#title_panel > p').click()
    return png
  }

  for (const [width, height] of [[100, 60], [640, 480]]) {
    test(`one Undo removes a ${width} × ${height} PNG and keeps the previous rectangle`, async ({ page }) => {
      await page.keyboard.press('r')
      const box = await page.locator('#canvasBackground > rect').boundingBox()
      await page.mouse.move(box.x + 80, box.y + 70)
      await page.mouse.down()
      await page.mouse.move(box.x + 200, box.y + 160)
      await page.mouse.up()
      const rect = page.locator('#svgcontent g.layer > rect')
      await expect(rect).toBeVisible()

      await page.evaluate(() => { window.svgEditor.showSaveWarning = false })
      const png = await importPng(page, width, height)
      expect.soft(await page.evaluate(() => window.svgEditor.showSaveWarning)).toBe(true)
      const image = page.locator('#svgcontent image')
      const bounds = () => image.evaluate(el => {
        const { x, y, width, height } = el.getBBox()
        return [x, y, width, height]
      })
      const centered = [(640 - width) / 2, (480 - height) / 2, width, height]
      expect(await bounds()).toEqual(centered)

      await page.locator('#tool_undo').click()
      await expect(rect).toBeVisible()
      await expect(image).toHaveCount(0)
      expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())).not.toContain('data:image/png')

      await page.locator('#tool_redo').click()
      await expect(image).toHaveAttribute('href', png)
      expect(await bounds()).toEqual(centered)
    })
  }

  test('PNG import does not move a shape selected by an extension', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <rect id="marker" x="20" y="20" width="24" height="16" fill="blue"/>
    </svg>`)
    await page.evaluate(() => {
      const canvas = window.svgEditor.svgCanvas
      return canvas.addExtension('select-marker', async () => ({
        elementChanged ({ elems }) {
          if (elems.some(el => el?.localName === 'image')) {
            canvas.selectOnly([canvas.getSvgContent().getElementById('marker')])
          }
        }
      }), {})
    })

    await importPng(page, 100, 60)
    const marker = page.locator('#marker')
    expect(await marker.evaluate(el => window.svgEditor.svgCanvas.getSelectedElements()[0] === el)).toBe(true)
    await expect(marker).toHaveAttribute('x', '20')
    await expect(marker).toHaveAttribute('y', '20')
    await page.locator('#tool_undo').click()
    await expect(page.locator('#svgcontent image')).toHaveCount(0)
    await expect(marker).toHaveAttribute('x', '20')
    await expect(marker).toHaveAttribute('y', '20')
  })
})

for (const [name, metadata, padding = ''] of [
  ['without a source hint', ''],
  ['with a valid source hint', ';svgedit_url=images%2Ftile.png'],
  ['with a malformed source hint', ';svgedit_url=100%'],
  ['with surrounding spaces', '', ' ']
]) {
  test(`opening and saving preserves an embedded PNG ${name}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    const result = await page.evaluate(async ({ metadata, padding }) => {
      const canvas = window.svgEditor.svgCanvas
      const tile = document.createElement('canvas')
      tile.width = tile.height = 2
      tile.getContext('2d').fillRect(0, 0, 2, 2)
      const png = padding + tile.toDataURL().replace(';base64', metadata + ';base64') + padding
      const pending = []
      const embedImage = canvas.embedImage
      canvas.embedImage = src => {
        const result = embedImage(src)
        pending.push(result)
        return result
      }
      const opened = canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10">
        <image href="${png}" width="2" height="2"/>
      </svg>`)
      canvas.embedImage = embedImage
      if (!opened) return { opened }
      await Promise.all(pending)
      const image = new Image()
      image.src = canvas.getHref(canvas.getSvgContent().querySelector('image'))
      await image.decode()
      canvas.setSvgOption('images', 'embed')
      canvas.setSvgOption('apply', true)
      const saved = canvas.svgCanvasToString()
      const reopened = canvas.setSvgString(saved)
      return { opened, reopened, width: image.naturalWidth, preserved: canvas.getHref(canvas.getSvgContent().querySelector('image')) === png }
    }, { metadata, padding })
    expect(result).toEqual({ opened: true, reopened: true, width: 2, preserved: true })
  })
}

test('Save As embeds the right image for each URL with a query string', async ({ page }) => {
  await page.addInitScript(() => {
    delete window.showOpenFilePicker
    delete window.showSaveFilePicker
  })
  await visitAndApproveStorage(page)
  await page.route('**/tile.svg?*', route => {
    const color = new URL(route.request().url()).searchParams.has('blue') ? 'blue' : 'red'
    return route.fulfill({
      contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="${color}"/></svg>`
    })
  })
  // The second URL contains the literal text "amp;" after the separator.
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="40" height="20">
    <image width="20" height="20" href="tile.svg?v=1&amp;blue=1"/>
    <image x="20" width="20" height="20" xlink:href="tile.svg?v=1&amp;amp;blue=1"/>
  </svg>`)
  await page.waitForFunction(() => {
    const canvas = window.svgEditor.svgCanvas
    const images = Array.from(canvas.getSvgContent().querySelectorAll('image'))
    return images.length === 2 && images.every(image => canvas.getEncodableImages(canvas.getHref(image)))
  })
  await openMainMenu(page)
  const download = page.waitForEvent('download')
  await page.locator('#tool_save_as').click()
  const file = await download
  const saved = await readFile(await file.path(), 'utf8')
  // A standalone image cannot load external links. Both tiles must be embedded.
  const pixels = await page.evaluate(async svg => {
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
    await image.decode()
    const context = new OffscreenCanvas(40, 20).getContext('2d')
    context.drawImage(image, 0, 0)
    return [10, 30].map(x => Array.from(context.getImageData(x, 10, 1, 1).data))
  }, saved)
  expect(pixels).toEqual([[0, 0, 255, 255], [255, 0, 0, 255]])
})

test('a late image belongs to the drawing that requested it, including after Undo', async ({ page }) => {
  await visitAndApproveStorage(page)
  let release
  const delayed = new Promise(resolve => { release = resolve })
  await page.route('**/tile.svg', async route => {
    const first = new URL(route.request().url()).pathname === '/first/tile.svg'
    if (first) await delayed
    await route.fulfill({
      contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="${first ? 'red' : 'blue'}"/></svg>`
    })
  })
  // An embedded editor can switch projects without reloading the page.
  const open = folder => page.evaluateHandle(folder => {
    history.pushState(null, '', '/' + folder + '/')
    const canvas = window.svgEditor.svgCanvas
    const embed = canvas.embedImage
    const load = {}
    canvas.embedImage = url => {
      load.pending = embed(url)
      return load.pending
    }
    canvas.setSvgString('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><image width="20" height="20" href="tile.svg"/></svg>')
    canvas.embedImage = embed
    return load
  }, folder)
  const request = page.waitForRequest('**/first/tile.svg')
  const first = await open('first')
  try {
    await request
    const second = await open('second')
    await second.evaluate(load => load.pending)
  } finally {
    release()
  }
  await first.evaluate(load => load.pending)
  const colors = await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    const pixel = async () => {
      canvas.setSvgOption('images', 'embed')
      canvas.setSvgOption('apply', true)
      const image = new Image()
      image.src = 'data:image/svg+xml,' + encodeURIComponent(canvas.svgCanvasToString())
      await image.decode()
      const ctx = new OffscreenCanvas(20, 20).getContext('2d')
      ctx.drawImage(image, 0, 0)
      return Array.from(ctx.getImageData(10, 10, 1, 1).data)
    }
    const before = await pixel()
    canvas.undoMgr.undo()
    const undone = await pixel()
    canvas.undoMgr.redo()
    return [before, undone, await pixel()]
  })
  expect(colors).toEqual([[0, 0, 255, 255], [255, 0, 0, 255], [0, 0, 255, 255]])
})
