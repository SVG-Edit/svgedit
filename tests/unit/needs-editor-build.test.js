import { mkdir, mkdtemp, rm, unlink, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { needsEditorBuild } from '../../scripts/needs-editor-build.mjs'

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
  await put('dist/editor/index.html', 200)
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
