import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'
import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

test.beforeEach(async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => {
    delete window.showOpenFilePicker
    delete window.showSaveFilePicker
    delete HTMLInputElement.prototype.showPicker
  })
  await visitAndApproveStorage(page)
  await expect(page.locator('#tool_export_parts')).toHaveCount(1)
  expect(errors).toEqual([])
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120">
    <defs>
      <linearGradient id="ink"><stop stop-color="red"/><stop offset="1" stop-color="red"/></linearGradient>
      <linearGradient id="unused"><stop stop-color="black"/></linearGradient>
    </defs>
    <g class="layer" id="back"><title>../Art</title>
      <rect id="tile" width="20" height="20" fill="url(#ink)"/>
      <text id="outside" y="90">Other artwork</text>
    </g>
    <g class="layer" id="middle" display="none"><title>Notes</title><text y="20">Hidden notes</text></g>
    <g class="layer" id="front"><title>../Art</title>
      <g transform="translate(50 10)" id="group"><use id="instance" href="#tile"/><circle id="extra" r="6"/></g>
    </g>
  </svg>`)
})

const openExport = async page => {
  await openMainMenu(page)
  await page.locator('#tool_export_parts').click()
  return page.getByRole('dialog', { name: 'Export selection or layers' })
}
const download = async (page, dialog) => {
  const pending = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Export', exact: true }).click()
  const file = await pending
  return { name: file.suggestedFilename(), data: await readFile(await file.path()) }
}

test('exports just the selected instance with its transform, target and gradient', async ({ page }) => {
  const before = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setContext('group')
    canvas.selectOnly([document.getElementById('instance')])
    return canvas.undoMgr.getUndoStackSize()
  })
  const dialog = await openExport(page)
  await expect(dialog.locator('select')).toHaveValue('selection')
  const { name, data } = await download(page, dialog)
  expect(name).toBe('selection.svg')
  const svg = data.toString()
  expect(svg).not.toMatch(/outside|Hidden notes|unused|extra/)
  const state = await page.evaluate(async svg => {
    const canvas = window.svgEditor.svgCanvas
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(image, 0, 0)
    return [canvas.getCurrentGroup()?.id, canvas.getSelectedElements()[0]?.id, canvas.undoMgr.getUndoStackSize(),
      [...ctx.getImageData(55, 15, 1, 1).data], ctx.getImageData(5, 5, 1, 1).data[3]]
  }, svg)
  expect(state).toEqual(['group', 'instance', before, [255, 0, 0, 255], 0])
})

test('exports a hidden layer without changing its visibility or the document title', async ({ page }) => {
  const title = await page.locator('#title_panel > p').textContent()
  const dialog = await openExport(page)
  await expect(dialog.locator('option[value=selection]')).toBeDisabled()
  await dialog.locator('select').selectOption({ label: 'Notes' })
  const { name, data } = await download(page, dialog)
  expect(name).toBe('02-Notes.svg')
  expect(data.toString()).toContain('Hidden notes')
  expect(data.toString()).not.toMatch(/display="none"|Other artwork/)
  await expect(page.locator('#middle')).toHaveCSS('display', 'none')
  await expect(page.locator('#title_panel > p')).toHaveText(title)
})

test('ZIP includes one standalone file per visible layer with safe names', async ({ page }) => {
  const dialog = await openExport(page)
  await dialog.locator('select').selectOption('zip')
  const { name, data } = await download(page, dialog)
  expect(name).toBe('layers.zip')
  const files = Object.entries(unzipSync(data))
  expect(files).toHaveLength(2)
  for (const [name, bytes] of files) {
    expect(name).not.toMatch(/[/\\]/)
    expect(strFromU8(bytes)).not.toContain('Hidden notes')
    expect(strFromU8(bytes)).toContain('id="ink"')
  }
  expect(strFromU8(files[0][1])).toContain('Other artwork')
  expect(strFromU8(files[1][1])).not.toContain('Other artwork')
})

test('ZIP filenames preserve a Unicode character at the layer name limit', async ({ page }) => {
  const name = 'a'.repeat(59) + '🌍'
  await page.evaluate(name => window.svgEditor.svgCanvas.renameCurrentLayer(name + '🌍'.repeat(10000)), name)
  const dialog = await openExport(page)
  await dialog.locator('select').selectOption('zip')
  const { data } = await download(page, dialog)
  expect(Object.keys(unzipSync(data))).toContain(`03-${name}.svg`)
})

test('a navigation link does not include unrelated artwork in the export', async ({ page }) => {
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const link = document.createElementNS('http://www.w3.org/2000/svg', 'a')
    link.setAttribute('href', '#outside')
    document.getElementById('front').append(link)
    link.append(document.getElementById('extra'))
    return [canvas.getSvgFragment([link]), canvas.getSvgFragment([])]
  })
  expect(result[0]).toContain('href="#outside"')
  expect(result[0]).not.toContain('Other artwork')
  expect(result[1]).toBe('')
})

test('ZIP skips CSS-hidden layers and leaves their styles alone', async ({ page }) => {
  await page.locator('#back').evaluate(el => { el.style.display = 'none' })
  const dialog = await openExport(page)
  await dialog.locator('select').selectOption('zip')
  const { data } = await download(page, dialog)
  const files = Object.values(unzipSync(data))
  expect(files).toHaveLength(1)
  expect(strFromU8(files[0])).not.toContain('Other artwork')
  await expect(page.locator('#back')).toHaveCSS('display', 'none')
})

test('omits drafts and preserves paint from a removed sibling', async ({ page }) => {
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style')
    style.textContent = '#instance + #extra { fill: red }'
    document.getElementById('front').append(style)
    const circle = document.getElementById('extra')
    const fragment = canvas.getSvgFragment([circle])
    const original = canvas.getDrawnPath
    try {
      canvas.getDrawnPath = () => circle
      return [fragment, canvas.getSvgFragment([document.getElementById('front')]), circle.isConnected]
    } finally {
      canvas.getDrawnPath = original
    }
  })
  expect(result[0]).toContain('rgb(255, 0, 0)')
  expect(result[0]).not.toContain('id="instance"')
  expect(result[1]).not.toContain('id="extra"')
  expect(result[2]).toBe(true)
})

test('selection keeps paint from :has() when the matching child is omitted', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20">
    <style>#front:has(.flag) #bar { fill: red }</style>
    <g class="layer" id="front"><title>Artwork</title>
      <rect id="bar" width="20" height="20"/>
      <circle class="flag" cx="30" cy="10" r="5"/>
    </g>
  </svg>`)
  await expect(page.locator('#bar')).toHaveCSS('fill', 'rgb(255, 0, 0)')
  const svg = await exportBar(page, 'selection')
  expect(svg).not.toContain('<circle')
  const pixel = await page.evaluate(async source => {
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(source)
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(image, 0, 0)
    return [...ctx.getImageData(10, 10, 1, 1).data]
  }, svg)
  expect(pixel).toEqual([255, 0, 0, 255])
})

