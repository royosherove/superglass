import { untoast } from '../../commands/context'
import type { CommandDef } from '../../commands/meta'
import { useUI } from '../../store/uiStore'
import { openSettingsAt } from './openAt'
import { isUsual, larger, smaller, TEXT_STEPS } from './textSizeChoice'
import type { TextSize } from './textSizeChoice'
import { chooseTextSize, resetTextSize, textSizeInUse } from './textSizeChoices'
import { TEXT_SIZE_PART_ID, TEXT_SIZE_TITLE, USUAL_TEXT_SIZE } from './TextSizePart'

/**
 * The size of the window's words from anywhere, with no dialog: one step larger, one step smaller, the usual
 * size, and the command that opens Settings at the part. None has a key: Cmd and plus is the drawing's zoom.
 */

/** One step larger. */
export const TEXT_LARGER = 'settings.textLarger'

/** One step smaller. */
export const TEXT_SMALLER = 'settings.textSmaller'

/** Back to the size the window opens with. */
export const TEXT_USUAL = 'settings.textUsual'

/** Opens Settings at its part "Interface text size". */
export const OPEN_TEXT_SIZE = 'settings.textSize'

/** The title of one step larger: the second line of the drawing's "Zoom in" names it. */
export const LARGER_TEXT_TITLE = 'Larger interface text'

/** The title of one step smaller: the second line of the drawing's "Zoom out" names it. */
export const SMALLER_TEXT_TITLE = 'Smaller interface text'

/** What the greyed row of "Larger interface text" says at the largest step. */
const AT_THE_LARGEST = 'This is the largest size. For more, use your browser’s own zoom'

/** What the greyed row of "Smaller interface text" says at the usual size. */
const NONE_SMALLER = 'This is the usual size: there is none smaller'

/** What the greyed row of "Usual interface text size" says at the usual size. */
const AT_THE_USUAL = 'The interface text is at its usual size'

/** What a person may type for any of the four. "zoom" and "magnify" too: who has just pressed Cmd and plus types the word for what it did. */
const FOUND_BY = 'font page web words menus panels read accessibility zoom magnify'

/** What a person adds who asks for a step in a sentence: "increase font size", "make text bigger". */
const ASKED_AS = 'size make'

/** What the page says once a command has changed the size: the size by its name, and that the drawing was left alone. */
function sizeSaid(size: TextSize): string {
  if (isUsual(size)) return 'Interface text: the usual size.'
  return `Interface text: ${TEXT_STEPS.find(({ step }) => step === size.step)!.said}. The drawing keeps its own zoom.`
}

/** Every sentence a size is said by. */
const EVERY_SIZE_SAID = TEXT_STEPS.map(({ step }) => sizeSaid({ step }))

/**
 * Says the size in use: after a command, which shows no row of Settings to read it from. One message of the size
 * stands at a time: what was said of an earlier size names one the page no longer has, and is taken down first.
 */
function sayTheSize(): void {
  const said = sizeSaid(textSizeInUse())
  for (const earlier of EVERY_SIZE_SAID) if (earlier !== said) untoast(earlier)
  useUI.getState().toast(said)
}

/** Goes to a neighbouring step and says so; nothing where the list of steps has ended. */
function stepTo(to: TextSize | null): void {
  if (!to) return
  chooseTextSize(to.step)
  sayTheSize()
}

/**
 * The four commands.
 * @param free whether nothing is in the way of opening Settings (./commands.ts)
 */
export function textSizeCommands(free: () => boolean): CommandDef[] {
  return [
    {
      id: TEXT_LARGER,
      title: LARGER_TEXT_TITLE,
      group: 'View',
      keywords: `${FOUND_BY} ${ASKED_AS} bigger increase`,
      run: () => stepTo(larger(textSizeInUse())),
      enabled: () => larger(textSizeInUse()) !== null,
      meta: { hint: 'The words of menus, bars and panels, one step larger', unavailable: AT_THE_LARGEST },
    },
    {
      id: TEXT_SMALLER,
      title: SMALLER_TEXT_TITLE,
      group: 'View',
      keywords: `${FOUND_BY} ${ASKED_AS} decrease reduce`,
      run: () => stepTo(smaller(textSizeInUse())),
      enabled: () => smaller(textSizeInUse()) !== null,
      meta: { hint: 'The words of menus, bars and panels, one step smaller', unavailable: NONE_SMALLER },
    },
    {
      id: TEXT_USUAL,
      title: USUAL_TEXT_SIZE,
      group: 'View',
      keywords: FOUND_BY,
      run: () => {
        resetTextSize()
        sayTheSize()
      },
      enabled: () => !isUsual(textSizeInUse()),
      meta: { hint: 'The size this window opens with', unavailable: AT_THE_USUAL },
    },
    {
      // A person who types what they see finds the setting: Settings opens at the part, the keyboard on its row.
      id: OPEN_TEXT_SIZE,
      title: `${TEXT_SIZE_TITLE}…`,
      group: 'File',
      keywords: FOUND_BY,
      run: () => openSettingsAt(TEXT_SIZE_PART_ID),
      enabled: free,
      meta: { hint: 'How large the window’s words are: Settings opens at that part' },
    },
  ]
}
