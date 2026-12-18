import { glyphNodes } from '../glyphs'
import type { GlyphNode } from '../glyphs'
import { cfnType } from '../model/cfn'
import { CONCEPT_GROUPS, CONCEPTS, conceptById } from '../model/defaults'
import type { ConceptSpec } from '../model/defaults'
import { framedTile, TILE_FRAMES } from './frames'
import type { TileFrame } from './frames'
import { officialPictureOf } from './official/loader'
import { packPictureId } from './registry'
import type { ShapeThemeMaker } from './registry'
import { SIGN_GLYPHS } from './signGlyphs'
import signs from './signs.json'

/**
 * A set of icons made from a GRAMMAR: a few numbers from which the app draws a picture for EVERY concept, those
 * that come later too (the contract's words are ./check.ts).
 *
 *     { "paper": "#0b3d91", "ink": "#ffffff", "pen": 2, "dash": true, "corner": 6,
 *       "frames": { "Agents": "hexagon", "People": "person", "else": "square" }, "sign": "glyph" }
 *
 * The paper is the body of every tile and the ink every line on it; the pen says how wide the lines are; `dash`
 * draws the line inside the frame in dashes; `corner` rounds the corners of a square frame; `frames` gives a
 * family of concepts (a section of the concept library, `CONCEPT_GROUPS`) its frame, and `else` every family it
 * does not name; `sign` puts the concept's sign in the middle, from the table every generated set shares
 * (./signs.json: one sign a concept, with its reason).
 *
 * The pictures are drawn by the one maker of tiles (`framedTile` of ./frames.ts, on what ./tile.ts draws a tile with). Two concepts never come out as one
 * picture: no two concepts of one family carry the same sign, and where two families share a frame and a sign
 * (an orchestrator and a context graph are both a network) the later concept of the catalogue carries a short
 * bar under its sign, the third two. The check (./check.ts) still looks, and stops a grammar that draws two
 * alike (one with no signs, which leaves a family's concepts with nothing to tell them apart).
 *
 * This file, the table of signs and the signs the app's own glyph set does not have load with the first
 * grammar and not with the app.
 */

export const ICON_FRAMES = TILE_FRAMES
export type IconFrame = TileFrame

export interface IconGrammar {
  /** The body of every tile, as "#rrggbb". */
  paper: string
  /** Every line and sign, as "#rrggbb". It stands 3 to 1 against the paper at least (the check). */
  ink: string
  /** How wide the lines are: 1 to 4. */
  pen: number
  /** The line inside the frame is drawn in dashes. */
  dash: boolean
  /** How round the corners of a square frame are: 0 to 16. */
  corner: number
  /** A frame for a family of concepts by its name (`CONCEPT_GROUPS`), and `else` for every family not named. */
  frames: Readonly<Record<string, IconFrame>>
  /** Whether the concept's sign stands in the middle. */
  sign: 'glyph' | 'none'
}

/** What a grammar is read with where it leaves a field out: only the paper and the ink must be said. */
export const GRAMMAR_DEFAULTS = { pen: 2, dash: false, corner: 6, frame: 'rounded', sign: 'glyph' } as const

/** The key of `frames` for every family the grammar does not name. */
export const ELSE_FRAME = 'else'

/** The families a grammar may give a frame to, as the concept library names them. */
export function grammarFamilies(): readonly string[] {
  return CONCEPT_GROUPS
}

/** The family a key of `frames` names (any case), or undefined when it names none. */
export function familyNamed(key: string): string | undefined {
  const wanted = key.trim().toLowerCase()
  return CONCEPT_GROUPS.find((group) => group.toLowerCase() === wanted)
}

/** The frame a grammar draws a concept in: its family's, else the grammar's `else`, else a rounded square. */
export function frameOf(grammar: IconGrammar, concept: ConceptSpec): IconFrame {
  for (const [key, frame] of Object.entries(grammar.frames)) if (key !== ELSE_FRAME && familyNamed(key) === concept.group) return frame
  return Object.hasOwn(grammar.frames, ELSE_FRAME) ? grammar.frames[ELSE_FRAME] : GRAMMAR_DEFAULTS.frame
}

const TABLE = signs as Readonly<Record<string, { glyph: string; why: string }>>

/** The sign of a concept by name: the table's, else the glyph the catalogue gives it. Undefined for a concept with neither. */
export function signOf(concept: ConceptSpec): string | undefined {
  return Object.hasOwn(TABLE, concept.id) ? TABLE[concept.id].glyph : concept.glyph
}

/** The drawing of a sign: the app's own glyph of that name, else one of those that come with the grammar. */
export function signNodes(name: string | undefined): readonly GlyphNode[] | null {
  if (name === undefined) return null
  const own = glyphNodes(name)
  if (Array.isArray(own)) return own
  return Object.hasOwn(SIGN_GLYPHS, name) ? SIGN_GLYPHS[name] : null
}

/** True for a concept that is drawn with its maker's own picture in every set (AWS's icon for an AWS service). */
export function hasOfficialPicture(conceptId: string): boolean {
  return officialPictureOf(conceptId) !== undefined
}

/**
 * The concepts a set can draw, in the catalogue's order: every concept but a zone (it stays a region in every
 * set), a shape that stays plain (it is its outline in every set), one that has its maker's own picture
 * (AWS's icon is drawn for it in every set) and one that its pack draws (that picture is its look in every set).
 */
export function drawableConcepts(): ConceptSpec[] {
  return CONCEPTS.filter((concept) => concept.kind !== 'zone' && !concept.plain && !hasOfficialPicture(concept.id) && packPictureId(concept.id) === null)
}

/**
 * The pictures a grammar makes, as the function a set brings to the registry (`registerShapeTheme`'s third
 * argument): artwork text for a concept a set can draw, null for anything else (a zone, a shape that stays
 * plain, an id that is no concept). The same text for the same concept every time; each is made once, with the first question for it.
 */
export function makeSet(grammar: IconGrammar): ShapeThemeMaker {
  const made = new Map<string, string>()
  /** How many bars each concept carries: its place among the concepts before it that share its frame and sign. */
  let bars: Map<string, number> | null = null
  const barsOf = (id: string): number => {
    if (!bars) {
      bars = new Map()
      const seen = new Map<string, number>()
      for (const concept of drawableConcepts()) {
        const key = `${frameOf(grammar, concept)} ${grammar.sign === 'glyph' ? (signOf(concept) ?? '') : ''}`
        const before = seen.get(key) ?? 0
        seen.set(key, before + 1)
        // With no signs at all nothing is told apart by bars: the check says so in a sentence.
        bars.set(concept.id, grammar.sign === 'glyph' ? before : 0)
      }
    }
    return bars.get(id) ?? 0
  }
  return (conceptId) => {
    const kept = made.get(conceptId)
    if (kept !== undefined) return kept
    // A resource type of CloudFormation wears its service's picture: a set makes none under the type's name.
    const concept = cfnType(conceptId) ? undefined : conceptById(conceptId)
    if (!concept || concept.kind === 'zone' || concept.plain) return null
    const text = framedTile(
      { frame: frameOf(grammar, concept), paper: grammar.paper, ink: grammar.ink, pen: grammar.pen, dash: grammar.dash, corner: grammar.corner, bars: barsOf(concept.id) },
      grammar.sign === 'glyph' ? signNodes(signOf(concept)) : null,
    )
    made.set(conceptId, text)
    return text
  }
}
