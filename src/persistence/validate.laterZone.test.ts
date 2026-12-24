import { describe, expect, it } from 'vitest'
import { createNode } from '../model/defaults'
import { docAsOf, shapeAsOf, withShapesAsOf } from '../model/phases'
import { FIXTURE_PHASES, phasesFixture } from '../model/phasesFixture'
import type { ArchDocument, LaterShape } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { loadSample, SAMPLES } from '../samples'
import { problems } from './testing/documents'

/**
 * Files in which a ZONE says where it stands and how large it is from a later phase on. Each is JSON TEXT, so
 * that a key such as `__proto__` really is in the file. The zones are this file's own, laid round the fixture.
 */

const text = JSON.stringify
const [FIRST, SECOND, THIRD] = Object.values(FIXTURE_PHASES)
const YARD = 'n_yard'
const SHED = 'n_shed'
const BOX = 'n_build'
const PLACE = { x: 720, z: -360 }
const SIZE = { width: 840, depth: 610 }

/** The fixture with two zones of this file, the shed standing in the yard. */
function yards(): ArchDocument {
  const doc = phasesFixture()
  doc.nodes[YARD] = { ...createNode({ id: YARD, kind: 'zone', layerId: doc.groundLayerId, x: 0, z: 1200 }), size: { width: 600, depth: 400, height: 4 } }
  doc.nodes[SHED] = { ...createNode({ id: SHED, kind: 'zone', layerId: doc.groundLayerId, x: 40, z: 1210 }), size: { width: 200, depth: 150, height: 4 } }
  return doc
}

const BASE = text(JSON.parse(serializeDocument(yards())))

/** The text of the file in which that shape says this text under `later`. */
function file(later: string, shape = YARD, base = BASE): string {
  const head = `"${shape}":{`
  expect(base.split(head)).toHaveLength(2)
  return base.replace(head, `${head}"later":${later},`)
}

function read(written: string, shape = YARD) {
  const { doc, warnings } = parseDocument(written)
  expect(problems(doc)).toEqual([])
  return { later: doc.nodes[shape].later, warnings, doc }
}

const says = (sentence: string, shape = YARD): string => `Shape "${shape}": ${sentence}`

