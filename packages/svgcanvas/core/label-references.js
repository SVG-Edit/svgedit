// Run once after removing the entire selection. Names and descriptions can
// point to a descendant of a removed group, or to several independent labels.
export const removeLabelReferences = (canvas, removed, batch) => {
  const content = canvas.getSvgContent()
  const selector = '[aria-labelledby], [aria-describedby]'
  const labels = content.querySelectorAll(selector)
  if (!labels.length && !content.matches(selector)) return

  const removedIds = new Set()
  for (const elem of removed) {
    if (elem.id) removedIds.add(elem.id)
    for (const child of elem.querySelectorAll('[id]')) removedIds.add(child.id)
  }
  for (const ref of [content, ...labels]) {
    const changed = {}
    for (const name of ['aria-labelledby', 'aria-describedby']) {
      const old = ref.getAttribute(name)
      const ids = old?.match(/[^\t\n\r\f ]+/g)
      if (!ids) continue
      const remaining = ids.filter(id => !removedIds.has(id) || content.getElementById(id))
      if (remaining.length === ids.length) continue
      changed[name] = old
      if (remaining.length) ref.setAttribute(name, remaining.join(' '))
      else ref.removeAttribute(name)
    }
    if (Object.keys(changed).length) batch.addSubCommand(new canvas.history.ChangeElementCommand(ref, changed))
  }
}
