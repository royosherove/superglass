import type { Tally } from '../leftOut'
import type { Refused } from '../result'
import type { Drawn } from '../laid'
import type { Sequence } from '../sequence/sequenceRead'
import { blockRefusal, own } from './kinds'
import type { OwnKey } from './kinds'
import { linesOf } from './lines'
import { PLANTUML_LIMITS } from './limits'
import { messageReader } from './messageLines'
import { blockReader } from './read'

/** Which block of a file was read: how many blocks the file holds, and which of them it is, counted from 1. */
type Where = { parts: number; part: number }

/** What the walk of a file ends in: a refusal, or the block that was read, as a drawing or as a sequence diagram. */
export type Walked =
  | { refused: Refused }
  | (Where & {
      /** What the diagram does not carry of the block, by its kind. */
      tally: Tally
    } & ({ drawn: Drawn } | { sequence: Sequence }))

/** How far the walk is: the characters walked, and what the lines so far draw. */
export type WalkedSoFar = { read: number; shapes: number; connectors: number }

const LINE_FEED = 10
const CARRIAGE_RETURN = 13
/** The lines after which the walk says how far it is. */
const LINES_A_STEP = 512

/** The text of a file, its byte order mark off. Null where the bytes are no UTF-8. */
function textOf(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}

/** Whether a text holds more lines than are read, counted before a line of it is cut out. */
function tooManyLines(text: string): boolean {
  let lines = 1
  for (let at = 0; at < text.length && lines <= PLANTUML_LIMITS.lines; at++) {
    const code = text.charCodeAt(at)
    if (code === LINE_FEED || (code === CARRIAGE_RETURN && text.charCodeAt(at + 1) !== LINE_FEED)) lines++
  }
  return lines > PLANTUML_LIMITS.lines
}

/** A block of a file: its word (`uml` of `@startuml`), and its lines from `from` up to `to`. */
type Block = { word: string; from: number; to: number }

/** The blocks of a file: each runs from a line that begins with `@start` to one that begins with `@end`, to the next block or to the end. */
function blocksOf(lines: readonly string[]): Block[] {
  const blocks: Block[] = []
  let open: Block | null = null
  lines.forEach((written, at) => {
    if (written.length > PLANTUML_LIMITS.lineCharacters) return
    const line = written.trimStart()
    if (!line.startsWith('@')) return
    if (open !== null && (line.startsWith('@end') || line.startsWith('@start'))) {
      open.to = at
      open = null
    }
    if (line.startsWith('@start')) {
      let end = 6
      while (line.charCodeAt(end) >= 97 && line.charCodeAt(end) <= 122) end++
      open = { word: line.slice(6, end), from: at + 1, to: lines.length }
      blocks.push(open)
    }
  })
  return blocks
}

/** Whether a refusal says that the block is a sequence diagram. */
const tellsASequence = (refused: Refused): boolean => refused.kind === 'own' && refused.key === ('sequence' satisfies OwnKey)

/**
 * Hands the lines of a block to a reader, each once, up to the first that the reader refuses, and says how far
 * it is after every few hundred lines: never further than the file is long. The refusal, where a line had one.
 */
function* handed(
  lines: readonly string[],
  block: Pick<Block, 'from' | 'to'>,
  bytes: number,
  reader: { take(line: string): Refused | undefined; drawn(): Pick<WalkedSoFar, 'shapes' | 'connectors'> },
): Generator<WalkedSoFar, Refused | undefined> {
  let read = 0
  for (let at = block.from; at < block.to; at++) {
    const refused = reader.take(lines[at])
    if (refused !== undefined) return refused
    read += lines[at].length + 1
    if ((at - block.from) % LINES_A_STEP === LINES_A_STEP - 1) yield { read: Math.min(read, bytes), ...reader.drawn() }
  }
  return undefined
}

/**
 * Walks a PlantUML file from its first byte: the first `@startuml` block is read line by line, every
 * other block is counted. A file with no line that begins a block is one block. The lines of a body in braces
 * are lines of the label of its shape. A macro of the C4 model is read by its name alone. A state diagram is read
 * as one wherever the line that tells it stands. A block that the lines tell as a sequence diagram is walked a
 * second time, from its first line, as one: with counts of its own, so that no line is counted twice. Nothing
 * that the file says is run, no other file is opened and no address is asked. It says how far it is after every
 * few hundred lines.
 */
export function* walk(bytes: Uint8Array): Generator<WalkedSoFar, Walked> {
  if (bytes.length > PLANTUML_LIMITS.fileBytes) return { refused: { kind: 'tooLarge' } }
  const text = textOf(bytes)
  if (text === null) return { refused: { kind: 'notText' } }
  if (tooManyLines(text)) return { refused: own('lines') }
  const lines = linesOf(text)
  const blocks = blocksOf(lines)
  const part = blocks.findIndex((block) => block.word === 'uml')
  if (blocks.length > 0 && part < 0) return { refused: own(blockRefusal(blocks[0].word)) }
  const block = blocks[part] ?? { from: 0, to: lines.length }
  const where: Where = { parts: Math.max(1, blocks.length), part: Math.max(0, part) + 1 }
  const tally: Tally = new Map()
  const reader = blockReader(tally)
  const drawn = (yield* handed(lines, block, bytes.length, reader)) ?? reader.end(blocks.length === 0)
  if (!('kind' in drawn)) return { drawn, ...where, tally }
  if (!tellsASequence(drawn)) return { refused: drawn }

  const said: Tally = new Map()
  const messages = messageReader(said)
  yield* handed(lines, block, bytes.length, messages)
  const sequence = messages.end()
  return 'kind' in sequence ? { refused: sequence } : { sequence, ...where, tally: said }
}
