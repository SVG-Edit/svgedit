import { expect, test } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

for (const action of ['SVG Source', 'Import']) {
  test(`${action} keeps font-relative lengths on shapes through save and reopen`, async ({ page }) => {
    await visitAndApproveStorage(page)
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120">
      <rect font-size="40" font-family="monospace" width="2em" height="2ex"/>
      <g font-size="40" font-family="monospace"><rect y="60" width="2em" height="2ex"/></g>
      <foreignObject x="100" font-size="40" font-family="monospace" width="100" height="2ex">
        <div xmlns="http://www.w3.org/1999/xhtml">Label</div>
      </foreignObject>
      <circle style="font: bold 20px serif" cx="150" cy="60" r="1em"/>
    </svg>`
    if (action === 'SVG Source') {
      await setSvgSource(page, svg)
    } else {
      await page.evaluate(svg => window.svgEditor.svgCanvas.importSvgString(svg, true), svg)
    }

    const sizes = () => page.evaluate(() => {
      const root = window.svgEditor.svgCanvas.getSvgContent()
      const [direct, inherited] = root.querySelectorAll('rect[width="2em"]')
      const circle = root.querySelector('circle[r="1em"]')
      // An import lives in a non-rendered symbol. Measure a copy on the page
      // so the browser resolves its ex units with the element's own font.
      const embedded = root.querySelector('foreignObject').cloneNode(true)
      root.append(embedded)
      const embeddedHeight = embedded.getBBox().height
      embedded.remove()
      return {
        width: direct.width.baseVal.value,
        height: direct.height.baseVal.value,
        reference: inherited.height.baseVal.value,
        radius: circle.r.baseVal.value,
        embeddedHeight,
        family: embedded.getAttribute('font-family')
      }
    })
    const initial = await sizes()
    expect(initial.width).toBe(80)
    expect(initial.reference).toBeGreaterThan(0)
    expect(initial.height).toBe(initial.reference)
    expect(initial.radius).toBe(20)
    expect(initial.embeddedHeight).toBe(initial.reference)
    expect(initial.family).toBe('monospace')
    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    await setSvgSource(page, saved)
    expect(await sizes()).toEqual(initial)
  })

  test(`${action} prefers href and keeps xlink:href as a fallback when saving`, async ({ page }) => {
    await visitAndApproveStorage(page)
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="80" height="40">
      <defs>
        <symbol id="current"><circle cx="20" cy="20" r="16" fill="blue"/></symbol>
        <symbol id="legacy"><rect width="40" height="40" fill="red"/></symbol>
      </defs>
      <use href="#current" xlink:href="#legacy"/>
      <use x="40" xlink:href="#legacy"/>
    </svg>`
    if (action === 'SVG Source') {
      await setSvgSource(page, svg)
    } else {
      await page.evaluate(svg => window.svgEditor.svgCanvas.importSvgString(svg, true), svg)
    }

    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    expect(saved).not.toContain('xlink:href')
    const pixels = await page.evaluate(async source => {
      const image = new Image()
      image.src = 'data:image/svg+xml,' + encodeURIComponent(source)
      await image.decode()
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.drawImage(image, 0, 0)
      return [20, 60].map(x => Array.from(ctx.getImageData(x, 20, 1, 1).data))
    }, saved)
    expect(pixels).toEqual([[0, 0, 255, 255], [255, 0, 0, 255]])
  })
}

