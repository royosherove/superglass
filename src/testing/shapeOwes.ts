import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { framedTile } from '../art/frames'
import { drawableConcepts, frameOf, GRAMMAR_DEFAULTS, makeSet, signNodes, signOf } from '../art/grammar'
import type { IconGrammar } from '../art/grammar'
import { fold } from '../commands/fuzzy'
import { glyphIds, hasGlyph } from '../glyphs'
import GLYPH_NAMES from '../glyphs/names.json'
import { AWS_CATEGORY_TABLE } from '../model/aws'
import { cloudMakers } from '../model/cloudMakers'
import { AWS_CONCEPTS, CONCEPT_GROUPS, CONCEPTS, conceptById, KINDS, runsLike, SHIPPED_PACKS } from '../model/defaults'
import type { ConceptGroup, ConceptSpec } from '../model/defaults'
import type { ShapeKind } from '../model/types'
import type { ShapeLists, ShapeSaid } from '../packs/shape'
import { shippedPacks } from '../packs/shipped'
import type { PackFound, PackTaken } from '../packs/take'
import { FACTORY_SECTIONS } from '../samples/factoryPack'
import { sourcesOf } from './imports'
import { askedOf, called } from './shapeAsked'
import type { Asks } from './shapeAsked'
import { KEPT_IDS } from './shapeDrafts'
import type { Draft } from './shapeDrafts'
import { movedLines, typingsFor, typingsShared } from './shapeMoves'

/**
 * What a new shape owes, said from its file alone, before any table is laid: one line a finding, each under
 * the word of its rule (file, sign, name, twin, made, hand). The file goes through the loader of a pack, so
 * what the reader takes, leaves or refuses is said in the sentences of the pack check; the test that asks calls
 * the loader, because of the sources the model alone names the road of the packs that come with the app.
 * Everything else is asked
 * of the catalogue as it stands WITHOUT the draft: whoever asks leaves the drafts out of the folders that the
 * model reads (./shapeDrafts), so a draft that lies in its folder and one that a test lays in memory owe the
 * same lines. Which typing the shape moves is asked of a second catalogue, loaded with the draft laid in, where
 * whoever asks hands one (./shapeMoves). Nothing is written.
 *
 * It does not say whether a sign says its service: a person looks at the picture.
 */

type Shape = ShapeSaid<ShapeKind, ConceptGroup>

/** The folder that holds src: the sources and the files that a line names are read from it. */
const ROOT = fileURLToPath(new URL('../..', import.meta.url))

/** The files that a new shape turns beside its own: what a command writes, and what a hand types. */
export const TURNED = {
  kept: [KEPT_IDS, 'src/model/kept/shape-names.txt', 'src/model/kept/shape-rows.txt', 'src/model/kept/shape-runs.txt'],
  /** The kept texts of the example "Shape pack", which shows every shape of a family of the factory. */
  examples: ['src/samples/loopsAsTheyWere.txt', 'src/samples/textOnShapesAsItWas.txt', 'src/export/examplesAsTheyWere.txt', 'src/export/glb.examples.txt', 'src/api/document/examplesAsTheyWere.txt'],
  /** What that example may show and no more, typed by hand: each file with the row of the example. */
  allowances: [
    { file: 'e2e/examples-read.spec.ts', row: 'Shape pack' },
    { file: 'src/model/saysWorkCensus.test.ts', row: 'factory-pack' },
  ],
  /** The page that says, twice, how many shapes a set can draw: a command writes the count. */
  counted: 'docs/extensions.md',
  /**
   * Where every shape of a pack of a cloud maker needs a row or a count typed by hand. Its sign and what it
   * wears are read from its own file, so no file of the art stands here; neither does a test that counts the
   * shapes of a pack from its folder. The command names this list, the file of `LABELS_LISTED` for a shape of
   * its packs, the file of `BAR_LISTED` for a shape of its families, `walks` and `newest`; the sentences under
   * the steps of builtin/README.md are held to the five.
   */
  cloud: ['src/testing/makerPacks.ts'],
  /** Where such a shape types only when it begins a new set of its pack or takes a typing from an earlier shape. */
  walks: 'src/commands/palette/makerPacksWalks.ts',
  /**
   * Where the newest shapes of the packs of the cloud makers typed rows of their own, each file with what it
   * holds of such a shape. No row of them is asked of every shape. The command names a file for a draft only
   * where the file names a shape of the pack of the draft.
   */
  newest: [
    { file: 'src/api/olderLeads.test.ts', holds: 'what the search of the catalogue listed first before the shape came' },
    { file: 'src/ui/rail/aws.test.ts', holds: 'what the Library found first before the shape came' },
    { file: 'src/api/conceptNamed.offers.test.ts', holds: 'that its whole name in an operation is taken as the shape' },
    { file: 'src/model/makerPacks.test.ts', holds: 'that a drawing written with its id opens' },
    { file: 'src/drawio/azureServiceNames.test.ts', holds: 'that an icon of draw.io opens as the shape' },
    { file: 'src/drawio/gcpServiceNames.test.ts', holds: 'that an icon of draw.io opens as the shape' },
    { file: 'src/model/arrivals.ts', holds: 'its id, only for a shape that is to lead only where its whole name or its whole label is typed: a ruling of a person' },
  ],
  /** Where a sign of the app's own is drawn. */
  drawn: 'src/glyphs/custom.ts',
} as const

