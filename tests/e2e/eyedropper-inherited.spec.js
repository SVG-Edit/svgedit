import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const target = '<rect id="painted" x="250" y="50" width="80" height="60" fill="red" stroke="blue" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>'
const source = '<rect id="sample" x="50" y="50" width="80" height="60"/>'
const wrap = content => `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
  <g class="layer"><title>Layer 1</title>${content}${target}</g>
</svg>`
const look = locator => locator.evaluate(elem => {
  const { opacity, fill, fillOpacity, stroke, strokeOpacity, strokeWidth, strokeDasharray, strokeLinecap, strokeLinejoin } = getComputedStyle(elem)
  return { opacity, fill, fillOpacity, stroke, strokeOpacity, strokeWidth, strokeDasharray, strokeLinecap, strokeLinejoin }
})

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
})

for (const [name, content] of Object.entries({
  'that takes its look from a group': `<g fill="lime" fill-opacity="0.5" stroke="black" stroke-width="3" stroke-linejoin="bevel">${source}</g>`,
  'that has no attributes of its own': source,
  'styled by a style sheet': '<style>.lined { fill: lime; stroke: black; stroke-width: 3px; stroke-dasharray: 8px 4px; opacity: 0.5 }</style>' +
    source.replace('<rect', '<rect class="lined" fill="red" stroke="none"'),
  'filled with the current color of its group': `<g color="lime">${source.replace('<rect', '<rect fill="currentColor"')}</g>`,
  'in a group with a gradient': `<defs><linearGradient id="fade2px"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs>
    <g fill="url(#fade2px)">${source}</g>`
})) {
  test(`the eyedropper copies the look of a shape ${name}`, async ({ page }) => {
    await setSvgSource(page, wrap(content))
    await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('sample')], true))
    const expected = await look(page.locator('#sample'))

    await page.locator('#tool_eyedropper').click()
    await page.locator('#painted').click()

    expect(await look(page.locator('#painted'))).toEqual(expected)
  })
}

test('the eyedropper gives a solid outline to a shape in a dashed group', async ({ page }) => {
  await setSvgSource(page, wrap(source.replace('<rect', '<rect stroke="black"')).replace(target, `<g stroke-dasharray="10">${target.replace('<rect', '<rect stroke-dasharray="4"')}</g>`))
  await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('sample')], true))

  await page.locator('#tool_eyedropper').click()
  await page.locator('#painted').click()

  await expect(page.locator('#painted')).toHaveCSS('stroke-dasharray', 'none')
  await page.locator('#tool_undo').click()
  await expect(page.locator('#painted')).toHaveAttribute('stroke-dasharray', '4')
})

test('the eyedropper copies the paint of the drawing, not of the wireframe view', async ({ page }) => {
  await setSvgSource(page, wrap(source.replace('<rect', '<rect fill="lime"')))
  const expected = await look(page.locator('#sample'))
  await page.locator('#tool_wireframe').click()
  await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('sample')], true))

  await page.locator('#tool_eyedropper').click()
  await page.locator('#painted').click({ position: { x: 1, y: 30 } })
  await page.locator('#tool_wireframe').click()

  expect(await look(page.locator('#painted'))).toEqual(expected)
})

