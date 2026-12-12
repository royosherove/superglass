import { CLASSIC_THEME, registerShapeTheme, shapeThemes } from '../art/registry'
import { CONCEPTS } from '../model/defaults'
import type { ConceptGroup, ConceptSpec } from '../model/defaults'
import { conceptsOf, FACTORY_SECTIONS } from './factoryPack'

/**
 * Shape themes for the tests of the examples (nothing in the app uses them).
 *
 * An example has to stay tidy whatever theme it is drawn in, and the built-in themes change as artists add to
 * them. So the tests check every example in the classic shapes, in whatever themes are built in at the time,
 * and in the two made-up themes below, which are the awkward cases:
 * - "tokens": every concept is artwork as large as theme artwork gets, with its name underneath;
 * - "mixed": about every other concept is small artwork and the rest keep their basic shapes, so captioned
 *   artwork sits next to lettered boxes in every row.
 *
 * Like the themes artists draw, they cover the software-factory pack and the two general-purpose vocabularies
 * (Flow and Architecture: step, decision, service, database, queue and the rest), and leave out the zones: a
 * zone holds other shapes, so it stays a region whatever a theme draws. A built-in theme need not have a
 * picture for every concept yet; these two say what an example has to survive once it does.
 */

/**
 * Footprints of theme artwork: most of it is about 90 to 130 units square, the widest pieces reach 200 across
 * and the deepest about 100 (builtin/README.md, scripts/lib/art.mjs).
 */
export const TOKEN_SIZE = { small: { width: 90, depth: 90 }, large: { width: 200, depth: 110 } } as const

export const TOKENS_THEME = 'tokens'
export const MIXED_THEME = 'mixed'

/** The general-purpose vocabularies: what the examples that are not about a software factory are built from. */
export const VOCABULARIES: readonly ConceptGroup[] = ['Flow', 'Architecture']

/** Every concept a theme may draw as a picture: the pack, then the vocabularies, in library order, zones and the shapes that stay plain aside. */
export function drawableConcepts(): ConceptSpec[] {
  return [...FACTORY_SECTIONS.flatMap(conceptsOf), ...CONCEPTS.filter((concept) => VOCABULARIES.includes(concept.group))].filter(
    (concept) => concept.kind !== 'zone' && !concept.plain,
  )
}

/** A plain token that fills its footprint: a body in the concept's colour with a disc on it. */
export function token(size: { width: number; depth: number }, fill: string): string {
  const { width, depth } = size
  const corner = Math.round(Math.min(width, depth) * 0.18)
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${depth}" data-height="20">` +
    `<rect x="2" y="2" width="${width - 4}" height="${depth - 4}" rx="${corner}" ry="${corner}" ` +
    `fill="${fill}" stroke="#1d1f24" stroke-width="3" data-role="body"/>` +
    `<circle cx="${width / 2}" cy="${depth / 2}" r="${Math.round(Math.min(width, depth) * 0.24)}" fill="#ffffff" stroke="#1d1f24" stroke-width="2.5"/>` +
    `</svg>`
  )
}

function artworks(concepts: readonly ConceptSpec[], size: { width: number; depth: number }): Record<string, string> {
  return Object.fromEntries(concepts.map((concept) => [concept.id, token(size, concept.style?.fill ?? '#8a94a6')]))
}

/**
 * Whether the mixed theme draws a concept: about every other one, by a coin that the concept's own id throws
 * (the codes of its letters add up to an even number). Its place in the catalogue has no say, so a new row of
 * the catalogue changes no other concept's half.
 */
function drawnInTheMix(concept: ConceptSpec): boolean {
  const codes = [...concept.id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0)
  return codes % 2 === 0
}

/** The artwork of the two themes, by theme id and concept id: what `registerTestThemes` registers. */
export function testThemeArtworks(): Record<string, Record<string, string>> {
  const drawable = drawableConcepts()
  return {
    [TOKENS_THEME]: artworks(drawable, TOKEN_SIZE.large),
    [MIXED_THEME]: artworks(drawable.filter(drawnInTheMix), TOKEN_SIZE.small),
  }
}

let registered = false

/**
 * Registers the two themes (once) and returns their ids. Registering a theme also makes it the one new
 * documents start in when there is no built-in artwork, so tests that care say which theme they load.
 */
export function registerTestThemes(): string[] {
  if (!registered) {
    registered = true
    const art = testThemeArtworks()
    registerShapeTheme({ id: TOKENS_THEME, name: 'Tokens', description: 'For tests: every concept as a large token.' }, art[TOKENS_THEME])
    registerShapeTheme({ id: MIXED_THEME, name: 'Mixed', description: 'For tests: about every other concept as a small token.' }, art[MIXED_THEME])
  }
  return [TOKENS_THEME, MIXED_THEME]
}

/**
 * The shape themes every example is checked in: the classic shapes first, then every other theme, the two made up
 * above and whatever is built in (builtin/) when the tests run. The two are registered before the themes are
 * listed: a test file works out its lists of cases as it is read.
 */
export function themesUnderTest(): string[] {
  registerTestThemes()
  return [CLASSIC_THEME, ...shapeThemes().map((theme) => theme.id).filter((id) => id !== CLASSIC_THEME)]
}
