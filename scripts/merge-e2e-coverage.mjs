import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

// Use the same Istanbul coverage library as the existing NYC dependency.
// Unlike "nyc merge", this does not remap source locations before the final
// NYC report combines the browser results with the Vitest coverage.
const require = createRequire(import.meta.url)
const nycRequire = createRequire(require.resolve('nyc/package.json'))
const { createCoverageMap } = nycRequire('istanbul-lib-coverage')

const [inputDir, outputFile] = process.argv.slice(2)
if (!inputDir || !outputFile) throw new Error('Expected input directory and output file')

const files = (await readdir(inputDir)).filter(file => file.endsWith('.json')).sort()
if (files.length === 0) throw new Error('No browser coverage files found')

const coverage = createCoverageMap({})
for (const file of files) {
  coverage.merge(JSON.parse(await readFile(join(inputDir, file), 'utf8')))
}
if (coverage.files().length === 0) throw new Error('Browser coverage is empty')

await mkdir(dirname(outputFile), { recursive: true })
await writeFile(outputFile, JSON.stringify(coverage))
console.log(`Merged ${files.length} raw coverage files without remapping`)
