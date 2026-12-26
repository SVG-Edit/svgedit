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
        <select name="choice"><option value="a">A</option><option value="b" selected="selected">B</option></select>
        <button type="button">Send</button>
      </div>
    </foreignObject>
  </svg>`)

  const check = async () => {
    const root = page.locator('#svgcontent foreignObject')
    await expect(root.locator('b')).toHaveText('one')
    await expect(root.locator('label')).toHaveAttribute('for', 'name')
    const input = root.locator('input')
    await expect(input).toHaveValue('Ada')
    await expect(input).toHaveAttribute('placeholder', 'Your name')
    expect(await input.getAttribute('onclick')).toBeNull()
    await expect(root.locator('select')).toHaveValue('b')
    await expect(root.locator('button')).toHaveText('Send')
  }
  await check()

  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await page.reload()
  await setSvgSource(page, saved)
  await check()
})
