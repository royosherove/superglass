import { BUILT_IN_SCENARIOS, factoryOf, scenarioIdFromOutside, scenariosOf } from './factory'
import type { ArchDocument, ID, Scenario } from './types'
import { isUsableId } from './validate'

/**
 * Which scenario an id or a name means, among the scenarios of a drawing (`scenariosOf`): the ONE rule for
 * whoever is asked for a scenario from outside, with the sentences that refuse one. A run for the API reads it
 * (`scenarioNamed` of src/api/factory.ts), and so does what a described view would show (src/extend/view/text.ts):
 * an agent that asks for a scenario is answered the same way at both doors. A refusal says the word that was
 * asked and every name of the drawing through the words it is handed, and an id bare where it is of the
 * alphabet of a drawing's ids. Pure.
 */

/**
 * How a refusal quotes a text (what was written, and each name of the drawing) and finds what is near what was
 * written. Both are the API's (`show` and `closest` of src/api/fields.ts), which the model does not import:
 * whoever asks hands them in.
 */
interface RefusalWords {
  show(value: unknown): string
  closest(written: string, candidates: readonly string[]): string[]
}

/** The scenario that was meant, or the sentence that says why none is. */
type ScenarioMeant = { scenario: Scenario } | { refused: string }

/** The name of the built-in scenario of before, as it is compared. */
const ONE_PIECE_OF_WORK = 'one piece of work'

/** An id for a sentence: bare where it is of the alphabet of a drawing's ids, and else quoted as any text is. */
function idSaid(id: ID, words: RefusalWords): string {
  return isUsableId(id) ? id : words.show(id)
}

/** A name as it is compared: whatever the case and the spaces. */
function plain(name: string): string {
  return name.replace(/\s+/g, ' ').trim().toLowerCase()
}

/**
 * The scenario an id or a name means: the document's own first, then the built-in ones; with nothing asked, the
 * first. The built-in scenario of before is read as the one there is now, by its id (`builtin:one`, 3.2) and by
 * its name ("One piece of work"). A name that several share and none wins, and a word that is neither an id nor
 * a name, are refused in a sentence that says what there is.
 */
export function scenarioMeant(all: readonly Scenario[], reference: string | undefined, words: RefusalWords): ScenarioMeant {
  if (reference === undefined) return { scenario: all[0] }
  const wanted = plain(reference)
  // "builtin:one" was a built-in scenario for a while: its id is read as "builtin:day" (ai-factory-spec.md, 3.2).
  const id = scenarioIdFromOutside(reference)
  const byId = all.find((scenario) => scenario.id === id)
  if (byId) return { scenario: byId }
  const named = all.filter((scenario) => plain(scenario.name) === wanted)
  // A built-in scenario that was changed has a copy of the same name in the document: the name then means the copy.
  const own = named.filter((scenario) => !BUILT_IN_SCENARIOS.some((builtIn) => builtIn.id === scenario.id))
  if (named.length === 1 || own.length === 1 || (named.length > 1 && named[0].name === reference)) return { scenario: named[0] }
  if (named.length > 1) {
    return { refused: `"scenario" ${words.show(reference)} is ambiguous: ${named.length} scenarios have that name (${named.map((scenario) => idSaid(scenario.id, words)).join(', ')}). Use the id.` }
  }
  // The name of that built-in scenario of before likewise, where no scenario of the document is called so: what
  // was written against the tools as built still reads (12.3).
  const before = wanted === ONE_PIECE_OF_WORK ? all.find((scenario) => scenario.id === scenarioIdFromOutside('builtin:one')) : undefined
  if (before) return { scenario: before }
  const near = words.closest(reference, all.flatMap((scenario) => [scenario.name, scenario.id]))
  return {
    refused:
      `"scenario" ${words.show(reference)} is not the id or the name of a scenario of this diagram.${near.length > 0 ? ` Did you mean ${near.map((name) => words.show(name)).join(' or ')}?` : ''} ` +
      `Scenarios: ${all.map((scenario) => `${words.show(scenario.name)} (${idSaid(scenario.id, words)})`).join(', ')}.`,
  }
}

/**
 * The scenarios a list shows, in the order of `scenariosOf`: the drawing's own, then the built-in ones. A
 * built-in scenario is left out where a scenario of the drawing carries its id or bears its name (the drawing
 * then holds its copy, and a list would show one name twice), but never while it is the scenario in hand. Read
 * from the drawing alone: nothing remembers which scenario was copied.
 */
export function scenariosListed(doc: ArchDocument, inHand: ID | undefined): readonly Scenario[] {
  const own = factoryOf(doc).scenarios
  const ids = new Set(own.map((scenario) => scenario.id))
  const names = new Set(own.map((scenario) => plain(scenario.name)))
  const stands = (builtIn: Scenario): boolean => !ids.has(builtIn.id) && (builtIn.id === inHand || !names.has(plain(builtIn.name)))
  return scenariosOf(doc).filter((scenario, at) => at < own.length || stands(scenario))
}
