import SvgCanvas from '@svgedit/svgcanvas'
import { isVisibleArtwork } from '@svgedit/svgcanvas/core/utilities.js'
import LayersPanelHtml from './LayersPanel.html'

const { $id, $click } = SvgCanvas

/**
 *
 */
class LayersPanel {
  /**
   * @param {PlainObject} editor
   */
  constructor (editor) {
    this.objects = []
    this.updateContextPanel = editor.topPanel.updateContextPanel.bind(editor.topPanel)
    this.editor = editor
    this.layerFades = []
  }

  /**
   * @param {PlainObject} e event
   * @returns {void}
   */
  lmenuFunc (e) {
    const { trigger: action, layerName } = e?.detail ?? {}
    const canvas = this.editor.svgCanvas
    // Right-clicking the eye opens the row menu without selecting the layer.
    if (layerName !== undefined && ['dupe', 'delete', 'merge_down'].includes(action) &&
      layerName !== canvas.getCurrentDrawing().getCurrentLayerName()) {
      if (action === 'merge_down' && !canvas.getCurrentDrawing().getMergeTarget(layerName)) return
      if (!canvas.setCurrentLayer(layerName)) return
      this.populateLayers()
    }
    switch (action) {
      case 'show_only':
        this.showLayers(layerName ?? canvas.getCurrentDrawing().getCurrentLayerName())
        break
      case 'show_all':
        this.showLayers()
        break
      case 'dupe':
        this.cloneLayer()
        break
      case 'delete':
        this.deleteLayer()
        break
      case 'merge_down':
        this.mergeLayer()
        break
      case 'merge_all':
        if (!canvas.mergeAllLayers()) return
        this.updateContextPanel()
        this.populateLayers()
        break
    }
  }

  /**
   * @returns {void}
   */
  init () {
    const template = document.createElement('template')
    const { i18next } = this.editor

    template.innerHTML = LayersPanelHtml
    this.editor.$svgEditor.append(template.content.cloneNode(true))
    const search = $id('layer_search')
    const updateLayerLabels = () => {
      if (!search.isConnected) {
        i18next.off('languageChanged', updateLayerLabels)
        return
      }
      for (const row of $id('layerlist').querySelectorAll('tr.layer')) {
        const name = row.querySelector('.layername, .lockedname').textContent
        row.querySelector('.layervis button')?.setAttribute('aria-label', i18next.t('layers.visibility') + ' ' + name)
      }
      search.placeholder = i18next.t('layers.find')
      search.setAttribute('aria-label', search.placeholder)
      search.title = i18next.t('layers.find_help')
      if (search.value.trim() && !$id('layerlist').querySelector('.layer-match')) {
        $id('layer_search_status').textContent = i18next.t('layers.no_match')
      }
    }
    updateLayerLabels()
    i18next.on('languageChanged', updateLayerLabels)
    search.addEventListener('input', () => this.findLayer())
    search.addEventListener('keydown', (event) => {
      if (event.isComposing) return
      // Even an empty search can submit a form around an embedded editor.
      if (event.key === 'Enter') event.preventDefault()
      if (event.keyCode === 229 || !search.value) return
      switch (event.key) {
        case 'ArrowDown':
        case 'ArrowUp':
          this.findLayer(event.key === 'ArrowDown' ? 1 : -1)
          break
        case 'Enter': {
          const match = $id('layerlist').querySelector('.layer-match')
          if (!match) return
          this.selectLayer(match)
          search.blur()
          break
        }
        case 'Escape':
          this.clearLayerSearch()
          break
        default:
          return
      }
      event.preventDefault()
    })
    $id('objectsLabel').textContent = i18next.t('layers.objects', { defaultValue: 'Objects' })
    for (const [direction, step] of [['up', -1], ['down', 1]]) {
      const button = $id('object_' + direction)
      button.title = i18next.t('tools.move_' + direction)
      button.setAttribute('aria-label', button.title)
      button.addEventListener('click', () => this.moveObject(step))
    }
    $id('objectlist').addEventListener('change', (event) => {
      const object = this.objects[event.target.selectedIndex]
      if (object) {
        this.editor.leftPanel.clickSelect()
        this.editor.svgCanvas.selectOnly([object], true)
      }
    })
    // layer menu added to DOM
    const menuMore = document.createElement('se-cmenu-layers')
    menuMore.setAttribute('id', 'se-cmenu-layers-more')
    menuMore.value = 'layer_moreopts'
    menuMore.setAttribute('leftclick', true)
    this.editor.$container.append(menuMore)
    menuMore.init(i18next)
    const menuLayerBox = document.createElement('se-cmenu-layers')
    menuLayerBox.setAttribute('id', 'se-cmenu-layers-list')
    menuLayerBox.value = 'layerlist'
    menuLayerBox.setAttribute('leftclick', false)
    this.editor.$container.append(menuLayerBox)
    menuLayerBox.init(i18next)
    $click($id('layer_new'), this.newLayer.bind(this))
    $click($id('layer_delete'), this.deleteLayer.bind(this))
    $click($id('layer_up'), () => this.moveLayer.bind(this)(-1))
    $click($id('layer_down'), () => this.moveLayer.bind(this)(1))
    $click($id('layer_rename'), this.layerRename.bind(this))
    $id('se-cmenu-layers-more').addEventListener('change', this.lmenuFunc.bind(this))
    $id('se-cmenu-layers-list').addEventListener('change', (e) => { this.lmenuFunc(e) })
    $click($id('sidepanel_handle'), () => this.toggleSidePanel())
    this.toggleSidePanel(this.editor.configObj.curConfig.showlayers)
  }

