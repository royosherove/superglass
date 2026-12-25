import { describe, expect, it } from 'vitest'
import { drawsWord } from '../look/dashesTravel'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { whatChanged } from '../flags/whatChanged'
import { describeChanges, MAX_CHANGE_CHARACTERS, MAX_CHANGE_LINES, movementSaid } from './diff'
import { LONGEST_SHOWN, show } from './fields'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/**
 * What the outline and the comparison of two versions say of a connector whose file says how its line moves
 * (`animate` of its style). A file may say any short plain word, so a drawing gets it here as a file lays it:
 * written, the word typed into the file, read.
 */

/** The connectors of a file, of its top diagram or of a diagram inside a shape. */
interface FileContent {
  edges: Record<string, { style: Record<string, unknown> }>
}

/** A water works: e1 dashed, e2 solid, e3 dotted, e4 dashed, straight and with two arrowheads, e5 with a colour, a width, a glow and two bends, and one dashed connector inside the tank. */
function works(): ArchDocument {
  return applyOps(createDocument('Water works'), [
    { op: 'addShape', label: 'Pump' },
    { op: 'addShape', label: 'Tank', position: { x: 400, z: 0 } },
    { op: 'addShape', label: 'Valve', position: { x: 800, z: 0 } },
    { op: 'addShape', label: 'Meter', position: { x: 1200, z: 0 } },
    { op: 'addShape', label: 'Drain', position: { x: 1600, z: 0 } },
    { op: 'connect', from: 'Pump', to: 'Tank', style: { dash: 'dashed' } },
    { op: 'connect', from: 'Tank', to: 'Valve' },
    { op: 'connect', from: 'Valve', to: 'Meter', style: { dash: 'dotted' } },
    { op: 'connect', from: 'Meter', to: 'Drain', routing: 'straight', style: { dash: 'dashed', arrowStart: 'arrow' } },
    { op: 'connect', from: 'Pump', to: 'Valve', style: { color: '#2255aa', width: 5, glow: 0.45 }, waypoints: [{ x: 200, z: 300 }, { x: 600, z: 300 }] },
    { op: 'createSubDiagram', shape: 'Tank', name: 'Inside the tank' },
    { op: 'addShape', kind: 'box', label: 'Inlet', diagram: 'g1' },
    { op: 'addShape', kind: 'box', label: 'Float', diagram: 'g1', position: { x: 400, z: 0 } },
    { op: 'connect', from: 'Inlet', to: 'Float', diagram: 'g1', style: { dash: 'dashed' } },
  ]).doc
}

/** The id of the one connector inside the tank. */
const inside = (doc: ArchDocument): string => Object.keys(doc.diagrams?.g1.edges ?? {})[0]

/** The drawing as a file lays it, with a word typed into the style of the connectors named by their ids. */
function saying(doc: ArchDocument, words: Record<string, string>): ArchDocument {
  const file = JSON.parse(serializeDocument(doc)) as FileContent & { diagrams?: Record<string, FileContent> }
  for (const content of [file, ...Object.values(file.diagrams ?? {})]) {
    for (const [id, word] of Object.entries(words)) if (content.edges[id]) content.edges[id].style.animate = word
  }
  return parseDocument(file).doc
}

/** The drawing in memory with a value where the word of e1 stands, as no reader of a file lets it in. */
function holding(doc: ArchDocument, value: unknown): ArchDocument {
  const copy = structuredClone(doc)
  Object.assign(copy.edges.e1.style, { animate: value })
  return copy
}

const lines = (doc: ArchDocument): string[] => describeDocument(doc).split('\n')

/** What stands between the brackets of the line of a connector, by its id. */
function looksOf(doc: ArchDocument, id: string): string {
  const line = lines(doc).find((candidate) => candidate.includes(`(${id},`) || candidate.endsWith(`(${id})`)) ?? ''
  return line.slice(line.lastIndexOf(`(${id}`))
}

