import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { isUsableId } from '../api/fields'
import { quoted } from '../api/labelSaid'
import { applyOps } from '../api/ops'
import { inReadingOrder } from '../factory/engine/readingOrder'
import { IMPORT_LIMITS } from '../import/limits'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { FACTORY_LIMITS, LIMITS } from '../model/validate'
import { definitionDrawn } from './definitionDrawn'
import type { Drawn, Operation } from './definitionDrawn'
import { READ_BOUNDS, readDefinitionText } from './definitionText'
import { loadMap } from './map'
import type { DefinitionMap } from './map'
import { writeLine } from './oneLine'
import type { Line, Pair } from './oneLine'
import { MOST } from './said'
import { MADE_UP_MAP, madeDrawing, seeded } from './testing'
import { writeDefinition } from './write'
import type { Written } from './write'
import { writeYaml } from './yaml'

const kept = (name: string): string => readFileSync(new URL(`./kept/${name}.definition.yaml`, import.meta.url), 'utf8')
const HANDED = { say: quoted, inReadingOrder }
const sign = (code: number): string => String.fromCharCode(code)
const BREAK = sign(10)
const lines = (...each: string[]): string => each.map((line) => `${line}${BREAK}`).join('')
const bare = (text: string): Line => ({ kind: 'text', text, quoted: false })
const mapping = (...pairs: Pair[]): Line => ({ kind: 'mapping', pairs })
const list = (...items: Line[]): Line => ({ kind: 'list', items })

let app: DefinitionMap
beforeAll(async () => {
  app = await loadMap()
})

/** What the reader draws of a text on a new document, with the document that its operations make. */
function drawn(text: string, map: DefinitionMap = MADE_UP_MAP): { readonly made: Drawn; readonly doc: ArchDocument } {
  const read = readDefinitionText(text)
  if ('refused' in read) throw new Error(JSON.stringify(read.refused))
  const base = createDocument('Untitled diagram')
  const made = definitionDrawn(read.head, map, base.layers[0].id)
  if ('refused' in made) throw new Error(JSON.stringify(made.refused))
  return { made, doc: applyOps({ ...base, name: made.name }, made.operations).doc }
}
function writtenAgain(text: string, map: DefinitionMap = MADE_UP_MAP): Written {
  const out = writeDefinition(drawn(text, map).doc, map, HANDED)
  if ('refused' in out) throw new Error(out.refused)
  return out
}
const refusal = (head: readonly Pair[]): unknown => {
  const made = definitionDrawn(head, MADE_UP_MAP, 'ground')
  return 'refused' in made ? made.refused : undefined
}
const shapes = (made: Drawn): Extract<Operation, { op: 'addShape' }>[] => made.operations.flatMap((each) => (each.op === 'addShape' ? each : []))
const connectors = (made: Drawn): string[] => made.operations.flatMap((each) => (each.op === 'connect' ? `${each.from} > ${each.to}${each.factory ? ' uses' : ''}` : []))
const HEAD_OF_ONE: Pair[] = [['definition', bare('1')], ['factory', bare('made')], ['map', bare('made-up')], ['revision', bare('1')]]
const slotsOf = (count: number, uses: (at: number) => string[] = () => []): Line =>
  mapping(...Array.from({ length: count }, (_, at): Pair => [`s${at}`, mapping(['is', bare('agent-workspace')], ...(uses(at).length > 0 ? [['uses', list(...uses(at).map(bare))] satisfies Pair] : []))]))

