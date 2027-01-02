import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('Text tools', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  test('replacing styled text keeps a complete emoji through Undo, Redo and reopen', async ({ page }) => {
    await setSvgSource(page, `<svg width="400" height="200" xmlns="http://www.w3.org/2000/svg">
      <text id="word" x="30" y="80">A<tspan id="suffix" fill="red">🤗 end</tspan></text>
    </svg>`)
    await page.evaluate(() => {
      const canvas = window.svgEditor.svgCanvas
      canvas.selectOnly([document.getElementById('word')])
      canvas.setTextContent('🔗 end')
    })
    await page.locator('#tool_undo').click()
    await expect(page.locator('#suffix')).toHaveText('🤗 end')
    await page.locator('#tool_redo').click()
    const saved = await page.evaluate(() => new Blob([window.svgEditor.svgCanvas.getSvgString()]).text())
    await setSvgSource(page, saved)
    await expect(page.locator('#word')).toHaveText('🔗 end')
    expect(await page.locator('#suffix').textContent()).toBe(' end')
    await expect(page.locator('#suffix')).toHaveAttribute('fill', 'red')
  })

  test('reopening SVG source keeps inline text and spacing unchanged', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <text id="formula" x="40" y="40">H<tspan dy="3">2</tspan>O</text>
      <text id="sumLabel" x="40" y="80" xml:space="preserve"><tspan>A</tspan><tspan>  +  </tspan><tspan>B</tspan></text>
    </svg>`)

    for (let i = 0; i < 2; i++) {
      await page.locator('#tool_source').click()
      await page.locator('#tool_source_save').click()
      expect(await page.locator('#formula').textContent()).toBe('H2O')
      const label = page.locator('#sumLabel')
      expect(await label.textContent()).toBe('A  +  B')
      await expect(label).toHaveAttribute('xml:space', 'preserve')
      expect(await label.evaluate(el => el.getNumberOfChars())).toBe(7)
    }
  })

  test('creates and styles text', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
        <title>Layer 1</title>
        <text id="svg_1" x="200" y="200">AB</text>
      </g>
    </svg>`)

    const firstText = page.locator('#svg_1')
    await expect(firstText).toBeVisible()

    await firstText.click()
    await page.locator('#tool_clone').click()
    await expect(page.locator('#svg_2')).toBeVisible()

    await firstText.click()
    await page.locator('#tool_bold').click()
    await page.locator('#tool_italic').click()
  })

  for (const inline of [true, false]) {
    test(`toggles explicit lines in an unresolved ${inline ? 'inline' : 'stylesheet'} decoration`, async ({ page }) => {
      const rule = 'text-decoration: underline overline var(--missing)'
      await setSvgSource(page, `<svg width="400" height="200" xmlns="http://www.w3.org/2000/svg">
        ${inline ? '' : '<style>.marked { ' + rule + ' }</style>'}
        <text id="label" class="marked" style="${inline ? rule : ''}" x="80" y="100" font-size="32">Label</text>
      </svg>`)
      const label = page.locator('#svgcontent #label')
      await label.click()
      const underline = page.locator('#tool_text_decoration_underline')
      await expect(underline).toHaveJSProperty('pressed', true)
      await underline.click()
      await expect(label).toHaveCSS('text-decoration-line', 'overline')
    })
  }

  test('toggling a CSS underline keeps the other lines, color and style', async ({ page }) => {
    await setSvgSource(page, `<svg width="400" height="200" xmlns="http://www.w3.org/2000/svg">
      <style>.marked { text-decoration: underline overline dotted red !important }</style>
      <text id="label" class="marked" x="80" y="100" font-size="32">Label</text>
    </svg>`)
    const label = page.locator('#svgcontent #label')
    await label.click()
    const underline = page.locator('#tool_text_decoration_underline')
    await expect(underline).toHaveJSProperty('pressed', true)
    await underline.click()
    await expect(label).toHaveCSS('text-decoration-line', 'overline')
    await expect(label).toHaveCSS('text-decoration-style', 'dotted')
    await expect(label).toHaveCSS('text-decoration-color', 'rgb(255, 0, 0)')
    await page.locator('#tool_undo').click()
    await expect(label).toHaveCSS('text-decoration-line', 'underline overline')
    await page.locator('#tool_redo').click()
    await expect(label).toHaveCSS('text-decoration-line', 'overline')
    await label.click()
    await underline.click()
    await expect(label).toHaveCSS('text-decoration-line', 'underline overline')
  })

  test('underline replaces an explicit none and keeps the decoration style', async ({ page }) => {
    await setSvgSource(page, `<svg width="400" height="200" xmlns="http://www.w3.org/2000/svg">
      <text id="label" x="80" y="100" font-size="32" text-decoration="none dotted red">Label</text>
    </svg>`)
    const label = page.locator('#svgcontent #label')
    await label.click()
    await page.locator('#tool_text_decoration_underline').click()
    await expect(label).toHaveCSS('text-decoration-line', 'underline')
    await expect(label).toHaveCSS('text-decoration-style', 'dotted')
    await expect(label).toHaveCSS('text-decoration-color', 'rgb(255, 0, 0)')
    await page.locator('#tool_undo').click()
    await expect(label).toHaveAttribute('text-decoration', 'none dotted red')
    await page.locator('#tool_redo').click()
    await expect(label).toHaveCSS('text-decoration-line', 'underline')
  })

  test('underline skips comments and missing components in nested colors', async ({ page }) => {
    const color = 'rgb(none calc(10 + 10) 0)'
    await setSvgSource(page, `<svg width="400" height="200" xmlns="http://www.w3.org/2000/svg">
      <text id="label" x="80" y="100" font-size="32" text-decoration="none/**/ dotted ${color}">Label</text>
    </svg>`)
    const label = page.locator('#svgcontent #label')
    await label.click()
    await page.locator('#tool_text_decoration_underline').click()
    await expect(label).toHaveCSS('text-decoration-line', 'underline')
    await expect(label).toHaveCSS('text-decoration-style', 'dotted')
    expect(await label.getAttribute('text-decoration')).toContain(color)
  })

  test('redo brings back an added or removed text decoration', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <text id="decorated" x="200" y="200" text-decoration="overline">AB</text>
    </svg>`)
    const text = page.locator('#decorated')

    await text.click()
    await page.locator('#tool_text_decoration_underline').click()
    await expect(text).toHaveAttribute('text-decoration', 'overline underline')
    await page.locator('#tool_undo').click()
    await expect(text).toHaveAttribute('text-decoration', 'overline')
    await page.locator('#tool_redo').click()
    await expect(text).toHaveAttribute('text-decoration', 'overline underline')

    await text.click()
    await page.locator('#tool_text_decoration_overline').click()
    await expect(text).toHaveAttribute('text-decoration', 'underline')
    await page.locator('#tool_undo').click()
    await expect(text).toHaveAttribute('text-decoration', 'overline underline')
    await page.locator('#tool_redo').click()
    await expect(text).toHaveAttribute('text-decoration', 'underline')
  })

  test('Shift+Tab from a group label keeps the artwork intact', async ({ page }) => {
    await setSvgSource(page, `<svg width="360" height="240" xmlns="http://www.w3.org/2000/svg">
      <g id="sky"><title>Sky</title><rect id="blue" x="60" y="60" width="80" height="50" fill="blue"/></g>
    </svg>`)
    const shape = page.locator('#blue')
    await shape.click()
    const label = page.locator('#g_title input')
    await expect(label).toHaveValue('Sky')
    await label.press('Shift+Tab')
    await expect(shape).toBeVisible()
    await expect(page.locator('#sky title')).toHaveText('Sky')
    await expect(label).not.toBeFocused()
    await expect(page.locator('#text')).not.toBeFocused()
    await page.keyboard.press('Tab')
    await expect(label).toBeFocused()
  })

  for (const [side, fraction, expected] of [['right', 0.75, 'שBלום'], ['left', 0.25, 'שלBום']]) {
    test(`clicking the ${side} half of a Hebrew letter inserts on that side`, async ({ page }) => {
      await setSvgSource(page, `<svg width="400" height="240" xmlns="http://www.w3.org/2000/svg">
        <text id="word" direction="rtl" x="300" y="100" font-size="40">שלום</text>
      </svg>`)
      const word = page.locator('#word')
      const { x, y } = await word.evaluate((el, fraction) => {
        const box = el.getExtentOfChar(1)
        const point = new DOMPoint(box.x + box.width * fraction, box.y + box.height / 2).matrixTransform(el.getScreenCTM())
        return { x: point.x, y: point.y }
      }, fraction)
      await page.mouse.dblclick(x, y)
      await page.keyboard.type('B')
      await expect(word).toHaveText(expected)
    })
  }

  for (const letter of ['😀', 'e\u0301']) {
    test('typing after ' + letter + ' keeps the character intact', async ({ page }) => {
      await setSvgSource(page, '<svg width="400" height="240" xmlns="http://www.w3.org/2000/svg">' +
        '<text id="word" x="80" y="100" font-size="60">M' + letter + 'N</text></svg>')
      const word = page.locator('#word')
      const { x, y } = await word.evaluate(el => {
        const box = el.getExtentOfChar(1)
        const point = new DOMPoint(box.x + box.width * 0.8, box.y + box.height / 2).matrixTransform(el.getScreenCTM())
        return { x: point.x, y: point.y }
      })
      await page.mouse.dblclick(x, y)
      expect(await page.locator('#text').evaluate(input => input.selectionStart)).toBe(1 + letter.length)
      await page.keyboard.type('X')
      await expect(word).toHaveText('M' + letter + 'XN')
      await page.locator('#tool_undo').click()
      await expect(word).toHaveText('M' + letter + 'N')
      await page.locator('#tool_redo').click()
      await expect(word).toHaveText('M' + letter + 'XN')
    })
  }

  test('double-clicking text still puts the caret in the drawing', async ({ page }) => {
    await setSvgSource(page, `<svg width="360" height="240" xmlns="http://www.w3.org/2000/svg">
      <text id="word" x="50" y="100" font-size="34">Sky</text>
    </svg>`)
    const word = page.locator('#word')
    await word.dblclick()
    await page.keyboard.press('Home')
    await page.keyboard.type('Blue ')
    await expect(word).toHaveText('Blue Sky')
  })

  for (const word of ['café', '中文', 'Αθήνα', 'cafe\u0301']) {
    test(`double-clicking selects the whole word ${word}`, async ({ page }) => {
      await setSvgSource(page, `<svg width="480" height="240" xmlns="http://www.w3.org/2000/svg">
        <text id="word" x="50" y="100" font-size="34">A ${word} Z</text>
      </svg>`)
      const label = page.locator('#word')
      await page.clock.install()
      await label.dblclick()
      // The first double-click enters text editing and briefly blocks word selection.
      await page.clock.fastForward(300)
      await label.dblclick()
      await page.keyboard.type('B')
      await expect(label).toHaveText('A B Z')
    })
  }

  test.describe('after editing a text', () => {
    const openText = async (page, attributes = '') => {
      await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
        <g class="layer"><title>Layer 1</title><text id="word" x="100" y="100" font-size="34"${attributes}>Sky</text></g>
      </svg>`)
      // Start like after opening a file
      await page.evaluate(() => {
        window.svgEditor.svgCanvas.undoMgr.resetUndoStack()
        window.svgEditor.showSaveWarning = false
      })
    }
    const type = async (page, text) => {
      await page.locator('#word').dblclick()
      await page.keyboard.press('End')
      await page.keyboard.type(text)
    }
    const finish = page => page.evaluate(() => window.svgEditor.svgCanvas.textActions.toSelectMode(true))
    const hasUnsavedChanges = page => page.evaluate(() => window.svgEditor.showSaveWarning)

    const asksBeforeLeaving = page => page.evaluate(() =>
      !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))

    test('a cancelled close keeps the active edit and warns again without splitting Undo', async ({ page }) => {
      await openText(page)
      await page.evaluate(() => { document.cookie = 'svgeditstore=prefsOnly' })
      await type(page, ' blue')
      expect(await asksBeforeLeaving(page)).toBe(true)
      await expect(page.locator('#text')).toBeFocused()
      await page.keyboard.type(' sky')
      expect(await asksBeforeLeaving(page)).toBe(true)
      expect(await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())).toBe(0)
      await finish(page)
      expect(await asksBeforeLeaving(page)).toBe(true)
      await page.locator('#tool_undo').click()
      await expect(page.locator('#word')).toHaveText('Sky')
      expect(await asksBeforeLeaving(page)).toBe(false)
      await page.locator('#tool_redo').click()
      await expect(page.locator('#word')).toHaveText('Sky blue sky')
    })

    test('reverting the text or disabling warnings allows the page to close', async ({ page }) => {
      await openText(page)
      await type(page, 'X')
      await page.keyboard.press('Backspace')
      expect(await asksBeforeLeaving(page)).toBe(false)
      await page.keyboard.press('Backspace')
      expect(await asksBeforeLeaving(page)).toBe(true)
      await page.evaluate(() => window.svgEditor.setConfig({ no_save_warning: true }))
      expect(await asksBeforeLeaving(page)).toBe(false)
    })

    test('the editor warns about unsaved changes', async ({ page }) => {
      await openText(page)
      await type(page, '')
      await finish(page)
      expect(await hasUnsavedChanges(page)).toBe(false)
      await type(page, ' blue')
      await finish(page)
      expect(await hasUnsavedChanges(page)).toBe(true)
    })

    test('a tool picked while typing stays picked', async ({ page }) => {
      await openText(page)
      await type(page, ' blue')
      await page.evaluate(() => window.svgEditor.leftPanel.clickRect())
      expect(await hasUnsavedChanges(page)).toBe(true)
      expect(await page.evaluate(() => window.svgEditor.svgCanvas.getMode())).toBe('rect')
      expect(await page.evaluate(() => ['tool_rect', 'tool_select'].map(id => document.getElementById(id).pressed))).toEqual([true, false])
    })

    test('opening another file ends the edit and asks first', async ({ page }) => {
      await openText(page)
      await type(page, ' blue')
      await openMainMenu(page)
      await page.locator('#tool_open').click()
      await page.locator('se-elix-alert-dialog').getByRole('button', { name: 'Cancel' }).click()
      await expect(page.locator('#word')).toHaveText('Sky blue')
      expect(await page.evaluate(() => {
        const { svgCanvas } = window.svgEditor
        return [svgCanvas.getMode(), svgCanvas.undoMgr.getUndoStackSize()]
      })).toEqual(['select', 1])
    })

    // Firefox replaces a rotated text with a copy after each change
    test('undo and redo follow a rotated text', async ({ page }) => {
      await openText(page, ' transform="rotate(20 120 90)"')
      const word = page.locator('#word')
      const undo = page.locator('#tool_undo')
      const redo = page.locator('#tool_redo')
      await type(page, ' is')
      await finish(page)
      await type(page, ' blue')
      await finish(page)
      await page.evaluate(() => window.svgEditor.svgCanvas.setFontSize(50))
      await page.evaluate(() => window.svgEditor.svgCanvas.changeSelectedAttribute('x', 160))
      await expect(word).toHaveAttribute('x', '160')

      await undo.click()
      await expect(word).toHaveAttribute('x', '100')
      await undo.click()
      await expect(word).toHaveAttribute('font-size', '34')
      await undo.click()
      await expect(word).toHaveText('Sky is')
      await undo.click()
      await expect(word).toHaveText('Sky')
      for (let i = 0; i < 4; i++) await redo.click()
      await expect(word).toHaveText('Sky is blue')
      await expect(word).toHaveAttribute('font-size', '50')
      await expect(word).toHaveAttribute('x', '160')
    })

    test('undo and redo follow the lines of a rotated text', async ({ page }) => {
      await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
        <g class="layer"><title>Layer 1</title><g id="group"><text id="word" x="100" y="100" font-size="34" transform="rotate(20 120 90)"><tspan x="100">Sky</tspan><tspan x="100" dy="1.2em">Sea</tspan></text></g></g>
      </svg>`)
      await page.evaluate(() => {
        const { svgCanvas } = window.svgEditor
        svgCanvas.selectOnly([document.getElementById('group')])
        svgCanvas.setColor('fill', '#ff0000')
        svgCanvas.selectOnly([document.getElementById('word')])
        svgCanvas.setFontSize(50)
      })
      const word = page.locator('#word')
      const line = word.locator('tspan').last()
      await expect(line).toHaveAttribute('fill', '#ff0000')

      await page.locator('#tool_undo').click()
      await expect(word).toHaveAttribute('font-size', '34')
      await page.locator('#tool_undo').click()
      await expect(word).not.toHaveAttribute('fill')
      await expect(line).not.toHaveAttribute('fill')
      await page.locator('#tool_redo').click()
      await expect(line).toHaveAttribute('fill', '#ff0000')
    })
  })

  test.describe('editing text with lines and styled parts', () => {
    const lines = '<tspan id="one" x="100" y="100">First</tspan><tspan id="two" x="100" y="140">Second</tspan>'
    const forms = {
      lines,
      'indented lines': `
          <tspan id="one" x="100" y="100">First</tspan>
          <tspan id="two" x="100" y="140">Second</tspan>
        `
    }

    const openText = async (page, content) => {
      await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
        <g class="layer"><title>Layer 1</title><text id="word" x="100" y="100" font-size="34">${content}</text>
        <rect id="box" x="300" y="300" width="60" height="60"/></g>
      </svg>`)
      await expect(page.locator('#word')).toBeVisible()
    }

    for (const [name, content] of Object.entries(forms)) {
      test(`typing keeps ${name}`, async ({ page }) => {
        const errors = []
        page.on('pageerror', error => errors.push(error.message))
        await openText(page, content)
        const one = page.locator('#one')
        const two = page.locator('#two')
        const { height } = await page.locator('#word').boundingBox()
        const source = await page.locator('#word').evaluate(el => el.textContent)

        await two.dblclick()
        await page.keyboard.press('End')
        await expect(page.locator('#text_cursor')).toHaveAttribute('visibility', 'visible')
        expect(await page.locator('#word').evaluate(el => el.textContent)).toBe(source)
        await page.keyboard.type(' line')
        await expect(two).toHaveText('Second line')
        await page.keyboard.press('Home')
        await page.keyboard.type('My ')
        await expect(one).toHaveText('My First')
        await expect(two).toHaveText('Second line')
        expect((await page.locator('#word').boundingBox()).height).toBeCloseTo(height, 0)

        await page.locator('#box').click()
        await page.locator('#tool_undo').click()
        await expect(one).toHaveText('First')
        await expect(two).toHaveText('Second')
        expect(await page.locator('#word').evaluate(el => el.textContent)).toBe(source)
        await page.locator('#tool_redo').click()
        await expect(one).toHaveText('My First')
        await expect(two).toHaveText('Second line')

        await page.locator('#tool_source').click()
        await page.locator('#tool_source_save').click()
        await expect(one).toHaveText('My First')
        await expect(two).toHaveAttribute('y', '140')
        expect(errors).toEqual([])
      })
    }

    test('typing keeps a styled part and its neighbours', async ({ page }) => {
      await openText(page, 'Plain <tspan id="bold" font-weight="bold">bold</tspan> end')
      await page.locator('#word').dblclick()
      await page.keyboard.press('Home')
      for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight')
      await page.keyboard.type('X')
      await expect(page.locator('#bold')).toHaveText('boXld')
      await expect(page.locator('#word')).toHaveText('Plain boXld end')
      await page.keyboard.press('Enter')
      await expect(page.locator('#bold')).toHaveText('boX ld')
      await page.locator('#box').click()
      await page.locator('#tool_undo').click()
      await expect(page.locator('#bold')).toHaveText('bold')
      await expect(page.locator('#word')).toHaveText('Plain bold end')
    })

    test('clearing all lines deletes the text and undo brings them back', async ({ page }) => {
      await openText(page, forms['indented lines'])
      await page.locator('#two').dblclick()
      await page.locator('#text').press('ControlOrMeta+a')
      await page.keyboard.press('Delete')
      await page.locator('#box').click()
      await expect(page.locator('#word')).toHaveCount(0)
      await page.locator('#tool_undo').click()
      await expect(page.locator('#one')).toHaveText('First')
      await expect(page.locator('#two')).toHaveText('Second')
    })
  })
})

