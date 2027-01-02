import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const xhtml = 'xmlns="http://www.w3.org/1999/xhtml"'

// Labels as draw.io and Mermaid write them
const drawings = {
  'draw.io': `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">
    <rect id="box" x="40" y="100" width="120" height="60" fill="#dae8fc" stroke="#6c8ebf"/>
    <switch>
      <foreignObject width="100%" height="100%" style="overflow: visible; text-align: left;">
        <div ${xhtml} style="display: flex; align-items: unsafe center; justify-content: unsafe center; width: 118px; height: 1px; padding-top: 130px; margin-left: 41px;">
          <div style="box-sizing: border-box; font-size: 0px; text-align: center;">
            <div class="label" style="display: inline-block; font-size: 12px; font-family: Helvetica; color: #ff0000; line-height: 1.2; pointer-events: all;">Hello</div>
          </div>
        </div>
      </foreignObject>
      <text x="100" y="134" text-anchor="middle">Hello</text>
    </switch>
  </svg>`,
  Mermaid: `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="0 0 300 200">
    <style>p { margin: 0; }</style>
    <rect id="box" x="40" y="60" width="200" height="72" fill="#ececff"/>
    <foreignObject x="40" y="72" width="200" height="48">
      <div ${xhtml} style="display: table-cell; white-space: break-spaces; line-height: 1.5; max-width: 200px; text-align: center; width: 200px;"
        ><p class="label" style="color: #ff0000; font-size: 16px;">A label that is too long for one line</p></div>
    </foreignObject>
  </svg>`
}

// The same place, in the words of a label that does not depend on the direction of the text
drawings['draw.io with logical properties'] = drawings['draw.io']
  .replace('margin-left', 'margin-inline-start').replace('padding-top', 'padding-block-start')

const look = page => page.locator('#svgcontent').evaluate(svg => {
  const label = svg.querySelector('.label')
  const range = document.createRange()
  range.selectNodeContents(label)
  const text = range.getBoundingClientRect()
  const box = svg.querySelector('#box').getBoundingClientRect()
  return {
    // Fonts differ a little, so allow a few pixels
    centered: Math.abs(text.x + text.width / 2 - box.x - box.width / 2) < 3 &&
      Math.abs(text.y + text.height / 2 - box.y - box.height / 2) < 3,
    color: getComputedStyle(label).color,
    size: getComputedStyle(label).fontSize
  }
})

for (const [program, source] of Object.entries(drawings)) {
  test(`labels from ${program} keep their place and look when opening and saving`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, source.replace('<rect', '<g id="group">$&').replace(/<\/svg>$/, '</g>$&'))
    const expected = { centered: true, color: 'rgb(255, 0, 0)', size: program === 'Mermaid' ? '16px' : '12px' }
    expect(await look(page)).toEqual(expected)

    // A click on a group removes the styles that the editor added to its elements
    await page.locator('#svgcontent #box').click({ position: { x: 5, y: 5 }, force: true })
    expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements().map(elem => elem.id))).toEqual(['group'])
    expect(await look(page)).toEqual(expected)

    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    await page.reload()
    await setSvgSource(page, saved)
    expect(await look(page)).toEqual(expected)
  })
}

const drawing = (labels, content = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
  ${content}
  <foreignObject x="50" y="50" width="100" height="50" style="overflow: visible">
    ${labels.map(style => `<div ${xhtml} style="${style}">Label</div>`).join('')}
  </foreignObject>
</svg>`

// Opens a drawing twice: as it is, and as the editor saves it
const openAndReopen = async (page, source, check) => {
  await setSvgSource(page, source)
  await check()
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await setSvgSource(page, drawing([]))
  await setSvgSource(page, saved)
  await check()
}

// Opens a drawing and returns the files that its labels request
const openAndListRequests = async (page, labels, sheet, content = '') => {
  const requests = []
  await page.route(/outside/, route => {
    requests.push(route.request().url())
    return route.abort()
  })
  await openAndReopen(page, drawing(labels, `<style>${sheet}</style>${content}`), async () => {
    await expect(page.locator('#svgcontent foreignObject > div')).toHaveCount(labels.length)
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  })
  return requests
}

test('labels request no file that they name', async ({ page }) => {
  await visitAndApproveStorage(page)
  // Every property that this browser knows, so the test also finds the ones that a list forgets
  const names = await page.evaluate(() => {
    const names = []
    for (const key in document.body.style) {
      const name = key.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`).replace(/^(webkit|moz)-/, '-$1-')
      if (CSS.supports(name, 'var(--file)')) names.push(name)
    }
    return names
  })
  expect(names).toEqual(expect.arrayContaining(['background', 'background-image', 'border-image', 'content', 'list-style']))
  const pictures = ['url(https://example.com/outside-a.png)', String.raw`u\72l(https://example.com/outside-b.png)`, "image-set('https://example.com/outside-c.png' 1x)"]
  const labels = [
    ...names.map(name => `${name}: url(https://example.com/outside-${name}.png)`),
    ...pictures.map(value => `--picture: ${value}`)
  ]
  expect(await openAndListRequests(page, labels, 'div { background-image: var(--picture) }')).toEqual([])
  // Here the style sheet names the file
  expect(await openAndListRequests(page, names.map(name => `${name}: var(--file)`), ':root { --file: url(https://example.com/outside.png) }')).toEqual([])
})

