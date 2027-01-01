// Reduce the histogram before splitting it, so palette construction uses at
// most 32³ bins regardless of how many different pixels the decoder produced.
function classify (data, labels, { colors, monochrome, threshold, invert }) {
  const histogram = new Map()
  for (let i = 0; i < labels.length; i++) {
    const j = i * 4
    if (data[j + 3] < 128) continue
    const r = data[j]
    const g = data[j + 1]
    const b = data[j + 2]
    if (monochrome) {
      const dark = (299 * r + 587 * g + 114 * b) < threshold * 1000
      if (dark !== invert) labels[i] = 0
      continue
    }
    const key = (r >> 3) * 1024 + (g >> 3) * 32 + (b >> 3)
    let bin = histogram.get(key)
    if (!bin) {
      bin = { rgb: [0, 0, 0], count: 0 }
      histogram.set(key, bin)
    }
    bin.count++
    bin.rgb[0] += r
    bin.rgb[1] += g
    bin.rgb[2] += b
    labels[i] = key
  }
  if (monochrome) return ['#000000']
  if (!histogram.size) return []

  // Bisect the widest channel and use the pixel-weighted mean of each box.
  const boxes = [[...histogram.values()]]
  while (boxes.length < colors) {
    let widest = 0
    let split
    for (const box of boxes) {
      for (let c = 0; c < 3; c++) {
        let min = 255
        let max = 0
        for (const bin of box) {
          const value = bin.rgb[c] / bin.count
          min = Math.min(min, value)
          max = Math.max(max, value)
        }
        if (max - min > widest) {
          widest = max - min
          split = { box, c, mid: (min + max) / 2 }
        }
      }
    }
    if (!split) break
    const { box, c, mid } = split
    const lower = []
    const upper = []
    for (const bin of box) {
      const half = bin.rgb[c] / bin.count < mid ? lower : upper
      half.push(bin)
    }
    boxes.splice(boxes.indexOf(box), 1, lower, upper)
  }
  const palette = boxes.map((box, index) => {
    let count = 0
    const sums = [0, 0, 0]
    for (const bin of box) {
      bin.index = index
      count += bin.count
      for (let c = 0; c < 3; c++) sums[c] += bin.rgb[c]
    }
    return '#' + sums.map(sum => Math.round(sum / count).toString(16).padStart(2, '0')).join('')
  })
  labels.forEach((key, i) => {
    if (key !== -1) labels[i] = histogram.get(key).index
  })
  return palette
}

function borderColor (labels, width, height) {
  const counts = new Map()
  const add = key => {
    if (key !== -1) counts.set(key, (counts.get(key) || 0) + 1)
  }
  for (let i = 0; i < width; i++) {
    add(labels[i])
    if (height > 1) add(labels[labels.length - width + i])
  }
  for (let i = width; i < labels.length - width; i += width) {
    add(labels[i])
    if (width > 1) add(labels[i + width - 1])
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1
}

// Classify components before generating either side of a shared boundary.
// Grow retained regions into discarded specks, without filling transparent
// pixels. Specks with no retained neighbors disappear.
function absorbSpecks (labels, width, minArea, seen, queue) {
  function neighbors (p, visit) {
    if (p >= width) visit(p - width)
    if (p % width) visit(p - 1)
    if (p % width !== width - 1) visit(p + 1)
    if (p + width < labels.length) visit(p + width)
  }
  const speck = -2
  for (let i = 0; i < labels.length; i++) {
    const color = labels[i]
    if (color < 0 || seen[i]) continue
    let count = 1
    queue[0] = i
    seen[i] = 1
    const add = p => {
      if (!seen[p] && labels[p] === color) {
        seen[p] = 1
        queue[count++] = p
      }
    }
    for (let j = 0; j < count; j++) neighbors(queue[j], add)
    if (count < minArea) {
      for (let j = 0; j < count; j++) labels[queue[j]] = speck
    }
  }
  let end = 0
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] >= 0) queue[end++] = i
  }
  for (let j = 0; j < end; j++) {
    const source = queue[j]
    neighbors(source, p => {
      if (labels[p] === speck) {
        labels[p] = labels[source]
        queue[end++] = p
      }
    })
  }
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] === speck) labels[i] = -1
  }
  seen.fill(0)
}

// Iterative Douglas-Peucker. Start with coincident endpoints so the first
// split divides the closed loop into two arcs, even for very long contours.
function simplify (points, tolerance, budget) {
  if (!tolerance || points.length <= 4) return points
  const keep = new Set([0])
  const stack = [[0, points.length]]
  while (stack.length) {
    const [start, end] = stack.pop()
    // Charge the entire scan before doing it. Very uneven splits can
    // otherwise revisit the same points a quadratic number of times.
    budget.scans -= end - start - 1
    if (budget.scans < 0) throw new RangeError('Trace too complex')
    const [x, y] = points[start]
    const [u, v] = points[end % points.length]
    const dx = u - x
    const dy = v - y
    const length = dx * dx + dy * dy
    let max = tolerance * tolerance
    let split
    for (let i = start + 1; i < end; i++) {
      const a = points[i][0] - x
      const b = points[i][1] - y
      const t = length ? Math.min(1, Math.max(0, (a * dx + b * dy) / length)) : 0
      const distance = (a - dx * t) ** 2 + (b - dy * t) ** 2
      if (distance > max) {
        max = distance
        split = i
      }
    }
    if (split !== undefined) {
      keep.add(split)
      stack.push([start, split], [split, end])
    }
  }
  return keep.size < 3 ? points : points.filter((_, i) => keep.has(i))
}

