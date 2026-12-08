import { useLayoutEffect } from 'react'
import type { RefObject } from 'react'
import { COMPACT, CROWDED, fitWords, wordsAreAway, wordsAreCut } from '../chrome/wholeWords'
import { MODES } from './words'

/**
 * How much of each mode's button the top bar has room for.
 *
 * The buttons stand left of the interface switch: "Present" in both interfaces, the others in AI factory alone
 * (./ModeButtons.tsx). Two things must hold whatever the window's width and the diagram's name: RIGHT OF THE
 * SWITCH THE BAR IS THE SAME IN BOTH INTERFACES, so that the switch that was pressed stays under the pointer;
 * and THE DIAGRAM'S NAME IS NOT CUT FOR A BUTTON, BUT FOR WHAT MUST STAND. How wide a name is only the browser knows, so
 * the bar is measured, as the chrome measures it for its own words (../chrome/wholeWords.ts), and each button is
 * marked with what the room leaves of it.
 *
 * WHAT STANDS WHATEVER THE NAME (`fitModeButtons`, "what must stand"): FIRST "PRESENT", WITH ITS WORD (a
 * person looks for a button that says "Present": the word is what is looked for). Its word stands wherever
 * the bar's own steps show the words of its actions (from a window of 1280 px: src/ui/chrome/chrome.css), and
 * its picture below that. "Full screen" stands in the stage's bar and is in this one
 * only where the stage has no room for it (./ModeButtons.tsx): there ITS PICTURE STANDS WHATEVER THE
 * NAME too, since no other button of the screen names the full screen. BOTH PICTURES BEFORE EITHER WORD: where
 * the bar has room for the word of "Present" or for the picture of "Full screen" and not for both (beside a
 * warning, whose words never give way), "Present" is its picture, and no width is left without a "Full screen".
 */

/** What the bar's room leaves of a mode's button: its picture with its word, its picture alone, or nothing. */
type Room = 'word' | 'picture' | 'none'

/** Marked on each button as the bar is measured; ./modes.css draws the three. */
export const ROOM = 'data-room'

/** The diagram's name as it stands in the bar: its button, or the field while it is typed. */
const NAME = '.chrome-title__name, .chrome-title__field'

/**
 * The buttons that are ranked, by their commands, the one that stays longest first: "Present", then "Full
 * screen" where it is drawn here. The ways they can stand (`ladder`) are said for any count.
 */
const STAYS_LONGEST_FIRST: readonly string[] = [MODES.present.command, MODES.fullScreen.command]

/**
 * What stands whatever the drawing is called, in the order it is asked: each row is one button in one form, for
 * which the name beside it is cut, and a row that has no room leaves the rows before it as they stand. BOTH
 * PICTURES BEFORE EITHER WORD: the picture of "Present"; the picture of "Full screen", where this bar has it,
 * since there no other button of the screen names the full screen; and only then the
 * word of "Present", where it still has room beside the two.
 */
const STANDS_ANYWAY: ReadonlyArray<readonly [command: string, form: Room]> = [
  [MODES.present.command, 'picture'],
  [MODES.fullScreen.command, 'picture'],
  [MODES.present.command, 'word'],
]

/** How much of a button stands, from nothing up: one way of laying the buttons has at least what another has. */
const AMOUNT: Record<Room, number> = { none: 0, picture: 1, word: 2 }

/**
 * The button that takes only the room those leave: the distraction-free build's. It costs the others nothing,
 * so what stands of them at each width is what stood before it came. That mode is found without the button: it
 * has its row in the View menu.
 */
const TAKES_WHAT_IS_LEFT: string = MODES.buildOnly.command

/** The buttons that are drawn in `bar`, the one that stays longest first. */
function buttonsOf(bar: HTMLElement): HTMLElement[] {
  return STAYS_LONGEST_FIRST.flatMap((command) => [...bar.querySelectorAll<HTMLElement>(`button.modes-button[data-command="${command}"]`)])
}

/** The button that takes what those leave, where it is drawn. */
function lastButtonOf(bar: HTMLElement): HTMLElement | null {
  return bar.querySelector<HTMLElement>(`button.modes-button[data-command="${TAKES_WHAT_IS_LEFT}"]`)
}

/**
 * The ways `count` buttons can stand in the bar, the roomiest first, for buttons listed with the one that stays
 * longest first: every word; then a word less each time, the last button's first; then a picture less each
 * time, until nothing is left.
 */
