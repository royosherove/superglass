import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readIconSet } from '../../art/check'
import { drawableConcepts } from '../../art/grammar'
import { packIconSet, setFilesMost, setNameTaken } from './packIconSet'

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

  it('leaves a set with a picture that is not in the artwork format', () => {
    const grouped = AGENT.replace('<path', '<g><path').replace('</svg>', '</g></svg>')
    const read = packIconSet({ grammar: null, pictures: [{ name: 'agent', svg: grouped }] })
    expect(read.content).toBeNull()
    expect(read.problems.length).toBeGreaterThan(0)
    expect(read.problems).toEqual(readIconSet({ pictures: { agent: grouped } }).problems)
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
