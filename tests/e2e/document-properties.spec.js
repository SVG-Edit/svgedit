import { test, expect } from './fixtures.js'
import { openMainMenu, visitAndApproveStorage } from './helpers.js'

const open = async page => {
  await openMainMenu(page)
  await page.locator('#tool_docprops').click()
  await expect(page.locator('#canvas_width')).toBeVisible()
}
const close = async (page, button) => {
  await page.locator(button).click()
  await expect(page.locator('#canvas_width')).toBeHidden()
  // The menu closes a moment later, and a click before that doesn't open it again
  await expect(page.locator('#tool_docprops')).toBeHidden()
}

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
})

test('the document properties keep how pictures are saved', async ({ page }) => {
  const saved = () => page.evaluate(() => window.svgEditor.configObj.pref('img_save'))
  await open(page)
  await expect(page.locator('#image_embed')).toBeChecked()
  await page.locator('#image_ref').check()
  await close(page, '#tool_docprops_save')
  expect(await saved()).toBe('ref')

  await open(page)
  await expect(page.locator('#image_ref')).toBeChecked()
  await page.locator('#image_embed').check()
  await close(page, '#tool_docprops_save')
  expect(await saved()).toBe('embed')
})

test('the document properties forget changes that were cancelled', async ({ page }) => {
  await open(page)
  await page.locator('#canvas_title').fill('Other')
  await page.locator('#canvas_width').fill('999')
  await page.locator('#image_ref').check()
  await close(page, '#tool_docprops_cancel')

  await open(page)
  await expect(page.locator('#canvas_title')).toHaveValue('')
  await expect(page.locator('#canvas_width')).toHaveValue('640')
  await expect(page.locator('#image_embed')).toBeChecked()

  await page.locator('#resolution').selectOption('content')
  await close(page, '#tool_docprops_cancel')
  await open(page)
  await expect(page.locator('#canvas_width')).toHaveValue('640')
  await expect(page.locator('#canvas_height')).toHaveValue('480')
})

test('the document properties mark the size that is not valid', async ({ page }) => {
  await open(page)
  await page.locator('#canvas_title').fill('Other')
  await page.locator('#canvas_height').fill('tall')
  await page.locator('#tool_docprops_save').click()
  await expect(page.locator('label.error')).toHaveCount(1)
  await expect(page.locator('label.error #canvas_height')).toBeVisible()

  // After Cancel nothing is left of it, also not the title
  await page.locator('se-elix-alert-dialog button').click()
  await close(page, '#tool_docprops_cancel')
  await open(page)
  await expect(page.locator('label.error')).toHaveCount(0)
  await expect(page.locator('#canvas_title')).toHaveValue('')
  await expect(page.locator('#canvas_height')).toHaveValue('480')
})
