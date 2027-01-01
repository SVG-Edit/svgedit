/**
 * Tools for drawing.
 * @module draw
 * @license MIT
 * @copyright 2011 Jeff Schiller
 */

import Layer from './layer.js'
import HistoryRecordingService from './historyrecording.js'

import { styleSheetMatcher } from './sanitize.js'
import { parseOpacity } from './units.js'
import { NS } from './namespaces.js'
import { getElement, getHref, resolveHrefId } from './utilities.js'
import { copyElem as utilCopyElem } from './copy-elem.js'
import { getParentsUntil } from '../common/util.js'
import { warn } from '../common/logger.js'
import { removeLabelReferences } from './label-references.js'

const visElems =
  'a,circle,ellipse,foreignObject,g,image,line,path,polygon,polyline,rect,svg,text,tspan,use'.split(
    ','
  )

// Groups only paint through their children. Don't descend into definitions.
const hasArtwork = el => el.localName === 'g'
  ? Array.from(el.children).some(hasArtwork)
  : el.localName === 'switch' || visElems.includes(el.localName)

// Collect targets before Merge All starts moving children and removing titles.
// Unlike local href fragments, ARIA references are lists of literal IDs.
const layerReferences = root => {
  const ids = new Set()
  for (const link of root.querySelectorAll('use, a')) {
    const href = getHref(link)
    if (!href || !/^[\t\n\r ]*#/.test(href)) continue
    // A link or <use> can match a literal ID or one resolved by the URL
    // parser. Keep both targets without rewriting the original reference.
    if (href.startsWith('#')) ids.add(href.slice(1))
    const fragment = new URL(href, 'https://example.invalid/').hash.slice(1)
    ids.add(fragment)
    if (!fragment.includes('%')) continue
    try {
      // A literal percent sign need not invalidate nearby UTF-8 escapes.
      ids.add(decodeURIComponent(fragment.replace(/%(?![\da-f]{2})/gi, '%25')))
    } catch {
      // Invalid UTF-8. The literal ID is already protected.
    }
  }
  for (const elem of [root, ...root.querySelectorAll('[aria-labelledby], [aria-describedby]')]) {
    for (const attr of ['aria-labelledby', 'aria-describedby']) {
      const tokens = elem.getAttribute(attr)?.match(/[^\t\n\r\f ]+/g)
      tokens?.forEach(id => ids.add(id))
    }
  }
  return { ids, styled: Boolean(root.querySelector('style')) }
}

// Flattening a transformed or styled layer would change its children. A
// styled destination would also apply its own paint to incoming artwork.
// Ignore the pointer-events bookkeeping that Layer adds to every group.
const needsGroup = (group, { ids, styled }) =>
  group.classList.length > 1 ||
  // A description would otherwise apply to the other layer's artwork too.
  group.querySelector(':scope > desc') !== null ||
  Array.from(group.style).some(name => name !== 'pointer-events') ||
  Array.from(group.attributes).some(attr => !['class', 'style', 'id'].includes(attr.name)) ||
  (group.id && (styled || ids.has(group.id))) ||
  Array.from(group.querySelectorAll(':scope > title[id]')).some(title => ids.has(title.id))

const keepAsGroup = (group, destination, history) => {
  const previous = { class: group.getAttribute('class'), style: group.getAttribute('style') }
  group.classList.remove(Layer.CLASS_NAME)
  if (!group.classList.length) group.removeAttribute('class')
  group.style.pointerEvents = 'inherit'
  destination.append(group)
  // Undo must restore the layer class before moving the group back to
  // the root, where layer discovery would otherwise treat it as an orphan.
  history.insertElement(group)
  history.changeElement(group, previous)
}

// A switch can paint between layers without being a layer itself. Moving
// the upper layer's children into the lower one would put them behind it.
const hasArtworkBetween = (lower, upper) => {
  for (let el = upper.previousElementSibling; el && el !== lower; el = el.previousElementSibling) {
    if (hasArtwork(el)) return true
  }
  return false
}

const RandomizeModes = {
  LET_DOCUMENT_DECIDE: 0,
  ALWAYS_RANDOMIZE: 1,
  NEVER_RANDOMIZE: 2
}
let randIds = RandomizeModes.LET_DOCUMENT_DECIDE
// Siblings dimmed while editing a group, per canvas.
const disabledByCanvas = new WeakMap()

/**
 * Get a HistoryRecordingService.
 * @param {module:history.HistoryRecordingService} [hrService] - if exists, return it instead of creating a new service.
 * @returns {module:history.HistoryRecordingService}
 */
const historyRecordingService = (hrService, canvas = svgCanvas) => {
  return hrService || new HistoryRecordingService(canvas.undoMgr)
}

/**
 * Find the layer name in a group element.
 * @param {Element} group The group element to search in.
 * @returns {string} The layer name or empty string.
 */
const findLayerNameInGroup = (group) => {
  const sel = group.querySelector(':scope > title')
  return sel ? sel.textContent : ''
}

/**
 * Checks if the given element's classList contains 'layer'.
 *
 * @param {Element} element - The given element
 * @returns {boolean} True if the classList contains 'layer', false otherwise
 */
const isLayerElement = (element) => {
  return element.classList.contains('layer')
}

/**
 * Given a set of names, return a new unique name.
 * @param {string[]} existingLayerNames - Existing layer names.
 * @returns {string} - The new name.
 */
const getNewLayerName = (existingLayerNames) => {
  let i = 1
  while (existingLayerNames.includes(`Layer ${i}`)) {
    i++
  }
  return `Layer ${i}`
}

/**
 * This class encapsulates the concept of a SVG-edit drawing.
 */
export class Drawing {
  /**
   * @param {SVGSVGElement} svgElem - The SVG DOM Element that this JS object
   *     encapsulates.  If the svgElem has a se:nonce attribute on it, then
   *     IDs will use the nonce as they are generated.
   * @param {string} [optIdPrefix=svg_] - The ID prefix to use.
   * @param {object} [canvas] Owner of the selection and group editing context
   * @throws {Error} If not initialized with an SVG element
   */
  constructor (svgElem, optIdPrefix, canvas) {
    this.canvas = canvas
    if (
      !svgElem ||
      !svgElem.tagName ||
      !svgElem.namespaceURI ||
      svgElem.tagName !== 'svg' ||
      svgElem.namespaceURI !== NS.SVG
    ) {
      throw new Error(
        'Error: svgedit.draw.Drawing instance initialized without a <svg> element'
      )
    }

    /**
     * The SVG DOM Element that represents this drawing.
     * @type {SVGSVGElement}
     */
    this.svgElem_ = svgElem
    // The same relative URL can refer to different images in two drawings.
    // Undo and Redo restore the drawing together with its embedded images.
    this.encodableImages = new Map()
    this.imageSources = new Map()

    /**
     * The latest object number used in this drawing.
     * @type {Integer}
     */
    this.obj_num = 0

    /**
     * The prefix to prepend to each element id in the drawing.
     * @type {string}
     */
    this.idPrefix = optIdPrefix || 'svg_'

    /**
     * The document's own ID for the root element, which has the ID svgcontent
     * in the editor. Empty unless a style rule may depend on it.
     * @type {string}
     */
    this.rootId = ''

    /**
     * An array of released element ids to immediately reuse.
     * @type {Integer[]}
     */
    this.releasedNums = []

    /**
     * The z-ordered array of Layer objects. Each layer has a name
     * and group element.
     * The first layer is the one at the bottom of the rendering.
     * @type {Layer[]}
     */
    this.all_layers = []

    /**
     * Map of all_layers by name.
     *
     * Note: Layers are ordered, but referenced externally by name; so, we need both container
     * types depending on which function is called (i.e. all_layers and layer_map).
     *
     * @type {PlainObject<string, Layer>}
     */
    this.layer_map = Object.create(null)
    this.layerLabels = new WeakMap()
    // Layer wrappers are rebuilt after undo. Keep locks on the actual groups
    // for the lifetime of this drawing, without writing them into the SVG.
    this.lockedLayers = new WeakSet()

    /**
     * The current layer being used.
     * @type {Layer}
     */
    this.current_layer = null

    /**
     * The nonce to use to uniquely identify elements across drawings.
     * @type {!string}
     */
    this.nonce_ = ''
    const n = this.svgElem_.getAttributeNS(NS.SE, 'nonce')
    // If already set in the DOM, use the nonce throughout the document
    // else, if randomizeIds(true) has been called, create and set the nonce.
    if (n && randIds !== RandomizeModes.NEVER_RANDOMIZE) {
      this.nonce_ = n
    } else if (randIds === RandomizeModes.ALWAYS_RANDOMIZE) {
      this.setNonce(Math.floor(Math.random() * 100001))
    }
  }

  /**
   * @param {string} id Element ID to retrieve
   * @returns {Element} SVG element within the root SVGSVGElement
   */
  getElem_ (id) {
    if (this.svgElem_.querySelector) {
      // querySelector lookup
      return this.svgElem_.querySelector(`#${id}`)
    }
    // jQuery lookup: twice as slow as xpath in FF
    return this.svgElem_.querySelector(`[id=${id}]`)
  }

  /**
   * @returns {SVGSVGElement}
   */
  getSvgElem () {
    return this.svgElem_
  }

  /**
   * @returns {string} The root ID to save, or an empty string to omit it
   */
  getOutputRootId () {
    // A shape may have taken the original ID while the editor used svgcontent.
    return this.rootId && this.svgElem_.getElementById(this.rootId) ? 'svgcontent' : this.rootId
  }

  /**
   * @returns {!(string|Integer)} The previously set nonce
   */
  getNonce () {
    return this.nonce_
  }

  /**
   * @param {!(string|Integer)} n The nonce to set
   * @returns {void}
   */
  setNonce (n) {
    this.svgElem_.setAttributeNS(NS.XMLNS, 'xmlns:se', NS.SE)
    this.svgElem_.setAttributeNS(NS.SE, 'se:nonce', n)
    this.nonce_ = n
  }

  /**
   * Clears any previously set nonce.
   * @returns {void}
   */
  clearNonce () {
    // We deliberately leave any se:nonce attributes alone,
    // we just don't use it to randomize ids.
    this.nonce_ = ''
  }

  /**
   * Returns the latest object id as a string.
   * @returns {string} The latest object Id.
   */
  getId () {
    return this.nonce_
      ? `${this.idPrefix}${this.nonce_}_${this.obj_num}`
      : this.idPrefix + this.obj_num
  }

  /**
   * Returns the next object Id as a string.
   * @returns {string} The next object Id to use.
   */
  getNextId () {
    const oldObjNum = this.obj_num
    let restoreOldObjNum = false

    // If there are any released numbers in the release stack,
    // use the last one instead of the next obj_num.
    // We need to temporarily use obj_num as that is what getId() depends on.
    if (this.releasedNums.length > 0) {
      this.obj_num = this.releasedNums.pop()
      restoreOldObjNum = true
    } else {
      // If we are not using a released id, then increment the obj_num.
      this.obj_num++
    }

    // Ensure the ID does not exist.
    let id = this.getId()
    while (this.getElem_(id)) {
      if (restoreOldObjNum) {
        this.obj_num = oldObjNum
        restoreOldObjNum = false
      }
      this.obj_num++
      id = this.getId()
    }
    // Restore the old object number if required.
    if (restoreOldObjNum) {
      this.obj_num = oldObjNum
    }
    return id
  }

  /**
   * Releases the object Id, letting it be used as the next id in getNextId().
   * This method DOES NOT remove any elements from the DOM, it is expected
   * that client code will do this.
   * @param {string} id - The id to release.
   * @returns {boolean} True if the id was valid to be released, false otherwise.
   */
  releaseId (id) {
    // confirm if this is a valid id for this Document, else return false
    const front = `${this.idPrefix}${this.nonce_ ? `${this.nonce_}_` : ''}`
    if (typeof id !== 'string' || !id.startsWith(front)) {
      return false
    }
    // extract the obj_num of this id
    const suffix = id.slice(front.length)
    if (!/^[0-9]+$/.test(suffix)) {
      return false
    }
    const num = Number.parseInt(suffix)

    // if we didn't get a positive number or we already released this number
    // then return false.
    if (
      typeof num !== 'number' ||
      num <= 0 ||
      this.releasedNums.includes(num)
    ) {
      return false
    }

    // push the released number into the released queue
    this.releasedNums.push(num)

    return true
  }

  /**
   * Returns the number of layers in the current drawing.
   * @returns {Integer} The number of layers in the current drawing.
   */
  getNumLayers () {
    return this.all_layers.length
  }

  /**
   * Check if layer with given name already exists.
   * @param {string} name - The layer name to check
   * @returns {boolean}
   */
  hasLayer (name) {
    return this.layer_map[name] !== undefined
  }

  /**
   * Returns the name of the ith layer. If the index is out of range, an empty string is returned.
   * @param {Integer} i - The zero-based index of the layer you are querying.
   * @returns {string} The name of the ith layer (or the empty string if none found)
   */
  getLayerName (i) {
    return i >= 0 && i < this.getNumLayers() ? this.all_layers[i].getName() : ''
  }

  /**
   * @returns {SVGGElement|null} The SVGGElement representing the current layer.
   */
  getCurrentLayer () {
    return this.current_layer ? this.current_layer.getGroup() : null
  }

  /**
   * Get a layer by name.
   * @param {string} name
   * @returns {SVGGElement} The SVGGElement representing the named layer or null.
   */
  getLayerByName (name) {
    const layer = this.layer_map[name]
    return layer ? layer.getGroup() : null
  }

  /**
   * Returns the name of the currently selected layer. If an error occurs, an empty string
   * is returned.
   * @returns {string} The name of the currently active layer (or the empty string if none found).
   */
  getCurrentLayerName () {
    return this.current_layer ? this.current_layer.getName() : ''
  }

  /**
   * Set the current layer's name.
   * @param {string} name - The new name.
   * @param {module:history.HistoryRecordingService} hrService - History recording service
   * @returns {string|null} The new name if changed; otherwise, null.
   */
  setCurrentLayerName (name, hrService) {
    // API callers can bypass the Layers panel's check for a name in use.
    if (this.hasLayer(name)) return null
    let finalName = null
    if (this.current_layer) {
      const oldName = this.current_layer.getName()
      finalName = this.current_layer.setName(name, hrService)
      if (finalName) {
        delete this.layer_map[oldName]
        this.layer_map[finalName] = this.current_layer
        this.layerLabels.set(this.current_layer.getGroup(), { title: finalName, name: finalName })
      }
    }
    return finalName
  }

  /**
   * Set the current layer's position.
   * @param {Integer} newpos - The zero-based index of the new position of the layer. Range should be 0 to layers-1
   * @returns {{title: SVGGElement, previousName: string}|null} If the name was changed, returns {title:SVGGElement, previousName:string}; otherwise null.
   */
  setCurrentLayerPosition (newpos) {
    const layerCount = this.getNumLayers()
    if (!this.current_layer || newpos < 0 || newpos >= layerCount) {
      return null
    }

    const oldpos = this.indexCurrentLayer()
    if (oldpos === -1 || oldpos === newpos) {
      return null
    }

    // if our new position is below us, we need to insert before the node after newpos
    const currentGroup = this.current_layer.getGroup()
    const oldNextSibling = currentGroup.nextSibling

    let refGroup = null
    if (newpos > oldpos) {
      if (newpos < layerCount - 1) {
        refGroup = this.all_layers[newpos + 1].getGroup()
      }
      // if our new position is above us, we need to insert before the node at newpos
    } else {
      refGroup = this.all_layers[newpos].getGroup()
    }
    this.svgElem_.insertBefore(currentGroup, refGroup) // Ok to replace with `refGroup.before(currentGroup);`?

    this.identifyLayers()
    this.setCurrentLayer(this.getLayerName(newpos))

    return {
      currentGroup,
      oldNextSibling
    }
  }

  /**
   * Check the target before switching to a layer from its row menu.
   * @param {string} [name]
   * @returns {SVGGElement|null} The group below, if merging is safe.
   */
  getMergeTarget (name) {
    const layer = name === undefined ? this.current_layer : this.layer_map[name]
    const lower = this.all_layers[this.all_layers.indexOf(layer) - 1]?.getGroup()
    if (!lower || this.lockedLayers.has(lower) || hasArtworkBetween(lower, layer.getGroup())) return null
    return lower
  }

  /**
   * @param {module:history.HistoryRecordingService} hrService
   * @param {{ids: Set<string>, styled: boolean}} [references] Targets shared by a Merge All operation.
   * @returns {boolean} Whether any layers were merged.
   */
  mergeLayer (hrService, references = layerReferences(this.svgElem_)) {
    const currentGroup = this.current_layer.getGroup()
    const prevGroup = this.getMergeTarget()
    if (!prevGroup) return false

    this.#endPathEdit()
    hrService.startBatchCommand('Merge Layer')

    const index = this.indexCurrentLayer()
    let destination = prevGroup
    if (needsGroup(prevGroup, references)) {
      const name = this.all_layers[index - 1].getName()
      // History rebuilds the layer list after each root change. Record the
      // removal before creating the wrapper, or Redo sees two layers with
      // the same title and gives the replacement a permanent suffix.
      hrService.removeElement(prevGroup, prevGroup.nextSibling, this.svgElem_)
      const layer = new Layer(name, prevGroup, this.svgElem_)
      destination = layer.getGroup()
      hrService.insertElement(destination)
      keepAsGroup(prevGroup, destination, hrService)
      this.all_layers[index - 1] = this.layer_map[name] = layer
    }
    hrService.removeElement(currentGroup, currentGroup.nextSibling, this.svgElem_)
    if (needsGroup(currentGroup, references)) {
      keepAsGroup(currentGroup, destination, hrService)
    } else {
      while (currentGroup.firstChild) {
        const child = currentGroup.firstChild
        const oldNextSibling = child.nextSibling
        if (child.localName === 'title') {
          hrService.removeElement(child, oldNextSibling, currentGroup)
          child.remove()
        } else {
          destination.append(child)
          hrService.moveElement(child, oldNextSibling, currentGroup)
        }
      }
      this.current_layer.removeGroup()
    }
    // Remove the current layer and set the previous layer as the new current layer
    if (index > 0) {
      const name = this.current_layer.getName()
      this.current_layer = this.all_layers[index - 1]
      this.current_layer.activate()
      this.all_layers.splice(index, 1)
      delete this.layer_map[name]
    }

    hrService.endBatchCommand()
    return true
  }

  /**
   * @param {module:history.HistoryRecordingService} hrService
   * @returns {boolean} Whether any layers were merged.
   */
  mergeAllLayers (hrService) {
    if (this.all_layers.length < 2 || this.all_layers.some(item => this.lockedLayers.has(item.getGroup()))) return false
    // Check every gap before starting. A blocked merge would leave the
    // loop below retrying the same pair after a partial merge.
    for (let i = 1; i < this.all_layers.length; i++) {
      if (hasArtworkBetween(this.all_layers[i - 1].getGroup(), this.all_layers[i].getGroup())) return false
    }
    this.#endPathEdit()
    // Set the current layer to the last layer.
    this.current_layer = this.all_layers[this.all_layers.length - 1]

    const references = layerReferences(this.svgElem_)
    hrService.startBatchCommand('Merge all Layers')
    while (this.all_layers.length > 1) {
      this.mergeLayer(hrService, references)
    }
    hrService.endBatchCommand()
    return true
  }

  // Editing nodes or adding a sub-path leaves the ordinary selection empty.
  // End the edit before the old layer is locked, copied or removed.
  #endPathEdit () {
    this.canvas?.pathActions?.leaveLayer(this.canvas, this.getCurrentLayer())
  }

  isLayerLocked (name) {
    return this.lockedLayers.has(this.getLayerByName(name))
  }

  isInLockedLayer (element) {
    for (let node = element; node && node !== this.svgElem_; node = node.parentElement) {
      if (this.lockedLayers.has(node)) return true
    }
    return false
  }

  setLayerLocked (name, locked) {
    const layer = this.layer_map[name]
    if (!layer) return false
    if (!locked) return this.lockedLayers.delete(layer.getGroup())
    if (layer === this.current_layer) {
      const others = this.all_layers.filter(item =>
        item !== layer && !this.lockedLayers.has(item.getGroup()))
      const next = others.find(item => item.isVisible()) || others[0]
      if (!next || !this.setCurrentLayer(next.getName())) return false
    }
    const canvas = this.canvas
    const group = layer.getGroup()
    if (canvas) {
      const editing = canvas.getCurrentGroup()
      const selected = canvas.getSelectedElements().some(el => el && group.contains(el))
      if (selected && canvas.getMode() === 'textedit') canvas.textActions.clear()
      if (editing && group.contains(editing)) canvas.leaveContext()
      if (selected) canvas.clearSelection()
    }
    layer.deactivate()
    this.lockedLayers.add(group)
    return true
  }

  /**
   * Sets the current layer. If the name is not a valid layer name, then this
   * function returns `false`. Otherwise it returns `true`. This is not an
   * undo-able action.
   * @param {string} name - The name of the layer you want to switch to.
   * @returns {boolean} `true` if the current layer was switched, otherwise `false`
   */
  setCurrentLayer (name) {
    const layer = this.layer_map[name]
    if (layer && !this.isLayerLocked(name)) {
      if (layer !== this.current_layer) this.#endPathEdit()
      if (this.current_layer) {
        this.current_layer.deactivate()
      }
      this.current_layer = layer
      this.current_layer.activate()
      return true
    }
    return false
  }

  /**
   * Sets the current layer. If the name is not a valid layer name, then this
   * function returns `false`. Otherwise it returns `true`. This is not an
   * undo-able action.
   * @param {string} name - The name of the layer you want to switch to.
   * @returns {boolean} `true` if the current layer was switched, otherwise `false`
   */
  indexCurrentLayer () {
    return this.all_layers.indexOf(this.current_layer)
  }

  /**
   * Deletes the current layer from the drawing and then clears the selection.
   * This function then calls the 'changed' handler.  This is an undoable action.
   * @todo Does this actually call the 'changed' handler?
   * @returns {SVGGElement} The SVGGElement of the layer removed or null.
   */
  deleteCurrentLayer () {
    if (this.current_layer && this.all_layers.some(item =>
      item !== this.current_layer && !this.lockedLayers.has(item.getGroup()))) {
      this.#endPathEdit()
      const oldLayerGroup = this.current_layer.removeGroup()
      this.identifyLayers()
      return oldLayerGroup
    }
    return null
  }

  /**
   * Updates layer system and sets the current layer to the
   * top-most layer (last `<g>` child of this drawing).
   * @returns {void}
   */
  identifyLayers () {
    this.all_layers = []
    this.layer_map = Object.create(null)
    const numchildren = this.svgElem_.childNodes.length
    // loop through all children of SVG element
    const orphans = []
    // Reserve the file's own titles first. A generated label for a repeated
    // title must not take the name of a later group (e.g. "Art (2)").
    const titles = new Map()
    for (const child of this.svgElem_.children) {
      if (child.tagName === 'g' && isLayerElement(child)) {
        titles.set(child, findLayerNameInGroup(child))
      }
    }
    const reserved = new Set(titles.values())
    // Reordering rebuilds the Layer objects but keeps their SVG groups.
    // Reserve a surviving group's label before assigning any new ones.
    const labels = new Map()
    const claimed = new Set()
    for (const [group, title] of titles) {
      const prior = this.layerLabels.get(group)
      if (prior?.title !== title || claimed.has(prior.name)) continue
      if (prior.name !== title && reserved.has(prior.name)) continue
      labels.set(group, prior.name)
      claimed.add(prior.name)
    }
    let nextUntitled = 1
    const nextSuffix = new Map()
    let layer = null
    let childgroups = false
    for (let i = 0; i < numchildren; ++i) {
      const child = this.svgElem_.childNodes.item(i)
      // for each g, find its layer name
      if (child?.nodeType === 1) {
        if (child.tagName === 'g') {
          childgroups = true
          if (titles.has(child)) {
            const title = titles.get(child)
            let name = labels.get(child) ?? title
            // A shape's tooltip is not the name of its layer. Give unnamed
            // groups a label without adding a title to the saved drawing.
            if (!name) {
              do {
                name = `Layer ${nextUntitled++}`
              } while (reserved.has(name) || claimed.has(name))
            } else if (!labels.has(child) && claimed.has(name)) {
              let suffix = nextSuffix.get(title) || 2
              do {
                name = `${title} (${suffix++})`
              } while (reserved.has(name) || claimed.has(name))
              nextSuffix.set(title, suffix)
            }
            claimed.add(name)
            this.layerLabels.set(child, { title, name })
            // Layer names are lookup keys. Leave the original SVG titles intact.
            layer = new Layer(name, child)
            this.all_layers.push(layer)
            this.layer_map[name] = layer
          } else {
            // if group did not have a name, it is an orphan
            orphans.push(child)
          }
        } else if (visElems.includes(child.nodeName)) {
          // Child is "visible" (i.e. not a <title> or <defs> element), so it is an orphan
          orphans.push(child)
        }
      }
    }

    // If orphans or no layers found, create a new layer and add all the orphans to it
    if (orphans.length > 0 || !childgroups) {
      const name = getNewLayerName(Object.keys(this.layer_map))
      layer = new Layer(name, null, this.svgElem_)
      layer.appendChildren(orphans)
      this.all_layers.push(layer)
      this.layer_map[name] = layer
    } else {
      if (this.lockedLayers.has(layer.getGroup())) {
        // Undo can remove the only unlocked layer. Always leave one editable.
        const editable = this.all_layers.slice().reverse().find(item => !this.lockedLayers.has(item.getGroup()))
        if (editable) layer = editable
        else this.lockedLayers.delete(layer.getGroup())
      }
      layer.activate()
    }
    this.current_layer = layer
  }

  /**
   * Creates a new top-level layer in the drawing with the given name and
   * makes it the current layer.
   * @param {string} name - The given name. If the layer name exists, a new name will be generated.
   * @param {module:history.HistoryRecordingService} hrService - History recording service
   * @returns {SVGGElement} The SVGGElement of the new layer, which is
   *     also the current layer of this drawing.
   */
  createLayer (name, hrService) {
    if (this.current_layer) {
      this.#endPathEdit()
      this.current_layer.deactivate()
    }
    // Check for duplicate name.
    if (
      name === undefined ||
      name === null ||
      name === '' ||
      this.layer_map[name]
    ) {
      name = getNewLayerName(Object.keys(this.layer_map))
    }

    // Crate new layer and add to DOM as last layer
    const layer = new Layer(name, null, this.svgElem_)
    // Like to assume hrService exists, but this is backwards compatible with old version of createLayer.
    if (hrService) {
      hrService.startBatchCommand('Create Layer')
      hrService.insertElement(layer.getGroup())
      hrService.endBatchCommand()
    }

    this.all_layers.push(layer)
    this.layer_map[name] = layer
    this.current_layer = layer
    return layer.getGroup()
  }

  /**
   * Creates a copy of the current layer with the given name and makes it the current layer.
   * @param {string} name - The given name. If the layer name exists, a new name will be generated.
   * @param {module:history.HistoryRecordingService} hrService - History recording service
   * @returns {SVGGElement} The SVGGElement of the new layer, which is
   *     also the current layer of this drawing.
   */
  cloneLayer (name, hrService) {
    if (!this.current_layer) {
      return null
    }
    this.#endPathEdit()
    this.current_layer.deactivate()
    // Check for duplicate name.
    if (
      name === undefined ||
      name === null ||
      name === '' ||
      this.layer_map[name]
    ) {
      name = getNewLayerName(Object.keys(this.layer_map))
    }

    // Copy the group with its children so layer transforms, paint and local references stay together.
    const currentGroup = this.current_layer.getGroup()
    const group = this.copyElem(currentGroup)
    const layer = new Layer(name, group, undefined, { preservePointerEvents: true })
    if (!layer.getTitleElement()) {
      group.prepend(group.ownerDocument.createElementNS(NS.SVG, 'title'))
    }
    layer.setName(name)
    currentGroup.after(group)
    layer.activate()

    if (hrService) {
      hrService.startBatchCommand('Duplicate Layer')
      hrService.insertElement(group)
      hrService.endBatchCommand()
    }

    // Update layer containers and current_layer.
    const index = this.indexCurrentLayer()
    if (index >= 0) {
      this.all_layers.splice(index + 1, 0, layer)
    } else {
      this.all_layers.push(layer)
    }
    this.layer_map[name] = layer
    this.current_layer = layer
    return group
  }

  /**
   * Returns whether the layer is visible.  If the layer name is not valid,
   * then this function returns `false`.
   * @param {string} layerName - The name of the layer which you want to query.
   * @returns {boolean} The visibility state of the layer, or `false` if the layer name was invalid.
   */
  getLayerVisibility (layerName) {
    const layer = this.layer_map[layerName]
    return layer ? layer.isVisible() : false
  }

  /**
   * Sets the visibility of the layer. If the layer name is not valid, this
   * function returns `null`, otherwise it returns the `SVGElement` representing
   * the layer. This is an undo-able action.
   * @param {string} layerName - The name of the layer to change the visibility
   * @param {boolean} bVisible - Whether the layer should be visible
   * @returns {?SVGGElement} The SVGGElement representing the layer if the
   *   `layerName` was valid, otherwise `null`.
   */
  setLayerVisibility (layerName, bVisible) {
    if (typeof bVisible !== 'boolean') {
      return null
    }
    const layer = this.layer_map[layerName]
    if (!layer) {
      return null
    }
    layer.setVisible(bVisible)
    return layer.getGroup()
  }

  /**
   * Returns the opacity of the given layer.  If the input name is not a layer, `null` is returned.
   * @param {string} layerName - name of the layer on which to get the opacity
   * @returns {?Float} The opacity value of the given layer.  This will be a value between 0.0 and 1.0, or `null`
   * if `layerName` is not a valid layer
   */
  getLayerOpacity (layerName) {
    const layer = this.layer_map[layerName]
    if (!layer) {
      return null
    }
    return layer.getOpacity()
  }

  /**
   * Sets the opacity of the given layer.  If the input name is not a layer,
   * nothing happens. If opacity is not a value between 0.0 and 1.0, then
   * nothing happens.
   * NOTE: this function exists solely to apply a highlighting/de-emphasis
   * effect to a layer. When it is possible for a user to affect the opacity
   * of a layer, we will need to allow this function to produce an undo-able
   * action.
   * @param {string} layerName - Name of the layer on which to set the opacity
   * @param {Float} opacity - A float value in the range 0.0-1.0
   * @returns {void}
   */
  setLayerOpacity (layerName, opacity) {
    if (typeof opacity !== 'number' || opacity < 0.0 || opacity > 1.0) {
      return
    }
    const layer = this.layer_map[layerName]
    if (layer) {
      layer.setOpacity(opacity)
      // Group editing temporarily dims sibling layers. Restore the new value
      // on exit (and export), rather than the one captured on entry.
      const group = layer.getGroup()
      if (disabledByCanvas.get(this.canvas)?.includes(group)) {
        dimForContext(group, this.canvas.getDataStorage())
      }
    }
  }

  /**
   * Create a clone of an element, updating its ID and its children's IDs when needed.
   * @param {Element} el - DOM element to clone
   * @returns {Element}
   */
  copyElem (el) {
    const getNextIdClosure = () => this.getNextId()
    return utilCopyElem(el, getNextIdClosure)
  }
}

