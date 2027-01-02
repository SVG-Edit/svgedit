import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const open = async (page) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer"><title>Layer 1</title>
      <rect id="back" x="50" y="50" width="60" height="60"/>
      <rect id="middle" x="150" y="50" width="60" height="60"/>
      <rect id="front" x="250" y="50" width="60" height="60"/>
    </g>
  </svg>`)
  await page.locator('#tool_select').click()
  await page.locator('#middle').click()
}
const order = (page) => page.locator('#svgcontent rect').evaluateAll(rects => rects.map(rect => rect.id))

test('Ctrl+Shift with the arrow keys rotates by 5 degrees', async ({ page }) => {
  await open(page)
  await page.keyboard.press('ControlOrMeta+Shift+ArrowRight')
  await expect(page.locator('#middle')).toHaveAttribute('transform', /^rotate\(5,? 180,? 80\)$/)
  await page.keyboard.press('ControlOrMeta+Shift+ArrowLeft')
  await page.keyboard.press('ControlOrMeta+Shift+ArrowLeft')
  await expect(page.locator('#middle')).toHaveAttribute('transform', /^rotate\(-5,? 180,? 80\)$/)
})

const pressBracket = (page, key, code, shiftKey = false) => page.evaluate(([key, code, shiftKey]) => {
  const modifier = navigator.userAgent.includes('Macintosh') ? 'metaKey' : 'ctrlKey'
  return document.body.dispatchEvent(new KeyboardEvent('keydown', {
    key, code, [modifier]: true, shiftKey, bubbles: true, cancelable: true
  }))
}, [key, code, shiftKey])

test('an unshifted plus or equals on BracketRight leaves the order alone', async ({ page }) => {
  await open(page)
  await page.locator('#front').evaluate(rect => rect.setAttribute('x', '170'))
  for (const key of ['+', '=']) {
    expect(await pressBracket(page, key, 'BracketRight')).toBe(true)
    expect(await order(page)).toEqual(['back', 'middle', 'front'])
  }
  await pressBracket(page, ']', 'BracketRight')
  await expect.poll(() => order(page)).toEqual(['back', 'front', 'middle'])
})

test('Ctrl+Shift with a bracket moves a shape to the front or the back', async ({ page }) => {
  await open(page)
  // The browser reports the character of the key together with Shift
  const press = (key, code) => pressBracket(page, key, code, true)
  await press('}', 'BracketRight')
  await expect.poll(() => order(page)).toEqual(['back', 'front', 'middle'])
  await press('{', 'BracketLeft')
  await expect.poll(() => order(page)).toEqual(['middle', 'back', 'front'])
})

test('Ctrl+Shift+L switches Layer View', async ({ page }) => {
  await open(page)
  await page.keyboard.press('ControlOrMeta+Shift+L')
  await expect(page.locator('#tool_layerView')).toHaveJSProperty('pressed', true)
})

test('Shift+P selects the next shape and leaves the tool alone', async ({ page }) => {
  await open(page)
  const selected = () => page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements().map(elem => elem.id))
  await page.keyboard.press('Shift+P')
  await expect.poll(selected).toEqual(['front'])
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.getMode())).toBe('select')
  await page.keyboard.press('p')
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.getMode())).toBe('path')
})

test.describe('on a Mac', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' })

  test('Command+Z undoes and Command+Y redoes', async ({ page }) => {
    await open(page)
    await page.keyboard.press('Delete')
    await expect(page.locator('#middle')).toHaveCount(0)
    await page.keyboard.press('Meta+z')
    await expect(page.locator('#middle')).toHaveCount(1)
    await page.keyboard.press('Meta+y')
    await expect(page.locator('#middle')).toHaveCount(0)
  })
})

test('holding G groups once and a second press ungroups', async ({ page }) => {
  await open(page)
  await page.keyboard.press('a')
  const group = page.locator('#svgcontent g.layer > g')
  await page.keyboard.down('g')
  await page.keyboard.down('g')
  await page.keyboard.up('g')
  await expect(group).toHaveCount(1)
  await expect(group.locator('rect')).toHaveCount(3)
  await page.keyboard.press('g')
  await expect(group).toHaveCount(0)
})

test('moving a toolbar button keeps one shortcut until the button is removed', async ({ page }) => {
  await open(page)
  const button = page.locator('#tool_wireframe')
  const area = page.locator('#workarea')
  await button.evaluate(el => {
    window.wireClicks = 0
    el.addEventListener('click', () => { window.wireClicks++ })
    el.parentElement.append(el)
  })
  await page.keyboard.press('f')
  expect(await page.evaluate(() => window.wireClicks)).toBe(1)
  expect(await area.evaluate(el => el.classList.contains('wireframe'))).toBe(true)
  await button.evaluate(el => el.remove())
  const prevented = await page.evaluate(() => !document.body.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'f', bubbles: true, cancelable: true })
  ))
  expect(prevented).toBe(false)
  await expect(area).toHaveClass(/wireframe/)
})

test('holding F toggles wireframe once per press', async ({ page }) => {
  await open(page)
  const area = page.locator('#workarea')
  await page.keyboard.down('f')
  await page.keyboard.down('f')
  await page.keyboard.up('f')
  await expect(area).toHaveClass(/wireframe/)
  await page.keyboard.press('f')
  await expect(area).not.toHaveClass(/wireframe/)
})

test('holding a formatting key applies the style once', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <text id="label" x="80" y="90" font-size="30">Label</text>
  </svg>`)
  await page.locator('#svgcontent #label').click()
  for (const [key, button] of [['b', 'bold'], ['i', 'italic']]) {
    await page.keyboard.down(key)
    await page.keyboard.down(key)
    await page.keyboard.up(key)
    await expect(page.locator('#tool_' + button)).toHaveJSProperty('pressed', true)
  }
})

