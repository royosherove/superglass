// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import type { Op } from '../api/ops'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { GLIDE_MAX_SHAPES } from './glide'
import { useRemote } from './status'
import { disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { aMoment, workspace } from './testkit'

/**
 * What a tab holds after each version of its drawing that somebody else wrote: a seeded stream of versions of
 * one drawing is sent to a tab, and after each the store is read: the drawing on the stage, the diagram that
 * stands open, the steps of Undo, the word of unsaved work, and how many times the store was set by then.
 * Every figure below was read off the tab once and stands: a row that differs says that a version now reaches
 * the stage in another way.
 */

const PLACE = 'tide-mill'

/** A drawing of a mill: four shapes on the main diagram, and two inside the shape `race`. */
function tideMill(): ArchDocument {
  const doc = createDocument('Tide mill')
  doc.id = 'd_tide_mill'
  doc.layers[0].id = 'l1'
  doc.groundLayerId = 'l1'
  return applyOps(doc, [
    { op: 'addShape', id: 'race', kind: 'roundedBox', label: 'Mill race', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'wheel', kind: 'box', label: 'Wheel', position: { x: 300, z: 0 } },
    { op: 'addShape', id: 'stones', kind: 'box', label: 'Stones', position: { x: 600, z: 0 } },
    { op: 'addShape', id: 'sacks', kind: 'box', label: 'Sacks', position: { x: 900, z: 0 } },
    { op: 'createSubDiagram', shape: 'race', name: 'Inside the race' },
    { op: 'addShape', id: 'sluice', kind: 'box', label: 'Sluice', diagram: 'g1', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'gate', kind: 'box', label: 'Gate', diagram: 'g1', position: { x: 300, z: 0 } },
  ]).doc
}

/** A drawing of this many shapes in a row. */
function rowOf(count: number): ArchDocument {
  const doc = createDocument('Long quay')
  doc.id = 'd_long_quay'
  return applyOps(
    doc,
    Array.from({ length: count }, (_, n): Op => ({ op: 'addShape', id: `post${n}`, kind: 'box', label: `Post ${n}`, position: { x: n * 200, z: 0 } })),
  ).doc
}

/** Numbers from 0 to under 1 that are the same at every run. */
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** Eight letters that differ where two texts differ. */
function mark(text: string): string {
  let sum = 0x811c9dc5
  for (let at = 0; at < text.length; at += 1) sum = Math.imul(sum ^ text.charCodeAt(at), 0x01000193)
  return (sum >>> 0).toString(16).padStart(8, '0')
}

/** How often the store of the drawing was set since the row began. */
let sets = 0
let unheard: () => void = () => undefined

/** What the store holds now, on one line. */
function held(): string {
  const { doc, past, dirty } = useDoc.getState()
  const shapes = Object.values(doc.nodes)
    .map((node) => `${node.id}:${node.label}@${node.position.x.toFixed(2)},${node.position.z.toFixed(2)}`)
    .join(' ')
  return `${mark(`${doc.id} ${doc.name} ${shapes}`)} ${Object.keys(doc.nodes).length} shapes in ${doc.openDiagramId ?? 'main'}, undo ${past.length}, ${dirty ? 'unsaved' : 'clean'}, ${useRemote.getState().state}, set ${sets}`
}

async function opened(place: string, doc: ArchDocument): Promise<ReturnType<typeof workspace>> {
  const server = workspace({ [place]: doc })
  expect(await openWorkspaceDiagram(place)).toBe(true)
  sets = 0
  unheard = useDoc.subscribe(() => void (sets += 1))
  return server
}

beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({ toasts: [], exporting: false })
})

