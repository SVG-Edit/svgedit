// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const script = fileURLToPath(new URL('../../scripts/version-bump.mjs', import.meta.url))

it.each(['08.0.0', '8.01.0', '8.0.01', '9007199254740992.0.0'])(
  'rejects %s before rewriting the release manifest',
  (version) => {
    const cwd = mkdtempSync(join(tmpdir(), 'svgedit-release-'))
    const manifest = join(cwd, 'package.json')
    const original = JSON.stringify({ name: 'example', version: '7.5.0' })
    try {
      writeFileSync(manifest, original)
      const output = execFileSync(process.execPath, [script], {
        cwd,
        input: version + '\n',
        encoding: 'utf8',
        env: { ...process.env, npm_config_offline: 'true', npm_config_ignore_scripts: 'true' }
      })
      expect(output).toContain('Invalid semver: ' + version)
      expect(readFileSync(manifest, 'utf8')).toBe(original)
    } finally {
      rmSync(cwd, { recursive: true, force: true })
    }
  }
)

it('keeps the original manifests and lockfile if npm fails mid-refresh', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'svgedit-release-'))
  const root = join(cwd, 'package.json')
  const workspace = join(cwd, 'editor', 'package.json')
  const lock = join(cwd, 'package-lock.json')
  const originalRoot = JSON.stringify({
    name: 'example',
    version: '7.5.0',
    workspaces: ['editor'],
    dependencies: { editor: '7.5.0' }
  })
  const originalWorkspace = JSON.stringify({ name: 'editor', version: '7.5.0' })
  try {
    mkdirSync(join(cwd, 'editor'))
    writeFileSync(root, originalRoot)
    writeFileSync(workspace, originalWorkspace)
    writeFileSync(lock, '{}\n')
    // Simulate npm writing a partial lockfile before returning a failure.
    const windows = process.platform === 'win32'
    const stub = windows
      ? '@echo off\r\necho incomplete>package-lock.json\r\necho simulated failure\r\nexit /b 1\r\n'
      : '#!/bin/sh\necho incomplete > package-lock.json\necho simulated failure\nexit 1\n'
    writeFileSync(join(cwd, windows ? 'npm.cmd' : 'npm'), stub, { mode: 0o755 })
    const result = spawnSync(process.execPath, [script], {
      cwd,
      input: 'p\n',
      encoding: 'utf8',
      env: { ...process.env, PATH: cwd, npm_config_offline: 'true', npm_config_ignore_scripts: 'true' }
    })
    expect(result.stdout).toContain('simulated failure')
    expect(result.status).toBe(1)
    expect(readFileSync(root, 'utf8')).toBe(originalRoot)
    expect(readFileSync(workspace, 'utf8')).toBe(originalWorkspace)
    expect(readFileSync(lock, 'utf8')).toBe('{}\n')
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

it.each([false, true])('installs the staged release only if originals stay unchanged (concurrent edit: %s)', (concurrentEdit) => {
  const cwd = mkdtempSync(join(tmpdir(), 'svgedit-release-'))
  const root = join(cwd, 'package.json')
  const workspace = join(cwd, 'editor', 'package.json')
  const lock = join(cwd, 'package-lock.json')
  const originalRoot = JSON.stringify({ name: 'example', version: '7.5.0', workspaces: ['editor'], dependencies: { editor: '7.5.0' } })
  const originalWorkspace = JSON.stringify({ name: 'editor', version: '7.5.0' })
  try {
    mkdirSync(join(cwd, 'editor'))
    writeFileSync(root, originalRoot)
    writeFileSync(workspace, originalWorkspace)
    writeFileSync(lock, '{}\n')
    const windows = process.platform === 'win32'
    const stub = windows
      ? '@echo off\r\necho staged>package-lock.json\r\n' + (concurrentEdit ? 'echo intervening>"%ORIGINAL_FILE%"\r\n' : '') + 'exit /b 0\r\n'
      : '#!/bin/sh\necho staged > package-lock.json\n' + (concurrentEdit ? 'echo intervening > "$ORIGINAL_FILE"\n' : '') + 'exit 0\n'
    writeFileSync(join(cwd, windows ? 'npm.cmd' : 'npm'), stub, { mode: 0o755 })
    const result = spawnSync(process.execPath, [script], {
      cwd,
      input: 'p\n',
      encoding: 'utf8',
      env: { ...process.env, PATH: cwd, ORIGINAL_FILE: root, npm_config_offline: 'true', npm_config_ignore_scripts: 'true' }
    })
    if (concurrentEdit) {
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('File changed during release:')
      expect(readFileSync(root, 'utf8').trim()).toBe('intervening')
      expect(readFileSync(workspace, 'utf8')).toBe(originalWorkspace)
      expect(readFileSync(lock, 'utf8')).toBe('{}\n')
    } else {
      expect(result.status).toBe(0)
      expect(JSON.parse(readFileSync(root, 'utf8'))).toMatchObject({ version: '7.5.1', dependencies: { editor: '7.5.1' } })
      expect(JSON.parse(readFileSync(workspace, 'utf8')).version).toBe('7.5.1')
      expect(readFileSync(lock, 'utf8').trim()).toBe('staged')
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})