  /**
   * Reveal all layers, or just the named layer, in one undo step.
   * @param {string} [only] Layer to keep visible and active
   * @returns {void}
   */
  showLayers (only) {
    const canvas = this.editor.svgCanvas
    const drawing = canvas.getCurrentDrawing()
    const { BatchCommand, ChangeElementCommand } = canvas.history
    const batch = new BatchCommand('Layer Visibility')
    batch.notifySubcommands = false
    const switchLayer = only !== undefined && only !== drawing.getCurrentLayerName()
    if (switchLayer && !canvas.setCurrentLayer(only)) return

    for (let i = 0; i < drawing.getNumLayers(); i++) {
      const name = drawing.getLayerName(i)
      const visible = only === undefined || name === only
      if (drawing.getLayerVisibility(name) === visible) continue
      const layer = drawing.getLayerByName(name)
      const oldDisplay = canvas.history.getLayerDisplay(layer)
      drawing.setLayerVisibility(name, visible)
      batch.addSubCommand(new ChangeElementCommand(layer, oldDisplay))
    }

    // Layer View would hide the other layers again on layersChanged.
    // Notify it of the explicit visibility choice before refreshing the list.
    if (!batch.isEmpty()) canvas.addCommandToHistory(batch)
    canvas.runExtensions('layerVisChanged')
    if (switchLayer) {
      this.populateLayers() // also sends layersChanged for the new active layer
    } else if (!batch.isEmpty()) {
      // Rebuilding the panel clears the user's current selection.
      this.syncLayerVisibility()
      this.populateObjects()
    }
  }

  syncLayerVisibility () {
    const drawing = this.editor.svgCanvas.getCurrentDrawing()
    for (const row of $id('layerlist').querySelectorAll('tr.layer')) {
      const name = row.querySelector('.layername, .lockedname').textContent
      const visible = drawing.getLayerVisibility(name)
      const eye = row.querySelector('.layervis')
      eye.classList.toggle('layerinvis', !visible)
      eye.querySelector('button').setAttribute('aria-pressed', visible)
    }
  }

  toggleSidePanel (displayFlag) {
    if (displayFlag === undefined) {
      this.editor.$svgEditor.classList.toggle('open')
    } else if (displayFlag) {
      this.editor.$svgEditor.classList.add('open')
    } else {
      this.editor.$svgEditor.classList.remove('open')
    }
    this.populateObjects()
  }