test('selection keeps :has() effects and variables without inlining remote paint', async ({ page }) => {
  await page.route('https://example.invalid/**', route => route.abort())
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20">
    <defs><clipPath id="cut"><rect width="10" height="20"/></clipPath></defs>
    <style>
      #front:has(.flag) #bar {
        --ink: red; opacity: .5; clip-path: url(#cut); filter: blur(1px);
        stroke: url(https://example.invalid/paint.svg#ink);
      }
      #bar { fill: var(--ink) }
    </style>
    <g class="layer" id="front"><title>Artwork</title>
      <rect id="bar" width="20" height="20"/>
      <circle class="flag" cx="30" cy="10" r="5"/>
    </g>
  </svg>`)
  const svg = await exportBar(page, 'selection')
  const paint = await page.evaluate(source => {
    const doc = new DOMParser().parseFromString(source, 'image/svg+xml')
    const style = doc.getElementById('bar').style
    return [style.getPropertyValue('--ink').trim(), style.opacity, style.clipPath, style.filter, style.stroke]
  }, svg)
  expect(paint).toEqual(['red', '0.5', expect.stringContaining('#cut'), 'blur(1px)', ''])
})

test('an accessible name keeps its label without copying private layer content', async ({ page }) => {
  const svg = await page.evaluate(() => {
    const artwork = document.getElementById('extra')
    artwork.setAttribute('aria-labelledby', 'middle')
    return window.svgEditor.svgCanvas.getSvgFragment([artwork])
  })
  expect(svg).toContain('aria-labelledby="middle"')
  expect(svg).toContain('id="middle">Notes</desc>')
  expect(svg).not.toContain('Hidden notes')
})

test('a use keeps its source geometry without inheriting the source layer transform or siblings', async ({ page }) => {
  const pixels = await page.evaluate(async () => {
    const back = document.getElementById('back')
    back.setAttribute('transform', 'translate(110 0)')
    back.setAttribute('display', 'none')
    const svg = window.svgEditor.svgCanvas.getSvgFragment([document.getElementById('instance')])
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(image, 0, 0)
    return [ctx.getImageData(55, 15, 1, 1).data[3], ctx.getImageData(165, 15, 1, 1).data[3], svg.includes('Other artwork')]
  })
  expect(pixels).toEqual([255, 0, false])
})

const exportBar = async (page, value) => {
  await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('bar')]))
  const dialog = await openExport(page)
  await dialog.locator('select').selectOption(value)
  const { data } = await download(page, dialog)
  return value === 'zip' ? strFromU8(unzipSync(data)['02-Artwork.svg']) : data.toString()
}

for (const [part, value] of [['selection', 'selection'], ['layer', '1'], ['ZIP', 'zip']]) {
  test(`${part} preserves paint, dashes and clipping supplied by a sibling selector`, async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="60">
      <defs>
        <linearGradient id="ink"><stop stop-color="red"/><stop offset="1" stop-color="red"/></linearGradient>
        <clipPath id="cut"><rect width="30" height="40"/></clipPath>
      </defs>
      <style>#back + #front #bar {
        fill: url(#ink); clip-path: url(#cut); stroke: blue; stroke-width: 6;
        stroke-dasharray: 10 10; stroke-dashoffset: 5; stroke-linecap: square;
      }</style>
      <g class="layer" id="back"><title>Background</title></g>
      <g class="layer" id="front"><title>Artwork</title><rect id="bar" width="100" height="40"/></g>
    </svg>`)
    const svg = await exportBar(page, value)
    const pixels = await page.evaluate(async source => {
      const image = new Image()
      image.src = 'data:image/svg+xml,' + encodeURIComponent(source)
      await image.decode()
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.drawImage(image, 0, 0)
      const pixel = (x, y) => [...ctx.getImageData(x, y, 1, 1).data]
      // Sample the square cap, the gap and the next dash along the top edge.
      const blue = [6, 9, 16].map(x => pixel(x, 1)[2])
      return { fill: pixel(15, 10), outside: pixel(45, 10)[3], blue }
    }, svg)
    expect(pixels).toEqual({ fill: [255, 0, 0, 255], outside: 0, blue: [255, 0, 255] })
  })

  test(`${part} keeps an animated dash offset with a matching declaration`, async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="20">
      <style>
        #back + #front #bar { stroke-dasharray: 10 10 }
        #bar { stroke-dashoffset: 0; animation: travel 2s linear infinite }
        @keyframes travel { from { stroke-dashoffset: 0 } to { stroke-dashoffset: 20 } }
      </style>
      <g class="layer" id="back"><title>Background</title></g>
      <g class="layer" id="front"><title>Artwork</title><path id="bar" d="M0 10H60" stroke="blue"/></g>
    </svg>`)
    const svg = await exportBar(page, value)
    await page.setContent(svg)
    const offsets = await page.locator('#bar').evaluate(el => {
      const [animation] = el.getAnimations()
      animation.pause()
      return [0, 500, 1000].map(time => {
        animation.currentTime = time
        return parseFloat(getComputedStyle(el).strokeDashoffset)
      })
    })
    expect(offsets).toEqual([0, 5, 10])
  })
}

test('the root and layer retain dashes from :has() when a branch is omitted', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="20">
    <style>
      svg:has(#back) { stroke-dasharray: 10 10 }
      #front:has(#omit) { stroke-dashoffset: 4 }
    </style>
    <g class="layer" id="back"><title>Background</title></g>
    <g class="layer" id="front"><title>Artwork</title>
      <path id="line" d="M0 10H60" stroke="blue"/><rect id="omit" width="1" height="1"/>
    </g>
  </svg>`)
  const svg = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgFragment([document.getElementById('line')]))
  await page.setContent(svg)
  await expect(page.locator('#line')).toHaveCSS('stroke-dasharray', '10px, 10px')
  await expect(page.locator('#line')).toHaveCSS('stroke-dashoffset', '4px')
})