test('opening a drawing keeps copies of a nested SVG and its child visible', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40">
    <svg id="badge" width="40" height="40">
      <rect id="tile" width="40" height="40" fill="blue"/>
    </svg>
    <use href="#badge" x="40" width="40" height="40"/>
    <use href="#tile" x="80"/>
  </svg>`)

  const copies = page.locator('#svgcontent use')
  const widths = () => copies.evaluateAll(uses => uses.map(use => use.getBBox().width))
  expect(await widths()).toEqual([40, 40])

  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await setSvgSource(page, saved)
  expect(await widths()).toEqual([40, 40])
})

test('opening a drawing reserves the editor root ID and keeps the first duplicate', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="40">
    <svg id="badge" width="40" height="40">
      <rect id="svgcontent" width="16" height="15"/>
      <rect id="__proto__" width="12" height="10"/>
      <rect id="__proto__" width="8" height="5"/>
    </svg>
    <use href="#svgcontent" x="40"/>
    <use href="#__proto__" x="80"/>
  </svg>`)

  const check = async () => {
    await expect(page.locator('[id="svgcontent"]')).toHaveCount(1)
    await expect(page.locator('[id="__proto__"]')).toHaveCount(1)
    await expect(page.locator('#badge')).toHaveCount(1)
    expect(await page.locator('#svgcontent use').evaluateAll(uses => uses.map(use => use.getBBox().width))).toEqual([16, 12])
  }
  await check()
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await setSvgSource(page, saved)
  await check()
})

test('opening resolves an escaped UTF-8 use without changing literal or malformed IDs', async ({ page }) => {
  await visitAndApproveStorage(page)
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40">
      <svg width="40" height="40">
        <rect id="café" width="16" height="15"/>
        <circle id="π" r="3"/>
        <path id="%CF%80" d="M0 0H20"/>
        <ellipse id="bad%C3" rx="2" ry="4"/>
      </svg>
      <use href="#caf%C3%A9" x="40"/>
      <use href="#%CF%80"/>
      <use href="#bad%C3"/>
    </svg>`)
    const read = () => Array.from(canvas.getSvgContent().querySelectorAll('use'), use =>
      [canvas.getHref(use), canvas.getDataStorage().get(use, 'ref')?.localName])
    const opened = read()
    canvas.setSvgString(canvas.getSvgString())
    return [opened, read()]
  })
  const expected = [['#café', 'rect'], ['#%CF%80', 'path'], ['#bad%C3', 'ellipse']]
  expect(result).toEqual([expected, expected])
})

test('imports different SVG sources and reuses an identical source', async ({ page }) => {
  await visitAndApproveStorage(page)
  const imports = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    return ['#0a0000', '#1B0000', '#0a0000'].map(fill => {
      // The first two sources have the same legacy 32-bit hash.
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="40" height="40" fill="${fill}"/></svg>`
      const imported = canvas.importSvgString(svg, false, false, true)
      const reference = canvas.getHref(imported)
      const rect = document.querySelector(reference).querySelector('rect')
      return { reference, fill: rect.getAttribute('fill').toLowerCase() }
    })
  })

  expect(imports.map(item => item.fill)).toEqual(['#0a0000', '#1b0000', '#0a0000'])
  expect(imports[1].reference).not.toBe(imports[0].reference)
  expect(imports[2].reference).toBe(imports[0].reference)
})

test('drops cached imports whose symbols were undone', async ({ page }) => {
  await visitAndApproveStorage(page)
  const cached = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const source = fill => `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="40" height="40" fill="${fill}"/></svg>`
    canvas.importSvgString(source('#aa0000'), false, false, true)
    canvas.undoMgr.undo()
    canvas.importSvgString(source('#00aa00'), false, false, true)
    return {
      undone: Boolean(canvas.getImportIds(source('#aa0000'))),
      current: Boolean(canvas.getImportIds(source('#00aa00')))
    }
  })

  expect(cached).toEqual({ undone: false, current: true })
})

const importFile = async (page, payload) => {
  await openMainMenu(page)
  const chooserPromise = page.waitForEvent('filechooser')
  await page.locator('#tool_import').click()
  const chooser = await chooserPromise
  await chooser.setFiles(payload)
}

const shape = {
  name: 'shape.svg',
  mimeType: 'image/svg+xml',
  buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="20" height="20"/></svg>')
}

