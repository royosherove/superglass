import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { importsOf } from '../testing/imports'
import { withoutComments } from '../testing/quotedTexts'
import { conceptOfReadShape, copiedConcept, copiedShapeName } from './concept'
import { readCopiedShape } from './copied'
import type { Liked, ShapeLists } from './shape'

/** The sign between a shape's name and its pack's. */
const DOT = String.fromCodePoint(183)

/** The shape of the app that a file of the pack says it is like, as the lists of this row know it. */
const SWARM: Liked<string, string> = { kind: 'cloud', group: 'Agents', size: { width: 220, depth: 130, height: 64 }, sim: { delay: 0.5 } }

/** The lists that the row hands the maker: nothing of the app's catalogue is loaded here. */
const LISTS: ShapeLists<string, string> = {
  kinds: ['box', 'cloud', 'cylinder', 'diamond', 'ellipse', 'parallelogram', 'roundedBox'],
  groups: ['Agents', 'Context', 'Environments', 'Tools', 'Workflows'],
  hasGlyph: (name) => name === 'scale',
  shipped: (id) => (id === 'swarm' ? SWARM : undefined),
}

/** A folder's name and a file's name as long as an id takes them: 30 letters and 80. */
const LONG_FOLDER = `grove-${'a'.repeat(24)}`
const LONG_FILE = `sapling-${'b'.repeat(72)}`

const LADDER = JSON.stringify({ name: 'Ladder', hint: 'Reaches the upper branches', group: 'Tools', kind: 'box' })
const PRESS = JSON.stringify({ name: 'Press', hint: 'Turns fruit into juice', group: 'Workflows', kind: 'cylinder', run: { takes: 45, makes: 'result' } })
const PICKER = JSON.stringify({ name: 'Picker', hint: 'Takes the ripe fruit down', like: 'swarm' })

/** Each file of the made-up packs: its folder, its name, its text, its pack's name, and the concept that is made of it. */
const MADE: [folder: string, file: string, text: string, pack: string, concept: string][] = [
  ['orchard', 'ladder', LADDER, 'Orchard kit', `{"id":"x-orchard.ladder","name":"Ladder ${DOT} Orchard kit","group":"Tools","kind":"box","label":"Ladder","hint":"Reaches the upper branches"}`],
  ['orchard', 'picker', PICKER, 'Orchard kit', `{"id":"x-orchard.picker","name":"Picker ${DOT} Orchard kit","group":"Agents","kind":"cloud","label":"Picker","hint":"Takes the ripe fruit down","size":{"width":220,"depth":130,"height":64},"sim":{"delay":0.5},"like":"swarm"}`],
  ['orchard', 'press', PRESS, 'Orchard kit', `{"id":"x-orchard.press","name":"Press ${DOT} Orchard kit","group":"Workflows","kind":"cylinder","label":"Press","hint":"Turns fruit into juice"}`],
  ['orchard', 'weigher', JSON.stringify({ name: 'Weigher', hint: 'Says how much was picked', group: 'Tools', kind: 'ellipse', glyph: 'scale' }), 'Orchard kit', `{"id":"x-orchard.weigher","name":"Weigher ${DOT} Orchard kit","group":"Tools","kind":"ellipse","label":"Weigher","hint":"Says how much was picked","glyph":"scale"}`],
  [
    'orchard',
    'crate',
    JSON.stringify({ name: 'Crate', hint: 'Holds what was picked', group: 'Context', kind: 'parallelogram', label: 'Crate of pears', words: 'bin basket punnet', style: { fill: '#7a5c2e', stroke: '#3d2b12', opacity: 0.85, bold: true } }),
    'Orchard kit',
    `{"id":"x-orchard.crate","name":"Crate ${DOT} Orchard kit","group":"Context","kind":"parallelogram","label":"Crate of pears","hint":"Holds what was picked","style":{"fill":"#7a5c2e","stroke":"#3d2b12","opacity":0.85,"bold":true},"words":"bin basket punnet"}`,
  ],
  [
    'orchard',
    'nursery',
    JSON.stringify({ name: 'Nursery for the young trees of next year', hint: 'Where the young trees stand', group: 'Environments', kind: 'roundedBox' }),
    'Orchard kit',
    `{"id":"x-orchard.nursery","name":"Nursery for the young trees of next year ${DOT} Orchard kit","group":"Environments","kind":"roundedBox","label":"Nursery for the young trees of next year","hint":"Where the young trees stand"}`,
  ],
  [LONG_FOLDER, LONG_FILE, JSON.stringify({ name: 'Sapling', hint: 'A tree in its first year', group: 'Tools', kind: 'diamond' }), 'Grove', `{"id":"x-${LONG_FOLDER}.${LONG_FILE}","name":"Sapling ${DOT} Grove","group":"Tools","kind":"diamond","label":"Sapling","hint":"A tree in its first year"}`],
  ['agent', 'database', JSON.stringify({ name: 'Shed', hint: 'Keeps the tools dry', group: 'Tools', kind: 'box' }), 'Namesakes', `{"id":"x-agent.database","name":"Shed ${DOT} Namesakes","group":"Tools","kind":"box","label":"Shed","hint":"Keeps the tools dry"}`],
]

