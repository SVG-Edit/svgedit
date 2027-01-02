import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('Dialog helpers', () => {
  test('se-prompt-dialog toggles title and close', async ({ page }) => {
    await page.goto('/index.html')
    await page.waitForFunction(() => Boolean(customElements.get('se-prompt-dialog')))

    const result = await page.evaluate(() => {
      const prompt = document.createElement('se-prompt-dialog')
      document.body.append(prompt)
      prompt.title = 'Hello'
      prompt.close = true
      prompt.close = false

      return {
        title: prompt.title,
        hasCloseAttr: prompt.hasAttribute('close')
      }
    })

    expect(result.title).toBe('Hello')
    expect(result.hasCloseAttr).toBe(false)
  })

  test('closing a cancelled loading prompt does not reopen it', async ({ page }) => {
    await visitAndApproveStorage(page)
    const prompt = page.locator('#se-prompt-dialog')
    await prompt.evaluate(el => { el.title = 'Loading artwork' })
    const dialog = page.locator('se-elix-alert-dialog')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toHaveCount(0)
    await prompt.evaluate(el => { el.close = true })
    await expect(dialog).toHaveCount(0)
    await prompt.evaluate(el => { el.close = false })
    await expect(dialog).toBeVisible()
    await prompt.evaluate(el => {
      el.close = true
      el.close = true
    })
    await expect(dialog).toHaveCount(0)
  })

  test('seAlert creates alert dialog', async ({ page }) => {
    await page.goto('/index.html')
    await page.waitForFunction(() => typeof window.seAlert === 'function')

    const created = await page.evaluate(() => {
      const before = document.querySelectorAll('se-elix-alert-dialog').length
      window.seAlert('Cover alert dialog')
      const after = document.querySelectorAll('se-elix-alert-dialog').length
      return after > before
    })

    expect(created).toBe(true)
  })
})

test.describe('Touch dialogs', () => {
  test.use({ hasTouch: true })

  test('tapping between buttons does not choose the nearest answer', async ({ page }) => {
    await visitAndApproveStorage(page)
    const answer = page.evaluate(() => window.seConfirm('Discard changes?'))
    const buttons = page.locator('se-elix-alert-dialog').getByRole('button')
    await expect(buttons).toHaveCount(2)
    const ok = await buttons.first().boundingBox()
    const cancel = await buttons.last().boundingBox()
    await page.touchscreen.tap((ok.x + ok.width + cancel.x) / 2, ok.y + ok.height / 2)
    await expect(buttons.last()).toBeVisible()
    await buttons.last().tap()
    expect(await answer).toBe('Cancel')
  })

  test('tapping the label accepts or cancels a confirmation and dismisses an alert', async ({ page }) => {
    await visitAndApproveStorage(page)
    const dialog = page.locator('se-elix-alert-dialog')
    for (const choice of ['Cancel', 'Ok']) {
      const answer = page.evaluate(() => window.seConfirm('Move selected shapes?'))
      await dialog.getByRole('button', { name: choice, exact: true }).tap()
      await expect(dialog).toBeHidden()
      expect(await answer).toBe(choice)
    }

    await page.evaluate(() => window.seAlert('Finished'))
    await dialog.getByRole('button', { name: 'Ok', exact: true }).tap()
    await expect(dialog).toBeHidden()
  })
})

test('clicking beside the New Image choices does not discard the drawing', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, '<svg xmlns="http://www.w3.org/2000/svg"><rect id="art" width="80" height="40"/></svg>')
  await openMainMenu(page)
  await page.locator('#tool_clear').click()
  const dialog = page.locator('se-elix-alert-dialog')
  const choices = dialog.locator('#choiceButtonContainer')
  await choices.click({ position: { x: 4, y: 8 } })
  await expect(page.locator('#art')).toHaveCount(1)
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page.locator('#art')).toHaveCount(1)
})

test('holding Enter on New Image does not discard the drawing or its history', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect id="art" x="50" y="50" width="80" height="40"/></svg>')
  const art = page.locator('#art')
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const rect = document.getElementById('art')
    canvas.changeSelectedAttribute('x', '60', [rect])
    canvas.changeSelectedAttribute('x', '70', [rect])
  })
  await page.locator('#tool_undo').click()
  await expect(art).toHaveAttribute('x', '60')
  const history = () => page.evaluate(() => {
    const { undoMgr } = window.svgEditor.svgCanvas
    return [undoMgr.getUndoStackSize(), undoMgr.getRedoStackSize()]
  })
  const before = await history()
  expect(before[0]).toBeGreaterThan(0)
  expect(before[1]).toBeGreaterThan(0)

  await openMainMenu(page)
  await page.keyboard.press('Home')
  await expect(page.locator('#tool_clear').getByRole('menuitem')).toBeFocused()
  const dialog = page.locator('se-elix-alert-dialog')
  await page.keyboard.down('Enter')
  try {
    await expect(dialog).toBeVisible()
    // A second keydown without a keyup simulates a physically held Enter key.
    await page.keyboard.down('Enter')
  } finally {
    await page.keyboard.up('Enter')
  }
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('#choiceButtonContainer')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(art).toHaveAttribute('x', '60')
  expect(await history()).toEqual(before)

  // Explicitly accepting the confirmation must still clear the drawing.
  await openMainMenu(page)
  await page.locator('#tool_clear').click()
  await dialog.getByRole('button', { name: 'Ok', exact: true }).click()
  await expect(art).toHaveCount(0)
})