test('a referenced line inherits its dashes from the exported use', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="20">
    <defs><path id="line" d="M0 10H60" stroke="blue" stroke-width="6"/></defs>
    <style>#back + #front use { stroke-dasharray: 10 10 }</style>
    <g class="layer" id="back"><title>Background</title></g>
    <g class="layer" id="front"><title>Artwork</title><use id="copy" href="#line"/></g>
  </svg>`)
  const pixels = await page.evaluate(async () => {
    delete CSSStyleSheet.prototype.replaceSync
    const svg = window.svgEditor.svgCanvas.getSvgFragment([document.getElementById('copy')])
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(image, 0, 0)
    return [5, 15].map(x => ctx.getImageData(x, 10, 1, 1).data[3])
  })
  expect(pixels).toEqual([255, 0])
})

test('exporting an ungrouped image before it loads keeps its natural size and scale', async ({ page }) => {
  const url = 'https://pictures.example/pending.svg'
  const pending = Promise.withResolvers()
  await page.route(url, route => pending.resolve(route))
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer"><title>Layer 1</title><g id="scaled" transform="scale(2)">
      <image id="picture" x="30" y="20" href="${url}"/>
    </g></g>
  </svg>`)
  const request = await pending.promise
  const svg = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([document.getElementById('scaled')], true)
    canvas.ungroupSelectedElement()
    return canvas.getSvgFragment([document.getElementById('picture')])
  })
  await request.abort()
  expect(svg).toContain(url)
  const picture = '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="40"><rect width="60" height="40"/></svg>'
  await setSvgSource(page, svg.replace(url, 'data:image/svg+xml;base64,' + btoa(picture)))
  await expect.poll(() => page.locator('#svgcontent image').evaluate(image => {
    const box = image.getBoundingClientRect()
    const origin = image.closest('.layer').getScreenCTM()
    return [box.x - origin.e, box.y - origin.f, box.width, box.height].map(Math.round)
  })).toEqual([60, 40, 120, 80])
})

