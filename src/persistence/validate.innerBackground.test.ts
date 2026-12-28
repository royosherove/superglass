import { describe, expect, it } from 'vitest'
import { backgroundOf } from '../model/backgroundOf'
import { isHexColor } from '../model/colors'
import { diagramAsDocument } from '../model/diagrams'
import { parseDocument, serializeDocument } from '../model/validate'
import { at, expectSound, handwritten } from './testing/documents'
import type { Raw } from './testing/documents'

/** The background that a diagram inside a shape says in a file: a colour, read as the background of the settings is. */

/** A drawing whose one shape opens a diagram, with this under the word. */
function kiln(background?: unknown, settings: Raw = {}): Raw {
  return handwritten({
    name: 'Kiln',
    settings,
    nodes: { kiln: { layerId: 'l_1', kind: 'roundedBox', label: 'Kiln', position: { x: 0, z: 0 }, explodesTo: 'g_kiln' } },
    diagrams: {
      g_kiln: {
        id: 'g_kiln',
        name: 'Inside the kiln',
        layers: [{ id: 'l_1', name: 'Layer 1', visible: true, locked: false, color: '#5b8cff' }],
        groundLayerId: 'l_1',
        nodes: { rack: { layerId: 'l_1', kind: 'roundedBox', label: 'Rack', position: { x: 0, z: 0 } } },
        edges: {},
        views: [],
        ...(background === undefined ? {} : { background }),
      },
    },
  })
}

const sound = (background?: unknown): Raw => JSON.parse(serializeDocument(parseDocument(kiln(background)).doc)) as Raw
const wordOf = (file: unknown): unknown => parseDocument(file).doc.diagrams?.g_kiln.background
const letters = (...codes: number[]): string => String.fromCodePoint(...codes)

describe('a file keeps the background of a diagram inside a shape', () => {
  it.each(['#14202e', '#1A2', '#C0FFEE'])('%s, letter for letter, with nothing to say, after the name of the diagram', (colour) => {
    const file = sound(colour)
    expect(Object.keys(at(file, 'diagrams', 'g_kiln')).slice(0, 3)).toEqual(['id', 'name', 'background'])
    const { warnings, repairs, kept } = expectSound(file)
    expect([warnings, repairs, kept]).toEqual([[], 0, []])
    const read = parseDocument(file).doc
    expect(read.diagrams?.g_kiln.background).toBe(colour)
    expect(serializeDocument(read)).toBe(serializeDocument(parseDocument(serializeDocument(read)).doc))
    expect(backgroundOf(diagramAsDocument(read, 'g_kiln')!)).toBe(colour)
  })

  it('writes no word where none is said', () => {
    expect(Object.keys(at(sound(), 'diagrams', 'g_kiln'))).not.toContain('background')
  })

  it('leaves the background of the settings as it is', () => {
    expect(parseDocument(sound('#14202e')).doc.settings.background).toBe(parseDocument(sound()).doc.settings.background)
  })
})

describe('what is no colour under that word is left out and said', () => {
  it.each<[string, unknown]>([
    ['a word', 'tomato'],
    ['an empty text', ''],
    ['a number', 7],
    ['yes', true],
    ['a list', ['#14202e']],
    ['an object', { color: '#14202e' }],
    ['a colour of four digits', '#1234'],
    ['a colour with more behind it', `#14202e${letters(0x3b)}position:fixed`],
    ['a call of an address', `url${letters(0x28)}//127.0.0.1/a${letters(0x29)}`],
    ['the end of a mark and the start of another', `#fff${letters(0x22, 0x3e, 0x3c)}script${letters(0x3e)}`],
    ['a colour with a line break in it', `#14202e${letters(10)}#ffffff`],
    ['a colour of wide digits', letters(0x23, 0xff11, 0xff12, 0xff13)],
    ['a text of a hundred thousand letters', `#${'a'.repeat(100_000)}`],
  ])('%s', (_, said) => {
    const read = parseDocument(kiln(said))
    expect(read.doc.diagrams?.g_kiln.background).toBeUndefined()
    const about = read.warnings.filter((warning) => warning.startsWith('Diagram "g_kiln": "background"'))
    expect(about).toHaveLength(1)
    expect(about[0]).toMatch(/^Diagram "g_kiln": "background" was .*, not a colour like "#3d6dff"; ignored\.$/s)
    expect(about[0].length).toBeLessThan(300)
    expect(serializeDocument(read.doc)).not.toContain('"background":null')
    expect(Object.keys(at(JSON.parse(serializeDocument(read.doc)) as Raw, 'diagrams', 'g_kiln'))).not.toContain('background')
  })

  it('a null is no word, as everywhere in a file: it is left out with nothing said', () => {
    const read = parseDocument(kiln(null))
    expect(Object.hasOwn(read.doc.diagrams?.g_kiln ?? {}, 'background')).toBe(false)
    expect(read.warnings.filter((warning) => warning.startsWith('Diagram'))).toEqual([])
  })

  it('blanks round a colour are taken off, and that is said', () => {
    const read = parseDocument(kiln(' #14202e '))
    expect(read.doc.diagrams?.g_kiln.background).toBe('#14202e')
    expect(read.warnings).toContain('Diagram "g_kiln": "background" had spaces around it, which were removed.')
  })

  it('whatever is read is a colour or nothing', () => {
    for (const said of ['#14202e', 'red', '#12', '#1a2', 'transparent', 'auto', '#gggggg']) {
      const word = wordOf(kiln(said))
      expect(word === undefined || isHexColor(word)).toBe(true)
    }
  })
})
