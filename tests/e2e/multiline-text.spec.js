import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const lines = (page) => page.locator('#words').evaluate(el => el.children.length
  ? [...el.children].map(line => line.textContent)
  : [el.textContent])
const box = (page, selector) => page.locator(selector).evaluate(el => {
  const { x, y, width, height } = el.getBoundingClientRect()
  return { x, y, width, height }
})
// Where the cursor is in the text: its line, from 0, and its x
const cursor = (page) => page.evaluate(() => {
  const { x, y, height } = document.getElementById('text_cursor').getBoundingClientRect()
  const text = document.getElementById('words').getBoundingClientRect()
  const { a: zoom } = document.getElementById('words').getScreenCTM()
  return { x, line: Math.round((y - text.y) / (30 * 1.2 * zoom)), height }
})

test.describe('Text with several lines', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer"><title>Layer 1</title>
        <text id="words" x="200" y="120" font-size="30" font-family="serif" text-anchor="middle" xml:space="preserve">Hello</text>
      </g>
    </svg>`)
  })

  // Playwright can miss a tspan in Firefox. Aim before the midpoint of the
  // first character so a drag includes it, even when the text is rotated.
  const firstLetter = page => page.locator('#words').evaluate(el => {
    const { x, y, width, height } = el.getExtentOfChar(0)
    const point = new DOMPoint(x + width / 4, y + height / 2).matrixTransform(el.getScreenCTM())
    return { x: point.x, y: point.y }
  })
  const edit = async (page) => {
    const { x, y } = await firstLetter(page)
    await page.mouse.dblclick(x, y)
    await expect(page.locator('#text')).toBeFocused()
    // At the end of the last line
    await page.locator('#text').evaluate(el => el.setSelectionRange(el.value.length, el.value.length))
  }
  const finish = (page) => page.evaluate(() => window.svgEditor.svgCanvas.textActions.toSelectMode(true))
  const type = async (page, value) => {
    await edit(page)
    await page.keyboard.type(value)
    await finish(page)
  }

  test('Enter starts a new line and Backspace joins the lines again', async ({ page }) => {
    const before = await box(page, '#words')
    await edit(page)
    await page.keyboard.type('\nbig world')
    expect(await lines(page)).toEqual(['Hello', 'big world'])
    const after = await box(page, '#words')
    expect(after.height).toBeGreaterThan(before.height * 1.8)
    expect(Math.abs(after.y - before.y)).toBeLessThan(1)
    for (let i = 0; i < 10; i++) await page.keyboard.press('Backspace')
    expect(await page.locator('#words').innerHTML()).toBe('Hello')
  })

  test('the cursor follows the arrow keys across lines, also empty ones', async ({ page }) => {
    await edit(page)
    await page.keyboard.type('\n\nworld')
    expect((await cursor(page)).line).toBe(2)
    await page.keyboard.press('ArrowUp')
    const empty = await cursor(page)
    expect(empty.line).toBe(1)
    expect(empty.height).toBeGreaterThan(20)
    await page.keyboard.press('ArrowUp')
    expect((await cursor(page)).line).toBe(0)
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowLeft' : 'Home')
    await page.keyboard.type('X')
    expect(await lines(page)).toEqual(['XHello', '', 'world'])
  })

  test('a click puts the cursor on the clicked line', async ({ page }) => {
    await type(page, '\nworld\n\nlast one')
    await edit(page)
    const text = await box(page, '#words')
    const step = text.height / 4
    // The right end of the second line, then the empty third line
    await page.mouse.click(text.x + text.width - 2, text.y + step * 1.5)
    await page.keyboard.type('!')
    expect(await lines(page)).toEqual(['Hello', 'world!', '', 'last one'])
    await page.mouse.click(text.x + text.width / 2, text.y + step * 2.5)
    await page.keyboard.type('new')
    expect(await lines(page)).toEqual(['Hello', 'world!', 'new', 'last one'])
  })

  test('dragging selects text on several lines', async ({ page }) => {
    await type(page, '\nworld')
    await edit(page)
    const text = await box(page, '#words')
    const { x, y } = await firstLetter(page)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(text.x + text.width / 2, text.y + text.height / 2)
    await page.mouse.move(text.x + text.width + 5, text.y + text.height * 0.75)
    await page.mouse.up()
    const selection = await box(page, '#text_selectblock')
    expect(selection.height).toBeGreaterThan(text.height * 0.9)
    await page.keyboard.type('Bye')
    expect(await lines(page)).toEqual(['Bye'])
  })

  test('undo and redo handle an edit as one step', async ({ page }) => {
    await type(page, '\nworld\n\nagain')
    await page.locator('#tool_undo').click()
    expect(await lines(page)).toEqual(['Hello'])
    await page.locator('#tool_redo').click()
    expect(await lines(page)).toEqual(['Hello', 'world', '', 'again'])
    // Typing goes on from the restored text
    await page.locator('#tool_undo').click()
    await type(page, '!')
    expect(await lines(page)).toEqual(['Hello!'])
  })

  test('undo while typing takes back the typing, not an older step', async ({ page }) => {
    await page.locator('#words').click()
    await page.evaluate(() => window.svgEditor.svgCanvas.setFontSize(40))
    await edit(page)
    await page.keyboard.type('\nworld')
    await page.locator('#tool_undo').click()
    expect(await lines(page)).toEqual(['Hello'])
    await expect(page.locator('#words')).toHaveAttribute('font-size', '40')
    await page.locator('#tool_redo').click()
    expect(await lines(page)).toEqual(['Hello', 'world'])

    // A new edit replaces the steps that could be redone
    await page.locator('#tool_undo').click()
    await edit(page)
    await page.keyboard.type('!')
    await page.locator('#tool_redo').click()
    expect(await lines(page)).toEqual(['Hello!'])
    await page.locator('#tool_undo').click()
    expect(await lines(page)).toEqual(['Hello'])

    // Without typing, undo takes back the step before
    await edit(page)
    await page.locator('#tool_undo').click()
    await expect(page.locator('#words')).toHaveAttribute('font-size', '30')
    await type(page, '?')
    expect(await lines(page)).toEqual(['Hello?'])
  })

  test('undo while typing brings back emptied text and removes new text', async ({ page }) => {
    await edit(page)
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.press('Backspace')
    await page.locator('#tool_undo').click()
    expect(await lines(page)).toEqual(['Hello'])
    for (const words of ['new', '']) {
      await page.locator('#tool_text').click()
      await page.locator('#svgroot').click({ position: { x: 500, y: 400 } })
      await expect(page.locator('#text')).toBeFocused()
      if (words) await page.keyboard.type(words)
      await expect(page.locator('#svgcontent text')).toHaveCount(2)
      await page.locator('#tool_undo').click()
      await expect(page.locator('#svgcontent text')).toHaveCount(1)
    }
  })

  test('a click on an empty last line puts the cursor there', async ({ page }) => {
    await type(page, '\nworld\n')
    await edit(page)
    const text = await box(page, '#words')
    await page.mouse.click(text.x + text.width / 2, text.y + text.height * 1.25)
    await page.keyboard.type('end')
    expect(await lines(page)).toEqual(['Hello', 'world', 'end'])
  })

  test('undo brings back text that was emptied', async ({ page }) => {
    await type(page, '\nworld')
    await edit(page)
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.press('Backspace')
    await finish(page)
    await expect(page.locator('#words')).toHaveCount(0)
    await page.locator('#tool_undo').click()
    expect(await lines(page)).toEqual(['Hello', 'world'])
  })

  test('undo removes new text in one step', async ({ page }) => {
    await page.locator('#tool_text').click()
    await page.locator('#svgroot').click({ position: { x: 500, y: 400 } })
    await expect(page.locator('#text')).toBeFocused()
    await page.keyboard.type('one\ntwo')
    await finish(page)
    await expect(page.locator('#svgcontent text')).toHaveCount(2)
    await page.locator('#tool_undo').click()
    await expect(page.locator('#svgcontent text')).toHaveCount(1)
    await page.locator('#tool_redo').click()
    await expect(page.locator('#svgcontent text tspan')).toHaveText(['one', 'two'])
  })

  test('typing right after adding a text keeps every letter', async ({ page }) => {
    await page.locator('#tool_text').click()
    await page.locator('#svgroot').click({ position: { x: 500, y: 400 } })
    await page.keyboard.type('o')
    // The panel used to select the text field a moment after the text was added
    await page.waitForTimeout(200)
    await page.keyboard.type('ne')
    await expect(page.locator('#svgcontent text').last()).toHaveText('one')
  })

  test('selecting another text right after adding one keeps the focus out of the text field', async ({ page }) => {
    await page.locator('#tool_text').click()
    await page.evaluate(() => window.addEventListener('mouseup', () => setTimeout(() => {
      window.svgEditor.svgCanvas.selectOnly([document.getElementById('words')], true)
      document.activeElement.blur()
    }), { once: true }))
    await page.locator('#svgroot').click({ position: { x: 500, y: 400 } })
    await expect(page.locator('#text')).toHaveValue('Hello')
    await page.waitForTimeout(200)
    await expect(page.locator('#text')).not.toBeFocused()
  })

  test('typing keeps the ids and distances of lines from another program', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer"><title>Layer 1</title>
        <text id="words" x="200" y="120" font-size="30"><tspan id="one" x="200" dy="0">Hello</tspan><tspan id="two" x="200" dy="2em">world</tspan></text>
      </g>
    </svg>`)
    const attributes = () => page.locator('#words').evaluate(el =>
      [...el.children].map(line => [line.id, line.getAttribute('dy'), line.textContent]))
    const before = await attributes()
    await type(page, '!\nagain')
    const after = await attributes()
    expect(after).toEqual([['one', '0', 'Hello'], ['two', '2em', 'world!'], [expect.any(String), '2em', 'again']])
    await page.locator('#tool_undo').click()
    expect(await attributes()).toEqual(before)
    await page.locator('#tool_redo').click()
    expect(await attributes()).toEqual(after)
  })

  test('editing preformatted text with a title keeps its line breaks and metadata', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <text id="words" x="200" y="120" font-size="30" style="white-space: pre"><title id="name">Route</title><desc>Outbound</desc>Hello\nworld</text>
    </svg>`)
    await type(page, '!')
    const words = page.locator('#words')
    await expect(words.locator('tspan')).toHaveText(['Hello', 'world!'])
    await page.locator('#tool_undo').click()
    expect(await words.evaluate(el => el.lastChild.data)).toBe('Hello\nworld')
    await expect(words.locator('title#name')).toHaveText('Route')
    await expect(words.locator('desc')).toHaveText('Outbound')
    await page.locator('#tool_redo').click()
    await expect(words.locator('tspan')).toHaveText(['Hello', 'world!'])
    await expect(words.locator('title#name')).toHaveText('Route')
    await expect(words.locator('desc')).toHaveText('Outbound')
  })

  for (const space of ['pre', 'pre-line']) {
    test(`typing keeps the line breaks of a text with white-space: ${space}`, async ({ page }) => {
      await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
        <style>.code { white-space: ${space} }</style>
        <g class="layer"><title>Layer 1</title>
          <text id="words" class="code" x="200" y="120" font-size="30">Hello\n  world</text>
        </g>
      </svg>`)
      await type(page, '!')
      expect(await lines(page)).toEqual(['Hello', '  world!'])
      await page.locator('#tool_undo').click()
      expect(await page.locator('#words').innerHTML()).toBe('Hello\n  world')
    })
  }

  test('styles, size and position apply to all lines', async ({ page }) => {
    await type(page, '\n\nworld')
    const before = await box(page, '#words')
    await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      svgCanvas.setFontSize(60)
      svgCanvas.setBold(true)
    })
    const large = await box(page, '#words')
    expect(large.height / before.height).toBeCloseTo(2, 1)

    const align = () => page.locator('#words').evaluate(el =>
      [el, ...el.children].map(({ attributes }) => attributes.x.value))
    await page.evaluate(() => window.svgEditor.svgCanvas.changeSelectedAttribute('x', 260))
    expect(await align()).toEqual(['260', '260', '260', '260'])
    await page.evaluate(() => window.svgEditor.svgCanvas.changeSelectedAttribute('y', 150))
    await page.locator('#tool_undo').click()
    await page.locator('#tool_undo').click()
    expect(await align()).toEqual(['200', '200', '200', '200'])
    expect(await box(page, '#words')).toEqual(large)
    expect(await page.locator('#words tspan[y]').count()).toBe(0)
  })

  test('works in rotated text', async ({ page }) => {
    await type(page, '\nworld')
    await page.evaluate(() => window.svgEditor.svgCanvas.setRotationAngle(90))
    const before = await box(page, '#words')
    await page.evaluate(() => window.svgEditor.svgCanvas.changeSelectedAttribute('x', 260))
    await page.locator('#tool_undo').click()
    const after = await box(page, '#words')
    for (const side of ['x', 'y', 'width', 'height']) expect(after[side]).toBeCloseTo(before[side], 0)
    await type(page, '!')
    expect(await lines(page)).toEqual(['Hello', 'world!'])
  })

  test('saving and opening keeps every line', async ({ page }) => {
    await type(page, '\n\n  big world\n')
    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    const before = await box(page, '#words')
    await setSvgSource(page, saved)
    expect(await lines(page)).toEqual(['Hello', '', '  big world', ''])
    expect(await box(page, '#words')).toEqual(before)
    await type(page, 'end')
    expect(await lines(page)).toEqual(['Hello', '', '  big world', 'end'])
  })

  test('a duplicate keeps its lines', async ({ page }) => {
    await type(page, '\nworld')
    await page.locator('#tool_clone').click()
    await expect(page.locator('#svgcontent text')).toHaveCount(2)
    await expect(page.locator('#svgcontent text').last().locator('tspan')).toHaveText(['Hello', 'world'])
  })
})

