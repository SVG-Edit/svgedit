import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer"><title>Layer 1</title>
      <rect id="back" x="60" y="60" width="80" height="80" fill="red"/>
      <rect id="front" x="300" y="60" width="80" height="80" fill="blue"/>
    </g>
  </svg>`)
  await page.locator('#tool_select').click()
  await page.locator('#back').click()
  await page.locator('#back').click({ button: 'right' })
  await expect(page.locator('#cmenu_canvas')).toBeVisible()
})

test('the canvas menu closes after choosing a command', async ({ page }) => {
  await page.locator('#se-move-front').click()
  await expect(page.locator('#svgcontent rect').last()).toHaveId('back')
  await expect(page.locator('#cmenu_canvas')).toBeHidden()
})

test('Escape closes the canvas menu before it leaves the current tool', async ({ page }) => {
  const mode = () => page.evaluate(() => window.svgEditor.svgCanvas.getMode())
  await page.evaluate(() => window.svgEditor.svgCanvas.setMode('rect'))
  await page.keyboard.press('Escape')
  await expect(page.locator('#cmenu_canvas')).toBeHidden()
  expect(await mode()).toBe('rect')
  await page.keyboard.press('Escape')
  expect(await mode()).toBe('select')
})

test('menu navigation skips disabled commands and leaves the selected shape in place', async ({ page }) => {
  const shape = page.locator('#back')
  const before = await shape.boundingBox()
  await page.keyboard.press('ArrowDown')
  expect(await shape.boundingBox()).toEqual(before)
  await expect(page.locator('#se-copy')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('#se-delete')).toBeFocused()
  await page.keyboard.press('End')
  await expect(page.locator('#se-move-back')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('#se-cut')).toBeFocused()
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowUp')
  await expect(page.locator('#se-move-front')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#cmenu_canvas')).toBeHidden()
  await expect(page.locator('#svgcontent rect').last()).toHaveId('back')
  expect(await shape.boundingBox()).toEqual(before)
})

test('Shift+F10 opens the menu for the selection and Escape returns control to the canvas', async ({ page }) => {
  await page.keyboard.press('Escape')
  await page.keyboard.press('Shift+F10')
  await expect(page.locator('#cmenu_canvas')).toBeVisible()
  await expect(page.locator('#se-cut')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('#cmenu_canvas')).toBeHidden()
  const shape = page.locator('#back')
  const before = await shape.boundingBox()
  await page.keyboard.press('ArrowDown')
  expect((await shape.boundingBox()).y).toBeGreaterThan(before.y)
})

test('Space runs the focused menu command and Tab dismisses the menu', async ({ page }) => {
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await expect(page.locator('#cmenu_canvas')).toBeHidden()
  await page.locator('#back').click({ button: 'right' })
  await expect(page.locator('#se-paste')).toHaveAttribute('aria-disabled', 'false')
  await page.keyboard.press('Tab')
  await expect(page.locator('#cmenu_canvas')).toBeHidden()
  await expect(page.locator('#svgcontent rect')).toHaveCount(2)
})

test('Escape immediately releases focus from the hidden menu', async ({ page }) => {
  const stayedInMenu = await page.locator('#cmenu_canvas').evaluate(menu => {
    const root = menu.getRootNode()
    root.activeElement.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape', bubbles: true, composed: true, cancelable: true
    }))
    // Check before the browser gets a chance to move focus during layout.
    return Boolean(root.activeElement)
  })
  expect(stayedInMenu).toBe(false)
  await expect(page.locator('#cmenu_canvas')).toBeHidden()
})

test('Shift+F10 also works from a focused work area and restores focus there', async ({ page }) => {
  await page.keyboard.press('Escape')
  const workarea = page.locator('#workarea')
  await workarea.evaluate(el => { el.tabIndex = 0 })
  await workarea.focus()
  await page.keyboard.press('Shift+F10')
  await expect(page.locator('#se-cut')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(workarea).toBeFocused()
})
