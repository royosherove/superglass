import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { registerPackPictures, shapeThemes } from '../art/registry'
import { CONCEPT_GROUPS, createDocument, layCopiedConcepts } from '../model/defaults'
import type { ConceptSpec } from '../model/defaults'
import { applyShapeTheme } from '../model/themes'
import type { ArchDocument } from '../model/types'
import { readKept, takeWrittenAside } from './takesKept'
import { doorHandsOut, folderStandIn } from './takesKeptTestkit'
import { MADE, refusal, shownOf, stillTake, written } from './takeWrittenTestkit'

/*
 * The drawing of a kept take, written and read back by the way that the list of recordings goes, is the drawing
 * of the take in hand. The worker of this file is the worker's own module, loaded as a built copy holds it: in
 * a realm of its own where no icon set is laid, and where nothing is known of what the page learnt while it
 * ran (a pack that a person copied, and its picture). It is sent what a page sends and answers as a worker
 * does: by a copy, with the bytes handed over.
 */

const NAME = 'd'.repeat(32)
/** A shape of a pack that a person copied into their workspace, drawn by a picture of that pack. */
const TALLY: ConceptSpec = { id: 'x-inkwell.tally', name: 'Tally · Inkwell', label: 'Tally', group: CONCEPT_GROUPS[0], kind: 'hexagon', hint: 'Counts what passes' }
const TALLY_PICTURE = '<svg viewBox="0 0 120 80" data-height="12"><rect x="2" y="2" width="116" height="76" fill="#825cf6" data-role="body"/></svg>'

type Heard = (event: { data: unknown }) => void

/** What the worker's module asked to hear of its realm. */
let workerHears: Heard = () => {}

/** A worker as a page holds one: what it is sent arrives as a copy in the worker's module, which answers by the `postMessage` of its realm, and the answer arrives as a copy here. */
class WorkerOfABuild {
  private readonly heard: Heard[] = []
  addEventListener(kind: string, hear: Heard): void {
    if (kind === 'message') this.heard.push(hear)
  }
  postMessage(asked: unknown, transfer: Transferable[] = []): void {
    const sent = structuredClone(asked, { transfer })
    vi.stubGlobal('postMessage', (answer: unknown, handed?: { transfer?: Transferable[] }) => {
      const back = structuredClone(answer, { transfer: handed?.transfer ?? [] })
      this.heard.forEach((hear) => hear({ data: back }))
    })
    setTimeout(() => workerHears({ data: sent }), 0)
  }
  terminate(): void {}
}

/** The second icon set of the app: a drawing in it names its pictures by that set. */
const secondSet = (): string => shapeThemes()[1].id

/** A drawing in the second icon set: two shapes of the catalogue, a shape of a pack of the app, and a shape of a copied pack. */
function drawing(): ArchDocument {
  const laid = applyOps(createDocument('Kiln hall'), [
    { op: 'addShape', id: 'agent', concept: 'agent', label: 'Sorter' },
    { op: 'addShape', id: 'store', concept: 'database', label: 'Ledger' },
    { op: 'addShape', id: 'wall', concept: 'net-firewall', label: 'Wall' },
    { op: 'addShape', id: 'tally', concept: TALLY.id, label: 'Tally' },
  ]).doc
  return applyShapeTheme(laid, secondSet())
}

const looksOf = (doc: ArchDocument) => Object.values(doc.nodes).map(({ id, kind, art, size, style }) => ({ id, kind, art, size, fill: style.fill }))

beforeAll(async () => {
  vi.resetModules()
  vi.doMock('../art/shippedSets', async (original) => ({ ...(await original<typeof import('../art/shippedSets')>()), SHIPPED_SETS: [] }))
  vi.stubGlobal('addEventListener', (_kind: string, hear: Heard) => {
    workerHears = hear
  })
  await import('./takesKept.worker')
  vi.doUnmock('../art/shippedSets')
  vi.unstubAllGlobals()
})

afterEach(() => {
  vi.unstubAllGlobals()
  layCopiedConcepts([])
})

describe('the drawing of a kept take that is read back', () => {
  it('is the drawing of the take in hand to the letter: shapes of the packs of the app, an icon set that is not the first, and a shape of a copied pack', async () => {
    layCopiedConcepts([TALLY])
    const takeBack = registerPackPictures('inkwell', new Map([[TALLY.id, TALLY_PICTURE]]))
    try {
      const take = stillTake(drawing())
      expect(looksOf(take.drawing).map((look) => [look.id, look.kind])).toEqual([['agent', 'art'], ['store', 'art'], ['wall', 'art'], ['tally', 'art']])
      expect(take.drawing.settings.shapeTheme).toBe(secondSet())

      vi.stubGlobal('Worker', WorkerOfABuild)
      const bytes = await takeWrittenAside({ take, made: MADE })
      expect('why' in bytes ? bytes.why : new TextDecoder().decode(bytes)).toBe(written(take))
      folderStandIn({ read: () => doorHandsOut(bytes as Uint8Array<ArrayBuffer>) })
      const answer = await readKept(NAME)

      const read = answer !== null && 'take' in answer ? answer.take.drawing : null
      expect(read && looksOf(read)).toEqual(looksOf(take.drawing))
      expect(read && shownOf(read)).toEqual(shownOf(take.drawing))
    } finally {
      takeBack()
    }
  })

  it('is none where the worker judges that the bytes hold no recording: its sentence is answered', async () => {
    vi.stubGlobal('Worker', WorkerOfABuild)
    folderStandIn({ read: () => doorHandsOut(new TextEncoder().encode('{"format":"a letter"}')) })
    expect(await readKept(NAME)).toEqual({ said: refusal('{"format":"a letter"}') })
  })
})
