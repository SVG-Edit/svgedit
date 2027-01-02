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
    window.originalFile = handle('original.svg')
    window.showOpenFilePicker = async () => [window.originalFile]
    window.newFile = handle('new.svg')
    window.showSaveFilePicker = async () => window.newFile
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

test('the first zoom step after Open starts at the new drawing’s zoom', async ({ page }) => {
  const { title } = await openOriginal(page)
  const field = page.locator('#zoom input')
  const zoom = () => page.evaluate(() => window.svgEditor.svgCanvas.getZoom())
  await field.fill('10.5')
  await field.press('Enter')
  await expect.poll(zoom).toBeCloseTo(0.105)
  await page.evaluate(() => {
    window.showOpenFilePicker = async () => [window.newFile]
    window.zoomRequests = 0
    document.getElementById('zoom').addEventListener('change', () => { window.zoomRequests++ })
  })

  await openMainMenu(page)
  await page.locator('#tool_open').click()
  await respond(page, 'Ok')
  await expect(title).toHaveText('new.svg')
  expect(await zoom()).toBe(1)
  expect(await page.evaluate(() => window.zoomRequests)).toBe(0)
  await expect(field).toHaveValue('100.0')
  await page.locator('#zoom #arrow-up').click()
  expect(await zoom()).toBeCloseTo(1.1)
})

for (const errorName of ['QuotaExceededError', 'AbortError']) {
  test(`Save As warns on ${errorName} during close and keeps the original save target`, async ({ page }) => {
    const { title, savedFiles, shortcut } = await openOriginal(page)
    await page.evaluate(() => {
      window.pendingSave = new Promise((resolve, reject) => { window.failSave = reject })
    })
    await expect(page.locator('#tool_open')).toBeHidden()
    await openMainMenu(page)
    await page.locator('#tool_save_as').click()
    await expect.poll(savedFiles).toEqual(['new.svg'])
    await page.evaluate(name => {
      window.failSave(new DOMException('Close failed', name))
      window.pendingSave = undefined
    }, errorName)
    await expect(page.locator('se-elix-alert-dialog')).toContainText('Unable to save SVG')
    await respond(page, 'Ok')
    await expect(title).toHaveText('original.svg')
    await shortcut('s')
    await expect.poll(savedFiles).toEqual(['new.svg', 'original.svg'])
  })
}

test('Save warns when writing to the original file aborts', async ({ page }) => {
  const { shortcut } = await openOriginal(page)
  await page.evaluate(() => {
    window.originalFile.createWritable = async () => new WritableStream({
      write () { throw new DOMException('Write aborted', 'AbortError') }
    })
  })
  await shortcut('s')
  await expect(page.locator('se-elix-alert-dialog')).toContainText('Unable to save SVG')
})

test('cancelling the replacement picker after deleting the original file stays silent', async ({ page }) => {
  const { title, savedFiles, shortcut } = await openOriginal(page)
  await page.evaluate(() => {
    window.originalFile.getFile = async () => { throw new DOMException('Deleted', 'NotFoundError') }
    window.showSaveFilePicker = async () => {
      window.pickerOpened = true
      throw new DOMException('Cancelled', 'AbortError')
    }
  })
  await shortcut('s')
  await page.waitForFunction(() => window.pickerOpened)
  await expect(page.locator('se-elix-alert-dialog')).toHaveCount(0)
  await expect(title).toHaveText('original.svg')
  expect(await savedFiles()).toEqual([])
})

test('cancelling the Save picker does not show a save error', async ({ page }) => {
  await page.addInitScript(() => {
    // browser-fs-access checks for the Open picker to enable both pickers.
    window.showOpenFilePicker = async () => []
    window.showSaveFilePicker = async () => {
      window.pickerOpened = true
      throw new DOMException('Cancelled', 'AbortError')
    }
  })
  await visitAndApproveStorage(page)
  await openMainMenu(page)
  await page.locator('#tool_save').click()
  await page.waitForFunction(() => window.pickerOpened)
  await expect(page.locator('se-elix-alert-dialog')).toHaveCount(0)
})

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

