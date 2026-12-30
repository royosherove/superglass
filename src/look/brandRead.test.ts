import { describe, expect, it } from 'vitest'
import { judgeSentArtwork } from '../api/sentArtwork'
import { MEASURED } from '../files/fontCut'
import { fontKeptSays, keptOfBrand } from './brand'
import { BRAND_FORMAT, BRAND_LIMITS, picturesLeftSay, readBrand, readBrandKept, readBrandText } from './brandRead'
import { brandOf, CRUMB, file, HEAVY_PICTURE, read } from './testing/brandsMadeUp'

const faultsOf = (parts: object): string[] => read(file(parts)).faults
const rule = (style: object, where: object = {}): object => ({ shapes: [{ where, style }] })
const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect x="4" y="4" width="32" height="32" fill="#4a1d3f"/></svg>'

describe('a brand as it is read', () => {
  it('its own names of colours, whatever their capitals, and the names of the app stand as digits', () => {
    const brand = brandOf(CRUMB)
    expect(brand.colours).toEqual({ plum: '#4a1d3f', oat: '#f7f1e5', rust: '#b5482a' })
    expect(brand.settings).toEqual({ background: '#f7f1e5' })
    expect(brand.shapes?.map(({ style }) => style)).toEqual([{ fill: '#4a1d3f', textColor: '#ffffff' }, { fill: '#b5482a' }, { fill: null, stroke: '#4a1d3f' }])
    expect(brand.font).toEqual({ name: 'Kettle Sans', regular: 'KettleSans.ttf' })
  })

  it('a name of its own goes before the same name of the app', () => {
    expect(brandOf(file({ colours: { teal: '#004040' }, ...rule({ fill: 'teal' }) })).shapes?.[0].style.fill).toBe('#004040')
  })

  it('read once more it is the same, and so is what a drawing keeps of it, which has no picture', () => {
    const brand = brandOf({ ...CRUMB, pictures: { logo: LOGO } })
    expect(Object.keys(brand.pictures ?? {})).toEqual(['logo'])
    expect(brandOf(file(brand))).toEqual(brand)
    const kept = keptOfBrand(brand, 'crumb')
    expect(kept).not.toHaveProperty('pictures')
    expect(readBrandKept(JSON.parse(JSON.stringify(kept)))).toEqual({ brand: kept, faults: [], warnings: [] })
  })

  it('a value that takes a word off is null', () => {
    const words = { dash: 'solid', font: 'none', iconMode: 'none', glow: 0, radius: 0, corner: 'round', frame: 'whole', titleAs: 'corner', labelMode: null, markColor: null }
    expect(brandOf(file(rule(words))).shapes?.[0].style).toEqual(Object.fromEntries(Object.keys(words).map((word) => [word, null])))
  })

  it('needs its three first words and nothing else', () => {
    expect(brandOf(file({}))).toEqual({ name: 'Crumb & Kettle' })
    expect(read({ ...CRUMB, format: 'recipe' }).faults).toEqual([`This is no brand: "format" must be "${BRAND_FORMAT}".`])
    expect(read({ ...CRUMB, version: 2 })).toEqual({ faults: ['"version" must be 1: this copy reads no other.'], warnings: [] })
    expect(read({ ...CRUMB, name: undefined }).faults).toEqual(['"name" is required: what the brand is called.'])
  })
})