/**
 * Called to ensure that drawings will or will not have randomized ids.
 * The currentDrawing will have its nonce set if it doesn't already.
 * @function module:draw.randomizeIds
 * @param {boolean} enableRandomization - flag indicating if documents should have randomized ids
 * @param {draw.Drawing} currentDrawing
 * @returns {void}
 */
export const randomizeIds = (enableRandomization, currentDrawing) => {
  randIds =
    enableRandomization === false
      ? RandomizeModes.NEVER_RANDOMIZE
      : RandomizeModes.ALWAYS_RANDOMIZE

  if (
    randIds === RandomizeModes.ALWAYS_RANDOMIZE &&
    !currentDrawing.getNonce()
  ) {
    currentDrawing.setNonce(Math.floor(Math.random() * 100001))
  } else if (
    randIds === RandomizeModes.NEVER_RANDOMIZE &&
    currentDrawing.getNonce()
  ) {
    currentDrawing.clearNonce()
  }
}

// Layer API Functions

/**
 * Group: Layers.
 */

/**
 * @see {@link https://api.jquery.com/jQuery.data/}
 * @name external:jQuery.data
 */

/**
 * @interface module:draw.DrawCanvasInit
 * @property {module:path.pathActions} pathActions
 * @property {module:history.UndoManager} undoMgr
 */
