/* globals svgEditor */
import cMenuLayersDialog from './cmenuLayersDialog.html'

const template = document.createElement('template')
template.innerHTML = cMenuLayersDialog
/**
 * @class SeCMenuLayerDialog
 */
export class SeCMenuLayerDialog extends HTMLElement {
  /**
    * @function constructor
    */
  constructor () {
    super()
    // create the shadowDom and insert the template
    this._shadowRoot = this.attachShadow({ mode: 'open' })
    this._shadowRoot.append(template.content.cloneNode(true))
    this.source = ''
    this._workarea = undefined
    this.$dialog = this._shadowRoot.querySelector('#cmenu_layers')
    this.$duplicateLink = this._shadowRoot.querySelector('#se-dupe')
    this.$deleteLink = this._shadowRoot.querySelector('#se-layer-delete')
    this.$mergeDownLink = this._shadowRoot.querySelector('#se-merge-down')
    this.$mergeAllLink = this._shadowRoot.querySelector('#se-merge-all')
  }

  /**
   * @function init
   * @param {any} name
   * @returns {void}
   */
  init (i18next) {
    this._shadowRoot.querySelector('#se-show-only').textContent = i18next.t('layers.show_only')
    this._shadowRoot.querySelector('#se-show-all').textContent = i18next.t('layers.show_all')
    this.setAttribute('layers-dupe', i18next.t('layers.dupe'))
    this.setAttribute('layers-del', i18next.t('layers.del'))
    this.setAttribute('layers-merge_down', i18next.t('layers.merge_down'))
    this.setAttribute('layers-merge_all', i18next.t('layers.merge_all'))
  }

  /**
   * @function observedAttributes
   * @returns {any} observed
   */
  static get observedAttributes () {
    return ['value', 'leftclick', 'layers-dupe', 'layers-del', 'layers-merge_down', 'layers-merge_all']
  }

  /**
   * @function attributeChangedCallback
   * @param {string} name
   * @param {string} oldValue
   * @param {string} newValue
   * @returns {void}
   */
  attributeChangedCallback (name, oldValue, newValue) {
    if (oldValue === newValue) return
    switch (name) {
      case 'value':
        this.source = newValue
        if (newValue !== '' && newValue !== undefined) {
          this._workarea = document.getElementById(this.source)
        }
        break
      case 'layers-dupe':
        this.$duplicateLink.textContent = newValue
        break
      case 'layers-del':
        this.$deleteLink.textContent = newValue
        break
      case 'layers-merge_down':
        this.$mergeDownLink.textContent = newValue
        break
      case 'layers-merge_all':
        this.$mergeAllLink.textContent = newValue
        break
      default:
      // super.attributeChangedCallback(name, oldValue, newValue);
        break
    }
  }

  /**
   * @function get
   * @returns {any}
   */
  get value () {
    return this.getAttribute('value')
  }

  /**
   * @function set
   * @returns {void}
   */
  set value (value) {
    this.setAttribute('value', value)
  }

  /**
   * @function get
   * @returns {any}
   */
  get leftclick () {
    return this.getAttribute('leftclick')
  }

  /**
   * @function set
   * @returns {void}
   */
  set leftclick (value) {
    this.setAttribute('leftclick', value)
  }

  closeMenu () {
    this.menuEvents?.abort()
    this.menuEvents = null
    this.layer = null
    this.mergeTarget = null
    this.$dialog.style.display = 'none'
  }

  disconnectedCallback () {
    this.closeMenu()
  }

  targetLayer (drawing) {
    return this.layerName === undefined ? drawing.getCurrentLayer() : drawing.getLayerByName(this.layerName)
  }

  /**
   * @function connectedCallback
   * @returns {void}
   */
  connectedCallback () {
    const onMenuOpenHandler = (e) => {
      e.preventDefault()
      this.closeMenu()
      this.layerName = e.target.closest('tr.layer')?.querySelector('.layername')?.textContent
      // A locked or empty row must never target the active layer.
      if (this.source === 'layerlist' && (this.layerName === undefined || e.target.closest('.layerlock'))) return
      const drawing = svgEditor.svgCanvas.getCurrentDrawing()
      this.layer = this.targetLayer(drawing)
      if (!this.layer) return
      this.mergeTarget = drawing.getMergeTarget(this.layerName)
      const menu = this.$dialog
      const point = e.changedTouches?.[0] ?? e
      menu.style.display = 'block'
      // Keep the last command reachable even on the bottom row of a long list.
      menu.style.left = Math.max(0, point.clientX - menu.offsetWidth) + 'px'
      menu.style.top = Math.max(0, Math.min(point.clientY, window.innerHeight - menu.offsetHeight)) + 'px'

      this.menuEvents = new AbortController()
      const options = { capture: true, signal: this.menuEvents.signal }
      document.addEventListener('pointerdown', event => {
        if (!event.composedPath().includes(this)) this.closeMenu()
      }, options)
      document.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        this.closeMenu()
      }, options)
    }
    const onMenuClickHandler = (e, action, id) => {
      e.preventDefault()
      // Replacing a drawing can reuse every layer name, even without a
      // pointer event. Only run the command on the original SVG group.
      const drawing = svgEditor.svgCanvas.getCurrentDrawing()
      const sameLayer = this.layer && this.layer === this.targetLayer(drawing)
      // Reordering can change the destination without changing the source.
      const valid = sameLayer && (action !== 'merge_down' ||
        (this.mergeTarget && this.mergeTarget === drawing.getMergeTarget(this.layerName)))
      this.closeMenu()
      if (!valid) return
      this.dispatchEvent(new CustomEvent('change', {
        detail: { trigger: action, source: id, layerName: this.layerName }
      }))
    }
    if (this._workarea !== undefined) {
      this._workarea.addEventListener('contextmenu', onMenuOpenHandler)
      if (this.getAttribute('leftclick') === 'true') {
        svgEditor.$click(this._workarea, onMenuOpenHandler)
      }
    }
    svgEditor.$click(this._shadowRoot.querySelector('#se-show-only'), (evt) => onMenuClickHandler(evt, 'show_only', this.source))
    svgEditor.$click(this._shadowRoot.querySelector('#se-show-all'), (evt) => onMenuClickHandler(evt, 'show_all', this.source))
    svgEditor.$click(this.$duplicateLink, (evt) => onMenuClickHandler(evt, 'dupe', this.source))
    svgEditor.$click(this.$deleteLink, (evt) => onMenuClickHandler(evt, 'delete', this.source))
    svgEditor.$click(this.$mergeDownLink, (evt) => onMenuClickHandler(evt, 'merge_down', this.source))
    svgEditor.$click(this.$mergeAllLink, (evt) => onMenuClickHandler(evt, 'merge_all', this.source))
  }
}

// Register
customElements.define('se-cmenu-layers', SeCMenuLayerDialog)
