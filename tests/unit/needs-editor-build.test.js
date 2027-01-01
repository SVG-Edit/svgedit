import { mkdir, mkdtemp, rm, unlink, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { ensureEditorBuild, needsEditorBuild } from '../../scripts/needs-editor-build.mjs'

let root
const entry = 'packages/svgcanvas/svgcanvas.js'
const shared = 'packages/svgcanvas/common/util.js'
const bundle = 'dist/editor/Editor.js'

const put = async (file, time, content = '') => {
  const path = join(root, file)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, content)
  await utimes(path, time, time)
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'svgedit-preview-'))
  await put('src/editor/Editor.js', 100)
  await put('packages/svgcanvas/core/path.js', 100)
  await put(entry, 100)
  await put(shared, 100)
  await put(bundle, 200, '__coverage__')
  for (const dir of ['src', 'src/editor', 'packages/svgcanvas/common', 'packages/svgcanvas/core']) {
    await utimes(join(root, dir), 100, 100)
  }
  await put('dist/editor/index.html', 200)
  await put('dist/editor/.playwright-built', 200)
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

it.each([entry, shared, 'packages/svgcanvas/core/path.js', 'src/editor/Editor.js'])(
  'rebuilds the Playwright preview after changing %s',
  async file => {
    await put(file, 300)
    expect(await needsEditorBuild(root)).toBe(true)
  }
)

it('reuses a current preview despite newer generated files', async () => {
  await put('packages/svgcanvas/dist/svgcanvas.js', 300)
  expect(await needsEditorBuild(root)).toBe(false)
})

it.each([bundle, 'dist/editor/index.html'])('rebuilds when %s is missing', async file => {
  await unlink(join(root, file))
  expect(await needsEditorBuild(root)).toBe(true)
})

it('rebuilds an editor bundle without coverage', async () => {
  await put(bundle, 200)
  expect(await needsEditorBuild(root)).toBe(true)
})

it('rebuilds when a source file was removed', async () => {
  await unlink(join(root, shared))
  expect(await needsEditorBuild(root)).toBe(true)
})

it('retries a failed postbuild before reusing the preview', async () => {
  await unlink(join(root, 'dist/editor/index.html'))
  await expect(ensureEditorBuild(root, async () => {
    await put('dist/editor/index.html', 200)
    throw new Error('extension build failed')
  })).rejects.toThrow('extension build failed')
  expect(await needsEditorBuild(root)).toBe(true)

  await ensureEditorBuild(root, () => put('dist/editor/index.html', 200))
  expect(await needsEditorBuild(root)).toBe(false)
})
