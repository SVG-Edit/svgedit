/* eslint-disable max-len */
/* globals seAlert */

import { canMatch, canMatchWidth } from '../selectMatching.js'
import { getDrawnShapes, getDrawnStyle, withoutWireframe } from '../drawnStyle.js'
import SvgCanvas from '@svgedit/svgcanvas'
import { getDisplayedRotationAngle, getTransformList } from '@svgedit/svgcanvas/core/math.js'
import topPanelHTML from './TopPanel.html'

const { $qa, $id, $click, isValidUnit, getTypeMap, convertUnit } = SvgCanvas

/*
 * register actions for left panel
 */
/**
 *
 */
class TopPanel {
  // Reorient acts on the first rotation, even when the angle field shows a sum.
  static updateReorient (angle) {
    const button = $id('tool_reorient')
    button.disabled = angle === 0
    if (button.disabled) button.classList.add('disabled')
    else button.classList.remove('disabled')
  }

  /**
   * @param {PlainObject} editor svgedit handler
   */
  constructor (editor) {
    this.editor = editor
    this.toolElements = new Map()
    this.imageEmbeds = new WeakMap()
  }

  getToolElements (className) {
    if (!/^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(className)) {
      return $qa(`.${className}`)
    }
    let elements = this.toolElements.get(className)
    if (!elements) {
      elements = document.getElementsByClassName(className)
      this.toolElements.set(className, elements)
    }
    return elements
  }

  /**
   * @type {module}
   */
  displayTool (className) {
    // default display is 'none' so removing the property will make the panel visible
    const elements = this.getToolElements(className)
    for (let i = 0; i < elements.length; i++) {
      elements[i].style.removeProperty('display')
    }
  }

  /**
   * @type {module}
   */
  hideTool (className) {
    const elements = this.getToolElements(className)
    for (let i = 0; i < elements.length; i++) {
      elements[i].style.display = 'none'
    }
  }

  /**
   * Shows or hides a single button. The other methods look for a class name.
   * @param {string} id
   * @param {boolean} shown
   * @returns {void}
   */
  toggleButton (id, shown) {
    $id(id).style.display = shown ? '' : 'none'
  }

  /**
   * A link inside a link is not valid, so these elements cannot get a new one.
   * @param {Element} elem
   * @returns {boolean} Whether the element is, is inside or contains a link
   */
  hasLink (elem) {
    return Boolean(elem.closest('a') || elem.querySelector('a'))
  }

  /**
   * @type {module}
   */
  get selectedElement () {
    return this.editor.selectedElement
  }

  /**
   * @type {module}
   */
  get multiselected () {
    return this.editor.multiselected
  }

  /**
   * @type {module}
   */
  get path () {
    return this.editor.svgCanvas.pathActions
  }

  /**
   *
   * @param {Element} opt
   * @param {boolean} changeElem
   * @returns {void}
   */
  setStrokeOpt (opt, changeElem) {
    const { id } = opt
    const bits = id.split('_')
    const [pre, val] = bits

    if (changeElem) {
      this.svgCanvas.setStrokeAttr('stroke-' + pre, val)
    }
    opt.classList.add('current')
    const elements = Array.prototype.filter.call(
      opt.parentNode.children,
      function (child) {
        return child !== opt
      }
    )
    Array.from(elements).forEach(function (element) {
      element.classList.remove('current')
    })
  }

  /**
   * Updates the toolbar (colors, opacity, etc) based on the selected element.
   * This function also updates the opacity and id elements that are in the
   * context panel.
   * @returns {void}
   */
  update () {
    // set title
    $qa('#title_panel > p')[0].textContent = this.editor.title
    if (this.selectedElement) {
      switch (this.selectedElement.tagName) {
        case 'use':
        case 'image':
        case 'foreignObject':
          break
        default: {
          this.editor.bottomPanel.updateColorpickers(false)
          const selected = this.selectedElement
          const grouped = ['g', 'a'].includes(selected.tagName)
          const shapes = grouped
            ? [...getDrawnShapes(selected), ...selected.querySelectorAll('use')]
                .filter(shape => shape.getClientRects().length && getComputedStyle(shape).visibility === 'visible')
            : [selected]
          const common = (name, fallback) => {
            if (!shapes.length) return ''
            const value = getDrawnStyle(shapes[0], name) || fallback
            for (let i = 1; i < shapes.length; i++) {
              if ((getDrawnStyle(shapes[i], name) || fallback) !== value) return ''
            }
            return value
          }
          const [width, dashes, join, cap] = withoutWireframe(selected, () => [
            common('stroke-width', '1'), common('stroke-dasharray', 'none'),
            common('stroke-linejoin', 'miter'), common('stroke-linecap', 'butt')
          ])
          $id('stroke_width').value = width
          $id('stroke_style').value = dashes.replace(/, /g, ',')
          $id('stroke_style').setAttribute('value', $id('stroke_style').value)

          for (const [name, value] of [['linejoin', join], ['linecap', cap]]) {
            const option = $id(name + '_' + value)
            const control = $id('stroke_' + name)
            if (option) this.setStrokeOpt(option)
            else control.querySelector('.current')?.classList.remove('current')
            control.setAttribute('value', option ? value : '')
          }
        }
      }
    }

    // All elements including image and group have opacity
    if (this.selectedElement) {
      // While a new shape fades in, only its attribute has the final value
      const fades = this.selectedElement.getAnimations().length > 0
      const opacity = (fades && this.selectedElement.getAttribute('opacity')) || getDrawnStyle(this.selectedElement, 'opacity')
      const opacPerc = (opacity || 1.0) * 100
      $id('opacity').value = opacPerc
      $id('elem_id').value = this.selectedElement.id
      $id('elem_class').value = this.selectedElement.getAttribute('class') ?? ''
    }

    this.editor.bottomPanel.updateToolButtonState()
  }