/**
 * @function module:draw.DrawCanvasInit#getCurrentGroup
 * @returns {Element}
 */
/**
 * @function module:draw.DrawCanvasInit#setCurrentGroup
 * @param {Element} cg
 * @returns {void}
 */
/**
 * @function module:draw.DrawCanvasInit#getSelectedElements
 * @returns {Element[]} the array with selected DOM elements
 */
/**
 * @function module:draw.DrawCanvasInit#getSvgContent
 * @returns {SVGSVGElement}
 */
/**
 * @function module:draw.DrawCanvasInit#getCurrentDrawing
 * @returns {module:draw.Drawing}
 */
/**
 * @function module:draw.DrawCanvasInit#clearSelection
 * @param {boolean} [noCall] - When `true`, does not call the "selected" handler
 * @returns {void}
 */
/**
 * Run the callback function associated with the given event.
 * @function module:draw.DrawCanvasInit#call
 * @param {"changed"|"contextset"} ev - String with the event name
 * @param {module:svgcanvas.SvgCanvas#event:changed|module:svgcanvas.SvgCanvas#event:contextset} arg - Argument to pass through to the callback
 * function. If the event is "changed", a (single-item) array of `Element`s is
 * passed. If the event is "contextset", the arg is `null` or `Element`.
 * @returns {void}
 */
