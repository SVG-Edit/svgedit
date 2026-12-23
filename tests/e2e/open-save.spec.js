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

const openOriginal = async page => {
  await page.addInitScript(() => {
    window.savedFiles = []
    const handle = name => ({
      name,
      kind: 'file',
      getFile: async () => new File(['<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"/>'], name),
      createWritable: async () => new WritableStream({
        close () {
          window.savedFiles.push(name)
          return window.pendingSave
        }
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
  return { title, savedFiles, shortcut }
}

test('Save only reuses the opened file until New is confirmed', async ({ page }) => {
  const { title, savedFiles, shortcut } = await openOriginal(page)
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

test('a Save finishing after New cannot restore the old title or destination', async ({ page }) => {
  const { title, savedFiles, shortcut } = await openOriginal(page)
  await page.evaluate(() => {
    window.pendingSave = new Promise(resolve => { window.finishSave = resolve })
  })
  await shortcut('s')
  await expect.poll(savedFiles).toEqual(['original.svg'])

  await shortcut('n')
  await respond(page, 'Ok')
  await expect(title).toHaveText('untitled.svg')
  await page.evaluate(() => window.finishSave())
  expect.soft(await title.textContent()).toBe('untitled.svg')
  await shortcut('s')
  await expect.poll(savedFiles).toEqual(['original.svg', 'new.svg'])
  await expect(title).toHaveText('new.svg')
})

test('Save without file handles uses the document name until New', async ({ page }) => {
  // Use the input and download fallback even in browsers with native pickers.
  await page.addInitScript(() => {
    delete window.showOpenFilePicker
    delete window.showSaveFilePicker
    delete HTMLInputElement.prototype.showPicker
  })
  await visitAndApproveStorage(page)
  await openMainMenu(page)
  const picking = page.waitForEvent('filechooser')
  await page.locator('#tool_open').click()
  await (await picking).setFiles({
    name: 'drawing.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"/>')
  })
  const title = page.locator('#title_panel > p')
  await expect(title).toHaveText('drawing.svg')

  const errors = []
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  const downloadName = async () => {
    await title.click()
    const pending = page.waitForEvent('download')
    await page.keyboard.press('s')
    return (await pending).suggestedFilename()
  }
  expect.soft(await downloadName()).toBe('drawing.svg')
  await title.click()
  await page.keyboard.press('n')
  await respond(page, 'Ok')
  await expect(title).toHaveText('untitled.svg')
  expect(await downloadName()).toBe('untitled.svg')
  expect(errors).toEqual([])
})

test('opening a malformed SVG keeps the drawing, history and save target', async ({ page }) => {
  const { title, savedFiles, shortcut } = await openOriginal(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <rect id="drawing" x="40" y="40" width="100" height="100"/>
  </svg>`)
  await expect(page.locator('#drawing')).toHaveCount(1)
  const undoCount = () => page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())
  const before = await undoCount()
  expect(before).toBeGreaterThan(0)
  await page.evaluate(() => {
    window.showOpenFilePicker = async () => [{
      name: 'broken.svg',
      kind: 'file',
      getFile: async () => new File(['<svg xmlns="http://www.w3.org/2000/svg"><g>'], 'broken.svg', { type: 'image/svg+xml' })
    }]
  })

  await openMainMenu(page)
  await page.locator('#tool_open').click()
  await respond(page, 'Ok') // Confirm opening another file.
  await expect(page.locator('se-elix-alert-dialog')).toContainText('Unable to load SVG')
  await respond(page, 'Ok')
  await expect(title).toHaveText('original.svg')
  expect.soft(await page.locator('#drawing').count()).toBe(1)
  expect.soft(await undoCount()).toBe(before)
  await shortcut('s')
  await expect.poll(savedFiles).toEqual(['original.svg'])
})
