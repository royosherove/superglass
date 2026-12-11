import { CLASSIC_THEME } from '../../art'
import { BASIC_KINDS, CONCEPT_GROUPS, CONCEPTS, KINDS } from '../../model/defaults'
import type { ConceptSpec } from '../../model/defaults'
import type { ShapeKind } from '../../model/types'
import { groupedEntries, hasArtwork, libraryEntries } from './library'
import type { LibraryEntry } from './library'
import type { PickLayout } from './pick'

/**
 * What the rail leads with: one button for every family of the software factory (agents, what they do, the
 * people, the channels…), then the basic shapes behind one button. Pure, so the rail only has to draw it.
 */

/** The general-purpose vocabularies. They are in the library, but they are not families of the factory. */
export const GENERAL_GROUPS: readonly string[] = ['Flow', 'Architecture']

export interface Family {
  /** The catalogue section the family is: 'Agents', 'CI/CD'… */
  group: string
  /** Its concepts, in catalogue order. Never empty. */
  concepts: ConceptSpec[]
}

/** The factory families that have concepts, in catalogue order. */
export function factoryFamilies(
  concepts: readonly ConceptSpec[] = CONCEPTS,
  order: readonly string[] = CONCEPT_GROUPS,
): Family[] {
  return order
    .filter((group) => !GENERAL_GROUPS.includes(group))
    .map((group) => ({ group, concepts: concepts.filter((concept) => concept.group === group) }))
    .filter((family) => family.concepts.length > 0)
}

/** The concept a family's button shows and arms: the one last used from it, or its first. */
export function signatureConcept(family: Family, lastUsedId?: string | null): ConceptSpec {
  return family.concepts.find((concept) => concept.id === lastUsedId) ?? family.concepts[0]
}

/** The family a concept belongs to, or null when it is not one of the factory's (or not a concept at all). */
export function familyOfConcept(
  conceptId: string | null | undefined,
  concepts: readonly ConceptSpec[] = CONCEPTS,
): string | null {
  const group = concepts.find((concept) => concept.id === conceptId)?.group
  return group && !GENERAL_GROUPS.includes(group) ? group : null
}

/** What the tooltip of a family's button says: the family, what a click does, and how to see the rest. */
export function familyTooltip(family: Family, shown: ConceptSpec): string {
  return `${family.group}. Click to add ${shown.name}. Hold, right-click or press Right for all ${family.concepts.length}`
}

/**
 * A family's concepts as the flyout shows them, drawn the way the shape theme `themeId` draws them. A pack whose
 * shapes say other categories than its name (Kiro, "C4 model") is one list all the same, under its own name.
 */
export function familyEntries(family: Family, themeId: string = CLASSIC_THEME): LibraryEntry[] {
  const ofItsName = family.concepts.every((concept) => concept.group === family.group)
  return ofItsName ? libraryEntries(family.concepts, [family.group], themeId) : groupedEntries([family], themeId)
}

/**
 * How every family's flyout is laid out in a shape theme: as picture tiles when the theme draws anything of
 * the catalogue with artwork (the library's own rule), one concept to a line with what it is for when it
 * draws nothing (the classic theme).
 *
 * The theme decides, not the family. A theme need not have a picture for every concept: a family it has
 * drawn nothing of yet is laid out like the others, as tiles that show each concept's basic shape, and
 * does not change its layout on the day its first picture arrives.
 */
export function familyLayout(themeId: string, concepts: readonly ConceptSpec[] = CONCEPTS): PickLayout {
  return hasArtwork(libraryEntries(concepts, CONCEPT_GROUPS, themeId)) ? 'grid' : 'list'
}

/* ------------------------------------------------------- a button's picture */

/** Side of the box a family's picture fills on its rail button, in px. (The button is 36.) */
export const RAIL_PICTURE = 26

/** The least a long, low picture stands on a rail button, in px, for as long as the button is wide enough. */
const PICTURE_SHORT_SIDE = 16

/** The longest a picture gets on a rail button, in px: across it, and from its top to its foot. */
const PICTURE_LONGEST = { across: 34, upright: 30 }

/**
 * Length of the longer side of an artwork's picture on a rail button, in px, for artwork `width` by `depth`.
 * A picture that is near square fills the 26px box. One that is long and low would be a thin strip there,
 * hard to tell from the one above it, so it takes more of the button until its short side reaches 16px or
 * it is as long as the button allows.
 */