  /**
   * @param {PlainObject} [opts={}]
   * @param {boolean} [opts.cancelDeletes=false]
   * @returns {void} Resolves to `undefined`
   */
  promptImgURL ({ cancelDeletes = false } = {}) {
    let curhref = this.editor.svgCanvas.getHref(this.editor.selectedElement)
    curhref = curhref.startsWith('data:') ? '' : curhref
    const url = prompt(
      this.editor.i18next.t('notification.enterNewImgURL'),
      curhref
    )
    if (url) {
      // The canvas records the new image after the selection callback returns.
      const image = this.editor.selectedElement
      queueMicrotask(() => {
        if (this.editor.selectedElement === image) this.setImageURL(url)
      })
    } else if (cancelDeletes) {
      this.editor.svgCanvas.deleteSelectedElements()
    }
  }

  /**
   * Updates the context panel tools based on the selected element.
   * @returns {void}
   */
  updateContextPanel () {
    let elem = this.editor.selectedElement
    // If element has just been deleted, consider it null
    if (!elem?.parentNode) {
      elem = null
    }
    const currentLayerName = this.editor.svgCanvas
      .getCurrentDrawing()
      .getCurrentLayerName()
    const currentMode = this.editor.svgCanvas.getMode()
    const unit =
      this.editor.configObj.curConfig.baseUnit !== 'px'
        ? this.editor.configObj.curConfig.baseUnit
        : null

    const isNode = currentMode === 'pathedit'
    if (this.clipboardTools) {
      const inactive = isNode || !(elem || this.editor.multiselected)
      this.clipboardTools.cut.disabled = inactive
      this.clipboardTools.copy.disabled = inactive
    }
    const menuItems = document.getElementById('se-cmenu_canvas')
    const matchable = elem && !isNode && !this.multiselected && canMatch(elem)
    menuItems.setAttribute(
      matchable ? 'enablemenuitems' : 'disablemenuitems',
      '#same_fill,#same_stroke,#same_type'
    )
    menuItems.setAttribute(
      matchable && canMatchWidth(elem) ? 'enablemenuitems' : 'disablemenuitems',
      '#same_stroke_width'
    )

    this.hideTool('selected_panel')
    this.hideTool('multiselected_panel')
    this.hideTool('g_panel')
    this.hideTool('rect_panel')
    this.hideTool('circle_panel')
    this.hideTool('ellipse_panel')
    this.hideTool('line_panel')
    this.hideTool('text_panel')
    this.hideTool('image_panel')
    this.hideTool('container_panel')
    this.hideTool('use_panel')
    this.hideTool('a_panel')
    this.hideTool('xy_panel')
    this.hideTool('size_panel')
    this.hideTool('ratio_panel')
    if (elem) {
      const elname = elem.nodeName

      // The field shows the summed angle (or the single rotate() as written)
      $id('angle').value = getDisplayedRotationAngle(getTransformList(elem))

      // Replacing a pending edit also resets the value restored on Escape
      // or invalid input, even if the field still has focus.
      const blur = $id('blur')
      blur.manualEdit = false
      blur.value = this.editor.svgCanvas.getBlur(elem) * 10

      if (
        this.editor.svgCanvas.addedNew &&
        elname === 'image' &&
        this.editor.svgCanvas.getMode() === 'image' &&
        !this.editor.svgCanvas.getHref(elem).startsWith('data:')
      ) {
        /* await */ this.promptImgURL({ cancelDeletes: true })
      }

      if (!isNode && currentMode !== 'pathedit') {
        this.displayTool('selected_panel')
        // Elements in this array already have coord fields
        if (['line', 'circle', 'ellipse', 'polygon'].includes(elname)) {
          this.hideTool('xy_panel')
        } else {
          let x
          let y

          // Get BBox vals for elements without an x and y
          if (['g', 'a', 'switch', 'polyline', 'path'].includes(elname)) {
            const bb = this.editor.svgCanvas.getStrokedBBox([elem])
            if (bb) {
              ;({ x, y } = bb)
            }
          } else {
            x = elem.getAttribute('x') ?? 0
            y = elem.getAttribute('y') ?? 0
            if (unit) {
              // Lengths such as `10%` or `2cm` in user units. Text has a list of them.
              const toNumber = ({ baseVal }) => (baseVal.numberOfItems ? baseVal.getItem(0) : baseVal).value ?? 0
              x = toNumber(elem.x)
              y = toNumber(elem.y)
            }
          }

          if (unit) {
            x = convertUnit(x)
            y = convertUnit(y)
          }
          /**
           * Updates the value of an input field if needed
           * @param {string} id - The ID of the input element to be updated.
           * @param {number} newValue - The new numeric value to set in the input field.
           */
          const updateValue = (id, newValue) => {
            const currentValue = $id(id).value // Get current value from the field
            // do nothing if nothing changed...
            if (parseFloat(currentValue) === newValue) {
              return
            }
            $id(id).value = newValue
          }

          updateValue('selected_x', x)
          updateValue('selected_y', y)

          this.displayTool('xy_panel')
        }

        // Only these shapes can be converted to a path
        this.toggleButton('tool_topath', ['circle', 'ellipse', 'line', 'polygon', 'polyline', 'rect'].includes(elname))
        this.toggleButton('tool_reorient', elname === 'path')
        TopPanel.updateReorient(this.editor.svgCanvas.getRotationAngle(elem))
      } else {
        const point = this.path.getNodePoint()
        $id('tool_add_subpath').pressed = false
        !this.path.canDeleteNodes
          ? $id('tool_node_delete').classList.add('disabled')
          : $id('tool_node_delete').classList.remove('disabled')

        // Show open/close button based on selected point
        // setIcon('#tool_openclose_path', path.closed_subpath ? 'open_path' : 'close_path');

        if (point) {
          const segType = $id('seg_type')
          if (unit) {
            point.x = convertUnit(point.x)
            point.y = convertUnit(point.y)
          }
          $id('path_node_x').value = point.x
          $id('path_node_y').value = point.y
          if (point.type) {
            segType.value = point.type
            segType.removeAttribute('disabled')
          } else {
            segType.value = 4
            segType.setAttribute('disabled', 'disabled')
          }
        }
        return
      }

      // update contextual tools here
      const panels = {
        g: [],
        a: [],
        rect: ['rx', 'width', 'height'],
        image: ['width', 'height'],
        circle: ['cx', 'cy', 'r'],
        ellipse: ['cx', 'cy', 'rx', 'ry'],
        line: ['x1', 'y1', 'x2', 'y2'],
        text: [],
        use: []
      }

      const { tagName } = elem

      let link = null
      if (tagName === 'a') {
        link = elem
        this.displayTool('g_panel')
        this.displayTool('a_panel')
      }
      if (elem.parentNode?.tagName === 'a' && elem.parentNode.children.length === 1) {
        this.displayTool('a_panel')
        link = elem.parentNode
      }

      this.toggleButton('tool_make_link', !this.hasLink(elem))
      if (link) {
        $id('link_url').value = this.editor.svgCanvas.getHref(link) ?? ''
      }

      // Elements without a width and height attribute
      const size = !isNode && ['g', 'a', 'use', 'path', 'polygon', 'polyline'].includes(tagName) &&
        this.editor.svgCanvas.getElementSize(elem)
      if (size) {
        for (const side of ['width', 'height']) {
          $id('selected_' + side).value = convertUnit(size[side], unit || 'px')
        }
        this.displayTool('size_panel')
      }
      if (size || ['rect', 'image'].includes(tagName)) this.displayTool('ratio_panel')

      if (panels[tagName]) {
        const curPanel = panels[tagName]
        this.displayTool(tagName + '_panel')

        curPanel.forEach(item => {
          let attrVal = elem.getAttribute(item)
          if (this.editor.configObj.curConfig.baseUnit !== 'px' && elem[item]) {
            const bv = elem[item].baseVal.value
            attrVal = convertUnit(bv)
          }
          $id(`${tagName}_${item}`).value = attrVal || 0
        })

        if (tagName === 'text') {
          this.displayTool('text_panel')
          $id('tool_italic').pressed = this.editor.svgCanvas.getItalic()
          $id('tool_bold').pressed = this.editor.svgCanvas.getBold()
          $id('tool_text_decoration_underline').pressed =
            this.editor.svgCanvas.hasTextDecoration('underline')
          $id('tool_text_decoration_linethrough').pressed =
            this.editor.svgCanvas.hasTextDecoration('line-through')
          $id('tool_text_decoration_overline').pressed =
            this.editor.svgCanvas.hasTextDecoration('overline')
          const fontFamily = getDrawnStyle(elem, 'font-family')
          // The browser reports `Serif` as `serif`
          const listedFont = Array.from($id('tool_font_family').$select.options)
            .find(({ value }) => value.toLowerCase() === fontFamily.toLowerCase())
          $id('tool_font_family').value = listedFont?.value ?? fontFamily
          $id('tool_text_anchor').setAttribute(
            'value',
            getDrawnStyle(elem, 'text-anchor')
          )
          $id('font_size').value = getDrawnStyle(elem, 'font-size')
          $id('tool_letter_spacing').value =
            Number.parseFloat(getDrawnStyle(elem, 'letter-spacing')) || 0
          $id('tool_word_spacing').value =
            Number.parseFloat(getDrawnStyle(elem, 'word-spacing')) || 0
          $id('tool_text_length').value = elem.getAttribute('textLength') ?? 0
          $id('tool_length_adjust').value =
            elem.getAttribute('lengthAdjust') ?? 'spacing'
          $id('text').value = this.editor.svgCanvas.getText()
          // text
        } else if (tagName === 'image') {
          const url = this.editor.svgCanvas.getHref(elem) ?? ''
          // The data of an embedded image is too long to edit
          $id('image_url').value = /^data:/i.test(url) ? '' : url
          if (this.editor.svgCanvas.getMode() === 'image') this.editor.svgCanvas.setImageURL(url)
          // image
        }
      }

      const canLabel = ['g', 'use', 'image', 'rect', 'circle', 'ellipse', 'line', 'path', 'polygon', 'polyline']
      if (!isNode && currentMode !== 'pathedit' && canLabel.includes(tagName)) {
        this.displayTool('container_panel')
        const label = $id('g_title')
        label.value = this.editor.svgCanvas.getTitle(elem)
        label.disabled = tagName === 'use'
      }
      menuItems.setAttribute(
        // A <use> referencing a local <symbol> is how imported SVG content
        // is represented, and is ungroupable just like a <g> (see
        // ungroupSelectedElement()); it shouldn't be locked out of the menu.
        (tagName === 'g' || tagName === 'use' ? 'en' : 'dis') + 'ablemenuitems',
        '#ungroup'
      )
      menuItems.setAttribute(
        (tagName === 'g' || !this.multiselected ? 'dis' : 'en') +
          'ablemenuitems',
        '#group'
      )

      // if (elem)
    } else if (this.multiselected) {
      // Check if all selected elements are 'text' nodes, if yes enable text panel
      const selElems = this.editor.svgCanvas.getSelectedElements()
      if (selElems.every(elem => elem.tagName === 'text')) {
        this.displayTool('text_panel')
      }

      this.displayTool('multiselected_panel')
      this.toggleButton('tool_make_link_multi', !selElems.some(this.hasLink))
      menuItems.setAttribute('enablemenuitems', '#group')
      menuItems.setAttribute('disablemenuitems', '#ungroup')
    } else {
      menuItems.setAttribute(
        'disablemenuitems',
        '#delete,#cut,#copy,#group,#ungroup,#move_front,#move_up,#move_down,#move_back'
      )
    }

    // update history buttons
    $id('tool_undo').disabled =
      this.editor.svgCanvas.undoMgr.getUndoStackSize() === 0
    $id('tool_redo').disabled =
      this.editor.svgCanvas.undoMgr.getRedoStackSize() === 0

    this.editor.svgCanvas.addedNew = false

    if ((elem && !isNode) || this.multiselected) {
      // update the selected elements' layer
      $id('selLayerNames').removeAttribute('disabled')
      $id('selLayerNames').value = currentLayerName
      $id('selLayerNames').setAttribute('value', currentLayerName)

      // Enable regular menu options
      const canCMenu = document.getElementById('se-cmenu_canvas')
      canCMenu.setAttribute(
        'enablemenuitems',
        '#delete,#cut,#copy,#move_front,#move_up,#move_down,#move_back'
      )
    } else {
      $id('selLayerNames').setAttribute('disabled', 'disabled')
    }
  }

