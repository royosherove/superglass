import { SHIPPED_PACKS } from './defaults'
import { makerSetOf } from './productShapes'
import type { MakerSet } from './productShapes'

/**
 * The packs that came to the app after its first catalogue, by their folders, in the order they came. A pack that is new is named last. The shapes of
 * the first catalogue came together: none of them is older than another.
 */
export const CAME_LATER: readonly string[] = ['c4', 'abstract', 'open-factory', 'cloud', 'cloudflare', 'azure', 'gcp', 'network', 'programs', 'data-platforms', 'threat', 'incident', 'data-parts', 'identity-parts', 'text-blocks', 'everyday', 'business-apps']

/**
 * The first pack that takes no half-typed word from an older shape in the Library. The packs before it keep the beginnings that they took: the rows of
 * each name them.
 */
const WHOLE_WORDS_SINCE = 'data-platforms'

/**
 * The first pack that leaves an everyday word with the older shape that has it, where a shape of the pack only holds the word in a longer name. The
 * packs before it keep the words that they took: the rows of each name them.
 */
const EVERYDAY_WORDS_STAY_SINCE = 'threat'

/**
 * The first pack whose shapes a search of the catalogue lists under the shapes that bear a typed word themselves, where they hold the word only in the
 * letters of the id of their pack. The packs before it keep the typings that they took: the rows of each name them.
 */
const PACK_LETTERS_COUNT_LEAST_SINCE = 'text-blocks'

/**
 * The first set of a cloud maker's pack whose shapes stand, in a search of the catalogue, under what the typed words found before they came: for each
 * such pack the first shape of that set, as the table of sets names it (`MAKER_SETS` of src/model/productShapes.ts). The sets before it, and every
 * set of a pack that has no word here, keep the typings that they took: the rows of each name them.
 */
export const OLDER_LEAD_SINCE: readonly string[] = ['azure-virtual-machines', 'gcp-app-engine']

/** Whether the shapes that came at this place (`arrivalOf`) came with this pack or with a pack after it. */
const cameSince = (arrival: number, pack: string): boolean => arrival > CAME_LATER.indexOf(pack)

/**
 * When a shape that a pack of the app brings came: 0 with the first catalogue, else the place of its pack among those that came later, from 1.
 * Nothing for any other shape: a service of AWS, a shape of a copied pack.
 */
export function arrivalOf(shape: string): number | undefined {
  const pack = SHIPPED_PACKS.find((taken) => taken.shapes.some((said) => said.id === shape))
  return pack && CAME_LATER.indexOf(pack.id) + 1
}

/** Whether the shapes that came at this place (`arrivalOf`) lead in the Library only for a word typed whole: those of `WHOLE_WORDS_SINCE` and of the packs after it. */
export function leadsOnlyTypedWhole(arrival: number): boolean {
  return cameSince(arrival, WHOLE_WORDS_SINCE)
}

/**
 * Whether the shapes that came at this place (`arrivalOf`) leave a typed word with a shape that came before them and has it among its everyday words,
 * where they hold it only as one word of a longer name: those of `EVERYDAY_WORDS_STAY_SINCE` and of the packs after it.
 */
export function leavesEverydayWords(arrival: number): boolean {
  return cameSince(arrival, EVERYDAY_WORDS_STAY_SINCE)
}

/**
 * Whether the shapes that came at this place (`arrivalOf`) count a typed word least in a search of the catalogue where only the letters of the id of
 * their pack hold it: those of `PACK_LETTERS_COUNT_LEAST_SINCE` and of the packs after it.
 */
export function packLettersCountLeast(arrival: number): boolean {
  return cameSince(arrival, PACK_LETTERS_COUNT_LEAST_SINCE)
}

/**
 * Whether a shape came with a set that one of these shapes is of, or with a later set of the same pack.
 * @param setOf the pack and the set of a shape of a maker's pack, and nothing for any other id
 */
export function cameSinceASet(shape: string, since: readonly string[], setOf: (shape: string) => MakerSet | undefined): boolean {
  const came = setOf(shape)
  return came !== undefined && since.map(setOf).some((first) => first?.pack === came.pack && first.set <= came.set)
}