test('opening and saving preserves spacing inherited from SVG groups', async ({ page }) => {
  await visitAndApproveStorage(page)
  const source = `<svg width="400" height="160" xmlns="http://www.w3.org/2000/svg">
    <g class="layer"><title>Layer 1</title>
      <g id="labels" xml:space="preserve">
        <text id="labelA" x="20" y="30">A    B</text>
        <g id="reset" xml:space="default"><text id="labelB" x="20" y="70">C    D</text></g>
      </g>
    </g>
  </svg>`
  // Browsers differ in how they render xml:space on a group. Compare with the
  // original markup rendered by the same browser, outside the editor.
  const counts = svg => page.evaluate(markup => {
    const drawing = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement
    document.body.append(drawing)
    const result = [...drawing.querySelectorAll('text')].map(text => text.getNumberOfChars())
    drawing.remove()
    return result
  }, svg)
  const before = await counts(source)
  await setSvgSource(page, source)
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  expect(await counts(saved)).toEqual(before)
  await setSvgSource(page, saved)
  await expect(page.locator('#labels')).toHaveAttribute('xml:space', 'preserve')
  await expect(page.locator('#reset')).toHaveAttribute('xml:space', 'default')
})

test('the underline button toggles a mixed-case line without editing its color variable', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="400" height="200" xmlns="http://www.w3.org/2000/svg">
    <text id="label" x="80" y="100" font-size="32" text-decoration="var(--underline-color, red) Underline overline">Label</text>
  </svg>`)
  const label = page.locator('#svgcontent #label')
  await label.click()
  await page.locator('#tool_text_decoration_underline').click()
  await expect(label).toHaveAttribute('text-decoration', 'var(--underline-color, red) overline')
  await expect(label).toHaveCSS('text-decoration-line', 'overline')
  await expect(label).toHaveCSS('text-decoration-color', 'rgb(255, 0, 0)')
  await page.locator('#tool_text_decoration_underline').click()
  await expect(label).toHaveCSS('text-decoration-line', 'underline overline')
  await expect(label).toHaveCSS('text-decoration-color', 'rgb(255, 0, 0)')
})

test('underline ignores quoted parentheses and recognizes escaped keywords', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, '<svg width="400" height="200" xmlns="http://www.w3.org/2000/svg"><text id="label" x="80" y="100" font-size="32">Label</text></svg>')
  const label = page.locator('#svgcontent #label')
  const color = 'var(--color, ")" underline)'
  await label.evaluate((el, color) => el.setAttribute('text-decoration', color + ' \\75 nderline'), color)
  await label.click()
  await page.locator('#tool_text_decoration_underline').click()
  await expect(label).toHaveAttribute('text-decoration', color)
})

test('a line keyword inside an unfinished comment is ignored', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, '<svg width="400" height="200" xmlns="http://www.w3.org/2000/svg"><text id="label" x="80" y="100" font-size="32">Label</text></svg>')
  const label = page.locator('#svgcontent #label')
  await label.evaluate(el => el.setAttribute('text-decoration', 'overline ' + '/* '.repeat(10000) + 'underline'))
  await label.click()
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.hasTextDecoration('underline'))).toBe(false)
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.hasTextDecoration('overline'))).toBe(true)
})
