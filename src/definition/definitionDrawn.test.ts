import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { isUsableId } from '../api/fields'
import { quoted } from '../api/labelSaid'
import { applyOps } from '../api/ops'
import { inReadingOrder } from '../factory/engine/readingOrder'
import { IMPORT_LIMITS } from '../import/limits'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { FACTORY_LIMITS, LIMITS, isFactName, parseDocument } from '../model/validate'
import { definitionDrawn } from './definitionDrawn'
import type { Drawn, Operation } from './definitionDrawn'
import { READ_BOUNDS, readDefinitionText } from './definitionText'
import { loadMap } from './map'
import type { DefinitionMap } from './map'
import { writeLine } from './oneLine'
import type { Line, Pair } from './oneLine'
import { MOST } from './said'
import { SECOND_DRAWING } from './kept/secondDrawing'
import { MADE_UP_MAP, madeDrawing, madeLine, madePairs, madeScopedDrawing, oneOf, seeded } from './testing'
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

  it('draws the card, the line in one row, a form south of its station and half a step east, and the platform and the product on layers of their own, each in a row south of them', () => {
    const { made, doc } = drawn(kept('first'), app)
    expect(shapes(made).map((each) => `${each.id} ${each.concept} "${each.label}" ${each.layer} ${each.position.x},${each.position.z}`)).toEqual([
      'card abstract-definition "City bikes" Line -300,-300',
      'line.intake abstract-station-intake "Intake" Line 0,0',
      'line.specify abstract-station-specify "Specify" Line 300,0',
      'gates.merge abstract-gate-merge "Merge gate" Line 600,0',
      'line.build abstract-station-build "Build" Line 900,0',
      'line.intake.intake-schedule abstract-intake-schedule "Scheduled work" Line 150,225',
      'platform.runtime abstract-platform-isolated-runtime "Runtime" Platform 0,900',
      'product.rentals-db abstract-slot "Rentals db" Product 150,1200',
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

  it('draws the second kept file so that the drawing written again is the file to the byte, with nothing left out on either side', () => {
    const { made, doc } = drawn(kept('second'), app)
    expect(made.leftOut).toEqual([])
    expect(writeDefinition(doc, app, HANDED)).toMatchObject({ text: kept('second'), leftOut: [] })
    expect(made).toMatchObject({ slots: 7, forms: 1, checks: 2 })
  })

  it('leaves a standing check out whole where a value under `with` is a list longer than a fact holds, whatever the key is named, and draws the rest', () => {
    const short = 'with: { when: [no-way-back, data-leaves-region] }'
    const long = `[${Array.from({ length: 12 }, (_, at) => `{ when: other, about: "reason ${at + 1} of a made-up mill" }`).join(', ')}]`
    expect([kept('second').split(short).length, long.length > READ_BOUNDS.factValue]).toEqual([2, true])
    for (const key of ['when', 'exception-rule']) {
      const { made } = drawn(kept('second').replace(short, `with: { ${key}: ${long} }`), app)
      expect(made, key).toMatchObject({ slots: 7, forms: 1, checks: 1, leftOut: [{ kind: 'invariants', count: 1 }] })
    }
  })

  it('leaves a constraint of the card out where its list is longer than a fact holds, whatever the key is named, and says the constraints after it under their own names', () => {
    const long = `[${Array.from({ length: 12 }, (_, at) => `{ when: other, about: "reason ${at + 1} of a made-up mill" }`).join(', ')}]`
    for (const key of ['data-residency', 'exception-rule']) {
      const { made } = drawn(lines('definition: 1', 'factory: made', 'map: made-up', 'revision: 1', `constraints: { ${key}: ${long}, kept-days: 30 }`, 'line: []'))
      expect([made.leftOut, shapes(made)[0].factory?.facts], key).toEqual([[{ kind: 'factValue', count: 1 }], { factory: 'made', 'constraints.kept-days': '30' }])
    }
  })

  it('draws of the second kept file what the first draws, the binding gate beside it, and its standing checks in one row on the lowest layer, south of the product', () => {
    const first = drawn(kept('first'), app).made
    const { made, doc } = drawn(kept('second'), app)
    expect(shapes(made).map((each) => each.id)).toEqual([...shapes(first).map((each) => each.id).slice(0, 6), 'gates.binding', 'platform.runtime', 'product.rentals-db', 'invariants.a-person-decides', 'invariants.fresh-evidence'])
    expect(connectors(made)).toEqual(connectors(first))
    expect(shapes(made).slice(-2).map((each) => `${each.concept} "${each.label}" ${each.layer} ${each.position.x},${each.position.z}`)).toEqual(['abstract-slot "A person decides" Standing checks 0,1500', 'abstract-slot "Fresh evidence" Standing checks 300,1500'])
    expect(doc.layers.map((layer) => layer.name)).toEqual(['Standing checks', 'Product', 'Platform', 'Line'])
  })

  it('says on the card, on the slot of the product, on the merge gate and on the two checks what the kept drawing says, but for what the file spells another way', () => {
    const made = shapes(drawn(kept('second'), app).made)
    const facts = (id: string): unknown => made.find((each) => each.id === id)?.factory?.facts
    const said: Array<{ id?: string; shape?: string; factory?: { facts?: Record<string, string> } }> = JSON.parse(JSON.stringify(SECOND_DRAWING))
    const keptFacts = (id: string): Record<string, string> | undefined => said.filter((each) => each.id === id || each.shape === id).at(-1)?.factory?.facts
    expect(facts('card')).toEqual(keptFacts('card'))
    expect(facts('product.rentals-db')).toEqual({ ...keptFacts('rentals'), per: '[environment]' })
    expect(facts('gates.merge')).toEqual({ ...keptFacts('merge'), 'needs.audit-trail': 'true', per: '[lane]' })
    expect(facts('invariants.a-person-decides')).toEqual(keptFacts('keeps'))
    expect(facts('invariants.fresh-evidence')).toEqual({ ...keptFacts('fresh'), 'with.max-age': '90 d', every: '1 d' })
  })

  it('makes the layer of the standing checks only where a check is drawn, and writes the checks again in the order of the file', () => {
    const check = (id: string): string => `  - { id: ${id}, check: gate-not-looser, on-break: refuse }`
    const text = lines('definition: 1', 'factory: made', 'name: "Made"', 'map: made-up', 'revision: 1', 'line: [{ station: intake, is: station-intake }]', 'invariants:', check('zebra'), check('apple'), check('mango'))
    expect(drawn(text).doc.layers.map((layer) => layer.name)).toEqual(['Standing checks', 'Line'])
    expect(writtenAgain(text).text).toBe(text)
    expect(drawn(lines('definition: 1', 'factory: made', 'map: made-up', 'revision: 1', 'line: []', 'invariants: [5]')).doc.layers.map((layer) => layer.name)).toEqual(['Line'])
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

  it('reads 200 made drawings with scopes, constraints, preferences and standing checks from their files and writes each again to the byte, with nothing left out', () => {
    const random = seeded(2973)
    const kinds = new Set<string>()
    let differ = 0
    for (let made = 0; made < 200; made += 1) {
      const first = writeDefinition(applyOps(createDocument('Made'), madeScopedDrawing(random)).doc, MADE_UP_MAP, HANDED)
      if ('refused' in first) throw new Error(first.refused)
      for (const key of ['constraints:', 'prefer:', 'scopes:', 'binds:', 'lane:', 'region:', 'invariants:', 'with:', 'every:', 'gate-binding-change', ...MADE_UP_MAP.form.checks.map((each) => `check: ${each.check}`)]) if (first.text.includes(key)) kinds.add(key)
      const read = drawn(first.text)
      if (read.made.leftOut.length > 0 || writtenAgain(first.text).text !== first.text) differ += 1
    }
    expect(differ).toBe(0)
    expect(kinds.size).toBe(10 + MADE_UP_MAP.form.checks.length)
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

  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])('reads %s as the key of a slot, of a need, of a part, of a value of an axis, of a constraint and under with, as an is, a preference and the id and the name of a check, and lays it into no object', (word) => {
    const slot = mapping(['is', bare(word)], ['needs', mapping([word, bare('1')])], ['parts', mapping([word, mapping(['is', bare(word)])])], [word, bare('1')])
    const checks = list(mapping(['id', bare(word)], ['check', bare(word)], ['on-break', bare('refuse')]), mapping(['id', bare(`${word}-2`)], ['check', bare(word)], ['with', mapping([word, bare('1')])], ['on-break', bare('refuse')]))
    const text = writeYaml([...HEAD_OF_ONE, ['constraints', mapping([word, bare('1')])], ['prefer', list(bare(word))], ['scopes', mapping(['environment', mapping([word, mapping()])])], ['line', list()], ['product', mapping([word, slot])], ['invariants', checks]])
    const { made } = drawn(text)
    /* Of the four words one is a key as a file writes it: its facts and its second check are drawn, and those of the others are counted. */
    const isAKey = word === 'constructor'
    expect(shapes(made)).toHaveLength(isAKey ? 4 : 3)
    expect(Object.keys(shapes(made)[0].factory?.facts ?? {})).toEqual(isAKey ? ['factory', `constraints.${word}`, 'prefer', `scopes.environment.${word}`] : ['factory', 'prefer'])
    expect(made.leftOut.map((each) => each.kind)).toEqual(expect.arrayContaining(isAKey ? ['unknownIs', 'slotKey'] : ['scopes', 'constraints', 'invariants', 'unknownIs', 'slotKey']))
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

  it('keeps a used path that has no shape of its own in the fact, behind the connectors; the drawing of a slot that names its own path keeps it too, and the file written of it leaves that one use out and says so', () => {
    const text = lines('definition: 1', 'factory: made', 'map: made-up', 'revision: 1', 'line: []', 'platform: { desk: { is: agent-workspace } }', 'product:', '  uploads:', '    is: durable-store', '    parts: { files: { is: object-storage } }', '    uses: [platform.desk, product.uploads.files, product.uploads]')
    const { made } = drawn(text)
    expect(connectors(made)).toEqual(['product.uploads > platform.desk uses'])
    expect(shapes(made)[2].factory?.facts.uses).toBe('[product.uploads.files, product.uploads]')
    const again = writtenAgain(text)
    expect(again.text).toBe(text.replace('product.uploads.files, product.uploads]', 'product.uploads.files]'))
    expect(again.leftOut).toEqual(['"Uploads" uses "product.uploads": a slot cannot use itself.'])
  })
})

/** A head of the made-up map with one slot of the platform and one of the product, and these keys beside them. */
const headWith = (...more: Pair[]): string => writeYaml([...HEAD_OF_ONE, ...more, ['line', list()], ['platform', mapping(['desk', mapping(['is', bare('agent-workspace')])])], ['product', mapping(['store', mapping(['is', bare('durable-store')], ['parts', mapping(['files', mapping(['is', bare('object-storage')])])])])]])
const checkOf = (id: string, ...more: Pair[]): Line => mapping(['id', bare(id)], ['check', bare('gate-not-looser')], ...more, ['on-break', bare('refuse')])
const factsOf = (made: Drawn, id: string): Readonly<Record<string, string>> => shapes(made).find((each) => each.id === id)?.factory?.facts ?? {}
const binds = (...paths: string[]): Pair => ['binds', mapping(...paths.map((path): Pair => [path, mapping(['needs', mapping(['retention', bare('7 d')])])]))]

describe('the scopes, the constraints, the preferences and the standing checks of a file within the room of a drawing', () => {
  const constraints = (count: number): Pair => ['constraints', mapping(...Array.from({ length: count }, (_, at): Pair => [`c${at}`, bare('1')]))]
  const withCard = (...more: Pair[]): string => writeYaml([['definition', bare('1')], ['factory', bare('bikes')], ['name', { kind: 'text', text: 'City bikes', quoted: true }], ['map', bare('made-up')], ['revision', bare('7')], ...more, ['line', list()]])

  it('leaves out the 25th fact of the card behind the facts that the card says today, and counts it', () => {
    expect(drawn(withCard(constraints(READ_BOUNDS.facts - 2))).made.leftOut).toEqual([])
    const { made } = drawn(withCard(constraints(READ_BOUNDS.facts - 1)))
    expect(made.leftOut).toEqual([{ kind: 'facts', count: 1 }])
    expect(Object.keys(factsOf(made, 'card')).slice(0, 2)).toEqual(['factory', 'revision'])
    expect(Object.keys(factsOf(made, 'card'))).toHaveLength(READ_BOUNDS.facts)
  })

  it('leaves out a fact whose name has 41 letters and one whose text has 201, each counted by its kind', () => {
    const key = (letters: number): string => 'k'.repeat(letters - 'constraints.'.length)
    expect(drawn(headWith(['constraints', mapping([key(READ_BOUNDS.factName), bare('1')])])).made.leftOut).toEqual([])
    expect(drawn(headWith(['constraints', mapping([key(READ_BOUNDS.factName + 1), bare('1')])])).made.leftOut).toEqual([{ kind: 'factName', count: 1 }])
    const long = (letters: number): Pair => ['constraints', mapping(['data-residency', bare('v'.repeat(letters))])]
    expect(factsOf(drawn(headWith(long(READ_BOUNDS.factValue))).made, 'card')['constraints.data-residency']).toHaveLength(READ_BOUNDS.factValue)
    expect(drawn(headWith(long(READ_BOUNDS.factValue + 1))).made.leftOut).toEqual([{ kind: 'factValue', count: 1 }])
  })

  it('opens a file whose slots fit and whose checks do not: the checks are drawn in the order of the file while a drawing has room, and each one more is counted', () => {
    const checks = (count: number): Pair => ['invariants', list(...Array.from({ length: count }, (_, at) => checkOf(`check-${at}`)))]
    const made = definitionDrawn([...HEAD_OF_ONE, ['platform', slotsOf(990)], checks(20)], MADE_UP_MAP, 'ground')
    if ('refused' in made) throw new Error('refused')
    expect(shapes(made)).toHaveLength(READ_BOUNDS.shapes)
    expect(shapes(made).slice(-9).map((each) => each.label)).toEqual(Array.from({ length: 9 }, (_, at) => `Check ${at}`))
    expect(made).toMatchObject({ checks: 9, leftOut: [{ kind: 'checksBeyond', count: 11 }] })
    expect(refusal([...HEAD_OF_ONE, ['platform', slotsOf(READ_BOUNDS.shapes)], checks(1)])).toEqual({ kind: 'tooMany', shapes: READ_BOUNDS.shapes + 1, connectors: 0, most: READ_BOUNDS.shapes })
  })

  it('leaves a check out whole and counts it once where one of its values finds no room, says nothing, or has a name that no fact takes', () => {
    const tried = (...more: Pair[]): Drawn => drawn(headWith(['invariants', list(checkOf('held', ...more), checkOf('other'))])).made
    expect(tried(['with', mapping(['max-age', bare('90 d')])])).toMatchObject({ checks: 2, leftOut: [] })
    for (const more of [
      [['with', mapping(['max-age', bare('v'.repeat(READ_BOUNDS.factValue + 1))])]],
      [['with', mapping(['max-age', bare('90 d')], ['k'.repeat(READ_BOUNDS.factName), bare('1')])]],
      [['with', mapping(['max-age', { kind: 'nothing' }])]],
      [['with', mapping([`max${sign(10)}age`, bare('90 d')])]],
      [['with', bare('max-age')]],
      [['every', { kind: 'text', text: '', quoted: true }]],
      [['colour', bare('red')]],
    ] satisfies Pair[][]) {
      const made = tried(...more)
      expect(shapes(made).map((each) => each.id)).toEqual(['card', 'platform.desk', 'product.store', 'invariants.other'])
      expect(made).toMatchObject({ checks: 1, leftOut: [{ kind: 'invariants', count: 1 }] })
    }
  })

  it('draws the first of two checks of one id, and counts an item that is no check', () => {
    const { made } = drawn(headWith(['invariants', list(checkOf('fresh-evidence', ['about', bare('first')]), checkOf('Fresh evidence', ['about', bare('second')]), bare('5'), mapping(['id', bare('nameless')]), mapping(['check', bare('gate-not-looser')]), mapping(['id', list(bare('a'))], ['check', bare('gate-not-looser')]))]))
    expect(made).toMatchObject({ checks: 1, leftOut: [{ kind: 'invariants', count: 5 }] })
    expect(factsOf(made, 'invariants.fresh-evidence')).toEqual({ check: 'gate-not-looser', 'on-break': 'refuse', about: 'first' })
  })

  it('gives a check whose id no operation takes an id of its own, and says the id in a fact where the label does not give it back', () => {
    const { made } = drawn(headWith(['invariants', list(checkOf('Night_Watch'), checkOf('check-1'), checkOf('w'.repeat(READ_BOUNDS.id)))]))
    expect(shapes(made).slice(-3).map((each) => `${each.id} "${each.label.slice(0, 12)}" ${each.factory?.facts.id?.slice(0, 12) ?? ''}`)).toEqual(['invariants.Night_Watch "Night_Watch" Night_Watch', 'invariants.check-1 "Check 1" ', 'invariants.check-2 "Wwwwwwwwwwww" '])
    expect(made.leftOut).toEqual([])
  })

  it('lays what a value states differently for a slot behind the facts that the slot says today, and counts the one that finds no room', () => {
    const needs = (count: number): Pair => ['needs', mapping(...Array.from({ length: count }, (_, at): Pair => [`n${at}`, bare('1')]))]
    const file = (count: number): string => writeYaml([...HEAD_OF_ONE, ['scopes', mapping(['environment', mapping(['dev', mapping(binds('product.desk'))])])], ['line', list()], ['product', mapping(['desk', mapping(['is', bare('durable-store')], needs(count))])]])
    const fits = drawn(file(READ_BOUNDS.facts - 2)).made
    expect(fits.leftOut).toEqual([])
    expect(Object.entries(factsOf(fits, 'product.desk')).at(-1)).toEqual(['scopes.environment.dev', '{ needs: { retention: 7 d } }'])
    const full = drawn(file(READ_BOUNDS.facts - 1)).made
    expect(full.leftOut).toEqual([{ kind: 'facts', count: 1 }])
    expect(Object.keys(factsOf(full, 'product.desk'))).toEqual(['is', ...Array.from({ length: READ_BOUNDS.facts - 1 }, (_, at) => `needs.n${at}`)])
  })

  it('opens a file whose four parts are of another make than the form, and counts each such thing under its kind', () => {
    const counts = (...more: Pair[]): unknown => drawn(headWith(...more)).made.leftOut
    expect(counts(['scopes', bare('all')], ['constraints', list(bare('a'))], ['prefer', bare('data-residency')], ['invariants', mapping(['a', bare('b')])])).toEqual([{ kind: 'scopes', count: 1 }, { kind: 'constraints', count: 1 }, { kind: 'prefer', count: 1 }, { kind: 'invariants', count: 1 }])
    expect(counts(['scopes', mapping(['weather', mapping(['dry', mapping()])], ['region', list(bare('north'))], ['tenant', mapping(['acme', bare('1')])], ['environment', mapping(['dev', mapping(['binds', list(bare('product.store'))], ['change', bare('docs')], ['colour', bare('red')])])])])).toEqual([{ kind: 'scopes', count: 6 }])
    expect(counts(['scopes', mapping(['lane', mapping(['docs', mapping(['change', list(bare('a'))], ['level', bare('L4')], binds('product.store', 'product.store.files', 'product.attic'), ['binds-too', bare('1')])])])])).toEqual([{ kind: 'scopes', count: 2 }, { kind: 'bindsNoSlot', count: 2 }])
    expect(counts(['prefer', list(bare('data-residency'), mapping(['a', bare('b')]), list())])).toEqual([{ kind: 'prefer', count: 2 }])
    const { made } = drawn(headWith(['scopes', mapping(['lane', mapping(['docs', mapping(['level', bare('L4')], ['change', bare('documentation')])])], ['environment', mapping(['dev', mapping(['binds', mapping(['product.store', bare('5')])])])])], ['prefer', list(bare('data-residency'), mapping())]))
    expect(factsOf(made, 'card')).toEqual({ factory: 'made', prefer: '[data-residency]', 'scopes.lane.docs': '{ change: documentation, level: L4 }', 'scopes.environment.dev': '{}' })
    expect(made.leftOut).toEqual([{ kind: 'scopes', count: 1 }, { kind: 'prefer', count: 1 }])
  })

  it('counts a value of an axis that no save would write, with all that stands under it, and draws nothing of it', () => {
    const { made } = drawn(headWith(['scopes', mapping(['environment', mapping(['default', mapping(binds('product.store'))], ['on', mapping()], ['Dev', mapping()], ['dev', mapping()])])]))
    expect(made.leftOut).toEqual([{ kind: 'scopes', count: 3 }])
    expect(factsOf(made, 'card')).toEqual({ factory: 'made', 'scopes.environment.dev': '{}' })
    expect(factsOf(made, 'product.store')).toEqual({ is: 'durable-store', 'parts.files.is': 'object-storage' })
  })

  it('counts what binds says for a value that found no room on the card, and lays it on no slot', () => {
    const values = mapping(...Array.from({ length: READ_BOUNDS.facts }, (_, at): Pair => [`v${at}`, mapping(binds('platform.desk'))]))
    const { made } = drawn(headWith(['scopes', mapping(['environment', values])]))
    expect(made.leftOut).toEqual([{ kind: 'scopes', count: 1 }, { kind: 'facts', count: 1 }])
    expect(Object.keys(factsOf(made, 'platform.desk')).filter((fact) => fact.startsWith('scopes.'))).toEqual(Object.keys(factsOf(made, 'card')).slice(1))
  })

  it('leaves a name that no fact takes out before an operation is laid: a key with a line break, a hidden letter or blanks alone opens, counted', () => {
    for (const key of [`max${sign(10)}wait`, `max${sign(0x200b)}wait`, '  ', 'Max wait']) {
      const { made } = drawn(headWith(['constraints', mapping([key, bare('1')])], ['scopes', mapping(['region', mapping([key, mapping()])])], ['invariants', list(checkOf('held', ['with', mapping([key, bare('1')])]))]))
      expect(made.leftOut).toEqual([{ kind: 'scopes', count: 1 }, { kind: 'constraints', count: 1 }, { kind: 'invariants', count: 1 }])
      expect(shapes(made)).toHaveLength(3)
    }
  })

  it('lays what a value states for a path on the first slot of that path, where two slots of the file say one key', () => {
    const station: Line = mapping(['station', bare('desk')], ['is', bare('station-intake')])
    const { made } = drawn(writeYaml([...HEAD_OF_ONE, ['scopes', mapping(['environment', mapping(['dev', mapping(binds('line.desk'))])])], ['line', list(station, station)]]))
    expect(shapes(made).slice(1).map((each) => `${each.id}: ${Object.keys(each.factory?.facts ?? {}).join(' ')}`)).toEqual(['line.desk: scopes.environment.dev', 'line.slot-1: key'])
    expect(made.leftOut).toEqual([])
  })

  it('finds the slot of a path by one look for each line of binds, however many slots the file holds', () => {
    const paths = Array.from({ length: 40 }, (_, at) => `platform.s${at}`)
    const values = mapping(...Array.from({ length: 20 }, (_, at): Pair => [`v${at}`, mapping(binds(...paths))]))
    const looks = (slots: number): number => {
      const get = vi.spyOn(Map.prototype, 'get')
      try {
        definitionDrawn([...HEAD_OF_ONE, ['scopes', mapping(['environment', values])], ['platform', slotsOf(slots)]], MADE_UP_MAP, 'ground')
        return get.mock.calls.filter(([key]) => typeof key === 'string' && paths.includes(key)).length
      } finally {
        get.mockRestore()
      }
    }
    expect([looks(40), looks(900)]).toEqual([20 * 40, 20 * 40])
  })
})

describe('the four parts of a definition file as a stranger writes them', () => {
  const madeKey = (random: () => number): string => madePairs(random, 1, 0)[0][0]
  /** What the form has at a place, or any made-up value there. */
  const formOr = (random: () => number, ofTheForm: () => Line): Line => (random() < 0.75 ? ofTheForm() : madeLine(random, 2))
  /** A mapping of a few keys, each a key of the form or a made-up one. */
  const keyed = (random: () => number, known: readonly string[], most: number, value: (key: string) => Line): Line =>
    mapping(...[...new Set(Array.from({ length: 1 + Math.floor(random() * most) }, () => (random() < 0.7 ? oneOf(random, known) : madeKey(random))))].map((key): Pair => [key, value(key)]))
  function strangerParts(random: () => number): Pair[] {
    const any = (depth: number) => (): Line => madeLine(random, depth)
    const differs = (): Line => formOr(random, () => keyed(random, ['needs', 'is', 'uses', 'about'], 3, any(2)))
    const value = (): Line => formOr(random, () => keyed(random, ['binds', 'change', 'level'], 3, (key) => (key === 'binds' ? formOr(random, () => keyed(random, ['product.rentals-db', 'gates.merge', 'line.intake', 'platform.runtime', 'line.intake.intake-schedule'], 3, differs)) : any(0)())))
    const check = (): Line => formOr(random, () => keyed(random, ['id', 'check', 'with', 'every', 'on-break', 'about'], 8, (key) => (key === 'with' ? formOr(random, () => keyed(random, ['when', 'max-age'], 2, any(1))) : any(0)())))
    return [
      ['scopes', formOr(random, () => keyed(random, ['environment', 'lane', 'tenant', 'region'], 3, () => formOr(random, () => keyed(random, ['dev', 'docs', 'default', 'on'], 3, value))))],
      ['constraints', formOr(random, () => keyed(random, ['data-residency', 'max-wait'], 3, any(1)))],
      ['prefer', formOr(random, () => list(...Array.from({ length: Math.floor(random() * 4) }, any(1))))],
      ['invariants', formOr(random, () => list(...Array.from({ length: Math.floor(random() * 5) }, check)))],
    ]
  }

  it('opens every one of 2,000 seeded files whose four parts hold made-up keys and values at every place, with no operation refused, no repair, and no name that a fact does not take', { timeout: 240_000 }, () => {
    const read = readDefinitionText(kept('first'))
    if ('refused' in read) throw new Error(JSON.stringify(read.refused))
    const random = seeded(29730)
    const seen = { files: 0, repairs: 0, names: 0, checks: 0, constraints: 0, values: 0, differs: 0, preferences: 0 }
    for (let file = 0; file < 2_000; file += 1) {
      const { made, doc } = drawn(writeYaml([...read.head, ...strangerParts(random)]), app)
      const facts = shapes(made).map((each) => Object.keys(each.factory?.facts ?? {}))
      seen.files += 1
      seen.repairs += parseDocument(JSON.parse(JSON.stringify(doc))).repairs
      seen.names += facts.flat().filter((name) => !isFactName(name)).length
      if (made.checks > 0) seen.checks += 1
      if (facts[0].some((name) => name.startsWith('constraints.'))) seen.constraints += 1
      if (facts[0].some((name) => name.startsWith('scopes.'))) seen.values += 1
      if (facts.slice(1).some((names) => names.some((name) => name.startsWith('scopes.')))) seen.differs += 1
      if (facts[0].includes('prefer')) seen.preferences += 1
    }
    expect(seen).toMatchObject({ files: 2_000, repairs: 0, names: 0 })
    for (const drawnOften of [seen.checks, seen.constraints, seen.values, seen.differs, seen.preferences]) expect(drawnOften).toBeGreaterThan(40)
  })
})
