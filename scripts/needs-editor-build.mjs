import { existsSync } from 'node:fs'
import { readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const getLatestMtime = async (root) => {
  // Removing or renaming a file changes its directory, not the surviving files.
  let latest = (await stat(root)).mtimeMs
  const entries = await readdir(root, { withFileTypes: true })
  for (const entry of entries) {
    const fullPath = join(root, entry.name)
    if (entry.isDirectory()) {
      const childLatest = await getLatestMtime(fullPath)
      if (childLatest > latest) latest = childLatest
    } else {
      const fileStat = await stat(fullPath)
      if (fileStat.mtimeMs > latest) latest = fileStat.mtimeMs
    }
  }
  return latest
}

const completionMarker = root => join(root, 'dist', 'editor', '.playwright-built')

export const needsEditorBuild = async (root) => {
  const distIndex = join(root, 'dist', 'editor', 'index.html')
  const distEditor = join(root, 'dist', 'editor', 'Editor.js')
  if (!existsSync(completionMarker(root)) || !existsSync(distIndex) || !existsSync(distEditor)) return true

  const editorContent = await readFile(distEditor, 'utf-8')
  if (!editorContent.includes('__coverage__')) {
    console.log('Existing build lacks coverage instrumentation, rebuilding...')
    return true
  }

  // Check the canvas entry and both source directories, without walking dist or node_modules.
  const canvas = join(root, 'packages', 'svgcanvas')
  const distStat = await stat(distIndex)
  const entry = await stat(join(canvas, 'svgcanvas.js'))
  const latestSource = await Promise.all([
    getLatestMtime(join(canvas, 'common')),
    getLatestMtime(join(canvas, 'core')),
    getLatestMtime(join(root, 'src'))
  ])
  return Math.max(entry.mtimeMs, ...latestSource) > distStat.mtimeMs
}

export const ensureEditorBuild = async (root, build) => {
  if (!await needsEditorBuild(root)) return

  // postbuild copies index.html before it finishes bundling the extensions.
  const marker = completionMarker(root)
  await rm(marker, { force: true })
  await build()
  await writeFile(marker, '')
}
