import { test as base, expect } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

export async function writeCoverage (frames, testInfo, dir) {
  const { testId, repeatEachIndex, retry } = testInfo
  for (const [index, frame] of frames.entries()) {
    let coverage
    try {
      coverage = await frame.evaluate(() => globalThis.__coverage__ || null)
    } catch (error) {
      // A child frame can disappear after page.frames() takes its snapshot.
      // A getter can also throw just before its frame detaches.
      if (frame.isDetached() && error.message === 'frame.evaluate: Frame was detached') continue
      throw error
    }
    if (!coverage) continue

    fs.mkdirSync(dir, { recursive: true })
    const file = `playwright-${testId}-${repeatEachIndex}-${retry}-${index}.json`
    fs.writeFileSync(path.join(dir, file), JSON.stringify(coverage))
  }
}

// Playwright fixture that captures Istanbul coverage from instrumented builds.
export const test = base.extend({
  page: async ({ page }, use, testInfo) => {
    await use(page)
    await writeCoverage(page.frames(), testInfo, path.join(process.cwd(), '.nyc_output'))
  }
})

export { expect }