export function railPictureSize(width: number, depth: number): number {
  const long = Math.max(width, depth)
  const short = Math.min(width, depth)
  if (!(short > 0)) return RAIL_PICTURE
  const longest = width >= depth ? PICTURE_LONGEST.across : PICTURE_LONGEST.upright
  return Math.round(Math.min(longest, Math.max(RAIL_PICTURE, (PICTURE_SHORT_SIDE * long) / short)))
}

/* ------------------------------------------------- fitting a short window */

/** What the list of families measures, in px. */
export interface FamiliesRoom {
  /** Height of all the buttons together (the list's scroll height). */
  content: number
  /** Height of the part of the list that shows. */
  shown: number
  /** What the arrows' strip takes under the list right now; 0 while it is not there. */
  under: number
  /** How far the list is scrolled. */
  scrolled: number
}

export interface FamiliesFit {
  /** The buttons do not all fit the room the rail has for them: the arrows' strip is there. */
  cut: boolean
  /** There are buttons out of sight above what shows. */
  above: boolean
  /** There are buttons out of sight below what shows. */
  below: boolean
}

/**
 * Whether the families fit the room the rail gives them and, when they do not, which way there is more.
 * They are held against the room without the arrows' strip, so the strip is never there only because it
 * is there: a list that would fit once the strip is gone loses it.
 */
export function familiesFit({ content, shown, under, scrolled }: FamiliesRoom): FamiliesFit {
  const cut = content > shown + under + 1
  return { cut, above: cut && scrolled > 1, below: cut && scrolled + shown < content - 1 }
}

/**
 * How far an arrow scrolls the families: whole rows (`row` is a button and the gap under it), so the list
 * comes to rest with a whole button at its top; most of what shows, keeping one button in view to hold on
 * to; and never less than a row.
 */
export function pageStep(shown: number, row: number): number {
  if (!(row > 0)) return Math.max(0, shown)
  return Math.max(1, Math.floor(shown / row) - 1) * row
}

/* ------------------------------------------------------------ basic shapes */

/** Heading of the basic shapes' flyout, and the name of their button. */
export const BASIC_SHAPES = 'Basic shapes'

/** Id of the flyout's last entry: not a shape to arm but a file to choose. */
export const IMAGE_ENTRY = 'image'

/** Words people look for a basic shape by, beyond its name and what it is for. */
const BASIC_ALIASES: Partial<Record<ShapeKind, string>> = {
  roundedBox: 'rectangle card step service',
  box: 'rectangle square block',
  diamond: 'decision rhombus choice',
  ellipse: 'circle oval',
  hexagon: 'gateway',
  parallelogram: 'input output data',
  cloud: 'agent internet external',
  cylinder: 'database db store drum',
  pipe: 'queue tube stream bus',
  person: 'user human people',
  actor: 'user figure human people',
  note: 'sticky comment annotation',
  text: 'label caption heading words',
  zone: 'group boundary frame area region swimlane',
  image: 'picture photo logo screenshot file',
}

function basicEntry(kind: ShapeKind): LibraryEntry {
  const spec = KINDS[kind]
  return { id: kind, name: spec.name, hint: spec.hint, group: BASIC_SHAPES, kind, aliases: BASIC_ALIASES[kind] ?? '' }
}

/**
 * The basic shapes' flyout: every basic shape in rail order (text, note and zone among them), then the image,
 * which is chosen from a file rather than armed.
 */
export function basicEntries(kinds: readonly ShapeKind[] = BASIC_KINDS): LibraryEntry[] {
  return [...kinds.filter((kind) => kind !== IMAGE_ENTRY).map(basicEntry), basicEntry('image')]
}

/** The shape the basic shapes' button shows and arms: the one last used, or the first (the rounded box). */
export function signatureKind(lastUsed?: string | null, kinds: readonly ShapeKind[] = BASIC_KINDS): ShapeKind {
  return kinds.find((kind) => kind === lastUsed) ?? kinds[0]
}

/** What the tooltip of the basic shapes' button says. */
export function basicTooltip(shown: ShapeKind): string {
  return `${BASIC_SHAPES}. Click to add ${KINDS[shown].name}. Hold, right-click or press Right for every shape, text, notes, zones and images`
}
