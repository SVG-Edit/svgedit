import { getElement, preventClickDefault, resolveHrefId } from './utilities.js'
import { idListPattern, remapCopiedStyleUrls, remapStyleSelectors, remapUrlReferences, urlAttributes } from './clipboard.js'
import dataStorage from './dataStorage.js'
import { NS } from './namespaces.js'

const hrefElements = new Set(['a', 'use', 'textPath', 'linearGradient', 'radialGradient', 'pattern', 'filter'])

/**
 * Create a clone of an element, updating its ID and its children's IDs when needed.
 * @function module:utilities.copyElem
 * @param {Element} el - DOM element to clone
 * @param {module:utilities.GetNextID} getNextId - The getter of the next unique ID.
 * @returns {Element} The cloned element
 */
export const copyElem = (el, getNextId) => copyNodes([el], getNextId, el.ownerSVGElement || el)[0]

/**
 * Copy related nodes together so links can point across siblings in a layer.
 * @param {Node[]} nodes - Nodes to copy, in paint order
 * @param {module:utilities.GetNextID} getNextId - The getter of the next unique ID.
 * @param {Element} root - The original SVG or subtree
 * @param {function(Element):void} [onMovingTarget] - Adjust instances of independently moved roots.
 * @returns {Node[]}
 */
export const copyNodes = (nodes, getNextId, root, onMovingTarget) => {
  const copies = new Map()
  const links = { hrefs: [], sheets: [], urls: [], idRefs: [], radioGroups: new Map() }
  const result = nodes.map(node => node.nodeType === 1
    ? copyTree(node, getNextId, copies, links)
    : node.cloneNode(true))

  // A reference can precede its target. Leave links outside the copy alone.
  const copiedTarget = href => copies.get(resolveHrefId(href, root))
  const copiedIds = { get: id => copiedTarget('#' + id)?.id }
  for (const attr of links.urls) {
    const value = remapUrlReferences(attr.value, copiedIds)
    if (value !== attr.value) attr.value = value
  }
  // HTML labels point to one control. ARIA and connector attributes list IDs.
  const copiedId = id => copies.get(id)?.id ?? id
  for (const attr of links.idRefs) {
    attr.value = attr.name === 'for' ? copiedId(attr.value) : attr.value.replace(idListPattern(attr.name), copiedId)
  }
  const hrefIds = new Map()
  const xlinkIds = new Map()
  const reconnect = (attr, mixedText) => {
    if (!attr?.value.startsWith('#')) return
    const fragment = attr.value.slice(1)
    // A navigation link can point to a literal percent sign in an ID.
    // Do not redirect it to a decoded match if that literal exists outside the copy.
    const literal = attr.ownerElement.localName === 'a' && fragment.includes('%') &&
      (copies.has(fragment) || getElement(fragment, root))
    let target = literal ? copies.get(fragment) : copiedTarget(attr.value)
    // A transform on mixed text would also shift the parts off the path.
    if (mixedText && target && !target.parentNode) target = undefined
    if (links.sheets.length) {
      // One spelling can match an anchor to a literal ID outside the copy
      // and a use pointing at the decoded ID inside it. Keep both matches.
      const ids = attr.namespaceURI === NS.XLINK ? xlinkIds : hrefIds
      if (!ids.has(fragment)) ids.set(fragment, new Set())
      ids.get(fragment).add(target?.id ?? fragment)
    }
    if (target) attr.value = '#' + target.id
    return target
  }
  for (const link of links.hrefs) {
    const href = link.getAttributeNode('href')
    // Text with a path of its own doesn't follow the linked one
    const text = link.localName === 'textPath' && !link.hasAttribute('path') && link.parentElement
    const mixedText = onMovingTarget && text && text.childNodes.length > 1
    const current = reconnect(href, mixedText)
    const legacy = reconnect(link.getAttributeNodeNS(NS.XLINK, 'href'), mixedText)
    // Both spellings survive a save, but href takes precedence for editing.
    const target = href ? current : legacy
    if (!target) continue
    // Only the roots are still detached. Children move with their parent.
    if (!target.parentNode && text) onMovingTarget?.(text)
    if (link.localName !== 'use') continue
    if (!target.parentNode) onMovingTarget?.(link)
    dataStorage.put(link, 'ref', target)
    if (target.localName === 'symbol' || target.localName === 'svg') {
      dataStorage.put(link, 'symbol', target)
    } else {
      dataStorage.remove(link, 'symbol')
    }
  }
  // A style can precede its links. ID selectors use the literal ID, while
  // href selectors match the original spelling of the fragment.
  const ids = { get: id => copies.get(id)?.id }
  const roots = result.filter(node => node.nodeType === 1).map(node => node.id)
  for (const sheet of links.sheets) {
    const css = sheet.textContent
    const updated = remapCopiedStyleUrls(remapStyleSelectors(css, ids, hrefIds, xlinkIds), copiedIds, roots)
    if (updated !== css) sheet.textContent = updated
  }
  return result
}