test('selection export keeps the chosen options without changing the drawing', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <foreignObject width="120" height="80">
      <select xmlns="http://www.w3.org/1999/xhtml"><option>Outside</option></select>
    </foreignObject>
    <foreignObject id="form" x="120" width="160" height="180">
      <div xmlns="http://www.w3.org/1999/xhtml">
        <select><option selected="selected">North</option><option>South</option></select>
        <select multiple="multiple"><option>A</option><option selected="selected">B</option><option>C</option></select>
      </div>
    </foreignObject>
  </svg>`)
  const form = page.locator('#form')
  const before = await form.evaluate(el => {
    const [direction, letters] = el.querySelectorAll('select')
    direction.selectedIndex = 1
    for (const option of letters.options) option.selected = option.textContent !== 'B'
    window.svgEditor.svgCanvas.selectOnly([el])
    return el.outerHTML
  })
  const { data } = await download(page, await openExport(page))
  const selected = await page.evaluate(source => {
    const svg = new DOMParser().parseFromString(source, 'image/svg+xml')
    return Array.from(svg.querySelectorAll('option[selected]'), opt => opt.textContent)
  }, data.toString())
  expect(selected).toEqual(['South', 'A', 'C'])
  expect(data.toString()).not.toContain('Outside')
  expect(await form.evaluate(el => el.outerHTML)).toBe(before)
})

test('export keeps a mask and filter matched through an omitted layer', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="60">
    <defs>
      <mask id="windowMask"><rect width="30" height="40" fill="white"/></mask>
      <filter id="shift"><feOffset dx="10"/></filter>
    </defs>
    <style>#back + #front #bar { mask: url(#windowMask); filter: url(#shift) }</style>
    <g class="layer" id="back"><title>Background</title></g>
    <g class="layer" id="front"><title>Artwork</title><rect id="bar" width="100" height="40"/></g>
  </svg>`)
  const pixels = await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    const sample = async svg => {
      const image = new Image()
      image.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
      await image.decode()
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.drawImage(image, 0, 0)
      return [5, 15, 45].map(x => ctx.getImageData(x, 10, 1, 1).data[3])
    }
    const bar = document.getElementById('bar')
    return [
      await sample(canvas.getSvgString()),
      await sample(canvas.getSvgFragment([bar])),
      await sample(canvas.getSvgFragment([bar.parentElement]))
    ]
  })
  expect(pixels).toEqual([[0, 255, 0], [0, 255, 0], [0, 255, 0]])
})

test('export does not inline a filter list with a nonlocal URL after a local one', async ({ page }) => {
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style')
    style.textContent = '#instance + #extra { filter: url(#local) var(--other-filter) }'
    document.getElementById('front').append(style)
    document.documentElement.style.setProperty('--other-filter', 'url("other.svg#effect")')
    const circle = document.getElementById('extra')
    return [getComputedStyle(circle).filter, canvas.getSvgFragment([circle])]
  })
  expect(result[0]).toContain('#local')
  expect(result[0]).toContain('other.svg')
  expect(result[1]).not.toContain('other.svg')
})