/** What the name of a sign of the app's own begins with. */
const OWN_SIGN = 'custom:'
/** The packs whose shapes have rows in the file of the labels that a search lists: the word that the id of such a shape begins with. */
export const LABELS_LISTED = { file: 'src/api/makerLabelsListed.test.ts', packs: ['azure', 'gcp'] } as const
/**
 * The families of the left bar whose shapes the test of the bar lists by their ids, each with its count in the
 * sentence of its tooltip. The other families of the bar have no list there.
 */
export const BAR_LISTED = { file: 'src/ui/rail/families.test.ts', families: ['Workflows', 'Access and safety'] } as const satisfies { file: string; families: readonly ConceptGroup[] }
/** What marks, in a list of signs that no shape wears, the one that the draft wears. */
const OF_THE_DRAFT = ' (the sign of this draft)'

/** How many services of AWS one line names before it counts the rest. */
const NAMED_MOST = 8
/** The longest word that is taken for a twin. */
const TWIN_MOST = 80

/** A grammar with one frame for every family: there two shapes are told apart by their signs alone. */
const ONE_FRAME: IconGrammar = { paper: '#ffffff', ink: '#000000', pen: GRAMMAR_DEFAULTS.pen, dash: GRAMMAR_DEFAULTS.dash, corner: GRAMMAR_DEFAULTS.corner, frames: {}, sign: GRAMMAR_DEFAULTS.sign }
const drawnByOneFrame = makeSet(ONE_FRAME)

/** What the loader of a pack is handed for one draft: the small file of its pack with the one shape file, and the lists of the model. */
export interface Handed {
  found: PackFound
  lists: ShapeLists<ShapeKind, ConceptGroup>
}

/**
 * What the loader is handed for the draft alone; undefined where builtin/ holds no pack of that folder. The
 * lists are those that the model hands the reader of a pack that comes with the app (`SHAPE_LISTS` of
 * ../model/defaults, which keeps them to itself).
 */
export function handedFor(draft: Draft): Handed | undefined {
  const pack = shippedPacks().find((found) => found.id === draft.pack)
  if (pack === undefined) return undefined
  const shapes = SHIPPED_PACKS.flatMap((taken) => taken.shapes)
  return {
    found: { id: draft.pack, manifest: pack.manifest, shapes: [{ id: draft.id, text: draft.text }] },
    lists: { kinds: Object.keys(KINDS) as ShapeKind[], groups: CONCEPT_GROUPS, hasGlyph, shipped: (id) => shapes.find((shape) => shape.id === id), awsCategories: AWS_CATEGORY_TABLE.map(([name]) => name), plain: true },
  }
}

/** The glyph that the text of a file names, where it names one as a word. */
function glyphNamed(text: string): string | undefined {
  const said: unknown = JSON.parse(text)
  const glyph = typeof said === 'object' && said !== null && 'glyph' in said ? said.glyph : undefined
  return typeof glyph === 'string' ? glyph : undefined
}

