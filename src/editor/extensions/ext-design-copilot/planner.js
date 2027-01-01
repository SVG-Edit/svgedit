// Both the local shortcuts and the browser model use the same small edit language.
// The model never supplies element IDs, DOM selectors, SVG markup or CSS rules.
const actions = ['fill', 'stroke', 'stroke-width', 'opacity', 'text-scale', 'row', 'column']
const targets = ['all', 'text', 'shapes', 'rect', 'circle', 'ellipse', 'line', 'path', 'polygon', 'polyline']
const limits = {
  'stroke-width': [0, 100],
  opacity: [0, 100],
  'text-scale': [10, 500],
  row: [0, 1000],
  column: [0, 1000]
}
const hex = /^#(?:[\da-f]{3}|[\da-f]{6})$/i

export function validatePlan (plan) {
  if (!Array.isArray(plan) || !plan.length || plan.length > 8) return null
  for (const step of plan) {
    if (!step || Object.keys(step).some(key => !['action', 'target', 'value', 'from'].includes(key))) return null
    const { action, target, value, from } = step
    if (!actions.includes(action) || !targets.includes(target)) return null
    if (action === 'fill' || action === 'stroke') {
      if (typeof value !== 'string' || !hex.test(value)) return null
      if (from !== undefined && (typeof from !== 'string' || !hex.test(from))) return null
    } else {
      const [min, max] = limits[action]
      if (from !== undefined || !Number.isFinite(value) || value < min || value > max) return null
      if (action === 'text-scale' && !['all', 'text'].includes(target)) return null
      // Layout uses the original bounds. Don't mix it with size changes.
      if (['row', 'column'].includes(action) && (target !== 'all' || plan.length !== 1)) return null
    }
  }
  return plan
}

// Convert standard CSS color names to an opaque hex value, rejecting other
// CSS syntax. Invalid colors leave the canvas paint unchanged.
function color (word) {
  if (hex.test(word)) return word
  if (!/^[a-z]+$/.test(word) || word === 'currentcolor') return null
  const context = document.createElement('canvas').getContext('2d')
  context.fillStyle = 'transparent'
  context.fillStyle = word
  return hex.test(context.fillStyle) ? context.fillStyle : null
}

function shortcut (text) {
  const target = 'all'
  let match = text.match(/^(?:set )?(fill|stroke)(?: to)? (#[\da-f]+|[a-z]+)$/)
  if (match) return { action: match[1], target, value: color(match[2]) }
  match = text.match(/^make (?:all |the )?(circles|rectangles|paths|shapes|text|ellipses|polygons) (#[\da-f]+|[a-z]+)$/)
  if (match) {
    const types = { circles: 'circle', rectangles: 'rect', paths: 'path', shapes: 'shapes', text: 'text', ellipses: 'ellipse', polygons: 'polygon' }
    return { action: 'fill', target: types[match[1]], value: color(match[2]) }
  }
  match = text.match(/^replace (#[\da-f]+) with (#[\da-f]+)$/)
  if (match) return { action: 'fill', target, from: match[1], value: match[2] }
  match = text.match(/^(?:set )?(opacity|stroke width)(?: to)? (\d+(?:\.\d+)?)(%|px)?$/)
  if (match && (!match[3] || match[3] === (match[1] === 'opacity' ? '%' : 'px'))) {
    return { action: match[1].replace(' ', '-'), target, value: Number(match[2]) }
  }
  match = text.match(/^(increase|decrease) (?:text|font size) by (\d+)%$/)
  if (match) return { action: 'text-scale', target: 'text', value: 100 + (match[1] === 'increase' ? 1 : -1) * Number(match[2]) }
  match = text.match(/^(row|column) (\d+)(?:px)? gap$/)
  if (match) return { action: match[1], target, value: Number(match[2]) }
}

export const parseShortcuts = prompt => validatePlan(prompt.toLowerCase().trim().split(/\s*(?:;|\band\b)\s*/).map(shortcut))

const options = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }]
}

// The browser may ignore cancellation or never settle a model operation.
// Race the signal as well as passing it to the API, and dispose late sessions.
async function bounded (start, parent, milliseconds) {
  const controller = new AbortController()
  const { signal } = controller
  const cancel = () => controller.abort(parent.reason)
  parent?.throwIfAborted()
  parent?.addEventListener('abort', cancel, { once: true })
  const timer = setTimeout(() => controller.abort(), milliseconds)
  try {
    const stopped = new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
    return await Promise.race([start(signal), stopped])
  } finally {
    clearTimeout(timer)
    parent?.removeEventListener('abort', cancel)
  }
}

export async function availability (signal) {
  try {
    return await bounded(() => window.LanguageModel.availability(options), signal, 5000)
  } catch {
    return 'unavailable'
  }
}

const instructions = `Translate an English design request to an array of up to 8 edits for the selection.
Use [] for unsupported, ambiguous or unrelated requests. No explanations.
Each edit has action, target and value. Use target all unless a type was specified.
fill and stroke take a hex color #rrggbb. To replace a specific color set from to its original hex.
opacity is a number 0-100. stroke-width is a number 0-100 in px. text-scale is a percentage of the original font size (20% larger means 120).
row or column arranges all objects with a 0-1000 unit gap. Use alone.
Example: [{"action":"fill","target":"circle","value":"#2563eb"},{"action":"opacity","target":"all","value":80}]`

const responseConstraint = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: actions },
      target: { type: 'string', enum: targets },
      value: { type: ['string', 'number'] },
      from: { type: 'string' }
    },
    required: ['action', 'target', 'value'],
    additionalProperties: false
  }
}

function createSession (config, parent, timeout) {
  return bounded(async signal => {
    const session = await window.LanguageModel.create({ ...options, ...config, signal })
    if (signal.aborted) {
      session.destroy()
      signal.throwIfAborted()
    }
    return session
  }, parent, timeout)
}

export async function askModel (prompt, summary, signal) {
  const session = await createSession({
    initialPrompts: [{ role: 'system', content: instructions }]
  }, signal, 30000)
  try {
    const input = JSON.stringify({ selection: summary, request: prompt })
    const result = await bounded(signal => session.prompt(input, { signal, responseConstraint }), signal, 30000)
    if (result.length > 4096) return null
    return validatePlan(JSON.parse(result))
  } finally {
    session.destroy()
  }
}

export async function downloadModel (signal) {
  const session = await createSession({}, signal, 5 * 60 * 1000)
  session.destroy()
}
