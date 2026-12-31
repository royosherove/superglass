import { factoryOf } from '../model/factory'
import type { ArchDocument } from '../model/types'
import { count, inWords } from './insertDiagram'

/** What a drawing had that the one laid in its place has not: how many of its stories and of its explanations. */
export interface Gone {
  stories: number
  explanations: number
}

/** How many of `before` have no counterpart in `after`: each there answers for one here, so two alike need two. */
const missing = (before: readonly string[], after: readonly string[]): number => {
  const left = new Map<string, number>()
  for (const one of after) left.set(one, (left.get(one) ?? 0) + 1)
  return before.filter((one) => {
    const there = left.get(one) ?? 0
    left.set(one, there - 1)
    return there <= 0
  }).length
}

/** A story is known by its name, since a drawing that is made anew numbers its stories anew. */
const storiesIn = (doc: ArchDocument): string[] => factoryOf(doc).scenarios.map(({ name }) => name)
/** An explanation has no name: it is known by what it says. */
const explanationsIn = (doc: ArchDocument): string[] => Object.values(doc.explanations ?? {}).map(({ blocks }) => JSON.stringify(blocks))

/** What of `standing` is not in `drawing`, which goes in its place; undefined where nothing is missing. */
export function goneWith(standing: ArchDocument, drawing: ArchDocument): Gone | undefined {
  const stories = missing(storiesIn(standing), storiesIn(drawing))
  const explanations = missing(explanationsIn(standing), explanationsIn(drawing))
  return stories + explanations === 0 ? undefined : { stories, explanations }
}

const isAmount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0

/** The same out of an answer: a server of an earlier version does not say it. */
export function readGone(sent: unknown): Gone | undefined {
  if (typeof sent !== 'object' || sent === null) return undefined
  const { stories, explanations } = sent as Record<string, unknown>
  return isAmount(stories) && isAmount(explanations) && stories + explanations > 0 ? { stories, explanations } : undefined
}

/** The clause that counts them: "2 stories and 1 explanation of it are not in this one". `of`: how the sentence names the earlier drawing, `now` the new one. */
export function goneClause({ stories, explanations }: Gone, of: string, now: string): string {
  const parts = [...(stories > 0 ? [stories === 1 ? '1 story' : `${stories.toLocaleString('en-US')} stories`] : []), ...(explanations > 0 ? [count(explanations, 'explanation')] : [])]
  return `${inWords(parts)} of ${of} ${stories + explanations === 1 ? 'is' : 'are'} not in ${now}`
}

/** Said under the line that gives the undo of a replace. */
export const goneSaid = (gone: Gone): string => `${goneClause(gone, 'the earlier drawing', 'this one')}: the same undo brings ${gone.stories + gone.explanations === 1 ? 'it' : 'them'} back.`
