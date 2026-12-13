import { leanInUse } from '../../store/shellChoice'
import { CORNER, fitCorner, WORDINGS } from './cornerFit'

/**
 * The pair gives way before the corner, and the bar's lesser facts before
 * the pair.
 *
 * The status bar's pair "A− A+" (./TextSizePair.tsx) stands directly after the corner that names the key of the
 * list of commands. The sentence at the bar's left comes before both (./cornerFit.ts), and the
 * corner comes before the pair: the list is the one key a person must know, and it changes the text's size too.
 * So the pair stands only where the corner says its long wording beside it. What a person is pressing must not
 * leave under the pointer: where the pair has no room, the counts go, the bar's least important fact, and after
 * them the layer's fact. Where the pair goes all the same both are back, and the bar is the one it is without a
 * pair. The corner is fitted by its own rule at each try. The status bar's one watch runs this rule (`useFitted`
 * of ./cornerFit.ts).
 *
 * The switch between the classic UI and the simple one (./ShellSwitch.tsx) stands directly before the pair.
 * In the classic UI it is one of what goes before the pair does, after the counts and before the
 * layer, and it stands only beside the pair: a bar that has lost the pair is the bar it was before there was a
 * switch. In the simple UI it is the way back and never gives way: the pair and the corner are fitted beside it.
 *
 * The switch says what a press does in whole words, which are twice as long as the name of the interface it goes
 * to. In the classic UI the whole words stand only where nothing of the bar gives way for them: otherwise the
 * button reads its short words, and the bar is fitted as it was fitted when the button said the name alone.
 */

/** The class the pair wears. */
export const PAIR = 'chrome-status__text-size'

/** The class the switch between the classic UI and the simple one wears. */
export const SWITCH = 'chrome-status__shell'

/** The classes inside the switch: the span that carries the short words, and in it the whole words (./ShellSwitch.tsx). */
export const SWITCH_WORDS = { both: 'chrome-status__shell-words', whole: 'chrome-status__shell-whole' } as const

/** The attribute the classic bar's switch wears while it reads its short words (./shellSwitch.css). */
export const SHORT_WORDS = 'data-short-words'

/**
 * The classes of what goes before the pair does, the first to go first: how much there is or is selected, then
 * the switch to the simple UI, then the layer in hand (../StatusBar.tsx).
 */
const LESSER_FACTS = ['chrome-status__counts', SWITCH, 'chrome-status__layer']

/** Whether the bar has a corner that says all it can: its long wording. */
function cornerIsWhole(bar: HTMLElement): boolean {
  const corner = bar.querySelector<HTMLElement>(`.${CORNER}`)
  const long = corner?.querySelector<HTMLElement>(`.${WORDINGS.long}`)
  return !!corner && !!long && !corner.hidden && !long.hidden
}

/**
 * Decides, for the bar as it is laid out right now, whether the pair and the lesser facts stand, and fits the
 * corner beside the answer; on a bar without a pair the corner alone. Safe to call as often as anything changes:
 * the answer depends only on the layout and on which interface is in use.
 */
export function fitPair(bar: HTMLElement): void {
  const pair = bar.querySelector<HTMLElement>(`.${PAIR}`)
  const shell = bar.querySelector<HTMLElement>(`.${SWITCH}`)
  // The way back from the simple UI is no lesser fact: it stands whatever else goes.
  const stays = leanInUse()
  if (shell && stays) shell.hidden = false
  const facts = LESSER_FACTS.filter((fact) => !(stays && fact === SWITCH)).flatMap((fact) => [...bar.querySelectorAll<HTMLElement>(`.${fact}`)])
  /** Lays the bar out with the pair or without and with the first so many facts gone, the corner fitted beside them: whether the corner is whole. */
  const wholeWith = (withPair: boolean, gone: number): boolean => {
    if (pair) pair.hidden = !withPair
    facts.forEach((fact, at) => {
      // The classic UI's switch stands only beside the pair.
      fact.hidden = at < gone || (fact === shell && !withPair)
    })
    fitCorner(bar)
    return cornerIsWhole(bar)
  }
  shell?.removeAttribute(SHORT_WORDS)
  if (!pair) {
    wholeWith(false, 0)
    return
  }
  if (wholeWith(true, 0)) return
  // No fact goes for the longer words: with the short ones the bar is as wide as it was.
  if (shell && !stays) shell.setAttribute(SHORT_WORDS, '')
  for (let gone = 0; gone <= facts.length; gone++) if (wholeWith(true, gone)) return
  wholeWith(false, 0)
}
