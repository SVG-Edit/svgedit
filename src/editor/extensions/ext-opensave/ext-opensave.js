/* globals seAlert, seConfirm */
/**
 * @file ext-opensave.js
 *
 * @license MIT
 *
 * @copyright 2020 OptimistikSAS
 *
 */

/**
   * @type {module:svgcanvas.EventHandler}
   * @param {external:Window} wind
   * @param {module:svgcanvas.SvgCanvas#event:saved} svg The SVG source
   * @listens module:svgcanvas.SvgCanvas#event:saved
   * @returns {void}
   */
import { openPartExport } from './export-parts.js'
import { fileOpen, fileSave } from 'browser-fs-access'
import { beginSave, pickSaveTarget } from './save-queue.js'

const name = 'opensave'

const loadExtensionTranslation = async function (svgEditor) {
  let translationModule
  const lang = svgEditor.i18next.language
  try {
    translationModule = await import(`./locale/${lang}.js`)
  } catch (_error) {
    console.warn(`Missing translation (${lang}) for ${name} - using 'en'`)
    translationModule = await import('./locale/en.js')
  }
  svgEditor.i18next.addResourceBundle(lang, 'translation', translationModule.default, true, true)
}

export default {
  name,
  async init (_S) {
    const saves = new Set()
    let nextSave = 0
    let lastSuccessfulSave = 0
    let handle = null
    let documentVersion = 0
    let openRequest = 0
    const svgEditor = this
    const { svgCanvas } = svgEditor
    const { $id, $click } = svgCanvas
    await loadExtensionTranslation(svgEditor)
    /**
    * @param {Event} e
    * @returns {void}
    */
    const importImage = (e) => {
      // Only import files and prevent the browser from opening dropped files.
      if (e.dataTransfer && !e.dataTransfer.types?.includes('Files')) return
      e.stopPropagation()
      e.preventDefault()
      const input = e.type === 'drop' ? null : e.currentTarget
      const file = input ? input.files[0] : e.dataTransfer.files[0]
      // Keep the File but allow the same selection to trigger another change.
      if (input) input.value = ''
      const asShapes = input === shapesImport
      if (!file) return
      // Some file pickers supply an empty MIME type or application/octet-stream.
      const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)
      if (!isSvg && (asShapes || !file.type.startsWith('image/'))) return
      const preserveDimension = Boolean(input?.shiftKey)

      // Elix removes a closed dialog from the page. Give each import its own
      // prompt so a cancelled read cannot insert an image or close a retry.
      const prompt = document.createElement('se-prompt-dialog')
      prompt.title = this.i18next.t('notification.loadingImage')
      const finishImport = () => {
        // Setting close toggles the dialog, so don't reopen it after Cancel.
        if (prompt.dialog.opened) prompt.close = true
      }
      // Undo can restore the same drawing before a pending read finishes.
      // Retire this import on the first replacement, even if the read stalls.
      const root = svgCanvas.getSvgRoot()
      const reader = new FileReader()
      let cancelled = false
      const cancelImport = () => {
        cancelled = true
        reader.onload = null
        if (reader.readyState === FileReader.LOADING) reader.abort()
        // A synchronous Clear can run while the drop dialog is opening.
        queueMicrotask(() => prompt.dialog.close())
      }
      root.addEventListener('drawingreplaced', cancelImport, { once: true })
      prompt.dialog.whenClosed().then(() => root.removeEventListener('drawingreplaced', cancelImport))
      reader.onerror = finishImport
      reader.onabort = finishImport
      if (isSvg) {
        reader.onload = (ev) => {
          if (!prompt.dialog.opened) return
          if (asShapes) {
            svgCanvas.importSvgAsShapes(ev.target.result, { preserveDimension, centerOnPage: true })
          } else {
            const newElement = svgCanvas.importSvgString(ev.target.result, preserveDimension, false, true)
            if (newElement) svgCanvas.selectOnly([newElement])
          }
          finishImport()
        }
        reader.readAsText(file)
      } else {
        // bitmap handling
        reader.onload = ({ target: { result } }) => {
          if (!prompt.dialog.opened) return
          /**
              * Insert the new image until we know its dimensions.
              * @param {Float} imageWidth
              * @param {Float} imageHeight
              * @returns {void}
              */
          const insertNewImage = (imageWidth, imageHeight) => {
            const newImage = this.svgCanvas.addSVGElementsFromJson({
              element: 'image',
              attr: {
                x: 0,
                y: 0,
                width: imageWidth,
                height: imageHeight,
                id: this.svgCanvas.getNextId(),
                style: 'pointer-events:inherit'
              }
            })
            this.svgCanvas.setHref(newImage, result)
            // Redo reinserts this same image at its final position.
            const { InsertElementCommand } = this.svgCanvas.history
            this.svgCanvas.addCommandToHistory(new InsertElementCommand(newImage, 'Import Image'))
            this.svgCanvas.selectOnly([newImage])

            let moved = false
            for (const axis of ['m', 'c']) {
              // An extension can change the selection before either move.
              const selected = this.svgCanvas.getSelectedElements()
              if (selected.length !== 1 || selected[0] !== newImage) break
              if (this.svgCanvas.alignSelectedElements(axis, 'page', false)) moved = true
            }
            // A page-sized image needs no move, so neither alignment fires changed.
            if (!moved) this.svgCanvas.call('changed', [newImage])
            this.topPanel.updateContextPanel()
            finishImport()
          }
          // create dummy img so we know the default dimensions
          let imgWidth = 100
          let imgHeight = 100
          const img = new Image()
          img.style.opacity = 0
          img.addEventListener('error', finishImport)
          img.addEventListener('load', () => {
            if (cancelled || !prompt.dialog.opened) return
            imgWidth = img.offsetWidth || img.naturalWidth || img.width
            imgHeight = img.offsetHeight || img.naturalHeight || img.height
            insertNewImage(imgWidth, imgHeight)
          })
          img.src = result
        }
        reader.readAsDataURL(file)
      }
    }
    // create an input with type file to open the filesystem dialog
    const imgImport = document.createElement('input')
    imgImport.type = 'file'
    imgImport.addEventListener('change', importImage)
    const shapesImport = document.createElement('input')
    shapesImport.type = 'file'
    shapesImport.accept = 'image/svg+xml,.svg'
    shapesImport.addEventListener('change', importImage)
    // dropping a svg file will import it in the svg as well
    this.workarea.addEventListener('drop', importImage)

    const clickClear = async function () {
      const [x, y] = svgEditor.configObj.curConfig.dimensions
      const ok = await seConfirm(svgEditor.i18next.t('notification.QwantToClear'))
      if (ok === 'Cancel') {
        return
      }
      svgEditor.leftPanel.clickSelect()
      svgEditor.svgCanvas.clear()
      svgEditor.svgCanvas.setResolution(x, y)
      svgEditor.updateCanvas(true)
      svgEditor.zoomImage()
      svgEditor.layersPanel.populateLayers()
      svgEditor.topPanel.updateContextPanel()
      svgEditor.topPanel.updateTitle('untitled.svg')
    }

    /**
     * By default,  this.editor.svgCanvas.open() is a no-op. It is up to an extension
     *  mechanism (opera widget, etc.) to call `setCustomHandlers()` which
     *  will make it do something.
     * @returns {void}
     */
    const clickOpen = async function () {
      // A text still being edited belongs to the old drawing
      svgEditor.svgCanvas.textActions.clear()
      // ask user before clearing an unsaved SVG
      const response = await svgEditor.openPrep()
      if (response === 'Cancel') { return }
      try {
        const request = ++openRequest
        const blob = await fileOpen({
          mimeTypes: ['image/*']
        })
        if (request !== openRequest) return
        const svgContent = await blob.text()
        // A later Open or New takes precedence over a slow file read.
        if (request !== openRequest) return
        await svgEditor.loadSvgString(svgContent, { resetDocument: true })
        svgEditor.updateCanvas()
        handle = blob.handle
        svgEditor.topPanel.updateTitle(blob.name)
        svgEditor.svgCanvas.runExtensions('onOpenedDocument', {
          name: blob.name,
          lastModified: blob.lastModified,
          size: blob.size,
          type: blob.type
        })
        svgEditor.layersPanel.populateLayers()
      } catch (err) {
        if (err.name !== 'AbortError') {
          return console.error(err)
        }
      }
    }
    const b64toBlob = (b64Data, contentType = '', sliceSize = 512) => {
      const byteCharacters = atob(b64Data)
      const byteArrays = []
      for (let offset = 0; offset < byteCharacters.length; offset += sliceSize) {
        const slice = byteCharacters.slice(offset, offset + sliceSize)
        const byteNumbers = new Array(slice.length)
        for (let i = 0; i < slice.length; i++) {
          byteNumbers[i] = slice.charCodeAt(i)
        }
        const byteArray = new Uint8Array(byteNumbers)
        byteArrays.push(byteArray)
      }
      const blob = new Blob(byteArrays, { type: contentType })
      return blob
    }

    /**
     *
     * @returns {void}
     */
    const clickSave = async function (type) {
      const $editorDialog = $id('se-svg-editor-dialog')
      const editingsource = $editorDialog.getAttribute('dialog') === 'open'
      if (editingsource) {
        svgEditor.saveSourceEditor()
      } else {
        // remove the selected outline before serializing
        svgCanvas.clearSelection()
        svgCanvas.setSvgOption('images', svgEditor.configObj.pref('img_save'))
        svgCanvas.setSvgOption('apply', true)

        // no need for doctype, see https://jwatt.org/svg/authoring/#doctype-declaration
        const svg = '<?xml version="1.0"?>\n' + svgCanvas.svgCanvasToString(true)
        const b64Data = svgCanvas.encode64(svg)
        const blob = b64toBlob(b64Data, 'image/svg+xml')
        const savingVersion = documentVersion
        const request = ++nextSave
        let target = type === 'save' ? handle : null
        const save = beginSave(saves)
        let savedHandle
        try {
          // A deleted file needs a replacement picker, which the user can cancel.
          if (target) {
            try {
              await target.getFile()
            } catch {
              target = null
            }
            if (savingVersion !== documentVersion || (!target && request < lastSuccessfulSave)) return
          }
          const fileName = svgEditor.title
          if (!target) {
            target = await pickSaveTarget(fileName, blob.type)
            if (savingVersion !== documentVersion) return
          }
          const write = () => fileSave(blob, { fileName, extensions: ['.svg'] }, target, true)
          savedHandle = target ? await save.write(target, write) : await write()
          if (target && !savedHandle) return
          // An older write can finish after Save As on the same document.
          // A cancelled picker must still let a pending save succeed.
          if (savingVersion !== documentVersion || request < lastSuccessfulSave) return
          lastSuccessfulSave = request
          // A download succeeds without returning a file handle.
          handle = savedHandle
          if (!handle) return
          svgEditor.topPanel.updateTitle(handle.name)
          svgCanvas.runExtensions('onSavedDocument', {
            name: handle.name,
            kind: handle.kind
          })
        } catch (err) {
          if (savingVersion !== documentVersion) return
          if (!target && err.name === 'AbortError') return
          console.error(err)
          // A title update or extension can fail after the file was written.
          if (!savedHandle) seAlert(svgEditor.i18next.t('opensave.save_error'))
        } finally {
          save.finish()
        }
      }
    }

    return {
      name: svgEditor.i18next.t(`${name}:name`),
      afterClear () {
        documentVersion++
        openRequest++
        handle = null
      },
      // The callback should be used to load the DOM with the appropriate UI items
      callback () {
        const exportParts = '<se-menu-item id="tool_export_parts" label="opensave.parts" src="export.svg"></se-menu-item>'
        $id('tool_export').after(svgCanvas.stringToHTML(exportParts))
        $id('tool_export_parts').addEventListener('click', () => openPartExport(svgEditor))

        const buttonTemplate = `
        <se-menu-item id="tool_clear" label="opensave.new_doc" shortcut="N" src="new.svg"></se-menu-item>`
        svgCanvas.insertChildAtIndex($id('main_button'), buttonTemplate, 0)
        const openButtonTemplate = '<se-menu-item id="tool_open" label="opensave.open_image_doc" src="open.svg"></se-menu-item>'
        svgCanvas.insertChildAtIndex($id('main_button'), openButtonTemplate, 1)
        const saveButtonTemplate = '<se-menu-item id="tool_save" label="opensave.save_doc" shortcut="S" src="saveImg.svg"></se-menu-item>'
        svgCanvas.insertChildAtIndex($id('main_button'), saveButtonTemplate, 2)
        const saveAsButtonTemplate = '<se-menu-item id="tool_save_as" label="opensave.save_as_doc" src="saveImg.svg"></se-menu-item>'
        svgCanvas.insertChildAtIndex($id('main_button'), saveAsButtonTemplate, 3)
        const importButtonTemplate = '<se-menu-item id="tool_import" label="tools.import_doc" src="importImg.svg"></se-menu-item>'
        svgCanvas.insertChildAtIndex($id('main_button'), importButtonTemplate, 4)

        const shapesTemplate = '<se-menu-item id="tool_import_shapes" label="opensave.import_shapes" src="unlink_use.svg"></se-menu-item>'
        svgCanvas.insertChildAtIndex($id('main_button'), shapesTemplate, 5)

        // handler
        $click($id('tool_clear'), clickClear.bind(this))
        $click($id('tool_open'), clickOpen.bind(this))
        $click($id('tool_save'), clickSave.bind(this, 'save'))
        $click($id('tool_save_as'), clickSave.bind(this, 'saveas'))
        // Shift preserves the original SVG dimensions in both modes.
        const pick = input => ev => {
          input.shiftKey = ev.shiftKey
          input.click()
        }
        $click($id('tool_import'), pick(imgImport))
        $click($id('tool_import_shapes'), pick(shapesImport))
      }
    }
  }
}