/**
 * @function module:draw.DrawCanvasInit#addCommandToHistory
 * @param {Command} cmd
 * @returns {void}
 */
/**
 * @function module:draw.DrawCanvasInit#changeSvgContent
 * @returns {void}
 */

let svgCanvas
/**
 * @function module:draw.init
 * @param {module:draw.DrawCanvasInit} canvas
 * @returns {void}
 */
export const init = canvas => {
  svgCanvas = canvas
}

/**
 * Updates layer system.
 * @function module:draw.identifyLayers
 * @returns {void}
 */
export const identifyLayers = (canvas = svgCanvas) => {
  leaveContext(canvas)
  canvas.getCurrentDrawing().identifyLayers()
}

/**
 * get current index
 * @function module:draw.identifyLayers
 * @returns {void}
 */
export const indexCurrentLayer = (canvas = svgCanvas) => {
  return canvas.getCurrentDrawing().indexCurrentLayer()
}

/**
 * Creates a new top-level layer in the drawing with the given name, sets the current layer
 * to it, and then clears the selection. This function then calls the 'changed' handler.
 * This is an undoable action.
 * @function module:draw.createLayer
 * @param {string} name - The given name
 * @param {module:history.HistoryRecordingService} hrService
 * @fires module:svgcanvas.SvgCanvas#event:changed
 * @returns {void}
 */