test('the eyedropper colors the arrowhead of a line and can be undone right away', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer"><title>Layer 1</title>
      <line id="line" x1="50" y1="200" x2="150" y2="200" stroke="#ff0000" stroke-width="8"/>
      <rect id="sample" x="250" y="50" width="80" height="60" fill="#0000ff" stroke="#00ff00" stroke-width="4"/>
    </g>
  </svg>`)
  await expect(page.locator('#line')).toHaveCount(1)
  await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('line')], true))
  await page.locator('#end_marker_list_opts').click()
  await page.locator('#mkr_end_rightarrow').click()
  const arrow = page.locator('#mkr_end_line path')
  await expect(arrow).toHaveAttribute('fill', '#ff0000')
  await page.evaluate(() => {
    const { svgCanvas, topPanel } = window.svgEditor
    svgCanvas.clearSelection()
    svgCanvas.undoMgr.resetUndoStack()
    topPanel.updateContextPanel()
  })
  await expect(page.locator('#tool_undo')).toHaveJSProperty('disabled', true)

  await page.locator('#tool_eyedropper').click()
  await page.locator('#sample').click()
  await page.locator('#line').click({ force: true })
  await expect(page.locator('#line')).toHaveAttribute('stroke', '#00ff00')
  await expect(arrow).toHaveAttribute('fill', '#00ff00')
  await expect(arrow).toHaveAttribute('stroke', '#00ff00')

  // A second click changes nothing, so there is still one step to undo
  await page.locator('#line').click({ force: true })
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())).toBe(1)

  await expect(page.locator('#tool_undo')).toHaveJSProperty('disabled', false)
  await page.locator('#tool_undo').click()
  await expect(page.locator('#line')).toHaveAttribute('stroke', '#ff0000')
  await expect(arrow).toHaveAttribute('fill', '#ff0000')
})

test.describe('the eyedropper on a part of a text', () => {
  const picked = '<rect id="sample" x="450" y="50" width="80" height="60" fill="#00ff00" stroke="#0000ff" stroke-width="3" opacity="0.5"/>'
  const open = (page, parts, styles = '', paint = 'fill="#000000"') => setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    ${styles}
    <defs><path id="curve" d="M50 100 H400"/></defs>
    <g class="layer"><title>Layer 1</title>
      <text id="words" x="50" y="100" font-size="40" font-family="sans-serif" ${paint}>${parts}</text>${picked}
    </g>
  </svg>`)
  const clickPart = async (page) => {
    const { x, y } = await page.locator('#part').evaluate(el => {
      const { x, y, width, height } = el.getExtentOfChar(0)
      const point = new DOMPoint(x + width / 4, y + height / 2).matrixTransform(el.getScreenCTM())
      return { x: point.x, y: point.y }
    })
    await page.mouse.click(x, y)
  }
  const apply = async (page) => {
    await page.locator('#sample').click()
    await page.locator('#tool_eyedropper').click()
    await clickPart(page)
  }
  // Undo may restore attributes in a different order.
  const copyText = page => page.locator('#words').evaluateHandle(el => el.cloneNode(true))
  const expectRestored = async (page, before) => {
    expect(await page.locator('#words').evaluate((el, copy) => el.isEqualNode(copy), before)).toBe(true)
  }
  const undoSteps = page => page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())
  const reopenSource = async page => setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))

  for (const [name, [parts, typed]] of Object.entries({
    'line of a text': ['<tspan id="first" x="50">Hello</tspan><tspan id="part" x="50" dy="1.2em">world</tspan>', 'Hello\nworld'],
    'text on a path': ['<textPath id="part" href="#curve">Hello world</textPath>', 'Hello world'],
    'bold word': ['Hello <tspan id="part" font-weight="bold">world</tspan>', 'Hello world']
  })) {
    test(`changes the whole text for a ${name}`, async ({ page }) => {
      await open(page, parts)
      await expect(page.locator('#part')).toHaveCount(1)
      const before = await copyText(page)
      const content = await page.locator('#words').innerHTML()
      const value = () => page.evaluate(() => {
        window.svgEditor.svgCanvas.selectOnly([document.getElementById('words')], true)
        return document.getElementById('text').value
      })
      expect(await value()).toBe(typed)
      const steps = await undoSteps(page)

      await apply(page)

      const words = page.locator('#words')
      await expect(words).toHaveAttribute('fill', '#00ff00')
      await expect(words).toHaveAttribute('stroke', '#0000ff')
      await expect(words).toHaveAttribute('stroke-width', '3')
      await expect(words).toHaveAttribute('opacity', '0.5')
      // The parts stay as they were, also in the saved file and the text field
      expect(await words.innerHTML()).toBe(content)
      const saved = await page.evaluate(() => {
        const svg = new DOMParser().parseFromString(window.svgEditor.svgCanvas.getSvgString(), 'image/svg+xml')
        return ['words', 'part'].map(id => svg.getElementById(id).getAttribute('fill'))
      })
      expect(saved).toEqual(['#00ff00', null])
      expect(await value()).toBe(typed)

      expect(await undoSteps(page)).toBe(steps + 1)
      await page.locator('#tool_undo').click()
      await expectRestored(page, before)
      await page.locator('#tool_redo').click()
      await expect(words).toHaveAttribute('fill', '#00ff00')
    })
  }

  test('changes the painted part around a plain one', async ({ page }) => {
    await open(page, '<textPath id="path" href="#curve" fill="#ff0000">Hello <tspan id="part" font-weight="bold">world</tspan></textPath>')
    await apply(page)
    await expect(page.locator('#path')).toHaveAttribute('fill', '#00ff00')
    await expect(page.locator('#part')).not.toHaveAttribute('fill')
    await expect(page.locator('#words')).toHaveAttribute('fill', '#000000')
  })

  for (const property of ['fill', 'stroke']) {
    test(`keeps a word's own color separate when its ${property} uses currentColor`, async ({ page }) => {
      await open(page, 'Hello <tspan id="part" color="red">world</tspan>', '', `${property}="currentColor" color="black"`)
      const part = page.locator('#part')
      const words = page.locator('#words')
      await expect(part).toHaveCSS(property, 'rgb(255, 0, 0)')
      const original = await look(words)
      const before = await copyText(page)
      await apply(page)
      expect(await look(words)).toEqual(original)
      expect(await look(part)).toEqual(await look(page.locator('#sample')))
      await page.locator('#tool_undo').click()
      await expectRestored(page, before)
    })
  }

  test('a local color unused by the paint does not split the text', async ({ page }) => {
    await open(page, 'Hello <tspan id="part" color="red">world</tspan>')
    await apply(page)
    await expect(page.locator('#words')).toHaveAttribute('fill', '#00ff00')
    await expect(page.locator('#part')).not.toHaveAttribute('fill')
  })

  for (const [property, value] of Object.entries({
    opacity: '1',
    'fill-opacity': '0.2',
    'stroke-opacity': '0.2',
    'stroke-width': '1',
    'stroke-dasharray': '3 2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'bevel'
  })) {
    test(`keeps a change inside a word with its own ${property}`, async ({ page }) => {
      await open(page, `Hello <tspan id="word" ${property}="${value}"><tspan id="part" font-weight="bold">world</tspan></tspan>`)
      const before = await copyText(page)
      const steps = await undoSteps(page)
      await apply(page)

      await expect(page.locator('#words')).toHaveAttribute('fill', '#000000')
      await expect(page.locator('#part')).not.toHaveAttribute('fill')
      expect(await look(page.locator('#word'))).toEqual(await look(page.locator('#sample')))
      expect(await undoSteps(page)).toBe(steps + 1)
      await page.locator('#tool_undo').click()
      await expectRestored(page, before)
    })
  }

  for (const [name, parts] of Object.entries({
    'a line with a paint of its own': '<tspan x="50">Hello</tspan><tspan id="part" x="50" dy="1.2em" fill="#ff0000">world</tspan>',
    // The eyedropper uses this color to test if the text can repaint a part
    'a word with the test color as its fill': 'Hello <tspan id="part" fill="#123456">world</tspan>',
    'a word with the test color as its outline': 'Hello <tspan id="part" stroke="#123456">world</tspan>',
    'a word with an opacity of its own': 'Hello <tspan id="part" opacity="0.2">world</tspan>',
    'a word explicitly set to full opacity': 'Hello <tspan id="part" opacity="1">world</tspan>',
    'a word with the default stroke width from a style sheet': '<style>.word { stroke-width: 1px }</style>Hello <tspan id="part" class="word">world</tspan>',
    'a word with a color from a style sheet': '<style>.word { fill: #ff0000 }</style>Hello <tspan id="part" class="word">world</tspan>',
    'a word with the color of the text from a style sheet': '<style>.word { fill: #000000 }</style>Hello <tspan id="part" class="word">world</tspan>',
    'a word in a text with a color from a style sheet': '<style>#words { fill: #ff0000 }</style>Hello <tspan id="part">world</tspan>'
  })) {
    test(`changes only ${name}`, async ({ page }) => {
      await open(page, parts)
      await expect(page.locator('#part')).toHaveCount(1)
      const before = await copyText(page)

      await apply(page)

      await expect(page.locator('#part')).toHaveAttribute('fill', '#00ff00')
      await expect(page.locator('#part')).toHaveAttribute('opacity', '0.5')
      await expect(page.locator('#words')).toHaveAttribute('fill', '#000000')
      await expect(page.locator('#words')).not.toHaveAttribute('stroke')
      await expect(page.locator('#words')).not.toHaveAttribute('opacity')
      await page.locator('#tool_undo').click()
      await expectRestored(page, before)
    })
  }

  test('keeps a change inside a word with full opacity in its style', async ({ page }) => {
    await open(page, 'Hello <tspan id="part">world</tspan>')
    const part = page.locator('#part')
    // Opening the file can turn an inline opacity into an attribute.
    await part.evaluate(el => el.style.setProperty('opacity', '1', 'important'))
    await expect(part).not.toHaveAttribute('opacity')
    const before = await copyText(page)
    const steps = await undoSteps(page)

    await apply(page)
    await expect(part).toHaveCSS('opacity', '0.5')
    expect(await part.evaluate(el => el.style.getPropertyPriority('opacity'))).toBe('important')
    await expect(part).toHaveCSS('fill', 'rgb(0, 255, 0)')
    await expect(page.locator('#words')).toHaveAttribute('fill', '#000000')
    await expect(page.locator('#words')).not.toHaveAttribute('opacity')
    expect(await undoSteps(page)).toBe(steps + 1)
    await page.locator('#tool_undo').click()
    await expectRestored(page, before)
    await page.locator('#tool_redo').click()
    await expect(part).toHaveCSS('opacity', '0.5')
  })

  for (const [name, word, selector, priority] of [
    ['word', '<tspan id="part">world</tspan>', '#part', ''],
    ['surrounding span', '<tspan id="word"><tspan id="part" font-weight="bold">world</tspan></tspan>', '#word', '!important']
  ]) {
    test(`keeps the change inside a ${name} with full opacity from a style sheet`, async ({ page }) => {
      await open(page, 'Hello ' + word, `<style>${selector} { opacity: 1 ${priority} }</style>`)
      const target = page.locator(selector)
      await expect(target).not.toHaveAttribute('opacity')
      const before = await copyText(page)
      const steps = await undoSteps(page)

      await apply(page)
      await expect(page.locator('#words')).toHaveAttribute('fill', '#000000')
      await expect(page.locator('#words')).not.toHaveAttribute('opacity')
      await expect(target).toHaveCSS('fill', 'rgb(0, 255, 0)')
      await expect(target).toHaveCSS('opacity', '0.5')
      expect(await target.evaluate(el => el.style.getPropertyPriority('opacity'))).toBe(priority.slice(1))
      await clickPart(page)
      expect(await undoSteps(page)).toBe(steps + 1)
      await page.locator('#tool_undo').click()
      await expectRestored(page, before)
      await page.locator('#tool_redo').click()
      await expect(target).toHaveCSS('opacity', '0.5')
      await reopenSource(page)
      await expect(target).toHaveCSS('opacity', '0.5')
      await expect(page.locator('#words')).not.toHaveAttribute('opacity')
    })
  }

  test('a full opacity rule on plain lines keeps the line breaks editable', async ({ page }) => {
    await open(page, '<tspan x="50">Hello</tspan><tspan id="part" x="50" dy="1.2em">world</tspan>',
      '<style>tspan { opacity: 1 }</style>')
    const before = await copyText(page)
    await apply(page)
    const words = page.locator('#words')
    await expect(words).toHaveAttribute('opacity', '0.5')
    await expect(page.locator('#part')).not.toHaveAttribute('opacity')
    await words.evaluate(el => window.svgEditor.svgCanvas.selectOnly([el], true))
    await expect(page.locator('#text')).toHaveValue('Hello\nworld')
    await page.locator('#tool_undo').click()
    await expectRestored(page, before)
  })

  test('applies the sampled opacity to both lines when a style sheet sets it on the text', async ({ page }) => {
    await open(page, '<tspan x="50">Hello</tspan><tspan id="part" x="50" dy="1.2em">world</tspan>',
      '<style>#words { opacity: 1 !important }</style>')
    const words = page.locator('#words')
    const before = await copyText(page)
    const check = async () => {
      await expect(words).toHaveCSS('opacity', '0.5')
      await expect(page.locator('#part')).not.toHaveAttribute('opacity')
      await words.evaluate(el => window.svgEditor.svgCanvas.selectOnly([el], true))
      await expect(page.locator('#text')).toHaveValue('Hello\nworld')
    }
    await apply(page)
    await check()
    await page.locator('#tool_undo').click()
    await expectRestored(page, before)
    await page.locator('#tool_redo').click()
    await reopenSource(page)
    await check()
  })

  test('repaints a line of a text with a color from a style sheet', async ({ page }) => {
    await open(page, '<style>#words { fill: #ff0000 }</style><tspan id="part" x="50">Hello</tspan>')
    await expect(page.locator('#part')).toHaveCSS('fill', 'rgb(255, 0, 0)')
    await apply(page)
    await expect(page.locator('#part')).toHaveCSS('fill', 'rgb(0, 255, 0)')
  })
})