export function ladder(count: number): Room[][] {
  const rung = (kept: number, form: Room, rest: Room): Room[] => Array.from({ length: count }, (_, at) => (at < kept ? form : rest))
  const rungs: Room[][] = []
  for (let words = count; words >= 0; words--) rungs.push(rung(words, 'word', 'picture'))
  for (let pictures = count - 1; pictures >= 0; pictures--) rungs.push(rung(pictures, 'picture', 'none'))
  return rungs
}

/**
 * The ways a `rung` can stand with one button more at its end that takes only what the others leave: no more
 * of it than of the least of them (its word where each has its own, its picture where each is in the bar), then
 * less of it each time, down to the rung as it is without it.
 */
export function withOneMore(rung: readonly Room[]): Room[][] {
  const forms: Room[] = rung.includes('none') ? ['none'] : rung.includes('picture') ? ['picture', 'none'] : ['word', 'picture', 'none']
  return forms.map((form) => [...rung, form])
}

function widthOf(element: Element | null): number {
  return element?.getBoundingClientRect().width ?? 0
}

/**
 * Lays the modes' buttons out in the bar as its room allows. Safe to call as often as anything changes: the
 * answer depends only on the layout.
 *
 * FIRST the bar is asked the chrome's own questions WITHOUT the buttons (`fitWords`): whether the interface
 * switch has its two words, and whether the words beside the name are spelled out. So both are answered the
 * same in the two interfaces, whose buttons differ, and nothing right of the switch differs between them.
 *
 * THEN WHAT MUST STAND takes its room, in the order of `STANDS_ANYWAY`: both pictures before either word.
 * "Present": its picture; and, once "Full screen" has its own, its word, where the bar shows the words of its
 * actions. What gives way for it, each only where the one before is not enough: every other button here; calm
 * words beside the name, which are then their picture; the name, which is cut down to the bar's own least (its
 * whole text is its tooltip).
 * NEVER for it: a word of a warning, the switch's two words, the words of the bar's actions, the menus, nor
 * anything pushed out of the bar; where its word would cost one of those it is its picture, and where its
 * picture would, it is not in the bar. Nor is a name squeezed while it is being typed: the field it is typed
 * in keeps its room, and "Present" then stands as every other button does.
 * "Full screen", where it is drawn: its picture, for which the same give way and the same never do.
 *
 * LAST, WHAT ELSE HAS ROOM: the buttons take the roomiest rung of the `ladder` that has what must stand and
 * costs the diagram nothing more: its name as wide as it stands by then, and nothing pushed out of the bar.
 * Their words are the first words of the bar to go: they stand only while the switch has its own, the words
 * beside the name are spelled out and the bar's actions show theirs (chrome.css folds those by its own steps).
 * Their pictures are worth more than the words beside the name: where the pictures need the room, where the
 * diagram is kept is its picture (never a warning, whose words say that work would be lost). A name that is cut
 * as the bar stands gets no button more beside it. Which button gives way first is `buttonsOf`; one more
 * stands after them and takes only what they leave (`withOneMore`): for its picture the words beside the name
 * do not give way.
 */