test('repeated saves to the same file commit each drawing in order', async ({ page }) => {
  const { shortcut } = await openOriginal(page)
  await setSvgSource(page, '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle id="dot" cx="50" cy="50" r="10"/></svg>')
  await page.evaluate(() => {
    window.commits = []
    window.originalFile.createWritable = async () => {
      const chunks = []
      return new WritableStream({
        write (chunk) { chunks.push(chunk) },
        async close () {
          const source = await new Blob(chunks).text()
          const svg = new DOMParser().parseFromString(source, 'image/svg+xml')
          if (!window.finishSave) await new Promise(resolve => { window.finishSave = resolve })
          window.commits.push(svg.querySelector('circle').getAttribute('r'))
        }
      })
    }
  })
  await shortcut('s')
  await page.waitForFunction(() => Boolean(window.finishSave))
  for (const radius of ['20', '30']) {
    await page.evaluate(r => {
      window.svgEditor.svgCanvas.changeSelectedAttribute('r', r, [document.getElementById('dot')])
    }, radius)
    await shortcut('s')
  }
  // An edit made after the last Save must stay out of the queued snapshots.
  await page.evaluate(() => {
    window.svgEditor.svgCanvas.changeSelectedAttribute('r', '40', [document.getElementById('dot')])
    window.finishSave()
  })
  await expect.poll(() => page.evaluate(() => window.commits.length)).toBe(3)
  expect(await page.evaluate(() => window.commits)).toEqual(['10', '20', '30'])
})

test('a delayed file check cannot queue an older drawing behind a newer Save', async ({ page }) => {
  const { savedFiles, shortcut } = await openOriginal(page)
  await page.evaluate(() => {
    const getFile = window.originalFile.getFile
    window.originalFile.getFile = async () => {
      window.originalFile.getFile = getFile
      await new Promise(resolve => { window.finishCheck = resolve })
      return getFile()
    }
    window.pendingSave = new Promise(resolve => { window.finishSave = resolve })
  })
  await shortcut('s')
  await page.waitForFunction(() => Boolean(window.finishCheck))
  await shortcut('s')
  await expect.poll(savedFiles).toEqual(['original.svg'])
  await page.evaluate(() => window.finishCheck())
  await shortcut('s')
  await page.evaluate(() => window.finishSave())
  await expect.poll(savedFiles).toEqual(['original.svg', 'original.svg'])
})

test('a failed write lets the next Save to the same file proceed', async ({ page }) => {
  const { savedFiles, shortcut } = await openOriginal(page)
  await page.evaluate(() => {
    window.pendingSave = new Promise((resolve, reject) => { window.failSave = reject })
  })
  await shortcut('s')
  await expect.poll(savedFiles).toEqual(['original.svg'])
  await page.evaluate(() => { window.pendingSave = undefined })
  await shortcut('s')
  expect(await savedFiles()).toEqual(['original.svg'])
  await page.evaluate(() => window.failSave(new DOMException('Disk full', 'QuotaExceededError')))
  await expect(page.locator('se-elix-alert-dialog')).toContainText('Unable to save SVG')
  await expect.poll(savedFiles).toEqual(['original.svg', 'original.svg'])
})

test('New leaves already requested writes on the old file', async ({ page }) => {
  const { savedFiles, shortcut, title } = await openOriginal(page)
  await page.evaluate(() => {
    window.pendingSave = new Promise(resolve => { window.finishSave = resolve })
  })
  await shortcut('s')
  await expect.poll(savedFiles).toEqual(['original.svg'])
  await page.evaluate(() => { window.pendingSave = undefined })
  await shortcut('s')
  await shortcut('n')
  await respond(page, 'Ok')
  await expect(title).toHaveText('untitled.svg')
  await page.evaluate(() => window.finishSave())
  await expect.poll(savedFiles).toEqual(['original.svg', 'original.svg'])
  await expect(title).toHaveText('untitled.svg')
  await shortcut('s')
  await expect.poll(savedFiles).toEqual(['original.svg', 'original.svg', 'new.svg'])
})

