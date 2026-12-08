import { createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import type { ArchDocument } from '../model/types'
import { entry } from './table'
import type { FileTable } from './table'

/** A table filled by hand for a test: `count` entries, f1 on, each of other bytes that are neither inside nor read. */
export function tableOf(count: number): FileTable {
  return Object.fromEntries(
    Array.from({ length: count }, (_, at) => [`f${at + 1}`, entry(`kept ${at + 1}.txt`, { type: 'text/plain', bytes: 1, hash: at.toString(16).padStart(64, '0') })]),
  )
}

/**
 * A table for a drawing in which every file is in use: with it a diagram inside the drawing whose shapes name
 * each entry, one that no shape opens, as the diagram of a shape that was cut stays in its drawing. A test
 * spreads it into its drawing where it would lay the table alone: nothing of it is let go then (`withRoom` of
 * refs.ts), and the stage's own shapes are as the test made them. `unnamed`: the ids of the entries that no
 * shape names, as those of deleted cards.
 */
export function named(files: FileTable, unnamed: readonly string[] = []): Required<Pick<ArchDocument, 'files' | 'diagrams'>> {
  const inside = newSubDiagram('Names every file', 'g-names-every-file')
  for (const id of Object.keys(files)) {
    if (!unnamed.includes(id)) inside.nodes[`names-${id}`] = { ...createNode({ id: `names-${id}`, kind: 'image', layerId: inside.groundLayerId }), file: id }
  }
  return { files, diagrams: { [inside.id]: inside } }
}

/** `named` of a table of `count` entries filled by hand (`tableOf`). */
export const namedTableOf = (count: number, unnamed: readonly string[] = []) => named(tableOf(count), unnamed)