export function fitModeButtons(bar: HTMLElement): void {
  const title = bar.querySelector<HTMLElement>('.chrome-title')
  if (!title) return
  const ranked = buttonsOf(bar)
  const last = lastButtonOf(bar)
  const buttons = last ? [...ranked, last] : ranked
  const rungs = last ? ladder(ranked.length).flatMap(withOneMore) : ladder(ranked.length)
  const lay = (rooms: readonly Room[]) => buttons.forEach((button, at) => button.setAttribute(ROOM, rooms[at]))

  lay(rungs[rungs.length - 1])
  fitWords(title)
  const name = title.querySelector<HTMLElement>(NAME)
  const badge = title.querySelector<HTMLElement>('.chrome-keeping')
  const warns = badge?.getAttribute('data-tone') === 'risk'
  const spill = () => bar.scrollWidth - bar.clientWidth
  const measured = () => ({ name: widthOf(name), badge: widthOf(badge), spill: spill() })
  /** The bar as it stands without the buttons that are still asking for room: what each of them is held against. */
  let without = measured()
  const nameKeepsItsRoom = () => widthOf(name) >= without.name - 0.01 && spill() <= without.spill
  const wordsAreWhole = () => widthOf(badge) >= without.badge - 0.01
  const mayFold = () => !title.hasAttribute(COMPACT) && !warns

  /**
   * Lays the buttons as `rooms` and answers whether the diagram's name pays nothing for it. With `fold`, calm
   * words beside the name may pay instead: they are then their picture.
   */
  const costsTheNameNothing = (rooms: readonly Room[], fold: boolean): boolean => {
    lay(rooms)
    if (nameKeepsItsRoom() && wordsAreWhole()) return true
    if (!fold || !mayFold()) return false
    title.setAttribute(COMPACT, '')
    if (nameKeepsItsRoom()) return true
    title.removeAttribute(COMPACT)
    return false
  }

  /** As above, and where that is not enough the name pays: cut, with nothing pushed out of the bar and no word of a warning cut. */
  const nameCanPayFor = (rooms: readonly Room[]): boolean => {
    if (costsTheNameNothing(rooms, true)) return true
    const folds = mayFold()
    if (folds) title.setAttribute(COMPACT, '')
    if (spill() <= without.spill && (!warns || wordsAreWhole())) return true
    if (folds) title.removeAttribute(COMPACT)
    return false
  }

  /* What must stand: the picture of "Present", the picture of "Full screen" where it is drawn, then the word of "Present". */
  let must: Room[] = buttons.map(() => 'none')
  const typing = name?.matches('.chrome-title__field') ?? false
  for (const [command, room] of typing ? [] : STANDS_ANYWAY) {
    const at = buttons.findIndex((button) => button.dataset.command === command)
    if (at < 0) continue
    const withIt: Room[] = must.map((had, index) => (index === at ? room : had))
    lay(withIt)
    // A word that the bar's own step keeps off the screen is no word: the picture stays. Any other form stands
    // where the bar has the room for it, at the name's cost where it must.
    const stands = !(room === 'word' && wordsAreAway(buttons[at])) && nameCanPayFor(withIt)
    if (stands) must = withIt
    lay(must)
    without = measured()
  }

  /* What else has room. */
  const hasWhatMustStand = (rooms: readonly Room[]) => rooms.every((room, at) => AMOUNT[room] >= AMOUNT[must[at]])
  /** Asked of buttons as they are laid: a word that the bar keeps off the screen would be a mark and nothing to read. */
  const wordsStand = (rooms: readonly Room[]) =>
    !bar.hasAttribute(CROWDED) && !title.hasAttribute(COMPACT) && !buttons.some((button, at) => rooms[at] === 'word' && wordsAreAway(button))
  /** True for a way that has the last button in the bar: it takes what is left, so nothing gives way for it. */
  const lastIsIn = (rooms: readonly Room[]) => last !== null && rooms[rooms.length - 1] !== 'none'
  /** Lays the buttons as `rooms` and answers whether the diagram pays no more for it than for what must stand. */
  const fits = (rooms: readonly Room[]): boolean => {
    const worded = rooms.some((room, at) => room === 'word' && must[at] !== 'word')
    lay(rooms)
    if (worded && !wordsStand(rooms)) return false
    return costsTheNameNothing(rooms, !worded && !lastIsIn(rooms))
  }
  if (wordsAreCut(name) || !rungs.filter(hasWhatMustStand).some(fits)) lay(must)
}

/** What can change inside the title without changing the bar's width (the chrome's own list, in wholeWords.ts). */
const WATCHED = ['data-tone', 'data-value']

/**
 * Keeps the buttons fitted: at the moments the chrome asks its own questions again (`useWholeWords`: the bar or
 * its menus change width, the name or the words beside it change, a name is typed, a font arrives), and when
 * the buttons themselves change (`drawn`: which of them are in the bar). `holder` is an element inside the bar.
 *
 * Each of this hook's observers is made after the chrome's own (the title's effect runs before this one, and a
 * browser tells observers in the order they were made), so the fit here is the last word, before the browser
 * paints. `drawn` names the buttons that are drawn, which are others in each interface: they are fitted again
 * when it changes.
 */
export function useModeButtonsFit(holder: RefObject<HTMLElement | null>, drawn: string): void {
  useLayoutEffect(() => {
    const bar = holder.current?.closest<HTMLElement>('.chrome-top')
    const title = bar?.querySelector<HTMLElement>('.chrome-title')
    if (!bar || !title) return
    const fit = () => fitModeButtons(bar)
    fit()
    // Nothing to measure in a page without layout.
    if (typeof ResizeObserver === 'undefined') return

    const resized = new ResizeObserver(fit)
    resized.observe(bar)
    const menus = bar.querySelector('.chrome-menu-area')
    if (menus) resized.observe(menus)
    const changed = new MutationObserver(fit)
    changed.observe(title, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: WATCHED })
    let watching = true
    void document.fonts?.ready.then(() => {
      if (watching) fit()
    })
    const fonts = document.fonts
    fonts?.addEventListener('loadingdone', fit)
    return () => {
      watching = false
      resized.disconnect()
      changed.disconnect()
      fonts?.removeEventListener('loadingdone', fit)
    }
  }, [holder, drawn])
}
