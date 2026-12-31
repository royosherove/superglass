import { laidOut } from '../laid'
import { leaveOut, leftOutOf, type Tally } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import { soFar, stepOf, teller } from '../progress'
import { placedDocument } from '../placed/document'
import type { Imported, Importer, LaidAs, LeftOut, ReadOptions } from '../result'
import { readOf, type Read } from './drawn'
import { LEFT_OUT } from './kinds'
import { textOf } from './text'
import { walk } from './walk'

/** What two steps left out, as one list. */
function together(...lists: ReadonlyArray<readonly LeftOut[]>): LeftOut[] {
  const tally: Tally = new Map()
  for (const { kind, count } of lists.flat()) leaveOut(tally, kind, count)
  return leftOutOf(tally)
}

/**
 * The diagram of a graph that was read, with the road it was made on: where the file puts it (`placed`) or laid
 * out here, and what the reading left out on that road. A graph that says every place and cannot stand so is
 * laid out; where it cannot be laid out, it stands where its file puts it.
 */
function madeOf(fileName: string, graph: Read, laidAs: LaidAs) {
  const on = ({ placed, leftOut }: Pick<Read, 'placed' | 'leftOut'>) => ({ placed, leftOut, made: placed ? placedDocument(fileName, placed) : laidOut(fileName, graph.drawn, laidAs) })
  const first = on(graph)
  return 'refused' in first.made && graph.asWritten ? on(graph.asWritten) : first
}

/**
 * Reads a DOT file of Graphviz: its first graph becomes a diagram. Nodes are shapes, clusters are zones, edges are
 * connectors. Where every node says its place and the places can stand on one drawing, the shapes stand where the
 * file puts them, at its sizes, and each cluster that says a box of its own is a zone at that box; every other
 * graph is laid out here, with each cluster as a zone round its nodes. The answer counts the shapes and zones that
 * stand in the diagram. The reader opens no other file, asks no address and runs nothing that the file says.
 */
async function read(bytes: Uint8Array, fileName: string, options: ReadOptions = {}): Promise<Imported> {
  const text = textOf(bytes)
  if (typeof text !== 'string') return { refused: text }
  const tell = teller(options.progress ?? (() => {}), bytes.byteLength)
  const reading = walk(text)
  const counted = (): ReturnType<typeof soFar> => {
    const { shapes, connectors } = reading.counts()
    return soFar(shapes, connectors, IMPORT_LIMITS.laidOfEach)
  }
  const step = stepOf(text.length)
  let until = 0
  do {
    await tell(Math.floor((until / Math.max(1, text.length)) * bytes.byteLength), counted())
    until += step
  } while (reading.on(until))

  const graph = readOf(reading)
  if ('kind' in graph) return { refused: graph }
  const { drawn } = graph
  const { made, placed, leftOut } = madeOf(fileName, graph, options)
  if ('refused' in made) return made
  await tell(bytes.byteLength, counted(), true)
  return {
    doc: made.doc,
    counts: { parts: graph.parts, shapes: placed ? placed.shapes.length : drawn.shapes.length + drawn.zones.length, connectors: drawn.connectors.length },
    leftOut: together(leftOut, made.leftOut),
    laidOut: !placed,
  }
}

export const importer: Importer = { read, leftOut: LEFT_OUT }
