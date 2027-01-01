import type { AppliedOps, CheckedDiagram, CreatedDiagram } from '../cli/client'
import { appPackAsked, installedText } from '../cli/commands/catalogue'
import type { AwsSet, PackFound, PacksListed } from '../cli/commands/catalogue'
import { isNone } from '../cli/commands/view'
import { counts, keptSaid, plural } from '../cli/format'
import type { DiagramInfo } from '../server'
import { conceptAbout, fixFor, isAwsConcept, moreAwsResources, moreCfnTypes, searchedSays } from '../src/api'
import type { Catalogue, ConceptInfo } from '../src/api'
import type { DiagramChecked } from '../src/api/check'
import { saidTo } from '../src/api/checkShared'
import { yourPacksSaid } from '../src/api/copiedPackPage'
import { idToCopy, isPlainId, show, showId } from '../src/api/fields'
import { copiesBehindSaid, readCopies } from '../src/api/copiesCheck'
import { goneClause, goneSaid, readGone } from '../src/api/goneWith'
import { NEXT_ROWS, nextOfCheck, nextSaid, readNext } from '../src/api/next'
import type { NextFacts } from '../src/api/next'
import { packForTools, setForTools } from '../src/api/packPage'
import { drawnAs, idInOverview, noSign, noSignMeans, ZONE_MARK_MEANS } from '../src/api/zoneConcepts'
import { BY_HAND_IN_A_LIST, drawsByHand } from '../src/freehand/words'
import type { Part, Pattern } from '../src/patterns/types'
import { patternLines } from '../src/patterns/words'
import { batchTold, isToldInShort } from './batchTold'
import type { BatchTold } from './batchTold'

/**
 * What the tools answer, as text for a language model: short, exact, and with the ids it will need next.
 * Pure functions, so the wording can be tested without a server.
 */

/** Whether the reader of an answer has a tool. */
type Offers = (tool: string) => boolean
const ALL_TOOLS: Offers = () => true

/** The next step as the last line of an answer, where there is one and its tool is there. The list of diagrams, which ends with the address of the app, says it first. */
const nextLine = (next: NextFacts | undefined, id: string, offers: Offers): string[] => (next === undefined || !offers(NEXT_ROWS[next.id].teaches.mcp?.tool ?? '') ? [] : [nextSaid(next, 'mcp', { diagram: isPlainId(id) ? id : '<the diagram>' }).say])

export function diagramListText(diagrams: readonly DiagramInfo[], workspace: string, url: string, offers: Offers = ALL_TOOLS): string {
  const where = `Workspace: ${workspace}\nApp: ${url}`
  if (diagrams.length === 0) return `${['There are no diagrams yet.', ...nextLine({ id: 'first-diagram' }, '', offers)].join(' ')}\n${where}`
  const lines = diagrams.map((d) =>
    d.error
      ? `- ${idToCopy(d.id)}: cannot be read (${d.error})`
      : `- ${idToCopy(d.id)}: ${show(d.name)}, ${plural(d.layers, 'layer')}, ${plural(d.shapes, 'shape')}, ${plural(d.connectors, 'connector')}${d.subDiagrams > 0 ? `, ${plural(d.subDiagrams, 'sub-diagram')}` : ''}, revision ${d.revision}`,
  )
  return `${plural(diagrams.length, 'diagram')}:\n${lines.join('\n')}\n${where}`
}

/** Which diagram a picture is of, as the sentence under it begins: the document by its id, or a diagram inside one of its shapes. */
export function pictureOfText(id: string, shown: Pick<DiagramChecked, 'diagram' | 'name' | 'inside'> | undefined): string {
  return shown?.diagram ? `${show(shown.name)}, the diagram inside ${shown.inside ? show(shown.inside) : 'a shape'} (${shown.diagram}) of ${showId(id)},` : showId(id)
}

/** What a picture of a run was asked to show: whose work, at which step or moment, and what else of the run. */
interface WorkAsked {
  scenario?: string
  time?: number
  beat?: number
  part?: string
  whatIf?: string
  lens?: string
  work?: string | number
}

/** How the sentence under a picture goes on where the picture shows work on the stage. */
export function workOfPictureText({ scenario, time, beat, part, whatIf, lens, work }: WorkAsked): string {
  const more = [part ? `its ${part}` : '', whatIf !== undefined && !isNone(whatIf) ? `the what-if ${show(whatIf)}` : '', lens ? `lens ${lens}` : '', work !== undefined ? `following ${typeof work === 'number' ? `piece of work ${work}` : work === 'first' ? 'lead' : work}` : ''].filter(Boolean)
  return `, with the work of ${scenario ? show(scenario) : 'the first scenario'} ${time !== undefined ? `${time} s in` : `at step ${beat ?? 1}`}${more.length > 0 ? ` (${more.join(', ')})` : ''}`
}