describe('a definition file as the operations that draw it', () => {
  it('draws the kept file so that the drawing written again is the file to the byte, with nothing left out', () => {
    const { made, doc } = drawn(kept('first'), app)
    expect(made.leftOut).toEqual([])
    const again = writeDefinition(doc, app, HANDED)
    expect(again).toMatchObject({ text: kept('first'), leftOut: [] })
    expect(made).toMatchObject({ name: 'City bikes', slots: 6, forms: 1, checks: 0 })
  })

  it('draws the card, the line in one row, a form south of its station, and the platform and the product on layers of their own, each in a row south of them', () => {
    const { made, doc } = drawn(kept('first'), app)
    expect(shapes(made).map((each) => `${each.id} ${each.concept} "${each.label}" ${each.layer} ${each.position.x},${each.position.z}`)).toEqual([
      'card abstract-definition "City bikes" Line -300,-300',
      'line.intake abstract-station-intake "Intake" Line 0,0',
      'line.specify abstract-station-specify "Specify" Line 300,0',
      'gates.merge abstract-gate-merge "Merge gate" Line 600,0',
      'line.build abstract-station-build "Build" Line 900,0',
      'line.intake.intake-schedule abstract-slot "Intake schedule" Line 0,300',
      'platform.runtime abstract-slot "Runtime" Platform 0,900',
      'product.rentals-db abstract-slot "Rentals db" Product 0,1200',
    ])
    expect(connectors(made)).toEqual(['line.intake > line.specify', 'line.specify > gates.merge', 'gates.merge > line.build', 'line.intake.intake-schedule > line.intake', 'line.intake > platform.runtime uses'])
    expect(doc.layers.map((layer) => layer.name)).toEqual(['Product', 'Platform', 'Line'])
  })

  it('makes no layer that would be empty', () => {
    const { doc } = drawn(lines('definition: 1', 'factory: made', 'map: made-up', 'revision: 1', 'line:', '  - { station: intake, is: station-intake }'))
    expect(doc.layers.map((layer) => layer.name)).toEqual(['Line'])
    const platform = drawn(lines('definition: 1', 'factory: made', 'map: made-up', 'revision: 1', 'line: []', 'platform: { desk: { is: agent-workspace } }'))
    expect(platform.doc.layers.map((layer) => layer.name)).toEqual(['Platform', 'Line'])
  })

  it('reads the second kept file with nothing refused: what the first draws and the binding gate beside it, and counts by kind what it leaves out', () => {
    const first = drawn(kept('first'), app).made
    const { made } = drawn(kept('second'), app)
    expect(shapes(made).map((each) => each.id)).toEqual([...shapes(first).map((each) => each.id).slice(0, 6), 'gates.binding', 'platform.runtime', 'product.rentals-db'])
    expect(connectors(made)).toEqual(connectors(first))
    expect(made.leftOut).toEqual([
      { kind: 'scopes', count: 2 },
      { kind: 'invariants', count: 2 },
    ])
  })

  it('keeps the card facts that the name and the first revision would not give back', () => {
    const { made } = drawn(lines('definition: 1', 'factory: bikes', 'name: "City bikes"', 'map: made-up', 'revision: 7', 'line: []'))
    expect(shapes(made)[0]).toMatchObject({ label: 'City bikes', factory: { facts: { factory: 'bikes', revision: '7' } } })
    expect(writtenAgain(lines('definition: 1', 'factory: bikes', 'name: "City bikes"', 'map: made-up', 'revision: 7', 'line:', '  - { station: intake, is: station-intake }')).text).toContain(lines('factory: bikes', 'name: "City bikes"', 'map: made-up', 'revision: 7'))
  })

  it('reads a file that was saved with carriage returns and a byte order mark as the same drawing', () => {
    const plain = kept('first')
    const saved = drawn(`${sign(0xfeff)}${plain.split(BREAK).join(`${sign(13)}${BREAK}`)}`, app).made
    expect({ ...saved, operations: saved.operations.slice(1) }).toEqual({ ...drawn(plain, app).made, operations: drawn(plain, app).made.operations.slice(1) })
  })
})

