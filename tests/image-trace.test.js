import { expect, test } from 'vitest'
import { trace } from '../src/editor/extensions/ext-image-trace/trace.js'

const pixels = {
  '.': [0, 0, 0, 0],
  x: [0, 0, 0, 255],
  w: [255, 255, 255, 255],
  r: [255, 0, 0, 255],
  g: [0, 255, 0, 255]
}

function image (...rows) {
  const data = new Uint8ClampedArray([...rows.join('')].flatMap(key => pixels[key]))
  return { width: rows[0].length, height: rows.length, data }
}

test('a ring is one editable path with a hole, diagonal neighbors are separate', () => {
  const result = trace(image('xxx.', 'x.x.', 'xxx.', '...x'))
  expect(result.paths).toHaveLength(2)
  expect(result.paths[0].d.match(/M/g)).toHaveLength(2)
  expect(result.paths[1].d).toBe('M3,3L4,3L4,4L3,4Z')
  expect(result.nodes).toBe(12)
})

test('background removal keeps enclosed islands and respects an already transparent frame', () => {
  const { paths, palette } = trace(image('wwwww', 'wxxxw', 'wxwxw', 'wxxxw', 'wwwww'), { removeBackground: true })
  expect(paths.map(path => palette[path.color])).toEqual(['#000000', '#ffffff'])
  expect(trace(image('...', '.x.', '...'), { removeBackground: true }).paths).toHaveLength(1)
  const mixed = trace(image('..w..', '.wxw.', '..w..'), { removeBackground: true })
  expect(mixed.paths.map(path => mixed.palette[path.color])).toEqual(['#ffffff', '#000000', '#ffffff'])
  expect(trace(image('wwxww'), { removeBackground: true }).paths[0].d).toBe('M2,0L3,0L3,1L2,1Z')
  expect(trace(image('...', '...')).paths).toEqual([])
})

test('threshold, inversion and transparency work independently of color mode', () => {
  const source = image('xrgw.')
  const options = { monochrome: true, threshold: 100, removeBackground: true }
  expect(trace(source, options).paths[0].d).toBe('M0,0L2,0L2,1L0,1Z')
  expect(trace(source, { ...options, invert: true }).paths[0].d).toBe('M2,0L4,0L4,1L2,1Z')
  source.data[3] = 127
  source.data[7] = 128
  expect(trace(source, options).paths[0].d).toBe('M1,0L2,0L2,1L1,1Z')
})

test('palette reduction uses pixel frequencies, with optional tiny component filtering', () => {
  const source = image('xxxr.w')
  const result = trace(source, { colors: 2, minArea: 2 })
  expect(result.palette).toHaveLength(2)
  expect(result.paths).toHaveLength(1)
  expect(result.palette[result.paths[0].color]).toBe('#000000')
  expect(trace(image('xxxr'), { colors: 1 }).palette).toEqual(['#400000'])
})

test('simplification reduces staircase nodes and preserves small rectangles', () => {
  const source = image('x....', 'xx...', 'xxx..', 'xxxx.', 'xxxxx')
  const simplified = trace(source, { smoothing: 1 })
  expect(simplified.nodes).toBeLessThan(trace(source).nodes)
  // The diagonal should remain within one pixel of every original step.
  expect(simplified.paths[0].d).toBe('M0,0L5,5L0,5Z')
  expect(trace(image('x'), { smoothing: 3 }).nodes).toBe(4)
})

test('excessive island counts are rejected before import', () => {
  const rows = Array.from({ length: 64 }, (_, i) => (i % 2 ? 'x.' : '.x').repeat(32))
  expect(() => trace(image(...rows))).toThrow(RangeError)
})

// The even-odd rule counts vertical edges crossed by a horizontal ray.
// Cover all 3×3 masks, including corners shared by an outer edge and a hole.
test('exact outlines cover the original pixels for every 3×3 binary pattern', () => {
  for (let mask = 0; mask < 512; mask++) {
    const rows = Array.from({ length: 3 }, (_, y) =>
      [0, 1, 2].map(x => mask & (1 << (3 * y + x)) ? 'x' : '.').join(''))
    const actual = Array(9).fill(false)
    for (const { d } of trace(image(...rows)).paths) {
      for (const ring of d.matchAll(/M([^Z]+)Z/g)) {
        const points = ring[1].split('L').map(pair => pair.split(',').map(Number))
        points.forEach(([x, y], i) => {
          const [u, v] = points[(i + 1) % points.length]
          if (x !== u) return
          for (let row = Math.min(y, v); row < Math.max(y, v); row++) {
            for (let col = 0; col < x; col++) actual[3 * row + col] = !actual[3 * row + col]
          }
        })
      }
    }
    expect(actual.map(bit => bit ? 'x' : '.').join('')).toBe(rows.join(''))
  }
})

test('smooth mode rounds gentle bends without rounding square corners', () => {
  const source = image('..xxx..', '.xxxxx.', 'xxxxxxx', 'xxxxxxx', 'xxxxxxx', '.xxxxx.', '..xxx..')
  expect(trace(source, { smoothing: 0.8 }).paths[0].d).toContain('Q')
  expect(trace(source).paths[0].d).not.toContain('Q')
  expect(trace(image('xxx', 'xxx'), { smoothing: 1 }).paths[0].d).toBe('M0,0L3,0L3,2L0,2Z')
})

test('filtering an opaque speck fills its hole while a real transparent hole remains', () => {
  const solid = trace(image('xxx', 'xwx', 'xxx'), { minArea: 2 })
  expect(solid.paths).toEqual([{ color: 0, d: 'M0,0L3,0L3,3L0,3Z' }])
  const ring = trace(image('xxx', 'x.x', 'xxx'), { minArea: 2 })
  expect(ring.paths[0].d.match(/M/g)).toHaveLength(2)
})

test('a single highly irregular region has a bounded contour budget before simplification', () => {
  const rows = Array.from({ length: 640 }, (_, i) =>
    i % 2 ? 'x.'.repeat(320) : 'x'.repeat(640))
  expect(() => trace(image(...rows), { smoothing: 3 })).toThrow(RangeError)
})

test('an island unattached to a retained color is removed and cannot fill transparency', () => {
  const result = trace(image('xx..w', 'xx...'), { minArea: 2 })
  expect(result.paths.map(path => path.d)).toEqual(['M0,0L2,0L2,2L0,2Z'])
})