/** What the list of resources says of a diagram's outline. */
export function outlineDescription(diagram: Pick<DiagramInfo, 'name' | 'layers' | 'shapes' | 'connectors'>): string {
  return `The outline of ${show(diagram.name)}: ${plural(diagram.layers, 'layer')}, ${plural(diagram.shapes, 'shape')}, ${plural(diagram.connectors, 'connector')}.`
}

/**
 * A tool's text with the one line that names the properties the drawing keeps without knowing them (`keptSaid`):
 * said last, after an empty line, as the tools that change a drawing say it. The text alone where none is kept.
 */
export function withKept(text: string, answer: Parameters<typeof keptSaid>[0]): string {
  const kept = keptSaid(answer)
  return kept === undefined ? text : `${text}\n\n${kept}`
}

/** What the check says, and last how much of it can be cured, with what to send for that where the reader has the tool. `alone`: one diagram was asked for. */
export function checkedText(checked: CheckedDiagram, alone: boolean, offers: Offers = ALL_TOOLS): string {
  return [saidTo('tool', checked.text.trimEnd()), ...nextLine(nextOfCheck(checked, fixFor(checked, alone)), checked.id, offers)].join('\n')
}

/** The line about the diagrams that hold a copy of the one that was changed and are behind it now; none where there is none. */
export function copiesLines(answered: unknown): string[] {
  const copies = readCopies(answered)
  return copies === undefined ? [] : [copiesBehindSaid(copies, { door: 'mcp' })]
}

/** What an answer knows of a batch beside what the server said of it. */
export type BatchAsked = Pick<BatchTold, 'labels' | 'sent' | 'before' | 'lettersBefore'>

/**
 * What a batch of operations did: one line per operation with the id it made, or a large batch in short (`batchTold`),
 * then where the diagram stands. `labels[i]` names what operation i was about ("Orders"), for the tools that know.
 * A dry run says so first and last: its lines are what the operations would do, and nothing was changed.
 */
export function appliedText(applied: Pick<AppliedOps, 'id' | 'revision' | 'results' | 'warnings' | 'keptProperties' | 'keptPropertiesCount' | 'summary' | 'dryRun' | 'next' | 'copies'>, labels: ReadonlyArray<string | undefined> = [], offers: Offers = ALL_TOOLS, asked: BatchAsked = {}): string {
  const { results, warnings } = applied
  const said = labels.map((label) => (label ? show(label) : undefined))
  return batchTold({ results, warnings, ...asked, labels: said }, (lines, warned) => {
    const out = applied.dryRun
      ? ['Dry run: nothing was changed. This is what would happen:', ...lines, `${showId(applied.id)} is still at revision ${applied.revision}. Afterwards it would have: ${counts(applied.summary)}.`]
      : [...lines, `${showId(applied.id)} is now at revision ${applied.revision}: ${counts(applied.summary)}.`]
    if (!applied.dryRun && isToldInShort(results.length) && offers('get_diagram')) out.push('Each shape and connector by its id: get_diagram, a long answer for a large drawing.')
    if (warned.length > 0) out.push('', ...warned)
    const copies = copiesLines(applied.copies)
    if (copies.length > 0) out.push('', ...copies)
    // The properties the drawing keeps without knowing them, by name: no warning, and said last.
    const kept = keptSaid(applied)
    if (kept !== undefined) out.push('', kept)
    const next = applied.dryRun ? [] : nextLine(readNext(applied.next), applied.id, offers)
    if (next.length > 0) out.push('', ...next)
    return out.join('\n')
  })
}

/** The line that says what the earlier drawing told and the new one does not, from the answer to a replace; none where nothing is missing. */
export function goneLines(answered: unknown): string[] {
  const gone = readGone(answered)
  return gone === undefined ? [] : [goneSaid(gone)]
}

/** What a dry run of a new diagram says: what it would hold, what each of `results` would do, and every warning. */
export function triedText({ id, name, summary, warnings, taken, before, gone: sent, changed }: CreatedDiagram, results: AppliedOps['results'], asked: BatchAsked = {}): string {
  const gone = readGone(sent)
  const would =
    before === undefined
      ? `Dry run: nothing was made. It would hold ${counts(summary)}. Its id would be ${showId(id)}${taken === undefined ? '' : `, since ${showId(taken)} is taken`}.`
      : changed === false
        ? `Dry run: ${showId(id)} is this drawing already, so nothing would be written.`
        : `Dry run: nothing was replaced. ${showId(id)} (${show(name)}) would hold ${counts(summary)} (now: ${show(before.name)}, ${counts(before)}).${gone ? ` ${goneClause(gone, 'it', 'the new one')}.` : ''}`
  return batchTold({ results, warnings, ...asked }, (lines, warned) => [would, ...lines, ...(warned.length > 0 ? ['', ...warned] : [])].join('\n'))
}