  // Scroll just the list, even when the editor is embedded in a longer page.
  revealLayer (row) {
    if (!row) return
    const viewport = $id('layer_rows')
    const top = row.offsetTop
    const bottom = top + row.offsetHeight
    if (top < viewport.scrollTop || row.offsetHeight > viewport.clientHeight) {
      viewport.scrollTop = top
    } else if (bottom > viewport.scrollTop + viewport.clientHeight) {
      viewport.scrollTop = bottom - viewport.clientHeight
    }
  }

  // Browsing matches leaves the current layer and its objects selected.
  findLayer (step = 0) {
    const query = $id('layer_search').value.trim().normalize().toLowerCase()
    const list = $id('layerlist')
    const previous = list.querySelector('.layer-match')
    previous?.classList.remove('layer-match')
    const status = $id('layer_search_status')
    if (!query) {
      status.textContent = ''
      this.revealLayer(list.querySelector('.layersel'))
      return
    }
    const matches = Array.from(list.querySelectorAll('td.layername')).filter(
      cell => cell.textContent.normalize().toLowerCase().includes(query)
    )
    if (!matches.length) {
      status.textContent = this.editor.i18next.t('layers.no_match')
      return
    }
    const index = step ? (matches.indexOf(previous) + step + matches.length) % matches.length : 0
    const match = matches[index]
    match.classList.add('layer-match')
    status.textContent = `${index + 1}/${matches.length} · ${match.textContent}`
    this.revealLayer(match.parentNode)
  }

  clearLayerSearch () {
    $id('layer_search').value = ''
    this.findLayer()
  }

  selectLayer (cell) {
    const previous = $id('layerlist').querySelector('.layersel')
    previous?.classList.remove('layersel')
    previous?.querySelector('.layername button')?.removeAttribute('aria-current')
    cell.parentNode.classList.add('layersel')
    cell.querySelector('button').setAttribute('aria-current', 'true')
    this.clearLayerSearch()
    this.editor.svgCanvas.setCurrentLayer(cell.textContent)
    this.populateObjects()
    this.editor.svgCanvas.runExtensions('layersChanged')
  }

  populateObjects (group = this.editor.svgCanvas.getCurrentGroup()) {
    if (!this.editor.$svgEditor.classList.contains('open')) {
      this.objects = []
      return
    }
    const canvas = this.editor.svgCanvas
    const drawing = canvas.getCurrentDrawing()
    const parent = group || drawing.getCurrentLayer()
    const list = $id('objectlist')
    this.objects = []
    const root = canvas.getSvgContent()
    let visible = root.contains(parent) && drawing.getLayerVisibility(drawing.getCurrentLayerName())
    for (let node = parent; visible && node !== root; node = node.parentElement) {
      visible = getComputedStyle(node).display !== 'none'
    }
    if (visible) {
      this.objects = canvas.getVisibleElements(parent).filter(isVisibleArtwork)
    }
    // Build the list in one batch. On a reorder, only two rows change.
    const rows = list.length === this.objects.length ? null : document.createDocumentFragment()
    this.objects.forEach((el, i) => {
      const label = el.querySelector(':scope > title')?.textContent || (el.id ? `${el.localName} #${el.id}` : el.localName)
      if (rows) return rows.append(new Option(label, el.id))
      const option = list.options[i]
      if (option.value !== el.id) option.value = el.id
      if (option.textContent !== label) option.textContent = label
    })
    if (rows) list.replaceChildren(rows)
    this.syncObjectSelection()
  }

