import template from './dialog.html'
import labels from './locale/en.js'
import { askModel, availability, downloadModel, parseShortcuts } from './planner.js'
import { applyChanges, getScope, hasIndividualScale, planChanges, previewImage, summarize } from './edits.js'

function openCopilot (editor, labels) {
  const canvas = editor.svgCanvas
  const content = canvas.getSvgContent()
  const scope = getScope(canvas)
  const host = document.createElement('div')
  const root = host.attachShadow({ mode: 'open' })
  root.append(document.createRange().createContextualFragment(template))
  const find = selector => root.querySelector(selector)
  const dialog = find('dialog')
  const input = find('textarea')
  const preview = find('#preview')
  const download = find('#download')
  const apply = find('#apply')
  const compare = find('#compare')
  const status = find('output')
  const image = find('img')
  for (const node of root.querySelectorAll('[data-label]')) node.textContent = labels[node.dataset.label]
  find('#scope').textContent = (scope.selected ? labels.selection : labels.context) + ' · ' + scope.elements.length
  input.placeholder = labels.placeholder
  const original = previewImage(content, new Map())
  let proposed
  let changes
  let spacing
  let request
  const lifetime = new AbortController()
  const ready = availability(lifetime.signal)
  let mode
  let stale = false

  function showImage (after) {
    image.src = after ? proposed : original
    image.alt = find('#caption').textContent = after ? labels.after : labels.before
    compare.textContent = after ? labels.compare : labels.restore
  }
  function reset () {
    request?.abort()
    request = null
    changes = null
    if (proposed) URL.revokeObjectURL(proposed)
    proposed = null
    showImage(false)
    compare.hidden = true
    apply.disabled = true
    preview.disabled = !input.value.trim() || !scope.elements.length || stale
    find('ul').replaceChildren()
    status.textContent = stale ? labels.stale : scope.elements.length ? '' : labels.empty
  }
  function setMode (state) {
    mode = state
    download.hidden = state !== 'downloadable' && state !== 'downloading'
    find('#mode').textContent = state === 'available' ? labels.available : download.hidden ? labels.local : labels.downloadable
  }
  const observer = new MutationObserver(() => {
    stale = true
    reset()
    observer.disconnect()
  })
  observer.observe(content, { subtree: true, childList: true, attributes: true, characterData: true })
  download.onclick = async () => {
    download.disabled = true
    find('#mode').textContent = labels.downloading
    try {
      await downloadModel(lifetime.signal)
      setMode(await availability(lifetime.signal))
    } catch {
      setMode('unavailable')
    } finally {
      download.disabled = false
    }
  }
  for (const example of labels.examples) {
    const button = document.createElement('button')
    button.textContent = example
    button.onclick = () => {
      input.value = example
      reset()
      input.focus()
    }
    find('.examples').append(button)
  }
  input.oninput = reset
  compare.onclick = () => showImage(image.src !== proposed)
  preview.onclick = async () => {
    reset()
    const prompt = input.value.trim()
    if (preview.disabled) return
    preview.disabled = true
    status.textContent = labels.busy
    request = new AbortController()
    const { signal } = request
    try {
      let plan = parseShortcuts(prompt)
      if (!plan && !mode) await ready
      if (signal.aborted) return
      if (!plan && mode === 'available') plan = await askModel(prompt, summarize(scope), signal)
      if (signal.aborted) return
      if (!plan) {
        status.textContent = labels.invalid
        return
      }
      const edits = planChanges(content, scope, plan)
      if (edits === null) {
        status.textContent = labels.scaledLayout
        return
      }
      if (!edits.size) {
        status.textContent = labels.unchanged
        return
      }
      proposed = previewImage(content, edits)
      showImage(true)
      await image.decode()
      if (signal.aborted) return
      for (const { target, action, from, value } of plan) {
        const item = document.createElement('li')
        const unit = ['opacity', 'text-scale'].includes(action) ? '%' : typeof value === 'number' ? 'px' : ''
        const filter = target === 'all' || action === 'text-scale' ? '' : ' (' + target + ')'
        item.textContent = [labels.actions[action] + filter, from, '→', value + unit].filter(Boolean).join(' ')
        find('ul').append(item)
      }
      spacing = ['row', 'column'].includes(plan[0].action)
      changes = edits
      status.textContent = labels.changed + ' · ' + changes.size
      compare.hidden = false
      apply.disabled = false
    } catch {
      if (signal.aborted) return
      status.textContent = proposed ? labels.imageError : labels.error
      showImage(false)
    } finally {
      if (!signal.aborted) preview.disabled = false
    }
  }
  apply.onclick = () => {
    if (!changes || stale || !dialog.open) return
    const current = getScope(canvas)
    if (content !== canvas.getSvgContent() || !content.isConnected || observer.takeRecords().length ||
      (spacing && hasIndividualScale(current.roots)) ||
      current.selected !== scope.selected || current.roots.length !== scope.roots.length ||
      current.roots.some((node, index) => node !== scope.roots[index]) ||
      [...changes.keys()].some(node => !content.contains(node) || canvas.getCurrentDrawing().isInLockedLayer(node))) {
      stale = true
      reset()
      return
    }
    observer.disconnect()
    applyChanges(canvas, changes, labels.name)
    dialog.close()
  }
  find('#cancel').onclick = () => dialog.close()
  dialog.onkeydown = event => {
    event.stopPropagation()
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault()
      preview.click()
    }
  }
  dialog.onkeyup = event => event.stopPropagation()
  dialog.onclose = () => {
    observer.disconnect()
    lifetime.abort()
    request?.abort()
    URL.revokeObjectURL(original)
    if (proposed) URL.revokeObjectURL(proposed)
    host.remove()
  }
  editor.$container.append(host)
  dialog.showModal()
  reset()
  ready.then(setMode)
  return dialog
}

export default {
  name: 'design-copilot',
  async init () {
    const editor = this
    const lang = editor.i18next.language
    editor.i18next.addResourceBundle(lang, 'design-copilot', labels)
    return {
      name: labels.name,
      callback () {
        let dialog
        let opening = false
        const canvas = editor.svgCanvas
        const item = document.createElement('se-menu-item')
        item.id = 'tool_design_copilot'
        item.setAttribute('label', 'design-copilot:name')
        item.setAttribute('src', 'star.svg')
        canvas.$id('tool_find_text').after(item)
        item.addEventListener('click', async () => {
          if (opening || dialog?.open) return
          opening = true
          try {
            const menu = canvas.$id('main_button').$menu
            await menu.close()
            if (!menu.closeFinished) await menu.whenClosed()
            if (canvas.getMode() === 'textedit') canvas.textActions.clear()
            dialog = openCopilot(editor, labels)
          } finally {
            opening = false
          }
        })
      }
    }
  }
}
