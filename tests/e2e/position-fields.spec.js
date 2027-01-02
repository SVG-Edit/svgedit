import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const open = async (page, markup) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <defs><rect id="square" width="40" height="40"/></defs>
    <g class="layer"><title>Layer 1</title>${markup}</g>
  </svg>`)
  await expect(page.locator('#shape')).toHaveCount(1)
}
const select = (page) => page.evaluate(() => {
  window.svgEditor.svgCanvas.selectOnly([document.getElementById('shape')], true)
})
const fields = (page) => page.evaluate(() =>
  ['selected_x', 'selected_y'].map(id => document.getElementById(id).value))

for (const [name, markup] of Object.entries({
  rectangle: '<rect id="shape" width="50" height="50"/>',
  text: '<text id="shape" font-size="20" transform="translate(60 70)">Hello</text>',
  'linked shape': '<use id="shape" href="#square"/>'
})) {
  test(`the position fields show 0 for a ${name} without a position`, async ({ page }) => {
    await open(page, markup)
    await select(page)
    expect(await fields(page)).toEqual(['0', '0'])
  })
}

for (const [name, markup] of [
  ['switch', '<switch id="shape"><rect x="60" y="70" width="50" height="50"/></switch>'],
  // A link around a single shape selects the shape
  ['a', '<a id="shape"><rect x="60" y="70" width="50" height="50"/><rect x="70" y="80" width="50" height="50"/></a>']
]) {
  test(`the position fields show and move the contents of <${name}>`, async ({ page }) => {
    await open(page, markup)
    await select(page)
    expect(await fields(page)).toEqual(['60', '70'])

    const left = () => page.locator('#shape rect').first().evaluate(elem => elem.getBoundingClientRect().x)
    const before = await left()
    await page.locator('#selected_x input').fill('200')
    await page.locator('#selected_x input').press('Enter')
    await expect.poll(async () => Math.round(await left() - before)).toBe(140)
    await expect(page.locator('#shape')).not.toHaveAttribute('x')
  })
}

test('the position fields convert percentages and units when the unit is not px', async ({ page }) => {
  await open(page, `<rect id="shape" x="10%" y="1in" width="50" height="50"/>
    <text id="words" x="96 120" y="48">Hi</text>`)
  await page.evaluate(() => {
    window.svgEditor.configObj.curConfig.baseUnit = 'in'
    window.svgEditor.svgCanvas.setConfig(window.svgEditor.configObj.curConfig)
  })
  await select(page)
  const [x, y] = (await fields(page)).map(Number)
  expect(x).toBeCloseTo(64 / 96, 2)
  expect(y).toBeCloseTo(1, 2)

  await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('words')], true))
  expect((await fields(page)).map(Number)).toEqual([1, 0.5])
})

test('selecting a link shows its position when the unit is not px', async ({ page }) => {
  await open(page, '<a id="shape"><rect x="96" y="48" width="50" height="50"/><rect x="100" y="50" width="50" height="50"/></a>')
  await page.evaluate(() => {
    window.svgEditor.configObj.curConfig.baseUnit = 'in'
    window.svgEditor.svgCanvas.setConfig(window.svgEditor.configObj.curConfig)
  })
  await select(page)
  expect((await fields(page)).map(Number)).toEqual([1, 0.5])
})

test('position arrows step through zero and back from negative coordinates', async ({ page }) => {
  await open(page, '<rect id="shape" x="1" y="-10" width="50" height="50"/>')
  await select(page)
  const x = page.locator('#selected_x input')
  await x.press('ArrowDown')
  await expect(x).toHaveValue('0')
  await x.press('ArrowDown')
  await expect(page.locator('#shape')).toHaveAttribute('x', '-1')
  await page.locator('#selected_y #upButton').click()
  await expect(page.locator('#shape')).toHaveAttribute('y', '-9')
})

for (const [context, markup, value, expected] of [
  ['font size', '<g font-size="40"><rect id="shape" x="10" width="50" height="50"/></g>', '2em', 80],
  ['viewport', '<svg width="200" height="100"><rect id="shape" x="10" width="50" height="50"/></svg>', '25%', 50]
]) {
  test(`a typed position uses the selected shape's ${context}`, async ({ page }) => {
    await open(page, markup)
    await select(page)
    const x = page.locator('#selected_x input')
    await x.fill(value)
    await x.press('Enter')
    const shape = page.locator('#shape')
    expect(await shape.evaluate(rect => rect.getBBox().x)).toBe(expected)
    await page.locator('#tool_undo').click()
    await expect(shape).toHaveAttribute('x', '10')
  })
}