/**
 * Whether a shape of a cloud maker's pack stands, in a search of the catalogue, under what the typed words found before it came: a shape of a set
 * that `OLDER_LEAD_SINCE` names and of the sets of that pack after it.
 */
export function olderLeadInSearch(shape: string): boolean {
  return cameSinceASet(shape, OLDER_LEAD_SINCE, makerSetOf)
}

/**
 * The shapes that lead only where what was typed is their whole name or their whole label, in the order in which they came. Such a shape came where
 * the words of its label already found a neighbour ("Secret Manager" beside the Secrets Manager of AWS), or its label holds the short word of a
 * service of AWS ("Cloud KMS" beside KMS), or its name is made of everyday words that older shapes are found by ("Security Command Center"), or
 * its label ends in the name of a general shape ("Cloud Monitoring" beside Monitoring), or the last word of its label begins with a word that
 * older shapes are named by ("Cloud Logging" beside Audit log and Log file), or the first word of its label names an older shape and its second
 * is an everyday word that older shapes are found by ("Gemini platform" beside Gemini CLI and Claude Platform), or its label ends in a short
 * word that a service of AWS is found by ("Cloud VPC" beside VPC, "Cloud IAM" beside IAM, "Cloud NAT" beside NAT Gateway), or its label is
 * two everyday words that older shapes are found by ("Data Factory" beside Data file and Factory engineer), or its name begins as the name of a
 * service of AWS does and its hint is made of words that older shapes are found by ("Snowflake" beside AWS Snowball and Edelbyte):
 * whatever else is typed, the Library and the search of the catalogue pass it over as the first where another shape holds every typed word. Where
 * every shape that holds the typed words is one of these, the one that came first leads (`cameFirstTypedOut`). One more such shape joins by its
 * id, after the others.
 */
const LEADS_ONLY_TYPED_OUT: readonly string[] = ['gcp-secret-manager', 'gcp-cloud-kms', 'gcp-security-command-center', 'gcp-cloud-monitoring', 'gcp-cloud-logging', 'gcp-vertex-ai', 'gcp-virtual-private-cloud', 'gcp-identity-and-access-management', 'gcp-cloud-nat', 'azure-data-factory', 'snowflake']

/** Whether a shape leads only where what was typed is its whole name or its whole label (`LEADS_ONLY_TYPED_OUT`). */
export function leadsOnlyTypedOut(shape: string): boolean {
  return LEADS_ONLY_TYPED_OUT.includes(shape)
}

/** Of these shapes, the one that came first among those that lead only for their whole name or label (`LEADS_ONLY_TYPED_OUT`), if any is one. */
export function cameFirstTypedOut(shapes: readonly string[]): string | undefined {
  return LEADS_ONLY_TYPED_OUT.find((shape) => shapes.includes(shape))
}

/**
 * A pack whose first set of shapes ends at one shape: every shape that stands after that one, in the order of the pack, came to the pack later. A
 * pack that names no such shape has no first set: every shape of it is held so.
 */
export interface FirstSet {
  /** The folder of the pack. Where it is one word, it is the word of the pack too: typed whole, it asks for the pack, and no shape of the pack stands back. */
  pack: string
  /** The last shape of the first set. */
  ends?: string
}

/**
 * The packs that keep growing, each with the last shape of its first set. A shape that stands after that one in the order of its pack leads only
 * where what was typed is its whole name or its whole label, or says the folder of the pack as a word; whatever else is typed, the Library, the
 * list of commands and the search of the catalogue lead with what they led with before the shape came, and list the shape lower. A shape that is
 * added to such a pack tomorrow is held with no line more. The shapes of the first set keep the typings that they took: the rows of each name them. The pack Business apps has no first
 * set: its hints say what a company does in words that older shapes are found by, such as "customers", "business" and "companies".
 */
export const FIRST_SETS: readonly FirstSet[] = [{ pack: 'abstract', ends: 'abstract-gate-production-action' }, { pack: 'business-apps' }]

/** The shapes of a pack as a rule reads them: its folder and the ids of its shapes in the order of the pack. */
type PackOfShapes = Readonly<{ id: string; shapes: ReadonlyArray<Readonly<{ id: string }>> }>

