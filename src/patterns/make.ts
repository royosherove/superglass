import { checkDocument } from '../api/check'
import { checkSteps, routeSteps } from '../api/checkBound'
import { labelsApart } from '../api/labelRoom'
import { isShapeTheme, shapeThemes } from '../art/registry'
import { adviseFactory } from '../factory/advice'
import { readFactory, readRun, simulate } from '../factory/engine'
import type { FactoryGraph } from '../factory/engine'
import { verdict, verdictText } from '../factory/simulate'
import { hasLoad, scenariosOf } from '../model/factory'
import { newId } from '../model/ids'
import type { ArchDocument, Scenario } from '../model/types'
import { isRefused, readAnswers } from './answers'
import { openingView } from './opening'
import { PATTERNS, REFERENCES } from './registry'
import { changedSays, drawingSays, madeFromReferenceSays, madeSays, refusals, standsOn } from './words'
import type { Answers, Made, MakeOptions, MakeWhat, Pattern, Reference, Refused } from './types'

/**
 * THE ONE WAY IN, for the page and for every door: a pattern with answers, or a reference factory, becomes a
 * drawing with what there is to say of it. Nothing builds a pattern any other way.
 */

/** What is left to fix: what the advice lists under "Will not run" and "Worth fixing", then every finding of the document's check, each in its own words. */
function toFixOf(doc: ArchDocument, graph: FactoryGraph): string[] {
  const advice = adviseFactory(doc, graph).filter((row) => row.level === 'error' || row.level === 'warning')
  return [...advice.map((row) => row.say), ...checkDocument(doc).map((finding) => finding.message)]
}

/** The scorecard's sentence for the drawing's load: of its first scenario that has one, the built-in day where it has none. */
function verdictOf(doc: ArchDocument, graph: FactoryGraph): string {
  const day = scenariosOf(doc).find(hasLoad) as Scenario
  const load = simulate(graph, day, { part: 'load' })
  return verdictText(verdict(load, graph, readRun(load, graph)))
}

/** A drawing with everything that is said of it but its sentence. */
function told(doc: ArchDocument, answers: Answers, says: string, pattern?: Pattern): Made {
  const graph = readFactory(doc)
  return { doc, answers, says, toFix: toFixOf(doc, graph), verdict: verdictOf(doc, graph), standsOn: standsOn(doc), ...(pattern ? { pattern: pattern.id } : {}) }
}

/** Moves the words of connectors that lie on each other along their lines: how wide the shapes are, and so where words stand, is the theme's. */
function partWords(doc: ArchDocument): void {
  const aLine = routeSteps(Object.keys(doc.nodes).length, Object.keys(doc.edges).length)
  for (const { connector, labelAlong } of labelsApart(doc, () => true, aLine, checkSteps())) doc.edges[connector].labelAlong = labelAlong
}

function fromPattern(id: string, given: Answers | undefined, opts: MakeOptions, reference?: Reference): Made | Refused {
  const pattern = PATTERNS.find((one) => one.id === id)
  if (!pattern) return { refused: refusals.noPattern(id, PATTERNS) }
  const answers = readAnswers(pattern, given)
  if (isRefused(answers)) return answers
  const doc = pattern.make(answers, opts.theme)
  partWords(doc)
  doc.name = opts.name ?? reference?.name ?? pattern.name
  doc.views.push(openingView(doc))
  const says = madeSays(pattern, answers, doc.name)
  return told(doc, answers, reference ? madeFromReferenceSays(reference, says) : says, pattern)
}

function fromReference(named: string | Reference, given: Answers | undefined, opts: MakeOptions): Made | Refused {
  const reference = typeof named === 'string' ? REFERENCES.find((one) => one.id === named) : named
  if (!reference) return { refused: refusals.noReference(named as string, REFERENCES) }
  // Answers given beside a reference of answers replace its own, one by one.
  if ('pattern' in reference) return fromPattern(reference.pattern, { ...reference.answers, ...given }, opts, reference)
  if (given && Object.keys(given).length > 0) return { refused: refusals.drawingTakesNoAnswer(reference) }
  // The signer's drawing as it is, under an id of its own: the made drawing is the person's, the reference stays.
  const doc: ArchDocument = { ...structuredClone(reference.document), id: newId('d'), name: opts.name ?? reference.name }
  return told(doc, {}, madeFromReferenceSays(reference, drawingSays(doc.name)))
}

export function makeFrom(what: MakeWhat, opts: MakeOptions = {}): Made | Refused {
  // The builder draws a theme it does not know in the classic shapes and says nothing: it is said here, to every door.
  if (opts.theme !== undefined && !isShapeTheme(opts.theme)) return { refused: refusals.noTheme(opts.theme, shapeThemes().map((theme) => theme.id)) }
  return 'pattern' in what ? fromPattern(what.pattern, what.answers, opts) : fromReference(what.reference, what.answers, opts)
}

/** One sentence of what a new answer changed: the answers that differ, then the shapes that went and that came. */
export function whatChanged(before: Made, after: Made): string {
  const pattern = PATTERNS.find((one) => one.id === after.pattern)
  const only = (of: Made, other: Made) => Object.values(of.doc.nodes).filter((node) => !(node.id in other.doc.nodes))
  return changedSays(pattern, before.answers, after.answers, only(before, after), only(after, before))
}