/** Whether a shape wears a sign: as the glyph of its file, which its tile shows, or as the sign that a set made from a grammar draws. */
const wears = (shape: ConceptSpec, sign: string): boolean => shape.glyph === sign || signOf(shape) === sign

/** The glyphs that a source of the app names between quotation marks, the folder of the drawings left out: read once. */
let namedInSources: ReadonlySet<string> | undefined
function drawnElsewhere(glyph: string): boolean {
  if (namedInSources === undefined) {
    const text = sourcesOf('src')
      .filter((file) => !file.startsWith('src/glyphs/'))
      .map((file) => readFileSync(`${ROOT}${file}`, 'utf8'))
      .join('\n')
    namedInSources = new Set(glyphIds().filter((name) => text.includes(`'${name}'`) || text.includes(`"${name}"`)))
  }
  return namedInSources.has(glyph)
}

/** How many bars a set made from a grammar draws under the sign of the draft: the shapes before it that carry its sign in its frame. */
function barsOf(shape: Shape, order: number, sign: string): number {
  const placeOf = (id: string): number => SHIPPED_PACKS.find((pack) => pack.orders.has(id))?.orders.get(id) ?? Infinity
  const before = (other: ConceptSpec): boolean => (placeOf(other.id) === order ? other.id < shape.id : placeOf(other.id) < order)
  return drawableConcepts().filter((other) => signOf(other) === sign && frameOf(ONE_FRAME, other) === frameOf(ONE_FRAME, shape) && before(other)).length
}

/** The shapes that a set made from a grammar draws as the very picture of the draft: drawings are compared, not the names of signs. */
function onePictureWith(shape: Shape, order: number, sign: string): ConceptSpec[] {
  const drawing = signNodes(sign)
  if (drawing === null || shape.kind === 'zone' || shape.plain) return []
  const picture = framedTile({ frame: frameOf(ONE_FRAME, shape), paper: ONE_FRAME.paper, ink: ONE_FRAME.ink, pen: ONE_FRAME.pen, dash: ONE_FRAME.dash, corner: ONE_FRAME.corner, bars: barsOf(shape, order, sign) }, drawing)
  return drawableConcepts().filter((other) => drawnByOneFrame(other.id) === picture)
}

/** Who wears the sign of the draft, by the rule that each wearer breaks or keeps, and who is drawn as the same picture. */
function wornLines(shape: Shape, order: number, sign: string): string[] {
  const makers = new Set(cloudMakers().flatMap((pack) => pack.shapes.map((one) => one.id)))
  const wearers = CONCEPTS.filter((other) => wears(other, sign))
  const ofMakers = wearers.filter((other) => makers.has(other.id))
  const ofFamily = wearers.filter((other) => !makers.has(other.id) && other.group === shape.group)
  const elsewhere = wearers.filter((other) => !makers.has(other.id) && other.group !== shape.group)
  const lines: string[] = []
  if (ofMakers.length > 0) lines.push(`"${sign}" is worn by ${ofMakers.map(called).join(', ')}, of a pack of a cloud maker: no two of their shapes wear one sign.`)
  if (ofFamily.length > 0) lines.push(`"${sign}" is worn by ${ofFamily.map(called).join(', ')}, of its family ${shape.group}.`)
  if (elsewhere.length > 0) lines.push(`"${sign}" is worn by ${elsewhere.map(called).join(', ')}, of another family.`)
  if (wearers.length === 0) lines.push(`"${sign}" is worn by no other shape.`)
  for (const other of onePictureWith(shape, order, sign)) {
    if (signOf(other) !== sign) lines.push(`DRAWN AS ONE PICTURE with ${called(other)}, whose sign is "${signOf(other)}": a set made from a grammar tells the two apart by nothing.`)
  }
  return lines
}

/**
 * The signs that no shape wears: those that are free, and those that the app draws elsewhere, as a mark or on a
 * control. The catalogue is asked without the draft, so the sign that the draft wears may stand among them: it
 * is marked as its own.
 */
