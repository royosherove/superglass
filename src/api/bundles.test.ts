import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { getRoutes, laysCable } from '../geometry/routing'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { dataFlows } from '../samples/bikeShare/dataFlows'
import { cableDrawing, cableRows } from '../testing/cableDrawing'
import { NOT_BUNDLED } from './bundlesSaid'
import { describeChanges } from './diff'
import { OpError } from './fields'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/** How often the router was asked for the routes of a drawing, or for why it lays no cable. */
const routed = vi.hoisted(() => ({ times: 0 }))
vi.mock('../geometry/routing', async (original) => {
  const real = await original<typeof import('../geometry/routing')>()
  const counted = <Args extends unknown[], Answer>(ask: (...args: Args) => Answer) => (...args: Args): Answer => {
    routed.times++
    return ask(...args)
  }
  return { ...real, getRoutes: counted(real.getRoutes), exactRoutes: counted(real.exactRoutes), laysCable: counted(real.laysCable), whyNoCable: counted(real.whyNoCable) }
})

const blank = (): ArchDocument => createDocument('Drawing')
const answered = (doc: ArchDocument, settings: object): ReturnType<typeof applyOps> => applyOps(doc, [{ op: 'setSettings', ...settings }])
const after = (doc: ArchDocument, settings: object): ArchDocument => answered(doc, settings).doc
const settingsLine = (doc: ArchDocument): string => describeDocument(doc).split('\n').find((line) => line.startsWith('Settings:')) ?? ''

const ON = 'Curved connectors are now bundled: three or more of one colour, width and dash between the same two zones or shapes run side by side.'
const ALONE = 'Nothing else changed in the file.'
const OFF = 'Bundling is off. Every connector is drawn alone again.'
const ON_ONLY = 'Bundling is on.'

/** Three like curved connectors between two zones that stand 60 apart, the setting not said yet: bundling draws nothing differently. */
const close = (): ArchDocument => cableRows(3, 60, (doc) => void delete doc.settings.bundles)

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
    expect(answered(cableDrawing(false), { bundles: true }).results[0].say).toBe(`${ON} ${ALONE}`)
    expect(answered(cableDrawing(false), { bundles: true, showGrid: false }).results[0].say).toBe(ON)
    expect(answered(after(blank(), { bundles: true }), { bundles: false }).results[0].say).toBe(OFF)
    expect(answered(blank(), { showGrid: false }).results[0].say).toBeUndefined()
  })

  it('the answer says that it is so already where nothing turned: true on a drawing that is on, false on one that is off', () => {
    const on = after(blank(), { bundles: true })
    expect(answered(on, { bundles: true }).results[0].say).toBe('Curved connectors are bundled already.')
    expect(answered(on, { bundles: true, showGrid: false }).results[0].say).toBe('Curved connectors are bundled already.')
    expect(answered(blank(), { bundles: false }).results[0].say).toBe('Bundling is off already.')
  })

  it('where true turns it on and no bundle is drawn, the answer says that bundling is on and ends with the sentence of the cause', () => {
    const none = 'Nothing to bundle: only curved connectors are bundled, and none here is curved.'
    expect(answered(blank(), { bundles: true }).results[0].say).toBe(`${ON_ONLY} ${ALONE} ${none}`)
    expect(answered(blank(), { bundles: true, showGrid: false }).results[0].say).toBe(`${ON_ONLY} ${none}`)
    const spread = 'Not bundled: the shapes these lines join lie further apart along the edge of their zones than the zones stand from each other.'
    expect(answered(close(), { bundles: true }).results[0].say).toBe(`${ON_ONLY} ${ALONE} ${spread}`)
    const shipped = answered(dataFlows(), { bundles: true })
    expect(shipped.doc.settings.bundles).toBe(true)
    expect(shipped.results[0].say).toBe(`${ON_ONLY} ${ALONE} ${NOT_BUNDLED.layers}`)
    // The sentences are the command's own, and none says a number.
    expect([none, spread]).toEqual([NOT_BUNDLED.noneCurved, NOT_BUNDLED.spreadZones])
    expect(shipped.results[0].say).not.toMatch(/\d/)
  })

  it('the cause is asked of the drawing as the operation leaves it: a connector made curved in the same operation counts', () => {
    const two = cableDrawing(false)
    two.edges.like3.routing = 'orthogonal'
    expect(answered(two, { bundles: true }).results[0].say).toBe(`${ON_ONLY} ${ALONE} ${NOT_BUNDLED.noThree}`)
    const { results, doc } = applyOps(two, [{ op: 'updateConnector', connector: 'like3', routing: 'curved' }, { op: 'setSettings', bundles: true }])
    expect(results[1].say).toBe(`${ON} ${ALONE}`)
    expect(laysCable(doc)).toBe(true)
  })

  it('the answer counts nothing: the operation routes the drawing once where it turns bundling on, and never else', () => {
    const asked = (drawing: ArchDocument, settings: object): [number, string | undefined] => {
      routed.times = 0
      const { results } = answered(drawing, settings)
      return [routed.times, results[0].say]
    }
    expect(asked(cableDrawing(false), { bundles: true })).toEqual([1, `${ON} ${ALONE}`])
    expect(asked(close(), { bundles: true })).toEqual([1, `${ON_ONLY} ${ALONE} ${NOT_BUNDLED.spreadZones}`])
    const on = after(cableDrawing(false), { bundles: true })
    expect(asked(on, { bundles: true })[0]).toBe(0)
    expect(asked(on, { bundles: false })[0]).toBe(0)
    expect(asked(on, { showGrid: false })[0]).toBe(0)
    expect(asked(on, { bundles: null })[0]).toBe(0)
    expect(asked(cableDrawing(false), { bundles: false })[0]).toBe(0)
    expect(asked(cableDrawing(false), { showGrid: false })[0]).toBe(0)
    expect(`${ON} ${ALONE} ${ON_ONLY}`).not.toMatch(/\d/)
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

  it('the page of the API says the answer of a turn on that draws no bundle as it is given: the two sentences by their words, then why', () => {
    const page = readFileSync(new URL('../../docs/api.md', import.meta.url), 'utf8').replace(/\s+/g, ' ')
    expect(page).toContain(`the answer says "${ON_ONLY}", then "${ALONE}" where the operation asked for nothing else, and ends with why in one sentence`)
  })
})