describe('a zone that says a place and a size from a phase on', () => {
  const entry: LaterShape = { from: SECOND, position: PLACE, size: SIZE }

  it('is read with no repair and written back byte for byte', () => {
    const drawing = yards()
    drawing.nodes[YARD].later = [entry]
    const written = serializeDocument(drawing)
    const { doc, warnings, later } = read(written)
    expect(warnings).toEqual([])
    expect(later).toEqual([entry])
    expect(serializeDocument(doc)).toBe(written)
  })

  it('is drawn there from that phase on and where it starts before it, by the same object when asked again', () => {
    const { doc } = read(file(text([entry])))
    const own = doc.nodes[YARD]
    for (const phase of [SECOND, THIRD]) {
      const drawn = shapeAsOf(doc, own, phase)
      expect([drawn.position, drawn.size]).toEqual([PLACE, { ...own.size, ...SIZE }])
      expect(shapeAsOf(doc, own, phase)).toBe(drawn)
      expect(withShapesAsOf(doc, phase).nodes[YARD]).toBe(drawn)
      expect(docAsOf(doc, phase).nodes[YARD]).toMatchObject({ position: PLACE, size: { ...own.size, ...SIZE } })
    }
    for (const phase of [null, FIRST]) {
      expect(shapeAsOf(doc, own, phase)).toBe(own)
      expect(withShapesAsOf(doc, phase).nodes[YARD]).toBe(own)
      expect(docAsOf(doc, phase).nodes[YARD]).toMatchObject({ position: own.position, size: own.size })
    }
  })

  it('loses a change of shape and a name, each said once with its count, and keeps the place beside them', () => {
    const one = read(file(text([{ from: SECOND, kind: 'box', label: 'Depot', position: PLACE }])))
    expect(one.later).toEqual([{ from: SECOND, position: PLACE }])
    expect(one.warnings).toEqual([
      says('1 change of shape was on a zone, which is one shape in every phase; removed it.'),
      says('1 name from a phase on was on a zone, which has one name in every phase; removed it.'),
    ])
    const several = read(file(text([{ from: SECOND, concept: 'reviewer-agent', label: 'Depot', position: PLACE }, { from: THIRD, kind: 'cylinder', concept: 'nobody', label: '', size: SIZE }])))
    expect(several.later).toEqual([{ from: SECOND, position: PLACE }, { from: THIRD, size: SIZE }])
    expect(several.warnings).toEqual([
      says('2 changes of shape were on a zone, which is one shape in every phase; removed them.'),
      says('2 names from a phase on were on a zone, which has one name in every phase; removed them.'),
    ])
    expect(several.doc.nodes[YARD]).toMatchObject({ kind: 'zone', label: yards().nodes[YARD].label })
  })

  it('an entry that says only a change of shape or a name goes whole', () => {
    const { later, warnings } = read(file(text([{ from: SECOND, kind: 'box' }, { from: THIRD, label: 'Depot' }])))
    expect(later).toBeUndefined()
    expect(warnings).toEqual([
      says('1 change of shape was on a zone, which is one shape in every phase; removed it.'),
      says('1 name from a phase on was on a zone, which has one name in every phase; removed it.'),
    ])
  })

  it('of 13 entries the first 12 are read', () => {
    expect(LIMITS.phases).toBe(12)
    const place: LaterShape = { from: SECOND, position: PLACE }
    const { later, warnings } = read(file(text([...Array.from({ length: 12 }, () => place), { from: SECOND, size: SIZE }])))
    expect(later).toEqual([place])
    expect(warnings[0]).toBe(says('it had more than 12 changes from a phase on; read the first 12.'))
  })

  it.each([
    ['a place past every drawing', `{"x":1e308,"z":5}`],
    ['a place of minus nought', `{"x":-0,"z":-0}`],
    ['a place that is a text', `"here"`],
    ['a place with no z', `{"x":12}`],
    ['a key named __proto__ in its place', `{"x":12,"z":30,"__proto__":{"x":999}}`],
  ])('%s: the zone keeps what a box keeps of the same entry, with the same sentences', (_, place) => {
    const later = `[{"from":"${SECOND}","position":${place},"size":{"width":${SIZE.width}}}]`
    const zone = read(file(later))
    const box = read(file(later, BOX), BOX)
    expect(zone.later).toEqual(box.later)
    expect(zone.warnings).toEqual(box.warnings.map((warning) => warning.replace(`"${BOX}"`, `"${YARD}"`)))
    expect(Object.getPrototypeOf(zone.later?.[0] ?? {})).toBe(Object.prototype)
    expect(serializeDocument(parseDocument(serializeDocument(zone.doc)).doc)).toBe(serializeDocument(zone.doc))
  })

  it('a key named __proto__ in an entry is said as a key that nobody knows and lays nothing', () => {
    const { later, warnings, doc } = read(file(`[{"from":"${SECOND}","position":${text(PLACE)},"__proto__":{"kind":"box"}}]`))
    expect(later).toEqual([{ from: SECOND, position: PLACE }])
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('"__proto__"')
    expect(shapeAsOf(doc, doc.nodes[YARD], SECOND).kind).toBe('zone')
  })

  it('two zones that lie in each other and say each the place of the other are each drawn where its entry says', () => {
    const own = yards()
    const crossed = file(text([{ from: SECOND, position: own.nodes[YARD].position }]), SHED, file(text([{ from: SECOND, position: own.nodes[SHED].position }])))
    const { doc, warnings } = read(crossed)
    expect(warnings).toEqual([])
    const drawn = withShapesAsOf(doc, SECOND)
    expect([drawn.nodes[YARD].position, drawn.nodes[SHED].position]).toEqual([own.nodes[SHED].position, own.nodes[YARD].position])
    expect(serializeDocument(doc)).toBe(serializeDocument(parseDocument(serializeDocument(doc)).doc))
  })
})

describe('what was read before is read as it was', () => {
  it('no zone of an example says anything of a later phase', () => {
    const zones = SAMPLES.flatMap((sample) => Object.values(loadSample(sample.id)?.nodes ?? {})).filter((shape) => shape.kind === 'zone')
    expect(zones.length).toBeGreaterThan(0)
    expect(zones.filter((zone) => zone.later !== undefined)).toEqual([])
  })

  it('a zone with no phase is read and written as before', () => {
    const written = serializeDocument(yards())
    const { doc, warnings } = read(written)
    expect(warnings).toEqual([])
    expect(serializeDocument(doc)).toBe(written)
    expect(doc.nodes[YARD]).not.toHaveProperty('later')
  })
})
