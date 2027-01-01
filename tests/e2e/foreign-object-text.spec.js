import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('opening and saving keep spaces and line breaks in embedded HTML', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200">
    <foreignObject width="320" height="200">
      <div xmlns="http://www.w3.org/1999/xhtml">
        <p>Order <span>one</span> <span>two</span> now</p>
        <pre>  line one\n  <span>line two</span>  </pre>
      </div>
    </foreignObject>
  </svg>`)

  const readText = () => page.locator('#svgcontent foreignObject p, #svgcontent foreignObject pre').allTextContents()
  const expected = ['Order one two now', '  line one\n  line two  ']
  expect(await readText()).toEqual(expected)

  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await page.reload()
  await setSvgSource(page, saved)
  expect(await readText()).toEqual(expected)
})

test('opening and saving keep form and inline HTML elements in a foreignObject', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200">
    <foreignObject width="320" height="200">
      <div xmlns="http://www.w3.org/1999/xhtml">
        <p>Order <b>one</b> now</p>
        <label for="name">Name</label>
        <input id="name" type="text" value="Ada" placeholder="Your name" onclick="alert(1)"/>
        <input name="agree" type="checkbox" checked="checked"/>
        <textarea name="notes">hello</textarea>
        <select name="choice" multiple="multiple"><option value="a">A</option><option value="b" selected="selected">B</option></select>
        <button type="submit">Send</button>
      </div>
    </foreignObject>
  </svg>`)

  const check = async () => {
    const root = page.locator('#svgcontent foreignObject')
    await expect(root.locator('b')).toHaveText('one')
    await expect(root.locator('label')).toHaveAttribute('for', 'name')
    const input = root.locator('input#name')
    await expect(input).toHaveValue('Ada')
    await expect(input).toHaveAttribute('placeholder', 'Your name')
    expect(await input.getAttribute('onclick')).toBeNull()
    await expect(root.locator('select')).toHaveValues(['b'])
    await expect(root.locator('button')).toHaveText('Send')
    // A submit control in a drawing must not submit a host form
    await expect(root.locator('button')).toHaveAttribute('type', 'button')
  }
  await check()

  // Edits made after opening must survive saving and reopening
  const root = page.locator('#svgcontent foreignObject')
  await root.locator('input#name').fill('Grace')
  // The canvas intercepts clicks for selection, so toggle the property
  await root.locator('input[name="agree"]').evaluate(el => { el.checked = false })
  await root.locator('textarea').fill('edited')
  await root.locator('select').selectOption(['a', 'b'])

  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await page.reload()
  await setSvgSource(page, saved)
  const reopened = page.locator('#svgcontent foreignObject')
  await expect(reopened.locator('b')).toHaveText('one')
  await expect(reopened.locator('input#name')).toHaveValue('Grace')
  await expect(reopened.locator('input[name="agree"]')).not.toBeChecked()
  await expect(reopened.locator('textarea')).toHaveValue('edited')
  await expect(reopened.locator('select')).toHaveValues(['a', 'b'])
  await expect(reopened.locator('button')).toHaveAttribute('type', 'button')
})

test('embedded controls keep explicit and referenced names when a drawing is reopened', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="120">
    <text id="report" y="20">Sales</text>
    <text id="period" y="40">Q1</text>
    <text id="help" y="60">Show details for</text>
    <foreignObject x="160" width="140" height="80">
      <div xmlns="http://www.w3.org/1999/xhtml">
        <input type="text" aria-label="Email"/>
        <button aria-labelledby="report period" aria-describedby="help period">Go</button>
      </div>
    </foreignObject>
  </svg>`)
  const saved = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.changeSelectedAttribute('id', 'quarter', [document.getElementById('period')])
    return canvas.getSvgString()
  })
  await page.reload()
  await setSvgSource(page, saved)
  const controls = page.locator('#svgcontent foreignObject')
  await expect(controls.locator('input')).toHaveAccessibleName('Email')
  const button = controls.locator('button')
  await expect(button).toHaveAccessibleName('Sales Q1')
  await expect(button).toHaveAccessibleDescription('Show details for Q1')
})

const html = 'xmlns="http://www.w3.org/1999/xhtml"'
for (const [name, content] of Object.entries({
  'a paragraph in a body': `<body ${html}><p>Order <span>one</span> <span>two</span> now</p></body>`,
  'text in an unsupported element': `<section ${html}>Order <span>one</span> <span>two</span> now</section>`,
  'text right in the foreignObject': `Order <span ${html}>one</span> <span ${html}>two</span> now`
})) {
  test(`opening and saving keep ${name}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    const check = async () => {
      // An element without the HTML namespace is not drawn
      const widths = await page.locator('#svgcontent foreignObject span').evaluateAll(spans => spans.map(span => span.getBoundingClientRect().width))
      expect(widths).toHaveLength(2)
      expect(Math.min(...widths)).toBeGreaterThan(5)
      expect((await page.locator('#svgcontent foreignObject').textContent()).trim()).toBe('Order one two now')
    }
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200">
      <g class="layer"><title>Layer 1</title>
        <foreignObject width="320" height="200">${content}</foreignObject>
      </g>
    </svg>`)
    await check()

    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    await page.reload()
    await setSvgSource(page, saved)
    await check()
    expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())).toBe(saved)
  })
}

test('opening and saving keep the values and constraints of embedded controls', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="280">
    <foreignObject width="420" height="280"><div xmlns="http://www.w3.org/1999/xhtml">
      <input type="range" min="100" max="200" step="0.5" value="145.5"/>
      <input type="text" readonly="" value="Reference"/>
      <textarea readonly="readonly">Read only</textarea>
      <select size="3">
        <optgroup label="Zones"><option label="North" value="n" selected="">N</option>
          <option disabled="" value="s">South</option></optgroup>
      </select>
    </div></foreignObject>
  </svg>`)
  const root = page.locator('#svgcontent foreignObject')
  const check = async () => {
    await expect(root.locator('input[type=range]')).toHaveValue('145.5')
    await expect(root.locator('input[type=text]')).not.toBeEditable()
    await expect(root.locator('textarea')).not.toBeEditable()
    await expect(root.locator('select')).toHaveJSProperty('size', 3)
    await expect(root.locator('optgroup')).toHaveAttribute('label', 'Zones')
    await expect(root.locator('option[value=n]')).toHaveJSProperty('label', 'North')
    await expect(root.locator('option[value=s]')).toBeDisabled()
    await expect(root.locator('select')).toHaveValue('n')
  }
  await check()
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await page.reload()
  await setSvgSource(page, saved)
  await check()
})

test('an imported label targets its own checkbox when the drawing already uses the ID', async ({ page }) => {
  await visitAndApproveStorage(page)
  const form = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80">
    <foreignObject width="160" height="80">
      <div xmlns="http://www.w3.org/1999/xhtml">
        <label for="flag">Done</label><input type="checkbox" id="flag"/>
      </div>
    </foreignObject>
  </svg>`
  await setSvgSource(page, form)
  await page.evaluate(svg => window.svgEditor.svgCanvas.importSvgAsShapes(svg), form)
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await page.goto('data:image/svg+xml,' + encodeURIComponent(saved))
  await page.locator('label').last().evaluate(label => label.click())
  expect(await page.locator('input').evaluateAll(inputs => inputs.map(input => input.checked))).toEqual([false, true])
})
