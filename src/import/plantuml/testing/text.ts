import type { Drawn } from '../../laid'
import type { Sequence } from '../../sequence/sequenceRead'
import { walk, type Walked } from '../walk'

/** The bytes of a file with these lines. */
export const fileOf = (...lines: string[]): Uint8Array => new TextEncoder().encode(lines.join('\n'))

/** The bytes of a file of one diagram with these lines. */
export const diagramOf = (...lines: string[]): Uint8Array => fileOf('@startuml', ...lines, '@enduml')

/** What the walk of a file ends in, with every step of it taken. */
export function walked(bytes: Uint8Array): Walked {
  const steps = walk(bytes)
  for (;;) {
    const step = steps.next()
    if (step.done) return step.value
  }
}

/** What a file draws. It throws where the file is refused, or read as a sequence diagram. */
export function drawnOf(bytes: Uint8Array): Drawn {
  const end = walked(bytes)
  if ('refused' in end) throw new Error(`refused: ${JSON.stringify(end.refused)}`)
  if (!('drawn' in end)) throw new Error('read as a sequence diagram')
  return end.drawn
}

/** The sequence diagram that a file is read as, with what it leaves out. It throws where the file is refused, or read as a drawing. */
export function sequenceOf(bytes: Uint8Array): { sequence: Sequence; leftOut: Record<string, number> } {
  const end = walked(bytes)
  if ('refused' in end) throw new Error(`refused: ${JSON.stringify(end.refused)}`)
  if (!('sequence' in end)) throw new Error('read as a drawing')
  return { sequence: end.sequence, leftOut: Object.fromEntries(end.tally) }
}

/** Why a file is refused. It throws where the file is read. */
export function refusalOf(bytes: Uint8Array): unknown {
  const end = walked(bytes)
  if (!('refused' in end)) throw new Error('read, and not refused')
  return end.refused
}

/** What the drawing of a file does not carry, by its kind. */
export function leftOutOfFile(bytes: Uint8Array): Record<string, number> {
  const end = walked(bytes)
  if ('refused' in end) throw new Error(`refused: ${JSON.stringify(end.refused)}`)
  return Object.fromEntries(end.tally)
}
