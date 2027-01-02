import { cloneOriginals, repeatCount } from '@svgedit/svgcanvas/core/repeat.js'
import template from './repeatSelection.html'

// Preview only the selection bounds. A preview must never insert artwork,
// duplicate IDs or change the drawing's undo history.
const drawLayout = (svg, { width, height }, { rows, columns, stepX, stepY }) => {
  const dx = (columns - 1) * stepX
  const dy = (rows - 1) * stepY
  svg.setAttribute('viewBox', [Math.min(0, dx), Math.min(0, dy), width + Math.abs(dx), height + Math.abs(dy)].join(' '))
  const cells = document.createDocumentFragment()
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const rect = document.createElementNS(svg.namespaceURI, 'rect')
      rect.setAttribute('x', column * stepX)
      rect.setAttribute('y', row * stepY)
      rect.setAttribute('width', width)
      rect.setAttribute('height', height)
      cells.append(rect)
    }
  }
  svg.replaceChildren(cells)
}

export const showRepeatSelection = async editor => {
  const canvas = editor.svgCanvas
  const menu = canvas.$id('main_button').$menu
  await menu.close()
  if (!menu.closeFinished) await menu.whenClosed()
  const host = document.createElement('div')
  const root = host.attachShadow({ mode: 'open' })
  root.append(document.createRange().createContextualFragment(template))
  const dialog = root.querySelector('dialog')
  const form = root.querySelector('form')
  const submit = root.querySelector('[type=submit]')
  const output = root.querySelector('output')
  const preview = root.querySelector('svg')
  const { columns, rows, stepX, stepY } = form.elements
  const t = key => editor.i18next.t(key)
  for (const el of root.querySelectorAll('[data-key]')) el.textContent = t(el.dataset.key)

  const selection = canvas.getSelectedElements().filter(Boolean)
  const bounds = canvas.getStrokedBBox(cloneOriginals(selection, canvas.getCurrentGroup()))
  const size = { width: bounds?.width || 1, height: bounds?.height || 1 }
  stepX.value = Math.ceil(size.width) + 10
  stepY.value = Math.ceil(size.height) + 10
  const options = () => ({
    columns: columns.valueAsNumber,
    rows: rows.valueAsNumber,
    stepX: columns.valueAsNumber === 1 ? 0 : stepX.valueAsNumber,
    stepY: rows.valueAsNumber === 1 ? 0 : stepY.valueAsNumber
  })
  const update = () => {
    const grid = options()
    stepX.disabled = grid.columns === 1
    stepY.disabled = grid.rows === 1
    const count = repeatCount(grid)
    submit.disabled = !count
    preview.toggleAttribute('hidden', !count)
    output.textContent = count ? t('repeat.copies') + ' ' + count : t('repeat.invalid')
    if (count) drawLayout(preview, size, grid)
  }
  if (selection.length && canvas.getMode() === 'select') {
    form.oninput = update
    update()
  } else {
    root.querySelector('.fields').hidden = true
    root.querySelector('p').hidden = true
    preview.setAttribute('hidden', '')
    submit.hidden = true
    output.textContent = t('repeat.empty')
  }
  form.onsubmit = event => {
    event.preventDefault()
    if (submit.disabled) return
    const current = canvas.getSelectedElements().filter(Boolean)
    if (current.length !== selection.length || current.some((el, i) => el !== selection[i]) ||
      !canvas.repeatSelection(options())) {
      output.textContent = t('repeat.unavailable')
      return
    }
    dialog.close()
  }
  dialog.onkeydown = dialog.onkeyup = event => event.stopPropagation()
  root.querySelector('[type=button]').onclick = () => dialog.close()
  dialog.onclose = () => host.remove()
  editor.$container.append(host)
  dialog.showModal()
}
