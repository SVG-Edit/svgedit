/* globals seAlert */
import SvgCanvas from '@svgedit/svgcanvas'
import { precisionKeys, readPrecision } from '@svgedit/svgcanvas/core/precision.js'
import { isValidPageLength } from './pageSize.js'
import { showFindText } from './dialogs/findText.js'

const { $id, $click, convertUnit } = SvgCanvas
const homePage = 'https://github.com/SVG-Edit/svgedit'

/**
 *
 */
class MainMenu {
  /**
   * @param {PlainObject} editor svgedit handler
   */
  constructor (editor) {
    this.editor = editor
    /**
     * @type {Integer}
     */
    this.editor.exportWindowCt = 0
  }

  /**
   *
   * @returns {void}
   */
  hideDocProperties () {
    const $imgDialog = $id('se-img-prop')
    $imgDialog.setAttribute('dialog', 'close')
    $imgDialog.setAttribute('save', this.editor.configObj.pref('img_save'))
    this.editor.docprops = false
  }

  /**
   *
   * @returns {void}
   */
  hidePreferences () {
    const $editDialog = $id('se-edit-prefs')
    $editDialog.setAttribute('dialog', 'close')
    this.editor.configObj.preferences = false
  }

  /**
   * @param {Event} e
   * @returns {boolean} Whether there were problems saving the document properties
   */
  saveDocProperties (e) {
    const { title, description, w, h, save } = e.detail

    const fit = w === 'fit' && h === 'fit'
    if (!fit && (!isValidPageLength('width', w, this.editor.svgCanvas) ||
      !isValidPageLength('height', h, this.editor.svgCanvas))) {
      seAlert(this.editor.i18next.t('notification.invalidAttrValGiven'))
      return false
    }
    if (!this.editor.svgCanvas.setResolution(w, h)) {
      const canvas = this.editor.svgCanvas
      const drawing = canvas.getCurrentDrawing?.()
      const locked = w === 'fit' && canvas.getVisibleElements().some(element => drawing?.isInLockedLayer?.(element))
      seAlert(this.editor.i18next.t(locked ? 'notification.unlockToFit' : 'notification.noContentToFitTo'))
      return false
    }
    this.editor.svgCanvas.setDocumentTitle(title)
    if (description !== undefined) this.editor.svgCanvas.setDocumentDescription(description)
    // Set image save option
    this.editor.configObj.pref('img_save', save)
    this.editor.updateCanvas()
    this.hideDocProperties()
    return true
  }

  /**
   * Save user preferences based on current values in the UI.
   * @param {Event} e
   * @function module:SVGthis.savePreferences
   * @returns {Promise<void>}
   */
  async savePreferences (e) {
    const {
      lang,
      bgcolor,
      bgurl,
      gridsnappingon,
      gridsnappingstep,
      gridcolor,
      showrulers,
      baseunit
    } = e.detail
    // Set background
    this.editor.setBackground(bgcolor, bgurl)

    // set language
    if (lang && lang !== this.editor.configObj.pref('lang')) {
      this.editor.configObj.pref('lang', lang)
      seAlert('Changing the language needs reload')
    }

    for (const key of precisionKeys) {
      const value = e.detail.precision?.[key]
      const digits = readPrecision(value)
      if (value === '' || digits !== undefined) {
        this.editor.configObj.pref(key, value, true)
        this.editor.svgCanvas.setSvgOption(key, digits)
      }
    }

    // set grid setting
    this.editor.configObj.curConfig.gridSnapping = gridsnappingon
    // Keep the last usable step if the field is cleared or mistyped.
    const step = Number(gridsnappingstep)
    if (Number.isFinite(step) && step > 0) this.editor.configObj.curConfig.snappingStep = step
    // The grid can't be drawn with a color that the browser doesn't know
    if (globalThis.CSS?.supports?.('color', gridcolor) ?? true) {
      this.editor.configObj.curConfig.gridColor = gridcolor
    }
    this.editor.configObj.curConfig.showRulers = showrulers
    this.editor.rulers.display(showrulers)
    if (this.editor.configObj.curConfig.showRulers) {
      this.editor.rulers.updateRulers()
    }
    this.editor.configObj.curConfig.baseUnit = baseunit
    this.editor.svgCanvas.setConfig(this.editor.configObj.curConfig)
    this.editor.updateCanvas()
    // The fields of the selected shape show the new unit
    this.editor.topPanel.updateContextPanel()
    this.hidePreferences()
  }

  /**
   *
   * @param e
   * @returns {Promise<void>} Resolves to `undefined`
   */
  async clickExport (e) {
    if (e?.detail?.trigger !== 'ok' || e?.detail?.imgType === undefined) {
      return
    }
    const imgType = e?.detail?.imgType
    const percent = Number(String(e.detail.quality ?? '').trim() || 100)
    const quality = percent >= 0 && percent <= 100 ? percent / 100 : 1

    /**
     *
     * @returns {void}
     */
    const openExportWindow = () => {
      if (this.editor.configObj.curConfig.exportWindowType === 'new') {
        this.editor.exportWindowCt++
      }
      this.editor.exportWindowName =
        this.editor.configObj.curConfig.canvasName + this.editor.exportWindowCt
    }
    if (imgType === 'PDF') {
      // Download the file in every browser. A custom handler still gets
      // the default output of exportPDF().
      const outputType = this.editor.customExportPDF ? undefined : 'save'
      this.editor.svgCanvas.exportPDF(undefined, outputType)
    } else {
      if (!this.editor.customExportImage) {
        openExportWindow()
      }
      try {
        await this.editor.svgCanvas.rasterExport(
          imgType,
          quality,
          this.editor.exportWindowName
        )
      } catch (error) {
        seAlert(error instanceof Error ? error.message : String(error))
      }
    }
  }

