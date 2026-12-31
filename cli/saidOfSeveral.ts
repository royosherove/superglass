import { oneLine } from '../src/model/line'
import { labelsSaid } from './many'

/** What is said of one file, or of one cell of a picture, a sentence each. */
export interface SaidOfOne {
  /** What it is called in a line of the answer. */
  label: string
  said: readonly string[]
}

/** The most lines that say this in one answer: whoever asked for many files reads what is wrong with all of them, not each. */
export const LINES_AT_MOST = 8

/**
 * What is said of several, a line for each sentence: once where it is the same for all, else behind those that it is
 * said of. `most`: how many lines there is room for; the last line then counts the sentences that are left out.
 */
export function saidOfSeveral(all: readonly SaidOfOne[], most = LINES_AT_MOST): string[] {
  const of = new Map<string, string[]>()
  for (const { label, said } of all) for (const sentence of new Set(said.map(oneLine))) of.set(sentence, [...(of.get(sentence) ?? []), label])
  const lines = [...of].map(([sentence, labels]) => (labels.length === all.length ? sentence : `${labelsSaid(labels)}: ${sentence}`))
  const left = [...of.values()].slice(most)
  return [...lines.slice(0, most), ...(left.length > 0 ? [`${left.length} more ${left.length === 1 ? 'sentence' : 'sentences'}, of ${labelsSaid([...new Set(left.flat())])}: ask for one of them alone to read what is said of it.`] : [])]
}
