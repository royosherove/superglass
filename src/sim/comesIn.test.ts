import { describe, expect, it } from 'vitest'
import { trailOf } from '../model/diagrams'
import { insideShape } from '../model/insideEnds'
import type { ArchDocument, EdgeItem, ID } from '../model/types'
import { c4Model } from '../samples/bikeShare/c4Model'
import { AUTO_ON_DARK } from '../workMark/auto'
import { allComingIn, comingIn } from './comesIn'
import { entered, opening, twoAbove } from './insideKit'
import { docOf, straightRoutes } from './testkit'
import { buildTopology } from './topology'

/**
 * What comes into the open diagram from outside: the colours that data wears in the diagram above as it
 * reaches the shape a person came through, each with the shape where that data starts.
 */

/** The first colours that Auto hands out on a dark canvas: the bike share's, and a new document's. */
const [VIOLET, ORANGE_RED, MINT] = AUTO_ON_DARK.map(({ color }) => color)
const [FIRST, SECOND] = [VIOLET, ORANGE_RED]
const MARK = '#123456'

/** The way in that an end says, and no other: what a diagram further up the trail is asked. */
const said = (doc: ArchDocument) => (edge: EdgeItem) => insideShape(doc, trailOf(doc)[trailOf(doc).length - 1], edge.target)?.id ?? null
const to = (shape: ID) => () => shape
const named = (doc: ArchDocument, name: string): ID => Object.values(doc.nodes).find((node) => node.label.split('\n')[0] === name)!.id
/** The answer as a row reads it: by shape, each colour with the first line of the name it is from. */
const read = (answer: ReadonlyMap<ID, readonly { color: string; from: string }[]>) =>
  Object.fromEntries([...answer].map(([id, list]) => [id, list.map((one) => `${one.color} ${one.from.split('\n')[0]}`)]))

const two = () => twoAbove()