test('editing a labelled text keeps line breaks, the accessible name and description', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="300">
    <text x="40" y="70" font-size="24" id="words" aria-labelledby="station"><title id="station">Platform</title><desc>Northbound</desc><tspan x="40">Next</tspan><tspan x="40" dy="1.2em">Train</tspan></text>
  </svg>`)
  await page.locator('#words tspan').first().dblclick()
  await expect(page.locator('#text')).toHaveValue('Next\nTrain')
  await page.locator('#text').evaluate(el => el.setSelectionRange(el.value.length, el.value.length))
  await page.keyboard.press('Enter')
  await page.keyboard.type('Today')
  await page.evaluate(() => window.svgEditor.svgCanvas.textActions.toSelectMode(true))
  const check = async expected => {
    await expect(page.locator('#words > tspan')).toHaveText(expected)
    await expect(page.locator('#words > title#station')).toHaveText('Platform')
    await expect(page.locator('#words > desc')).toHaveText('Northbound')
    await expect(page.locator('#words')).toHaveAttribute('aria-labelledby', 'station')
  }
  await check(['Next', 'Train', 'Today'])
  await page.locator('#tool_undo').click()
  await check(['Next', 'Train'])
  await page.locator('#tool_redo').click()
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await check(['Next', 'Train', 'Today'])
})