  /**
   * @param {Event} [e] Not used.
   * @param {boolean} forSaving
   * @returns {void}
   */
  showSourceEditor (e, forSaving) {
    const $editorDialog = document.getElementById('se-svg-editor-dialog')
    if ($editorDialog.getAttribute('dialog') === 'open') return
    const origSource = this.editor.svgCanvas.getSvgString()
    $editorDialog.setAttribute('dialog', 'open')
    $editorDialog.setAttribute('value', origSource)
    $editorDialog.setAttribute('copysec', Boolean(forSaving))
    $editorDialog.setAttribute('applysec', !forSaving)
  }

  /**
   *
   * @returns {void}
   */
  clickWireframe () {
    $id('tool_wireframe').pressed = !$id('tool_wireframe').pressed
    this.editor.workarea.classList.toggle('wireframe')

    const wfRules = $id('wireframe_rules')
    if (!wfRules) {
      const fcRules = document.createElement('style')
      fcRules.setAttribute('id', 'wireframe_rules')
      document.getElementsByTagName('head')[0].appendChild(fcRules)
    } else {
      while (wfRules.firstChild) {
        wfRules.removeChild(wfRules.firstChild)
      }
    }
    this.editor.updateWireFrame()
  }

  /**
   *
   * @returns {void}
   */
  clickUndo () {
    const { undoMgr, textActions } = this.editor.svgCanvas
    const isTyping = this.editor.svgCanvas.getMode() === 'textedit'
    if (isTyping) textActions.recordEdit()
    if (undoMgr.getUndoStackSize() > 0) {
      undoMgr.undo()
      this.editor.layersPanel.populateLayers()
    }
    if (isTyping) textActions.clear()
  }

