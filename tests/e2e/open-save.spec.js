import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

const respond = (page, name) => page.locator('se-elix-alert-dialog').getByRole('button', { name }).click()

test('cancelling the Open picker leaves the drawing and undo history intact', async ({ page }) => {
  await page.addInitScript(() => {
    window.showOpenFilePicker = async () => {
      window.pickerOpened = true
      throw new DOMException('Cancelled', 'AbortError')
    }
  })
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <rect id="drawing" x="40" y="40" width="100" height="100"/>
  </svg>`)
  const undoCount = () => page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())
  const before = await undoCount()
  expect(before).toBeGreaterThan(0)

  await openMainMenu(page)
  await page.locator('#tool_open').click()
  await respond(page, 'Ok')
  await page.waitForFunction(() => window.pickerOpened)
  await expect(page.locator('#drawing')).toHaveCount(1)
  expect(await undoCount()).toBe(before)
})

test('Save only reuses the opened file until New is confirmed', async ({ page }) => {
  await page.addInitScript(() => {
    window.savedFiles = []
    const handle = name => ({
      name,
      kind: 'file',
      getFile: async () => new File(['<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"/>'], name),
      createWritable: async () => new WritableStream({
        close () { window.savedFiles.push(name) }
      })
    })
    window.showOpenFilePicker = async () => [handle('original.svg')]
    window.showSaveFilePicker = async () => handle('new.svg')
  })
  await visitAndApproveStorage(page)
  await openMainMenu(page)
  await page.locator('#tool_open').click()
  const title = page.locator('#title_panel > p')
  await expect(title).toHaveText('original.svg')
  const savedFiles = () => page.evaluate(() => window.savedFiles)
  const shortcut = async key => {
    // Move focus off the menu or dialog so the editor receives the key.
    await title.click()
    await page.keyboard.press(key)
  }

  await shortcut('n')
  await respond(page, 'Cancel')
  await shortcut('s')
  await expect.poll(savedFiles).toEqual(['original.svg'])

  await shortcut('n')
  await respond(page, 'Ok')
  await expect(title).toHaveText('untitled.svg')
  await shortcut('s')
  await expect.poll(savedFiles).toEqual(['original.svg', 'new.svg'])
})
