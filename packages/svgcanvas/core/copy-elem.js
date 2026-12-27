import { preventClickDefault, resolveHrefId } from './utilities.js'
import { remapUrlReferences, urlAttributes } from './clipboard.js'
import dataStorage from './dataStorage.js'
import { NS } from './namespaces.js'

const hrefElements = new Set(['use', 'textPath', 'linearGradient', 'radialGradient', 'pattern', 'filter'])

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
 * @returns {Node[]}
 */
export const copyNodes = (nodes, getNextId, root) => {
  const copies = new Map()
  const links = { hrefs: [], urls: [] }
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
  const reconnect = attr => {
    if (!attr?.value.startsWith('#')) return
    const target = copiedTarget(attr.value)
    if (target) attr.value = '#' + target.id
    return target
  }
  for (const link of links.hrefs) {
    const href = link.getAttributeNode('href')
    const current = reconnect(href)
    const legacy = reconnect(link.getAttributeNodeNS(NS.XLINK, 'href'))
    // Both spellings survive a save, but href takes precedence for editing.
    const target = href ? current : legacy
    if (!target || link.localName !== 'use') continue
    dataStorage.put(link, 'ref', target)
    if (target.localName === 'symbol' || target.localName === 'svg') {
      dataStorage.put(link, 'symbol', target)
    } else {
      dataStorage.remove(link, 'symbol')
    }
  }
  return result
}

const copyTree = (el, getNextId, copies, links) => {
  const ownerDocument = el?.ownerDocument || document
  // manually create a copy of the element
  const newEl = ownerDocument.createElementNS(el.namespaceURI, el.nodeName)
  Array.from(el.attributes).forEach((attr) => {
    if (attr.namespaceURI) {
      newEl.setAttributeNS(attr.namespaceURI, attr.name, attr.value)
    } else {
      newEl.setAttribute(attr.name, attr.value)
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
      default:
        break
    }
  })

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