function conceptLine(concept: ConceptInfo): string {
  // One of AWS's ends "(AWS, {category})", and says its name where nobody has written what it is for yet.
  return `- ${concept.id} (${[drawnAs(concept), noSign(concept)].filter(Boolean).join(', ')}, ${concept.size.width}x${concept.size.depth}, ${concept.fill}): ${conceptAbout(concept)}`
}

/**
 * The one line an overview says of AWS's set, which is not listed unasked: an agent reads the overview before
 * every drawing, and the set is larger than the whole catalogue. The count is read from the list.
 */
export function awsSetLine(set: Pick<AwsSet, 'concepts' | 'categories'>): string {
  return `AWS: ${set.concepts} concepts in ${set.categories} categories, drawn with AWS's own icons (ids begin aws-; AWS Bedrock is bedrock). Ask with group "AWS" for the ids by category, with a category such as "Artificial Intelligence" for what each is, or with "search".`
}

/** The one line an overview says of AWS CloudFormation's resource types, which no answer lists unasked. */
export function cfnTypesLine(count: number): string {
  return `AWS CloudFormation: ${count.toLocaleString('en-US')} resource types are concepts too, each by AWS's own name of it ("AWS::S3::Bucket"). Ask with "search" and a service as AWS writes it, such as "AWS::S3", for its types.`
}

/** The shape themes, and which one the sizes listed are for. */
export function themeText(catalogue: Pick<Catalogue, 'theme' | 'themes'>, of?: string): string {
  return [
    `Shape theme: ${catalogue.theme}${of ? ` (the theme of ${showId(of)})` : ' (the one new diagrams start with)'}. Concepts are drawn, and sized above, as this theme draws them: "picture" means an artwork shape with its name underneath.`,
    `Themes (change with the operation { "op": "setSettings", "shapeTheme": … }; it restyles every concept shape, nothing else): ${catalogue.themes.map((theme) => `${theme.id} (${theme.name}${drawsByHand(theme.id) ? `; ${BY_HAND_IN_A_LIST}` : ''})`).join(', ')}.`,
  ].join('\n')
}

export interface CatalogueView {
  kinds: Catalogue['kinds']
  /** Concepts of the catalogue, and of AWS's set where that was asked for or searched (those say their `category`). */
  concepts: ConceptInfo[]
  groups: string[]
  /** AWS's categories the AWS concepts shown are shelved in, in AWS's order. */
  categories?: string[]
  /** Set where the answer speaks of AWS's set as a whole: named in one line, or (`listed`) its ids by category. */
  awsSet?: AwsSet
  /** Set where nothing was asked for: how many resource types of AWS CloudFormation are concepts, said in one line. */
  resourceTypes?: number
  /** Set where a search named more resource types than the answer lists: how many more. */
  moreTypes?: number
  /** Set where a search named more of AWS's resource icons than the answer lists: how many more. */
  moreResources?: number
  /** One line per concept with its shape and what it is; otherwise sections list ids only. */
  details: boolean
  /** The words searched for, when the concepts are search results (ranked, not sectioned). */
  search?: string
}

