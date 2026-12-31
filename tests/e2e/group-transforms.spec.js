import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

// Ungroup can put a transform into the path data. Compare points on the screen
// so the test also detects a flip that leaves the bounding box unchanged.
const screenPoints = path => path.evaluate(element => {
  const matrix = element.getScreenCTM()
  const length = element.getTotalLength()
  return [0, 0.25, 0.5, 0.75].map(fraction => {
    const point = element.getPointAtLength(length * fraction).matrixTransform(matrix)
    return [point.x, point.y]
  })
})

const expectSamePosition = async (path, before) => {
  const after = await screenPoints(path)
  for (const [index, point] of after.entries()) {
    expect(point[0]).toBeCloseTo(before[index][0], 1)
    expect(point[1]).toBeCloseTo(before[index][1], 1)
  }
}

test.describe('Group transform preservation', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  test('preserve group translate transform on click, move, and rotate', async ({ page }) => {
    // Load SVG with group containing translate transform
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1290 810">
      <g transform="translate(91.56,99.67)">
        <path 
          transform="matrix(0,-1,-1,0,30.1,68.3)" 
          d="M 58.3,0 C 58.3,0 57.8,30.2 29.1,30.2 0.3,30.2 0,0 0,0 Z" 
          fill="none" 
          stroke="#000000" 
          stroke-width="1"
        />
        <path 
          transform="rotate(-90,167.15,-98.85)" 
          d="M 58.3,0 C 58.3,0 57.8,30.2 29.1,30.2 0.3,30.2 0,0 0,0 Z" 
          fill="none" 
          stroke="#000000" 
          stroke-width="1"
        />
        <path 
          transform="rotate(-90,49.3,19)" 
          d="M 0,0 H 58.3 V 235.7 H 0 Z" 
          fill="none" 
          stroke="#000000" 
          stroke-width="1"
        />
      </g>
    </svg>`)

    // Wait for SVG to be loaded
    await page.waitForSelector('#svgroot', { timeout: 5000 })

    // Click on one of the paths inside the group
    // This should select the parent group
    const firstPath = page.locator('#svg_2')
    await firstPath.click()

    // Verify the group was selected (not the individual path)
    const selectedGroup = page.locator('#svg_1')
    await expect(selectedGroup).toBeVisible()

    // Test 1: Verify group transform is preserved after click
    let groupTransform = await selectedGroup.getAttribute('transform')
    expect(groupTransform).toContain('translate(91.56')
    expect(groupTransform).toContain('99.67')

    // Test 2: Move 100 pixels to the left using arrow keys
    // Press Left arrow 10 times (each press moves 10 pixels with grid snapping)
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press('ArrowLeft')
    }

    // Group movement is consolidated into one matrix on the group.
    groupTransform = await selectedGroup.getAttribute('transform')
    expect(groupTransform).toMatch(/^matrix\(/)
    expect(groupTransform).not.toContain('translate')
    const movedTransform = await selectedGroup.evaluate((element) => {
      const transform = element.transform.baseVal.getItem(0)
      return {
        count: element.transform.baseVal.numberOfItems,
        type: transform.type,
        e: transform.matrix.e,
        f: transform.matrix.f
      }
    })
    expect(movedTransform.count).toBe(1)
    expect(movedTransform.type).toBe(1) // SVG_TRANSFORM_MATRIX
    expect(movedTransform.e).toBeCloseTo(-8.44, 2)
    expect(movedTransform.f).toBeCloseTo(99.67, 2)

    // Test 3: Rotate the group
    await page.locator('#angle').evaluate(el => {
      const input = el.shadowRoot.querySelector('elix-number-spin-box')
      input.value = '5'
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })

    // Rotation stays first and the remaining placement stays consolidated.
    groupTransform = await selectedGroup.getAttribute('transform')
    expect(groupTransform).toMatch(/^rotate\(5[^)]*\) matrix\(/)
    expect(groupTransform).not.toContain('translate')

    // Verify child paths still have their own transforms
    const path1Transform = await page.locator('#svg_2').getAttribute('transform')
    const path2Transform = await page.locator('#svg_3').getAttribute('transform')
    const path3Transform = await page.locator('#svg_4').getAttribute('transform')

    expect(path1Transform).toContain('matrix')
    expect(path2Transform).toContain('rotate(-90')
    expect(path3Transform).toContain('rotate(-90')
  })

  test('multiple arrow key movements preserve group transform', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480">
      <g id="testGroup" transform="translate(100,100)">
        <rect id="testRect" x="0" y="0" width="50" height="50" fill="red"/>
      </g>
    </svg>`)

    await page.waitForSelector('#svgroot', { timeout: 5000 })

    // Select the group by clicking the rect
    await page.locator('#testRect').click()
    const group = page.locator('#testGroup')
    const beforeMove = await group.boundingBox()

    // Move right 5 times
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('ArrowRight')
    }

    // Move down 3 times
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('ArrowDown')
    }

    const afterMove = await group.boundingBox()
    expect(afterMove.x - beforeMove.x).toBeCloseTo(50, 0)
    expect(afterMove.y - beforeMove.y).toBeCloseTo(30, 0)

    const groupTransform = await group.getAttribute('transform')
    expect(groupTransform).toMatch(/^matrix\(/)
    expect((groupTransform.match(/matrix/g) || []).length).toBe(1)
    expect(groupTransform).not.toContain('translate')
  })

  test('an important inline matrix keeps the group editable', async ({ page }) => {
    await page.evaluate(() => {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
        <style>#other, .icon { transform: scale(2) }</style>
        <style media="print">.panel { transform: scale(2) }</style>
        <g class="panel" style="transform:matrix(0.8,0.6,-0.6,0.8,60,50) !important">
          <rect id="plate" width="80" height="40" fill="red"/>
        </g>
      </svg>`
      window.svgEditor.loadSvgString(svg, { resetDocument: true })
      const canvas = window.svgEditor.svgCanvas
      canvas.selectOnly([canvas.getSvgContent().getElementById('plate').parentNode])
    })
    const plate = page.locator('#plate')
    const before = await plate.boundingBox()
    expect(before.width).toBeCloseTo(88)
    expect(before.height).toBeCloseTo(80)

    await page.keyboard.press('ArrowRight')
    const moved = await plate.boundingBox()
    expect.soft(moved.x - before.x).toBeCloseTo(10)
    expect.soft(moved.y).toBeCloseTo(before.y)

    await page.locator('#angle').evaluate(el => {
      const input = el.shadowRoot.querySelector('elix-number-spin-box')
      input.value = '90'
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const rotated = await plate.boundingBox()
    expect(rotated.width).toBeCloseTo(before.height)
    expect(rotated.height).toBeCloseTo(before.width)
    expect(rotated.x + rotated.width / 2).toBeCloseTo(moved.x + moved.width / 2)
    expect(rotated.y + rotated.height / 2).toBeCloseTo(moved.y + moved.height / 2)
  })

  test('rotation followed by movement preserves both transforms', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480">
      <g id="testGroup" transform="translate(200,150)">
        <circle id="testCircle" cx="25" cy="25" r="20" fill="blue"/>
      </g>
    </svg>`)

    await page.waitForSelector('#svgroot', { timeout: 5000 })

    // Select the group
    await page.locator('#testCircle').click()

    // Rotate first
    await page.locator('#angle').evaluate(el => {
      const input = el.shadowRoot.querySelector('elix-number-spin-box')
      input.value = '45'
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const group = page.locator('#testGroup')
    const beforeMove = await group.boundingBox()

    // Then move
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')

    const afterMove = await group.boundingBox()
    expect(afterMove.x - beforeMove.x).toBeCloseTo(-20, 0)
    expect(afterMove.y - beforeMove.y).toBeCloseTo(0, 0)

    // Rotation stays separate and precedes the consolidated movement matrix.
    const groupTransform = await group.getAttribute('transform')
    expect(groupTransform).toMatch(/^rotate\(45[^)]*\) matrix\(/)
    expect(groupTransform).not.toContain('translate')
  })

  test('multiple movements preserve group structure without flattening', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480">
      <g id="testGroup" transform="translate(100,100)">
        <rect id="testRect" x="0" y="0" width="50" height="50" fill="green"/>
      </g>
    </svg>`)

    await page.waitForSelector('#svgroot', { timeout: 5000 })

    // Click to select the group
    const rect = page.locator('#testRect')
    await rect.click()

    // Store original transform
    const originalTransform = await page.locator('#testGroup').getAttribute('transform')
    expect(originalTransform).toContain('translate(100')

    // First movement: move right and down using keyboard
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('ArrowRight')
    }
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('ArrowDown')
    }

    // Verify group still has transform attribute (not flattened to children)
    let groupTransform = await page.locator('#testGroup').getAttribute('transform')
    expect(groupTransform).toMatch(/^matrix\(/)
    expect((groupTransform.match(/matrix/g) || []).length).toBe(1)
    expect(groupTransform).not.toContain('translate')

    // Most importantly: verify child has no transform (not flattened)
    let rectTransform = await rect.getAttribute('transform')
    expect(rectTransform).toBeNull()

    // Second movement: move left and up
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('ArrowLeft')
    }
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('ArrowUp')
    }

    // Verify group still has transform
    groupTransform = await page.locator('#testGroup').getAttribute('transform')
    expect(groupTransform).toMatch(/^matrix\(/)
    expect((groupTransform.match(/matrix/g) || []).length).toBe(1)
    expect(groupTransform).not.toContain('translate')

    // Critical: child should STILL have no transform
    rectTransform = await rect.getAttribute('transform')
    expect(rectTransform).toBeNull()

    // Third movement: ensure consistency
    for (let i = 0; i < 2; i++) {
      await page.keyboard.press('ArrowRight')
    }

    // Final verification: group has transforms, child does not
    groupTransform = await page.locator('#testGroup').getAttribute('transform')
    expect(groupTransform).toMatch(/^matrix\(/)
    expect((groupTransform.match(/matrix/g) || []).length).toBe(1)
    expect(groupTransform).not.toContain('translate')
    rectTransform = await rect.getAttribute('transform')
    expect(rectTransform).toBeNull()
  })

  test('ungroup preserves element positions without jumping', async ({ page }) => {
    // Test the real bug case: group with translate containing paths with complex transforms
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480">
      <g id="testGroup" transform="translate(100,50)">
        <path id="path1" transform="matrix(0,-1,-1,0,30,60)" d="M 10,0 L 30,0 L 30,40 L 10,40 Z" fill="blue"/>
        <path id="path2" transform="rotate(-90,80,-50)" d="M 10,0 L 30,0 L 30,40 L 10,40 Z" fill="red"/>
        <path id="path3" transform="rotate(-90,30,10)" d="M 0,0 H 50 V 200 H 0 Z" fill="green"/>
      </g>
    </svg>`)

    const paths = ['#path1', '#path2', '#path3'].map(id => page.locator(id))
    const before = await Promise.all(paths.map(screenPoints))

    await page.locator('#testGroup #path3').click()
    await page.locator('#tool_ungroup').click()
    await expect(page.locator('#testGroup')).toHaveCount(0)

    for (const [i, path] of paths.entries()) {
      await expectSamePosition(path, before[i])
    }
  })

  test('a small rotation keeps its center through ungroup, redo and save', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <g class="layer"><title>Layer 1</title>
        <g id="tilt" transform="rotate(1e-9 1e11 0)">
          <text id="sample" x="70" y="80">sample</text>
        </g>
      </g>
    </svg>`)

    const offset = id => page.locator(id).evaluate(elem => elem.transform.baseVal.getItem(0).matrix.f)
    const before = await offset('#tilt')
    expect(before).toBeCloseTo(-1.7453, 2)
    await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      svgCanvas.selectOnly([svgCanvas.getElement('tilt')], true)
      svgCanvas.ungroupSelectedElement()
    })
    await expect(page.locator('#tilt')).toHaveCount(0)
    expect(await offset('#sample')).toBeCloseTo(before, 2)

    await page.locator('#tool_undo').click()
    expect(await offset('#tilt')).toBeCloseTo(before, 2)
    await page.locator('#tool_redo').click()
    await expect(page.locator('#tilt')).toHaveCount(0)
    expect(await offset('#sample')).toBeCloseTo(before, 2)

    const savedOffset = await page.evaluate(() => {
      const saved = window.svgEditor.svgCanvas.getSvgString()
      const doc = new DOMParser().parseFromString(saved, 'image/svg+xml')
      return doc.getElementById('sample').transform.baseVal.getItem(0).matrix.f
    })
    expect(savedOffset).toBeCloseTo(before, 2)
  })

  test('ungroup preserves a rotation preceded by a child translation', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480">
      <g id="rotatedGroup" transform="rotate(45,180,160)">
        <path id="translatedPath" transform="translate(20,10) rotate(20,120,120)"
          d="M 100,110 L 140,110 L 140,150 L 110,150 Z" fill="blue"/>
      </g>
    </svg>`)

    const path = page.locator('#translatedPath')
    const before = await screenPoints(path)

    await path.click()
    await page.locator('#tool_ungroup').click()
    await expect(page.locator('#rotatedGroup')).toHaveCount(0)

    await expectSamePosition(path, before)
  })

  test('ungroup, undo and redo keep a translated and rotated child group in place', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <g class="layer"><title>Layer 1</title>
        <g id="outer" transform="rotate(-13 240 200)">
          <g id="inner" transform="translate(20 10) rotate(45 180 160)">
            <path id="shape" transform="translate(20 10) rotate(20 120 120)"
              d="M 100,110 L 140,110 L 140,150 L 110,150 Z" fill="blue"/>
          </g>
        </g>
      </g>
    </svg>`)

    const path = page.locator('#inner > #shape')
    const before = await screenPoints(path)
    const nested = page.locator('.layer > #outer > #inner')
    const expectUngrouped = async () => {
      await expect(page.locator('#outer')).toHaveCount(0)
      await expect(page.locator('.layer > #inner')).toHaveCount(1)
      await expectSamePosition(path, before)
    }

    await nested.locator('#shape').click()
    await page.locator('#tool_ungroup').click()
    await expectUngrouped()

    await page.locator('#tool_undo').click()
    await expect(nested).toHaveCount(1)
    await expectSamePosition(path, before)

    await page.locator('#tool_redo').click()
    await expectUngrouped()
  })

  test('undo and redo a rotation after entering the rotated group', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <g class="layer"><title>Layer 1</title>
        <g id="turnedGroup">
          <rect id="wide" x="100" y="100" width="100" height="40" fill="red"/>
          <rect id="square" x="250" y="100" width="40" height="40" fill="blue"/>
        </g>
      </g>
    </svg>`)
    const wide = page.locator('#wide')
    const angle = () => wide.evaluate(element => {
      const { a, b } = element.getCTM()
      return Math.round(Math.atan2(b, a) * 180 / Math.PI)
    })

    await wide.click()
    await page.locator('#angle').evaluate(el => {
      const input = el.shadowRoot.querySelector('elix-number-spin-box')
      input.value = '45'
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await wide.dblclick()
    await expect(page.locator('#cur_context_panel')).toContainText('turnedGroup')
    expect(await page.locator('#turnedGroup').getAttribute('transform')).toBeNull()
    expect(await angle()).toBe(45)

    // The first Undo gives the rotation back to the group and leaves it
    await page.locator('#tool_undo').click()
    await expect(page.locator('#cur_context_panel')).toBeHidden()
    expect(await page.locator('#turnedGroup').getAttribute('transform')).toMatch(/^rotate\(45\b/)
    expect(await wide.getAttribute('transform')).toBeNull()
    await page.locator('#tool_undo').click()
    expect(await angle()).toBe(0)

    await page.locator('#tool_redo').click()
    expect(await angle()).toBe(45)
    await page.locator('#tool_redo').click()
    expect(await angle()).toBe(45)
    expect(await page.locator('#turnedGroup').getAttribute('transform')).toBeNull()

    await page.locator('#tool_undo').click()
    await wide.click()
    expect(await page.evaluate(() =>
      window.svgEditor.svgCanvas.getSelectedElements().map(el => el.id))).toEqual(['turnedGroup'])
  })

  test('ungroup keeps the rectangles in place and the arrow keys move them together', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480">
      <g id="testGroup" transform="translate(100,100)">
        <rect id="rect1" x="0" y="0" width="50" height="50" fill="red"/>
        <rect id="rect2" x="60" y="0" width="50" height="50" fill="blue"/>
        <rect id="rect3" x="120" y="0" width="50" height="50" fill="green"/>
      </g>
    </svg>`)

    const rects = ['#rect1', '#rect2', '#rect3'].map(id => page.locator(id))
    const boxes = () => Promise.all(rects.map(rect => rect.boundingBox()))
    const before = await boxes()

    await page.locator('#testGroup #rect1').click()
    await page.locator('#tool_ungroup').click()
    await expect(page.locator('#testGroup')).toHaveCount(0)
    expect(await boxes()).toEqual(before)

    // Grid snapping moves the whole selection by 10 units per key press.
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('ArrowRight')
    }
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('ArrowDown')
    }

    for (const [i, rect] of rects.entries()) {
      const after = await rect.boundingBox()
      expect(after.x - before[i].x).toBeCloseTo(50, 0)
      expect(after.y - before[i].y).toBeCloseTo(50, 0)
      const transform = await rect.getAttribute('transform')
      expect((transform?.match(/translate/g) ?? []).length).toBeLessThanOrEqual(1)
    }
  })
})

for (const [transform, zoom] of [['translate(160 0)', 1], ['translate(100 20) scale(1.5)', 1.25]]) {
  test(`drag selection matches a click inside a group with ${transform}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer"><title>Shapes</title>
        <g id="pair" transform="${transform}">
          <rect id="target" x="40" y="80" width="60" height="60" fill="red"/>
          <rect id="other" x="200" y="80" width="60" height="60" fill="blue"/>
        </g>
      </g>
    </svg>`)
    await page.evaluate(zoom => {
      window.svgEditor.svgCanvas.setZoom(zoom)
      window.svgEditor.updateCanvas(true)
    }, zoom)
    const target = page.locator('#target')
    await target.dblclick()
    await expect(page.locator('#cur_context_panel')).toContainText('pair')
    const selected = () => page.evaluate(() =>
      window.svgEditor.svgCanvas.getSelectedElements().map(el => el.id))
    await target.click()
    expect(await selected()).toEqual(['target'])
    const outline = page.locator('[id^="selectedBox"]:visible')
    await expect(outline).toHaveCount(1)
    const clickBox = await outline.boundingBox()

    const drag = async (x, y, width, height, expected) => {
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + width, y + height, { steps: 4 })
      expect(await selected()).toEqual(expected)
      await page.mouse.up()
      expect(await selected()).toEqual(expected)
    }
    const { x, y, width, height } = await target.boundingBox()
    // The blue rectangle's local bounds overlap the red one's drawing bounds.
    await drag(x - 15, y - 15, width + 30, height + 30, ['target'])
    await expect(outline).toHaveCount(1)
    expect(await outline.boundingBox()).toEqual(clickBox)

    await drag(x + width + 20, y, 25, 25, [])
    await expect(outline).toHaveCount(0)
    await drag(x + width + 15, y + height + 15, -width - 30, -height - 30, ['target'])
    expect(await outline.boundingBox()).toEqual(clickBox)
  })
}

for (const { name, back = 1, front = 1, link, grid, css, zoom = 1 } of [
  { name: 'on a scaled layer', front: 2 },
  { name: 'above a scaled background', back: 2 },
  { name: 'inside a scaled link', front: 2, link: 0.5 },
  { name: 'above a 10x background', back: 10 },
  { name: 'on the drawing grid above a scaled background', back: 2, grid: true },
  { name: 'on the drawing grid at 150% zoom', grid: true, zoom: 1.5 },
  { name: 'on a layer with a CSS scale property', css: true }
]) {
  const parcel = '<g id="parcel"><rect x="100" y="80" width="40" height="20" fill="green"/></g>'
  test(`dragging artwork follows the pointer ${name}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      ${css ? '<style>#front { scale: 2 }</style>' : ''}
      <g class="layer" transform="scale(${back})"><title>Back</title><circle cx="20" cy="20" r="5"/></g>
      <g id="front" class="layer" transform="scale(${front})"><title>Front</title>
        ${link ? `<a transform="scale(${link})">${parcel}</a>` : parcel}
      </g>
    </svg>`)
    await page.evaluate(({ snap, scale }) => {
      const canvas = window.svgEditor.svgCanvas
      canvas.setCurrentLayer('Front')
      canvas.setConfig({ gridSnapping: snap, snappingStep: 10 })
      if (scale !== 1) {
        canvas.setZoom(scale)
        window.svgEditor.updateCanvas(true)
      }
    }, { snap: Boolean(grid), scale: zoom })
    const shape = page.locator('#svgcontent #parcel')
    const { x, y, width, height } = await shape.boundingBox()
    const expectOffset = async (dx, dy) => {
      const box = await shape.boundingBox()
      expect(box.x - x).toBeCloseTo(dx, 0)
      expect(box.y - y).toBeCloseTo(dy, 0)
    }
    if (css) expect(width).toBeCloseTo(80, 0)
    const dx = css ? 6 : 30 * zoom
    const startX = x + width / 2 - (grid ? 3 : 0)
    const startY = y + height / 2
    const dy = css ? 0 : (grid ? 10 * zoom : 12)
    await page.mouse.move(startX, startY)
    await page.mouse.down()
    await page.mouse.move(startX + dx, startY + dy, { steps: 3 })
    await expectOffset(dx, dy)
    await page.mouse.up()
    await expectOffset(dx, dy)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
    await expectOffset(0, 0)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
    await expectOffset(dx, dy)
  })
}
