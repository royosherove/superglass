import type { ExplanationBlock, ExplanationRun } from '../../../model/types'
import { homesOf, linesOf, wordsByLine } from './noteDocSteps'
import type { Range } from './noteDocSteps'

/** The range of the first place where `words` stand in a line of the note; `backward` with its later end first. */
export function rangeOf(blocks: readonly ExplanationBlock[], words: string, backward = false): Range {
  const lines = wordsByLine(blocks)
  const line = lines.findIndex((one) => one?.includes(words))
  if (line < 0) throw new Error(`no line holds "${words}"`)
  const home = homesOf(blocks)[line]
  const start = lines[line]!.indexOf(words)
  const [from, to] = [{ ...home, offset: start }, { ...home, offset: start + words.length }]
  return backward ? { from: to, to: from } : { from, to }
}

/** What every character of every line wears, as one text a character: with its address, or without where `address` is false. */
export function wornIn(blocks: readonly ExplanationBlock[], address = true): string[][] {
  const worn = (run: ExplanationRun): string => JSON.stringify({ ...run, text: '', link: address ? run.link : undefined })
  return linesOf(blocks).map((line) => line.runs.flatMap((run) => Array.from(run.text, () => worn(run))))
}
