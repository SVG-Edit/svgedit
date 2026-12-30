import template from './dialog.html'
import { inspectLayers } from './geometry.js'
import en from './locale/en.js'
import es from './locale/es.js'

function svgNode (tag, attrs) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value)
  return node
}

function showPreview (editor, labels) {
  const canvas = editor.svgCanvas
  const content = canvas.getSvgContent()
  const drawing = canvas.getCurrentDrawing()
  const host = document.createElement('div')
  const shadow = host.attachShadow({ mode: 'open' })
  shadow.append(document.createRange().createContextualFragment(template))
  const find = selector => shadow.querySelector(selector)
  const dialog = find('dialog')
  for (const node of shadow.querySelectorAll('[data-label]')) node.textContent = labels[node.dataset.label]
  const preview = find('svg')
  preview.setAttribute('aria-label', labels.preview)
  const box = content.viewBox.baseVal
  const { x, y } = canvas.getPageOrigin()
  // The live viewport includes the zoom. These dimensions belong to the document.
  const w = canvas.getContentW()
  const h = canvas.getContentH()
  const reference = find('input[type=number]')
  const format = new Intl.NumberFormat(editor.i18next.language, { maximumFractionDigits: 3 })
  const dimensions = (width, height) => `${format.format(width)} × ${format.format(height)} mm`
  const measure = () => {
    const width = reference.valueAsNumber
    find('output').textContent = width > 0 ? dimensions(width, width * h / w) : labels.unknown
  }
  if (!editor.configObj.curConfig.dynamicOutput) {
    reference.value = String(w * 25.4 / 96)
    find('label span').textContent = labels.size + ' (mm)'
  }
  reference.oninput = measure
  measure()
  const layers = new Map()
  for (let i = drawing.getNumLayers() - 1; i >= 0; i--) {
    const name = drawing.getLayerName(i)
    const label = document.createElement('label')
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.checked = drawing.getLayerVisibility(name)
    input.disabled = !input.checked
    input.onchange = render
    layers.set(name, input)
    label.append(input, document.createTextNode(name))
    find('fieldset').append(label)
  }
  function render () {
    const groups = [...layers].filter(([, input]) => input.checked).map(([name]) => [name, drawing.getLayerByName(name)])
    const { paths, warnings } = inspectLayers(groups, canvas)
    const outlines = new Map()
    const frame = svgNode('rect', { x, y, width: box.width || w, height: box.height || h, fill: 'white', stroke: '#95aeb7', 'vector-effect': 'non-scaling-stroke' })
    const marks = svgNode('g', { stroke: '#b13b05', 'stroke-width': 3 })
    preview.replaceChildren(frame)
    for (const { element, matrix, data } of paths) {
      const path = svgNode('path', { d: data, transform: matrix.toString(), 'vector-effect': 'non-scaling-stroke' })
      outlines.set(element, path)
      preview.append(path)
    }
    preview.append(marks)
    const list = find('#warnings')
    list.replaceChildren()
    find('#count').textContent = labels.count + ' · ' + paths.length
    if (!warnings.length) list.textContent = paths.length ? labels.none : labels.empty
    const fit = box => {
      const margin = Math.max(box.width, box.height, 1) * 0.1
      preview.setAttribute('viewBox', [box.x - margin, box.y - margin, box.width + 2 * margin, box.height + 2 * margin].join(' '))
      return margin
    }
    let active
    const reset = () => {
      active?.setAttribute('aria-pressed', 'false')
      marks.replaceChildren()
      find('#location').textContent = ''
      fit(preview.getBBox())
    }
    find('#reset').onclick = reset
    reset()
    for (const { kind, label, points, element } of warnings) {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = labels[kind] + ' · ' + label
      button.setAttribute('aria-pressed', 'false')
      button.onclick = () => {
        reset()
        active = button
        button.setAttribute('aria-pressed', 'true')
        find('#location').textContent = label
        const path = outlines.get(element)
        if (points.length) {
          const [a, b] = points
          marks.append(svgNode('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, 'vector-effect': 'non-scaling-stroke', 'stroke-dasharray': kind === 'open' ? '4 4' : 'none' }))
        } else if (path) {
          marks.append(path.cloneNode())
        } else {
          const box = element.getBoundingClientRect()
          const inverse = content.getScreenCTM().inverse()
          const a = inverse.transformPoint({ x: box.left, y: box.top })
          const b = inverse.transformPoint({ x: box.right, y: box.bottom })
          if (b.x >= a.x && b.y >= a.y) marks.append(svgNode('rect', { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y, 'vector-effect': 'non-scaling-stroke' }))
        }
        if (kind === 'open') marks.prepend(path.cloneNode())
        const margin = fit(marks.getBBox())
        for (const p of points) marks.append(svgNode('circle', { cx: p.x, cy: p.y, r: margin / 7, fill: '#b13b05', stroke: 'none' }))
      }
      list.append(button)
    }
  }
  document.body.append(host)
  const observer = new MutationObserver(() => {
    if (canvas.getSvgContent() !== content || !content.isConnected) dialog.close()
  })
  observer.observe(content.parentNode, { childList: true })
  dialog.onclose = () => {
    observer.disconnect()
    host.remove()
  }
  find('#close').onclick = () => dialog.close()
  dialog.showModal()
  render()
  return dialog
}

export default {
  name: 'cut-preview',
  async init () {
    const editor = this
    const lang = editor.i18next.language
    const labels = lang === 'es' ? es : en
    editor.i18next.addResourceBundle(lang, 'cut-preview', labels)
    return {
      name: labels.name,
      callback () {
        let dialog
        let opening = false
        const item = document.createRange().createContextualFragment('<se-menu-item id="tool_cut_preview" label="cut-preview:name" src="zoom.svg"></se-menu-item>')
        editor.svgCanvas.$id('tool_export').after(item)
        editor.svgCanvas.$id('tool_cut_preview').addEventListener('click', async () => {
          if (opening || dialog?.open) return
          opening = true
          try {
            // Let the menu restore focus before the modal takes it.
            const menu = editor.svgCanvas.$id('main_button').$menu
            await menu.close()
            if (!menu.closeFinished) await menu.whenClosed()
            dialog = showPreview(editor, labels)
          } finally {
            opening = false
          }
        })
      }
    }
  }
}
