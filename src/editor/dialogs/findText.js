import { getTextNodes } from '@svgedit/svgcanvas/core/text-content.js'
import { getTextLines, setTextValue } from '@svgedit/svgcanvas/core/text-lines.js'
import template from './findText.html'

// Inline formatting can split a word across multiple text nodes. Start a
// separate search run at each positioned line and skip non-rendered metadata.
const textRuns = element => {
  const runs = []
  let line
  const startRun = newLine => {
    if (newLine) line = []
    const nodes = []
    line.push(nodes)
    runs.push({ nodes, line })
  }
  startRun(true)
  const visit = parent => {
    for (const node of parent.childNodes) {
      if (node.nodeType === 3 || node.nodeType === 4) {
        if (node.data) runs.at(-1).nodes.push(node)
      } else if (['a', 'tspan', 'textPath'].includes(node.localName)) {
        // A match inherits its first character's formatting. Keep both
        // ends of a link or path separate from the surrounding label.
        const path = node.localName === 'textPath'
        const link = node.localName === 'a'
        // A single zero offset keeps the span on the same baseline.
        const dy = node.dy?.animVal
        const shifted = (node.hasAttribute('dy') || dy?.numberOfItems) && !(dy?.numberOfItems === 1 && dy[0].valueInSpecifiedUnits === 0)
        if (path || node.matches('[x], [y]') || shifted) startRun(true)
        else if (link) startRun(false)
        visit(node)
        if (path || link) startRun(path)
      }
    }
  }
  visit(element)
  return runs.filter(run => run.nodes.length)
}

// A link is a separate edit target but may still be part of a word.
// Segment the positioned line once, using the same UTF-16 offsets as RegExp.
const segmentLine = (line, segmenter) => {
  const offsets = new Map()
  let text = ''
  for (const nodes of line) {
    offsets.set(nodes, text.length)
    for (const node of nodes) text += node.data
  }
  // Repeated Segments.containing() calls rescan long labels in Firefox.
  const bounds = new Uint8Array(text.length + 1)
  for (const { index } of segmenter.segment(text)) bounds[index] = 1
  bounds[text.length] = 1
  return { offsets, bounds }
}

const findChanges = (nodes, pattern, replacement, words) => {
  const values = nodes.map(node => node.data)
  const before = values.join('')
  const matches = []
  let size = before.length
  pattern.lastIndex = 0
  let match
  while ((match = pattern.exec(before))) {
    if (before.length > 65536) return null
    if (words) {
      // Skip segmentation for lines that have no literal matches.
      words.boundaries ??= segmentLine(words.line, words.segmenter)
      const { offsets, bounds } = words.boundaries
      const offset = offsets.get(nodes)
      const start = offset + match.index
      const end = start + match[0].length
      if (!bounds[start] || !bounds[end]) {
        // A rejected phrase can overlap the next valid match.
        let next = start + 1
        while (next < end && !bounds[next]) next++
        pattern.lastIndex = next - offset
        continue
      }
    }
    size += replacement.length - match[0].length
    if (matches.length >= 2000 || size > 65536) return null
    matches.push(match)
  }
  if (!matches.length) return
  // Work backwards so offsets stay valid. A replacement inherits the
  // first character's formatting, leaving the other spans in place.
  let i = nodes.length - 1
  let start = before.length - values[i].length
  for (const match of matches.reverse()) {
    const end = match.index + match[0].length
    if (match[0] === replacement) continue
    while (start >= end) start -= nodes[--i].data.length
    const suffix = values[i].slice(end - start)
    const last = i
    while (start > match.index) {
      values[i] = i === last ? suffix : ''
      start -= nodes[--i].data.length
    }
    const tail = i === last ? suffix : ''
    values[i] = values[i].slice(0, match.index - start) + replacement + tail
  }
  return { nodes, before, values, after: values.join('') }
}

