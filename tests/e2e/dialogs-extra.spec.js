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
