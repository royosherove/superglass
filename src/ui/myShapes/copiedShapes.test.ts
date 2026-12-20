// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { runScenario } from '../../api/factory'
import { applyOps } from '../../api/ops'
import type { Op } from '../../api/ops'
import { shapeAsPicked } from '../../commands/connectedShape'
import { toasts } from '../../commands/defs/testkit'
import { getCommand } from '../../commands/registry'
import { PACKS_WITHIN } from '../../extend/packs/client'
import type { Pack, PackList, PackShape } from '../../extend/packs/client'
import { conceptById, CONCEPTS, createDocument, createNode, layCopiedConcepts, runsLike } from '../../model/defaults'
import { factoryGraph } from '../../factory/runStore'
import { resolveNodeFactory } from '../../model/factory'
import type { ArchDocument, NodeItem } from '../../model/types'
import { EXTENT, parseDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { isGateway } from '../factory/simulate/model/fields'
import { layCopiedShapes, notLaidIn, notLaidSays } from './copiedShapes'
import type { ShapeRoads } from './copiedShapes'
import { laidPacks } from './packsLaid'

const ROUTER = { name: 'Router', hint: 'Sends each request to the agent that can answer it', group: 'Agents', kind: 'hexagon', style: { fill: '#2f7de1' }, size: { width: 120, depth: 90, height: 24 }, words: 'dispatcher switchboard' }
const SLOW = { name: 'Slow step', hint: 'A step that takes its time', group: 'Tools', kind: 'box', run: { takes: 0.25 } }
const HELPER = { name: 'Helper', hint: 'Helps an agent', like: 'agent' }
const INBOX = { name: 'Inbox', hint: 'Where work comes in', group: 'Tools', kind: 'ellipse', run: { role: 'source', every: 600 } }
const SORTER = { name: 'Sorter', hint: 'Sends small work one way and large work the other', group: 'Tools', kind: 'diamond', run: { outcomes: { small: 0.5, large: 0.5 } } }
const TRAY = { name: 'Tray', hint: 'Where finished work is left', group: 'Tools', kind: 'box', run: { makes: 'result' } }

const pack = (over: Partial<Pack> = {}): Pack => ({ id: 'hello', name: 'Hello pack', byHand: true, icons: [], shapes: [], mark: 'm1', left: [], faults: [], ...over })
const list = (...packs: Pack[]): PackList => ({ folder: '/w/packs', packs, left: [], unread: null })

/** The server and the importer stood in: the server hands each file as text, the importer writes artwork of its own; what was asked of the one and read by the other is kept. */
function standIns(files: Record<string, Record<string, unknown> | string>, pictures: Record<string, string> = {}) {
  const asked: string[][] = []
  const read: string[] = []
  const roads: ShapeRoads = {
    ask: async (_, ids) => {
      asked.push([...ids])
      return ids.flatMap((id): PackShape[] => (id in files ? [{ id, text: typeof files[id] === 'string' ? files[id] : JSON.stringify(files[id]), picture: id in pictures, svg: pictures[id] ?? null }] : []))
    },
    picture: async (text) => {
      read.push(text)
      return text.includes('nothing') ? null : { svg: `artwork of ${text}`, problems: [] }
    },
  }
  return { roads, asked, read }
}

function drawingWith(...concepts: string[]): { doc: ArchDocument; nodes: NodeItem[] } {
  const doc = createDocument()
  const nodes = concepts.map((concept, index) => ({ ...createNode({ layerId: doc.groundLayerId, kind: 'hexagon', label: `Shape ${index}` }), concept }))
  for (const node of nodes) doc.nodes[node.id] = node
  return { doc, nodes }
}

beforeEach(async () => {
  await layCopiedShapes(list(), standIns({}).roads)
  useUI.setState({ toasts: [] })
  useDoc.getState().setDocument(createDocument())
})

describe('the shapes of a copied pack, laid', () => {
  it('are concepts of the model under an id that names the pack, called by their own name and the pack\'s, each with its command', async () => {
    await layCopiedShapes(list(pack({ shapes: ['router'] })), standIns({ router: ROUTER }).roads)
    expect(conceptById('x-hello.router')).toEqual({ ...ROUTER, id: 'x-hello.router', name: 'Router · Hello pack', label: 'Router' })
    expect(getCommand('insert.concept.x-hello.router')?.title).toBe('Router · Hello pack')
    expect(conceptById('router')).toBeUndefined()
  })

  it('hold what the app\'s reader wrote of the file and nothing else of its text', async () => {
    const text = JSON.stringify({ ...ROUTER, name: `Router${'!'.repeat(100)}`, id: 'agent', shipped: true, onload: 'x()', __proto__: { polluted: 1 }, run: { takes: 0.1 }, aws: { category: 'Compute' } })
    await layCopiedShapes(list(pack({ shapes: ['router'] })), standIns({ router: text }).roads)
    const laid = conceptById('x-hello.router')!
    expect(Object.keys(laid).sort()).toEqual(['group', 'hint', 'id', 'kind', 'label', 'name', 'size', 'style', 'words'])
    expect(laid.name).toBe(`Router${'!'.repeat(34)} · Hello pack`)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('leave out a file the reader refuses, also one the server handed all the same', async () => {
    const files = { router: ROUTER, broken: '{', huge: { ...ROUTER, size: { width: 1e308 } }, Loud: ROUTER }
    await layCopiedShapes(list(pack({ shapes: ['router', 'broken', 'huge', 'Loud'] })), standIns(files).roads)
    expect(conceptById('x-hello.router')).toBeDefined()
    for (const id of ['x-hello.broken', 'x-hello.huge', 'x-hello.Loud']) expect(conceptById(id), id).toBeUndefined()
  })

  it('carry their own picture only as the importer rebuilt it, once a person picks them; one the importer makes nothing of is left out and the shape stands', async () => {
    const { roads } = standIns({ router: ROUTER, crate: { ...ROUTER, name: 'Crate' } }, { router: '<svg onload="x()">a stranger\'s</svg>', crate: '<svg>nothing</svg>' })
    await layCopiedShapes(list(pack({ shapes: ['router', 'crate'] })), roads)
    expect(await armed('router')).toEqual({ own: { concept: 'x-hello.router', artSvg: 'artwork of <svg onload="x()">a stranger\'s</svg>', size: ROUTER.size } })
    expect(await armed('crate')).toEqual({ concept: 'x-hello.crate' })
  })

  it('are asked for 24 at a time, and not again while their pack\'s mark stands', async () => {
    const ids = Array.from({ length: 30 }, (_, index) => `shape-${index}`)
    const { roads, asked } = standIns(Object.fromEntries(ids.map((id) => [id, ROUTER])))
    await layCopiedShapes(list(pack({ shapes: ids })), roads)
    expect(asked.map((names) => names.length)).toEqual([24, 6])
    await layCopiedShapes(list(pack({ shapes: ids })), roads)
    expect(asked).toHaveLength(2)
    await layCopiedShapes(list(pack({ shapes: ids, mark: 'm2' })), roads)
    expect(asked).toHaveLength(4)
  })

  it('go when their pack goes, and two packs that bring a shape of one name each keep their own', async () => {
    const { roads } = standIns({ router: ROUTER })
    await layCopiedShapes(list(pack({ shapes: ['router'] }), pack({ id: 'more', name: 'More', shapes: ['router'] })), roads)
    expect(conceptById('x-hello.router')?.name).toBe('Router · Hello pack')
    expect(conceptById('x-more.router')?.name).toBe('Router · More')
    await layCopiedShapes(list(pack({ id: 'more', name: 'More', shapes: ['router'] })), roads)
    expect(conceptById('x-hello.router')).toBeUndefined()
    expect(getCommand('insert.concept.x-hello.router')).toBeUndefined()
    expect(conceptById('x-more.router')).toBeDefined()
  })

  it("say their pack's folder after its name while another listed pack shows the same name: named anew when the twin comes and plainly again when it goes, with nothing asked of their pack again", async () => {
    const { roads, asked } = standIns({ valve: { ...ROUTER, name: 'Valve' } })
    const twin = pack({ id: 'twin-a', name: 'Twin pack', shapes: ['valve'] })
    const comes = pack({ id: 'twin-b', name: 'twin PACK', shapes: ['valve'] })
    await layCopiedShapes(list(twin), roads)
    expect(conceptById('x-twin-a.valve')?.name).toBe('Valve · Twin pack')
    await layCopiedShapes(list(twin, comes), roads)
    expect([conceptById('x-twin-a.valve')?.name, conceptById('x-twin-b.valve')?.name]).toEqual(['Valve · Twin pack (twin-a)', 'Valve · twin PACK (twin-b)'])
    expect(getCommand('insert.concept.x-twin-a.valve')?.title).toBe('Valve · Twin pack (twin-a)')
    await layCopiedShapes(list(twin), roads)
    expect(conceptById('x-twin-a.valve')?.name).toBe('Valve · Twin pack')
    expect(getCommand('insert.concept.x-twin-a.valve')?.title).toBe('Valve · Twin pack')
    expect(asked).toHaveLength(2)
  })

  it('stand under their pack\'s id where the folder and the file are named as the app\'s own, "kiro" and "agent.json": the app\'s AI agent and its Database stay what they were', async () => {
    const own = { agent: conceptById('agent'), database: conceptById('database') }
    await layCopiedShapes(list(pack({ id: 'kiro', name: 'Mine', shapes: ['agent'] })), standIns({ agent: { ...ROUTER, name: 'Database' } }).roads)
    expect(conceptById('x-kiro.agent')).toMatchObject({ id: 'x-kiro.agent', name: 'Database · Mine', label: 'Database' })
    expect(getCommand('insert.concept.x-kiro.agent')?.title).toBe('Database · Mine')
    expect(conceptById('agent')).toBe(own.agent)
    expect(conceptById('database')).toBe(own.database)
    expect([own.agent?.name, own.database?.name]).toEqual(['AI agent', 'Database'])
  })

  it('keep what was laid of a pack whose shapes the server did not answer for', async () => {
    await layCopiedShapes(list(pack({ shapes: ['router'] })), standIns({ router: ROUTER }).roads)
    await layCopiedShapes(list(pack({ shapes: ['router'], mark: 'm2' })), { ...standIns({}).roads, ask: async () => null })
    expect(conceptById('x-hello.router')).toBeDefined()
  })
})

describe('a run with a copied pack\'s shape', () => {
  it('reads the pack\'s row once the pack is laid, also in a drawing that was read before it: the drawing first, the pack second', async () => {
    const { doc, nodes } = drawingWith('x-hello.slow', 'x-hello.helper')
    const plain = resolveNodeFactory(doc, nodes[0])
    const agent = resolveNodeFactory(doc, { ...createNode({ layerId: doc.groundLayerId, concept: 'agent' }) })
    expect(resolveNodeFactory(doc, nodes[1]).by).not.toBe(agent.by)
    await layCopiedShapes(list(pack({ shapes: ['slow', 'helper'] })), standIns({ slow: SLOW, helper: HELPER }).roads)
    expect(resolveNodeFactory(doc, nodes[0]).takes).toBe(0.25)
    expect(resolveNodeFactory(doc, nodes[0])).not.toEqual(plain)
    expect(runsLike('x-hello.helper')).toBe('agent')
    expect(resolveNodeFactory(doc, nodes[1])).toEqual(agent)
    await layCopiedShapes(list(), standIns({}).roads)
    expect(resolveNodeFactory(doc, nodes[0])).toEqual(plain)
  })

  it('is of the pack\'s row in the graph of the open drawing too, which was read before the pack and did not change since', async () => {
    const { doc, nodes } = drawingWith('x-hello.slow')
    useDoc.getState().setDocument(doc)
    const before = factoryGraph().stations.get(nodes[0].id)!.takes
    await layCopiedShapes(list(pack({ shapes: ['slow'] })), standIns({ slow: SLOW }).roads)
    expect(useDoc.getState().doc).toBe(doc)
    expect(before).not.toBe(0.25)
    expect(factoryGraph().stations.get(nodes[0].id)!.takes).toBe(0.25)
    await layCopiedShapes(list(), standIns({}).roads)
    expect(factoryGraph().stations.get(nodes[0].id)!.takes).toBe(before)
  })

  it('takes no copied shape for a gateway by the letters of its file\'s name', () => {
    expect(isGateway({ concept: 'llm-gateway' })).toBe(true)
    expect(isGateway({ concept: 'x-hello.my-gateway' })).toBe(false)
  })

  it('runs a whole drawing of the pack\'s shapes by what their files say: work starts and leaves by both ends', async () => {
    const files = { inbox: INBOX, slow: SLOW, sorter: SORTER, tray: TRAY }
    const shapes = { inbox: 'inbox', slow: 'slow', sorter: 'sorter', one: 'tray', other: 'tray' }
    const arrows = [['inbox', 'slow'], ['slow', 'sorter'], ['sorter', 'one'], ['sorter', 'other']]
    const ops: Op[] = [...Object.entries(shapes).map(([id, file]): Op => ({ op: 'addShape', id, concept: `x-hello.${file}` })), ...arrows.map(([from, to]): Op => ({ op: 'connect', from, to }))]
    await layCopiedShapes(list(pack({ shapes: Object.keys(files) })), standIns(files).roads)
    // The drawing sets no number of its own and its shapes are tools, so nothing in it says how work runs: the load
    // is asked by name. The moment is given so that the run is the same every time.
    const { totals, stations } = runScenario(applyOps(createDocument(), ops).doc, { part: 'load' }, '2026-03-02T09:00:00.000Z')
    expect(totals.started).toBeGreaterThan(0)
    expect(stations.one.finished).toBeGreaterThan(0)
    expect(stations.other.finished).toBeGreaterThan(0)
    expect(stations.one.finished + stations.other.finished).toBe(totals.done)
  })
})

describe('a drawing with a shape of a pack that is away', () => {
  it('keeps the shape\'s id and its look when it is opened, and loses an id that is of no pack and no shape', () => {
    const { doc, nodes } = drawingWith('x-hello.router', 'no-such-shape')
    const read = parseDocument(JSON.parse(JSON.stringify(doc)))
    expect(read.doc.nodes[nodes[0].id]).toMatchObject({ concept: 'x-hello.router', kind: 'hexagon', size: nodes[0].size, style: nodes[0].style })
    expect(read.doc.nodes[nodes[1].id].concept).toBeUndefined()
    expect(read.warnings).toHaveLength(1)
  })

  it('says so in one sentence when it is opened, once for the drawing, and again for the next one that is opened', async () => {
    await layCopiedShapes(list(pack({ id: 'more', shapes: ['thing'] })), standIns({ thing: ROUTER }).roads)
    expect(toasts()).toEqual([])
    useDoc.getState().setDocument(drawingWith('x-hello.router', 'x-hello.crate', 'x-more.thing', 'agent').doc)
    const says = '2 shapes of this drawing come from the copied pack "hello", which is not read in this workspace: they keep their look and run as plain shapes until that pack is in "packs/hello".'
    expect(toasts()).toEqual([says])
    await layCopiedShapes(list(pack({ id: 'more', shapes: ['thing'] })), standIns({ thing: ROUTER }).roads)
    expect(toasts()).toEqual([says])
    useDoc.getState().setDocument(drawingWith('x-hello.router').doc)
    expect(toasts().at(-1)).toBe('1 shape of this drawing comes from the copied pack "hello", which is not read in this workspace: it keeps its look and runs as a plain shape until that pack is in "packs/hello".')
    useDoc.getState().setDocument(drawingWith('agent').doc)
    expect(toasts()).toHaveLength(2)
  })

  it('says it anew when the packs are read again and another pack of the open drawing is gone', async () => {
    await layCopiedShapes(list(pack({ id: 'more', shapes: ['thing'] })), standIns({ thing: ROUTER }).roads)
    useDoc.getState().setDocument(drawingWith('x-hello.router', 'x-more.thing').doc)
    expect(toasts()).toHaveLength(1)
    await layCopiedShapes(list(), standIns({}).roads)
    expect(toasts().at(-1)).toBe('2 shapes of this drawing come from the copied packs "hello" and "more", which are not read in this workspace: they keep their look and run as plain shapes until those packs are in "packs" under their names.')
  })

  it('names three packs and counts the rest', () => {
    const { doc } = drawingWith('x-a.one', 'x-b.one', 'x-c.one', 'x-d.one', 'x-e.one', 'x-a.two')
    expect(notLaidSays('away', notLaidIn(doc, 'away'))).toBe('6 shapes of this drawing come from the copied packs "a", "b", "c" and 2 more, which are not read in this workspace: they keep their look and run as plain shapes until those packs are in "packs" under their names.')
    expect(notLaidSays('away', notLaidIn(drawingWith('agent').doc, 'away'))).toBeNull()
  })
})

describe('a drawing with a shape whose pack is in the workspace and does not bring it', () => {
  const FAULT = '“superglass-pack.json” is not JSON: line 3.'
  const AWAY = '1 shape of this drawing comes from the copied pack "hello", which is not read in this workspace: it keeps its look and runs as a plain shape until that pack is in "packs/hello".'
  const NO_SUCH_SHAPE = '1 shape of this drawing comes from the copied pack "acme", which has no such shape now: it keeps its look and runs as a plain shape.'
  const CANNOT_BE_READ =
    '1 shape of this drawing comes from the copied pack "bad", which is in "packs/bad" but cannot be read: it keeps its look and runs as a plain shape. "My shapes…" says why.'

  /** What the app says when a drawing with these shapes is opened. */
  function saidAtOpening(...concepts: string[]): string[] {
    useUI.setState({ toasts: [] })
    useDoc.getState().setDocument(drawingWith(...concepts).doc)
    return toasts()
  }

  it.each([
    ['its file is gone from the folder', pack({ id: 'acme', shapes: ['router'] }), { router: ROUTER }],
    ['the server left its file', pack({ id: 'acme', shapes: ['router'], left: ['1 shape was left: "container.json" is not JSON.'] }), { router: ROUTER }],
    ['the app’s reader refuses its file', pack({ id: 'acme', shapes: ['router', 'container'] }), { router: ROUTER, container: 'no shape' }],
  ])('says that the pack has no such shape now, and names no folder: the pack is read and %s', async (_why, acme, files) => {
    await layCopiedShapes(list(acme), standIns(files).roads)
    expect(saidAtOpening('x-acme.container', 'x-acme.router')).toEqual([NO_SUCH_SHAPE])
  })

  it('says so of several shapes of one pack, and of several packs: three named and the rest counted', async () => {
    await layCopiedShapes(list(...['a', 'b', 'c', 'd'].map((id) => pack({ id }))), standIns({}).roads)
    expect(saidAtOpening('x-a.one', 'x-a.two')).toEqual(['2 shapes of this drawing come from the copied pack "a", which has no such shapes now: they keep their look and run as plain shapes.'])
    expect(saidAtOpening('x-a.one', 'x-b.one', 'x-c.one', 'x-d.one')).toEqual([
      '4 shapes of this drawing come from the copied packs "a", "b", "c" and 1 more, which have no such shapes now: they keep their look and run as plain shapes.',
    ])
  })

  it('says of a pack that is listed with a fault that it is in its folder and cannot be read, and where the reason is said', async () => {
    await layCopiedShapes(list(pack({ id: 'bad', faults: [FAULT] }), pack({ id: 'worse', faults: [FAULT] })), standIns({}).roads)
    expect(saidAtOpening('x-bad.thing')).toEqual([CANNOT_BE_READ])
    expect(saidAtOpening('x-bad.thing', 'x-bad.other')).toEqual([
      '2 shapes of this drawing come from the copied pack "bad", which is in "packs/bad" but cannot be read: they keep their look and run as plain shapes. "My shapes…" says why.',
    ])
    expect(saidAtOpening('x-bad.thing', 'x-worse.thing')).toEqual([
      '2 shapes of this drawing come from the copied packs "bad" and "worse", which are in "packs" but cannot be read: they keep their look and run as plain shapes. "My shapes…" says why.',
    ])
  })

  it('says one sentence for each way a pack stands, each once for the drawing: a pack that is away, one that has no such shape, one that cannot be read', async () => {
    const packs = list(pack({ id: 'acme', shapes: ['router'] }), pack({ id: 'bad', faults: [FAULT] }))
    await layCopiedShapes(packs, standIns({ router: ROUTER }).roads)
    expect(saidAtOpening('x-hello.router', 'x-acme.container', 'x-bad.thing', 'x-acme.router')).toEqual([AWAY, NO_SUCH_SHAPE, CANNOT_BE_READ])
    await layCopiedShapes(packs, standIns({ router: ROUTER }).roads)
    expect(toasts()).toEqual([AWAY, NO_SUCH_SHAPE, CANNOT_BE_READ])
  })

  it('says once that the pack is away, and once that it has no such shape when the pack comes back without that shape', async () => {
    const away = AWAY.replaceAll('hello', 'acme')
    expect(saidAtOpening('x-acme.container')).toEqual([away])
    const back = list(pack({ id: 'acme', shapes: ['router'] }))
    await layCopiedShapes(back, standIns({ router: ROUTER }).roads)
    expect(toasts()).toEqual([away, NO_SUCH_SHAPE])
    await layCopiedShapes(back, standIns({ router: ROUTER }).roads)
    expect(toasts()).toEqual([away, NO_SUCH_SHAPE])
  })

  it('says nothing of a listed pack whose shapes the server did not answer for: they may yet come', async () => {
    await layCopiedShapes(list(pack({ id: 'acme', shapes: ['container'] })), { ...standIns({}).roads, ask: async () => null })
    expect(saidAtOpening('x-acme.container')).toEqual([])
  })
})

/** A pack's files, each a shape with a picture of its own, and those pictures as the server hands them. */
function pictured(count: number) {
  const files = Object.fromEntries(Array.from({ length: count }, (_, index) => [`s${index}`, { name: `Shape ${index}`, hint: 'A shape with a picture of its own', group: 'Tools', kind: 'box' }]))
  return { files, ids: Object.keys(files), pictures: Object.fromEntries(Object.keys(files).map((id): [string, string] => [id, `picture of ${id}`])) }
}

/** What the command of a copied shape puts in the hand, once it has; the hand is empty before the pick. */
async function armed(file: string, folder = 'hello') {
  useUI.getState().setTool('select')
  getCommand(`insert.concept.x-${folder}.${file}`)?.run()
  await new Promise((done) => setTimeout(done, 20))
  return useUI.getState().placing
}

describe('the size of a copied shape', () => {
  it('lands as large as a drawing holds, and the drawing is read again as it was saved; a larger one is no shape', async () => {
    const most = { width: EXTENT, depth: EXTENT, height: EXTENT }
    await layCopiedShapes(list(pack({ shapes: ['hall', 'endless'] })), standIns({ hall: { ...ROUTER, size: most }, endless: { ...ROUTER, size: { width: 1e300 } } }).roads)
    expect(conceptById('x-hello.endless')).toBeUndefined()
    const doc = createDocument()
    const hall = shapeAsPicked((await armed('hall'))!, doc.groundLayerId)
    doc.nodes[hall.id] = hall
    expect(hall.size).toEqual(most)
    const read = parseDocument(JSON.parse(JSON.stringify(doc)))
    expect([read.doc.nodes[hall.id].size, read.warnings]).toEqual([most, []])
  })
})

describe('the pictures of a copied pack', () => {
  it('are not read when the pack is laid: not at the first laying, not at a later one, not for a shape that the open drawing holds', async () => {
    const { files, ids, pictures } = pictured(5)
    const { roads, asked, read } = standIns(files, pictures)
    useDoc.getState().setDocument(drawingWith('x-hello.s4').doc)
    // The drawing says that the pack of its shape is away, which it is until it is laid: not a sentence of the laying.
    useUI.setState({ toasts: [] })
    await layCopiedShapes(list(pack({ shapes: ids })), roads)
    await layCopiedShapes(list(pack({ shapes: ids })), roads)
    expect(read).toEqual([])
    // A pack whose mark stands is not asked again, though its shapes owe their pictures.
    expect(asked).toEqual([ids])
    expect(toasts()).toEqual([])
    expect(conceptById('x-hello.s4')?.name).toBe('Shape 4 · Hello pack')
  })

  it('are read when a person picks the very shape: one request and one picture, and nothing at a second pick', async () => {
    const { files, ids, pictures } = pictured(5)
    const { roads, asked, read } = standIns(files, pictures)
    await layCopiedShapes(list(pack({ shapes: ids })), roads)
    expect(await armed('s3')).toMatchObject({ own: { concept: 'x-hello.s3', artSvg: 'artwork of picture of s3' } })
    expect(asked.slice(1)).toEqual([['s3']])
    expect(read).toEqual(['picture of s3'])
    expect(await armed('s3')).toMatchObject({ own: { concept: 'x-hello.s3', artSvg: 'artwork of picture of s3' } })
    expect([asked.length, read.length]).toEqual([2, 1])
  })

  it('are not kept as text when the pack is laid: what a pick lays is the picture the server hands at the pick', async () => {
    const { files, ids } = pictured(1)
    const pictures = { s0: 'picture as it was when the pack was laid' }
    const { roads } = standIns(files, pictures)
    await layCopiedShapes(list(pack({ shapes: ids })), roads)
    pictures.s0 = 'picture as it is at the pick'
    expect(await armed('s0')).toMatchObject({ own: { artSvg: 'artwork of picture as it is at the pick' } })
  })

  it('leave the shape plain where nothing comes of one, say once why, and are not asked for again until the pack changes', async () => {
    const { files, ids } = pictured(2)
    const { roads, asked, read } = standIns(files, { s0: 'nothing a shape is made of', s1: 'picture of s1' })
    await layCopiedShapes(list(pack({ shapes: ids })), roads)
    expect(await armed('s0')).toEqual({ concept: 'x-hello.s0' })
    expect(toasts()).toEqual(['"Shape 0 · Hello pack" is placed without its picture, which could not be read as a drawing: it stays plain until its pack changes or the page is loaded again.'])
    expect(await armed('s0')).toEqual({ concept: 'x-hello.s0' })
    await layCopiedShapes(list(pack({ shapes: ids })), roads)
    expect(await armed('s0')).toEqual({ concept: 'x-hello.s0' })
    expect([asked.length, read.length, toasts().length]).toEqual([2, 1, 1])

    // The pack changed: its shapes owe their pictures again. This time the server does not answer for the one file.
    const silent: ShapeRoads = { ...roads, ask: async (id, names) => (names.length === 1 ? null : roads.ask(id, names)) }
    await layCopiedShapes(list(pack({ shapes: ids, mark: 'm2' })), silent)
    expect(await armed('s1')).toEqual({ concept: 'x-hello.s1' })
    expect(toasts().at(-1)).toBe('"Shape 1 · Hello pack" is placed without its picture, which the server did not hand over: it stays plain until its pack changes or the page is loaded again.')
    expect(await armed('s1')).toEqual({ concept: 'x-hello.s1' })
    expect(toasts()).toHaveLength(2)
  })

  it('are read once where a shape is picked a second time before the first answer came: one request and one picture', async () => {
    const { files, ids, pictures } = pictured(2)
    const { roads, asked, read } = standIns(files, pictures)
    await layCopiedShapes(list(pack({ shapes: ids })), roads)
    getCommand('insert.concept.x-hello.s1')?.run()
    expect(await armed('s1')).toMatchObject({ own: { artSvg: 'artwork of picture of s1' } })
    expect([asked.slice(1), read]).toEqual([[['s1']], ['picture of s1']])
  })

  it('are asked for with a bound of five seconds at a pick, and with the bound of the list of packs when the pack is laid', async () => {
    const { files, ids, pictures } = pictured(1)
    const { roads } = standIns(files, pictures)
    const bounds: unknown[] = []
    const bounded: ShapeRoads = { ...roads, ask: (id, names, within) => (bounds.push(within), roads.ask(id, names)) }
    await layCopiedShapes(list(pack({ shapes: ids })), bounded)
    await armed('s0')
    expect(bounds).toEqual([PACKS_WITHIN, 5_000])
  })

  it('are asked for as text at a pick alone: a pack is laid from a server that says only which shape has a picture', async () => {
    const asked: [string[], boolean][] = []
    const lean: ShapeRoads = {
      ...standIns({}).roads,
      ask: async (_, ids, __, pictures = false) => {
        asked.push([[...ids], pictures])
        return ids.map((id): PackShape => ({ id, text: JSON.stringify(ROUTER), picture: true, svg: pictures ? '<svg>the router</svg>' : null }))
      },
    }
    await layCopiedShapes(list(pack({ shapes: ['router'] })), lean)
    expect(await armed('router')).toEqual({ own: { concept: 'x-hello.router', artSvg: 'artwork of <svg>the router</svg>', size: ROUTER.size } })
    expect(asked).toEqual([
      [['router'], false],
      [['router'], true],
    ])
  })

  it('say that a picture is read where the server takes longer than a moment, and take the word back once it is read', async () => {
    const { files, ids, pictures } = pictured(1)
    const { roads } = standIns(files, pictures)
    const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))
    // The server answers the laying at once and keeps the pick's request until the case lets it go.
    let holds = false
    let answer = (): void => undefined
    const slow: ShapeRoads = { ...roads, ask: (id, names) => (holds ? new Promise((done) => (answer = () => done(roads.ask(id, names)))) : roads.ask(id, names)) }
    await layCopiedShapes(list(pack({ shapes: ids })), slow)
    holds = true
    getCommand('insert.concept.x-hello.s0')?.run()
    await wait(100)
    expect(toasts()).toEqual([])
    await wait(400)
    expect(toasts()).toEqual(['Reading the picture of "Shape 0 · Hello pack"…'])
    answer()
    await wait(20)
    expect(toasts()).toEqual([])
    expect(useUI.getState().placing).toMatchObject({ own: { artSvg: 'artwork of picture of s0' } })
  })

  it('of two packs that each bring a shape "server" are two: each is asked of its own pack and lands with its own shape, and stays read when the twin goes and the shape is named anew', async () => {
    const pictures: string[] = []
    const roads: ShapeRoads = {
      ask: async (folder, ids, _within, picture) => {
        if (picture) pictures.push(folder)
        return ids.map((id): PackShape => ({ id, text: JSON.stringify({ ...ROUTER, name: 'Server' }), picture: true, svg: picture ? `picture of ${folder}'s ${id}` : null }))
      },
      picture: async (text) => ({ svg: `artwork of ${text}`, problems: [] }),
    }
    const twin = pack({ id: 'twin-a', name: 'Twin pack', shapes: ['server'] })
    await layCopiedShapes(list(twin, pack({ id: 'twin-b', name: 'Twin pack', shapes: ['server'] })), roads)
    expect(await armed('server', 'twin-a')).toEqual({ own: { concept: 'x-twin-a.server', artSvg: "artwork of picture of twin-a's server", size: ROUTER.size } })
    expect(await armed('server', 'twin-b')).toEqual({ own: { concept: 'x-twin-b.server', artSvg: "artwork of picture of twin-b's server", size: ROUTER.size } })
    await layCopiedShapes(list(twin), roads)
    expect(conceptById('x-twin-a.server')?.name).toBe('Server · Twin pack')
    expect(await armed('server', 'twin-a')).toEqual({ own: { concept: 'x-twin-a.server', artSvg: "artwork of picture of twin-a's server", size: ROUTER.size } })
    expect(pictures).toEqual(['twin-a', 'twin-b'])
  })

  it('are kept for 24 shapes at the most: the one read first then owes its picture again', async () => {
    const { files, ids, pictures } = pictured(26)
    const { roads, read } = standIns(files, pictures)
    await layCopiedShapes(list(pack({ shapes: ids })), roads)
    for (const file of ids.slice(0, 25)) await armed(file)
    expect(read).toHaveLength(25)
    expect(await armed('s24')).toMatchObject({ own: { artSvg: 'artwork of picture of s24' } })
    expect(read).toHaveLength(25)
    expect(await armed('s0')).toMatchObject({ own: { artSvg: 'artwork of picture of s0' } })
    expect(read).toHaveLength(26)
  })
})

describe('two layings of the packs at once', () => {
  it('run one after the other: the second begins when the first has ended, and asks nothing of a pack the first read', async () => {
    const { files, ids, pictures } = pictured(3)
    const { roads, asked, read } = standIns(files, pictures)
    const order: string[] = []
    const slow: ShapeRoads = {
      ...roads,
      ask: async (id, names) => {
        order.push('asked')
        await new Promise((done) => setTimeout(done, 5))
        order.push('answered')
        return roads.ask(id, names)
      },
    }
    await Promise.all([layCopiedShapes(list(pack({ shapes: ids })), slow), layCopiedShapes(list(pack({ shapes: ids })), slow)])
    expect(order).toEqual(['asked', 'answered'])
    expect(asked).toEqual([ids])
    expect(read).toEqual([])
  })

  it('do not hold each other where one cannot be made: the next is laid', async () => {
    const { roads } = standIns({ router: ROUTER })
    const broken: ShapeRoads = {
      ...roads,
      ask: async () => {
        throw new Error('no road to the server')
      },
    }
    const first = layCopiedShapes(list(pack({ shapes: ['router'] })), broken)
    const second = layCopiedShapes(list(pack({ shapes: ['router'] })), roads)
    await expect(first).rejects.toThrow('no road to the server')
    await second
    expect(conceptById('x-hello.router')).toBeDefined()
  })
})

describe('what a copied shape may hold and be', () => {
  it('holds a size of its own where its file takes the size of the shape it is like', async () => {
    const sized = CONCEPTS.find((concept) => concept.size !== undefined)!
    await layCopiedShapes(list(pack({ shapes: ['helper'] })), standIns({ helper: { ...HELPER, like: sized.id } }).roads)
    expect(conceptById('x-hello.helper')?.size).toEqual(sized.size)
    expect(conceptById('x-hello.helper')?.size).not.toBe(sized.size)
  })

  it('is left where its file says it is like another copied shape, at the first laying and at every later one', async () => {
    const files = { router: ROUTER, twin: { name: 'Twin', hint: 'Like the router', like: 'x-hello.router' } }
    const hello = (mark: string) => list(pack({ shapes: ['router', 'twin'], mark }))
    await layCopiedShapes(hello('m1'), standIns(files).roads)
    await layCopiedShapes(hello('m2'), standIns(files).roads)
    expect(conceptById('x-hello.router')).toBeDefined()
    expect(conceptById('x-hello.twin')).toBeUndefined()
  })

  it("is laid under an id that names a pack alone: what is handed under an id of the app's is not laid", () => {
    layCopiedConcepts([{ ...conceptById('agent')!, id: 'AWS::S3::Bucket', name: 'Forced' }])
    expect(conceptById('AWS::S3::Bucket')?.name).not.toBe('Forced')
    layCopiedConcepts([])
  })

  it('runs by what its own file says of a run, also where the file says which shape it is like', async () => {
    await layCopiedShapes(list(pack({ shapes: ['helper'] })), standIns({ helper: { ...HELPER, run: { takes: 77 } } }).roads)
    const { doc, nodes } = drawingWith('x-hello.helper')
    expect(resolveNodeFactory(doc, nodes[0])).toMatchObject({ by: 'agent', takes: 77 })
  })
})

describe('what a laying keeps for the Library', () => {
  it('is, by folder, the name of each pack that brought a shape with its shapes as they are laid; a pack of pictures alone is not kept, and a pack that went is gone', async () => {
    await layCopiedShapes(list(pack({ shapes: ['router'] }), pack({ id: 'icons', name: 'Icons alone', icons: ['a.svg'] })), standIns({ router: ROUTER }).roads)
    expect(laidPacks()).toEqual([{ folder: 'hello', name: 'Hello pack', shapes: [conceptById('x-hello.router')] }])
    await layCopiedShapes(list(), standIns({}).roads)
    expect(laidPacks()).toEqual([])
  })

  it('is the sentence of the pack too, as one line of what a person sees; a pack that says none, or one of which nothing shows, has no sentence', async () => {
    const sentenced = pack({ id: 'first', name: 'First', shapes: ['router'], about: 'A first\u200b pack\nto copy.' })
    await layCopiedShapes(list(sentenced, pack({ id: 'quiet', name: 'Quiet', shapes: ['router'] }), pack({ id: 'blank', name: 'Blank', shapes: ['router'], about: '\u200b ' })), standIns({ router: ROUTER }).roads)
    expect(laidPacks().map((laid) => [laid.folder, 'about' in laid ? laid.about : 'left out'])).toEqual([
      ['first', 'A first pack to copy.'],
      ['quiet', 'left out'],
      ['blank', 'left out'],
    ])
    await layCopiedShapes(list(), standIns({}).roads)
  })

  it('says the name that a pack has now: its folder after it once another pack of the same name is listed', async () => {
    const { roads } = standIns({ router: ROUTER })
    await layCopiedShapes(list(pack({ shapes: ['router'] })), roads)
    await layCopiedShapes(list(pack({ shapes: ['router'] }), pack({ id: 'twin', shapes: ['router'], mark: 'm2' })), roads)
    expect(laidPacks().map(({ folder, name, shapes }) => [folder, name, shapes[0].name])).toEqual([
      ['hello', 'Hello pack (hello)', 'Router · Hello pack (hello)'],
      ['twin', 'Hello pack (twin)', 'Router · Hello pack (twin)'],
    ])
  })
})