  /**
   *
   * @returns {void}
   */
  showDocProperties () {
    if (this.editor.docprops) {
      return
    }
    this.editor.docprops = true
    const $imgDialog = $id('se-img-prop')

    // update resolution option with actual resolution
    const resolution = this.editor.svgCanvas.getResolution()
    if (this.editor.configObj.curConfig.baseUnit !== 'px') {
      resolution.w =
        convertUnit(resolution.w) + this.editor.configObj.curConfig.baseUnit
      resolution.h =
        convertUnit(resolution.h) + this.editor.configObj.curConfig.baseUnit
    }
    $imgDialog.setAttribute('save', this.editor.configObj.pref('img_save'))
    $imgDialog.setAttribute('width', resolution.w)
    $imgDialog.setAttribute('height', resolution.h)
    $imgDialog.setAttribute('title', this.editor.svgCanvas.getDocumentTitle())
    $imgDialog.setAttribute('description', this.editor.svgCanvas.getDocumentDescription())
    $imgDialog.setAttribute('dialog', 'open')
  }

  /**
   *
   * @returns {void}
   */
  showPreferences () {
    if (this.editor.configObj.preferences) {
      return
    }
    this.editor.configObj.preferences = true
    const $editDialog = $id('se-edit-prefs')
    // Update background color with current one
    const canvasBg = this.editor.configObj.curPrefs.bkgd_color
    const url = this.editor.configObj.pref('bkgd_url')
    $editDialog.setAttribute('bgurl', url || '')
    $editDialog.setAttribute('lang', this.editor.configObj.pref('lang'))
    $editDialog.setAttribute(
      'gridsnappingon',
      this.editor.configObj.curConfig.gridSnapping
    )
    $editDialog.setAttribute(
      'gridsnappingstep',
      this.editor.configObj.curConfig.snappingStep
    )
    $editDialog.setAttribute(
      'gridcolor',
      this.editor.configObj.curConfig.gridColor
    )
    $editDialog.setAttribute(
      'showrulers',
      this.editor.configObj.curConfig.showRulers
    )
    $editDialog.setAttribute(
      'baseunit',
      this.editor.configObj.curConfig.baseUnit
    )
    $editDialog.setAttribute('canvasbg', canvasBg)
    $editDialog.setAttribute('dialog', 'open')
  }

  /**
   *
   * @returns {void}
   */
  openHomePage () {
    window.open(homePage, '_blank')
  }

  /**
   * @type {module}
   */
  init () {
    // add Top panel
    const template = document.createElement('template')
    template.innerHTML = `
    <se-menu id="main_button" label="SVG-Edit" src="logo.svg" alt="logo">
        <se-menu-item id="tool_export" label="tools.export_img" src="export.svg"></se-menu-item>
        <se-menu-item id="tool_docprops" label="tools.docprops" shortcut="shift+D" src="docprop.svg"></se-menu-item>
        <se-menu-item id="tool_find_text" label="findText.name" src="text.svg"></se-menu-item>
        <se-menu-item id="tool_editor_prefs" label="config.editor_prefs" src="editPref.svg"></se-menu-item>
        <se-menu-item id="tool_editor_homepage" label="tools.editor_homepage" src="logo.svg"></se-menu-item>
    </se-menu>`
    this.editor.$svgEditor.append(template.content.cloneNode(true))

    // register action to main menu entries
    /**
     * Associate all button actions as well as non-button keyboard shortcuts.
     */
    $id('tool_find_text').addEventListener('click', () => showFindText(this.editor))
    $click($id('tool_export'), function () {
      document
        .getElementById('se-export-dialog')
        .setAttribute('dialog', 'open')
    })
    $id('se-export-dialog').addEventListener(
      'change',
      this.clickExport.bind(this)
    )
    $id('tool_docprops').addEventListener(
      'click',
      this.showDocProperties.bind(this)
    )
    $id('tool_editor_prefs').addEventListener(
      'click',
      this.showPreferences.bind(this)
    )
    $id('tool_editor_homepage').addEventListener(
      'click',
      this.openHomePage.bind(this)
    )
    $id('se-img-prop').addEventListener(
      'change',
      function (e) {
        if (e.detail.dialog === 'closed') {
          this.hideDocProperties()
        } else {
          this.saveDocProperties(e)
        }
      }.bind(this)
    )
    $id('se-edit-prefs').addEventListener(
      'change',
      function (e) {
        if (e.detail.dialog === 'closed') {
          this.hidePreferences()
        } else {
          this.savePreferences(e)
        }
      }.bind(this)
    )
  }
}

export default MainMenu