  /**
   *
   * @returns {void}
   */
  clickRedo () {
    const { undoMgr, textActions } = this.editor.svgCanvas
    const isTyping = this.editor.svgCanvas.getMode() === 'textedit'
    if (isTyping) textActions.recordEdit()
    if (undoMgr.getRedoStackSize() > 0) {
      undoMgr.redo()
      this.editor.layersPanel.populateLayers()
    }
    if (isTyping) textActions.clear()
  }

  /**
   * @type {module}
   */
  changeRectRadius (e) {
    // The field shows the radius in the unit of the rulers
    const { baseUnit } = this.editor.configObj.curConfig
    const canvas = this.editor.svgCanvas
    const value = String(e.target.value).trim()
    // This control sets a single length for both axes. A percentage
    // would resolve to two different radii on a non-square page.
    if (value.endsWith('%') || !isValidUnit('rx', value)) {
      this.updateContextPanel()
      return
    }
    const radius = isNaN(value)
      ? canvas.convertToNum('rx', value, canvas, this.selectedElement)
      : Number(value) * getTypeMap()[baseUnit]
    canvas.setRectRadius(radius)
  }

  /**
   * @type {module}
   */
  changeFontSize (e) {
    this.editor.svgCanvas.setFontSize(e.target.value)
  }