test('a slow Save cannot take back the destination after Save As', async ({ page }) => {
  const { title, savedFiles, shortcut } = await openOriginal(page)
  await page.evaluate(() => {
    window.pendingSave = new Promise(resolve => { window.finishSave = resolve })
  })
  await shortcut('s')
  await expect.poll(savedFiles).toEqual(['original.svg'])
  await page.evaluate(() => { window.pendingSave = undefined })
  await openMainMenu(page)
  await page.locator('#tool_save_as').click()
  await expect(title).toHaveText('new.svg')

  await page.evaluate(() => window.finishSave())
  await shortcut('s')
  await expect.poll(savedFiles).toHaveLength(3)
  await expect(title).toHaveText('new.svg')
  expect(await savedFiles()).toEqual(['original.svg', 'new.svg', 'new.svg'])
})

test('cancelling a later Save As keeps a successful pending destination', async ({ page }) => {
  const { title, savedFiles, shortcut } = await openOriginal(page)
  await page.evaluate(() => {
    window.pendingSave = new Promise(resolve => { window.finishSave = resolve })
  })
  await expect(page.locator('#tool_open')).toBeHidden()
  await openMainMenu(page)
  await page.locator('#tool_save_as').click()
  await expect.poll(savedFiles).toEqual(['new.svg'])
  await page.evaluate(() => {
    window.showSaveFilePicker = async () => {
      window.pickerCancelled = true
      throw new DOMException('Cancelled', 'AbortError')
    }
  })
  await expect(page.locator('#tool_save_as')).toBeHidden()
  await openMainMenu(page)
  await page.locator('#tool_save_as').click()
  await page.waitForFunction(() => window.pickerCancelled)
  await page.evaluate(() => window.finishSave())
  await expect(title).toHaveText('new.svg')
  await shortcut('s')
  await expect.poll(savedFiles).toEqual(['new.svg', 'new.svg'])
  await expect(page.locator('se-elix-alert-dialog')).toHaveCount(0)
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

for (const action of ['New', 'Open']) {
  test(`a Save failing after ${action} does not interrupt the new document`, async ({ page }) => {
    const { title, savedFiles, shortcut } = await openOriginal(page)
    await setSvgSource(page, '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><circle r="5"/></svg>')
    await page.evaluate(() => {
      window.pendingSave = new Promise((resolve, reject) => { window.failSave = reject })
      window.showOpenFilePicker = async () => [window.newFile]
    })
    await shortcut('s')
    await expect.poll(savedFiles).toEqual(['original.svg'])
    if (action === 'New') {
      await shortcut('n')
    } else {
      await openMainMenu(page)
      await page.locator('#tool_open').click()
    }
    await respond(page, 'Ok')
    await expect(title).toHaveText(action === 'New' ? 'untitled.svg' : 'new.svg')
    await page.evaluate(() => window.failSave(new DOMException('Disk full', 'QuotaExceededError')))
    await expect(page.locator('se-elix-alert-dialog')).toHaveCount(0)
  })
}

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

for (const zoom of ['100', '200', '50']) {
  test(`New at ${zoom}% gives the configured page size without an undo step`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600">
      <rect x="40" y="40" width="100" height="100"/>
    </svg>`)
    await page.locator('#zoom #down').click()
    await page.locator(`#zoom se-text[value="${zoom}"]`).click()
    await openMainMenu(page)
    await page.locator('#tool_clear').click()
    await respond(page, 'Ok')
    await expect(page.locator('#title_panel > p')).toHaveText('untitled.svg')

    const page640 = { w: 640, h: 480, zoom: 1, viewBox: '0 0 640 480' }
    const readPage = () => page.evaluate(() => {
      const canvas = window.svgEditor.svgCanvas
      const { w, h, zoom } = canvas.getResolution()
      return { w, h, zoom, viewBox: canvas.getSvgContent().getAttribute('viewBox') }
    })
    expect(await readPage()).toEqual(page640)
    expect(await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())).toBe(0)
    await expect(page.locator('#tool_undo')).toHaveAttribute('disabled')
  })
}