// Round shallow bends with quadratic segments between edge midpoints.
// Right angles and sharp corners stay on the original vertices.
function pathData (points, smooth) {
  if (!smooth || points.length <= 4) return 'M' + points.join('L') + 'Z'
  const n = points.length
  const bends = points.map(([x, y], i) => {
    const [a, b] = points[(i + n - 1) % n]
    const [u, v] = points[(i + 1) % n]
    return (x - a) * (u - x) + (y - b) * (v - y) > 0
  })
  // Each bend contributes a control point. Keep a hard corner as its
  // neighbor's endpoint instead of adding a redundant intermediate node.
  const ends = points.map(([x, y], i) => {
    const j = (i + 1) % n
    if (!bends[i]) return points[i]
    if (!bends[j]) return points[j]
    return [(x + points[j][0]) / 2, (y + points[j][1]) / 2]
  })
  let d = 'M' + ends[n - 1]
  for (let i = 0; i < n; i++) {
    if (bends[i]) d += 'Q' + points[i] + ' ' + ends[i]
    else if (!bends[(i + n - 1) % n]) d += 'L' + points[i]
  }
  return d + 'Z'
}

// Follow directed pixel edges with the filled pixel on the right. At a
// shared corner, turn right first to avoid joining diagonal islands.
function contours (edges, stride, smoothing, budget) {
  const delta = [1, stride, -1, -stride]
  let d = ''
  let nodes = 0
  const vertices = edges.keys()
  let start
  while (edges.size) {
    if (!edges.has(start)) start = vertices.next().value
    let vertex = start
    let direction = [0, 1, 2, 3].find(dir => edges.get(start) & (1 << dir))
    const corners = []
    do {
      const mask = edges.get(vertex)
      const next = [(direction + 1) % 4, direction, (direction + 3) % 4].find(dir => mask & (1 << dir))
      if (vertex === start || direction !== next) corners.push([vertex % stride, Math.floor(vertex / stride)])
      direction = next
      const remaining = mask ^ (1 << direction)
      if (remaining) edges.set(vertex, remaining)
      else edges.delete(vertex)
      vertex += delta[direction]
    } while (vertex !== start)
    const points = simplify(corners, smoothing, budget)
    budget.points -= points.length
    if (budget.points < 0) throw new RangeError('Trace too complex')
    nodes += points.length
    d += pathData(points, smoothing > 0)
  }
  return { d, nodes }
}

export function trace ({ data, width, height }, {
  colors = 6, monochrome = false, threshold = 128, invert = false,
  removeBackground = false, smoothing = 0, minArea = 1
} = {}) {
  const labels = new Int32Array(width * height).fill(-1)
  const palette = classify(data, labels, { colors, monochrome, threshold, invert })
  const stride = width + 1
  const seen = new Uint8Array(labels.length)
  const queue = new Int32Array(labels.length)
  if (minArea > 1) absorbSpecks(labels, width, minArea, seen, queue)
  const background = removeBackground && !monochrome ? borderColor(labels, width, height) : -1
  const budget = { edges: 160000, scans: 3000000, points: 40000 }
  const paths = []
  let nodes = 0
  for (let i = 0; i < labels.length; i++) {
    const color = labels[i]
    if (color === -1 || seen[i]) continue
    const edges = new Map()
    let touchesFrame = false
    let size = 1
    queue[0] = i
    seen[i] = 1
    // Flood one component, recording only the edges that face another color.
    const visit = (neighbor, vertex, bit) => {
      if (neighbor === -1) touchesFrame = true
      if (labels[neighbor] !== color) {
        if (--budget.edges < 0) throw new RangeError('Trace too complex')
        edges.set(vertex, (edges.get(vertex) || 0) | bit)
      } else if (!seen[neighbor]) {
        seen[neighbor] = 1
        queue[size++] = neighbor
      }
    }
    for (let j = 0; j < size; j++) {
      const p = queue[j]
      const x = p % width
      const vertex = p + Math.floor(p / width)
      visit(p < width ? -1 : p - width, vertex, 1)
      visit(x === width - 1 ? -1 : p + 1, vertex + 1, 2)
      visit(p >= labels.length - width ? -1 : p + width, vertex + stride + 1, 4)
      visit(x === 0 ? -1 : p - 1, vertex + stride, 8)
    }
    if (touchesFrame && color === background) continue
    if (paths.length >= 1500) throw new RangeError('Trace too complex')
    const outline = contours(edges, stride, smoothing, budget)
    nodes += outline.nodes
    paths.push({ color, d: outline.d })
  }
  return { width, height, palette, paths, nodes }
}