export const createLayer = (name, hrService, canvas = svgCanvas) => {
  const newLayer = canvas
    .getCurrentDrawing()
    .createLayer(name, historyRecordingService(hrService, canvas))
  canvas.clearSelection(false, canvas)
  leaveContext(canvas)
  canvas.call('changed', [newLayer])
}

/**
 * Creates a new top-level layer in the drawing with the given name, copies all the current layer's contents
 * to it, and then clears the selection. This function then calls the 'changed' handler.
 * This is an undoable action.
 * @function module:draw.cloneLayer
 * @param {string} name - The given name. If the layer name exists, a new name will be generated.
 * @param {module:history.HistoryRecordingService} hrService - History recording service
 * @fires module:svgcanvas.SvgCanvas#event:changed
 * @returns {void}
 */
export const cloneLayer = (name, hrService, canvas = svgCanvas) => {
  // Undim the shapes around an edited group first, or the copies keep the dimming.
  leaveContext(canvas)
  // Clone the current layer and make the cloned layer the new current layer
  const newLayer = canvas
    .getCurrentDrawing()
    .cloneLayer(name, historyRecordingService(hrService, canvas))
  if (!newLayer) {
    warn('cloneLayer: no layer returned', null, 'draw')
    return
  }

  canvas.clearSelection(false, canvas)
  canvas.call('changed', [newLayer])
}

