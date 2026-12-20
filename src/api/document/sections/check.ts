import { GROUP_WORDS, intendedFact, intendedWords } from '../../../factory/advice'
import type { Finding } from '../../../factory/advice'
import type { FactoryGraph } from '../../../factory/engine'
import type { Telling } from '../telling'
import type { DocBlock } from '../types'
import { namedOr, oneLine } from '../words'

/** What the list says where the check found nothing: the words of the factory's own text. */
const NOTHING_TO_FIX = 'Nothing to fix.'

/** The fix that marks a finding as intended, by its id (`intended` of src/factory/advice/fixes.ts): the app's button "That is intended", which is no way out a reader of a document can take. */
const MARKS_INTENDED = 'intended'

/** A finding in its own words, with its ways out by their names. */
function findingLine(finding: Finding): string {
  const ways = finding.fixes.filter((fix) => fix.id !== MARKS_INTENDED).map((fix) => oneLine(fix.label)).filter((label) => label !== '')
  const said = oneLine(finding.say)
  return `${finding.level === 'hint' ? said : `${GROUP_WORDS[finding.level]}: ${said}`}${ways.length > 0 ? ` Ways out: ${ways.join('; ')}.` : ''}`
}

/** What a person marked as intended, by the shape it is on: "Reviewer: Intended: …". A shape of a diagram that several shapes open is said once. */
function intendedLines(graph: FactoryGraph): string[] {
  const prefix = intendedFact('')
  const lines = new Set<string>()
  for (const station of graph.stations.values()) {
    for (const [name, value] of Object.entries(station.facts ?? {})) {
      if (name.startsWith(prefix) && String(value).trim().toLowerCase() === 'yes') lines.add(`${namedOr(station.label, 'A shape with no name')}: ${intendedWords(name.slice(prefix.length))}.`)
    }
  }
  return [...lines]
}

/**
 * Section 7, what the check found: what is to fix, each finding in its own words with its ways out, or "Nothing
 * to fix."; then the ideas, which are not to fix; then what was accepted as intended. Left out where nothing runs.
 */
export function checkSection({ graph, findings }: Telling): DocBlock[] {
  if (graph === null) return []
  const toFix = findings.filter((finding) => finding.level !== 'hint')
  const ideas = findings.filter((finding) => finding.level === 'hint')
  const blocks: DocBlock[] = [{ block: 'heading', level: 2, words: 'What the check found' }]
  blocks.push(toFix.length === 0 ? { block: 'words', words: NOTHING_TO_FIX } : { block: 'list', items: toFix.map(findingLine) })
  if (ideas.length > 0) blocks.push({ block: 'heading', level: 3, words: GROUP_WORDS.hint }, { block: 'list', items: ideas.map(findingLine) })
  const intended = intendedLines(graph)
  if (intended.length > 0) blocks.push({ block: 'heading', level: 3, words: 'Accepted as intended' }, { block: 'list', items: intended })
  return blocks
}