for (const offset of ['-5', '0']) {
  test(`the eyedropper applies a dash offset of ${offset} and restores the old position on undo`, async ({ page }) => {
    const sample = `<g stroke="black" stroke-dasharray="12 8" stroke-dashoffset="${offset}">${source}</g>`
    await setSvgSource(page, wrap(sample).replace(target, target.replace('<rect', '<rect stroke-dashoffset="7"')))
    await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('sample')], true))
    const painted = page.locator('#painted')
    await page.locator('#tool_eyedropper').click()
    await painted.click()
    const position = () => painted.evaluate(el => getComputedStyle(el).strokeDashoffset)
    expect(await position()).toBe(offset + 'px')
    await page.locator('#tool_undo').click()
    await expect(painted).toHaveAttribute('stroke-dashoffset', '7')
    await page.locator('#tool_redo').click()
    expect(await position()).toBe(offset + 'px')
  })
}

test('dash position overrides CSS and undo restores the target style', async ({ page }) => {
  const sample = `<g stroke="black" stroke-dasharray="12 8" stroke-dashoffset="4pt">${source}</g>`
  await setSvgSource(page, wrap(sample).replace('<svg ', '<svg viewBox="0 0 480 360" '))
  const painted = page.locator('#painted')
  await painted.evaluate(el => { el.style.cssText = 'stroke-dashoffset: 7px !important; opacity: 0.8' })
  const original = await painted.getAttribute('style')
  const offset = await page.locator('#sample').evaluate(el => getComputedStyle(el).strokeDashoffset)
  await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('sample')], true))
  await page.locator('#tool_eyedropper').click()
  await painted.click()
  await expect(painted).toHaveCSS('stroke-dashoffset', offset)
  await page.locator('#tool_undo').click()
  await expect(painted).toHaveAttribute('style', original)
  await page.locator('#tool_redo').click()
  await expect(painted).toHaveCSS('stroke-dashoffset', offset)
})