describe('what is wrong with a brand', () => {
  it('is told together, each with its place, and the rest is read', () => {
    const { brand, faults } = read(file({ settings: { background: 'mauve', gridStyle: 'dots' }, shapes: [{ where: { kind: 'zone' }, style: { fill: 'plumb', stroke: 'red' } }, { where: { kind: 'zoen' }, style: { bold: true } }], start: { look: 'below' } }))
    expect(faults).toHaveLength(4)
    for (const [at, place] of ['"settings.background"', '"shapes[0].style.fill"', '"shapes[1].where.kind"', '"start.look"'].entries()) expect(faults[at]).toContain(place)
    expect(brand?.settings).toEqual({ gridStyle: 'dots' })
    expect(brand?.shapes).toEqual([{ where: { kind: ['zone'] }, style: { stroke: '#e5383b' } }])
  })

  it('a rule asks for what a shape is, never for its name, its place or its colour', () => {
    for (const word of ['label', 'labelMatches', 'layer', 'in', 'fill', 'connected']) expect(faultsOf(rule({ fill: 'red' }, { [word]: 'x' }))[0]).toContain('A rule of a brand asks for what a shape is')
    expect(faultsOf(rule({ fill: 'red' }, { not: { not: {} } }))[0]).toContain('unknown field "shapes[0].where.not.not"')
    expect(faultsOf({ shapes: [{ style: { fill: 'red' } }] })).toEqual(['"shapes[0].where" is required: {} is every shape.'])
  })

  it('what belongs to one shape, and what a connector means, are no part of a brand', () => {
    for (const word of ['picture', 'prompt', 'inks']) expect(faultsOf(rule({ [word]: 'x' }))[0]).toContain('It belongs to one shape')
    for (const word of ['dash', 'arrowStart', 'arrowEnd']) expect(faultsOf({ connectors: { [word]: 'dashed' } })[0]).toContain('It says what a connector means')
  })

  it('a gradient has both of its colours and no third beside them', () => {
    expect(brandOf(file(rule({ fillFrom: 'red', fillTo: 'blue', fillDirection: 'right' }))).shapes?.[0].style).toEqual({ fillFrom: '#ff6b63', fillTo: '#3d6dff', fillDirection: 'right' })
    for (const style of [{ fillFrom: 'red' }, { fillDirection: 'up' }, { fill: 'red', fillFrom: 'red', fillTo: 'blue' }, { fillFrom: 'red', fillTo: null }]) {
      const { brand, faults } = read(file(rule(style)))
      expect(faults).toHaveLength(1)
      expect(faults[0]).toContain('are the two colours of a gradient')
      expect(brand?.shapes?.[0].style).not.toHaveProperty('fillFrom')
    }
    expect(faultsOf({ settings: { backgroundFrom: 'white' } })[0]).toContain('"settings.backgroundFrom"')
  })

  it('a sheet is solid or outline only, and a glow too faint to show is none', () => {
    const { brand, faults } = read(file({ layers: { solid: 1, outlineOnly: true, sheetGlow: 0.001 } }))
    expect(faults).toEqual(['"layers.outlineOnly" and "layers.solid" cannot both be set: a sheet that is outline only has no surface.'])
    expect(brand?.layers).toEqual({ outlineOnly: true, sheetGlow: null })
  })

  it('a font is named, and its files lie beside the brand by their bare names', () => {
    for (const regular of ['../Kettle.ttf', 'fonts/Kettle.ttf', '.Kettle.ttf', 'Kettle.woff2', 'Kettle.otf', 'C:\\Kettle.ttf']) expect(faultsOf({ font: { name: 'Kettle Sans', regular } })[0]).toContain('bare name of a .ttf or .woff file')
    expect(faultsOf({ font: { regular: 'Kettle.ttf' } })[0]).toContain('"font.name" is required')
  })

  it('what a font file was read to is kept by a drawing alone, for the cuts that have a file', () => {
    const cut = { hash: 'a1'.repeat(32), widths: [[0x41, [600, 610]]] }
    const font = { name: 'Kettle Sans', regular: 'KettleSans.ttf', cuts: { regular: cut } }
    expect(readBrandKept({ name: 'Crumb', font })).toEqual({ brand: { name: 'Crumb', font }, faults: [], warnings: [] })
    expect(readBrandKept({ name: 'Crumb', font: { ...font, cuts: { regular: cut, bold: cut } } }).brand?.font).toEqual(font)
    const wrong = readBrandKept({ name: 'Crumb', font: { ...font, cuts: { regular: { ...cut, widths: [[0x41, [9_000]]] } } } })
    expect(wrong).toEqual({ brand: { name: 'Crumb', font: { name: 'Kettle Sans', regular: 'KettleSans.ttf' } }, faults: ['"font.cuts.regular" does not say how wide the letters of a font are.'], warnings: [] })
    expect(faultsOf({ font })[0]).toContain('cuts')
  })

  it('a brand as large as one may be is kept whole beside the widths of its font', () => {
    const cut = { hash: 'a1'.repeat(32), widths: MEASURED.flatMap(([first, last]) => Array.from({ length: Math.ceil((last - first + 1) / 2) }, (_, n) => [first + n * 2, [4_000]])) }
    const font = { name: 'Kettle Sans', regular: 'KettleSans.ttf', bold: 'KettleSans-Bold.ttf', cuts: { regular: cut, bold: cut } }
    const { cuts: _cuts, ...written } = font
    const ofLength = (extra: number, said: object): object => {
      const brand = { name: 'Crumb', font: said, shapes: '' }
      return { ...brand, shapes: 'x'.repeat(BRAND_LIMITS.bytes + extra - JSON.stringify({ ...brand, font: written }).length) }
    }
    expect(readBrandKept(ofLength(0, font)).brand?.font).toEqual(font)
    for (const large of [ofLength(1, font), ofLength(1, written)]) expect(readBrandKept(large).brand).toBeUndefined()
  })

  it('a picture is judged as a sent picture is, and the one that is kept is the judged one', () => {
    const active = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" onload="x()"><script>x()</script><rect width="40" height="40" fill="#4a1d3f"/></svg>`
    const logo = brandOf(file({ pictures: { logo: active } })).pictures?.logo
    expect(logo).toContain('<rect')
    expect(logo).not.toMatch(/script|onload/)
    expect(faultsOf({ pictures: { logo: 'no picture' } })[0]).toContain('"pictures.logo" cannot be used')
  })
})

