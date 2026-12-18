import { describe, expect, it, vi } from 'vitest'
import { getRoutes, laysCable } from '../geometry/routing'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { cableDrawing } from '../testing/cableDrawing'
import { describeChanges } from './diff'
import { OpError } from './fields'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/** How often the router was asked for the routes of a drawing. */
const routed = vi.hoisted(() => ({ times: 0 }))
vi.mock('../geometry/routing', async (original) => {
  const real = await original<typeof import('../geometry/routing')>()
  const counted = <Args extends unknown[], Answer>(ask: (...args: Args) => Answer) => (...args: Args): Answer => {
    routed.times++
    return ask(...args)
  }
  return { ...real, getRoutes: counted(real.getRoutes), exactRoutes: counted(real.exactRoutes), laysCable: counted(real.laysCable) }
})

const blank = (): ArchDocument => createDocument('Drawing')
const answered = (doc: ArchDocument, settings: object): ReturnType<typeof applyOps> => applyOps(doc, [{ op: 'setSettings', ...settings }])
const after = (doc: ArchDocument, settings: object): ArchDocument => answered(doc, settings).doc
const settingsLine = (doc: ArchDocument): string => describeDocument(doc).split('\n').find((line) => line.startsWith('Settings:')) ?? ''

const ON = 'Curved connectors are now bundled: three or more of one colour, width and dash between the same two zones or shapes run side by side.'
const ALONE = 'Nothing else changed in the file.'
const OFF = 'Bundling is off. Every connector is drawn alone again.'

function refusal(settings: object): string {
  try {
    after(blank(), settings)
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  return ''
}

describe('setSettings "bundles": curved connectors that look alike run side by side', () => {
  it('true writes the key and false takes it away: the drawing never says false', () => {
    const on = after(blank(), { bundles: true })
    expect(on.settings.bundles).toBe(true)
    const off = after(on, { bundles: false })
    expect(Object.keys(off.settings)).not.toContain('bundles')
    expect(Object.keys(after(blank(), { bundles: false }).settings).sort()).toEqual(Object.keys(blank().settings).sort())
  })

  it('the key is written into the file and read back, and no other setting turns it', () => {
    const on = after(blank(), { bundles: true })
    expect(parseDocument(serializeDocument(on)).doc.settings.bundles).toBe(true)
    expect(after(on, { showGrid: false, gridSize: 40 }).settings.bundles).toBe(true)
    expect(Object.keys(after(blank(), { showGrid: false }).settings)).not.toContain('bundles')
  })

  it('the drawing lays its cable after true and none after false, and nothing is written on a connector, a shape or a zone', () => {
    const drawing = cableDrawing(false)
    const on = after(drawing, { bundles: true })
    expect(laysCable(on)).toBe(true)
    expect(on.edges).toEqual(drawing.edges)
    expect(on.nodes).toEqual(drawing.nodes)
    const off = after(on, { bundles: false })
    expect(laysCable(off)).toBe(false)
    expect([...getRoutes(off).values()].map((route) => route.samples)).toEqual([...getRoutes(drawing).values()].map((route) => route.samples))
  })

  it.each([
    ['a text', 'true'],
    ['a number', 1],
    ['a list', [true]],
    ['an object', {}],
  ])('%s is refused as every switch refuses it, and the drawing stays as it was', (_what, value) => {
    expect(refusal({ bundles: value })).toMatch(/"bundles" must be true or false, not /)
  })

  it('null asks nothing, as with every switch: the drawing stays as it was', () => {
    const on = after(blank(), { bundles: true })
    expect(after(on, { bundles: null }).settings.bundles).toBe(true)
    expect(Object.keys(after(blank(), { bundles: null }).settings)).not.toContain('bundles')
  })

  it('a diagram inside a shape is refused: the setting is of the whole document', () => {
    expect(refusal({ bundles: true, diagram: 'inner' })).toContain('"diagram"')
  })

  it('the answer says what is drawn now, and that nothing else changed only where nothing else was asked', () => {
    expect(answered(blank(), { bundles: true }).results[0].say).toBe(`${ON} ${ALONE}`)
    expect(answered(blank(), { bundles: true, showGrid: false }).results[0].say).toBe(ON)
    expect(answered(after(blank(), { bundles: true }), { bundles: false }).results[0].say).toBe(OFF)
    expect(answered(blank(), { showGrid: false }).results[0].say).toBeUndefined()
  })

  it('the answer says that it is so already where nothing turned: true on a drawing that is on, false on one that is off', () => {
    const on = after(blank(), { bundles: true })
    expect(answered(on, { bundles: true }).results[0].say).toBe('Curved connectors are bundled already.')
    expect(answered(on, { bundles: true, showGrid: false }).results[0].say).toBe('Curved connectors are bundled already.')
    expect(answered(blank(), { bundles: false }).results[0].say).toBe('Bundling is off already.')
  })

  it('the answer counts nothing: the operation routes no connector', () => {
    const drawing = cableDrawing(false)
    routed.times = 0
    const { results } = answered(drawing, { bundles: true })
    expect(routed.times).toBe(0)
    expect(results[0].say).toBe(`${ON} ${ALONE}`)
    expect(results[0].say).not.toMatch(/\d/)
  })

  it('the outline says it on the line Settings only while it is on', () => {
    expect(settingsLine(after(blank(), { bundles: true }))).toContain('curved connectors bundled')
    expect(settingsLine(blank())).not.toContain('bundled')
    expect(settingsLine(after(after(blank(), { bundles: true }), { bundles: false }))).not.toContain('bundled')
  })

  it('the list of changes says it both ways, and nothing where it stayed', () => {
    const off = blank()
    const on = after(off, { bundles: true })
    expect(describeChanges(off, on)).toEqual(['curved connectors are now bundled'])
    expect(describeChanges(on, off)).toEqual(['curved connectors are no longer bundled'])
    expect(describeChanges(on, after(on, { bundles: true }))).toEqual([])
  })
})
