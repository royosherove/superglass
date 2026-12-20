import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readIconSet } from '../../art/check'
import { drawableConcepts, grammarFamilies } from '../../art/grammar'
import { isExtensionId } from '../id'
import { packIconSet, packOfSetId, packSetId, setFilesMost, setNameTaken } from './packIconSet'

/** The icon set of a pack: the texts of its folder `iconSet/` read as the content that the registry takes. */

const AGENT = readFileSync(new URL('../../../builtin/slate/iconSet/agent.svg', import.meta.url), 'utf8')
const GRAMMAR = { paper: '#ffffff', ink: '#1b2a4a' }
const grammarText = JSON.stringify(GRAMMAR)

describe('the icon set of a pack', () => {
  it('gives the content that the one check of an icon set gives of the same pictures and grammar', () => {
    const read = packIconSet({ grammar: grammarText, pictures: [{ name: 'agent', svg: AGENT }] })
    expect(read.problems).toEqual([])
    expect(read.content).toEqual(readIconSet({ pictures: { agent: AGENT }, grammar: GRAMMAR }).content)
    expect(Object.keys(read.content?.pictures ?? {})).toEqual(['agent'])
    expect(read.content?.grammar).toMatchObject(GRAMMAR)
  })

  it('takes a set of a grammar alone and a set of pictures alone', () => {
    expect(packIconSet({ grammar: grammarText, pictures: [] })).toMatchObject({ content: { pictures: {} }, problems: [] })
    const drawn = packIconSet({ grammar: null, pictures: [{ name: 'agent', svg: AGENT }] })
    expect(drawn.problems).toEqual([])
    expect(drawn.content?.grammar).toBeUndefined()
  })

  it('leaves a set with no file at all', () => {
    expect(packIconSet({ grammar: null, pictures: [] }).content).toBeNull()
  })

  it('leaves a set whose grammar.json is not JSON, and says so', () => {
    expect(packIconSet({ grammar: '{ "paper": ', pictures: [{ name: 'agent', svg: AGENT }] })).toEqual({ content: null, problems: ['"iconSet/grammar.json" is not JSON.'] })
  })

  it('leaves a set with a picture that the one check faults, and says the picture by its file and how a set keeps one: no name of what the picture says', () => {
    const strange = AGENT.replace('<svg', '<svg madeuproot="1"').replace('<path', '<madeuptag madeupattr="1"/><path')
    expect(readIconSet({ pictures: { agent: strange } }).problems.join(' ')).toMatch(/madeuproot.*madeupattr|madeuptag/)
    const read = packIconSet({ grammar: grammarText, pictures: [{ name: 'agent', svg: strange }, { name: 'queue', svg: AGENT.replace('<path', '<g><path').replace('</svg>', '</g></svg>') }] })
    const keeps = 'is not written as a set keeps a picture: in the artwork format alone, its root saying xmlns, viewBox, data-height and data-label and nothing else, with a body, no transform, sides of 40 to 260 units, and 24 elements and 12,000 characters at the most.'
    expect(read).toEqual({ content: null, problems: [`"iconSet/agent.svg" ${keeps}`, `"iconSet/queue.svg" ${keeps}`] })
  })

  it('counts the keys of grammar.json that no grammar has and the names in its frames that are no family, names none of them, and says the rest as the one check does', () => {
    const [family] = grammarFamilies()
    const said = { ...GRAMMAR, pen: 'thick', madeupone: 1, madeuptwo: { madeupthree: 2 }, frames: { [family]: 'circle', else: 'square', madeupfour: 'circle', madeupfive: 'madeupsix' } }
    const read = packIconSet({ grammar: JSON.stringify(said), pictures: [{ name: 'agent', svg: AGENT }] })
    expect(read.content).toBeNull()
    expect(read.problems).toEqual([
      'The grammar says 2 fields that a grammar does not have. Its fields: paper, ink, pen, dash, corner, frames, sign.',
      `The grammar's "frames" says 2 names that are no family of concepts. Families: ${grammarFamilies().join(', ')}; and "else" for the rest.`,
      ...readIconSet({ grammar: { ...GRAMMAR, pen: 'thick' } }).problems,
    ])
    expect(read.problems.join(' ')).not.toContain('madeup')
    expect(read.problems.at(-1)).toContain('"pen"')
  })

  it('takes a grammar whose every key is one that a grammar has, as the one check does', () => {
    const [family] = grammarFamilies()
    const said = { ...GRAMMAR, corner: 4, frames: { [family]: 'circle', else: 'square' } }
    expect(packIconSet({ grammar: JSON.stringify(said), pictures: [] })).toEqual(readIconSet({ grammar: said }))
  })

  it('leaves a set that holds two files of one name', () => {
    const read = packIconSet({ grammar: null, pictures: [{ name: 'agent', svg: AGENT }, { name: 'agent', svg: AGENT }] })
    expect(read).toEqual({ content: null, problems: ['Two files of the set are named "agent": a concept has one picture.'] })
  })

  it('reads a file of the name of an object\'s own parts as a concept that is not there', () => {
    const read = packIconSet({ grammar: null, pictures: [{ name: '__proto__', svg: AGENT }, { name: 'constructor', svg: AGENT }] })
    expect(read.content).toBeNull()
    expect(read.problems.filter((problem) => problem.startsWith('There is no concept'))).toHaveLength(2)
  })

  it('holds a folder to one file a concept that a set can draw, and the grammar', () => {
    expect(setFilesMost()).toBe(drawableConcepts().length + 1)
  })

  it('says that a name is taken where a set that ships or Classic shapes has it, in any capitals', () => {
    expect(['Slate', 'slate', ' SLATE ', 'Icon tiles', 'Classic shapes', 'classic  shapes'].map(setNameTaken)).toEqual([true, true, true, true, true, true])
    expect(['Slate two', 'Mine', ''].map(setNameTaken)).toEqual([false, false, false])
  })

  it('holds a name by its letters and digits: a sign between them, a mark that nobody sees and a letter of a wide form do not make it another name', () => {
    const wide = `${String.fromCodePoint(0xff33)}late`
    const unseen = `Sl${String.fromCodePoint(0x200b)}ate`
    expect(['S-l-a-t-e', 'Slate!', 'Icon_tiles', wide, unseen].map(setNameTaken)).toEqual([true, true, true, true, true])
  })
})

describe('the id that the icon set of a pack goes by', () => {
  it('is x- and the folder\'s name, an id that an extension can have too, for every name that a pack\'s shapes can be kept under', () => {
    expect(packSetId('hello')).toBe('x-hello')
    for (const folder of ['a', '9-lives', 'a'.repeat(30)]) {
      const id = packSetId(folder)
      expect(isExtensionId(id), folder).toBe(true)
      expect(packOfSetId(id ?? ''), folder).toBe(folder)
    }
  })

  it('is none for a folder whose name cannot stand in an id, and no pack is named by an id that is not made so', () => {
    for (const folder of ['', 'Hello', 'a.b', '-a', 'a b', 'a'.repeat(31), '__proto__']) expect(packSetId(folder), folder).toBeNull()
    for (const id of ['hello', 'x-', 'x--a', 'x-Hello', 'x-hello.router', 'X-hello', ` x-hello`, `x-${'a'.repeat(31)}`]) expect(packOfSetId(id), id).toBeNull()
  })
})