  syncObjectSelection () {
    if (!this.editor.$svgEditor.classList.contains('open')) return
    const [first, second] = this.editor.svgCanvas.getSelectedElements()
    let index = second ? -1 : this.objects.indexOf(first)
    // A single-shape link has a row even when the canvas selects its child.
    if (index < 0 && !second && first?.parentNode?.localName === 'a') {
      index = this.objects.indexOf(first.parentNode)
    }
    $id('objectlist').selectedIndex = index
    $id('object_up').disabled = index <= 0
    $id('object_down').disabled = index < 0 || index === this.objects.length - 1
  }

  moveObject (step) {
    const canvas = this.editor.svgCanvas
    const index = $id('objectlist').selectedIndex
    const object = this.objects[index]
    const neighbor = this.objects[index + step]
    if (!object || !neighbor) return

    // The list is front to back, the reverse of SVG paint order.
    const { parentNode, nextSibling } = object
    if (!parentNode || neighbor.parentNode !== parentNode) return
    const adjacent = step < 0 ? object.nextElementSibling === neighbor : neighbor.nextElementSibling === object
    const { MoveElementCommand, BatchCommand } = canvas.history
    parentNode.insertBefore(object, step < 0 ? neighbor.nextSibling : neighbor)
    const move = new MoveElementCommand(object, nextSibling, parentNode)
    if (adjacent) {
      canvas.addCommandToHistory(move)
    } else {
      // Swap the two listed objects so skipped siblings keep their slots.
      const batch = new BatchCommand(move.getText())
      batch.addSubCommand(move)
      const neighborNext = neighbor.nextSibling
      parentNode.insertBefore(neighbor, nextSibling)
      batch.addSubCommand(new MoveElementCommand(neighbor, neighborNext, parentNode))
      canvas.addCommandToHistory(batch)
    }
    canvas.call('changed', adjacent ? [object] : [object, neighbor])
  }

  /**
   * @returns {void}
   */
  newLayer () {
    let uniqName
    let i = this.editor.svgCanvas.getCurrentDrawing().getNumLayers()
    do {
      uniqName = this.editor.i18next.t('layers.layer') + ' ' + ++i
    } while (this.editor.svgCanvas.getCurrentDrawing().hasLayer(uniqName))

    const newName = prompt(
      this.editor.i18next.t('notification.enterUniqueLayerName'),
      uniqName
    )
    if (!newName) {
      return
    }
    if (this.editor.svgCanvas.getCurrentDrawing().hasLayer(newName)) {
      alert(this.editor.i18next.t('notification.dupeLayerName'))
      return
    }
    this.editor.svgCanvas.createLayer(newName)
    this.updateContextPanel()
    this.populateLayers()
  }

  /**
   *
   * @returns {void}
   */
  deleteLayer () {
    if (this.editor.svgCanvas.deleteCurrentLayer()) {
      this.updateContextPanel()
      this.populateLayers()
    }
  }

  /**
   *
   * @returns {void}
   */
  cloneLayer () {
    const name =
      this.editor.svgCanvas.getCurrentDrawing().getCurrentLayerName() + ' copy'

    const newName = prompt(
      this.editor.i18next.t('notification.enterUniqueLayerName'),
      name
    )
    if (!newName) {
      return
    }
    if (this.editor.svgCanvas.getCurrentDrawing().hasLayer(newName)) {
      alert(this.editor.i18next.t('notification.dupeLayerName'))
      return
    }
    this.editor.svgCanvas.cloneLayer(newName)
    this.updateContextPanel()
    this.populateLayers()
  }

  index (el) {
    if (!el) return -1
    return Array.from(document.querySelector('#layerlist tbody').children).indexOf(el)
  }

  /**
   *
   * @returns {void}
   */
  mergeLayer () {
    if (
      (this.index(document.querySelector('#layerlist tr.layersel')) - 1) ===
      this.editor.svgCanvas.getCurrentDrawing().getNumLayers() - 1
    ) {
      return
    }
    if (!this.editor.svgCanvas.mergeLayer()) return
    this.updateContextPanel()
    this.populateLayers()
  }

