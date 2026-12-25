import { describe, expect, it } from 'vitest'
import { comesWith } from '../packs/said'
import { readShape } from '../packs/shape'
import { shippedPacks } from '../packs/shipped'
import { CONCEPT_GROUPS, conceptById, CONCEPTS, createDocument, createNode, EVERY_SHIPPED_PACK, runsLike, SHIPPED_PACKS, SHIPPED_ROW_PACKS } from './defaults'
import { CONCEPT_DEFAULTS, resolveNodeFactory } from './factory'
import { packFacts } from './packFacts'
import { nameKey } from './shapeFilter'
import { parseDocument } from './validate'

/**
 * Every shape of the catalogue comes as a file of a pack (builtin/<pack>/shapes), with how it runs and the
 * everyday words it is found by. A wrong word in such a file is caught here, where the compiler does not see it.
 */
describe('the packs that come with the app, as the catalogue takes them', () => {
  /** Whether a folder holds its shapes as rows of a table: such a folder is kept beside the packs. */
  const ofRows = ({ id }: { id: string }): boolean => SHIPPED_ROW_PACKS.some((pack) => pack.id === id)
  const listed = shippedPacks().filter((folder) => !ofRows(folder))

  it('read with no fault, and nothing of them is left: the packs, and the folder of rows that is kept beside them', () => {
    const read = (packs: typeof SHIPPED_PACKS) => packs.map(({ id, faults, left }) => ({ id, faults, left }))
    expect(read(SHIPPED_PACKS)).toEqual(listed.map(({ id }) => ({ id, faults: [], left: [] })))
    expect(read(SHIPPED_ROW_PACKS)).toEqual(shippedPacks().filter(ofRows).map(({ id }) => ({ id, faults: [], left: [] })))
  })

  it('keep the folder aws beside the packs of files, holding its 762 shapes: SHIPPED_PACKS and the facts of the packs do not name it, and the list of every pack counts it', () => {
    expect(SHIPPED_ROW_PACKS.map(({ id, shapes }) => [id, shapes.length])).toEqual([['aws', 762]])
    expect([...SHIPPED_PACKS, ...packFacts()].filter(({ id }) => id === 'aws')).toEqual([])
    const counts = (said: string): number[] => (/: ([\d,]+) shapes in (\d+) packs/.exec(said) ?? []).slice(1).map((count) => Number(count.replace(',', '')))
    const [shapes, packs] = counts(comesWith(SHIPPED_PACKS))
    expect(counts(comesWith(EVERY_SHIPPED_PACK))).toEqual([shapes + 762, packs + 1])
    expect(SHIPPED_PACKS).toHaveLength(listed.length)
  })

  it('give a shape for every file of a shape', () => {
    expect(SHIPPED_PACKS.map((pack) => [pack.id, pack.shapes.length])).toEqual(listed.map((pack) => [pack.id, pack.shapes.length]))
  })

  it("put each shape in the catalogue once, under the name of its file", () => {
    const shapes = SHIPPED_PACKS.flatMap((pack) => pack.shapes)
    expect(shapes.length).toBeGreaterThan(0)
    for (const shape of shapes) {
      expect(CONCEPTS.filter((concept) => concept.id === shape.id)).toEqual([shape])
      expect(conceptById(shape.id)).toBe(shape)
    }
  })

  it('are every shape of the catalogue, each at a place of its own: none is written in the code, and no two files say the same order', () => {
    const orders = SHIPPED_PACKS.flatMap((pack) => pack.shapes.map((shape) => pack.orders.get(shape.id)))
    expect(CONCEPTS).toHaveLength(orders.length)
    expect(orders.filter((order) => order === undefined)).toEqual([])
    expect(new Set(orders).size).toBe(orders.length)
  })

  it('run a shape as its own file says, and no shape by a row that is written anywhere else', () => {
    const saying = SHIPPED_PACKS.flatMap((pack) => pack.shapes).filter((shape) => shape.run !== undefined)
    expect(saying.length).toBeGreaterThan(0)
    for (const shape of saying) expect(CONCEPT_DEFAULTS[shape.id], shape.id).toBe(shape.run)
    expect(Object.keys(CONCEPT_DEFAULTS).sort()).toEqual(saying.map((shape) => shape.id).sort())
  })

  it("begin every id with the folder's name and a hyphen, where the pack's name is no family of the Library; the ids of the pack Network begin with \"net-\", so that none is word for word the label of a service, and the ids of the pack Data platforms are the plain names of the products and formats that its shapes stand for", () => {
    const families: readonly string[] = CONCEPT_GROUPS
    const others = SHIPPED_PACKS.filter((pack) => !families.includes(pack.name))
    expect(others.flatMap((pack) => pack.shapes).length).toBeGreaterThan(0)
    for (const pack of others.filter((one) => one.id !== 'data-platforms')) {
      for (const { id } of pack.shapes) {
        if (pack.id === 'network' ? !id.startsWith('net-') : !id.startsWith(`${pack.id}-`)) expect.fail(`"${id}" of the pack "${pack.id}" does not begin with "${pack.id}-": the pack's name ("${pack.name}") is no family of the Library, so each of its ids begins with its folder's name. Call the new shape's file "${pack.id}-${id}.json".`)
      }
    }
  })

  it('are each named as no other pack is, capitals and runs of blanks not counted', () => {
    const seen = new Map<string, string>()
    for (const pack of SHIPPED_PACKS) {
      const older = seen.get(nameKey(pack.name))
      if (older) expect.fail(`The packs "${older}" and "${pack.id}" are both named "${pack.name}": give the new pack a name that no other pack has.`)
      seen.set(nameKey(pack.name), pack.id)
    }
  })

  it('each say when to use them, where they bring shapes', () => {
    const ofShapes = SHIPPED_PACKS.filter((pack) => pack.brings.includes('shapes'))
    expect(ofShapes.length).toBeGreaterThan(0)
    const silent = ofShapes.filter((pack) => pack.use === undefined).map((pack) => pack.id)
    expect(silent, 'Say when to use the pack in "use" of its superglass-pack.json: one line.').toEqual([])
  })

  it('say when to use them and how their shapes go together in full: what is taken is what the small file says, so neither was cut at its bound', () => {
    for (const { id, manifest } of shippedPacks()) {
      const written = JSON.parse(manifest) as { use?: string; together?: string }
      const taken = [...SHIPPED_PACKS, ...SHIPPED_ROW_PACKS].find((pack) => pack.id === id)
      expect({ use: taken?.use, together: taken?.together }, `${id}: "use" and "together" are one line each, and a line that is longer than its bound is cut there: say it shorter.`).toEqual({ use: written.use, together: written.together })
    }
  })
})