for (const file of [
  { name: 'notes.txt', mimeType: 'text/plain' },
  { name: 'broken.png', mimeType: 'image/png' }
]) {
  test(`can import an SVG after choosing ${file.name}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await importFile(page, { ...file, buffer: Buffer.from('not an image') })
    await expect(page.locator('se-elix-alert-dialog')).toHaveCount(0)
    await expect(page.locator('#svgcontent g.layer > image')).toHaveCount(0)
    // Dismiss the menu and verify the loading dialog no longer blocks clicks.
    await page.locator('#title_panel > p').click()

    await importFile(page, shape)
    await expect(page.locator('#svgcontent g.layer > use')).toHaveCount(1)
    await expect(page.locator('se-elix-alert-dialog')).toHaveCount(0)
  })
}

const delaySvgReads = async page => {
  // Start each real read on demand, after a cancellation or a document change.
  await page.evaluate(() => {
    const read = FileReader.prototype.readAsText
    window.startReads = []
    FileReader.prototype.readAsText = function (...args) {
      window.startReads.push(() => new Promise(resolve => {
        this.addEventListener('loadend', () => resolve(), { once: true })
        read.apply(this, args)
      }))
    }
  })
}

test('a cancelled import cannot insert a duplicate or dismiss the retry', async ({ page }) => {
  await visitAndApproveStorage(page)
  await delaySvgReads(page)
  const dialog = page.locator('se-elix-alert-dialog')
  const shapes = page.locator('#svgcontent g.layer > use')
  await importFile(page, shape)
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  await page.locator('#title_panel > p').click()
  await importFile(page, shape)
  await expect(dialog).toBeVisible()

  await page.evaluate(() => window.startReads.shift()())
  expect.soft(await shapes.count()).toBe(0)
  await expect.soft(dialog).toHaveJSProperty('opened', true)
  await page.evaluate(() => window.startReads.shift()())
  await expect(dialog).toHaveCount(0)
  expect(await shapes.count()).toBe(1)
})

test('an SVG read started before Clear cannot modify the new drawing', async ({ page }) => {
  await visitAndApproveStorage(page)
  await delaySvgReads(page)
  await importFile(page, shape)
  const dialog = page.locator('se-elix-alert-dialog')
  await expect(dialog).toBeVisible()
  await page.evaluate(() => window.svgEditor.svgCanvas.clear())
  // Do not wait for the old file to finish before allowing a new import.
  await expect(dialog).toHaveCount(0)
  await page.locator('#title_panel > p').click()
  await importFile(page, shape)
  await expect(dialog).toBeVisible()

  await page.evaluate(() => window.startReads.shift()())
  await expect(dialog).toHaveJSProperty('opened', true)
  expect(await page.locator('#svgcontent use, #svgcontent symbol').count()).toBe(0)
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())).toBe(0)

  await page.evaluate(() => window.startReads.shift()())
  await expect(page.locator('#svgcontent g.layer > use')).toHaveCount(1)
})

test('clearing during a drop dismisses the loading dialog even if the read stalls', async ({ page }) => {
  await visitAndApproveStorage(page)
  await delaySvgReads(page)
  const reads = await page.evaluate(svg => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File([svg], 'shape.svg', { type: 'image/svg+xml' }))
    document.getElementById('workarea').dispatchEvent(new DragEvent('drop', { dataTransfer }))
    window.svgEditor.svgCanvas.clear()
    return window.startReads.length
  }, shape.buffer.toString())
  expect(reads).toBe(1)
  await expect(page.locator('se-elix-alert-dialog')).toHaveCount(0)
})

test('immediately undoing a source change cannot revive a stalled import', async ({ page }) => {
  await visitAndApproveStorage(page)
  await delaySvgReads(page)
  await importFile(page, shape)
  const dialog = page.locator('se-elix-alert-dialog')
  await expect(dialog).toBeVisible()
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setSvgString('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle id="new" r="9"/></svg>')
    canvas.undoMgr.undo()
  })
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('#svgcontent #new')).toHaveCount(0)
  await page.evaluate(() => window.startReads.shift()())
  expect(await page.locator('#svgcontent use, #svgcontent symbol').count()).toBe(0)
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getRedoStackSize())).toBe(1)
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
  await expect(page.locator('#svgcontent #new')).toHaveCount(1)
})

test('Undo and Redo of a source edit cancel an import even when they restore its drawing', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle id="seat" r="9"/></svg>')
  await delaySvgReads(page)
  await importFile(page, shape)
  const dialog = page.locator('se-elix-alert-dialog')
  await expect(dialog).toBeVisible()
  const before = await page.evaluate(() => {
    const history = window.svgEditor.svgCanvas.undoMgr
    history.undo()
    history.redo()
    return history.getUndoStackSize()
  })
  await expect(dialog).toHaveCount(0)
  await page.evaluate(() => window.startReads.shift()())
  await expect(page.locator('#svgcontent #seat')).toHaveCount(1)
  expect(await page.locator('#svgcontent use, #svgcontent symbol').count()).toBe(0)
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())).toBe(before)
})

test('a bitmap finishing decoding cannot enter a replacement SVG', async ({ page }) => {
  await visitAndApproveStorage(page)
  // Replace the document just before the import's own load listener runs.
  await page.evaluate(() => {
    const Image = window.Image
    window.Image = function () {
      window.Image = Image
      const image = new Image()
      image.addEventListener('load', () => {
        const canvas = window.svgEditor.svgCanvas
        canvas.setSvgString('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle id="new" r="9"/></svg>')
        window.beforeImport = canvas.undoMgr.getUndoStackSize()
      }, { once: true })
      return image
    }
  })
  const png = await page.evaluate(() => document.createElement('canvas').toDataURL().split(',')[1])
  await importFile(page, { name: 'old.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(page.locator('#svgcontent #new')).toHaveCount(1)
  await expect(page.locator('se-elix-alert-dialog')).toHaveCount(0)
  expect(await page.locator('#svgcontent image').count()).toBe(0)
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize() === window.beforeImport)).toBe(true)
})

test('importing keeps a gradient that a style sheet refers to', async ({ page }) => {
  await visitAndApproveStorage(page)
  await importFile(page, {
    name: 'illustrator.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <defs>
        <style>.cls-1{fill:url(#linear-gradient);}</style>
        <linearGradient id="linear-gradient"><stop offset="0" stop-color="#ff0000"/><stop offset="1" stop-color="#0000ff"/></linearGradient>
      </defs>
      <path class="cls-1" d="M10 10H90V90H10z"/>
    </svg>`)
  })

  const shape = page.locator('#svgcontent symbol path')
  await expect(shape).toHaveCount(1)
  const gradient = await page.locator('#svgcontent symbol linearGradient').getAttribute('id')
  expect(await shape.evaluate(path => getComputedStyle(path).fill)).toContain(`#${gradient}`)
})