test('moving Save in the main menu keeps a single shortcut listener', async ({ page }) => {
  await visitAndApproveStorage(page)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.locator('#tool_save').evaluate(item => {
    window.saveClicks = 0
    item.addEventListener('click', event => {
      event.stopImmediatePropagation()
      window.saveClicks++
    }, true)
    item.parentElement.append(item)
  })
  await page.keyboard.press('s')
  expect.soft(await page.evaluate(() => window.saveClicks)).toBe(1)
  await page.locator('#tool_save').evaluate(item => item.remove())
  await page.keyboard.press('s')
  expect(await page.evaluate(() => window.saveClicks)).toBe(1)
  expect(errors).toEqual([])
})

test('disabled and hidden menu commands do not run their shortcuts', async ({ page }) => {
  await visitAndApproveStorage(page)
  const save = page.locator('#tool_save')
  await save.evaluate(item => {
    window.saveClicks = 0
    item.addEventListener('click', event => {
      event.stopImmediatePropagation()
      window.saveClicks++
    }, true)
    item.setAttribute('disabled', '')
    item.click()
    item.disabled = false
  })
  await expect(save.locator('button')).toBeEnabled()
  await save.evaluate(item => {
    item.disabled = true
    item.click()
  })
  await page.keyboard.press('s')
  expect.soft(await page.evaluate(() => window.saveClicks)).toBe(0)
  await expect.soft(save.locator('button')).toBeDisabled({ timeout: 1000 })
  await save.evaluate(item => {
    item.disabled = false
    item.hidden = true
  })
  await page.keyboard.press('s')
  expect.soft(await page.evaluate(() => window.saveClicks)).toBe(0)
  await save.evaluate(item => { item.hidden = false })
  await expect(save.locator('button')).toBeEnabled()
  await page.keyboard.press('s')
  expect(await page.evaluate(() => window.saveClicks)).toBe(1)
})

test('holding S issues one Save command per physical press', async ({ page }) => {
  await visitAndApproveStorage(page)
  await page.locator('#tool_save').evaluate(item => {
    window.saveClicks = 0
    item.addEventListener('click', event => {
      event.stopImmediatePropagation()
      window.saveClicks++
    }, true)
  })
  await page.keyboard.down('s')
  await page.keyboard.down('s')
  await page.keyboard.up('s')
  expect(await page.evaluate(() => window.saveClicks)).toBe(1)
  await page.keyboard.press('s')
  expect(await page.evaluate(() => window.saveClicks)).toBe(2)
})
