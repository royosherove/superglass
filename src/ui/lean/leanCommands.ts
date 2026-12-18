import { flushSync } from 'react-dom'
import { toast } from '../../commands/context'
import { stripHidden } from '../../commands/defs/factory'
import { FIND_A_COMMAND } from '../../commands/defs/help'
import { forgetCommandMeta, splitDefs } from '../../commands/meta'
import type { CommandDef } from '../../commands/meta'
import { runWithName } from '../../commands/palette/typedName'
import { getCommand, layFindDoor, layShapesDoor, registerCommands, shortcutLabel, singleKeysEnabled, unregisterCommands } from '../../commands/registry'
import {
  CLASSIC_BARS_SAYS,
  classicBarsAre,
  KEEPING_SAYS,
  LETTERS_RUN_SHORTCUTS,
  LETTERS_START_A_NAME,
  lettersDoNothing,
  lettersOpenGoTo,
  lettersRunShortcuts,
  noLongerKept,
  staysOpen,
} from '../../factory/words/leanLines'
import { PANEL_UNDER_DRAWING } from '../../factory/words/shellNames'
import { FULL } from '../../factory/words/uiNames'
import { dockOnScreen } from '../../scene/stageRoom/fixedOnPage'
import { leanInUse, onShellChange } from '../../store/shellChoice'
import { chooseTypedLetters, typedLetters } from '../../store/typedLetters'
import { useUI } from '../../store/uiStore'
import { classicBarsHere, placeNow, setClassicBars } from '../chrome/leanPlace'
import { openShapes, placeLineStands } from '../chrome/leanStands'
import { BY_NAME, goWhereOnStage } from '../connectTo/commands'
import { BY_NAME_DIALOG } from '../connectTo/words'
import { layLettersSay } from '../settings/typedLettersSay'
import { sheetPage, sidePanelOnScreen } from '../sidePanel/away'
import { pageName, panelName, placeName } from './moreRows'
import { keepSide, keepUnder, keptOpen } from './placesKeep'
import type { PlacePage } from './placesKeep'

/*
 * THE COMMANDS THAT EXIST ONLY WHILE THE SIMPLE UI (UI-v2) IS IN USE. They are registered as this folder's file
 * loads while the simple UI is in use, and at every switch to it; at the switch back they are forgotten, with
 * what they say of themselves: the classic UI's list of commands gains none. Each id is written here as its
 * letters: the test of what is registered where reads this file's text (src/commands/defs/registration.test.ts).
 */

/** The holder of "More" in the place line (./More.tsx), by its name in the page: "More of this place" finds the button in it. */
export const MORE_HOLDER = 'lean-more'

/** Presses "More" as a key does: a scripted press opens the list with its first row lit. */
function pressMore(): void {
  document.querySelector<HTMLButtonElement>(`[data-testid="${MORE_HOLDER}"] button`)?.click()
}

/** The page at the right that the open place can keep: any page but the chat, while a person sees it. */
function pageToKeep(): PlacePage | null {
  const page = sheetPage(useUI.getState())
  return page === null || page === 'agent' || !sidePanelOnScreen() ? null : page
}

/** The open place keeps `what` from now on, or no longer: said in the commands' own voice, which the place line shows. */
function sayKept(keeps: boolean, what: string): void {
  const place = placeName(placeNow())
  toast(keeps ? staysOpen(what, place) : noLongerKept(what, place))
}

/** What a typed letter does from now on: nothing while single-key shortcuts are off, else what the choice gives it. */
function lettersSay(): string {
  const find = shortcutLabel(FIND_A_COMMAND)
  const single = getCommand('help.singleKeys')
  if (single && !singleKeysEnabled()) return lettersDoNothing(find, single.title)
  const letters = typedLetters()
  if (letters === 'shape') return LETTERS_START_A_NAME
  return letters === 'find' ? lettersOpenGoTo(BY_NAME_DIALOG, find) : lettersRunShortcuts(find)
}

/**
 * The door of a letter typed on the drawing where letters find a shape: “Go to” opens with the letter in its
 * field, and the answer says whether anything opened. The dialog is drawn before the door answers, round the
 * whole call (the name is laid once the command has run): its field holds the letter and the keyboard is the
 * dialog's, so the next key of a fast hand is the field's. Where no shape of the open diagram can be gone to, the
 * letter opens the list of shapes as where letters add: no key is dead, and nothing is said at each letter.
 * Whether one can is asked once, and the command runs on that answer.
 */