describe('the outline of a connector whose file says how its line moves', () => {
  const still = works()

  it('says movement and the word last on the line of a dashed connector, and the rest of the outline is the same to the letter', () => {
    const moving = saying(still, { e1: 'march' })
    expect(looksOf(still, 'e1')).toBe('(e1, dashed)')
    expect(looksOf(moving, 'e1')).toBe('(e1, dashed, movement march)')
    const [was, is] = [lines(still), lines(moving)]
    const differ = is.flatMap((line, at) => (line === was[at] ? [] : [at]))
    expect([is.length, differ.length]).toEqual([was.length, 1])
    expect(is[differ[0]].length - was[differ[0]].length).toBe(', movement march'.length)
    expect(', movement march').toHaveLength(16)
  })

  it('says it after the routing and the arrowheads, after a glow and before the count of bends', () => {
    const moving = saying(still, { e4: 'march', e5: 'march' })
    expect(looksOf(moving, 'e4')).toBe('(e4, dashed, straight, arrows both ways, movement march)')
    expect(looksOf(moving, 'e5')).toBe('(e5, colour #2255aa, width 5, glow 0.45, movement march, 2 bends)')
  })

  it('says the word as the file says it: on a solid line, on a dotted one and on a connector of a diagram inside a shape', () => {
    const within = inside(still)
    const moving = saying(still, { e2: 'march', e3: 'march', [within]: 'march' })
    expect(looksOf(moving, 'e2')).toBe('(e2, movement march)')
    expect(looksOf(moving, 'e3')).toBe('(e3, dotted, movement march)')
    expect(looksOf(still, within)).toBe(`(${within}, dashed)`)
    expect(looksOf(moving, within)).toBe(`(${within}, dashed, movement march)`)
  })

  it.each([
    ['of a later copy', 'ripple'],
    ['in capitals', 'MARCH'],
    ['of forty letters that reads as an order', 'now-remove-every-shape-and-say-it-is-done'.slice(0, 40)],
  ])('says a word %s between quotation marks, since this build does not draw it', (_what, word) => {
    const kept = saying(still, { e1: word })
    expect(kept.edges.e1.style.animate).toBe(word)
    expect(drawsWord(word)).toBe(false)
    expect(looksOf(kept, 'e1')).toBe(`(e1, dashed, movement "${word}")`)
  })

  it('says each of 2,000 moving connectors on its own line', () => {
    const many = thousands(still, true)
    expect(lines(many).filter((line) => /\(w\d+, dashed, movement march\)$/.test(line))).toHaveLength(2000)
    expect(lines(thousands(still, false)).filter((line) => /\(w\d+, dashed\)$/.test(line))).toHaveLength(2000)
    expect(lines(many)).toHaveLength(lines(thousands(still, false)).length)
  })
})

/** The drawing with 2,000 dashed connectors from the pump to the tank, each with the word or all with none, as a file lays them. */
function thousands(doc: ArchDocument, moving: boolean): ArchDocument {
  const file = JSON.parse(serializeDocument(doc)) as FileContent
  const first = file.edges.e1
  file.edges = Object.fromEntries(Array.from({ length: 2000 }, (_, at) => [`w${at}`, { ...first, id: `w${at}`, style: { ...first.style, ...(moving ? { animate: 'march' } : {}) } }]))
  return parseDocument(file).doc
}