test('labels do not make a style sheet request a file', async ({ page }) => {
  await visitAndApproveStorage(page)
  const requests = await openAndListRequests(page, [
    '--picture: var(--file)', "--string: 'outside-string.png'", '--size: 1x',
    'font-family: Outside', 'font: 12px Arial, outside', String.raw`font-family: '\4f utside'`, 'font-family: var(--name)', '--font: Outside',
    'font-family: Outside, Arial'
  ], `
    :root { --file: url(https://example.com/outside-variable.png); --name: Outside }
    @font-face { font-family: Outside; src: url(https://example.com/outside.woff2) }
    div { background-image: var(--picture); font-family: var(--font) }
    div::before { content: image-set(var(--string) 1x) }
    div::after { content: image-set(url(https://example.com/outside-size.png) var(--size)) }
  `, `<foreignObject x="50" y="150" width="100" height="50"><font ${xhtml} face="Arial, Outside">Label</font></foreignObject>`)
  expect(requests).toEqual([])
  await expect(page.locator('#svgcontent foreignObject > div').last()).toHaveCSS('font-family', 'Arial')
})

test('labels keep a margin that differs on one side', async ({ page }) => {
  await visitAndApproveStorage(page)
  // A browser cannot write the other three sides one by one
  await openAndReopen(page, drawing(['--gap: 10px; margin: var(--gap); margin-left: 41px']), async () => {
    await expect(page.locator('#svgcontent foreignObject > div')).toHaveCSS('margin', '10px 10px 10px 41px')
  })
})

test('labels stay on the canvas and do not cover the editor', async ({ page }) => {
  await visitAndApproveStorage(page)
  const look = () => page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.selectOnly([document.querySelector('#svgcontent #box')], true)
    const area = document.getElementById('workarea')
    const { left, right, top, bottom } = area.getBoundingClientRect()
    const covered = []
    for (let x = 4; x < window.innerWidth; x += 8) {
      for (let y = 4; y < window.innerHeight; y += 8) {
        const isCanvas = x >= left && x <= right && y >= top && y <= bottom
        if (!isCanvas && document.elementFromPoint(x, y)?.closest('#svgcontent')) covered.push([x, y])
      }
    }
    const grip = document.getElementById('selectorGrip_resize_se').getBoundingClientRect()
    return {
      covered,
      grip: document.elementFromPoint(grip.x + grip.width / 2, grip.y + grip.height / 2).id,
      scrollSize: [area.scrollWidth, area.scrollHeight]
    }
  })
  const box = '<rect id="box" x="100" y="100" width="200" height="100"/>'
  await setSvgSource(page, drawing([], box))
  const { scrollSize } = await look()
  const huge = 'width: 9000px; height: 9000px; background: red'
  await openAndReopen(page, drawing([
    `position: fixed; inset: 0; z-index: 2147483647; ${huge}`,
    `position: absolute; left: -4000px; top: -4000px; z-index: 2147483647; ${huge}`,
    `margin: -4000px; ${huge}`,
    `transform: translate3d(-4000px, -4000px, 999px); ${huge}`,
    'border: 4000px solid red; margin: -4000px; outline: 4000px solid red; box-shadow: 0 0 0 4000px red'
  ], box), async () => {
    expect(await look()).toEqual({ covered: [], grip: 'selectorGrip_resize_se', scrollSize })
    await page.locator('#tool_line').click()
    expect(await page.evaluate(() => window.svgEditor.svgCanvas.getMode())).toBe('line')
    await page.locator('#tool_select').click()
  })
})