  /**
   * @type {module}
   */
  changeRotationAngle (e) {
    if (!this.selectedElement) return
    const { svgCanvas } = this.editor
    svgCanvas.setRotationAngle(e.target.value)
    TopPanel.updateReorient(svgCanvas.getRotationAngle(this.selectedElement))
  }

  /**
   * @param {PlainObject} e
   * @returns {void}
   */
  changeBlur (e) {
    this.editor.svgCanvas.setBlur(e.target.value / 10, true)
  }

  /**
   *
   * @returns {void}
   */
  clickGroup () {
    // group
    if (this.editor.multiselected) {
      this.editor.svgCanvas.groupSelectedElements()
      // ungroup
    } else if (this.editor.selectedElement) {
      this.editor.svgCanvas.ungroupSelectedElement()
    }
  }

  /**
   *
   * @returns {void}
   */
  clickClone () {
    this.editor.svgCanvas.cloneSelectedElements(20, 20)
  }

  /**
   * @param {PlainObject} evt
   * @returns {void}
   */
  clickAlignEle (evt) {
    this.editor.svgCanvas.alignSelectedElements(evt.detail.value, 'page')
  }

  /**
   * @param {string} pos indicate the alignment relative to top, bottom, middle etc..
   * @returns {void}
   */
  clickAlign (pos) {
    let value = $id('tool_align_relative').value
    if (value === '') {
      value = 'selected'
    }
    this.editor.svgCanvas.alignSelectedElements(pos, value)
  }

  /**
   *
   * @type {module}
   */
  attrChanger (e) {
    const attr = e.target.getAttribute('data-attr')
    let val = e.target.value
    // Shapes with a negative size are not drawn
    const valid = isValidUnit(attr, val, this.selectedElement) &&
      !(['width', 'height', 'r', 'rx', 'ry'].includes(attr) && Number.parseFloat(val) < 0)

    if (!valid) {
      e.target.value = this.selectedElement.getAttribute(attr)
      if (e.target.id.startsWith('selected_')) this.updateContextPanel()
      alert(this.editor.i18next.t('notification.invalidAttrValGiven'))
      return false
    }

    if (attr !== 'id' && attr !== 'class') {
      if (isNaN(val)) {
        val = this.editor.svgCanvas.convertToNum(attr, val)
      } else if (this.editor.configObj.curConfig.baseUnit !== 'px') {
        // Convert unitless value to one with given unit

        const unitData = getTypeMap()

        if (
          this.editor.selectedElement[attr] ||
          this.editor.svgCanvas.getMode() === 'pathedit' ||
          ['x', 'y', 'width', 'height'].includes(attr)
        ) {
          val *= unitData[this.editor.configObj.curConfig.baseUnit]
        }
      }
    }

    const keepsRatio = $id('tool_keep_ratio').pressed
    if (['width', 'height'].includes(attr) && (keepsRatio || e.target.id.startsWith('selected_'))) {
      this.changeSize(attr, Number(val), keepsRatio)
      return true
    }

    this.editor.svgCanvas.changeSelectedAttribute(attr, val)
    return true
  }

  /**
   * @param {"width"|"height"} side
   * @param {Float} value
   * @param {boolean} keepsRatio - Whether the other side changes along
   * @returns {void}
   */
  changeSize (side, value, keepsRatio) {
    const { svgCanvas } = this.editor
    const size = svgCanvas.getElementSize(this.selectedElement)
    if (!size) return
    const factor = value / size[side]
    const newLength = (name) => {
      if (name === side) return value
      return keepsRatio && Number.isFinite(factor) ? size[name] * factor : size[name]
    }
    // Show the real size again when the new one is not possible
    if (value <= 0 || !svgCanvas.setSelectedElementSize(newLength('width'), newLength('height'))) this.updateContextPanel()
  }

