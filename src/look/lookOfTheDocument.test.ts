import { describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { createDocument } from '../model/defaults'
import type { ArchDocument, DrawingLook } from '../model/types'
import { inLookOf } from './inLookOf'
import { keptOf, withKept } from './kept'
import { applyLook, lookGround } from './palette'

/** What the stage shows in these rows: a colour that no document of theirs says. */
const SEEN = '#10261c'
vi.mock('../model/backgroundOf', async (original) => ({ ...(await original<typeof import('../model/backgroundOf')>()), backgroundOf: () => SEEN }))

const CLAY = '#d9c3a5'
/** Two boxes with a connector and a zone, on a canvas of clay. */
const kiln = applyOps(createDocument('Kiln'), [
  { op: 'setSettings', background: CLAY },
  { op: 'addShape', id: 'fire', kind: 'box', label: 'Fire' },
  { op: 'addShape', id: 'cool', kind: 'box', label: 'Cool', position: { x: 420, z: 0 } },
  { op: 'addShape', id: 'yard', kind: 'zone', label: 'Yard', position: { x: 200, z: 420 } },
  { op: 'connect', from: 'fire', to: 'cool' },
]).doc

/** The drawing after these presses, each keeping beside it what it leaves to keep. */
function pressed(doc: ArchDocument, ...looks: (DrawingLook | 'none')[]): ArchDocument {
  return looks.reduce((now, look) => {
    const turn = applyLook(now, look, keptOf(now.settings))
    return { ...turn.doc, settings: withKept(turn.doc.settings, turn.kept) }
  }, doc)
}

describe('a look and the background of the document, whatever the stage shows', () => {
  it.each<[string, DrawingLook[]]>([
    ['Dark', ['dark']],
    ['Neon', ['neon']],
    ['Dark and then Neon', ['dark', 'neon']],
    ['Dark twice', ['dark', 'dark']],
  ])('%s keeps the background of the document beside the look, and As drawn gives it back', (_, looks) => {
    const turned = pressed(kiln, ...looks)
    expect([turned.settings.background, turned.settings.paletteOver]).toEqual([lookGround(looks.at(-1)!), CLAY])
    expect(pressed(turned, 'none')).toEqual(kiln)
  })

  it('a look that is laid on its own canvas writes no background', () => {
    const onGround = { ...kiln, settings: { ...kiln.settings, background: lookGround('dark') } }
    expect(applyLook(onGround, 'dark').doc.settings).toBe(onGround.settings)
  })

  it('the older of two versions keeps its own canvas in the look of the newer one, where that look came with a colour of its own', () => {
    const newer = applyOps(kiln, [{ op: 'setSettings', palette: 'dark', background: '#eef3f0' }]).doc
    const older = inLookOf(kiln, newer)
    expect(older.settings.background).toBe(CLAY)
    // Everything else reads as the newer version: the zones were reckoned against the canvas that its document says.
    expect({ ...older, settings: { ...older.settings, background: '#eef3f0' } }).toEqual(newer)
  })
})