test('import remaps encoded local hrefs to the new IDs and keeps external links', async ({ page }) => {
  await visitAndApproveStorage(page)
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="80" height="40">
      <defs><path id="track" d="M0 20H80"/></defs>
      <use href="#tr%61ck"/>
      <text><textPath xlink:href="#tr%61ck">Hello</textPath></text>
      <a href="#track"><circle r="5"/></a>
      <a href="https://example.org/#track"><rect width="5" height="5"/></a>
    </svg>`
    canvas.importSvgString(svg, true)
    const read = () => {
      const symbol = canvas.getSvgContent().querySelector('symbol')
      const target = '#' + symbol.querySelector('path').id
      const refs = Array.from(symbol.querySelectorAll('use, textPath, a'), el => canvas.getHref(el))
      return { renamed: target !== '#track', local: refs.slice(0, 3).map(ref => ref === target), external: refs[3] }
    }
    const imported = read()
    canvas.setSvgString(canvas.getSvgString())
    return [imported, read()]
  })
  const expected = { renamed: true, local: [true, true, true], external: 'https://example.org/#track' }
  expect(result).toEqual([expected, expected])
})

test('import remaps local image and UTF-8 references without guessing at literal IDs', async ({ page }) => {
  await visitAndApproveStorage(page)
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.importSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="60" height="40">
      <rect id="café" width="5" height="5"/>
      <circle id="π" r="4"/>
      <path id="%CF%80" d="M0 0H20"/>
      <ellipse id="bad%C3" rx="2" ry="4"/>
      <image href="#caf%C3%A9" width="10" height="10"/>
      <use href="#caf%C3%A9"/>
      <use href="#%CF%80"/>
      <use href="#bad%C3"/>
    </svg>`, true)
    const symbol = canvas.getSvgContent().querySelector('symbol')
    return Array.from(symbol.querySelectorAll('image, use'), el => {
      const id = canvas.getHref(el).slice(1)
      return canvas.getElement(id)?.localName
    })
  })
  expect(result).toEqual(['rect', 'rect', 'path', 'ellipse'])
})

