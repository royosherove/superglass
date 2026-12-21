import { describe, expect, it, vi } from 'vitest'
import { describeChanges } from '../api/diff'
import { applyOps } from '../api/ops'
import type { Op } from '../api/ops'
import { whatChanged } from '../flags/whatChanged'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { inLookOf } from './inLookOf'
import { applyLook, lookGround } from './palette'

// The rule that lays a look, with its calls counted.
vi.mock('./palette', async (original) => {
  const real = await original<typeof import('./palette')>()
  return { ...real, applyLook: vi.fn(real.applyLook) }
})

const after = (doc: ArchDocument, ops: Op[]): ArchDocument => applyOps(doc, ops).doc
/** Two plain shapes, a zone and a connector, which a look writes. */
const drawn = after(createDocument('Turned'), [
  { op: 'addShape', id: 'deploy', kind: 'box', label: 'Deploy' },
  { op: 'addShape', id: 'audit', kind: 'box', label: 'Audit', position: { x: 400, z: 0 } },
  { op: 'addShape', id: 'area', kind: 'zone', label: 'Area', position: { x: 200, z: 400 } },
  { op: 'connect', from: 'deploy', to: 'audit' },
])
const dark = after(drawn, [{ op: 'setSettings', palette: 'dark' }])
const moved: Op = { op: 'updateShape', shape: 'audit', position: { x: 900, z: 900 } }

describe('the older of two versions of a drawing in the look of the newer one', () => {
  it.each([
    ['to Dark', drawn, dark],
    ['to Neon', drawn, after(drawn, [{ op: 'setSettings', palette: 'neon' }])],
    ['from Dark to Neon', dark, after(dark, [{ op: 'setSettings', palette: 'neon' }])],
    ['back to as drawn', dark, after(dark, [{ op: 'setSettings', palette: 'none' }])],
  ])('is the newer version where the drawing was turned %s and nothing else changed', (_how, older, newer) => {
    expect(inLookOf(older, newer)).toEqual(newer)
  })

  it('differs from the newer version by what somebody changed besides the turn alone', () => {
    const newer = after(dark, [moved])
    const older = inLookOf(drawn, newer)
    expect(older.nodes.audit).toEqual({ ...newer.nodes.audit, position: drawn.nodes.audit.position })
    expect({ ...older, nodes: { ...older.nodes, audit: newer.nodes.audit } }).toEqual(newer)
  })

  it('is the very older version where both say the same look, or none', () => {
    expect(inLookOf(dark, after(dark, [moved]))).toBe(dark)
    expect(inLookOf(drawn, after(drawn, [moved]))).toBe(drawn)
  })

  it('is the very older version where one of the two says a look that is none of the list', () => {
    const sepia = { ...drawn, settings: { ...drawn.settings, palette: 'sepia' } } as unknown as ArchDocument
    expect(inLookOf(drawn, sepia)).toBe(drawn)
    expect(inLookOf(sepia, dark)).toBe(sepia)
  })

  it('keeps the canvas of the older version where the look was laid with a canvas colour of its own, and reckons the zones against the new one', () => {
    const newer = after(drawn, [{ op: 'setSettings', palette: 'dark', background: '#f4f4f4' }])
    const older = inLookOf(drawn, newer)
    expect(newer.settings.background).not.toBe(lookGround('dark'))
    expect(older.settings.background).toBe(drawn.settings.background)
    expect({ ...older, settings: { ...older.settings, background: newer.settings.background } }).toEqual(newer)
  })

  it('reads a canvas colour set after the turn as one that came with it where the drawing already stood on the canvas of the look, and says its zone as changed: known, and kept so that a look laid with a canvas colour of its own is compared right', () => {
    const onGround = after(drawn, [{ op: 'setSettings', background: lookGround('dark') }])
    const newer = after(onGround, [{ op: 'setSettings', palette: 'dark' }, { op: 'setSettings', background: '#f4f4f4' }])
    // The look replaced no canvas, so it kept none for the way back: as where a canvas colour comes in the same operation.
    expect(newer.settings.paletteOver).toBeUndefined()
    expect(describeChanges(onGround, newer)).toEqual(['the drawing is now in the dark look', 'background is now #f4f4f4', `changed the opacity of area "Area" to ${newer.nodes.area.style.opacity}`])
    expect(whatChanged(onGround, newer).map((changed) => [changed.kind, changed.name, ...changed.which].join(' '))).toEqual(['drawing Turned restyled other', 'shape Area restyled'])
  })

  it('keeps the canvas that the turn of the older version alone leaves to keep, where the newer version keeps one', () => {
    const newer = after(drawn, [{ op: 'setSettings', background: '#d7e3c1' }, { op: 'setSettings', palette: 'dark' }])
    expect(newer.settings.paletteOver).toBe('#d7e3c1')
    const older = inLookOf(drawn, newer)
    expect(older.settings.paletteOver).toBe(drawn.settings.background)
    expect({ ...older, settings: { ...older.settings, paletteOver: newer.settings.paletteOver } }).toEqual(newer)
    // The drawing is flagged as before, and its flag says that more than the look changed.
    expect(whatChanged(drawn, newer).map((changed) => [changed.kind, changed.name, ...changed.which].join(' '))).toEqual(['drawing Turned restyled other'])
    expect(whatChanged(drawn, dark).map((changed) => [changed.kind, changed.name, ...changed.which].join(' '))).toEqual(['drawing Turned restyled'])
  })

  it('is turned once in a comparison of five thousand shapes, with a colour and a canvas set before the turn', () => {
    const many = after(drawn, Array.from({ length: 5000 }, (_, at): Op => ({ op: 'addShape', id: `crate${at}`, kind: 'box', label: `Crate ${at}`, position: { x: (at % 100) * 200, z: Math.floor(at / 100) * 200 } })))
    const newer = after(many, [{ op: 'updateShape', shape: 'crate7', style: { stroke: '#121212' } }, { op: 'setSettings', background: '#d7e3c1' }, { op: 'setSettings', palette: 'dark' }])
    const turns = vi.mocked(applyLook)
    turns.mockClear()
    expect(describeChanges(many, newer)).toHaveLength(3)
    expect(turns).toHaveBeenCalledTimes(1)
    whatChanged(many, newer)
    expect(turns).toHaveBeenCalledTimes(2)
  })

  it('is turned once in each comparison, and not at all where both versions say the same look', () => {
    const turns = vi.mocked(applyLook)
    turns.mockClear()
    describeChanges(drawn, dark)
    expect(turns).toHaveBeenCalledTimes(1)
    whatChanged(drawn, dark)
    expect(turns).toHaveBeenCalledTimes(2)
    for (const [older, newer] of [[dark, after(dark, [moved])], [drawn, after(drawn, [moved])]]) {
      turns.mockClear()
      expect([describeChanges(older, newer).length, whatChanged(older, newer).length]).toEqual([1, 1])
      expect(turns).not.toHaveBeenCalled()
    }
  })
})