function unwornLines(ofDraft: string | undefined): string[] {
  const worn = new Set(CONCEPTS.flatMap((other) => [other.glyph, signOf(other)]))
  const unworn = glyphIds().filter((glyph) => !worn.has(glyph))
  const listed = (signs: string[]): string => signs.map((glyph) => (glyph === ofDraft ? `${glyph}${OF_THE_DRAFT}` : glyph)).join(', ')
  const free = unworn.filter((glyph) => !drawnElsewhere(glyph))
  const elsewhere = unworn.filter(drawnElsewhere)
  return [
    free.length > 0 ? `no shape wears: ${listed(free)}.` : 'every sign that the app draws is worn, or drawn elsewhere.',
    ...(elsewhere.length > 0 ? [`no shape wears these either, and the app draws them elsewhere: ${listed(elsewhere)}.`] : []),
  ]
}

/** Why a sign that a file names has no drawing: it is one of the app's own, its name is known, or it is no name at all. */
function undrawn(named: string): string {
  if (named.startsWith(OWN_SIGN)) return `is a sign of the app's own that is not drawn yet: a sign whose name begins with ${OWN_SIGN} is drawn in ${TURNED.drawn}`
  return (GLYPH_NAMES as string[]).includes(named) ? 'has a name in src/glyphs/names.json and no drawing in src/glyphs/data.ts' : 'is no name of src/glyphs/names.json'
}

/** Whether the folder of a draft is a pack of a cloud maker. */
const ofACloudMaker = (draft: Draft): boolean => cloudMakers().some((pack) => pack.id === draft.pack)

/** Whether a file names, between quotation marks, the id of a shape of the pack of a draft. */
function namesAShapeOfThePack(file: string, draft: Draft): boolean {
  const text = readFileSync(`${ROOT}${file}`, 'utf8')
  return cloudMakers().filter((pack) => pack.id === draft.pack).flatMap((pack) => pack.shapes).some((shape) => text.includes(`'${shape.id}'`))
}

/** Whether the shapes of the pack of a draft have rows in the file of the labels that a search lists. */
const labelsListed = (draft: Draft): boolean => (LABELS_LISTED.packs as readonly string[]).includes(draft.pack)

/**
 * The sign: none named, a name with no drawing, who wears it, who is drawn as the same picture, and the signs
 * that no shape wears. Last, for a draft of a pack of a cloud maker whose file names no sign that the app
 * draws, what the file of such a shape names.
 */
function signLines(draft: Draft, shape: Shape, order: number): string[] {
  const lines: string[] = []
  const named = glyphNamed(draft.text)
  if (named !== undefined && !hasGlyph(named)) lines.push(`"${named}" ${undrawn(named)}.`)
  const sign = signOf(shape)
  if (sign !== undefined) lines.push(...wornLines(shape, order, sign))
  else if (named === undefined) lines.push('none named.')
  const ofItsOwn = ofACloudMaker(draft) && (named === undefined || !hasGlyph(named)) ? ['a shape of a pack of a cloud maker names in its own file a sign that the app draws and that no other shape of the three packs wears.'] : []
  return [...lines, ...unwornLines(sign), ...ofItsOwn].map((line) => `sign: ${line}`)
}

/** What a typing leads to today, by the Library and by the search of an agent. */
function leadsTo(typed: string): string {
  const { library, search } = askedOf(typed)
  if (library === undefined && search === undefined) return 'no shape'
  return `${library ? called(library) : 'no shape'} in the Library and to ${search ? called(search) : 'no shape'} in the search of an agent`
}

/** What the name and the label find today, as they are written, in small letters and in capitals: typings that find the same share a line. */
function nameLines(shape: Shape): string[] {
  const typings = [...new Set([shape.name, shape.label].flatMap((said) => [said, said.toLowerCase(), said.toUpperCase()]))]
  const byAnswer = new Map<string, string[]>()
  for (const typed of typings) {
    const answer = leadsTo(typed)
    byAnswer.set(answer, [...(byAnswer.get(answer) ?? []), `"${typed}"`])
  }
  return [...byAnswer].map(([answer, typed]) => `name: ${typed.join(', ')} ${typed.length > 1 ? 'lead' : 'leads'} today to ${answer}.`)
}