for (const pattern of ['none', '12 8']) {
  test(`the eyedropper applies ${pattern} over a CSS dash pattern in one undo step`, async ({ page }) => {
    const sample = `<g stroke="black" stroke-dasharray="${pattern}" stroke-dashoffset="3">${source}</g>`
    await setSvgSource(page, wrap(sample))
    const painted = page.locator('#painted')
    await painted.evaluate(el => { el.style.cssText = 'stroke-dasharray: 2px 4px !important; stroke-dashoffset: 7px' })
    const original = await painted.getAttribute('style')
    const expected = await page.locator('#sample').evaluate(el => getComputedStyle(el).strokeDasharray)
    await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('sample')], true))
    await page.locator('#tool_eyedropper').click()
    await painted.click()
    await expect(painted).toHaveCSS('stroke-dasharray', expected)
    if (pattern !== 'none') await expect(painted).toHaveCSS('stroke-dashoffset', '3px')
    await page.locator('#tool_undo').click()
    await expect(painted).toHaveAttribute('style', original)
    await page.locator('#tool_redo').click()
    await expect(painted).toHaveCSS('stroke-dasharray', expected)
  })
}

test('undo restores an explicitly empty style after overriding a stylesheet dash', async ({ page }) => {
  await setSvgSource(page, wrap(`<style>#painted { stroke-dasharray: 2px 4px }</style>${source}`))
  const painted = page.locator('#painted')
  await painted.evaluate(el => el.setAttribute('style', ''))
  await expect(painted).toHaveCSS('stroke-dasharray', '2px, 4px')
  await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('sample')], true))
  await page.locator('#tool_eyedropper').click()
  await painted.click()
  await expect(painted).toHaveCSS('stroke-dasharray', 'none')
  await page.locator('#tool_undo').click()
  await expect(painted).toHaveAttribute('style', '')
  await expect(painted).toHaveCSS('stroke-dasharray', '2px, 4px')
})

test('the eyedropper copies the miter limit that keeps sharp joins pointed', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g fill="none" stroke="black" stroke-width="6" stroke-linejoin="miter">
      <g stroke-miterlimit="10"><path id="sample" d="M60 150L80 50L100 150"/></g>
      <path id="painted" fill="blue" d="M220 150L240 50L260 150" stroke-miterlimit="2"/>
    </g>
  </svg>`)
  const painted = page.locator('#painted')
  await expect(page.locator('#sample')).toHaveCSS('stroke-miterlimit', '10')
  await expect(painted).toHaveCSS('stroke-miterlimit', '2')
  await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('sample')], true))
  await page.locator('#tool_eyedropper').click()
  await painted.click()
  await expect(painted).toHaveCSS('stroke-miterlimit', '10')
  await page.locator('#tool_undo').click()
  await expect(painted).toHaveAttribute('stroke-miterlimit', '2')
  await page.locator('#tool_redo').click()
  await expect(painted).toHaveCSS('stroke-miterlimit', '10')
})