  /**
   * @param {Integer} pos
   * @returns {void}
   */
  moveLayer (pos) {
    const curPos = this.editor.svgCanvas.indexCurrentLayer()
    if (curPos !== -1) {
      this.editor.svgCanvas.setCurrentLayerPosition(curPos - pos)
      this.populateLayers()
    }
  }

  /**
   * @returns {void}
   */
  layerRename () {
    const ele = document.querySelector('#layerlist tr.layersel td.layername')
    const oldName = (ele) ? ele.textContent : ''
    const newName = prompt(this.editor.i18next.t('notification.enterNewLayerName'), '')
    if (!newName) {
      return
    }
    if (
      oldName === newName ||
      this.editor.svgCanvas.getCurrentDrawing().hasLayer(newName)
    ) {
      alert(this.editor.i18next.t('notification.layerHasThatName'))
      return
    }
    this.editor.svgCanvas.renameCurrentLayer(newName)
    this.populateLayers()
  }

  /**
   * This function highlights the layer passed in (by fading out the other layers).
   * If no layer is passed in, this function restores the other layers.
   * @param {string} [layerNameToHighlight]
   * @returns {void}
   */
  toggleHighlightLayer (layerNameToHighlight) {
    const canvas = this.editor.svgCanvas
    const storage = canvas.getDataStorage()
    this.layerFades.forEach(cancel => cancel())
    this.layerFades = []
    storage.remove(canvas, 'clearLayerHighlight')
    if (!layerNameToHighlight) return

    const drawing = canvas.getCurrentDrawing()
    for (let i = 0; i < drawing.getNumLayers(); i++) {
      const name = drawing.getLayerName(i)
      if (name !== layerNameToHighlight) {
        const layer = drawing.getLayerByName(name)
        const opacity = getComputedStyle(layer).opacity * 0.5
        const fade = layer.animate({ opacity: [opacity, opacity] }, { duration: 1, fill: 'forwards' })
        if (Number(getComputedStyle(layer).opacity) <= opacity + 1e-6) {
          this.layerFades.push(() => fade.cancel())
          continue
        }
        // Important opacity wins over animations. Temporarily override it
        // without changing the layer's filter or copying the fade to exports.
        fade.cancel()
        const { style } = layer
        const original = style.opacity
        const priority = style.getPropertyPriority('opacity')
        const hadStyle = layer.hasAttribute('style')
        style.setProperty('opacity', String(opacity), 'important')
        const applied = style.opacity
        this.layerFades.push(() => {
          if (style.opacity !== applied || style.getPropertyPriority('opacity') !== 'important') return
          style.setProperty('opacity', original, priority)
          if (!hadStyle && !style.length) layer.removeAttribute('style')
        })
        storage.put(canvas, 'clearLayerHighlight', () => this.toggleHighlightLayer())
      }
    }
  }