/** A name as it is compared: in small letters, without the word "Amazon" or "AWS" in front. */
const bare = (said: string): string => said.toLowerCase().replace(/^(amazon|aws) (?=\S)/, '')

/** The service of AWS that a word names: by its id, else by its name, its label or its short word, in any case, with "Amazon" or "AWS" in front or without. */
function awsCalled(word: string): ConceptSpec | undefined {
  return AWS_CONCEPTS.find((concept) => concept.id === word) ?? AWS_CONCEPTS.find((concept) => [concept.name, concept.label, concept.aws?.short].some((said) => said !== undefined && bare(said) === bare(word)))
}

/** Which services of AWS run as the shape does, and whether the twin that was given runs the same. */
function twinLines(shape: Shape, twin: string): string[] {
  const runsAs = shape.like ?? shape.id
  const alike = AWS_CONCEPTS.filter((concept) => runsLike(concept.id) === runsAs)
  const more = alike.length > NAMED_MOST ? ` and ${alike.length - NAMED_MOST} more` : ''
  const lines = [
    alike.length === 0
      ? `no service of AWS runs as ${runsAs}.`
      : `${alike.length} ${alike.length === 1 ? 'service of AWS runs' : 'services of AWS run'} as ${runsAs}: ${alike.slice(0, NAMED_MOST).map((concept) => concept.id).join(', ')}${more}.`,
  ]
  const word = twin.replace(/\s+/g, ' ').trim().slice(0, TWIN_MOST)
  const given = awsCalled(word)
  if (word === '') lines.push('none given: with SHAPE_TWIN set to the id or the name of a service of AWS, the command says whether it runs the same.')
  else if (given === undefined) lines.push(`no service of AWS has the id or the name ${JSON.stringify(word)}.`)
  else if (runsLike(given.id) === runsAs) lines.push(`${called(given)} runs as ${runsAs}, as this shape does.`)
  else lines.push(`${called(given)} runs as ${runsLike(given.id)} and this shape as ${runsAs}: NOT THE SAME.`)
  return lines.map((line) => `twin: ${line}`)
}

/**
 * The files in which a hand types for a shape of a pack of a cloud maker: those of every such shape, with the
 * file of the labels where the shapes of its pack have rows there; the test of the left bar where it lists the
 * shapes of its family; the file of the walks with when a shape types there; and last those in which the
 * newest shapes of the pack typed rows of their own. None for a shape of another pack.
 */
function cloudLines(draft: Draft, shape: Shape): string[] {
  if (!ofACloudMaker(draft)) return []
  const typed = [...TURNED.cloud, ...(labelsListed(draft) ? [LABELS_LISTED.file] : [])]
  const where = typed.length === 1 ? `in ${typed[0]}: find the newest shape of the pack there and do the same.` : `in each of ${typed.length} files: ${typed.join(', ')}: in each, find the newest shape of the pack and do the same.`
  const always = `hand: a shape of a pack of a cloud maker needs a row or a count typed ${where}`
  const walks = `hand: ${TURNED.walks} is typed in only where the shape begins a new set of its pack (its id, a line of LATER_SETS) or takes a typing from an earlier shape of a cloud pack (that typing, under the shape that led, in WITHIN_THE_PACK): the lines of the rule moves say which typings it takes.`
  const bar = (BAR_LISTED.families as readonly ConceptGroup[]).includes(shape.group) ? [`hand: its family ${shape.group} is one whose shapes ${BAR_LISTED.file} lists for the left bar: its id is typed in that list, and the count of the family in the sentence of its tooltip.`] : []
  const files = TURNED.newest.filter(({ file }) => namesAShapeOfThePack(file, draft)).map(({ file, holds }) => `${file} (${holds})`)
  return [always, ...bar, walks, `hand: the newest shapes of the pack typed rows in ${files.length} more files, and none of these rows is asked of every shape: ${files.join(', ')}: in each, see what the newest shape of the pack typed.`]
}

