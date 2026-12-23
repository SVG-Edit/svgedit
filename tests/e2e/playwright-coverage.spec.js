import fs from 'node:fs'
import path from 'node:path'
import { test, expect } from '@playwright/test'
import { test as coverageTest, writeCoverage } from './fixtures.js'

const reports = dir => fs.readdirSync(dir).sort().map(file =>
  JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'))
)

test('collects coverage from an editor even when the host has none', async ({ page }, testInfo) => {
  await page.setContent('<iframe></iframe>')
  const dir = testInfo.outputPath('reports')
  await writeCoverage(page.frames(), testInfo, dir)
  expect(fs.existsSync(dir)).toBe(false)

  await page.frames()[1].evaluate(() => { globalThis.__coverage__ = { editor: 1 } })
  await writeCoverage(page.frames(), testInfo, dir)
  expect(reports(dir)).toEqual([{ editor: 1 }])
})

test('keeps separate reports for the main page and a second editor', async ({ page }, testInfo) => {
  await page.setContent('<iframe></iframe>')
  await page.evaluate(() => { globalThis.__coverage__ = { editor: 1 } })
  await page.frames()[1].evaluate(() => { globalThis.__coverage__ = { editor: 2 } })
  const dir = testInfo.outputPath('reports')
  await writeCoverage(page.frames(), testInfo, dir)
  expect(reports(dir)).toEqual([{ editor: 1 }, { editor: 2 }])
})

test('keeps reports from tests with the same title', async ({ page }, testInfo) => {
  const dir = testInfo.outputPath('reports')
  for (const id of ['first', 'second']) {
    await page.evaluate(id => { globalThis.__coverage__ = { id } }, id)
    await writeCoverage(page.frames(), { ...testInfo, testId: id }, dir)
  }
  expect(reports(dir)).toEqual([{ id: 'first' }, { id: 'second' }])
})

test('skips a detached frame and still collects the next editor', async ({ page }, testInfo) => {
  await page.setContent('<iframe></iframe><iframe></iframe>')
  const frames = page.frames()
  await frames[2].evaluate(() => { globalThis.__coverage__ = { editor: 1 } })
  const iframe = await frames[1].frameElement()
  await iframe.evaluate(el => el.remove())
  expect(frames[1].isDetached()).toBe(true)
  const dir = testInfo.outputPath('reports')
  await writeCoverage(frames, testInfo, dir)
  expect(reports(dir)).toEqual([{ editor: 1 }])
})

test('reports coverage errors from attached frames', async ({ page }, testInfo) => {
  await page.evaluate(() => {
    Object.defineProperty(globalThis, '__coverage__', {
      get () { throw new Error('Cannot read counters') }
    })
  })
  await expect(writeCoverage(page.frames(), testInfo, testInfo.outputPath('reports')))
    .rejects.toThrow('Cannot read counters')
})

test('preserves a coverage error if the frame detaches before it is handled', async ({ page }, testInfo) => {
  await page.setContent('<iframe></iframe>')
  const frame = page.frames()[1]
  await frame.evaluate(() => {
    Object.defineProperty(globalThis, '__coverage__', {
      get () { throw new Error('Cannot read counters') }
    })
  })
  const detachingFrame = {
    isDetached: () => frame.isDetached(),
    async evaluate (read) {
      try {
        return await frame.evaluate(read)
      } finally {
        await page.locator('iframe').evaluate(el => el.remove())
      }
    }
  }
  await expect(writeCoverage([detachingFrame], testInfo, testInfo.outputPath('reports')))
    .rejects.toThrow('Cannot read counters')
  expect(frame.isDetached()).toBe(true)
})

// Automatic fixtures start before the page fixture and tear down after it.
const teardownTest = coverageTest.extend({
  checkReport: [async ({ context }, use, { testId, repeatEachIndex, retry }) => {
    const file = path.join(process.cwd(), '.nyc_output', `playwright-${testId}-${repeatEachIndex}-${retry}-1.json`)
    // A report from a previous run must not make this test pass.
    fs.rmSync(file, { force: true })
    await context.addInitScript(() => {
      if (window !== window.top) globalThis.__coverage__ = {}
    })
    await use()
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual({})
  }, { auto: true }]
})

teardownTest('the page fixture writes embedded coverage at teardown', async ({ page }) => {
  await page.setContent('<iframe srcdoc="<p>Editor</p>"></iframe>')
  expect(await page.evaluate(() => globalThis.__coverage__)).toBeUndefined()
  expect(await page.frames()[1].evaluate(() => globalThis.__coverage__)).toEqual({})
})
