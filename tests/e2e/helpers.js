import { expect } from '@playwright/test'

export async function visitAndApproveStorage (page) {
  await page.goto('about:blank')
  await page.context().clearCookies()
  await page.goto('/index.html')
  await page.evaluate(() => {
    localStorage.clear()
    sessionStorage.clear()
  })
  await page.reload()
  await dismissStorageDialog(page)
  await page.waitForSelector('#svgroot', { timeout: 20000 })
  await selectEnglishAndSnap(page)
  await dismissStorageDialog(page)
}

export async function selectEnglishAndSnap (page) {
  await page.waitForFunction(() => window.svgEditor && window.svgEditor.setConfig, null, { timeout: 20000 })
  await page.evaluate(() => {
    window.svgEditor.setConfig({
      lang: 'en',
      gridSnapping: true
    })
  })
}

export async function openMainMenu (page) {
  await page.locator('#main_button').click()
}

export async function setSvgSource (page, svgMarkup) {
  await dismissStorageDialog(page)
  await page.locator('#tool_source').click()
  const textarea = page.locator('#svg_source_textarea')
  await expect(textarea).toBeVisible()
  await textarea.fill(svgMarkup)
  await page.locator('#tool_source_save').click()
}

export async function dismissStorageDialog (page) {
  const storageDialog = page.locator('se-storage-dialog')
  if (!(await storageDialog.count())) {
    try {
      await storageDialog.waitFor({ state: 'attached', timeout: 3000 })
    } catch {
      return
    }
  }

  const isOpen = await storageDialog.getAttribute('dialog')
  if (isOpen !== 'open') return

  const okButton = storageDialog.locator('button#storage_ok')
  if (await okButton.count()) {
    await okButton.click({ force: true })
  } else {
    await page.evaluate(() => {
      const dialog = document.querySelector('se-storage-dialog')
      dialog?.setAttribute('dialog', 'close')
    })
  }

  await page.waitForFunction(
    () => document.querySelector('se-storage-dialog')?.getAttribute('dialog') !== 'open',
    null,
    { timeout: 5000 }
  ).catch(() => {})
}

export async function clickCanvas (page, point) {
  const canvas = page.locator('#svgroot')
  const box = await canvas.boundingBox()
  if (!box) {
    throw new Error('Could not determine canvas bounds')
  }
  await page.mouse.click(box.x + point.x, box.y + point.y)
}

export async function dragOnCanvas (page, start, end) {
  const canvas = page.locator('#svgroot')
  const box = await canvas.boundingBox()
  if (!box) {
    throw new Error('Could not determine canvas bounds')
  }
  const startX = box.x + start.x
  const startY = box.y + start.y
  const endX = box.x + end.x
  const endY = box.y + end.y

  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(endX, endY)
  await page.mouse.up()
}

// Clicks a point of the drawing. Use it for an instance of a symbol, because
// browsers disagree on the box of a `use`.
export async function clickDrawing (page, x, y, options) {
  const drawing = await page.locator('#canvasBackground > rect').boundingBox()
  await page.mouse.click(drawing.x + x, drawing.y + y, options)
}

// Each ungrouping check compares several 300 × 200 renderings to the same
// original. Keep the pixels in the browser and return only the counts.
export async function captureDrawing (page, { tolerance, clearSelection = false }) {
  const snapshot = await page.evaluateHandle(async ({ tolerance, clearSelection }) => {
    const draw = async () => {
      const { svgCanvas } = window.svgEditor
      if (clearSelection) svgCanvas.clearSelection()
      const image = new Image()
      image.src = 'data:image/svg+xml,' + encodeURIComponent(svgCanvas.getSvgString())
      await image.decode()
      const context = new OffscreenCanvas(300, 200).getContext('2d')
      context.drawImage(image, 0, 0)
      return context.getImageData(0, 0, 300, 200).data
    }
    const before = await draw()
    return {
      nonzeroChannels: before.reduce((count, value) => count + Number(value > 0), 0),
      async countChanged () {
        const after = await draw()
        let count = 0
        for (let i = 0; i < before.length; i += 4) {
          for (let channel = i; channel < i + 4; channel++) {
            if (Math.abs(after[channel] - before[channel]) > tolerance) {
              count++
              break
            }
          }
        }
        return count
      }
    }
  }, { tolerance, clearSelection })
  return {
    nonzeroChannels: await snapshot.evaluate(data => data.nonzeroChannels),
    countChanged: () => snapshot.evaluate(data => data.countChanged()),
    dispose: () => snapshot.dispose()
  }
}