const made = (folder: string, file: string, text: string, pack = 'Orchard kit') => copiedConcept(folder, { id: file, text }, pack, LISTS)

describe('the concept of a shape of a copied pack', () => {
  it('is made of each file as the page lays it, whole and in the order of its keys', () => {
    for (const [folder, file, text, pack, concept] of MADE) expect(JSON.stringify(made(folder, file, text, pack)?.concept), file).toBe(concept)
  })

  it("comes with the shape's own name, and with what its file says of a run apart from the concept", () => {
    const press = made('orchard', 'press', PRESS)
    expect(press?.own).toBe('Press')
    expect(press?.run).toEqual({ takes: 45, makes: 'result' })
    expect(Object.keys(press?.concept ?? {})).not.toContain('run')
    expect(Object.keys(made('orchard', 'ladder', LADDER) ?? {})).toEqual(['concept', 'own'])
  })

  it('holds a size and a data flow of its own where its file takes them from the shape that it is like', () => {
    const picker = made('orchard', 'picker', PICKER)?.concept
    expect([picker?.size, picker?.sim]).toEqual([SWARM.size, SWARM.sim])
    expect(picker?.size).not.toBe(SWARM.size)
    expect(picker?.sim).not.toBe(SWARM.sim)
  })

  it('is null where the folder or the file can stand in no id, and where the reader refuses the text', () => {
    expect(made('Orchard_Shed', 'ladder', LADDER)).toBeNull()
    expect(made('orchard', 'Basket', LADDER)).toBeNull()
    expect(made('orchard', 'wheel.barrow', LADDER)).toBeNull()
    expect(made('orchard', 'torn', '{ "name": "Torn"')).toBeNull()
    expect(made('orchard', 'ladder', LADDER)).not.toBeNull()
  })

  it('is made of a shape that was read already as it is made of the text of its file', () => {
    for (const [folder, file, text, pack] of MADE) {
      const read = readCopiedShape(file, text, LISTS)
      if (!read.ok) throw new Error(`the reader refused ${file}`)
      expect(conceptOfReadShape(folder, file, read.shape, pack), file).toEqual(made(folder, file, text, pack))
    }
  })

  it('made of a read shape, holds no size and no data flow of that shape, and is null where the names can stand in no id', () => {
    const read = readCopiedShape('picker', PICKER, LISTS)
    if (!read.ok) throw new Error('the reader refused the picker')
    const picker = conceptOfReadShape('orchard', 'picker', read.shape, 'Orchard kit')?.concept
    expect([picker?.size, picker?.sim]).toEqual([read.shape.size, read.shape.sim])
    expect(picker?.size).not.toBe(read.shape.size)
    expect(picker?.sim).not.toBe(read.shape.sim)
    expect(conceptOfReadShape('Orchard_Shed', 'picker', read.shape, 'Orchard kit')).toBeNull()
    expect(conceptOfReadShape('orchard', 'wheel.barrow', read.shape, 'Orchard kit')).toBeNull()
  })

  it("is named by the shape's own name, the sign 183 between two spaces, and the pack's name", () => {
    expect(copiedShapeName('Ladder', 'Orchard kit')).toBe(`Ladder${String.fromCodePoint(32, 183, 32)}Orchard kit`)
  })

  it('is made here alone: the page that lays the shapes reads no file of a pack and makes no id and no name itself', () => {
    const page = 'src/ui/myShapes/copiedShapes.ts'
    const taken = importsOf(page).flatMap((line) => line.takes.match(/\w+/g) ?? [])
    expect(taken).toContain('copiedConcept')
    expect(taken.filter((name) => name === 'copiedShapeId' || name === 'readCopiedShape')).toEqual([])
    const code = withoutComments(page, readFileSync(new URL('../ui/myShapes/copiedShapes.ts', import.meta.url), 'utf8'))
    expect(code).not.toMatch(/\b(?:copiedShapeId|readCopiedShape)\b/)
    expect(code).not.toContain(DOT)
  })
})