/**
 * The shapes that stand after the first set of their pack, each with the folder of its pack, in the order of `sets` and then of each pack. A
 * folder that is no pack and a first set that ends at no shape of its pack hold nothing.
 */
export function pastFirstSets(packs: readonly PackOfShapes[], sets: readonly FirstSet[]): ReadonlyMap<string, string> {
  const past = new Map<string, string>()
  for (const { pack, ends } of sets) {
    const shapes = packs.find((taken) => taken.id === pack)?.shapes ?? []
    const end = shapes.findIndex((shape) => shape.id === ends)
    if (end >= 0 || ends === undefined) for (const shape of shapes.slice(end + 1)) past.set(shape.id, pack)
  }
  return past
}

let pastOfTheApp: ReadonlyMap<string, string> | undefined

/** The shapes of the app that stand after the first set of their pack (`FIRST_SETS`), each with the folder of its pack, in the order of the pack. */
export function shapesPastFirstSets(): ReadonlyMap<string, string> {
  pastOfTheApp ??= pastFirstSets(SHIPPED_PACKS, FIRST_SETS)
  return pastOfTheApp
}

/** Whether a shape leads only where it is named: one that leads only typed out (`leadsOnlyTypedOut`) or one past the first set of its pack (`FIRST_SETS`). */
export function leadsOnlyNamed(shape: string): boolean {
  return leadsOnlyTypedOut(shape) || shapesPastFirstSets().has(shape)
}

/**
 * Whether a shape stands back for what was typed, as far as the words say: it leads only where it is named (`leadsOnlyNamed`) and no typed word is
 * the folder of its pack. Whether what was typed is its whole name or label is the caller's to say: each place reads names its own way.
 * @param typed the words that were typed, in small letters
 */
export function standsBackFor(shape: string, typed: Iterable<string>): boolean {
  if (leadsOnlyTypedOut(shape)) return true
  const pack = shapesPastFirstSets().get(shape)
  return pack !== undefined && ![...typed].includes(pack)
}

/** Of these shapes, the one that came first among those that lead only where they are named: the eldest typed out (`cameFirstTypedOut`), else the earliest in the order of its pack. */
export function cameFirstNamed(shapes: readonly string[]): string | undefined {
  return cameFirstTypedOut(shapes) ?? [...shapesPastFirstSets().keys()].find((shape) => shapes.includes(shape))
}

/** What was written where a refusal makes its offers, as the refusal reads it. */
export interface WrittenToOffer<Shape> {
  /** The written words, in small letters: the folder of a pack among them asks for the pack, and no shape of that pack stands back. */
  words: readonly string[]
  /** Whether what was written is the whole name of this shape, as the refusal reads names: a shape that is named stands back for nothing. */
  names: (shape: Shape) => boolean
}

/**
 * What a refusal offers for a text that names no shape: the ids that `offers` finds among these shapes. Where one of them stands past the first
 * set of its pack (`FIRST_SETS`) and is neither named whole nor asked for by the word of its pack, it is what `offers` finds among the shapes
 * without those that stand so, unless that is nothing: a shape that comes to a growing pack turns no list of offers that stood before it, and is
 * offered where nothing else is. A text that finds no such shape is asked once.
 * @param offers the ids of the shapes that are offered among those that it is handed, in its own order
 * @param past the shapes that stand past the first set of their pack: those of the app, unless a row lays its own
 */
export function offeredLateShapesLast<Shape extends Readonly<{ id: string }>>(
  shapes: readonly Shape[],
  offers: (among: readonly Shape[]) => readonly string[],
  written: WrittenToOffer<Shape>,
  past: ReadonlyMap<string, string> = shapesPastFirstSets(),
): readonly string[] {
  const standsBack = (shape: Shape): boolean => {
    const pack = past.get(shape.id)
    return pack !== undefined && !written.words.includes(pack) && !written.names(shape)
  }
  const late = new Set(shapes.filter(standsBack).map((shape) => shape.id))
  const found = offers(shapes)
  if (!found.some((id) => late.has(id))) return found
  const before = offers(shapes.filter((shape) => !late.has(shape.id)))
  return before.length > 0 ? before : found
}
