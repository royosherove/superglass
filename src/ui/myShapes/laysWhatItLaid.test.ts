// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { getCommand } from '../../commands/registry'
import type { Pack, PackList, PackShape } from '../../extend/packs/client'
import { conceptById, createDocument, createNode } from '../../model/defaults'
import { nodeFactoryDefaults } from '../../model/factory'
import { parseDocument } from '../../model/validate'
import { layCopiedShapes } from './copiedShapes'
import type { ShapeRoads } from './copiedShapes'
import { laidPacks } from './packsLaid'

/**
 * What the laying of a copied pack leaves in the model, the commands and the Library, each as a text written out:
 * the whole concept in the order of its keys, the title of its command and the run a new shape of it starts with.
 */

/** The sign between a shape's name and its pack's. */
const DOT = String.fromCodePoint(183)

const LADDER = { name: 'Ladder', hint: 'Reaches the upper branches', group: 'Tools', kind: 'box' }
const PICKER = { name: 'Picker', hint: 'Takes the ripe fruit down', like: 'swarm' }
const PRESS = { name: 'Press', hint: 'Turns fruit into juice', group: 'Workflows', kind: 'cylinder', run: { takes: 45, makes: 'result' } }
const WEIGHER = { name: 'Weigher', hint: 'Says how much was picked', group: 'Tools', kind: 'ellipse', glyph: 'scale' }
const CRATE = { name: 'Crate', hint: 'Holds what was picked', group: 'Context', kind: 'parallelogram', label: 'Crate of pears', words: 'bin basket punnet', style: { fill: '#7a5c2e', stroke: '#3d2b12', opacity: 0.85, bold: true } }
const NURSERY = { name: 'Nursery for the young trees of next year', hint: 'Where the young trees stand', group: 'Environments', kind: 'roundedBox' }
const SAPLING = { name: 'Sapling', hint: 'A tree in its first year', group: 'Tools', kind: 'diamond' }
const SHED = { name: 'Shed', hint: 'Keeps the tools dry', group: 'Tools', kind: 'box' }

/** A folder's name and a file's name as long as an id takes them: 30 letters and 80. */
const LONG_FOLDER = `grove-${'a'.repeat(24)}`
const LONG_FILE = `sapling-${'b'.repeat(72)}`

const FILES: Record<string, string> = {
  ladder: JSON.stringify(LADDER),
  picker: JSON.stringify(PICKER),
  press: JSON.stringify(PRESS),
  weigher: JSON.stringify(WEIGHER),
  crate: JSON.stringify(CRATE),
  nursery: JSON.stringify(NURSERY),
  torn: '{ "name": "Torn"',
  Basket: JSON.stringify(LADDER),
  'wheel.barrow': JSON.stringify(LADDER),
  [LONG_FILE]: JSON.stringify(SAPLING),
  database: JSON.stringify(SHED),
}

const pack = (id: string, name: string, shapes: string[], over: Partial<Pack> = {}): Pack => ({ id, name, byHand: true, icons: [], shapes, mark: 'first', left: [], faults: [], ...over })
const list = (...packs: Pack[]): PackList => ({ folder: '/srv/orchard/packs', packs, left: [], unread: null })

const ORCHARD = pack('orchard', 'Orchard kit', ['ladder', 'picker', 'torn', 'press', 'Basket', 'weigher', 'wheel.barrow', 'crate', 'nursery'])
const GROVE = pack(LONG_FOLDER, 'Grove', [LONG_FILE])
/** A pack whose folder and whose file are named as shapes of the app are. */
const NAMESAKE = pack('agent', 'Namesakes', ['database'])

/** The server stood in: it hands each file that it has as text, with no picture, and keeps which folders were asked for. */
function serving(files: Record<string, string> = FILES): { roads: ShapeRoads; asked: string[] } {
  const asked: string[] = []
  const roads: ShapeRoads = {
    ask: async (folder, ids) => {
      asked.push(folder)
      return ids.flatMap((id): PackShape[] => (id in files ? [{ id, text: files[id], picture: false, svg: null }] : []))
    },
    picture: async () => null,
  }
  return { roads, asked }
}

/** A server that does not answer. */
const SILENT: ShapeRoads = { ask: async () => null, picture: async () => null }

/** What the app holds of a laid shape: its concept, the title of its command and the run of a new shape of it. */
function saidOf(id: string): { concept: string; title: string | undefined; run: string } | null {
  const concept = conceptById(id)
  if (!concept) return null
  const doc = createDocument()
  const node = { ...createNode({ layerId: doc.groundLayerId, kind: concept.kind, label: concept.label }), concept: id }
  return { concept: JSON.stringify(concept), title: getCommand(`insert.concept.${id}`)?.title, run: JSON.stringify(nodeFactoryDefaults(doc, node)) }
}