test('opening a malformed SVG keeps the drawing, history and save target', async ({ page }) => {
  const { title, savedFiles, shortcut } = await openOriginal(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <rect id="drawing" x="40" y="40" width="100" height="100"/>
  </svg>`)
  await expect(page.locator('#drawing')).toHaveCount(1)
  await page.locator('#zoom #arrow-up').click()
  await expect(page.locator('#zoom input')).toHaveValue('110.0')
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
  await expect(page.locator('#zoom input')).toHaveValue('110.0')
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.getZoom())).toBeCloseTo(1.1)
  expect.soft(await page.locator('#drawing').count()).toBe(1)
  expect.soft(await undoCount()).toBe(before)
  await shortcut('s')
  await expect.poll(savedFiles).toEqual(['original.svg'])
})

test('a late Open failure restores the drawing, history and save target', async ({ page }) => {
  const { title, savedFiles, shortcut } = await openOriginal(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="120">
    <rect id="kept" width="40" height="40"/>
  </svg>`)
  const state = () => page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const { undoMgr } = canvas
    return [
      canvas.getSvgContent() === window.originalRoot,
      canvas.getCurrentDrawing() === window.originalDrawing,
      undoMgr.getUndoStackSize(), undoMgr.getRedoStackSize(),
      canvas.contentW, canvas.contentH, canvas.getZoom()
    ]
  })
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    window.originalRoot = canvas.getSvgContent()
    window.originalDrawing = canvas.getCurrentDrawing()
    window.originalHistory = canvas.undoMgr
    canvas.setCurrentZoom(2)
    window.svgEditor.updateCanvas()
    const convert = canvas.convertGradients
    canvas.convertGradients = () => {
      canvas.convertGradients = convert
      window.failedDuringOpen = true
      throw new Error('Simulated SVG processing failure')
    }
    window.showOpenFilePicker = async () => [{
      name: 'next.svg',
      kind: 'file',
      getFile: async () => new File(['<svg xmlns="http://www.w3.org/2000/svg" width="350" height="180"><circle id="incoming" r="5"/></svg>'], 'next.svg')
    }]
  })
  const before = await state()
  const open = async () => {
    await openMainMenu(page)
    await page.locator('#tool_open').click()
    await respond(page, 'Ok')
  }
  await open()
  await expect(page.locator('se-elix-alert-dialog')).toContainText('Unable to load SVG')
  await respond(page, 'Ok')
  expect(await page.evaluate(() => window.failedDuringOpen)).toBe(true)
  await expect(title).toHaveText('original.svg')
  expect.soft(await state()).toEqual(before)
  expect.soft(await page.locator('#kept').count()).toBe(1)
  expect.soft(await page.locator('#incoming').count()).toBe(0)
  await shortcut('s')
  await expect.poll(savedFiles).toEqual(['original.svg'])

  await page.locator('#tool_undo').click()
  await expect(page.locator('#kept')).toHaveCount(0)
  await page.locator('#tool_redo').click()
  await expect(page.locator('#kept')).toHaveCount(1)
  await open()
  await expect(title).toHaveText('next.svg')
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr === window.originalHistory)).toBe(true)
  await expect(page.locator('#incoming')).toHaveCount(1)
  await expect(page.locator('#kept')).toHaveCount(0)
})

for (const action of ['New', 'Open']) {
  test(`a delayed file read cannot replace the drawing after ${action}`, async ({ page }) => {
    const { title, savedFiles, shortcut } = await openOriginal(page)
    await setSvgSource(page, '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="20" height="20"/></svg>')
    await page.evaluate(() => {
      window.originalFile.getFile = async () => {
        const file = new File([], 'late.svg', { type: 'image/svg+xml' })
        file.text = () => new Promise(resolve => {
          window.finishRead = () => resolve('<svg xmlns="http://www.w3.org/2000/svg"><rect id="late" width="50" height="50"/></svg>')
        })
        return file
      }
    })
    await openMainMenu(page)
    await page.locator('#tool_open').click()
    await respond(page, 'Ok')
    await page.waitForFunction(() => typeof window.finishRead === 'function')
    if (action === 'New') {
      await shortcut('n')
      await respond(page, 'Ok')
    } else {
      await page.evaluate(() => { window.showOpenFilePicker = async () => [window.newFile] })
      // The file read can start before the first menu finishes closing.
      await expect(page.locator('#tool_open')).toBeHidden()
      await openMainMenu(page)
      await page.locator('#tool_open').click()
      await respond(page, 'Ok')
    }
    const expectedTitle = action === 'New' ? 'untitled.svg' : 'new.svg'
    await expect(title).toHaveText(expectedTitle)
    await setSvgSource(page, '<svg xmlns="http://www.w3.org/2000/svg"><circle id="current" r="20"/></svg>')
    await page.evaluate(() => window.finishRead())
    expect.soft(await title.textContent()).toBe(expectedTitle)
    await expect(page.locator('#late')).toHaveCount(0)
    await expect(page.locator('#current')).toHaveCount(1)
    expect(await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())).toBeGreaterThan(0)
    await shortcut('s')
    await expect.poll(savedFiles).toEqual(['new.svg'])
  })
}