  /**
   * @returns {void}
   */
  clickKeepRatio () {
    $id('tool_keep_ratio').pressed = !$id('tool_keep_ratio').pressed
  }

  /**
   *
   * @returns {void}
   */
  convertToPath () {
    if (this.editor.selectedElement) {
      this.editor.svgCanvas.convertToPath()
    }
  }

  /**
   *
   * @returns {void}
   */
  reorientPath () {
    if (this.editor.selectedElement) {
      this.path.reorient()
    }
  }

  /**
   * Flip selected element(s) horizontally.
   * @returns {void}
   */
  clickFlipHorizontal () {
    if (this.editor.selectedElement || this.multiselected) {
      this.editor.svgCanvas.flipSelectedElements(-1, 1)
    }
  }

  /**
   * Flip selected element(s) vertically.
   * @returns {void}
   */
  clickFlipVertical () {
    if (this.editor.selectedElement || this.multiselected) {
      this.editor.svgCanvas.flipSelectedElements(1, -1)
    }
  }

  /**
   *
   * @returns {void} Resolves to `undefined`
   */
  makeHyperlink () {
    if (this.editor.selectedElement || this.multiselected) {
      const url = prompt(
        this.editor.i18next.t('notification.enterNewLinkURL'),
        'http://'
      )
      if (url) {
        this.editor.svgCanvas.makeHyperlink(url)
      }
    }
  }

  /**
   *
   * @returns {void}
   */
  linkControlPoints () {
    $id('tool_node_link').pressed = !$id('tool_node_link').pressed
    const linked = !!$id('tool_node_link').pressed
    this.path.linkControlPoints(linked)
  }

  /**
   *
   * @returns {void}
   */
  clonePathNode () {
    if (this.path.getNodePoint()) {
      this.path.clonePathNode()
    }
  }

  /**
   *
   * @returns {void}
   */
  deletePathNode () {
    if (this.path.getNodePoint()) {
      this.path.deletePathNode()
    }
  }

  /**
   *
   * @returns {void}
   */
  addSubPath () {
    const button = $id('tool_add_subpath')
    const sp = !button.pressed
    button.pressed = sp
    // button.toggleClass('push_button_pressed tool_button');
    this.path.addSubPath(sp)
  }

  /**
   *
   * @returns {void}
   */
  opencloseSubPath () {
    this.path.opencloseSubPath()
  }

  /**
   * Delete is a contextual tool that only appears in the ribbon if
   * an element has been selected.
   * @returns {void}
   */
  deleteSelected () {
    if (this.editor.selectedElement || this.editor.multiselected) {
      this.editor.svgCanvas.deleteSelectedElements()
    }
  }

  /**
   *
   * @returns {void}
   */
  moveToTopSelected () {
    if (this.editor.selectedElement) {
      this.editor.svgCanvas.moveToTopSelectedElement()
    }
  }

  /**
   *
   * @returns {void}
   */
  moveToBottomSelected () {
    if (this.editor.selectedElement) {
      this.editor.svgCanvas.moveToBottomSelectedElement()
    }
  }

  /**
   * Checks if there are currently selected text elements to avoid firing of bold,italic when no text selected
   * @returns {boolean}
   */
  get anyTextSelected () {
    const selected = this.editor.svgCanvas.getSelectedElements()
    return selected.filter(el => el.tagName === 'text').length > 0
  }

  /**
   *
   * @returns {false}
   */
  clickBold () {
    if (this.anyTextSelected) {
      this.editor.svgCanvas.setBold(!this.editor.svgCanvas.getBold())
      this.updateContextPanel()
      return false
    }
  }

  /**
   *
   * @returns {false}
   */
  clickItalic () {
    if (this.anyTextSelected) {
      this.editor.svgCanvas.setItalic(!this.editor.svgCanvas.getItalic())
      this.updateContextPanel()
      return false
    }
  }

  /**
   * Handles the click on the text decoration buttons
   *
   * @param value The text decoration value
   * @returns {boolean} false
   */
  clickTextDecoration (value) {
    if (this.editor.svgCanvas.hasTextDecoration(value)) {
      this.editor.svgCanvas.removeTextDecoration(value)
    } else {
      this.editor.svgCanvas.addTextDecoration(value)
    }
    this.updateContextPanel()
    return false
  }

  /**
   * Sets the text anchor value
   *
   * @returns {false}
   */
  clickTextAnchor (evt) {
    this.editor.svgCanvas.setTextAnchor(evt.detail.value)
    return false
  }

  /**
   * @type {module}
   */
  changeLetterSpacing (e) {
    this.editor.svgCanvas.setLetterSpacing(e.target.value)
  }