/**
 * Deletes the current layer from the drawing and then clears the selection. This function
 * then calls the 'changed' handler. This is an undoable action.
 * @function module:draw.deleteCurrentLayer
 * @fires module:svgcanvas.SvgCanvas#event:changed
 * @returns {boolean} `true` if an old layer group was found to delete
 */
export const deleteCurrentLayer = (canvas = svgCanvas) => {
  const { BatchCommand, RemoveElementCommand } = canvas.history
  const currentLayer = canvas.getCurrentDrawing().getCurrentLayer()
  if (!currentLayer) {
    warn('deleteCurrentLayer: no current layer', null, 'draw')
    return false
  }
  const { nextSibling } = currentLayer
  const parent = currentLayer.parentNode
  const removedLayer = canvas.getCurrentDrawing().deleteCurrentLayer()
  if (removedLayer && parent) {
    const batchCmd = new BatchCommand('Delete Layer')
    // store in our Undo History
    batchCmd.addSubCommand(
      new RemoveElementCommand(removedLayer, nextSibling, parent)
    )
    removeLabelReferences(canvas.getSvgContent(), [removedLayer], batchCmd)
    canvas.addCommandToHistory(batchCmd)
    canvas.clearSelection(false, canvas)
    try {
      leaveContext(canvas)
    } finally {
      // The layer is gone, so report it even if a contextset listener throws.
      canvas.call('changed', [parent])
    }
    return true
  }
  return false
}

/**
 * Sets the current layer. If the name is not a valid layer name, then this function returns
 * false. Otherwise it returns true. This is not an undo-able action.
 * @function module:draw.setCurrentLayer
 * @param {string} name - The name of the layer you want to switch to.
 * @returns {boolean} true if the current layer was switched, otherwise false
 */
export const setCurrentLayer = (name, canvas = svgCanvas) => {
  const drawing = canvas.getCurrentDrawing()
  if (!drawing.setCurrentLayer(name)) return false

  const group = canvas.getCurrentGroup()
  if (group && !drawing.getCurrentLayer().contains(group)) {
    leaveContext(canvas)
  } else {
    canvas.clearSelection(false, canvas)
  }
  return true
}

