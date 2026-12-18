import { resolveNodeFactory } from '../../model/factory'
import { lettersOf } from '../../model/letters'
import { planSetPhaseOf } from '../../model/phases'
import type { ArchDocument, ID, Selection } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { inLetters } from '../settings/textSizeChoice'
import type { TextStep } from '../settings/textSizeChoice'
import { shortName } from './words'

/** What the bar reckons: how the phases' names stand side by side, what the selected things have in common, which shapes are marked planned. */

/**
 * What stands beside the names on the bar's first row, in pixels, AS THE WINDOW DRAWS IT at the usual size of
 * text (measured in the running app at 1280 x 720, in the classic and in the simple UI alike): the two arrows,
 * the "+", "All phases at once" and the menu. `words`: their words and signs, which grow with the size of text a
 * person chose, and the two arrows whole (36 px each: they grow as the letters do, ./phases.css). `room`: what
 * does not grow: the bar's padding (16), the other three buttons' own padding and the gaps between them (100),
 * and 12 to spare (at the largest text the arrows take 6 of them).
 */
const BESIDE_NAMES = { words: 251, room: 128 }
/**
 * The same where the menu stands as its sign: its words (87 px at the usual size) are not there, and the sign's
 * square takes 13 px more than the frame of its words did.
 */
const BESIDE_NAMES_AND_SIGN = { words: BESIDE_NAMES.words - 87, room: BESIDE_NAMES.room + 13 }
/**
 * A name's button: its padding (9 px each side), and a letter of the names at their 13 px. A name a person types
 * ("Today", "Every team", "Q1 2027") has 5.2 to 7 px a letter, the one in hand in bold too; capitals alone have more.
 */
const OPTION_PADDING = 18
const CHARACTER = 7
/** The mark that ends a cut name ("…"), at the names' 13 px: wider than the letter it stands for. */
const CUT_MARK = 11
/** The line that parts a name from the one before it. */
const LINE_BETWEEN = 1
/** The fewest letters a name keeps where the names stand side by side: six and the mark of the cut. */
const FEWEST_LETTERS = 7
/** The most letters a name stands with on the bar: all that a phase's name can have. */
const WHOLE_NAME = LIMITS.phaseName
/** The window at its narrowest, in pixels, and what its frame takes of its width: a row then has 638 px. */
const NARROWEST = 640
const FRAME = 2

/** How the names stand side by side: the letters each keeps (the mark of a cut is one), and whether the menu gave its words up for them. */
export interface NamesRow {
  letters: number
  menuAsSign: boolean
}

/**
 * How the names stand side by side on a bar this wide, at the size of text in use (`step`). A name that has no
 * room is cut (`shortName`), all to one count of letters: from whole (the forty letters a name can have) down to
 * six and the mark. Where even those have no room beside the menu's words, the menu stands as its sign and the names take
 * the room of its words. Null where they have none even so: the bar then shows one name with its place ("Pilot, 2
 * of 6"). Letters and words grow with the size of text, padding and gaps do not.
 */
export function namesRow(names: readonly string[], barWidth: number, step: TextStep): NamesRow | null {
  for (const menuAsSign of [false, true]) {
    for (let letters = WHOLE_NAME; letters >= FEWEST_LETTERS; letters--) {
      if (rowWidth(names, letters, menuAsSign, step) <= barWidth) return { letters, menuAsSign }
    }
  }
  return null
}

/**
 * What the row takes with each name cut to `letters`, the letters counted as a person sees them: every letter, the
 * mark of each cut name at its own width, each name's padding and the line before every name but the first.
 */
function rowWidth(names: readonly string[], letters: number, menuAsSign: boolean, step: TextStep): number {
  const beside = menuAsSign ? BESIDE_NAMES_AND_SIGN : BESIDE_NAMES
  const shown = names.map((name) => shortName(name, letters))
  const lettersShown = shown.reduce((sum, name) => sum + [...lettersOf(name)].length, 0)
  const marks = shown.filter((name, at) => name !== names[at]).length
  const lines = Math.max(names.length - 1, 0) * LINE_BETWEEN
  return inLetters(lettersShown * CHARACTER + marks * (CUT_MARK - CHARACTER) + beside.words, step) + names.length * OPTION_PADDING + lines + beside.room
}

/**
 * How wide the window is, in pixels: as wide as its first row needs for every name whole beside the menu's words,
 * and never narrower than `NARROWEST`. It is reckoned from the names and the size of text alone, so a drawing's
 * window is one width whatever phase is in hand and whatever its other rows say. The stage may have less room:
 * the sheet bounds the window by it (./phases.css), and `namesRow` then says how the names stand.
 */
export function windowWidth(names: readonly string[], step: TextStep): number {
  return Math.max(NARROWEST, rowWidth(names, WHOLE_NAME, false, step) + FRAME)
}

/**
 * The one value a field has on every selected shape and connector of the open diagram (`absent` where an item
 * has none); null where they differ or nothing is selected: the bar then says "several".
 */
export function commonMark(doc: Pick<ArchDocument, 'nodes' | 'edges'>, selection: Selection, field: 'phase' | 'until', absent: ID): ID | null {
  const items = [...selection.nodeIds.map((id) => doc.nodes[id]), ...selection.edgeIds.map((id) => doc.edges[id])].filter((item) => item !== undefined)
  const values = new Set(items.map((item) => item[field] ?? absent))
  return values.size === 1 ? [...values][0] : null
}

/**
 * Whether NOTHING of the selection can be gone from a phase: each selected thing comes in with that phase or with
 * a later one (asked of the model's own plan). Where one of them can, one press gives it to those and says which
 * were left as they were (./actions.ts).
 */
export function noneCanBeGoneFrom(doc: ArchDocument, selection: Selection, until: ID): boolean {
  const can = (nodes: readonly ID[], edges: readonly ID[]): boolean => planSetPhaseOf(doc, { nodes, edges }, { until }).ok
  return !can(selection.nodeIds, selection.edgeIds) && !selection.nodeIds.some((id) => can([id], [])) && !selection.edgeIds.some((id) => can([], [id]))
}

/** The shapes of the open diagram that are marked planned and are there from the first: what the first card offers to move. */
export function plannedFromTheFirst(doc: ArchDocument): ID[] {
  return Object.values(doc.nodes)
    .filter((node) => node.phase === undefined && resolveNodeFactory(doc, node).facts.status === 'planned')
    .map((node) => node.id)
}
