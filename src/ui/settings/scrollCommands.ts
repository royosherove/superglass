import { untoast } from '../../commands/context'
import type { CommandDef } from '../../commands/meta'
import { IS_MAC } from '../../commands/registry'
import { SCROLLS } from '../../pointer/scroll'
import type { Scroll } from '../../pointer/scroll'
import { scrollSays } from '../../pointer/scrollWords'
import { useUI } from '../../store/uiStore'
import { keyNames } from '../chrome/keyNames'
import { gesturesInUse } from './choices'
import { chooseScroll, onScrollCarriedOut, scrollInUse } from './scrollChoices'
import { saysOnce } from './scrollSaid'

/**
 * What scrolling on the diagram does, from anywhere, with no dialog: one command for each value, the one in
 * force ticked. None has a key: the list of commands and Settings are the two ways in.
 */

/** The command that makes each choice: its id, and its title, which says what scrolling will do. */
export const SCROLL_COMMANDS: Readonly<Record<Scroll, { id: string; title: string }>> = {
  zoom: { id: 'settings.scrollZooms', title: 'Scrolling zooms the diagram' },
  pan: { id: 'settings.scrollPans', title: 'Scrolling pans the diagram, as on a track pad' },
  byDevice: { id: 'settings.scrollByDevice', title: 'Scrolling: mouse zooms, track pad pans' },
}

// From the moment the commands are there to be named, a scroll that surprises is told once which of them turns it.
onScrollCarriedOut(saysOnce((scroll) => SCROLL_COMMANDS[scroll].id))

/** What a person may type for any of the three. Not "zoom", "pan", "mouse" or "track pad": other commands lead under those, and the titles carry them. */
const FOUND_BY = 'scroll scrolling wheel magic smooth two fingers'

/** What scrolling does under a choice, as this person is told it: with their own gesture for the pan and their keyboard's word for the key. */
function scrollSaysHere(scroll: Scroll): string {
  return scrollSays(scroll, gesturesInUse(), keyNames(IS_MAC).mod)
}

/**
 * Says the choice in force: after a command, which shows no row of Settings to read it from. One message of the
 * choice stands at a time: what was said of an earlier choice is no longer so, and is taken down first.
 */
function sayTheChoice(): void {
  const said = scrollSaysHere(scrollInUse())
  for (const scroll of SCROLLS) if (scrollSaysHere(scroll) !== said) untoast(scrollSaysHere(scroll))
  useUI.getState().toast(said)
}

/** The three commands. */
export function scrollCommands(): CommandDef[] {
  return SCROLLS.map((scroll) => ({
    ...SCROLL_COMMANDS[scroll],
    group: 'View',
    keywords: FOUND_BY,
    checked: () => scrollInUse() === scroll,
    run: () => {
      chooseScroll(scroll)
      sayTheChoice()
    },
  }))
}