// Imported lines may use fixed offsets instead of the editor's em spacing.
// Empty spans no longer advance the pen. Carry their offsets only across
// consecutive positioned lines, never past an absolute baseline.
const collectLineOffsets = (element, replacements, offsets, baselines) => {
  let carry = null
  let previous
  for (const line of element.childNodes) {
    if (line.nodeType === 3 && !line.data.trim()) continue
    // Allow nested formatting spans, but stop at independently positioned text.
    if (line.localName !== 'tspan' || !line.hasAttribute('x') || line.hasAttribute('y') ||
      line.dy.baseVal.numberOfItems > 1 || line.querySelector(':not(tspan), [x], [y], [dy]')) {
      carry = null
      previous = undefined
      continue
    }
    if (!line.textContent) continue
    if (getTextNodes(line).every(node => !(replacements.get(node) ?? node.data))) {
      carry = (carry ?? 0) + (line.dy.baseVal[0]?.value ?? 0)
    } else if (carry !== null && !element.getNumberOfChars()) {
      // A hidden layer has no measurable baselines. Keep its authored spacing.
      offsets.set(line, (line.dy.baseVal[0]?.value ?? 0) + carry)
      carry = null
    } else if (carry !== null && line.getNumberOfChars()) {
      // Browsers differ on whether hidden text contributes its line offset.
      // Record the next visible baseline before replacing any text.
      const baseline = { line, y: line.getStartPositionOfChar(0).y, previous }
      baselines.push(baseline)
      previous = baseline
      carry = null
    }
  }
}

