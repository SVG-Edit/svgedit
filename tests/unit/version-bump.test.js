// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
