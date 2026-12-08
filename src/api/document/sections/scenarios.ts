import { resultsText } from '../../../factory/simulate'
import { buildStoryboard, storyScript } from '../../../factory/story'
import { loadWords } from '../../../model/factory'
import type { ArchDocument } from '../../../model/types'
import { ownLines } from '../ownLines'
import { runTitle } from '../runs'
import type { Ran, ScenarioRun } from '../runs'
import type { Telling } from '../telling'
import type { DocBlock } from '../types'

/** The story of a scenario's one piece of work, in the script's own lines; its own heading says "The story" under the scenario's name. */
function storyBlocks(doc: ArchDocument, { run, graph, reader }: Ran): DocBlock[] {
  const script = storyScript(buildStoryboard(doc, graph, run, reader, reader.beats()))
  const [first, ...rest] = ownLines(script.split('\n'), 4)
  if (first === undefined) return []
  // The script is headed by the scenario's name, which stands right above it: a story with nothing but that name says nothing more.
  if (first.block !== 'heading') return [first, ...rest]
  return rest.length === 0 ? [] : [{ block: 'heading', level: 4, words: 'The story' }, ...rest]
}

/**
 * One scenario: its name and load, its story, what the simulation says (the results whole, as the app says them),
 * and its what-ifs by name. A run as of a phase is read with the drawing as of that phase, is headed with the
 * phase, and says what of the scenario cannot happen as of it.
 */
function scenarioBlocks(telling: Telling, told: ScenarioRun): DocBlock[] {
  const { scenario, asOf, ran, lead, refused } = told
  const doc = asOf?.doc ?? telling.doc
  const blocks: DocBlock[] = [
    { block: 'heading', level: 3, words: runTitle(told) },
    { block: 'words', words: `Work: ${ran?.card.load ?? loadWords(doc, scenario)}.` },
  ]
  if (!ran) return refused === undefined ? blocks : [...blocks, { block: 'words', words: refused }]
  if (asOf && asOf.problems.length > 0) blocks.push({ block: 'words', words: `As of ${asOf.name}: ${asOf.problems.join(' ')}` })
  if (lead) blocks.push(...storyBlocks(doc, lead))
  const results = resultsText(ran.run, ran.graph, ran.reader, { whatIf: null, doc, ...(ran.constraint ? { constraint: ran.constraint } : {}) })
  blocks.push({ block: 'heading', level: 4, words: 'What the simulation says' }, ...ownLines(results.split('\n'), 5))
  const whatIfs = (scenario.whatIfs ?? []).map((whatIf) => whatIf.name)
  if (whatIfs.length > 0) blocks.push({ block: 'words', words: `What-ifs kept with this scenario, not run here: ${whatIfs.join(', ')}.` })
  return blocks
}

/** Section 6, the scenarios: each as a story with what the simulation says. Left out where none was run. */
export function scenariosSection(telling: Telling): DocBlock[] {
  if (telling.runs.length === 0) return []
  return [{ block: 'heading', level: 2, words: 'Scenarios' }, ...telling.runs.flatMap((run) => scenarioBlocks(telling, run))]
}