// Distinct handles with the same name can point to the same file or to two folders.
const trackSnapshots = async (page, sameEntry) => {
  const { shortcut } = await openOriginal(page)
  await setSvgSource(page, '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle id="dot" cx="50" cy="50" r="10"/></svg>')
  await page.evaluate(same => {
    window.commits = []
    window.newFile.name = window.originalFile.name
    for (const file of [window.originalFile, window.newFile]) {
      file.isSameEntry = async other => {
        window.compared = true
        return same || file === other
      }
      file.createWritable = async () => {
        const chunks = []
        return new WritableStream({
          write (chunk) { chunks.push(chunk) },
          async close () {
            if (file === window.originalFile && window.pendingSave) {
              window.closing = true
              await window.pendingSave
            }
            const svg = new DOMParser().parseFromString(await new Blob(chunks).text(), 'image/svg+xml')
            window.commits.push([file === window.originalFile ? 'original' : 'picked', svg.querySelector('circle').getAttribute('r')])
          }
        })
      }
    }
  }, sameEntry)
  return {
    save: () => shortcut('s'),
    saveAs: async () => {
      await openMainMenu(page)
      await page.locator('#tool_save_as').click()
    },
    edit: () => page.evaluate(() => window.svgEditor.svgCanvas.changeSelectedAttribute('r', '25', [document.getElementById('dot')])),
    commits: () => page.evaluate(() => window.commits)
  }
}

for (const sameEntry of [true, false]) {
  const destination = sameEntry ? 'the original file' : 'another file with the same name'
  test(`Save As to ${destination} while Save is closing`, async ({ page }) => {
    const { save, saveAs, edit, commits } = await trackSnapshots(page, sameEntry)
    await page.evaluate(() => {
      window.pendingSave = new Promise(resolve => { window.finishSave = resolve })
    })
    await save()
    await page.waitForFunction(() => window.closing)
    await edit()
    await saveAs()
    // The picker must open immediately. Only a different file may finish first.
    await page.waitForFunction(same => (same && window.compared) || window.commits.length, sameEntry)
    await page.evaluate(() => window.finishSave())
    const original = ['original', '10']
    const picked = ['picked', '25']
    await expect.poll(commits).toEqual(sameEntry ? [original, picked] : [picked, original])
  })

  for (const slow of ['Save', 'Save As']) {
    test(`a delayed ${slow} preserves the latest snapshot per file when Save As targets ${destination}`, async ({ page }) => {
      const { save, saveAs, edit, commits } = await trackSnapshots(page, sameEntry)
      await page.evaluate(slow => {
        if (slow === 'Save') {
          const getFile = window.originalFile.getFile
          window.originalFile.getFile = async () => {
            window.originalFile.getFile = getFile
            await new Promise(resolve => { window.release = resolve })
            return getFile()
          }
        } else {
          window.showSaveFilePicker = () => new Promise(resolve => { window.release = () => resolve(window.newFile) })
        }
      }, slow)
      const saveFirst = slow === 'Save'
      await (saveFirst ? save() : saveAs())
      await page.waitForFunction(() => !!window.release)
      await edit()
      await (saveFirst ? saveAs() : save())
      const latest = [saveFirst ? 'picked' : 'original', '25']
      await expect.poll(commits).toEqual([latest])
      await page.evaluate(() => window.release())
      // Once a late picker resolves, it must either check the entry or write.
      // A different destination is observable through the saved snapshots.
      if (sameEntry && !saveFirst) await page.waitForFunction(() => window.compared || window.commits.length > 1)
      const expected = [latest]
      if (!sameEntry) expected.push([saveFirst ? 'original' : 'picked', '10'])
      await expect.poll(commits).toEqual(expected)
      // The delayed copy cannot become the destination of the next Save.
      await save()
      await expect.poll(commits).toEqual([...expected, latest])
    })
  }
}