afterEach(() => {
  unheard()
  disconnectFromWorkspace()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** How many versions the stream sends. */
const VERSIONS = 48

/** The ids of the shapes of the main diagram that a version may move or rename; `race` is the way inside. */
const MOVED = ['wheel', 'stones', 'sacks'] as const

describe('a stream of versions of one drawing that arrive at a tab', () => {
  it(`holds after each of ${VERSIONS} seeded versions what it held when this row was written`, async () => {
    const next = seeded(20_261_226)
    const pick = <Thing>(things: readonly Thing[]): Thing => things[Math.floor(next() * things.length)]
    const place = (): { x: number; z: number } => ({ x: Math.floor(next() * 40) * 50, z: Math.floor(next() * 20) * 50 })
    let file = tideMill()
    const server = await opened(PLACE, file)
    const lines: string[] = []
    let added = 0

    for (let version = 0; version < VERSIONS; version += 1) {
      const said: string[] = []
      const wayStands = file.nodes.race !== undefined
      const inside = useDoc.getState().doc.openDiagramId != null
      // What the person does before the version comes: into the inner diagram or out of it, or an edit that is not sent yet.
      const hand = next()
      if (hand < 0.15 && wayStands && !inside) said.push(useDoc.getState().enterDiagram('race') ? 'went in' : 'stayed out')
      else if (hand < 0.25 && inside) said.push(`came out of ${useDoc.getState().exitDiagram()}`)
      else if (hand < 0.4) {
        useDoc.getState().renameDocument(`Tide mill, draft ${version}`)
        said.push('renamed')
      }
      // The version: a shape moves, is renamed, comes or goes, inside or outside; or the very same drawing again.
      const kind = version === 30 && wayStands ? 0.99 : next()
      let ops: Op[]
      if (kind < 0.4) ops = [{ op: 'updateShape', shape: pick(MOVED), position: place() }]
      else if (kind < 0.55 && wayStands) ops = [{ op: 'updateShape', shape: pick(['sluice', 'gate']), diagram: 'g1', position: place() }]
      else if (kind < 0.65) ops = [{ op: 'updateShape', shape: pick(MOVED), label: `Part ${version}` }]
      else if (kind < 0.8) ops = [{ op: 'addShape', id: `cog${(added += 1)}`, kind: 'box', label: `Cog ${added}`, position: place() }]
      else if (kind < 0.9) ops = []
      else if (kind < 0.97 || !wayStands) ops = MOVED.map((shape) => ({ op: 'updateShape', shape, position: place() }))
      else ops = [{ op: 'removeShape', shape: 'race' }]
      said.push(ops.length === 0 ? 'the same again' : ops.map((op) => `${op.op}${'diagram' in op ? ' inside' : ''}`).join('+'))
      file = applyOps(file, ops).doc
      server.change(PLACE, file)
      await aMoment()
      const arriving = held()
      // Half of the versions are left to arrive whole and to be sent on; the next comes into the middle of the other half.
      const rests = next() < 0.5
      if (rests) await vi.advanceTimersByTimeAsync(2000)
      lines.push(`${version} ${said.join(', ')}: ${arriving}${rests ? ` | ${held()}` : ''}`)
    }

    expect(lines).toEqual(STREAM)
  })

  it('lands a version that moves more shapes than a glide takes at once, and one on a page that asks for reduced motion', async () => {
    let file = rowOf(GLIDE_MAX_SHAPES + 2)
    /** The next version: the first `count` shapes stand at this depth, the others where they stood. */
    const moved = (by: number, count: number): ArchDocument =>
      (file = applyOps(file, Array.from({ length: count }, (_, n): Op => ({ op: 'updateShape', shape: `post${n}`, position: { x: n * 200, z: by } }))).doc)
    const server = await opened('long-quay', file)

    // One shape more than a glide takes: at once where it goes.
    server.change('long-quay', moved(500, GLIDE_MAX_SHAPES + 1))
    await aMoment()
    const atOnce = held()
    await vi.advanceTimersByTimeAsync(2000)
    expect([atOnce, held()]).toEqual(MANY)
    expect(useDoc.getState().doc.nodes.post0.position.z).toBe(500)

    // Three shapes glide: the stage holds a place between.
    server.change('long-quay', moved(900, 3))
    await aMoment()
    const between = useDoc.getState().doc.nodes.post0.position.z
    expect(between).toBeGreaterThan(500)
    expect(between).toBeLessThan(900)
    await vi.advanceTimersByTimeAsync(2000)
    const glided = held()

    // The same three on a page that asks for reduced motion: where they go, at once.
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion') }))
    server.change('long-quay', moved(100, 3))
    await aMoment()
    expect(useDoc.getState().doc.nodes.post0.position.z).toBe(100)
    const reduced = held()
    await vi.advanceTimersByTimeAsync(2000)
    expect([glided, reduced, held()]).toEqual(FEW)
  })

  it('opens a version that is another drawing as a drawing: on its main diagram, with no step of Undo', async () => {
    const before = tideMill()
    const server = await opened(PLACE, before)
    expect(useDoc.getState().enterDiagram('race')).toBe(true)
    server.change(PLACE, applyOps(before, [{ op: 'updateShape', shape: 'wheel', position: { x: 350, z: 50 } }]).doc)
    await vi.advanceTimersByTimeAsync(2000)
    const mine = held()

    const other = tideMill()
    other.id = 'd_windmill'
    server.change(PLACE, other)
    await vi.advanceTimersByTimeAsync(2000)
    expect([mine, held()]).toEqual(ANOTHER)
    expect(useDoc.getState().doc.id).toBe('d_windmill')
  })
})

const STREAM: string[] = [
  '0 updateShape: b5156d06 4 shapes in main, undo 1, clean, saved, set 4 | 7309f801 4 shapes in main, undo 1, clean, saved, set 25',
  '1 updateShape: f993f20c 4 shapes in main, undo 1, clean, saved, set 29',
  '2 updateShape+updateShape+updateShape: 3336a370 4 shapes in main, undo 1, clean, saved, set 33 | 4349e6b1 4 shapes in main, undo 1, clean, saved, set 54',
  '3 updateShape+updateShape+updateShape: f8f8394d 4 shapes in main, undo 1, clean, saved, set 58',
  '4 went in, addShape: 9ecf6b1c 2 shapes in g1, undo 2, clean, saved, set 61',
  '5 came out of race, addShape: 5c4c4d0e 6 shapes in main, undo 2, clean, saved, set 63',
  '6 updateShape: aa7061ab 6 shapes in main, undo 2, clean, saved, set 67 | d1d1f013 6 shapes in main, undo 2, clean, saved, set 89',
  '7 renamed, updateShape: 497e45e4 6 shapes in main, undo 4, unsaved, unsaved, set 95',
  '8 updateShape: d1c96875 6 shapes in main, undo 5, unsaved, unsaved, set 99',
  '9 renamed, updateShape inside: 80ffc97c 6 shapes in main, undo 7, unsaved, unsaved, set 102',
  '10 updateShape: 34b96150 6 shapes in main, undo 8, unsaved, unsaved, set 106 | 8796d618 6 shapes in main, undo 8, clean, saved, set 128',
  '11 renamed, updateShape: 54776c2d 6 shapes in main, undo 10, unsaved, unsaved, set 133',
  '12 went in, updateShape: 0252c932 2 shapes in g1, undo 11, clean, saved, set 136 | 0252c932 2 shapes in g1, undo 11, clean, saved, set 137',
  '13 updateShape: 0252c932 2 shapes in g1, undo 11, clean, saved, set 138',
  '14 updateShape: 0252c932 2 shapes in g1, undo 11, clean, saved, set 139',
  '15 addShape: 0252c932 2 shapes in g1, undo 11, clean, saved, set 140',
  '16 updateShape: 0252c932 2 shapes in g1, undo 11, clean, saved, set 141',
  '17 updateShape inside: ba648931 2 shapes in g1, undo 11, clean, saved, set 145',
  '18 came out of race, updateShape: 721e7147 7 shapes in main, undo 12, clean, saved, set 148 | 721e7147 7 shapes in main, undo 12, clean, saved, set 149',
  '19 updateShape: bc8d0d2f 7 shapes in main, undo 12, clean, saved, set 153 | ed95e696 7 shapes in main, undo 12, clean, saved, set 175',
  '20 updateShape+updateShape+updateShape: dc91602b 7 shapes in main, undo 12, clean, saved, set 179',
  '21 renamed, updateShape inside: abb8e345 7 shapes in main, undo 14, unsaved, unsaved, set 182',
  '22 the same again: abb8e345 7 shapes in main, undo 15, unsaved, unsaved, set 183',
  '23 renamed, updateShape: 2032fe39 7 shapes in main, undo 17, unsaved, unsaved, set 189 | 074150ec 7 shapes in main, undo 17, clean, saved, set 211',
  '24 went in, updateShape+updateShape+updateShape: 04235b09 2 shapes in g1, undo 18, clean, saved, set 213 | 04235b09 2 shapes in g1, undo 18, clean, saved, set 213',
  '25 addShape: 04235b09 2 shapes in g1, undo 18, clean, saved, set 214',
  '26 updateShape: 04235b09 2 shapes in g1, undo 18, clean, saved, set 215',
  '27 updateShape: 04235b09 2 shapes in g1, undo 18, clean, saved, set 216 | 04235b09 2 shapes in g1, undo 18, clean, saved, set 216',
  '28 updateShape: 04235b09 2 shapes in g1, undo 18, clean, saved, set 217 | 04235b09 2 shapes in g1, undo 18, clean, saved, set 217',
  '29 updateShape: 04235b09 2 shapes in g1, undo 18, clean, saved, set 218',
  '30 removeShape: 9fee5647 7 shapes in main, undo 18, clean, saved, set 219',
  '31 updateShape: 1dbad829 7 shapes in main, undo 18, clean, saved, set 224 | dae5624c 7 shapes in main, undo 18, clean, saved, set 245',
  '32 renamed, updateShape: 601e6ccd 7 shapes in main, undo 20, unsaved, unsaved, set 250',
  '33 addShape: 594651d6 8 shapes in main, undo 21, unsaved, unsaved, set 254 | 6260c921 8 shapes in main, undo 21, clean, saved, set 276',
  '34 addShape: a3adf194 9 shapes in main, undo 22, clean, saved, set 277 | a3adf194 9 shapes in main, undo 22, clean, saved, set 277',
  '35 renamed, addShape: a5584490 10 shapes in main, undo 24, unsaved, unsaved, set 279',
  '36 updateShape: a9d7bd3b 10 shapes in main, undo 25, unsaved, unsaved, set 280 | a9d7bd3b 10 shapes in main, undo 25, clean, saved, set 281',
  '37 updateShape: d66b2d5a 10 shapes in main, undo 26, clean, saved, set 282 | d66b2d5a 10 shapes in main, undo 26, clean, saved, set 282',
  '38 updateShape: 4d26b168 10 shapes in main, undo 26, clean, saved, set 283 | 4d26b168 10 shapes in main, undo 26, clean, saved, set 283',
  '39 renamed, updateShape: 40d60aa3 10 shapes in main, undo 28, unsaved, unsaved, set 289',
  '40 the same again: 55e24745 10 shapes in main, undo 29, unsaved, unsaved, set 293',
  '41 renamed, updateShape: 9083780d 10 shapes in main, undo 31, unsaved, unsaved, set 299',
  '42 updateShape: a2884c76 10 shapes in main, undo 32, unsaved, unsaved, set 303',
  '43 updateShape: 5b67443d 10 shapes in main, undo 33, unsaved, unsaved, set 307',
  '44 addShape: 989453c0 11 shapes in main, undo 34, unsaved, unsaved, set 311 | bd65d4e3 11 shapes in main, undo 34, clean, saved, set 334',
  '45 renamed, updateShape: 197be4a3 11 shapes in main, undo 36, unsaved, unsaved, set 339 | 0d1a050f 11 shapes in main, undo 36, clean, saved, set 362',
  '46 the same again: 118793f5 11 shapes in main, undo 37, clean, saved, set 363',
  '47 renamed, updateShape+updateShape+updateShape: e42374f6 11 shapes in main, undo 39, unsaved, unsaved, set 369',
]
const MANY: string[] = [
  '1bbc5804 402 shapes in main, undo 1, clean, saved, set 1',
  '1bbc5804 402 shapes in main, undo 1, clean, saved, set 1',
]
const FEW: string[] = [
  '4efa8f88 402 shapes in main, undo 1, clean, saved, set 26',
  '69bc2520 402 shapes in main, undo 1, clean, saved, set 27',
  '69bc2520 402 shapes in main, undo 1, clean, saved, set 27',
]
const ANOTHER: string[] = [
  '9ecf6b1c 2 shapes in g1, undo 1, clean, saved, set 2',
  '77afff98 4 shapes in main, undo 0, clean, saved, set 3',
]
