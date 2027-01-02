import * as units from '../../packages/svgcanvas/core/units.js'

describe('units', function () {
  /**
   * Set up tests, supplying mock data.
   * @returns {void}
   */
  beforeEach(() => {
    document.body.textContent = ''
    const anchor = document.createElement('div')
    anchor.id = 'anchor'
    anchor.style.visibility = 'hidden'

    const elementsContainer = document.createElement('div')
    elementsContainer.id = 'elementsContainer'

    const uniqueId = document.createElement('div')
    uniqueId.id = 'uniqueId'
    uniqueId.style.visibility = 'hidden'

    const nonUniqueId = document.createElement('div')
    nonUniqueId.id = 'nonUniqueId'
    nonUniqueId.style.visibility = 'hidden'

    elementsContainer.append(uniqueId, nonUniqueId)

    document.body.append(anchor, elementsContainer)

    units.init(
      /**
      * @implements {module:units.ElementContainer}
      */
      {
        getBaseUnit () { return 'cm' },
        getHeight () { return 600 },
        getWidth () { return 800 },
        getRoundDigits () { return 4 },
        getElement (elementId) { return document.getElementById(elementId) }
      }
    )
  })

  it('reads opacity as a fraction without rounding or accepting unrelated units', () => {
    for (const [value, expected] of [
      [' 25% ', 0.25], ['.8%', 0.008], ['5e-3', 0.005], ['0', 0],
      ['0.', 0], ['1.e-1', 0.1], ['1e-1', 0.1], ['0.0', 0],
      ['+25.%', 0.25], ['.e1', 1], ['.', 1], ['1.e-', 1], ['0..5', 1],
      ['-2%', 0], ['150%', 1], ['0.5px', 1], ['inherit', 1], [null, 1]
    ]) {
      expect(units.parseOpacity(value)).toBe(expected)
    }
  })

  it('Test svgedit.units package', function () {
    assert.ok(units)
    assert.equal(typeof units, typeof {})
  })

  it('Test svgedit.units.shortFloat()', function () {
    assert.ok(units.shortFloat)
    assert.equal(typeof units.shortFloat, typeof function () { /* empty fn */ })

    const { shortFloat } = units
    assert.equal(shortFloat(0.00000001), 0)
    assert.equal(shortFloat(1), 1)
    assert.equal(shortFloat(3.45678), 3.4568)
    assert.equal(shortFloat(1.23443), 1.2344)
    assert.equal(shortFloat(1.23455), 1.2346)
  })

  it('Test svgedit.units.isValidUnit()', function () {
    assert.ok(units.isValidUnit)
    assert.equal(typeof units.isValidUnit, typeof function () { /* empty fn */ })

    const { isValidUnit } = units
    assert.ok(isValidUnit('width', '0'))
    assert.ok(isValidUnit('width', '1'))
    assert.ok(isValidUnit('width', '1.1'))
    assert.ok(isValidUnit('width', '-1.1'))
    assert.ok(isValidUnit('width', '.6mm'))
    assert.ok(isValidUnit('width', '-.6cm'))
    assert.ok(isValidUnit('width', '6000in'))
    assert.ok(isValidUnit('width', '6px'))
    assert.ok(isValidUnit('width', '6.3pc'))
    assert.ok(isValidUnit('width', '-0.4em'))
    assert.ok(isValidUnit('width', '-0.ex'))
    assert.ok(isValidUnit('width', '40.123%'))

    assert.equal(isValidUnit('id', 'uniqueId', document.getElementById('uniqueId')), true)
    assert.equal(isValidUnit('id', 'newId', document.getElementById('uniqueId')), true)
    assert.equal(isValidUnit('id', 'uniqueId'), false)
    assert.equal(isValidUnit('id', 'Größe_1.a-b'), true)
    assert.equal(isValidUnit('id', 'a\u203Fb\u0301'), true)
    for (const id of ['', '1a', 'a b', 'a:b', '-a', 'a"b', 'a\u00B2', '\u0301a']) assert.equal(isValidUnit('id', id), false, id)
    assert.equal(isValidUnit('id', 'uniqueId', document.getElementById('nonUniqueId')), false)
  })

  it('Test svgedit.units.convertUnit()', function () {
    assert.ok(units.convertUnit)
    assert.equal(typeof units.convertUnit, typeof function () { /* empty fn */ })
    // cm in default setup
    assert.equal(units.convertUnit(42), 1.1113)
    assert.equal(units.convertUnit(42, 'px'), 42)
  })

  it('Test svgedit.units.convertUnit() with mm', function () {
    assert.equal(units.convertUnit(42, 'mm'), 11.1125)
  })

  it('Test svgedit.units.convertUnit() with in', function () {
    assert.equal(units.convertUnit(96, 'in'), 1)
  })

  it('Test svgedit.units.convertUnit() with pt', function () {
    const result = units.convertUnit(72, 'pt')
    assert.ok(result > 0)
  })

  it('Test svgedit.units.convertToNum() with uppercase units', function () {
    // isValidUnit accepts uppercase units, so converting them must not give NaN
    assert.equal(units.isValidUnit('width', '10PX'), true)
    assert.equal(units.convertToNum('width', '10PX'), 10)
    assert.equal(units.convertToNum('width', '1IN'), 96)
  })

  it.each(['q', 'Q'])('validates and converts quarter-millimetres written as %s', function (unit) {
    assert.equal(units.isValidUnit('width', `101.6${unit}`), true)
    assert.closeTo(units.convertToNum('width', `101.6${unit}`), 96, 1e-9)
  })

  it('Test svgedit.units.convertToNum() with x2/y2 percentages', function () {
    // x2 is a horizontal attribute (width 800), y2 vertical (height 600)
    assert.equal(units.convertToNum('x2', '50%'), 400)
    assert.equal(units.convertToNum('y2', '50%'), 300)
  })

  it('requires decimal notation for unitless SVG lengths', function () {
    for (const value of ['0x480', '0b11', '0o10', '', '   ', null, false]) {
      assert.equal(units.isValidUnit('width', value), false, String(value))
    }
    for (const value of [0, '0', ' 42 ', '-.25', '+1.5e2', '2E-3']) {
      assert.equal(units.isValidUnit('width', value), true, String(value))
    }
  })

  it('rejects overflowing lengths with and without a unit', function () {
    for (const value of ['1e999', '1e999px', '-1e999mm', '1E999%', Infinity, NaN]) {
      assert.equal(units.isValidUnit('x', value), false, String(value))
    }
    assert.equal(units.isValidUnit('x', '-1.5e2MM'), true)
    assert.equal(units.isValidUnit('x', 0), true)
  })

  it('checks the scaled length and stroke width for overflow', function () {
    assert.equal(units.isValidUnit('width', '1e308in'), false)
    assert.equal(units.isValidUnit('height', '1e308%'), false)
    assert.equal(units.isValidUnit('stroke-width', '1e999px'), false)
    assert.equal(units.isValidUnit('stroke-width', '1e308cm'), false)
    assert.equal(units.isValidUnit('stroke-width', '2.5pt'), true)
    assert.equal(units.isValidUnit('width', '1e308px'), true)
  })

  it('Test svgedit.units.isValidUnit() rejects malformed numbers', function () {
    assert.equal(units.isValidUnit('width', '1.2.3em'), false)
    assert.equal(units.isValidUnit('width', '..em'), false)
    assert.equal(units.isValidUnit('width', '1e3px'), true)
    assert.equal(units.isValidUnit('width', 'Infinity'), false)
    assert.equal(units.isValidUnit('width', '-Infinity'), false)
  })

  it('Test svgedit.units.convertUnit() with pc', function () {
    const result = units.convertUnit(96, 'pc')
    assert.ok(result > 0)
  })
})