/** What the Library keeps of the laid packs, each shape by its id. */
const keptSaid = (): string => JSON.stringify(laidPacks().map(({ shapes, ...kept }) => ({ ...kept, shapes: shapes.map((shape) => shape.id) })))

/** The run of a new shape whose file says nothing of a run, in a family that says nothing of one either. */
const PLAIN_RUN = '{"role":"work","by":"system","workers":0,"takes":0,"varies":0,"hours":"always","holds":0,"patience":0,"gathers":0,"joins":false,"outcomes":{},"sends":"one","laps":0,"makes":"","every":0,"cost":0,"costPerHour":0,"tokens":0,"fails":0,"resumes":false,"flaws":0,"catches":0,"budget":0,"facts":{}}'

/** What each laid shape leaves, in the order of the laying. */
const LAID: Record<string, { concept: string; title: string; run: string }> = {
  'x-orchard.ladder': {
    concept: `{"id":"x-orchard.ladder","name":"Ladder ${DOT} Orchard kit","group":"Tools","kind":"box","label":"Ladder","hint":"Reaches the upper branches"}`,
    title: `Ladder ${DOT} Orchard kit`,
    run: PLAIN_RUN,
  },
  'x-orchard.picker': {
    concept: `{"id":"x-orchard.picker","name":"Picker ${DOT} Orchard kit","group":"Agents","kind":"cloud","label":"Picker","hint":"Takes the ripe fruit down","size":{"width":220,"depth":130,"height":64},"sim":{"delay":0.5},"like":"swarm"}`,
    title: `Picker ${DOT} Orchard kit`,
    run: '{"role":"work","by":"agent","workers":16,"takes":600,"varies":0.6,"hours":"always","holds":0,"patience":0,"gathers":0,"joins":false,"outcomes":{},"sends":"one","laps":0,"makes":"","every":0,"cost":0.9,"costPerHour":0,"tokens":60000,"fails":0,"resumes":false,"flaws":0.1,"catches":0,"budget":0,"facts":{}}',
  },
  'x-orchard.press': {
    concept: `{"id":"x-orchard.press","name":"Press ${DOT} Orchard kit","group":"Workflows","kind":"cylinder","label":"Press","hint":"Turns fruit into juice"}`,
    title: `Press ${DOT} Orchard kit`,
    run: '{"role":"work","by":"code","workers":0,"takes":45,"varies":0.2,"hours":"always","holds":0,"patience":0,"gathers":0,"joins":false,"outcomes":{},"sends":"one","laps":0,"makes":"result","every":0,"cost":0,"costPerHour":0,"tokens":0,"fails":0,"resumes":false,"flaws":0,"catches":0,"budget":0,"facts":{}}',
  },
  'x-orchard.weigher': {
    concept: `{"id":"x-orchard.weigher","name":"Weigher ${DOT} Orchard kit","group":"Tools","kind":"ellipse","label":"Weigher","hint":"Says how much was picked","glyph":"scale"}`,
    title: `Weigher ${DOT} Orchard kit`,
    run: PLAIN_RUN,
  },
  'x-orchard.crate': {
    concept: `{"id":"x-orchard.crate","name":"Crate ${DOT} Orchard kit","group":"Context","kind":"parallelogram","label":"Crate of pears","hint":"Holds what was picked","style":{"fill":"#7a5c2e","stroke":"#3d2b12","opacity":0.85,"bold":true},"words":"bin basket punnet"}`,
    title: `Crate ${DOT} Orchard kit`,
    run: '{"role":"work","by":"system","workers":0,"takes":0.3,"varies":0.3,"hours":"always","holds":0,"patience":0,"gathers":0,"joins":false,"outcomes":{},"sends":"one","laps":0,"makes":"","every":0,"cost":0,"costPerHour":0,"tokens":0,"fails":0,"resumes":false,"flaws":0,"catches":0,"budget":0,"facts":{}}',
  },
  'x-orchard.nursery': {
    concept: `{"id":"x-orchard.nursery","name":"Nursery for the young trees of next year ${DOT} Orchard kit","group":"Environments","kind":"roundedBox","label":"Nursery for the young trees of next year","hint":"Where the young trees stand"}`,
    title: `Nursery for the young trees of next year ${DOT} Orchard kit`,
    run: PLAIN_RUN,
  },
  [`x-${LONG_FOLDER}.${LONG_FILE}`]: {
    concept: `{"id":"x-${LONG_FOLDER}.${LONG_FILE}","name":"Sapling ${DOT} Grove","group":"Tools","kind":"diamond","label":"Sapling","hint":"A tree in its first year"}`,
    title: `Sapling ${DOT} Grove`,
    run: PLAIN_RUN,
  },
  'x-agent.database': {
    concept: `{"id":"x-agent.database","name":"Shed ${DOT} Namesakes","group":"Tools","kind":"box","label":"Shed","hint":"Keeps the tools dry"}`,
    title: `Shed ${DOT} Namesakes`,
    run: PLAIN_RUN,
  },
}

