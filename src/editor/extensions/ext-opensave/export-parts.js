import { fileSave } from 'browser-fs-access'
import { strToU8, Zip, ZipDeflate } from 'fflate'
import template from './export-parts.html'

// Never treat a layer name as a directory in the archive.
const safeName = name => {
  const cleaned = name.replace(/[\\/:*?"<>|]|\p{Cc}/gu, '_').trim()
  // Count code points so the cut cannot split a surrogate pair.
  return Array.from(cleaned).slice(0, 60).join('')
}

export async function openPartExport (editor) {
  const canvas = editor.svgCanvas
  const menu = canvas.$id('main_button').$menu
  await menu.close()
  if (!menu.closeFinished) await menu.whenClosed()
  const host = document.createElement('div')
  const shadow = host.attachShadow({ mode: 'open' })
  shadow.append(document.createRange().createContextualFragment(template))
  const dialog = shadow.querySelector('dialog')
  const select = shadow.querySelector('select')
  const submit = shadow.querySelector('[type=submit]')
  const message = shadow.querySelector('output')
  const label = key => editor.i18next.t('opensave.' + key)
  for (const el of shadow.querySelectorAll('[data-label]')) el.textContent = label(el.dataset.label)
  const drawing = canvas.getCurrentDrawing()
  const selection = canvas.getSelectedElements().filter(Boolean)
  const layers = []
  const selected = new Option(label('selection'), 'selection')
  selected.disabled = !selection.length
  select.add(selected)
  const group = document.createElement('optgroup')
  group.label = editor.i18next.t('layers.layers')
  for (let i = 0; i < drawing.getNumLayers(); i++) {
    const name = drawing.getLayerName(i)
    const node = drawing.getLayerByName(name)
    const file = String(i + 1).padStart(2, '0') + '-' + safeName(name) + '.svg'
    layers.push({ node, file })
    group.append(new Option(name, String(i)))
  }
  select.append(group)
  const visible = layers.filter(({ node }) => {
    const style = getComputedStyle(node)
    return style.display !== 'none' && style.visibility === 'visible' && style.opacity !== '0'
  })
  const archive = new Option(label('archive'), 'zip')
  archive.disabled = !visible.length
  select.add(archive)
  select.value = selection.length ? 'selection' : String(drawing.indexCurrentLayer())
  submit.disabled = !select.value
  select.onchange = () => { submit.disabled = !select.value }
  shadow.querySelector('[type=button]').onclick = () => dialog.close()
  shadow.querySelector('form').onsubmit = async event => {
    event.preventDefault()
    if (submit.disabled) return
    submit.disabled = true
    select.disabled = true
    message.textContent = ''
    try {
      const svg = nodes => {
        const data = canvas.getSvgFragment(nodes)
        if (!data) throw new Error('Missing artwork')
        return data
      }
      let blob, fileName
      const zip = select.value === 'zip'
      if (zip) {
        // Compress each layer before serializing the next one.
        const chunks = []
        const zipFile = new Zip((err, data) => {
          if (err) throw err
          chunks.push(data)
        })
        for (const { file, node } of visible) {
          const entry = new ZipDeflate(file)
          zipFile.add(entry)
          entry.push(strToU8(svg([node])), true)
        }
        zipFile.end()
        blob = new Blob(chunks, { type: 'application/zip' })
        fileName = 'layers.zip'
      } else {
        const layer = layers[select.value]
        fileName = layer ? layer.file : 'selection.svg'
        blob = new Blob([svg(layer ? [layer.node] : selection)], { type: 'image/svg+xml' })
      }
      // A partial export must never become the target for the next Save.
      await fileSave(blob, { fileName, extensions: [zip ? '.zip' : '.svg'] })
      dialog.close()
    } catch (err) {
      if (err.name !== 'AbortError') message.textContent = label('error')
    } finally {
      select.disabled = false
      submit.disabled = false
    }
  }
  dialog.onclose = () => host.remove()
  editor.$container.append(host)
  dialog.showModal()
}