/**
 * Renames the current layer. If the layer name is not valid (i.e. unique), then this function
 * does nothing and returns `false`, otherwise it returns `true`. This is an undo-able action.
 * @function module:draw.renameCurrentLayer
 * @param {string} newName - the new name you want to give the current layer. This name must
 * be unique among all layer names.
 * @fires module:svgcanvas.SvgCanvas#event:changed
 * @returns {boolean} Whether the rename succeeded
 */
export const renameCurrentLayer = (newName, canvas = svgCanvas) => {
  const drawing = canvas.getCurrentDrawing()
  const layer = drawing.getCurrentLayer()
  if (layer) {
    const result = drawing.setCurrentLayerName(
      newName,
      historyRecordingService(undefined, canvas)
    )
    if (result) {
      canvas.call('changed', [layer])
      return true
    }
  }
  return false
}

/**
 * Changes the position of the current layer to the new value. If the new index is not valid,
 * this function does nothing and returns false, otherwise it returns true. This is an
 * undo-able action.
 * @function module:draw.setCurrentLayerPosition
 * @param {Integer} newPos - The zero-based index of the new position of the layer. This should be between
 * 0 and (number of layers - 1)
 * @returns {boolean} `true` if the current layer position was changed, `false` otherwise.
 */
export const setCurrentLayerPosition = (newPos, canvas = svgCanvas) => {
  const { MoveElementCommand } = canvas.history
  const drawing = canvas.getCurrentDrawing()
  const result = drawing.setCurrentLayerPosition(newPos)
  if (result) {
    canvas.addCommandToHistory(
      new MoveElementCommand(
        result.currentGroup,
        result.oldNextSibling,
        canvas.getSvgContent()
      )
    )
    return true
  }
  return false
}

/**
 * Sets the visibility of the layer. If the layer name is not valid, this function return
 * `false`, otherwise it returns `true`. This is an undo-able action.
 * @function module:draw.setLayerVisibility
 * @param {string} layerName - The name of the layer to change the visibility
 * @param {boolean} bVisible - Whether the layer should be visible
 * @returns {boolean} true if the layer's visibility was set, false otherwise
 */
export const setLayerVisibility = (layerName, bVisible, canvas = svgCanvas) => {
  const { ChangeElementCommand } = canvas.history
  const drawing = canvas.getCurrentDrawing()
  const layerGroup = drawing.getLayerByName(layerName)
  if (!layerGroup) {
    warn('setLayerVisibility: layer not found', layerName, 'draw')
    return false
  }
  const oldDisplay = canvas.history.getLayerDisplay(layerGroup)
  const layer = drawing.setLayerVisibility(layerName, bVisible)
  if (!layer) {
    return false
  }
  canvas.addCommandToHistory(
    new ChangeElementCommand(layer, oldDisplay, 'Layer Visibility')
  )

  if (layer === drawing.getCurrentLayer()) {
    canvas.clearSelection(false, canvas)
    if (canvas === svgCanvas) {
      canvas.pathActions.clear()
    }
  }
  // call('changed', [selected]);
  return true
}

// Resolve links before moving any children. A title, description or
// formatting whitespace does not make a selected link incomplete.
export const selectionRoots = (elements, canvas) => {
  const selected = new Set(elements)
  const context = canvas.getCurrentGroup()
  const covered = node => {
    if (selected.has(node)) return true
    if (!node.matches('g, a')) return false
    const artwork = [...node.children].filter(child => !child.matches('title,desc,metadata,style,defs'))
    return artwork.length > 0 && artwork.every(covered)
  }

  const links = new Map()
  const roots = new Set()
  for (const element of elements) {
    const link = element.closest('a')
    if (link && !links.has(link)) {
      links.set(link, !(context && link.contains(context)) && covered(link))
    }
    roots.add(links.get(link) ? link : element)
  }
  return [...roots]
}

// Decide which links can move intact before removing any children.
// The editor uses the same decision before asking for confirmation.
const layerMove = (layerName, canvas) => {
  const drawing = canvas.getCurrentDrawing()
  const layer = drawing.getLayerByName(layerName)
  if (!layer || drawing.isLayerLocked?.(layerName)) return null

  const elements = canvas.getSelectedElements().filter(Boolean)
  if (elements.some(el => drawing.isInLockedLayer?.(el))) return null
  const roots = new Set()
  // The selection is front to back. Append in paint order.
  for (const root of selectionRoots(elements, canvas).reverse()) {
    if (root.parentNode && root.parentNode !== layer) roots.add(root)
  }
  if (!roots.size) return null

  // Map each source parent into the destination before changing the DOM.
  // A collapsed destination cannot represent the original positions.
  const offsets = new Map()
  if (layer.getScreenCTM) {
    // Firefox can return the identity screen matrix for a collapsed layer.
    const css = getComputedStyle(layer).transform
    const collapsed = m => m.a * m.d === m.b * m.c
    if (css && css !== 'none' && collapsed(new DOMMatrix(css))) return null
    const target = layer.getScreenCTM()
    if (!target || collapsed(target)) return null
    const inverse = target.inverse()
    for (const elem of roots) {
      const parent = elem.parentNode
      if (offsets.has(parent)) continue
      const source = parent.getScreenCTM()
      if (!source) return null
      const { a, b, c, d, e, f } = inverse.multiply(source)
      const values = [a, b, c, d, e, f]
      if (!values.every(Number.isFinite)) return null
      const same = Math.abs(a - 1) + Math.abs(b) + Math.abs(c) +
        Math.abs(d - 1) + Math.abs(e) + Math.abs(f) < 1e-9
      offsets.set(parent, same ? '' : `matrix(${values.join(' ')})`)
    }
  }
  return { layer, roots, offsets }
}

export const canMoveSelectedToLayer = (layerName, canvas = svgCanvas) => Boolean(layerMove(layerName, canvas))

/**
 * Moves the selected artwork to another layer in one undo step.
 * @param {string} layerName - Destination layer
 * @param {module:draw.DrawCanvasInit} canvas - Canvas that owns the selection
 * @returns {boolean} Whether any artwork moved
 */