test('import scales the displayed SVG dimensions independently of viewBox units', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300"/>')
  const sizes = await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    const source = units => `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="200" viewBox="0 0 ${5 * units} ${2 * units}">
      <rect width="${5 * units}" height="${2 * units}"/>
    </svg>`
    // Measure what the saved SVG paints. Browsers disagree about the
    // bounding box of a use element referencing a scaled symbol.
    const size = async el => {
      const doc = new DOMParser().parseFromString(canvas.getSvgString(), 'image/svg+xml')
      for (const copy of doc.querySelectorAll('use')) {
        if (copy.id !== el.id) copy.remove()
      }
      const img = new Image()
      img.src = 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(doc))
      await img.decode()
      const target = document.createElement('canvas')
      target.width = img.width
      target.height = img.height
      const ctx = target.getContext('2d')
      ctx.drawImage(img, 0, 0)
      const pixels = ctx.getImageData(0, 0, img.width, img.height).data
      const rows = new Set()
      const cols = new Set()
      for (let i = 0; i < pixels.length / 4; i++) {
        if (pixels[4 * i + 3] > 127) {
          rows.add(Math.floor(i / img.width))
          cols.add(i % img.width)
        }
      }
      return [cols.size, rows.size]
    }
    const initial = []
    for (const units of [10, 100, 200]) {
      initial.push(await size(canvas.importSvgString(source(units), false, false, true)))
    }
    initial.push(await size(canvas.importSvgString(source(10), true, false, true)))
    canvas.setResolution(600, 600)
    const repeated = canvas.importSvgString(source(100), false, false, true)
    const after = await size(repeated)
    canvas.undoMgr.undo()
    canvas.undoMgr.redo()
    return [...initial, after, await size(repeated)]
  })
  expect(sizes).toEqual([[100, 40], [100, 40], [100, 40], [500, 200], [200, 80], [200, 80]])
})

test('invalid SVG imports leave no empty linked instance or undo step', async ({ page }) => {
  await visitAndApproveStorage(page)
  const results = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const root = canvas.getSvgContent()
    const before = canvas.undoMgr.getUndoStackSize()
    return [
      '<svg xmlns="http://www.w3.org/2000/svg"><rect></svg>',
      '<rect xmlns="http://www.w3.org/2000/svg" width="20" height="20"/>'
    ].map(source => ({
      rejected: canvas.importSvgString(source) === null,
      objects: root.querySelectorAll('symbol, use').length,
      history: canvas.undoMgr.getUndoStackSize() - before
    }))
  })
  for (const result of results) expect(result).toEqual({ rejected: true, objects: 0, history: 0 })
})