// A drawing's controls have no form owner. A shared radio name would let
// inserting the copy uncheck the original, even across separate layers.
const copyControlState = (el, copy, links) => {
  if (el.localName === 'input') {
    if (el.type === 'radio' && el.name) {
      if (!links.radioGroups.has(el.name)) {
        links.radioNames ??= new Set(Array.from(el.getRootNode().querySelectorAll('input[name]'), input => input.name))
        let name = 'radio-' + copy.id
        while (links.radioNames.has(name)) name += '-'
        links.radioNames.add(name)
        links.radioGroups.set(el.name, name)
      }
      copy.name = links.radioGroups.get(el.name)
    }
    if (el.type === 'checkbox' || el.type === 'radio') copy.checked = el.checked
    else if (el.type !== 'password' && el.type !== 'file') copy.value = el.value
  } else if (el.localName === 'textarea') {
    copy.value = el.value
  } else if (el.localName === 'select') {
    // Appending options can select the first one. Restore the selection last.
    Array.from(el.options).forEach((option, i) => {
      copy.options[i].selected = option.selected
    })
  }
}

const copyTree = (el, getNextId, copies, links) => {
  const ownerDocument = el?.ownerDocument || document
  // In an HTML document, nodeName uppercases HTML tags inside foreignObject.
  const name = el.namespaceURI === NS.HTML ? el.localName : el.nodeName
  const newEl = ownerDocument.createElementNS(el.namespaceURI, name)
  Array.from(el.attributes).forEach((attr) => {
    if (attr.namespaceURI) {
      newEl.setAttributeNS(attr.namespaceURI, attr.name, attr.value)
      if (attr.namespaceURI === NS.SE && attr.localName === 'connector') {
        links.idRefs.push(newEl.getAttributeNodeNS(NS.SE, 'connector'))
      }
    } else {
      newEl.setAttribute(attr.name, attr.value)
      const htmlLabel = el.namespaceURI === NS.HTML && el.localName === 'label' && attr.name === 'for'
      if (htmlLabel || attr.name === 'aria-labelledby' || attr.name === 'aria-describedby') {
        links.idRefs.push(newEl.getAttributeNode(attr.name))
      }
      if (el.namespaceURI === NS.SVG && urlAttributes.has(attr.name) && attr.value.includes('#')) {
        links.urls.push(newEl.getAttributeNode(attr.name))
      }
    }
  })
  // set the copied element's new id
  newEl.removeAttribute('id')
  newEl.id = getNextId()
  if (el.id) copies.set(el.id, newEl)
  if (el.namespaceURI === NS.SVG && hrefElements.has(el.localName)) {
    links.hrefs.push(newEl)
  }

  if (el.localName === 'style' && [NS.SVG, NS.HTML].includes(el.namespaceURI)) links.sheets.push(newEl)

  // now create copies of all children
  el.childNodes.forEach((child) => {
    switch (child.nodeType) {
      case 1: // element node
        newEl.append(copyTree(child, getNextId, copies, links))
        break
      case 3: // text node
      case 4: // cdata section node
        newEl.append(ownerDocument.createTextNode(child.nodeValue ?? ''))
        break
      case 7: // processing instruction node
      case 8: // comment node
        newEl.append(child.cloneNode(true))
        break
      default:
        break
    }
  })

  if (el.namespaceURI === NS.HTML) copyControlState(el, newEl, links)

  if (dataStorage.has(el, 'gsvg')) {
    const firstChild = newEl.firstElementChild || newEl.firstChild
    if (firstChild) {
      dataStorage.put(newEl, 'gsvg', firstChild)
    }
  }
  if (dataStorage.has(el, 'symbol')) {
    dataStorage.put(newEl, 'symbol', dataStorage.get(el, 'symbol'))
  }
  if (dataStorage.has(el, 'ref')) {
    dataStorage.put(newEl, 'ref', dataStorage.get(el, 'ref'))
  }

  if (newEl.tagName === 'image') {
    preventClickDefault(newEl)
  }

  return newEl
}