  /**
   * @type {module}
   */
  changeWordSpacing (e) {
    this.editor.svgCanvas.setWordSpacing(e.target.value)
  }

  /**
   * @type {module}
   */
  changeTextLength (e) {
    this.editor.svgCanvas.setTextLength(e.target.value)
  }

  /**
   * @type {module}
   */
  changeLengthAdjust (evt) {
    this.editor.svgCanvas.setLengthAdjust(evt.detail.value)
  }

  /**
   * Set a selected image's URL.
   * @function module:SVGthis.setImageURL
   * @param {string} url
   * @returns {void}
   */
  setImageURL (url) {
    const { editor } = this
    const { svgCanvas } = editor
    const image = svgCanvas.getSelectedElements()[0]
    if (image?.localName !== 'image') return
    if (!url) url = editor.defaultImageURL
    const request = Symbol('image embed')
    this.imageEmbeds.set(image, request)
    svgCanvas.setImageURL(url)
    $id('image_url').value = url

    if (url.startsWith('data:')) {
      this.hideTool('image_url')
      return
    }

    this.displayTool('image_url')
    const current = () => this.imageEmbeds.get(image) === request &&
      svgCanvas.getSvgContent().contains(image) && svgCanvas.getHref(image) === url
    svgCanvas.embedImage(url).then(() => {
      if (!current() || editor.selectedElement !== image || svgCanvas.getMode() !== 'image') return
      svgCanvas.setMode('select')
      svgCanvas.selectOnly([image], true)
    }, () => {
      // The selection may now be another shape. Leave the URL edit undoable.
      if (current()) seAlert(editor.i18next.t('tools.no_embed'))
    })
  }

  /**
   *
   */
  updateTitle (title) {
    if (title) this.editor.title = title
    const titleElement = $qa('#title_panel > p')[0]
    if (titleElement) titleElement.textContent = this.editor.title
  }

  /**
   * @param {boolean} editmode
   * @param {module:svgcanvas.SvgCanvas#event:selected} elems
   * @returns {void}
   */
  togglePathEditMode (editMode, elems) {
    if (editMode) {
      this.displayTool('path_node_panel')
    } else {
      this.hideTool('path_node_panel')
    }
    if (editMode) {
      // Change select icon
      $id('tool_path').pressed = false
      $id('tool_select').pressed = true
      $id('tool_select').setAttribute('src', 'select_node.svg')
      this.editor.multiselected = false
      if (elems.length) {
        this.editor.selectedElement = elems[0]
      }
    } else {
      setTimeout(() => {
        $id('tool_select').setAttribute('src', 'select.svg')
      }, 1000)
    }
  }

  /**
   * Wire optional controls to this editor without querying another editor's toolbar.
   * @param {HTMLElement} historyPanel
   * @returns {void}
   */
  initClipboardTools (historyPanel) {
    const { configObj, i18next, svgCanvas } = this.editor
    const addAction = (id, action, invoke) => {
      const label = i18next.t('tools.' + action)
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'svgedit-clipboard-tool'
      button.setAttribute('data-clipboard-action', id)
      button.setAttribute('aria-label', label)
      button.title = label
      button.disabled = true
      const icon = document.createElement('img')
      icon.alt = ''
      icon.src = `${configObj.curConfig.imgPath}/clipboard_${id}.svg`
      button.append(icon)
      button.addEventListener('click', async () => {
        if (button.disabled) return
        if (id === 'paste') this.clipboardPastePending = button.disabled = true
        try {
          await invoke()
        } catch {
          seAlert(i18next.t('notification.clipboardActionFailed', {
            defaultValue: 'The clipboard action could not be completed.'
          }))
        } finally {
          if (id === 'paste') {
            this.clipboardPastePending = false
            button.disabled = !svgCanvas.hasClipboardData()
          }
        }
      })
      historyPanel.append(button)
      return button
    }

    // Paste stays available after Cut clears the selection.
    this.clipboardTools = {
      cut: addAction('cut', 'cut', () => this.editor.cutSelected()),
      copy: addAction('copy', 'copy', () => this.editor.copySelected()),
      paste: addAction('paste', 'paste_in_place', () => svgCanvas.pasteElements('in_place'))
    }
  }