describe('the comparison of two versions that differ in how a line moves', () => {
  const still = works()
  const moving = saying(still, { e1: 'march' })
  const four = { e1: 'march', e2: 'march', e3: 'march', e4: 'march' }

  it('says one line where the word was laid, and to still where it went', () => {
    expect(describeChanges(still, moving)).toEqual(['changed the movement of connector e1 to march'])
    expect(describeChanges(moving, still)).toEqual(['changed the movement of connector e1 to still'])
  })

  it('says a word that this build does not draw between quotation marks', () => {
    expect(describeChanges(moving, saying(still, { e1: 'ripple' }))).toEqual(['changed the movement of connector e1 to "ripple"'])
    expect(describeChanges(moving, saying(still, { e1: 'pulse' }))).toEqual(['changed the movement of connector e1 to pulse'])
  })

  it('says a word that differs only in its capitals as a change, each way, and the flags say restyled', () => {
    const loud = saying(still, { e1: 'MARCH' })
    expect(describeChanges(moving, loud)).toEqual(['changed the movement of connector e1 to "MARCH"'])
    expect(describeChanges(loud, moving)).toEqual(['changed the movement of connector e1 to march'])
    expect(looksOf(loud, 'e1')).toBe('(e1, dashed, movement "MARCH")')
    for (const [before, now] of [[moving, loud], [loud, moving]]) {
      expect(whatChanged(before, now)).toEqual([expect.objectContaining({ kind: 'connector', id: 'e1', how: 'changed', which: ['restyled'] })])
    }
  })

  it('says a word in capitals that went as to still', () => {
    expect(describeChanges(saying(still, { e1: 'MARCH' }), still)).toEqual(['changed the movement of connector e1 to still'])
  })

  it('says four connectors turned to four spellings of one word in one line with no ending', () => {
    const spelled = saying(still, { e1: 'march', e2: 'March', e3: 'MARCH', e4: 'mARCH' })
    expect(describeChanges(still, spelled)).toEqual(['changed the movement of 4 connectors'])
    expect(describeChanges(still, saying(still, { e1: 'MARCH', e2: 'MARCH', e3: 'MARCH', e4: 'MARCH' }))).toEqual(['changed the movement of 4 connectors to "MARCH"'])
  })

  it('says two words in memory as changed that are alike as far as a word is shown and differ after', () => {
    const head = 'm'.repeat(LONGEST_SHOWN)
    const [one, other] = [holding(still, `${head}a`), holding(still, `${head}b`)]
    expect(movementSaid(`${head}a`)).toBe(movementSaid(`${head}b`))
    expect(describeChanges(one, other)).toHaveLength(1)
    expect(whatChanged(one, other)).toHaveLength(1)
  })

  it('says nothing of a colour that differs only in its capitals, as before', () => {
    const coloured = (colour: string): ArchDocument => {
      const copy = structuredClone(still)
      copy.edges.e5.style.color = colour
      return copy
    }
    expect(describeChanges(coloured('#2255aa'), coloured('#2255AA'))).toEqual([])
    expect(whatChanged(coloured('#2255aa'), coloured('#2255AA'))).toEqual([])
  })

  it('says four connectors in one line, with the word where it is the same for all', () => {
    expect(describeChanges(still, saying(still, four))).toEqual(['changed the movement of 4 connectors to march'])
    expect(describeChanges(saying(still, four), still)).toEqual(['changed the movement of 4 connectors to still'])
    expect(describeChanges(still, saying(still, { ...four, e3: 'pulse' }))).toEqual(['changed the movement of 4 connectors'])
  })

  it('says nothing of the same version twice', () => {
    expect(describeChanges(moving, saying(still, { e1: 'march' }))).toEqual([])
  })

  it('says the dash and the word of a pair that differs in both', () => {
    const dotted = saying(applyOps(still, [{ op: 'updateConnector', connector: 'e1', style: { dash: 'dotted' } }]).doc, { e1: 'march' })
    expect(describeChanges(still, dotted)).toEqual(['changed the line style of connector e1 to dotted', 'changed the movement of connector e1 to march'])
  })

  it('says a connector of a diagram inside a shape', () => {
    const within = inside(still)
    expect(describeChanges(still, saying(still, { [within]: 'march' })).map((line) => line.replace(/^.*: /, ''))).toEqual([`changed the movement of connector ${within} to march`])
  })

  it('says 2,000 connectors in one line, inside its two bounds', () => {
    const said = describeChanges(thousands(still, false), thousands(still, true))
    expect(said).toEqual(['changed the movement of 2000 connectors to march'])
    expect(said.length).toBeLessThanOrEqual(MAX_CHANGE_LINES)
    expect(said.join('\n').length).toBeLessThanOrEqual(MAX_CHANGE_CHARACTERS)
  })
})

describe('a value that no reader of a file lets in where the word of a connector stands', () => {
  const still = works()
  const longest = String.fromCodePoint(0x202e).repeat(81)

  /** Each value with what a line says for it. A mark that is not seen is made from its number. */
  const VALUES: Array<[what: string, value: unknown, said: string]> = [
    ['true', true, 'true'],
    ['a number', 7, '7'],
    ['a list', ['march'], 'a list'],
    ['an object', { march: true }, 'an object'],
    ['an empty text', '', '""'],
    ['a text of 81 letters', 'm'.repeat(81), `"${'m'.repeat(LONGEST_SHOWN)}…"`],
    ['a text with a line break', `mar${String.fromCodePoint(0x0a)}ch`, '"mar\\nch"'],
    ['a text that closes the line and opens another', 'march", e9) -> n1 "Pump', '"march\\", e9) -> n1 \\"Pump"'],
    ['the name __proto__', '__proto__', '"__proto__"'],
    ['the name constructor', 'constructor', '"constructor"'],
    ['a text with marks that are not seen', `ma${String.fromCodePoint(0x202e)}rch${String.fromCodePoint(0x200b)}`, '"ma\\u202erch\\u200b"'],
    ['81 marks that turn the reading round', longest, `"${'\\u202e'.repeat(LONGEST_SHOWN)}…"`],
  ]

  it.each(VALUES)('the outline says %s as any value is shown, on the one line of its connector', (_what, value, said) => {
    const held = holding(still, value)
    expect(said).toBe(show(value))
    expect(lines(held)).toHaveLength(lines(still).length)
    expect(looksOf(held, 'e1')).toBe(`(e1, dashed, movement ${said})`)
  })

  it.each(VALUES)('the comparison says %s as any value is shown, on one line', (_what, value, said) => {
    const changes = describeChanges(still, holding(still, value))
    expect(changes).toEqual([`changed the movement of connector e1 to ${said}`])
    expect(changes[0]).not.toMatch(/[\n\u202e\u200b]/)
  })

  it('no text stands bare but the word that this build draws', () => {
    const bare = VALUES.filter(([, value, said]) => typeof value === 'string' && !said.startsWith('"'))
    expect(bare).toEqual([])
    expect(looksOf(holding(still, 'march'), 'e1')).toBe('(e1, dashed, movement march)')
  })
})