const KEPT = `[{"folder":"orchard","name":"Orchard kit","shapes":["x-orchard.ladder","x-orchard.picker","x-orchard.press","x-orchard.weigher","x-orchard.crate","x-orchard.nursery"]},{"folder":"${LONG_FOLDER}","name":"Grove","shapes":["x-${LONG_FOLDER}.${LONG_FILE}"]},{"folder":"agent","name":"Namesakes","shapes":["x-agent.database"]}]`

beforeEach(() => layCopiedShapes(list(), serving({}).roads))

describe('a copied pack, laid', () => {
  it('leaves each shape as the concept, the command and the run that are written out here, and the Library the packs', async () => {
    await layCopiedShapes(list(ORCHARD, GROVE, NAMESAKE), serving().roads)
    const ids = laidPacks().flatMap((kept) => kept.shapes.map((shape) => shape.id))
    expect(ids).toEqual(Object.keys(LAID))
    for (const id of ids) expect(saidOf(id), id).toEqual(LAID[id])
    expect(keptSaid()).toBe(KEPT)
    for (const kept of laidPacks()) for (const shape of kept.shapes) expect(shape).toBe(conceptById(shape.id))
    expect([conceptById('agent')?.name, conceptById('database')?.name].join()).not.toContain(DOT)
  })

  it('holds a size and a data flow of its own where its file takes them from a shape of the app', async () => {
    await layCopiedShapes(list(ORCHARD), serving().roads)
    const laid = conceptById('x-orchard.picker')!
    const like = conceptById('swarm')!
    const was = JSON.stringify(like)
    expect([laid.size, laid.sim]).toEqual([like.size, like.sim])
    Object.assign(laid.size!, { width: 7 })
    Object.assign(laid.sim!, { delay: 9 })
    expect(JSON.stringify(like)).toBe(was)
  })

  it('keeps what was laid of a pack that the server does not answer for, and lets it go when the pack comes with a fault', async () => {
    await layCopiedShapes(list(ORCHARD), serving().roads)
    await layCopiedShapes(list({ ...ORCHARD, mark: 'second' }), SILENT)
    expect(saidOf('x-orchard.press')).toEqual(LAID['x-orchard.press'])
    await layCopiedShapes(list({ ...ORCHARD, mark: 'third', shapes: [], faults: ['Its card cannot be read.'] }), serving().roads)
    expect(saidOf('x-orchard.press')).toBeNull()
    expect(getCommand('insert.concept.x-orchard.press')).toBeUndefined()
    expect(keptSaid()).toBe('[]')
  })

  it('says the folder after the name of each of two packs of one name, and the name alone again when the twin goes', async () => {
    await layCopiedShapes(list(ORCHARD, pack('orchard-two', 'Orchard kit', ['ladder'])), serving().roads)
    expect(saidOf('x-orchard.ladder')?.title).toBe(`Ladder ${DOT} Orchard kit (orchard)`)
    expect(conceptById('x-orchard-two.ladder')?.name).toBe(`Ladder ${DOT} Orchard kit (orchard-two)`)
    await layCopiedShapes(list(ORCHARD), serving().roads)
    expect(saidOf('x-orchard.ladder')).toEqual(LAID['x-orchard.ladder'])
    expect(conceptById('x-orchard-two.ladder')).toBeUndefined()
  })

  it('lays nothing of a folder whose name can stand in no id, and asks nothing of it', async () => {
    const { roads, asked } = serving()
    await layCopiedShapes(list(pack('Orchard_Shed', 'Shed kit', ['ladder'])), roads)
    expect(asked).toEqual([])
    expect(keptSaid()).toBe('[]')
  })
})

describe('a drawing that holds a shape of a pack that is away', () => {
  it('opens with the id and the look that it keeps', () => {
    const doc = createDocument()
    const node = { ...createNode({ layerId: doc.groundLayerId, kind: 'parallelogram', label: 'Crate of pears' }), concept: 'x-orchard.crate' }
    doc.nodes[node.id] = node
    const opened = parseDocument(JSON.parse(JSON.stringify(doc))).doc.nodes[node.id]
    expect(conceptById(node.concept)).toBeUndefined()
    expect(opened).toMatchObject({ concept: node.concept, kind: node.kind, label: node.label, size: node.size, style: node.style })
  })
})
