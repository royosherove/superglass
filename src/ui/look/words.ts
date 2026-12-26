import { LOOK_NAMES } from '../../look/canvasLook'
import type { LookAsked } from '../../look/palette'
import type { LabelMode } from '../../model/types'
// The two ways a name is shown are said once, by the field Labels: its words are read here.
import { LABEL_MODES } from '../inspector/options'

/**
 * What a person reads of the look of a whole drawing: the name of the thing, the three choices, the second line
 * of each row of the list of commands, and the one message after a press. The rows (./commands.ts) and the
 * line of Settings read the words here.
 */

/** The name of the thing: the first words of each row and the heading in Settings. */
export const DRAWING_LOOK = 'Drawing look'

/** The three choices as a person reads them: said where an answer to an agent reads them too, and handed on here. */
export { LOOK_NAMES }

/** The second line of each row. */
export const LOOK_HINTS: Readonly<Record<LookAsked, string>> = {
  dark: 'A dark canvas and dark boxes, in every diagram of this drawing',
  neon: 'A black canvas and bright outlines, in every diagram of this drawing',
  none: 'Brings back every colour this drawing had before Dark or Neon',
}

/** The title of the row of a choice. */
export const lookTitle = (look: LookAsked): string => `${DRAWING_LOOK}: ${LOOK_NAMES[look]}`

/** What a press did, as its message says it. */
export interface LookPressed {
  look: LookAsked
  /** How many colours of shapes and connectors changed; with "As drawn", how many came back. */
  colours: number
  /** True where the canvas colour changed, or came back. */
  canvas: boolean
  /** With a look: how many of the colours that changed were a border, text or connector colour that a person chose, which is automatic now and which "As drawn" brings back. */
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

/** The colours of a person's own that a look made automatic, as a sentence that says the way back; nothing where there are none. */
function nowAutomatic({ automatic: count }: LookPressed): string {
  if (count === 0) return ''
  const one = count === 1
  return ` ${count} border, text or connector ${one ? 'colour' : 'colours'} of your own ${one ? 'is' : 'are'} automatic now: “${LOOK_NAMES.none}” brings ${one ? 'it' : 'them'} back.`
}

/** The one message after a press: the look, what changed, the colours that are automatic now, the icon set that suits it, and the way back. */
export function lookSays(pressed: LookPressed): string {
  const { look, leftToIconSet } = pressed
  if (pressed.colours === 0 && !pressed.canvas && pressed.automatic === 0) return look === 'none' ? 'This drawing is in no look already.' : `This drawing is in the look ${LOOK_NAMES[look]} already.`
  const keep = leftToIconSet === 1 ? '1 shape keeps' : `${leftToIconSet} shapes keep`
  const iconSet = look !== 'none' && leftToIconSet > 0 ? ` ${keep} the colours of their icon set: “${pressed.suitingRow}” suits a dark canvas.` : ''
  return `${lookTitle(look)}.${whatTurned(pressed)}${nowAutomatic(pressed)}${iconSet} Undo${pressed.undoKey} takes it back.`
}

/** The title of the row that shows the names of the selected shapes one way, in the word of that choice of the field Labels; with no way, of the row that gives them back to the drawing. */
export function labelTitle(mode: LabelMode | undefined): string {
  return `Label: ${LABEL_MODES.find((choice) => choice.value === mode)?.label ?? 'As the drawing has it'}`
}

/** The title of the row that gives every shape back to the drawing. */
export const LABELS_AS_DRAWING = 'Labels: As the drawing has them, whole drawing'

/** The second line of each of the four rows. */
export const LABEL_HINTS = {
  billboard: 'The name of each selected shape faces you, whatever “Labels” says',
  flat: 'The name of each selected shape lies on it, whatever “Labels” says',
  drawing: 'Each selected shape follows the setting “Labels” again',
  everywhere: 'Every shape follows “Labels” again',
} as const

/** Why the row of the whole drawing rests. */
export const NO_LABEL_OF_ITS_OWN = 'Every shape follows “Labels” already'

/** How many shapes show their name their own way, whatever the setting Labels says. */
const keepTheirOwn = (count: number): string => (count === 1 ? '1 shape keeps its own' : `${count} shapes keep their own`)

/** A sentence of the setting Labels and, only while a shape keeps a way of its own, how many do: closed as the sentence is, with a full stop or with none. */
export function labelsSayWithOwn(says: string, count: number): string {
  if (count === 0) return says
  return says.endsWith('.') ? `${says} ${keepTheirOwn(count)}.` : `${says}; ${keepTheirOwn(count)}`
}

/** The title of the row that lays the title of each selected zone on a tab, and takes it off again. */
export const ZONE_TITLE_ON_TAB = 'Zone title on a tab'

/** The second line of that row. */
export const ZONE_TITLE_HINT = 'A plate under the title of each selected zone; pick again to take it off'

/** Why that row rests while a shape is selected. */
export const NO_ZONE_SELECTED = 'Select a zone first'

/** The title of each of the two rows of the prompt: the sign that the row lays, or None. */
export const promptTitle = (prompt: string | undefined): string => `Prompt: ${prompt ?? 'None'}`

/** The second line of the two rows. */
export const PROMPT_HINTS = {
  sign: (prompt: string): string => `The first line always begins with ${prompt}, whatever is typed over it`,
  none: 'The first line is as it is typed; its sign goes',
} as const

/** Why the rows of the prompt rest while a shape is selected. */
export const NO_MONO_WORDS = 'Select a text or a note in the monospace font first'

/** The titles of the two rows of the colours of a label. */
export const INKS_TITLES = { byKind: 'Colours: By kind', one: 'Colours: One' } as const

/** The second line of the two rows; the row By kind says the rule of code while every shape that it is for is a Code block. */
export const INKS_HINTS = {
  byKind: 'Commands in the text colour with a green sign, answers in grey',
  byKindOfCode: 'Comments, quoted text and numbers in colours of their own',
  one: 'Every line in the colour of the text',
} as const