describe('a file that the app wrote opens', () => {
  it('reads 200 made drawings from their files and writes each again to the byte, with nothing left out', () => {
    const random = seeded(196)
    const kinds = new Set<string>()
    let differ = 0
    for (let made = 0; made < 200; made += 1) {
      const first = writeDefinition(applyOps(createDocument('Made'), madeDrawing(random)).doc, MADE_UP_MAP, HANDED)
      if ('refused' in first) throw new Error(first.refused)
      for (const key of ['forms:', 'gates:', 'platform:', 'product:', 'parts:', 'uses:', 'needs:', 'about:', 'kind:', 'arity:', 'admit:']) if (first.text.includes(key)) kinds.add(key)
      const read = drawn(first.text)
      if (read.made.leftOut.length > 0 || writtenAgain(first.text).text !== first.text) differ += 1
    }
    expect(differ).toBe(0)
    expect(kinds.size).toBe(11)
  })

  it.each(['Constructor', 'To string', 'Has own property'])('reads a slot and a part that are named %s, and writes them again to the byte', (label) => {
    const key = label.toLowerCase().replaceAll(' ', '-')
    const doc = applyOps(createDocument('Made'), [
      { op: 'addShape', id: 'intake', concept: 'abstract-station-intake', label: 'Intake', position: { x: 0, z: 0 } },
      { op: 'addShape', id: 'named', concept: 'abstract-slot', label, position: { x: 0, z: 300 }, factory: { facts: { is: 'durable-store', [`parts.${key}.is`]: 'object-storage', [`parts.${key}.needs.retention`]: '30 d' } } },
    ]).doc
    const first = writeDefinition(doc, MADE_UP_MAP, HANDED)
    if ('refused' in first) throw new Error(first.refused)
    expect(first.text).toContain(`  ${key}:${BREAK}    is: durable-store${BREAK}    parts: { ${key}: { is: object-storage`)
    expect(writtenAgain(first.text).text).toBe(first.text)
    expect(Object.keys(Object.prototype)).toEqual([])
  })

  it('opens a drawing of as many shapes and connectors as a drawing opens with, and refuses one more by the two counts', () => {
    expect(READ_BOUNDS).toMatchObject({ shapes: IMPORT_LIMITS.ofEach, connectors: IMPORT_LIMITS.ofEach })
    const most = READ_BOUNDS.shapes - 1
    expect(refusal([...HEAD_OF_ONE, ['platform', slotsOf(most)]])).toBeUndefined()
    expect(refusal([...HEAD_OF_ONE, ['platform', slotsOf(most + 1)]])).toEqual({ kind: 'tooMany', shapes: READ_BOUNDS.shapes + 1, connectors: 0, most: READ_BOUNDS.shapes })
  })

  it('lays no more connectors than a drawing opens with, where every slot uses every other', () => {
    const others = (count: number) => (at: number): string[] => Array.from({ length: count }, (_, other) => `platform.s${other}`).filter((_, other) => other !== at)
    expect(refusal([...HEAD_OF_ONE, ['platform', slotsOf(32, others(32))]])).toBeUndefined()
    expect(refusal([...HEAD_OF_ONE, ['platform', slotsOf(33, others(33))]])).toEqual({ kind: 'tooMany', shapes: 34, connectors: 33 * 32, most: READ_BOUNDS.connectors })
  })

  it('refuses a file that is no definition, and one of another form, each by a key of its own', () => {
    expect(refusal([['factory', bare('made')]])).toEqual({ kind: 'own', key: 'notADefinition' })
    expect(refusal([])).toEqual({ kind: 'own', key: 'notADefinition' })
    expect(refusal([['definition', bare('2')]])).toEqual({ kind: 'own', key: 'otherForm' })
  })

  it('reads a file of a map of another name, and counts it', () => {
    expect(drawn(lines('definition: 1', 'factory: made', 'map: another-map', 'revision: 1', 'line: []')).made.leftOut).toEqual([{ kind: 'otherMap', count: 1 }])
  })
})

/** The pairs as a text with a line for every entry: no brace and no bracket but the empty ones. */
function unfolded(pairs: readonly Pair[], pad = ''): string[] {
  return pairs.flatMap(([key, value]) => {
    if (value.kind === 'mapping' && value.pairs.length > 0) return [`${pad}${key}:`, ...unfolded(value.pairs, `${pad}  `)]
    if (value.kind !== 'list' || value.items.length === 0) return [`${pad}${key}: ${writeLine(value)}`]
    return [
      `${pad}${key}:`,
      ...value.items.flatMap((item) => {
        if (item.kind !== 'mapping') return [`${pad}  - ${writeLine(item)}`]
        const [first, ...rest] = unfolded(item.pairs, `${pad}    `)
        return [`${pad}  - ${first.trimStart()}`, ...rest]
      }),
    ]
  })
}
/** The same tree with the keys of every mapping in the other order. */
const turned = (line: Line): Line => (line.kind === 'mapping' ? { kind: 'mapping', pairs: line.pairs.map(([key, value]): Pair => [key, turned(value)]).reverse() } : line.kind === 'list' ? { kind: 'list', items: line.items.map(turned) } : line)

