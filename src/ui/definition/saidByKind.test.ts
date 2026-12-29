import { expect, it } from 'vitest'
import { loadMap } from '../../definition/map'
import type { DefinitionMap } from '../../definition/map'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, NodeItem } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { sayToSlots } from './say'

/*
 * One fact said to many shapes at once (./say.ts), on the real document store and the map as it ships. The
 * shapes are the lines of a made-up cannery.
 */

const TEAM = 'team'
const drawn = (): string => JSON.stringify(useDoc.getState().doc)
const shapes = (): NodeItem[] => Object.values(useDoc.getState().doc.nodes)

/** The most kinds that are walked. Each shape is told alone and the drawing is read again after it, so the time grows by the square of the kinds. */
const MOST_KINDS = 45

/** Kinds of the map that have a shape of the pack, spread evenly over all of those: what each is, and its shape. */
function kindsOf(map: DefinitionMap): { is: string; shape: string }[] {
  const kinds = Object.entries(map.is).flatMap(([is, { shape }]) => (typeof shape === 'string' ? [{ is, shape }] : []))
  const step = Math.max(1, kinds.length / MOST_KINDS)
  return Array.from({ length: Math.min(kinds.length, MOST_KINDS) }, (_, at) => kinds[Math.floor(at * step)])
}

/**
 * Seven shapes for every kind: one says what it is, one says another fact, one holds as many facts as a file
 * keeps, one is a plain box of no pack, and three say nothing yet.
 */
function cannery(map: DefinitionMap): ArchDocument {
  const made = createDocument('Cannery')
  const layerId = made.layers[0].id
  const full = Object.fromEntries(Array.from({ length: FACTORY_LIMITS.facts }, (_, at) => [`shelf ${at}`, 'tins']))
  kindsOf(map).forEach(({ is, shape }, kind) => {
    for (let sort = 0; sort < 7; sort++) {
      const id = `line-${kind}-${sort}`
      const box = createNode({ id, layerId, label: id })
      const facts = sort === 0 ? { is } : sort === 1 ? { shift: 'night' } : sort === 2 ? full : undefined
      made.nodes[id] = sort === 3 ? box : { ...box, concept: shape, ...(facts && { factory: { facts } }) }
    }
  })
  return made
}

it('a fact said to shapes of several kinds that do not say what they are yet asks the store once for each kind and once for the fact, in one undo step; every shape ends as when it is said alone, and taking the fact back and two undos give the drawing back to the letter', async () => {
  const map = await loadMap()
  expect(new Set(kindsOf(map).map(({ is }) => is)).size).toBeGreaterThan(40)
  const cans = cannery(map)
  const open = () => useDoc.getState().setDocument(structuredClone(cans))

  open()
  for (const shape of shapes()) sayToSlots([shape], map, TEAM, 'Bottling')
  const saidAlone = drawn()
  for (const shape of shapes()) sayToSlots([shape], map, TEAM, '')
  const takenBackAlone = drawn()

  open()
  const opened = drawn()
  const { revision, past } = useDoc.getState()
  sayToSlots(shapes(), map, TEAM, 'Bottling')
  const said = useDoc.getState()
  expect([said.revision - revision, said.past.length - past.length]).toEqual([kindsOf(map).length + 1, 1])
  expect(drawn() === saidAlone).toBe(true)
  sayToSlots(shapes(), map, TEAM, '')
  expect(drawn() === takenBackAlone).toBe(true)
  useDoc.getState().undo()
  useDoc.getState().undo()
  expect(drawn() === opened).toBe(true)
})