  /**
   * @returns {void}
   */
  populateLayers () {
    // The rows are replaced below, so their mouseout may never come
    this.toggleHighlightLayer()
    this.editor.svgCanvas.clearSelection()
    const self = this
    const layerlist = $id('layerlist').querySelector('tbody')
    while (layerlist.firstChild) { layerlist.removeChild(layerlist.firstChild) }

    const drawing = this.editor.svgCanvas.getCurrentDrawing()
    const currentLayerName = drawing.getCurrentLayerName()
    let layer = this.editor.svgCanvas.getCurrentDrawing().getNumLayers()
    // we get the layers in the reverse z-order (the layer rendered on top is listed first)
    const layerOptions = []
    let editable = 0
    for (let i = 0; i < layer; i++) {
      if (!drawing.isLayerLocked(drawing.getLayerName(i))) editable++
    }
    while (layer--) {
      const name = drawing.getLayerName(layer)
      const layerTr = document.createElement('tr')
      layerTr.className = (name === currentLayerName) ? 'layer layersel' : 'layer'
      const layerVis = document.createElement('td')
      const visible = drawing.getLayerVisibility(name)
      layerVis.className = visible ? 'layervis' : 'layerinvis layervis'
      const eye = document.createElement('button')
      eye.type = 'button'
      eye.setAttribute('aria-label', this.editor.i18next.t('layers.visibility') + ' ' + name)
      eye.setAttribute('aria-pressed', visible)
      const icon = document.createElement('img')
      icon.src = './images/eye.svg'
      icon.alt = ''
      icon.width = 14
      eye.append(icon)
      layerVis.append(eye)

      const layerName = document.createElement('td')
      const locked = drawing.isLayerLocked(name)
      layerName.className = locked ? 'lockedname' : 'layername'
      if (locked) {
        layerName.textContent = name
      } else {
        const select = document.createElement('button')
        select.type = 'button'
        select.textContent = name
        if (name === currentLayerName) select.setAttribute('aria-current', 'true')
        layerName.append(select)
        layerOptions.push({ label: name, value: name })
      }
      layerTr.appendChild(layerVis)
      layerTr.appendChild(layerName)
      const rowIndex = layerlist.children.length
      const cell = document.createElement('td')
      cell.className = 'layerlock'
      const button = document.createElement('button')
      button.type = 'button'
      button.disabled = !locked && editable === 1
      button.dataset.icon = locked ? '🔒' : '🔓'
      const action = locked ? 'layers.unlock' : 'layers.lock'
      button.title = this.editor.i18next.t(action) + ' ' + name
      button.setAttribute('aria-label', button.title)
      button.addEventListener('click', () => {
        if (!drawing.setLayerLocked(name, !locked)) return
        this.populateLayers()
        this.updateContextPanel()
        layerlist.querySelectorAll('.layerlock button')[rowIndex]?.focus()
      })
      cell.append(button)
      layerTr.appendChild(cell)
      layerlist.appendChild(layerTr)
    }
    const layerSelect = $id('selLayerNames')
    layerSelect.setOptions(layerOptions)
    layerSelect.value = currentLayerName
    // handle selection of layer
    const nelements = $id('layerlist').querySelectorAll('td.layername')
    Array.from(nelements).forEach(function (element) {
      element.addEventListener('click', (evt) => {
        self.selectLayer(element)
        // Pointer selection should leave the editor's canvas shortcuts available.
        if (evt.detail) element.querySelector('button').blur()
      })
      element.addEventListener('mouseup', (evt) => {
        // The row menu also selects its layer on right-click.
        if (evt.button === 2) self.selectLayer(element)
        self.toggleHighlightLayer(element.textContent)
      })
      element.addEventListener('mouseout', (_evt) => {
        self.toggleHighlightLayer()
      })
    })
    const elements = $id('layerlist').querySelectorAll('td.layervis')
    Array.from(elements).forEach(function (element) {
      element.addEventListener('click', (evt) => {
        const ele = evt.currentTarget.parentNode.querySelector('td.layername, td.lockedname')
        const name = (ele) ? ele.textContent : ''
        const vis = evt.currentTarget.classList.contains('layerinvis')
        self.editor.svgCanvas.setLayerVisibility(name, vis)
        evt.currentTarget.classList.toggle('layerinvis', !vis)
        const button = element.querySelector('button')
        button.setAttribute('aria-pressed', vis)
        if (evt.detail) button.blur()
        self.populateObjects()
        // run extension if layer visibility is changed from listener
        self.editor.svgCanvas.runExtensions(
          'layerVisChanged'
        )
      })
    })

    // if there were too few rows, let's add a few to make it not so lonely
    let num = 5 - $id('layerlist').querySelectorAll('tr.layer').length
    while (num-- > 0) {
      // TODO: there must a better way to do this
      const tlayer = document.createElement('tr')
      tlayer.innerHTML = '<td style="color:white">_</td><td/>'
      layerlist.append(tlayer)
    }
    this.clearLayerSearch()
    this.populateObjects()
    // run extension when layer panel is populated
    self.editor.svgCanvas.runExtensions(
      'layersChanged'
    )
  }
}

export default LayersPanel
