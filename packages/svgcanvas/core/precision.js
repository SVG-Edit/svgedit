import { shortFloat } from './units.js'

export const precisionKeys = ['geometry_precision', 'transform_precision']
export const validPrecision = n => Number.isInteger(n) && n >= 0 && n <= 15

// Keep the stored representation separate from the numeric canvas option.
// Empty and invalid values must not be coerced to the valid zero setting.
export const readPrecision = value => {
  if (typeof value !== 'string' || !/^\d{1,2}$/.test(value)) return undefined
  const digits = Number(value)
  return validPrecision(digits) ? digits : undefined
}

const transformArity = new Map([
  ['matrix', [6]], ['translate', [1, 2]], ['scale', [1, 2]],
  ['rotate', [1, 3]], ['skewX', [1]], ['skewY', [1]]
])

// Consume the entire number list. Merely collecting numeric substrings can
// silently turn malformed data or unit-bearing CSS into a different transform.
const parseNumbers = (data, limit = Infinity) => {
  const number = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y
  const separator = /(?:[\t\n\r ]*,[\t\n\r ]*|[\t\n\r ]+|(?=[+-]))/y
  const values = []
  let pos = 0
  while (pos < data.length) {
    number.lastIndex = pos
    const token = number.exec(data)
    if (!token || values.length === limit) return null
    const value = Number(token[0])
    if (!Number.isFinite(value)) return null
    values.push(value)
    pos = number.lastIndex
    if (pos === data.length) break
    separator.lastIndex = pos
    if (!separator.exec(data) || separator.lastIndex === data.length) return null
    pos = separator.lastIndex
  }
  return values
}

export const roundPoints = (data, digits) => {
  const values = parseNumbers(data.trim())
  if (!values?.length || values.length % 2) return data
  return values.map(n => shortFloat(n, digits)).join(' ')
}

export const roundTransform = (data, digits) => {
  const tag = /([a-zA-Z]+)([\t\n\r ]*)\(([^()]*)\)/y
  const separator = /[\t\n\r ]*(?:,[\t\n\r ]*)?/y
  let pos = data.match(/^[\t\n\r ]*/)[0].length
  const out = [data.slice(0, pos)]
  while (pos < data.length) {
    tag.lastIndex = pos
    const match = tag.exec(data)
    if (!match) return data
    const [, name, gap, args] = match
    const arity = transformArity.get(name)
    const values = arity && parseNumbers(args.trim(), 6)
    if (!values || !arity.includes(values.length)) return data
    out.push(name, gap, '(', values.map(n => shortFloat(n, digits)).join(' '), ')')
    separator.lastIndex = tag.lastIndex
    const ending = separator.exec(data)[0]
    if (separator.lastIndex === data.length && ending.includes(',')) return data
    out.push(ending)
    pos = separator.lastIndex
  }
  return out.join('')
}