function goToByLetter(letter: string): boolean {
  if (!goWhereOnStage(() => flushSync(() => runWithName(BY_NAME, letter)))) return openShapes(letter)
  return useUI.getState().dialog === 'shapeByName'
}

function defs(): CommandDef[] {
  return [
    {
      id: 'view.shell.more',
      title: 'More of this place',
      group: 'View',
      keywords: 'more list rows deeper place line layers properties panel page record roadmap help',
      // The button stands in the place line.
      enabled: placeLineStands,
      // After the current event: the list of commands that ran this is still closing and would take the keyboard back.
      run: () => void window.setTimeout(pressMore, 0),
      // Where that line is away it says what "Choose a scenario" says there: the mode's own sentence, or how to show the interface.
      meta: { unavailable: stripHidden },
    },
    {
      id: 'view.shell.bars',
      title: `Use the ${FULL} bars here`,
      group: 'View',
      keywords: 'rail tools shapes left zoom buttons legend toolbar camera full screen long bar place',
      run: () => {
        const place = placeNow()
        const on = !classicBarsHere(place)
        setClassicBars(place, on)
        toast(classicBarsAre(on, placeName(place)))
      },
      checked: () => classicBarsHere(),
      meta: { hint: CLASSIC_BARS_SAYS },
    },
    {
      id: 'view.shell.keepSide',
      title: 'Keep the side panel open here',
      group: 'View',
      keywords: 'pin stay reload layers properties page place',
      // A page that is no chat stands at the right.
      enabled: () => pageToKeep() !== null,
      run: () => {
        const [place, page] = [placeNow(), pageToKeep()]
        if (page === null) return
        const keeps = keptOpen(place).side !== page
        keepSide(place, keeps ? page : null)
        sayKept(keeps, pageName(page, place))
      },
      checked: () => {
        const page = pageToKeep()
        return page !== null && keptOpen().side === page
      },
      meta: { hint: KEEPING_SAYS, unavailable: 'Open Layers, Properties or this view’s panel first' },
    },
    {
      id: 'view.shell.keepUnder',
      title: `Keep the ${PANEL_UNDER_DRAWING} open here`,
      group: 'View',
      keywords: 'pin stay reload record roadmap storyboard charts table place',
      // The open place's panel is on the screen.
      enabled: () => dockOnScreen(useUI.getState()),
      run: () => {
        const place = placeNow()
        const keeps = keptOpen(place).under !== true
        keepUnder(place, keeps)
        sayKept(keeps, panelName(place))
      },
      checked: () => keptOpen().under === true,
      meta: { hint: KEEPING_SAYS, unavailable: `Open the ${PANEL_UNDER_DRAWING} first` },
    },
    {
      id: 'view.shell.letters',
      title: LETTERS_RUN_SHORTCUTS,
      group: 'View',
      keywords: 'keys typing',
      run: () => {
        chooseTypedLetters(typedLetters() === 'shortcuts' ? 'shape' : 'shortcuts')
        toast(lettersSay())
      },
      checked: () => typedLetters() === 'shortcuts',
    },
  ]
}

const IDS = defs().map((def) => def.id)

/** The commands are there while the simple UI is in use, and gone while it is not. */
function follow(): void {
  const there = IDS.every((id) => getCommand(id) !== undefined)
  if (leanInUse() && !there) registerCommands(splitDefs(defs()))
  else if (!leanInUse() && IDS.some((id) => getCommand(id) !== undefined)) {
    unregisterCommands(IDS)
    forgetCommandMeta(IDS)
  }
}

/** Started once, as the folder's file loads: the commands follow the choice of interface from then on, a letter typed on the drawing has the door of the list of shapes and the door of “Go to”, and the line "Typing on the drawing" of Settings has who says what a letter does. */
export function startLeanCommands(): void {
  layShapesDoor(openShapes)
  layFindDoor(goToByLetter)
  layLettersSay(lettersSay)
  follow()
  onShellChange(follow)
}
