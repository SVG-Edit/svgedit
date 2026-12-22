import fs from 'node:fs'
import path from 'node:path'
import { test, expect } from '@playwright/test'
import { writeCoverage } from './fixtures.js'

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