describe('what comes into a diagram from outside', () => {
  it('a diagram with nothing above it has the graph it had: nothing comes in and no key is added', () => {
    const doc = two()
    expect(comingIn(doc, to('a')).size).toBe(0)
    const graph = buildTopology(doc, straightRoutes(doc), undefined, comingIn(doc, to('a')))
    expect(graph).toEqual(buildTopology(doc, straightRoutes(doc)))
    expect(Object.keys(graph)).toEqual(['nodes', 'edges', 'sources', 'speed', 'maxPackets', 'seed'])
    expect(Object.keys(graph.nodes.get('a')!)).toEqual(['id', 'role', 'rate', 'delay', 'routing', 'out', 'in', 'mark', 'auto'])
  })

  it('the colours of two starting points above come in where their connectors are tied, each with the name of its shape, in the order of the block above', () => {
    const doc = entered(two(), 'v')
    expect(read(comingIn(doc, to('s')))).toEqual({ s: [`${FIRST} A`, `${SECOND} B`] })
    expect(read(comingIn(doc, (edge) => (edge.id === 'av' ? 't' : 's')))).toEqual({ t: [`${FIRST} A`], s: [`${SECOND} B`] })
    expect(allComingIn({ comesIn: comingIn(doc, (edge) => (edge.id === 'av' ? 't' : 's')) }).map((one) => one.from)).toEqual(['A', 'B'])
  })

  it('a connector that is tied to no shape brings nothing in', () => {
    expect(comingIn(entered(two(), 'v'), () => null).size).toBe(0)
  })

  it('one starting point above and no mark brings nothing in: its dots wear their connectors’ colours', () => {
    const doc = two()
    delete doc.edges.bv
    expect(comingIn(entered(doc, 'v'), to('s')).size).toBe(0)
  })

  it('a mark by hand above comes in with the name of the marked shape: a marked starting point, and a marked shape on the way in place of what it passes on', () => {
    const marked = two()
    marked.nodes.a.mark = { color: MARK }
    expect(read(comingIn(entered(marked, 'v'), to('s')))).toEqual({ s: [`${MARK} A`, `${FIRST} B`] })

    const onTheWay = two()
    onTheWay.nodes.h = { ...onTheWay.nodes.z, id: 'h', label: 'H', mark: { color: MARK } }
    onTheWay.edges.av.target.nodeId = 'h'
    onTheWay.edges.hv = { ...onTheWay.edges.bv, id: 'hv', source: { ...onTheWay.edges.bv.source, nodeId: 'h' } }
    expect(read(comingIn(entered(onTheWay, 'v'), to('s')))).toEqual({ s: [`${MARK} H`, `${SECOND} B`] })
  })

  it('a connector above with a packet colour of its own brings in a mark by hand alone', () => {
    const doc = two()
    doc.edges.av.flow = { ...doc.edges.av.flow, color: '#ff7eb6' }
    expect(read(comingIn(entered(doc, 'v'), to('s')))).toEqual({ s: [`${SECOND} B`] })
    doc.nodes.a.mark = { color: MARK }
    expect(read(comingIn(entered(doc, 'v'), to('s')))).toEqual({ s: [`${MARK} A`, `${FIRST} B`] })
  })

  it('in the bike share the lines of Rider and Mechanic come in at the shapes they name, and inside the queue the three colours that reach it, each with the shape where its data starts', () => {
    const root = c4Model()
    const containers = entered(root, named(root, 'Bike share'))
    const atContainers = comingIn(containers, said(containers))
    expect(read(atContainers)).toEqual({
      [named(containers, "Rider's app")]: [`${VIOLET} Rider`],
      [named(containers, 'Workshop page')]: [`${ORANGE_RED} Mechanic`],
    })
    // Dock, where data starts in this diagram itself, keeps a colour that neither of them has.
    const graph = buildTopology(containers, straightRoutes(containers), undefined, atContainers)
    expect(graph.sources.map((id) => graph.nodes.get(id)!.auto)).toEqual([null, null, MINT])

    const messages = entered(containers, named(containers, 'Dock events'))
    const gateway = named(messages, 'Gateway')
    expect(read(comingIn(messages, to(gateway)))).toEqual({ [gateway]: [`${VIOLET} Rider`, `${ORANGE_RED} Mechanic`, `${MINT} Dock`] })
  })

  it('further up the trail a connector whose end says no shape brings nothing down', () => {
    const root = c4Model()
    for (const edge of Object.values(root.edges)) delete edge.target.inside
    const containers = entered(root, named(root, 'Bike share'))
    const messages = entered(containers, named(containers, 'Dock events'))
    // Inside "Bike share" three shapes start data by themselves, as before: their colours reach the queue by their own names.
    expect(read(comingIn(messages, to(named(messages, 'Gateway'))))[named(messages, 'Gateway')]).toEqual([`${VIOLET} Rider's app`, `${ORANGE_RED} Workshop page`, `${MINT} Dock`])
  })

  it('reads a diagram above with 2,000 starting points in a few passes, and not again while the diagrams above are the same', () => {
    const STARTS = 2000
    const deep = docOf([{ id: 'p', label: 'P' }, { id: 'q', label: 'Q' }], [{ id: 'pq', source: 'p', target: 'q' }])
    const middle = opening(docOf([{ id: 's', label: 'S' }, { id: 'm', label: 'M' }], [{ id: 'sm', source: 's', target: 'm' }]), 'm', deep, 'deep')
    const starts = Array.from({ length: STARTS }, (_, at) => ({ id: `a${at}`, label: `A${at}` }))
    const outer = docOf([...starts, { id: 'hub', label: 'Hub' }, { id: 'v', label: 'V' }], [...starts.map(({ id }) => ({ id: `${id}hub`, source: id, target: 'hub' })), { id: 'hubv', source: 'hub', target: 'v' }])
    outer.edges.hubv.target.inside = 's'
    let reads = 0
    const counted = <T extends object>(record: T): T => new Proxy(record, { get: (target, key, receiver) => (typeof key === 'string' && reads++, Reflect.get(target, key, receiver)) })
    outer.nodes = counted(outer.nodes)
    outer.edges = counted(outer.edges)
    const open = entered(entered(opening(outer, 'v', middle, 'middle'), 'v'), 'm')

    const answer = comingIn(open, to('p'))
    expect(answer.get('p')).toHaveLength(STARTS)
    expect(reads).toBeGreaterThan(0)
    expect(reads).toBeLessThan(12 * (STARTS + 2 + STARTS + 1))
    // A shape dragged inside makes the document another object and leaves the diagrams above the same.
    reads = 0
    expect(comingIn({ ...open, nodes: { ...open.nodes } }, to('p')).get('p')).toHaveLength(STARTS)
    expect(reads).toBe(0)
  })
})