describe('a definition file that a person has laid out another way', () => {
  it.each(['first', 'second'])('draws the same shapes, facts and connectors of the kept %s file with its keys in another order and every brace unfolded into lines', (name) => {
    const read = readDefinitionText(kept(name))
    if ('refused' in read) throw new Error(JSON.stringify(read.refused))
    const [form, ...rest] = read.head
    const other = lines(...unfolded([form, ...rest.map(([key, value]): Pair => [key, turned(value)]).reverse()]))
    expect(other).not.toMatch(/[{[][^}\]]/)
    const byId = (made: Drawn): unknown[] => shapes(made).map(({ id, concept, label, layer, factory }) => ({ id, concept, label, layer, facts: factory?.facts })).sort((one, two) => (one.id < two.id ? -1 : 1))
    const [kept1, laid] = [drawn(kept(name), app).made, drawn(other, app).made]
    expect(byId(laid)).toEqual(byId(kept1))
    expect(connectors(laid).sort()).toEqual(connectors(kept1).sort())
    expect(laid.leftOut).toEqual(kept1.leftOut)
  })
})

describe('what a stranger writes into a definition file', () => {
  it('holds the room of a shape and the length of an id equal to the model and to the operations', () => {
    expect(READ_BOUNDS).toMatchObject({ facts: FACTORY_LIMITS.facts, factName: FACTORY_LIMITS.factName, factValue: FACTORY_LIMITS.factValue, label: LIMITS.label, letters: MOST.letters })
    expect([READ_BOUNDS.id, READ_BOUNDS.id + 1].map((letters) => isUsableId('a'.repeat(letters)))).toEqual([true, false])
  })

  it('draws a slot of the platform on the layer by whose name the writer knows it, so that it is written again where it stood', () => {
    const text = lines('definition: 1', 'factory: made', 'name: "Made"', 'map: made-up', 'revision: 1', 'line: [{ station: intake, is: station-intake }]', 'platform: { store: { is: durable-store } }')
    expect(writtenAgain(text).text).toBe(text)
  })

  it('counts what an item of the line and the forms of a station hold beside what the form has', () => {
    const text = lines('definition: 1', 'factory: made', 'map: made-up', 'revision: 1', 'line:', '  - { station: intake, is: station-intake, forms: [intake-schedule] }', '  - { gate: merge, colour: red }', '  - { gate: merge }', '  - { gate: spec }', '  - 5', 'gates: { merge: { is: gate-merge, needs: { mode: automated } } }')
    expect(drawn(text).made.leftOut).toEqual([
      { kind: 'lineItem', count: 2 },
      { kind: 'gateNotThere', count: 1 },
      { kind: 'formKey', count: 1 },
      { kind: 'slotKey', count: 1 },
    ])
  })

  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])('reads %s as the key of a slot, of a need, of a part, of a value of an axis and as an is, and lays it into no object', (word) => {
    const slot = mapping(['is', bare(word)], ['needs', mapping([word, bare('1')])], ['parts', mapping([word, mapping(['is', bare(word)])])], [word, bare('1')])
    const text = writeYaml([...HEAD_OF_ONE, ['scopes', mapping(['environment', mapping([word, mapping()])])], ['line', list()], ['product', mapping([word, slot])]])
    const { made } = drawn(text)
    expect(shapes(made)).toHaveLength(2)
    expect(made.leftOut.map((each) => each.kind)).toEqual(expect.arrayContaining(['scopes', 'unknownIs', 'slotKey']))
    expect(Object.keys(Object.prototype)).toEqual([])
    expect(JSON.stringify(made.leftOut)).not.toContain(word)
  })

  it('draws a slot whose key no id holds under an id of its own that begins with its block, and says the key in a fact: a key of 80 letters in each block comes back', () => {
    const long = (letter: string): string => letter.repeat(MOST.key)
    const text = writeYaml([
      ...HEAD_OF_ONE,
      ['line', list(mapping(['station', bare(long('a'))], ['is', bare('station-intake')]), mapping(['gate', bare(long('b'))]))],
      ['gates', mapping([long('b'), mapping(['is', bare('gate-merge')], ['needs', mapping(['mode', bare('automated')])])])],
      ['platform', mapping([long('c'), mapping(['is', bare('agent-workspace')])])],
      ['product', mapping([long('d'), mapping(['is', bare('durable-store')])])],
    ])
    const { made } = drawn(text)
    const slots = shapes(made).slice(1)
    expect(slots.map((each) => each.id.split('.')[0])).toEqual(['line', 'gates', 'platform', 'product'])
    for (const each of slots) expect(each.id.length).toBeLessThanOrEqual(READ_BOUNDS.id)
    expect(slots.map((each) => each.factory?.facts.key)).toEqual(['a', 'b', 'c', 'd'].map(long))
    expect(writtenAgain(text).text).toBe(text)
  })

  it('gives the second of two slots whose ids would fall together an id of its own', () => {
    const text = lines('definition: 1', 'factory: made', 'map: made-up', 'revision: 1', 'line:', '  - { station: a, is: station-intake, forms: { intake-schedule: {} } }', '  - { station: a.intake-schedule, is: station-intake }')
    const ids = shapes(drawn(text).made).map((each) => each.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.every((id) => id === 'card' || id.startsWith('line.'))).toBe(true)
  })

  it('leaves out the one fact that a shape has no room for, counts it and cuts nothing', () => {
    const needs = (count: number): Pair => ['needs', mapping(...Array.from({ length: count }, (_, at): Pair => [`n${at}`, bare('1')]))]
    const slot = (...pairs: Pair[]): string => writeYaml([...HEAD_OF_ONE, ['line', list()], ['product', mapping(['desk', mapping(['is', bare('durable-store')], ...pairs)])]])
    const facts = (text: string): Record<string, string> => ({ ...shapes(drawn(text).made)[1].factory?.facts })
    expect(drawn(slot(needs(READ_BOUNDS.facts - 1))).made.leftOut).toEqual([])
    expect(drawn(slot(needs(READ_BOUNDS.facts))).made.leftOut).toEqual([{ kind: 'facts', count: 1 }])
    expect(Object.keys(facts(slot(needs(READ_BOUNDS.facts))))).toHaveLength(READ_BOUNDS.facts)
    const longName = 'n'.repeat(READ_BOUNDS.factName - 'needs.'.length + 1)
    expect(drawn(slot(['needs', mapping([longName, bare('1')], ['retention', bare('30 d')])])).made.leftOut).toEqual([{ kind: 'factName', count: 1 }])
    expect(facts(slot(['needs', mapping([longName, bare('1')], ['retention', bare('30 d')])]))).toEqual({ is: 'durable-store', 'needs.retention': '30 d' })
    const about = (letters: number): string => slot(['about', { kind: 'text', text: 'v'.repeat(letters), quoted: true }])
    expect(facts(about(READ_BOUNDS.factValue)).about).toHaveLength(READ_BOUNDS.factValue)
    expect(drawn(about(READ_BOUNDS.factValue + 1)).made.leftOut).toEqual([{ kind: 'factValue', count: 1 }])
    expect(facts(about(READ_BOUNDS.factValue + 1))).toEqual({ is: 'durable-store' })
  })

  it('keeps a name that a label has no room for off the card, and counts it', () => {
    const { made } = drawn(writeYaml([['definition', bare('1')], ['factory', bare('made')], ['name', { kind: 'text', text: 'n'.repeat(READ_BOUNDS.label + 1), quoted: true }], ['map', bare('made-up')], ['revision', bare('1')], ['line', list()]]))
    expect(shapes(made)[0].label).toBe('Definition')
    expect(made).toMatchObject({ name: '', leftOut: [{ kind: 'name', count: 1 }] })
  })

  it('draws a slot of an is that the map does not know as a plain slot in its block and counts it, and leaves a form that the map does not list out', () => {
    const text = lines('definition: 1', 'factory: made', 'map: made-up', 'revision: 1', 'line:', '  - { station: intake, is: station-intake, forms: { walk-in: {} } }', 'platform: { desk: { is: standing-desk } }')
    const { made } = drawn(text)
    expect(shapes(made).map((each) => each.id)).toEqual(['card', 'line.intake', 'platform.desk'])
    expect(made.leftOut).toEqual([
      { kind: 'unknownIs', count: 1 },
      { kind: 'formNotOfTheMap', count: 1 },
    ])
    expect(shapes(made)[2]).toMatchObject({ concept: 'abstract-slot', layer: 'Platform', factory: { facts: { is: 'standing-desk' } } })
  })

  it('keeps a used path that has no shape of its own in the fact, behind the connectors', () => {
    const text = lines('definition: 1', 'factory: made', 'map: made-up', 'revision: 1', 'line: []', 'platform: { desk: { is: agent-workspace } }', 'product:', '  uploads:', '    is: durable-store', '    parts: { files: { is: object-storage } }', '    uses: [platform.desk, product.uploads.files, product.uploads]')
    const { made } = drawn(text)
    expect(connectors(made)).toEqual(['product.uploads > platform.desk uses'])
    expect(shapes(made)[2].factory?.facts.uses).toBe('[product.uploads.files, product.uploads]')
    expect(writtenAgain(text).text).toBe(text)
  })
})
