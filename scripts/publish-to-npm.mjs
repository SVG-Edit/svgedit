import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const registry = 'https://registry.npmjs.org'

function readPackage (directory) {
  return JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'))
}

function stableVersion (version) {
  if (typeof version !== 'string' || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
    throw new Error(`Expected a stable npm version, got ${version}`)
  }
  return version.split('.').map(BigInt)
}

function isNewer (version, latest) {
  const current = stableVersion(version)
  const published = stableVersion(latest)
  const index = current.findIndex((part, i) => part !== published[i])
  return index !== -1 && current[index] > published[index]
}

async function needsPublish ({ name, version }) {
  stableVersion(version)
  const response = await fetch(`${registry}/${encodeURIComponent(name)}`, {
    headers: { accept: 'application/vnd.npm.install-v1+json' },
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(30_000)
  })
  if (response.status === 404) return true
  if (!response.ok) throw new Error(`Cannot read npm metadata for ${name}: HTTP ${response.status}`)

  const metadata = await response.json()
  const latest = metadata['dist-tags']?.latest
  if (latest === version) {
    console.log(`${name}@${version} is already tagged latest.`)
    return false
  }
  if (!isNewer(version, latest)) {
    throw new Error(`Refusing to replace ${name}@latest (${latest}) with ${version}`)
  }
  if (Object.hasOwn(metadata.versions, version)) {
    throw new Error(`${name}@${version} is already published under another tag. Check npm before retrying.`)
  }
  return true
}

async function main () {
  const rootPackage = readPackage('.')
  const packages = [...rootPackage.workspaces, '.'].map(directory => ({
    directory,
    ...readPackage(directory)
  }))
  const pending = []
  for (const pkg of packages) {
    if (await needsPublish(pkg)) pending.push(pkg)
  }

  for (const { directory } of pending) {
    execFileSync('npm', ['publish', '--tag', 'latest', '--registry', registry], {
      cwd: directory,
      stdio: 'inherit'
    })
  }
}

main().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