  /**
   * @type {module}
   */
  init () {
    // add Top panel
    const template = document.createElement('template')
    const { i18next } = this.editor
    template.innerHTML = topPanelHTML
    const panel = template.content.cloneNode(true)
    if (this.editor.configObj.curConfig.showClipboardButtons === true) {
      this.initClipboardTools(panel.querySelector('#history_panel'))
    }
    this.editor.$svgEditor.append(panel)
    // svg editor source dialoag added to DOM
    const newSeEditorDialog = document.createElement(
      'se-svg-source-editor-dialog'
    )
    newSeEditorDialog.setAttribute('id', 'se-svg-editor-dialog')
    this.editor.$container.append(newSeEditorDialog)
    this.updateTitle()
    newSeEditorDialog.init(i18next)
    $id('tool_link_url').setAttribute('title', i18next.t('tools.set_link_url'))
    // register action to top panel buttons
    $click($id('tool_source'), this.showSourceEditor.bind(this))
    $click($id('tool_wireframe'), this.clickWireframe.bind(this))
    $click($id('tool_undo'), this.clickUndo.bind(this))
    $click($id('tool_redo'), this.clickRedo.bind(this))
    $click($id('tool_clone'), this.clickClone.bind(this))
    $click($id('tool_clone_multi'), this.clickClone.bind(this))
    $click($id('tool_delete'), this.deleteSelected.bind(this))
    $click($id('tool_delete_multi'), this.deleteSelected.bind(this))
    $click($id('tool_move_top'), this.moveToTopSelected.bind(this))
    $click($id('tool_move_bottom'), this.moveToBottomSelected.bind(this))
    $click($id('tool_topath'), this.convertToPath.bind(this))
    $click($id('tool_make_link'), this.makeHyperlink.bind(this))
    $click($id('tool_make_link_multi'), this.makeHyperlink.bind(this))
    $click($id('tool_reorient'), this.reorientPath.bind(this))
    $click($id('tool_keep_ratio'), this.clickKeepRatio.bind(this))
    $click($id('tool_flip_h'), this.clickFlipHorizontal.bind(this))
    $click($id('tool_flip_v'), this.clickFlipVertical.bind(this))
    $click($id('tool_group_elements'), this.clickGroup.bind(this))
    $id('tool_position').addEventListener('change', evt =>
      this.clickAlignEle.bind(this)(evt)
    )
    $click($id('tool_align_left'), () => this.clickAlign.bind(this)('left'))
    $click($id('tool_align_right'), () => this.clickAlign.bind(this)('right'))
    $click($id('tool_align_center'), () => this.clickAlign.bind(this)('center'))
    $click($id('tool_align_top'), () => this.clickAlign.bind(this)('top'))
    $click($id('tool_align_bottom'), () => this.clickAlign.bind(this)('bottom'))
    $click($id('tool_align_middle'), () => this.clickAlign.bind(this)('middle'))
    $click($id('tool_align_distrib_horiz'), () =>
      this.clickAlign.bind(this)('distrib_horiz')
    )
    $click($id('tool_align_distrib_verti'), () =>
      this.clickAlign.bind(this)('distrib_verti')
    )
    $click($id('tool_node_clone'), this.clonePathNode.bind(this))
    $click($id('tool_node_delete'), this.deletePathNode.bind(this))
    $click($id('tool_openclose_path'), this.opencloseSubPath.bind(this))
    $click($id('tool_add_subpath'), this.addSubPath.bind(this))
    $click($id('tool_node_link'), this.linkControlPoints.bind(this))
    $id('angle').addEventListener('change', this.changeRotationAngle.bind(this))
    $id('blur').addEventListener('change', this.changeBlur.bind(this))
    $id('rect_rx').addEventListener('change', this.changeRectRadius.bind(this))
    $id('font_size').addEventListener('change', this.changeFontSize.bind(this))
    $click($id('tool_ungroup'), this.clickGroup.bind(this))
    $click($id('tool_bold'), this.clickBold.bind(this))
    $click($id('tool_italic'), this.clickItalic.bind(this))
    $click($id('tool_text_decoration_underline'), () =>
      this.clickTextDecoration.bind(this)('underline')
    )
    $click($id('tool_text_decoration_linethrough'), () =>
      this.clickTextDecoration.bind(this)('line-through')
    )
    $click($id('tool_text_decoration_overline'), () =>
      this.clickTextDecoration.bind(this)('overline')
    )
    $id('tool_text_anchor').addEventListener('change', evt =>
      this.clickTextAnchor.bind(this)(evt)
    )
    $id('tool_letter_spacing').addEventListener(
      'change',
      this.changeLetterSpacing.bind(this)
    )
    $id('tool_word_spacing').addEventListener(
      'change',
      this.changeWordSpacing.bind(this)
    )
    $id('tool_text_length').addEventListener(
      'change',
      this.changeTextLength.bind(this)
    )
    $id('tool_length_adjust').addEventListener('change', evt =>
      this.changeLengthAdjust.bind(this)(evt)
    )
    $click($id('tool_unlink_use'), this.clickGroup.bind(this))
    $id('image_url').addEventListener('change', evt => {
      this.setImageURL(evt.currentTarget.value)
    })

    // all top panel attributes
    ;[
      'elem_id',
      'elem_class',
      'circle_cx',
      'circle_cy',
      'circle_r',
      'ellipse_cx',
      'ellipse_cy',
      'ellipse_rx',
      'ellipse_ry',
      'selected_x',
      'selected_y',
      'selected_width',
      'selected_height',
      'rect_width',
      'rect_height',
      'line_x1',
      'line_x2',
      'line_y1',
      'line_y2',
      'image_width',
      'image_height',
      'path_node_x',
      'path_node_y'
    ].forEach(attrId =>
      $id(attrId).addEventListener('change', this.attrChanger.bind(this))
    )
  }
}

export default TopPanel
