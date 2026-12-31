import { laidOut } from '../laid'
import { leaveOut, leftOutOf } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import { soFar, teller } from '../progress'
import type { Imported, Importer, ReadOptions } from '../result'
import { sequenceOpened } from '../sequence/sequenceOpened'
import { walk } from './walk'
import { LEFT_OUT, REFUSALS } from './words'

type Counts = { shapes: number; connectors: number }

/** The counts of a report: a file of this format is laid out here, so they stop at the most of a drawing that is. */
const counted = (at: Counts): Counts => soFar(at.shapes, at.connectors, IMPORT_LIMITS.laidOfEach)

/**
 * Reads a PlantUML file of components, of a deployment, of use cases, of classes or of states: its first `@startuml` block
 * becomes a diagram that is laid out here, since the file says no places. Declared shapes and the names of links
 * are shapes, groups in braces are zones, links are connectors. A declared shape with a body keeps the lines of
 * the body, the fields and methods of a class, as lines of its label. A line that calls a macro of the C4 model
 * is read by the name of the macro: it makes a shape or a zone of the pack of the C4 model, or a connector. Of a
 * state diagram, a state is a rounded box with its description under its name, a state with braces is a zone, and
 * the star in brackets is the start where a transition leaves it and the end where one arrives. A sequence
 * diagram becomes a drawing of who talks to whom, with its messages in their order as a story that tells its
 * notes, the heads of its blocks and its dividers too, each where it stands in the file. The reader runs no line
 * of the preprocessor, opens no other file and asks no address.
 */
async function read(bytes: Uint8Array, fileName: string, options: ReadOptions = {}): Promise<Imported> {
  const tell = teller(options.progress ?? (() => {}), bytes.byteLength)
  await tell(0, counted({ shapes: 0, connectors: 0 }))
  const steps = walk(bytes)
  let step = steps.next()
  while (!step.done) {
    await tell(step.value.read, counted(step.value))
    step = steps.next()
  }
  const walked = step.value
  if ('refused' in walked) return walked
  const part = walked.part > 1 && { part: walked.part }
  if ('sequence' in walked) {
    const opened = sequenceOpened(fileName, walked.sequence, walked.tally, 'captions', options)
    if ('refused' in opened) return opened
    await tell(bytes.byteLength, counted(opened.counts), true)
    return { ...opened, counts: { ...opened.counts, parts: walked.parts }, ...part }
  }
  const laid = laidOut(fileName, walked.drawn, options)
  if ('refused' in laid) return laid
  for (const { kind, count } of laid.leftOut) leaveOut(walked.tally, kind, count)
  const counts = {
    parts: walked.parts,
    shapes: walked.drawn.shapes.length + walked.drawn.zones.length,
    connectors: walked.drawn.connectors.length,
  }
  await tell(bytes.byteLength, counted(counts), true)
  return { doc: laid.doc, counts, ...part, leftOut: leftOutOf(walked.tally), laidOut: true }
}

export const importer: Importer = { read, leftOut: LEFT_OUT, refusals: REFUSALS }
