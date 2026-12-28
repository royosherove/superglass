import { expect, it } from 'vitest'
import { createDocument } from './defaults'
import { carrySankeys, READINGS_OF_A_MOVE, sankeysTravel } from './sankeyTravel'
import { withSankeyOf } from './testing/sankeys'
import type { DiagramContent, ID } from './types'

/** So many bands that share no bar, shared out among so many Sankeys, all of them going into an empty diagram: how many shapes and connectors are read on the way, for each of them that there is. */
function readings(sankeys: number, bands: number): number {
  const doc = createDocument()
  for (let at = 0; at < bands; at++) withSankeyOf(doc, [[`from${at}`, `to${at}`, 5]], `flow${at % sankeys}`)
  let read = 0
  const counted = <T extends object>(held: T): T =>
    new Proxy(held, {
      ownKeys: (of) => {
        const keys = Reflect.ownKeys(of)
        read += keys.length
        return keys
      },
    })
  type Lists = Pick<DiagramContent, 'nodes' | 'edges' | 'sankeys'>
  const giving: Lists = { nodes: counted(doc.nodes), edges: counted(doc.edges), sankeys: doc.sankeys }
  const taking: Lists = { nodes: counted({}), edges: counted({}) }
  const own = (ids: string[]): Map<ID, ID> => new Map(ids.map((id) => [id, id]))
  const went = { shapes: own(Object.keys(doc.nodes)), edges: own(Object.keys(doc.edges)) }
  const records = sankeysTravel(giving, went)
  for (const list of ['nodes', 'edges'] as const) {
    Object.assign(taking[list], doc[list])
    for (const id of Object.keys(doc[list])) delete doc[list][id]
  }
  expect(carrySankeys(giving, taking, records, went)).toEqual({ plain: 0, beside: [], settings: 0 })
  expect(Object.keys(taking.sankeys ?? {})).toHaveLength(sankeys)
  return read / (went.shapes.size + went.edges.size)
}

it.each([1, 10, 100])('%i Sankeys that go into another diagram have its shapes and connectors read as often as a batch is told', (sankeys) => {
  expect(readings(sankeys, 100)).toBeLessThanOrEqual(READINGS_OF_A_MOVE)
})