for (const [part, value] of [['selection', 'selection'], ['layer', '1'], ['ZIP', 'zip']]) {
  test(`${part} omits private definitions but keeps the gradient used by a pattern`, async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="60">
      <defs>
        <filter id="privateMarker"><feFlood flood-color="purple" data-private-marker="hidden-layer-only"/></filter>
        <linearGradient id="ink"><stop stop-color="red"/><stop offset="1" stop-color="red"/></linearGradient>
        <pattern id="tiles" width="20" height="20" patternUnits="userSpaceOnUse">
          <rect width="20" height="20"/>
        </pattern>
      </defs>
      <style>
        #hidden { filter: url(#privateMarker) }
        #tiles rect { fill: url(#ink) }
        #visible rect { fill: url(#tiles) }
      </style>
      <g class="layer" id="hidden" display="none"><title>Hidden</title><rect width="20" height="20"/></g>
      <g class="layer" id="visible"><title>Visible</title><rect width="40" height="40"/></g>
    </svg>`)
    await expect(page.locator('#privateMarker feFlood')).toHaveAttribute('data-private-marker', 'hidden-layer-only')
    await page.locator('#visible rect').evaluate(rect => window.svgEditor.svgCanvas.selectOnly([rect]))
    const dialog = await openExport(page)
    await dialog.locator('select').selectOption(value)
    const { data } = await download(page, dialog)
    const svg = value === 'zip' ? strFromU8(unzipSync(data)['02-Visible.svg']) : data.toString()
    expect(svg).not.toContain('privateMarker')
    expect(svg).not.toContain('hidden-layer-only')
    expect(svg).toContain('id="tiles"')
    expect(svg).toContain('id="ink"')
    const pixel = await page.evaluate(async source => {
      const image = new Image()
      image.src = 'data:image/svg+xml,' + encodeURIComponent(source)
      await image.decode()
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.drawImage(image, 0, 0)
      return [...ctx.getImageData(10, 10, 1, 1).data]
    }, svg)
    expect(pixel).toEqual([255, 0, 0, 255])
  })
}

test('selection and layer exports keep markers matched through an omitted sibling', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60">
    <defs><marker id="dot" markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="10" refX="5" refY="5">
      <circle cx="5" cy="5" r="5" fill="red"/>
    </marker></defs>
    <style>#back + #front #route { marker-start: url(#dot); marker-mid: url(#dot); marker-end: url(#dot) }</style>
    <g class="layer" id="back"><title>Background</title></g>
    <g class="layer" id="front"><title>Artwork</title><path id="route" d="M20 30H60H100" stroke="black"/></g>
  </svg>`)
  const pixels = await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    const path = document.getElementById('route')
    const sample = async svg => {
      const image = new Image()
      image.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
      await image.decode()
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.drawImage(image, 0, 0)
      return [20, 60, 100].map(x => ctx.getImageData(x, 32, 1, 1).data[3])
    }
    return [
      await sample(canvas.getSvgString()),
      await sample(canvas.getSvgFragment([path])),
      await sample(canvas.getSvgFragment([path.parentElement]))
    ]
  })
  expect(pixels).toEqual([[255, 255, 255], [255, 255, 255], [255, 255, 255]])
})

for (const [name, rule, alpha = 255] of [
  ['namespaced', '@namespace svg url(http://www.w3.org/2000/svg); #back + #front svg|path { marker-end: url(#dot) }'],
  ['higher specificity', '@media (max-width: 300px) { #back + #front path { marker-end: url(#dot) } } #route { marker-end: none }'],
  ['lower specificity', '@media (max-width: 300px) { #back + path, .layer + .layer :is(path, line) { marker-end: url(#dot) } } #route { marker-end: none }', 0],
  ['conditional', '@media (max-width: 300px) { #back + #front path { marker-end: url(#dot) } }']
]) {
  test(`a ${name} marker survives removing its sibling when exported`, async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60">
      <defs><marker id="dot" markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="10" refX="5" refY="5">
        <circle cx="5" cy="5" r="5" fill="red"/>
      </marker></defs>
      <style>${rule}</style>
      <g class="layer" id="back"><title>Background</title></g>
      <g class="layer" id="front"><title>Artwork</title><path id="route" d="M20 30H100" stroke="black"/></g>
    </svg>`)
    const pixels = await page.evaluate(async () => {
      const canvas = window.svgEditor.svgCanvas
      const sample = async svg => {
        const image = new Image()
        image.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
        await image.decode()
        const ctx = document.createElement('canvas').getContext('2d')
        ctx.drawImage(image, 0, 0)
        return ctx.getImageData(100, 32, 1, 1).data[3]
      }
      const path = document.getElementById('route')
      return [await sample(canvas.getSvgString()), await sample(canvas.getSvgFragment([path])), await sample(canvas.getSvgFragment([path.parentElement]))]
    })
    expect(pixels).toEqual([alpha, alpha, alpha])
  })
}