/** The catalogue for a model: kinds with their sizes, concepts by section; AWS's set in one line unless it is asked for. */
export function catalogueText(view: CatalogueView): string {
  const blocks: string[] = []
  if (view.kinds.length > 0) {
    blocks.push(
      [
        'Shape kinds (the "kind" of a shape; width x depth x height):',
        ...view.kinds.map((kind) => `- ${kind.kind} ${kind.size.width}x${kind.size.depth}x${kind.size.height}: ${kind.hint}`),
      ].join('\n'),
    )
  }
  const named = view.awsSet && !view.awsSet.listed ? awsSetLine(view.awsSet) : undefined
  if (view.concepts.length > 0) {
    const own = view.concepts.filter((concept) => !isAwsConcept(concept))
    const ofAws = view.concepts.filter(isAwsConcept)
    const categories = view.categories ?? []
    if (view.search) {
      blocks.push([`${searchedSays(view.search, view.concepts)} (the "concept" of a shape):`, ...view.concepts.map(conceptLine), ...noSignMeans(view.concepts)].join('\n'))
    } else if (view.awsSet?.listed) {
      // The whole of AWS's set: its ids, one line a category. A category says what each one is.
      blocks.push(
        [
          `AWS: ${view.awsSet.concepts} concepts in ${view.awsSet.categories} categories (the "concept" of a shape), each drawn with AWS's own icon.`,
          'Ask again with a category as "group", or with "search", to see what each one is.',
          ...categories.map((category) => `- ${category}: ${ofAws.filter((concept) => concept.category === category).map((concept) => concept.id).join(', ')}`),
        ].join('\n'),
      )
    } else if (view.details) {
      const sections = [
        ...view.groups.map((group) => [`${group}:`, ...own.filter((concept) => concept.group === group).map(conceptLine)].join('\n')),
        ...categories.map((category) => [`${category}:`, ...ofAws.filter((concept) => concept.category === category).map(conceptLine)].join('\n')),
      ]
      blocks.push([...sections, ...noSignMeans(view.concepts)].join('\n\n'))
    } else {
      blocks.push(
        [
          'Concepts by section (the "concept" of a shape: a ready-made shape with a colour, a size and a label).',
          'Ask again with "group" or "search" to see what each one is.',
          ZONE_MARK_MEANS,
          ...view.groups.map((group) => `- ${group}: ${own.filter((concept) => concept.group === group).map(idInOverview).join(', ')}`),
        ].join('\n'),
      )
    }
  }
  if (blocks.length === 0) return 'Nothing in the catalogue matches any of those words. Try other words, a "group", or call get_catalogue with no arguments for the overview.'
  if (named) blocks.push(named)
  if (view.resourceTypes !== undefined) blocks.push(cfnTypesLine(view.resourceTypes))
  if (view.moreTypes !== undefined) blocks.push(moreCfnTypes(view.moreTypes))
  if (view.moreResources !== undefined) blocks.push(moreAwsResources(view.moreResources))
  return blocks.join('\n\n')
}

/** Said in place of the packs of the workspace where the server did not hand them. */
const YOURS_NOT_READ = 'The packs installed in this workspace could not be read.'

/** The packs that come with the app, for a model: a line a folder, the packs of shapes and then the icon sets. Then the packs of the workspace, where it has one. */
export function packsText({ packs, sets, yours, yoursNotRead }: PacksListed): string {
  return [
    'Packs of shapes, each by its folder. Ask again with a folder as "pack" to see what the pack is, when to use it and what each of its shapes means:',
    ...packs.map((pack) => `- ${pack.id}: ${pack.name}, ${plural(pack.shapes, 'shape')}. ${pack.about}`),
    '',
    'Icon sets, each by its folder, which is also its "shapeTheme". Ask again with a folder as "pack" to see what the set looks like and what it draws:',
    ...sets.map((set) => `- ${set.id}: ${set.name}. ${set.about}`),
    ...(yours ? ['', yourPacksSaid(yours.packs, 'Ask again with the id of one, the first word in quotation marks of its line, as "pack" to read its page.', appPackAsked)] : []),
    ...(yoursNotRead ? ['', YOURS_NOT_READ] : []),
  ].join('\n')
}

/** One pack, for a model: of a pack that comes with the app, what the tools take, by their own names, and no command of a terminal or file of the repository; of an installed pack, its page. */
export function packText(found: PackFound): string {
  if ('yours' in found) return installedText(found)
  if ('pack' in found) return packForTools(found.pack, 'To add one of these shapes, give its id (the word in backticks) as the "concept" of a shape in add_shapes.')
  return setForTools(found.set, {
    check: 'call check_diagram',
    switchTo: `apply_ops with the operation { "op": "setSettings", "shapeTheme": "${found.set.id}" }`,
    packs: 'ask again with "packs" for the list',
  })
}

export function colourText(catalogue: Catalogue): string {
  const names = (list: Catalogue['colors']): string => list.map((colour) => colour.id).join(', ')
  return [
    'Colours (or any #rrggbb):',
    `- fills: ${names(catalogue.colors)}`,
    `- lines, outlines and text: ${names(catalogue.lineColors)}, auto`,
    `- backgrounds: ${names(catalogue.backgrounds)}`,
  ].join('\n')
}

/** The patterns as a list: each as the command line prints it, with its questions and its parts, then the line that says how one is made. */
export function patternsText(patterns: readonly Pattern[], partsOf: (pattern: Pattern) => readonly Part[], closing: string): string {
  return [...patterns.flatMap((pattern) => patternLines(pattern, partsOf(pattern))), '', closing].join('\n')
}