describe('the pictures of a brand', () => {
  /** A judge that takes each picture as it is and draws so many steps for it. */
  const judgeOf = (steps: number, asked: string[]) => (svg: string, work: { left: number }) => {
    asked.push(svg)
    work.left -= steps
    return { artSvg: svg, warnings: [] }
  }

  it('share one bound of work: the logo is judged first wherever it stands, and what comes past the bound is left out by its name', () => {
    const asked: string[] = []
    const { brand, faults, picturesLeft } = readBrand(file({ pictures: { seal: 'the seal', Sign: 'the sign', awning: 'the awning', logo: 'the logo' } }), judgeOf(BRAND_LIMITS.work / 2, asked))
    expect(asked).toEqual(['the logo', 'the seal'])
    expect([faults, picturesLeft]).toEqual([[], ['sign', 'awning']])
    // They stand in the order in which they were written.
    expect(Object.entries(brand?.pictures ?? {})).toEqual([['seal', 'the seal'], ['logo', 'the logo']])
    expect(picturesLeftSay(picturesLeft)).toBe('2 pictures of the brand are left out: "sign", "awning". Together its pictures ask for more work than a brand may: simplify them in a drawing tool.')
  })

  it('are all judged where they are as light as a logo is, and nothing is said', () => {
    const { brand, picturesLeft } = read(file({ pictures: Object.fromEntries(Array.from({ length: BRAND_LIMITS.pictures }, (_, at) => [`p${at}`, LOGO])) }))
    expect([Object.keys(brand?.pictures ?? {}).length, picturesLeft, picturesLeftSay()]).toEqual([BRAND_LIMITS.pictures, undefined, ''])
  })

  it('of which each draws what one picture may are two at the most, and the logo is one of them', () => {
    const { brand, picturesLeft } = read(file({ pictures: Object.fromEntries(['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'logo'].map((name) => [name, HEAVY_PICTURE])) }))
    expect(brand?.pictures).toHaveProperty('logo')
    expect(picturesLeft?.length).toBeGreaterThanOrEqual(BRAND_LIMITS.pictures - 2)
  })
})

describe('a brand of a stranger', () => {
  it('its name is one line of plain text', () => {
    const [esc, bell, turn, end] = [0x1b, 0x07, 0x202e, 0x2028].map((code) => String.fromCodePoint(code))
    const { name } = brandOf(file({ name: `${turn}Crumb${esc}[2J\n& ${bell}Kettle${end}` }))
    for (const mark of [esc, bell, end, '\n']) expect(name).not.toContain(mark)
    // A mark that turns the order of a line is kept in a name, as in every name, and written out where a sentence says it.
    expect(fontKeptSays({ name })).not.toContain(turn)
    expect(fontKeptSays({ name })).toContain('\\u202eCrumb')
  })

  it('its keys are asked as its own alone', () => {
    const { brand, faults } = readBrandText(JSON.stringify(CRUMB).replace('"plum":', '"__proto__":{"red":"#000000"},"constructor":"#010203","plum":'), judgeSentArtwork)
    expect(faults).toHaveLength(1)
    expect(faults[0]).toContain('"colours" holds a name that cannot be used')
    expect(brand?.colours?.constructor).toBe('#010203')
    expect(Object.getPrototypeOf(brand?.colours)).toBe(Object.prototype)
    expect(Object.hasOwn(Object.prototype, 'red')).toBe(false)
    expect(read(Object.create(CRUMB)).faults[0]).toContain('This is no brand')
    expect(faultsOf(rule({ fill: 'constructor' }))).toHaveLength(1)
  })

  it('every count is held before what it counts is read', () => {
    const { colours, rules, values, pictures } = BRAND_LIMITS
    const many = <T>(count: number, make: (at: number) => T): T[] => Array.from({ length: count }, (_, at) => make(at))
    const table = (count: number, value: unknown): object => Object.fromEntries(many(count, (at) => [`c${at}`, value]))
    expect(faultsOf({ colours: table(colours, '#123456') })).toEqual([])
    expect(faultsOf({ shapes: many(rules, () => ({ where: {}, style: {} })) })).toEqual([])
    // Each entry is wrong too: none of them is told.
    expect(faultsOf({ colours: table(colours + 1, 7) })).toEqual([`"colours" holds ${colours + 1} entries; a brand takes ${colours} at most.`])
    expect(faultsOf({ shapes: many(rules + 1, () => 7) })).toEqual([`"shapes" holds ${rules + 1} rules; a brand takes ${rules} at most.`])
    expect(faultsOf({ pictures: table(pictures + 1, 7) })).toEqual([`"pictures" holds ${pictures + 1} entries; a brand takes ${pictures} at most.`])
    expect(faultsOf(rule({}, { state: many(values + 1, () => 7) }))).toEqual([`"shapes[0].where.state" holds ${values + 1} values; a rule of a brand takes ${values} at most.`])
  })

  it('its text is held to its bytes, and what is no JSON, no object or nested without end is said in one sentence', () => {
    const tooLarge = ['A brand holds 64 KB at most, its pictures too. A font is a file beside it.']
    // Fewer letters than the limit, and more bytes.
    expect(readBrandText(JSON.stringify(file({ note: String.fromCodePoint(0x20ac).repeat(30_000) })), judgeSentArtwork).faults).toEqual(tooLarge)
    expect(read(file({ note: 'x'.repeat(BRAND_LIMITS.bytes) })).faults).toEqual(tooLarge)
    expect(readBrandText('{ "format": ', judgeSentArtwork).faults).toEqual(['A brand is JSON, and this text cannot be read as JSON.'])
    for (const value of [null, 'brand', 7, []]) expect(read(value).faults).toHaveLength(1)
    let deep: unknown = 1
    for (let at = 0; at < 200_000; at += 1) deep = [deep]
    expect(read(file({ deep })).faults).toHaveLength(1)
  })

  it('a brand in which everything is wrong ends the reading', () => {
    const { brand, faults } = read(file({ shapes: Array.from({ length: 100 }, () => ({ where: { concept: 'databsae' }, style: { fill: 7, stroke: 7 } })) }))
    expect(brand).toBeUndefined()
    expect(faults).toHaveLength(BRAND_LIMITS.faults + 1)
    expect(faults.at(-1)).toBe('The reading ended here: there may be more.')
  })
})

describe('what is laid otherwise than it is written', () => {
  it('a colour of words that does not read beside a shape or on its fill, and a line that is not seen on the canvas', () => {
    const { warnings } = read(file({ settings: { background: '#f7f1e5' }, shapes: [{ where: {}, style: { textColor: 'white' } }, { where: {}, style: { fill: '#f0f0f0', textColor: 'white' } }], connectors: { color: '#fdfaf2' } }))
    expect(warnings).toEqual([
      'Rule 1 sets "textColor" #ffffff: a name that stands beside its shape on #f7f1e5 is not readable in it, and gets the automatic ink there. For the picture on the shape: "markColor".',
      'Rule 2 sets "textColor" #ffffff: a name that stands beside its shape on #f7f1e5 is not readable in it, and gets the automatic ink there. For the picture on the shape: "markColor".',
      'Rule 2 sets "textColor" #ffffff: a name on the fill #f0f0f0 is not readable in it, and gets the automatic ink there.',
      '"connectors" sets "color" #fdfaf2: a line on #f7f1e5 is not seen in it, and gets the automatic ink there.',
    ])
    expect(read(file({ settings: { background: '#10201a' }, ...rule({ textColor: 'white' }) })).warnings).toEqual([])
  })
})