/** What a command makes and what a hand types, and whether the family of the shape is one of the factory. */
function turnedLines(draft: Draft, shape: Shape): string[] {
  const [ids, ...lists] = TURNED.kept
  const made = `made: a command writes builtin/${draft.pack}/README.md, builtin/README.md, the page of each icon set and the kept lists ${ids}, ${lists.map((path) => path.slice(path.lastIndexOf('/') + 1)).join(', ')}.`
  const sets = drawableConcepts().length
  const counted = shape.kind === 'zone' || shape.plain ? [] : [`made: a command writes in ${TURNED.counted} how many shapes a set can draw: ${sets} today, ${sets + 1} with this shape.`]
  if (!FACTORY_SECTIONS.includes(shape.group)) {
    return [made, `made: its family ${shape.group} is none of the factory: the example "Shape pack", its kept texts and the two typed allowances stay.`, ...counted, ...cloudLines(draft, shape)]
  }
  return [
    made,
    `made: its family ${shape.group} is one of the factory: the shape joins the example "Shape pack", and a command writes ${TURNED.examples.join(', ')}.`,
    ...counted,
    `hand: two allowances are typed, each only where the example "Shape pack" then shows more than its row allows (the test that fails says the number): ${TURNED.allowances.map(({ file, row }) => `the row "${row}" of ${file}`).join(' and ')}.`,
    ...cloudLines(draft, shape),
  ]
}

/** The two rows of the labels that a search lists, as it lists them with the draft laid in: the label typed whole, then behind the word of its pack. */
function listedLines(draft: Draft, shape: Shape, laid: Asks): string[] {
  if (!labelsListed(draft)) return []
  const rows = [fold(shape.label), `${draft.pack} ${fold(shape.label)}`].map((typed) => `[${[typed, ...laid.listedFor(typed)].map((word) => `'${word}'`).join(', ')}],`)
  return [`hand: the two rows of ${LABELS_LISTED.file}, as the search lists them with this shape laid: ${rows.join(' ')}`]
}

/**
 * Which typing the draft moves, and the rows of its label: the catalogue as it stands against the one with the
 * draft laid in. The draft is asked the typings of every other shape too, where it may answer them: a walk
 * types the names of more shapes than the new one.
 */
function movesLines(draft: Draft, shape: Shape, laid: Asks): string[] {
  const makers = new Set(cloudMakers().flatMap((pack) => pack.shapes.map((one) => one.id)))
  const asRow = ofACloudMaker(draft) ? ['moves: the draft is laid in as the table of the products reads it from its folder: at the place of its order in its pack, with no word of its own.'] : []
  const shared = typingsShared(shape, [...CONCEPTS, ...AWS_CONCEPTS].map((other) => other.name))
  return [...listedLines(draft, shape, laid), ...asRow, ...movedLines({ id: draft.id, typings: typingsFor(shape), shared, before: askedOf, now: laid.askedOf, ofAMaker: (id) => makers.has(id), clock: () => performance.now() })]
}

/**
 * What the draft owes, one line a finding. `taken` is what the loader of a pack took of what `handedFor` hands
 * for the draft; undefined where that is nothing. `twin` is the id or the name of the service of AWS that a
 * person takes for its twin, where they give one. `laid` is the catalogue loaded with the draft laid in
 * (./shapeAsked, read anew): with it the lines say which typing the shape moves.
 */
export function owes(draft: Draft, taken: PackTaken<ShapeKind, ConceptGroup> | undefined, twin = '', laid?: Asks): string[] {
  if (taken === undefined) return [`file: builtin/${draft.pack} holds no pack.`]
  if (conceptById(draft.id) !== undefined) return [`file: a shape of the id ${draft.id} is laid already: a draft is a file whose id ${KEPT_IDS} does not hold.`]
  const said = [...taken.faults, ...taken.left].map((sentence) => `file: ${sentence}`)
  const shape = taken.shapes.at(0)
  if (shape === undefined) return said
  const file = said.length > 0 ? said : [`file: shapes/${draft.id}.json is taken whole.`]
  const order = taken.orders.get(shape.id) ?? Infinity
  return [...file, ...signLines(draft, shape, order), ...nameLines(shape), ...twinLines(shape, twin), ...turnedLines(draft, shape), ...(laid ? movesLines(draft, shape, laid) : [])]
}