export const showFindText = async editor => {
  const canvas = editor.svgCanvas
  const menu = canvas.$id('main_button').$menu
  await menu.close()
  if (!menu.closeFinished) await menu.whenClosed()
  if (canvas.getMode() === 'textedit') canvas.textActions.clear()
  const host = document.createElement('div')
  const root = host.attachShadow({ mode: 'open' })
  root.append(document.createRange().createContextualFragment(template))
  const dialog = root.querySelector('dialog')
  dialog.addEventListener('keydown', event => event.stopPropagation())
  dialog.addEventListener('keyup', event => event.stopPropagation())
  const form = root.querySelector('form')
  const results = root.querySelector('#results')
  const output = root.querySelector('output')
  const submit = root.querySelector('[type=submit]')
  const { find, replacement, exact, words } = form.elements
  const segmenter = Intl.Segmenter && new Intl.Segmenter(undefined, { granularity: 'word' })
  if (!segmenter) words.parentElement.remove()
  const t = key => editor.i18next.t(key)
  for (const el of root.querySelectorAll('[data-key]')) el.textContent = t(el.dataset.key)

  const drawing = canvas.getCurrentDrawing()
  const texts = []
  for (let i = 0; i < drawing.getNumLayers(); i++) {
    const name = drawing.getLayerName(i)
    const layer = drawing.getLayerByName(name)
    if (drawing.isLayerLocked?.(name)) continue
    for (const element of layer.querySelectorAll('text')) {
      if (element.namespaceURI !== 'http://www.w3.org/2000/svg' ||
        element.closest('defs, symbol, clipPath, mask, pattern, marker, foreignObject, metadata')) continue
      for (const run of textRuns(element)) texts.push({ element, name, ...run })
    }
  }

  let changes = []
  const previewedLabels = new Map()
  const skipped = new Set()
  const update = () => {
    submit.disabled = !changes.some(({ nodes, before, after }) => before !== after && !skipped.has(nodes))
  }
  let generation = 0
  const preview = async () => {
    const request = ++generation
    submit.disabled = true
    const rows = document.createDocumentFragment()
    const pending = []
    let size = 0
    let start = performance.now()
    changes = []
    previewedLabels.clear()
    results.replaceChildren()
    output.textContent = ''
    if (find.value) {
      const escaped = find.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const pattern = new RegExp(escaped, exact.checked ? 'gu' : 'giu')
      let wordContext
      for (const { nodes, name, element, line } of texts) {
        if (performance.now() - start > 8) {
          await new Promise(resolve => setTimeout(resolve, 0))
          if (request !== generation || !dialog.open) return
          start = performance.now()
        }
        if (words.checked && wordContext?.line !== line) wordContext = { line, segmenter }
        const change = findChanges(nodes, pattern, replacement.value, wordContext)
        if (change === undefined) continue
        // Never offer to apply an incomplete preview.
        if (change === null || pending.length >= 250 ||
          size + change.before.length + change.after.length > 500000) {
          output.textContent = t('findText.limit')
          return
        }
        size += change.before.length + change.after.length
        // Adjacent text outside a link can change which words are complete.
        if (words.checked && !previewedLabels.has(element)) previewedLabels.set(element, element.innerHTML)
        pending.push({ element, ...change })
        const row = document.createElement('label')
        const check = document.createElement('input')
        check.type = 'checkbox'
        check.checked = !skipped.has(nodes)
        check.onchange = () => {
          if (check.checked) skipped.delete(nodes)
          else skipped.add(nodes)
          update()
        }
        const details = document.createElement('div')
        const layer = document.createElement('small')
        layer.textContent = name
        const after = document.createElement('ins')
        after.textContent = change.after || '∅'
        details.append(layer, change.before, ' → ', after)
        row.append(check, details)
        rows.append(row)
      }
      results.append(rows)
      changes = pending
      output.textContent = t('findText.matches') + ' · ' + changes.length
    }
    update()
  }
  find.oninput = () => { skipped.clear(); preview() }
  replacement.oninput = preview
  exact.onchange = preview
  words.onchange = preview
  root.querySelector('[type=button]').onclick = () => dialog.close()
  form.onsubmit = event => {
    event.preventDefault()
    const checked = changes.filter(({ nodes }) => !skipped.has(nodes))
    const edits = checked.filter(({ before, after }) => before !== after)
    if (!edits.length) return
    const elements = [...new Set(edits.map(edit => edit.element))]
    const checkedElements = [...new Set(checked.map(match => match.element))]
    const matchesAreCurrent = () => {
      if (!checkedElements.every(element =>
        canvas.getSvgContent().contains(element) && !drawing.isInLockedLayer(element))) return false
      // A new span can split a match without changing any of the original
      // nodes. Check their current order and boundaries once per label.
      const runs = new Map()
      for (const element of elements) {
        if (words.checked && previewedLabels.get(element) !== element.innerHTML) return false
        for (const { nodes } of textRuns(element)) runs.set(nodes[0], nodes)
      }
      return edits.every(({ element, nodes, before }) => {
        const current = runs.get(nodes[0])
        return element.contains(nodes[0]) && current?.length === nodes.length &&
          nodes.every((node, i) => current[i] === node) && nodes.map(node => node.data).join('') === before
      })
    }
    if (!matchesAreCurrent()) {
      dialog.close()
      return
    }
    canvas.clearSelection()
    // Selection listeners can change the drawing or lock a checked layer.
    if (!matchesAreCurrent()) {
      dialog.close()
      return
    }
    canvas.undoMgr.beginUndoableChange('#text', elements)
    // Empty tspans do not advance the baseline. Update each multiline
    // label once so the editor can carry that spacing to the next line.
    const replacements = new Map()
    for (const { nodes, values } of edits) {
      nodes.forEach((node, i) => replacements.set(node, values[i]))
    }
    const offsets = new Map()
    const baselines = []
    for (const element of elements) {
      const lines = getTextLines(element)
      if (!lines) {
        collectLineOffsets(element, replacements, offsets, baselines)
        continue
      }
      const values = lines.map(line => Array.from(line.childNodes, node => {
        const value = replacements.get(node) ?? node.textContent
        replacements.delete(node)
        return value
      }).join(''))
      setTextValue(element, values.join('\n'))
    }
    for (const [node, value] of replacements) node.data = value
    const batch = canvas.undoMgr.finishUndoableChange()
    for (const baseline of baselines) {
      const { line, y, previous } = baseline
      if (!line.getNumberOfChars()) continue
      baseline.shift = y - line.getStartPositionOfChar(0).y
      // Earlier corrections move every subsequent line in the same run.
      const shift = baseline.shift - (previous?.shift ?? 0)
      if (shift) offsets.set(line, (line.dy.baseVal[0]?.value ?? 0) + shift)
    }
    if (offsets.size) {
      canvas.undoMgr.beginUndoableChange('dy', [...offsets.keys()])
      for (const [line, dy] of offsets) {
        // Assign in user units while keeping the next line's original unit.
        const length = line.dy.baseVal[0]
        if (length) length.value = dy
        else line.setAttribute('dy', dy)
      }
      batch.addSubCommand(canvas.undoMgr.finishUndoableChange())
    }
    batch.notifySubcommands = false
    canvas.addCommandToHistory(batch)
    canvas.call('changed', elements)
    dialog.close()
  }
  dialog.onclose = () => host.remove()
  editor.$container.append(host)
  dialog.showModal()
}
