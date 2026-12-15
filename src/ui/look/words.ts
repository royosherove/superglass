import type { LookAsked } from '../../look/palette'

/**
 * What a person reads of the look of a whole drawing: the name of the thing, the three choices, the second line
 * of each row of the list of commands, and the one message after a press. The rows (./commands.ts) and the
 * line of Settings read the words here.
 */

/** The name of the thing: the first words of each row and the heading in Settings. */
export const DRAWING_LOOK = 'Drawing look'

/** The three choices as a person reads them. */
export const LOOK_NAMES: Readonly<Record<LookAsked, string>> = { none: 'As drawn', dark: 'Dark', neon: 'Neon' }

/** The second line of each row. */
export const LOOK_HINTS: Readonly<Record<LookAsked, string>> = {
  dark: 'A dark canvas and dark boxes, in every diagram of this drawing',
  neon: 'A black canvas and bright outlines, in every diagram of this drawing',
  none: 'Brings back the canvas and boxes, not your own colours made automatic',
}

/** The title of the row of a choice. */
export const lookTitle = (look: LookAsked): string => `${DRAWING_LOOK}: ${LOOK_NAMES[look]}`

/** What a press did, as its message says it. */
export interface LookPressed {
  look: LookAsked
  /** How many colours of shapes and connectors changed; with "As drawn", how many came back as they were. */
  colours: number
  /** True where the canvas colour changed, or came back. */
  canvas: boolean
  /**
   * With a look: how many of the colours that changed were a border, text or connector colour that a person
   * chose, which is automatic now and which "As drawn" does not bring back. With "As drawn": how many borders
   * and connector colours of the look are automatic now; they are not among the colours that came back.
   */
  automatic: number
  /** How many shapes keep the colours of their icon set while another set would suit the look; none where the set suits already. */
  leftToIconSet: number
  /** The title of the row of the icon set that suits a dark canvas, as the list of commands says it. */
  suitingRow: string
  /** The key of Undo for use inside a sentence, with its leading space and brackets; empty where it has none. */
  undoKey: string
}

const colours = (count: number): string => `${count} ${count === 1 ? 'colour' : 'colours'}`

/** What changed, with its verb, as a sentence: "The canvas and 12 colours changed.", "1 colour is back."; nothing where "As drawn" brought nothing back as it was. */
function whatTurned({ look, colours: count, canvas }: LookPressed): string {
  if (count === 0 && !canvas) return ''
  const what = canvas && count > 0 ? `The canvas and ${colours(count)}` : canvas ? 'The canvas' : colours(count)
  if (look !== 'none') return ` ${what} changed.`
  const one = canvas ? count === 0 : count === 1
  return ` ${what} ${one ? 'is' : 'are'} back.`
}

/**
 * The colours that are automatic now, as a sentence; nothing where there are none. After a look they were a
 * person's own, and the sentence says that "As drawn" does not bring them back; after "As drawn" they were the look's.
 */
function nowAutomatic({ look, automatic: count }: LookPressed): string {
  if (count === 0) return ''
  const one = count === 1
  if (look === 'none') return ` ${count} border or connector ${one ? 'colour is' : 'colours are'} automatic.`
  return ` ${count} border, text or connector ${one ? 'colour' : 'colours'} of your own ${one ? 'is' : 'are'} automatic now: “${LOOK_NAMES.none}” does not bring ${one ? 'it' : 'them'} back.`
}

/** The one message after a press: the look, what changed, the colours that are automatic now, the icon set that suits it, and the way back. */
export function lookSays(pressed: LookPressed): string {
  const { look, leftToIconSet } = pressed
  if (pressed.colours === 0 && !pressed.canvas && pressed.automatic === 0) return look === 'none' ? 'This drawing is in no look already.' : `This drawing is in the look ${LOOK_NAMES[look]} already.`
  const keep = leftToIconSet === 1 ? '1 shape keeps' : `${leftToIconSet} shapes keep`
  const iconSet = look !== 'none' && leftToIconSet > 0 ? ` ${keep} the colours of their icon set: “${pressed.suitingRow}” suits a dark canvas.` : ''
  return `${lookTitle(look)}.${whatTurned(pressed)}${nowAutomatic(pressed)}${iconSet} Undo${pressed.undoKey} takes it back.`
}
