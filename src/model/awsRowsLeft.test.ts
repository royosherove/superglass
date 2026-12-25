import { describe, expect, it, vi } from 'vitest'
import type { PackFound } from '../packs/take'

/** The text of the table that the model is handed, set by each row before it loads the model. */
const table = vi.hoisted(() => ({ text: undefined as string | undefined }))

const pack = (id: string, shapes: Record<string, object>): PackFound => ({
  id,
  manifest: JSON.stringify({ format: 'superglass-pack', version: 1, brings: { shapes: { contract: 1 } } }),
  shapes: Object.entries(shapes).map(([shape, said]) => ({ id: shape, text: JSON.stringify(said) })),
})

// The model reads the folders of builtin/ and the table of rows as it loads: here it is handed one small pack and a made table.
vi.mock('../packs/shipped', () => ({
  shippedTable: (folder: string) => (folder === 'aws' ? table.text : undefined),
  shippedPacks: () => [
    pack('lines', {
      line: { name: 'Line', hint: 'Work waiting its turn', group: 'Tools', kind: 'pipe', sim: { delay: 2 }, order: 10 },
      service: { name: 'Service', hint: 'Answers what it is asked', group: 'Architecture', kind: 'roundedBox', order: 20 },
    }),
  ],
}))

/** The model as it loads with this table; undefined for no table. */
async function loaded(said: unknown) {
  table.text = said === undefined ? undefined : JSON.stringify(said)
  vi.resetModules()
  return { ...(await import('./defaults')), ...(await import('./awsRowsRead')) }
}

/** A made table of a maker that does not exist, in two of the categories that a row can have. */
const BELT = ['made-belt', 'Made Belt', '', 'Belt', 'Analytics', 'line', '']
const LOST = ['made-lost', 'Made Lost', '', 'Lost', 'Analytics', 'no-such-line', 'Runs as a shape that no pack holds']
const RING = ['made-ring', 'Made Ring', '', 'Ring', 'Blockchain', 'made-belt', 'Runs as a row']
const SELF = ['made-self', 'Made Self', '', 'Self', 'Blockchain', 'made-self', 'Runs as itself']
const ROLLER = ['made-res-belt-roller', 'Made Belt', 'Roller', 'Analytics']
const left = (nth: number, id: string, like: string): string => `service-rows.json: row ${nth} of "services" ("${id}") was left: "like" must be the id of a shape that comes with Superglass; it is "${like}".`

describe('the rows of the table of AWS, as the model makes them shapes', () => {
  it('are each a shape of the catalogue that the row runs as, with nothing left', async () => {
    const { AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS, AWS_ROWS_LEFT, AWS_TABLE_FAULT, conceptById, runsLike } = await loaded({ services: [BELT], parts: [ROLLER] })
    expect(AWS_TABLE_FAULT).toBeUndefined()
    expect(AWS_ROWS_LEFT).toEqual([])
    expect(AWS_CONCEPTS).toEqual([{ id: 'made-belt', name: 'Made Belt', group: 'Tools', kind: 'pipe', label: 'Made Belt', hint: '', aws: { category: 'Analytics', like: 'line', short: 'Belt' }, style: { fill: '#8c4fff' }, sim: { delay: 2 } }])
    expect(AWS_RESOURCE_CONCEPTS).toMatchObject([{ id: 'made-res-belt-roller', name: 'Made Belt: Roller', group: 'Architecture', kind: 'roundedBox', label: 'Roller', hint: 'Part of Made Belt', aws: { like: 'service', short: 'Roller' } }])
    expect(conceptById('made-belt')).toBe(AWS_CONCEPTS[0])
    expect(runsLike('made-belt')).toBe('line')
  })

  it('leave and say a row that runs as no shape of the catalogue, as a row or as itself, and the other rows stand', async () => {
    const { AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS, AWS_ROWS_LEFT, conceptById } = await loaded({ services: [LOST, BELT, RING, SELF], parts: [ROLLER] })
    expect(AWS_ROWS_LEFT).toEqual([left(1, 'made-lost', 'no-such-line'), left(3, 'made-ring', 'made-belt'), left(4, 'made-self', 'made-self')])
    expect(AWS_CONCEPTS.map((concept) => concept.id)).toEqual(['made-belt'])
    expect(AWS_RESOURCE_CONCEPTS.map((concept) => concept.id)).toEqual(['made-res-belt-roller'])
    expect(conceptById('made-lost')).toBeUndefined()
  })

  it('take a row whose id is a word that every object has, and no such word finds a shape that no row is', async () => {
    const { AWS_CONCEPTS, AWS_ROWS_LEFT, conceptById } = await loaded({ services: [['constructor', 'Made Maker', '', 'Maker', 'Analytics', 'line', '']], parts: [] })
    expect(AWS_ROWS_LEFT).toEqual([])
    expect(conceptById('constructor')).toBe(AWS_CONCEPTS[0])
    for (const word of ['toString', 'valueOf', 'hasOwnProperty', '__proto__']) expect(conceptById(word)).toBeUndefined()
  })

  it.each([
    ['holds a fault', { services: [BELT], parts: 'none' }, 'service-rows.json: "parts" must be a list of rows.'],
    ['names a row by a word that is no id', { services: [['toString', 'Made Maker', '', 'Maker', 'Analytics', 'line', '']], parts: [] }, 'service-rows.json: row 1 of "services" ("toString"): an id is lower-case letters, digits and hyphens, 80 at the most.'],
    ['is not there', undefined, 'There is no service-rows.json.'],
  ])('are no shape where the table %s: one sentence says why, nothing is left over and the catalogue stands', async (_what, said, sentence) => {
    const { AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS, AWS_ROWS_LEFT, AWS_TABLE_FAULT, CONCEPTS } = await loaded(said)
    expect([AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS, AWS_ROWS_LEFT]).toEqual([[], [], []])
    expect(AWS_TABLE_FAULT).toBe(sentence)
    expect(CONCEPTS.map((concept) => concept.id)).toEqual(['line', 'service'])
  })
})
