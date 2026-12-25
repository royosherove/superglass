import { describe, expect, it, vi } from 'vitest'
import type { PackFound } from '../packs/take'

/** The text of each table that the model is handed, by its folder, set by each row before it loads the model. */
const tables = vi.hoisted(() => ({ texts: {} as Record<string, string> }))

const pack = (id: string, shapes: Record<string, object>): PackFound => ({
  id,
  manifest: JSON.stringify({ format: 'superglass-pack', version: 1, brings: { shapes: { contract: 1 } } }),
  shapes: Object.entries(shapes).map(([shape, said]) => ({ id: shape, text: JSON.stringify(said) })),
})

// The model reads the folders of builtin/ and their tables as it loads: here it is handed two folders of rows and one small pack of files.
vi.mock('../packs/shipped', () => ({
  shippedTable: (folder: string) => (Object.hasOwn(tables.texts, folder) ? tables.texts[folder] : undefined),
  shippedPacks: () => [
    pack('aws', {}),
    pack('belts', {}),
    pack('lines', {
      line: { name: 'Line', hint: 'Work waiting its turn', group: 'Tools', kind: 'pipe', sim: { delay: 2 }, order: 10 },
      service: { name: 'Service', hint: 'Answers what it is asked', group: 'Architecture', kind: 'roundedBox', order: 20 },
    }),
  ],
}))

/** The model as it loads with these tables, each by the folder that holds it. */
async function loaded(said: Record<string, unknown>) {
  tables.texts = Object.fromEntries(Object.entries(said).map(([folder, table]) => [folder, JSON.stringify(table)]))
  vi.resetModules()
  return import('./defaults')
}

/** A made table of a maker that does not exist: three services and two parts. */
const MADE = {
  services: [
    ['made-belt', 'Made Belt', '', 'Belt', 'Analytics', 'line', ''],
    ['made-crate', 'Made Crate', '', 'Crate', 'Analytics', 'service', ''],
    ['made-winch', 'Made Winch', '', 'Winch', 'Blockchain', 'line', ''],
  ],
  parts: [
    ['made-res-belt-roller', 'Made Belt', 'Roller', 'Analytics'],
    ['made-res-crate-lid', 'Made Crate', 'Lid', 'Analytics'],
  ],
}
const holding = (packs: readonly { id: string; shapes: readonly unknown[] }[]): string[] => packs.filter((one) => one.shapes.length > 0).map((one) => one.id)

describe('a folder of rows as the model loads it', () => {
  it('holds the shapes of the table that the model reads, the services and then the parts, and a folder whose table the model does not read holds none', async () => {
    const { AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS, EVERY_SHIPPED_PACK, SHIPPED_PACKS, SHIPPED_ROW_PACKS } = await loaded({ aws: MADE, belts: MADE })
    const [read, unread] = SHIPPED_ROW_PACKS
    expect(SHIPPED_ROW_PACKS.map((one) => one.id)).toEqual(['aws', 'belts'])
    expect(read.shapes.map((shape) => shape.id)).toEqual(['made-belt', 'made-crate', 'made-winch', 'made-res-belt-roller', 'made-res-crate-lid'])
    expect(read.shapes.every((shape, at) => shape === [...AWS_CONCEPTS, ...AWS_RESOURCE_CONCEPTS][at])).toBe(true)
    expect(unread.shapes).toEqual([])
    expect(EVERY_SHIPPED_PACK).toEqual([read, unread, ...SHIPPED_PACKS])
    expect(holding(EVERY_SHIPPED_PACK)).toEqual(['aws', 'lines'])
  })

  it('holds no shape where its table has a fault: the list of every pack still names the folder, and only a pack of files holds a shape to list', async () => {
    const { AWS_CONCEPTS, CONCEPTS, EVERY_SHIPPED_PACK, SHIPPED_PACKS, SHIPPED_ROW_PACKS } = await loaded({ aws: { services: MADE.services, parts: 'none' } })
    expect(AWS_CONCEPTS).toEqual([])
    expect(SHIPPED_ROW_PACKS.map((one) => [one.id, one.shapes.length])).toEqual([['aws', 0]])
    expect(EVERY_SHIPPED_PACK.map((one) => one.id)).toEqual(['aws', 'belts', 'lines'])
    expect(holding(EVERY_SHIPPED_PACK)).toEqual(['lines'])
    expect(SHIPPED_PACKS.map((one) => one.id)).toEqual(['belts', 'lines'])
    expect(CONCEPTS.map((concept) => concept.id)).toEqual(['line', 'service'])
  })
})
