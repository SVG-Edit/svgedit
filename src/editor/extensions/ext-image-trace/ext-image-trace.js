import template from './dialog.html'
import en from './locale/en.js'
import tw from './locale/zh-TW.js'
import hk from './locale/zh-HK.js'

// Check the file itself before decoding. In particular, never load SVG markup
// from a file renamed to .png.
async function decode (file) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const startsWith = (...signature) => signature.every((byte, i) => byte === bytes[i])
  const png = startsWith(137, 80, 78, 71, 13, 10, 26, 10)
  const jpeg = startsWith(255, 216, 255)
  const webp = startsWith(82, 73, 70, 70) && String.fromCharCode(...bytes.slice(8)) === 'WEBP'
  if (!png && !jpeg && !webp) throw new Error('Unsupported image')
  return createImageBitmap(file)
}

function sample (canvas, image, limit) {
  const scale = Math.min(1, limit / Math.max(image.width, image.height))
  canvas.width = Math.max(1, Math.round(image.width * scale))
  canvas.height = Math.max(1, Math.round(image.height * scale))
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return context
}

function showTrace (editor, labels) {
  const canvas = editor.svgCanvas
  const content = canvas.getSvgContent()
  const host = document.createElement('div')
  const shadow = host.attachShadow({ mode: 'open' })
  shadow.append(document.createRange().createContextualFragment(template))
  const find = selector => shadow.querySelector(selector)
  const dialog = find('dialog')
  for (const node of shadow.querySelectorAll('[data-label]')) node.textContent = labels[node.dataset.label]
  const file = find('input[type=file]')
  const original = find('canvas')
  const preview = find('svg')
  const insert = find('#insert')
  const status = find('[role=status]')
  const palette = find('#palette')
  const kilobytes = size => (size / 1024).toFixed(1) + ' KiB'
  const edits = new Map()
  let timer
  let worker
  let revision = 0
  let ready = false
  let xml

  function reset (message) {
    clearTimeout(timer)
    worker?.terminate()
    worker = null
    insert.disabled = true
    status.textContent = message
    find('#stats').textContent = ''
    palette.replaceChildren()
    preview.replaceChildren()
  }

  function render ({ width, height, paths, nodes, palette: colors }) {
    if (!paths.length) return reset(labels.empty)
    preview.setAttribute('viewBox', `0 0 ${width} ${height}`)
    const elements = new Map()
    for (const { color, d } of paths) {
      const path = document.createElementNS(preview.namespaceURI, 'path')
      path.setAttribute('d', d)
      path.setAttribute('fill-rule', 'evenodd')
      path.setAttribute('stroke', 'none')
      path.setAttribute('fill', edits.get(colors[color]) || colors[color])
      preview.append(path)
      if (!elements.has(color)) elements.set(color, [])
      elements.get(color).push(path)
    }
    function serialize () {
      xml = new XMLSerializer().serializeToString(preview)
      find('#stats').textContent = `${labels.paths} ${paths.length} · ${labels.nodes} ${nodes} · ${kilobytes(xml.length)}`
    }
    for (const [index, group] of elements) {
      const input = document.createElement('input')
      input.type = 'color'
      input.value = group[0].getAttribute('fill')
      input.setAttribute('aria-label', labels.palette + ' ' + colors[index])
      input.oninput = () => {
        edits.set(colors[index], input.value)
        for (const path of group) path.setAttribute('fill', input.value)
        serialize()
      }
      palette.append(input)
    }
    serialize()
    status.textContent = ''
    insert.disabled = false
  }

  function update () {
    const monochrome = find('#mode').value === 'ink'
    find('#colors').parentElement.hidden = find('#background').parentElement.hidden = monochrome
    find('#threshold').parentElement.hidden = find('#invert').parentElement.hidden = !monochrome
    for (const slider of shadow.querySelectorAll('input[type=range]')) slider.previousElementSibling.textContent = slider.value
    if (!ready) return
    reset(labels.busy)
    timer = setTimeout(() => {
      try {
        const target = document.createElement('canvas')
        const context = sample(target, original, Number(find('#detail').value))
        const image = context.getImageData(0, 0, target.width, target.height)
        const options = {
          monochrome,
          colors: find('#colors').valueAsNumber,
          threshold: find('#threshold').valueAsNumber,
          invert: find('#invert').checked,
          removeBackground: find('#background').checked,
          minArea: find('#noise').checked ? 4 : 1,
          smoothing: find('#smoothing').valueAsNumber
        }
        const job = new Worker(new URL('./trace-worker.js', import.meta.url), { type: 'module' })
        worker = job
        job.onmessage = ({ data }) => {
          if (worker !== job) return
          job.terminate()
          worker = null
          if (data.error) reset(labels[data.error])
          else render(data)
        }
        job.onerror = () => {
          if (worker === job) reset(labels.failed)
        }
        job.postMessage({ image, options }, [image.data.buffer])
      } catch {
        reset(labels.failed)
      }
    }, 120)
  }

  find('#choose').onclick = () => file.click()
  file.onchange = async () => {
    const [selected] = file.files
    if (!selected) return
    file.value = ''
    const current = ++revision
    ready = false
    edits.clear()
    reset(labels.busy)
    original.width = 1
    find('#source').textContent = ''
    let bitmap
    try {
      bitmap = await decode(selected)
      if (revision !== current) return
      sample(original, bitmap, 640)
      find('#source').textContent = `${bitmap.width} × ${bitmap.height} · ${kilobytes(selected.size)}`
      ready = true
      update()
    } catch {
      if (revision === current) reset(labels.invalid)
    } finally {
      bitmap?.close()
    }
  }
  find('fieldset').oninput = event => {
    if (!palette.contains(event.target)) update()
  }
  insert.onclick = () => {
    if (canvas.getSvgContent() !== content) return dialog.close()
    const drawing = canvas.getCurrentDrawing()
    if (drawing.isInLockedLayer(drawing.getCurrentLayer())) {
      status.textContent = labels.locked
      return
    }
    if (canvas.importSvgAsShapes(xml, { centerOnPage: true })) dialog.close()
    else status.textContent = labels.importFailed
  }
  find('#close').setAttribute('aria-label', labels.cancel)
  find('#close').onclick = find('#cancel').onclick = () => dialog.close()
  dialog.onkeydown = dialog.onkeyup = event => event.stopPropagation()
  dialog.onclose = () => {
    revision++
    reset('')
    host.remove()
  }
  document.body.append(host)
  update()
  dialog.showModal()
  return dialog
}

export default {
  name: 'image-trace',
  async init () {
    const editor = this
    const lang = editor.i18next.language
    const labels = ({ 'zh-TW': tw, 'zh-HK': hk })[lang] || en
    editor.i18next.addResourceBundle(lang, 'image-trace', labels)
    return {
      name: labels.name,
      callback () {
        const canvas = editor.svgCanvas
        let dialog
        let opening = false
        const item = document.createRange().createContextualFragment('<se-menu-item id="tool_image_trace" label="image-trace:name" src="image.svg"></se-menu-item>')
        canvas.$id('tool_export').before(item)
        canvas.$id('tool_image_trace').addEventListener('click', async () => {
          if (opening || dialog?.open) return
          opening = true
          try {
            const menu = canvas.$id('main_button').$menu
            await menu.close()
            if (!menu.closeFinished) await menu.whenClosed()
            dialog = showTrace(editor, labels)
          } finally {
            opening = false
          }
        })
      }
    }
  }
}
