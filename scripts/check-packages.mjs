// Inspect what npm would ship, including files omitted by ignore rules.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const manifest = dir => JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
const root = manifest('.')
const packages = [root, ...root.workspaces.map(manifest)]
const packed = JSON.parse(execFileSync(process.execPath, [
  process.env.npm_execpath, 'pack', '--dry-run', '--json', '--ignore-scripts',
  '--workspaces', '--include-workspace-root'
], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }))

for (const pkg of packages) {
  const archive = packed.find(entry => entry.name === pkg.name)
  if (!archive) throw new Error(`npm pack omitted ${pkg.name}`)
  const files = new Set(archive.files.map(file => file.path))
  for (const field of ['main', 'module', 'types']) {
    const path = pkg[field]
    if (path && !files.has(path.replace(/^\.\//, ''))) {
      console.error(`${pkg.name}: ${field} points to ${path}, which is missing from the package`)
      process.exitCode = 1
    }
  }
}
