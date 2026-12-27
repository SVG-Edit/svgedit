import { getLocalHrefId, preventClickDefault } from './utilities.js'
import dataStorage from './dataStorage.js'
import { NS } from './namespaces.js'

/**
 * Create a clone of an element, updating its ID and its children's IDs when needed.
 * @function module:utilities.copyElem
 * @param {Element} el - DOM element to clone
 * @param {module:utilities.GetNextID} getNextId - The getter of the next unique ID.
 * @returns {Element} The cloned element
 */
export const copyElem = (el, getNextId) => {
  const copies = new Map()
  const links = []
  const copy = copyTree(el, getNextId, copies, links)

  // A use or textPath can precede its target. Resolve links only after the
  // whole subtree has been copied, leaving references outside it alone.
  for (const link of links) {
    const href = link.getAttributeNode('href') ?? link.getAttributeNodeNS(NS.XLINK, 'href')
    const target = copies.get(getLocalHrefId(href?.value))
    if (!target) continue
    href.value = '#' + target.id
    if (link.localName === 'use') {
      dataStorage.put(link, 'ref', target)
      if (target.localName === 'symbol' || target.localName === 'svg') {
        dataStorage.put(link, 'symbol', target)
      }
    }
  }
  return copy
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
    }
  })
  // set the copied element's new id
  newEl.removeAttribute('id')
  newEl.id = getNextId()
  if (el.id) copies.set(el.id, newEl)
  if (el.namespaceURI === NS.SVG && (el.localName === 'use' || el.localName === 'textPath')) {
    links.push(newEl)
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
