import type { ApplyResult, OpResult } from './ops'

/** One warning in the place of many that say the same of different things: the first as it is, how many more, and the first few of them. */

const OF_AN_OPERATION = /^ops\[(\d+)\] \(([A-Za-z]+)\): /
/** The most of the others that are named. */
export const OTHERS_NAMED = 3
/** What stands for the thing that a warning is about while warnings are held against one another. No text of a drawing has it. */
const THE_THING = '\u0000'

/**
 * The warnings of a batch with equal ones made one. Two are equal where the same kind of operation says the same,
 * but for the thing that each made or changed, by its id and with its name before it. A warning that does not say
 * which operation it is of stays as it is.
 */
export function equalJoined(warnings: readonly string[], results: readonly OpResult[]): string[] {
  const groups = new Map<string, { at: number; index: number; named?: string; others: string[] }>()
  const joined: string[] = []
  for (const warning of warnings) {
    const [head, index, op] = OF_AN_OPERATION.exec(warning) ?? []
    if (head === undefined) {
      joined.push(warning)
      continue
    }
    const { masked, named } = withoutTheThing(warning.slice(head.length), results[Number(index)]?.id)
    const key = `${op} ${masked}`
    const group = groups.get(key)
    // An operation that says one thing twice says it of two things: neither is one of the others.
    if (group === undefined || group.index === Number(index)) {
      if (group === undefined) groups.set(key, { at: joined.length, index: Number(index), named, others: [] })
      joined.push(warning)
      // The same of the same thing once more is no other thing.
    } else if (named === undefined || named !== group.named) group.others.push(named ?? `ops[${index}]`)
  }
  for (const { at, others } of groups.values()) if (others.length > 0) joined[at] += ` The same goes for ${others.length} more: ${othersSaid(others)}.`
  return joined
}

/** What a batch came to, as a door answers it. The batch itself keeps a warning for each of its operations. */
export const withEqualJoined = (applied: ApplyResult): ApplyResult => ({ ...applied, warnings: equalJoined(applied.warnings, applied.results) })

const othersSaid = (others: readonly string[]): string => {
  const named = [...new Set(others)]
  const rest = others.length - Math.min(named.length, OTHERS_NAMED)
  return `${named.slice(0, OTHERS_NAMED).join(', ')}${rest > 0 ? ` and ${rest} more` : ''}`
}

/** A sentence with the thing of its operation taken out, and the id of that thing where the sentence says it. */
function withoutTheThing(sentence: string, id: string | undefined): { masked: string; named?: string } {
  if (id === undefined || !/^[\w-]+$/.test(id)) return { masked: sentence }
  const masked = sentence.replace(new RegExp(`(?<![\\w"-])(?:"(?:[^"\\\\]|\\\\.)*" \\(${id}\\)|${id})(?![\\w"-])`, 'g'), THE_THING)
  return masked === sentence ? { masked } : { masked, named: id }
}