describe("the numbers of a style that a shape's file can say", () => {
  /** What the validator makes of a number a drawing stores in a shape's style. */
  function limited(field: 'opacity' | 'strokeWidth' | 'fontSize', stored: number): number {
    const doc = createDocument()
    const node = createNode({ layerId: doc.groundLayerId, style: { [field]: stored } })
    doc.nodes[node.id] = node
    return parseDocument(JSON.parse(JSON.stringify(doc))).doc.nodes[node.id].style[field]
  }

  it.each(['opacity', 'strokeWidth', 'fontSize'] as const)('hold %s to the bounds the validator limits a drawing to', (field) => {
    const taken = (value: number): boolean => readShape('router', JSON.stringify({ name: 'Router', hint: 'h', group: 'Tools', kind: 'box', style: { [field]: value } }), { kinds: ['box'], groups: ['Tools'], hasGlyph: () => false }).ok
    const [least, most] = [limited(field, -1e9), limited(field, 1e9)]
    expect([least, most].map(taken)).toEqual([true, true])
    expect([least - 0.001, most + 0.001].map(taken)).toEqual([false, false])
  })
})

describe('a shape whose file says it is like a shape of the catalogue', () => {
  it('runs as that shape: by its row of a run and by every rule that asks what a shape runs like', () => {
    const queue = conceptById('work-queue')
    if (!queue) throw new Error('The catalogue has no work queue.')
    CONCEPTS.push({ id: 'ticket-line', name: 'Ticket line', label: 'Ticket line', hint: 'Tickets waiting for an agent', group: queue.group, kind: queue.kind, like: 'work-queue' })
    try {
      const doc = createDocument()
      const run = (concept: string) => resolveNodeFactory(doc, createNode({ concept, layerId: doc.groundLayerId }))
      expect(runsLike('ticket-line')).toBe('work-queue')
      expect(run('ticket-line')).toEqual(run('work-queue'))
      expect(run('work-queue')).not.toEqual(run('step'))
    } finally {
      CONCEPTS.pop()
    }
  })
})
