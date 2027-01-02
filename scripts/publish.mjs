#!/usr/bin/env node
import { execFileSync } from 'node:child_process'

const repo = 'SVG-Edit/svgedit'
const branch = 'master'

function read (command, args) {
  return execFileSync(command, args, { encoding: 'utf8' }).trim()
}

try {
  if (read('git', ['status', '--porcelain'])) {
    throw new Error('Commit and merge the release changes, then run from a clean checkout.')
  }

  const sha = read('git', ['rev-parse', 'HEAD'])
  const upstream = read('gh', ['api', `repos/${repo}/commits/${branch}`, '--jq', '.sha'])
  if (sha !== upstream) {
    throw new Error(`Check out the current ${repo} ${branch} commit before requesting a release.`)
  }

  execFileSync('gh', [
    'workflow', 'run', 'npmpublish on demand.yml',
    '--repo', repo, '--ref', branch, '--raw-field', `expected_sha=${sha}`
  ], { stdio: 'inherit' })
  console.log(`Release requested. Review the run at https://github.com/${repo}/actions/workflows/npmpublish%20on%20demand.yml`)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