export const moveSelectedToLayer = (layerName, canvas = svgCanvas) => {
  const move = layerMove(layerName, canvas)
  if (!move) return false
  const { layer, roots, offsets } = move
  const { BatchCommand, MoveElementCommand, ChangeElementCommand, InsertElementCommand } = canvas.history
  const batchCmd = new BatchCommand('Move Elements to Layer')
  const referenced = new Set()
  let isStyled
  if ([...offsets.values()].some(Boolean)) {
    const content = canvas.getSvgContent()
    isStyled = styleSheetMatcher(content)
    for (const link of content.querySelectorAll('use, textPath:not([path])')) {
      const href = getHref(link)
      if (href?.startsWith('#')) referenced.add(resolveHrefId(href, content))
    }
  }
  for (const elem of roots) {
    const oldLayer = elem.parentNode
    const oldNextSibling = elem.nextSibling
    const offset = offsets.get(oldLayer)
    let destination = layer
    if (offset && (referenced.has(elem.id) || elem.style.transform || isStyled(elem, 'transform'))) {
      // A use or textPath includes the target's own transform, and CSS can
      // override it. In either case apply the layer offset on a parent.
      destination = layer.ownerDocument.createElementNS(NS.SVG, 'g')
      destination.setAttribute('transform', offset)
      layer.append(destination)
      batchCmd.addSubCommand(new InsertElementCommand(destination))
    } else if (offset) {
      const transform = elem.getAttribute('transform')
      elem.setAttribute('transform', transform ? `${offset} ${transform}` : offset)
      batchCmd.addSubCommand(new ChangeElementCommand(elem, { transform }))
    }
    destination.append(elem)
    batchCmd.addSubCommand(
      new MoveElementCommand(elem, oldNextSibling, oldLayer)
    )
  }

  canvas.addCommandToHistory(batchCmd)

  return true
}

/**
 * @function module:draw.mergeLayer
 * @param {module:history.HistoryRecordingService} hrService
 * @returns {boolean} Whether any layers were merged.
 */
export const mergeLayer = (hrService, canvas = svgCanvas) => {
  if (!canvas.getCurrentDrawing().mergeLayer(historyRecordingService(hrService, canvas))) return false
  canvas.clearSelection(false, canvas)
  leaveContext(canvas)
  canvas.changeSvgContent()
  return true
}

/**
 * @function module:draw.mergeAllLayers
 * @param {module:history.HistoryRecordingService} hrService
 * @returns {boolean} Whether any layers were merged.
 */
export const mergeAllLayers = (hrService, canvas = svgCanvas) => {
  if (!canvas.getCurrentDrawing().mergeAllLayers(historyRecordingService(hrService, canvas))) return false
  canvas.clearSelection(false, canvas)
  leaveContext(canvas)
  canvas.changeSvgContent()
  return true
}

/**
 * Restore just the opacity that group editing changed, on the live element
 * or on a copy being exported while the group is still open.
 * @param {SVGElement} elem
 * @param {string|null|{value: string, priority: string}} original
 */
export const restoreOpacity = (elem, original) => {
  if (original === null) elem.removeAttribute('opacity')
  else if (typeof original === 'string') elem.setAttribute('opacity', original)
  else elem.style.setProperty('opacity', original.value, original.priority)
}

/**
 * Return from a group context to the regular kind, make any previously
 * disabled elements enabled again.
 * @function module:draw.leaveContext
 * @fires module:svgcanvas.SvgCanvas#event:contextset
 * @returns {void}
 */
export const leaveContext = (canvas = svgCanvas) => {
  const disabledElems = disabledByCanvas.get(canvas) || []
  const len = disabledElems.length
  const dataStorage = canvas.getDataStorage()
  if (len) {
    for (let i = 0; i < len; i++) {
      const elem = disabledElems[i]
      const orig = dataStorage.get(elem, 'orig_opac')
      if (orig !== undefined) restoreOpacity(elem, orig)
      // Layer activation controls which layer takes pointer events.
      if (!Layer.isLayer(elem) || elem.parentNode !== canvas.getSvgContent()) {
        elem.style.setProperty('pointer-events', 'inherit')
      }
      dataStorage.remove(elem, 'orig_opac')
    }
    disabledByCanvas.delete(canvas)
  }
  if (len || canvas.getCurrentGroup()) {
    canvas.clearSelection(true, canvas)
    canvas.setCurrentGroup(null)
    canvas.call('contextset', null)
  }
}

const dimForContext = (elem, dataStorage) => {
  const { style } = elem
  const original = elem.getAttribute('opacity')
  const opacity = () => getComputedStyle(elem).opacity
  const faded = parseOpacity(opacity() || original) * 0.33
  // Try a presentation attribute first. If the cascade or an animation
  // overrides it, restore the attribute and override the computed opacity.
  if (!style.opacity) elem.setAttribute('opacity', faded)
  const actual = elem.getClientRects().length && opacity()
  if (style.opacity || (actual && Math.abs(Number(actual) - faded) > 1e-6)) {
    restoreOpacity(elem, original)
    const priority = style.getPropertyPriority('opacity')
    dataStorage.put(elem, 'orig_opac', { value: style.opacity, priority })
    style.setProperty('opacity', String(faded), 'important')
  } else {
    dataStorage.put(elem, 'orig_opac', original)
  }
}

/**
 * Set the current context (for in-group editing).
 * @function module:draw.setContext
 * @param {Element} elem
 * @fires module:svgcanvas.SvgCanvas#event:contextset
 * @returns {void}
 */
export const setContext = (elem, canvas = svgCanvas) => {
  const dataStorage = canvas.getDataStorage()
  if (typeof elem === 'string') {
    const id = elem
    try {
      elem = canvas.getElement ? canvas.getElement(id) : getElement(id)
    } catch (e) {
      elem = null
    }
    if (!elem && typeof document !== 'undefined') {
      const candidate = document.getElementById(id)
      const svgContent = canvas.getSvgContent?.()
      elem = candidate && (svgContent ? svgContent.contains(candidate) : true)
        ? candidate
        : null
    }
  }
  if (!elem) {
    return
  }
  const svgContent = canvas.getSvgContent?.()
  if (svgContent && !svgContent.contains(elem)) {
    return
  }

  if (canvas.getCurrentDrawing?.()?.isInLockedLayer?.(elem)) return

  leaveContext(canvas)
  // Edit inside this group
  canvas.setCurrentGroup(elem)

  // Disable other elements
  const parentsUntil = getParentsUntil(elem, '#svgcontent')
  if (!parentsUntil) {
    return
  }
  const siblings = []
  parentsUntil.forEach(function (parent) {
    if (!parent?.parentNode) {
      return
    }
    const elements = Array.prototype.filter.call(
      parent.parentNode.children,
      function (child) {
        return child !== parent
      }
    )
    elements.forEach(function (element) {
      siblings.push(element)
    })
  })

  siblings.forEach(function (curthis) {
    dimForContext(curthis, dataStorage)
    curthis.style.setProperty('pointer-events', 'none')
  })
  disabledByCanvas.set(canvas, siblings)
  canvas.clearSelection(false, canvas)
  canvas.call('contextset', canvas.getCurrentGroup())
}

/**
 * @memberof module:draw
 * @class Layer
 * @see {@link module:layer.Layer}
 */
export { Layer }
