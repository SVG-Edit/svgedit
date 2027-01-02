import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const select = (page, id) => page.evaluate((id) => {
  window.svgEditor.svgCanvas.selectOnly([document.getElementById(id)], true)
}, id)

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <style>
      .heading {
        font: italic bold 44px monospace; text-anchor: middle;
        letter-spacing: 3px; word-spacing: 5px
      }
    </style>
    <g class="layer">
      <title>Layer 1</title>
      <text id="styled" class="heading" x="200" y="60">A heading</text>
      <g font-family="Serif" font-size="30" font-weight="700" text-anchor="end">
        <text id="inside" x="200" y="120">In a group</text>
      </g>
      <text id="plain" x="20" y="180" font-family="Serif" font-size="24">Plain</text>
      <g font-weight="400"><text id="bolder" class="heading" font-size="12" x="20" y="240" font-weight="bolder">Bolder</text></g>
    </g>
  </svg>`)
  await expect(page.locator('#styled')).toHaveCount(1)
})

const expectPanel = async (page, { font, size, anchor, letters = '0', words = '0', bold, italic }) => {
  await expect(page.locator('#tool_font_family')).toHaveJSProperty('value', font)
  await expect(page.locator('#font_size')).toHaveJSProperty('value', size)
  await expect(page.locator('#tool_text_anchor')).toHaveAttribute('value', anchor)
  await expect(page.locator('#tool_letter_spacing')).toHaveJSProperty('value', letters)
  await expect(page.locator('#tool_word_spacing')).toHaveJSProperty('value', words)
  await expect(page.locator('#tool_bold')).toHaveJSProperty('pressed', bold)
  await expect(page.locator('#tool_italic')).toHaveJSProperty('pressed', italic)
}

test('the text panel shows the style of a class', async ({ page }) => {
  await select(page, 'styled')
  await expectPanel(page, {
    font: 'Monospace', size: '44', anchor: 'middle', letters: '3', words: '5', bold: true, italic: true
  })
  await select(page, 'plain')
  await expectPanel(page, { font: 'Serif', size: '24', anchor: 'start', bold: false, italic: false })
})

test('one click on Bold makes text regular when its group is bold', async ({ page }) => {
  await select(page, 'inside')
  await expectPanel(page, { font: 'Serif', size: '30', anchor: 'end', bold: true, italic: false })
  await page.locator('#tool_bold').click()
  await expect(page.locator('#inside')).toHaveCSS('font-weight', '400')
  await expect(page.locator('#tool_bold')).toHaveJSProperty('pressed', false)
})

test('the text panel shows the drawn style when a class overrides an attribute', async ({ page }) => {
  await select(page, 'bolder')
  await expectPanel(page, {
    font: 'Monospace', size: '44', anchor: 'middle', letters: '3', words: '5', bold: true, italic: true
  })
})

test('undo restores the default spacing option for text length', async ({ page }) => {
  await page.locator('#plain').evaluate(text => text.setAttribute('textLength', '150'))
  await select(page, 'plain')
  const adjust = page.locator('#tool_length_adjust select')
  expect.soft(await adjust.inputValue()).toBe('spacing')
  await adjust.selectOption('spacingAndGlyphs')
  await expect(page.locator('#plain')).toHaveAttribute('lengthAdjust', 'spacingAndGlyphs')
  await page.locator('#tool_undo').click()
  await expect(page.locator('#plain')).not.toHaveAttribute('lengthAdjust')
  await expect(adjust).toHaveValue('spacing')
})

for (const [tool, property, normal, original] of [
  ['bold', 'font-weight', '400', '700'],
  ['italic', 'font-style', 'normal', 'italic']
]) {
  test(`turning off ${tool} overrides a CSS font shorthand in one undo step`, async ({ page }) => {
    const text = page.locator('#styled')
    await text.evaluate((node, name) => node.setAttribute(name, 'normal'), property)
    await select(page, 'styled')
    await text.evaluate(node => {
      const selector = window.svgEditor.svgCanvas.selectorManager.requestSelector(node)
      const resize = selector.resize.bind(selector)
      selector.resize = (...args) => {
        window.fontResized = true
        return resize(...args)
      }
    })
    await page.locator('#tool_' + tool).click()
    await expect.poll(() => page.evaluate(() => window.fontResized)).toBe(true)
    await expect(text).toHaveCSS(property, normal)
    await expect(text).toHaveCSS('font-size', '44px')
    await page.locator('#tool_undo').click()
    await expect(text).toHaveCSS(property, original)
    await expect(text).toHaveAttribute(property, 'normal')
    await page.locator('#tool_redo').click()
    await expect(text).toHaveCSS(property, normal)
  })
}

for (const [method, property, value, expected, original] of [
  ['setFontFamily', 'font-family', 'Serif', 'serif', 'monospace'],
  ['setFontSize', 'font-size', '28', '28px', '44px'],
  ['setTextAnchor', 'text-anchor', 'end', 'end', 'middle'],
  ['setLetterSpacing', 'letter-spacing', '2', '2px', '3px'],
  ['setWordSpacing', 'word-spacing', '6', '6px', '5px']
]) {
  test(`editing ${property} overrides the class even when the attribute matches`, async ({ page }) => {
    const text = page.locator('#styled')
    await text.evaluate((node, [name, value]) => node.setAttribute(name, value), [property, value])
    await select(page, 'styled')
    await page.evaluate(([method, value]) => window.svgEditor.svgCanvas[method](value), [method, value])
    expect(await text.evaluate((node, name) => getComputedStyle(node).getPropertyValue(name), property)).toBe(expected)
    await expect(text).toHaveCSS('font-weight', '700')
    await page.locator('#tool_undo').click()
    await expect(text).toHaveCSS(property, original)
    await expect(text).toHaveAttribute(property, value)
    await page.locator('#tool_redo').click()
    await expect(text).toHaveCSS(property, expected)
  })
}
