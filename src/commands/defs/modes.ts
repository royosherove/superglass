import { startTake, stopTake, takeIsShown, useTake } from '../../record/takeSession'
import { takeListOpens, toggleTakeList, useTakesListed } from '../../record/takesListed'
import { useUI } from '../../store/uiStore'
// Loading it also starts what follows the store's flag and closes the windows of the distraction-free build.
import { beginBuildOnly, leaveBuildOnly } from '../../ui/modes/buildOnly'
import {
  BUILD_ONLY_HINT,
  BUILD_ONLY_KEYWORDS,
  BUILD_ONLY_WHILE_PRESENTING,
  FULL_SCREEN_HINT,
  FULL_SCREEN_KEYWORDS,
  FULL_SCREEN_REFUSED,
  FULL_SCREEN_WHILE_PRESENTING,
  fullScreenStarted,
  MODES,
  RECORD_IN_BASIC,
  RECORD_KEYWORDS,
  RECORD_TAKE,
  RECORD_TAKE_IN_HAND,
  RECORD_TAKE_KEYWORDS,
  RECORD_TAKE_SHOWN,
  RECORD_TAKE_WITH_RECORD,
  RECORDINGS_COMMAND,
  RECORDINGS_KEYWORDS,
  RECORDINGS_NEED_SERVER,
  RECORDINGS_WITH_RECORD,
} from '../../ui/modes/words'
import { toast, untoast } from '../context'
import { inFactory, onlyIn } from '../interface'
import { splitDefs } from '../meta'
import type { CommandDef } from '../meta'
import { getCommand, registerCommands, shortcutLabel } from '../registry'
import { askForScreen, keepEscape, leaveScreen, onScreen, onScreenChanged } from '../screen'

/**
 * The modes of the window that are commands of their own: "Full screen", the app on the
 * whole screen with everything where it is, "Distraction-free build", most of the windows gone for building
 * and thinking, and "Record", the tab of Basic. Presenting is the AI factory's own command (./factory.ts, ../present.ts) and stays there; it and
 * Full screen ask the browser through ../screen.ts.
 *
 * "FULL SCREEN" RUNS IN BOTH INTERFACES, as presenting does: its button
 * stands at the bottom right of the stage in each. "Distraction-free build"
 * is a command of the AI factory interface, though its group is View: in
 * Basic it is greyed with the app's one sentence for that. NEITHER HAS A KEY IN BASIC, so Basic keeps its keyboard
 * (./factory.ts says why a bound chord would not). WHICH INTERFACE HAS THE MODES IS SAID ONCE FOR THE COMMANDS, in
 * `commands()` below (`onlyIn`), as it is said once for their buttons (src/ui/modes/ModeButtons.tsx).
 */

const FULL_SCREEN = MODES.fullScreen.command

/** What was said as full screen started, while it may still be on the page. */
let said: string | null = null

/** Takes back what was said as full screen started: a sentence about how to leave a mode goes with the mode. */
function unsayHowToLeave(): void {
  if (said !== null) untoast(said)
  said = null
}

/**
 * Full screen on, and run again, off. The browser is asked; given, a message says how to leave (and Escape is
 * kept for the page where the browser can do that: ../screen.ts); refused, a message says how to ask so that a
 * browser gives it. Nothing is kept here: the browser holds whether the page has the whole screen.
 */
function toggleFullScreen(): void {
  if (onScreen()) {
    leaveScreen()
    return
  }
  void askForScreen().then(async (given) => {
    if (!given) {
      toast(FULL_SCREEN_REFUSED)
      return
    }
    const escapeKept = await keepEscape()
    // Left again before the browser had answered about Escape: there is nothing to say how to leave.
    if (!onScreen()) return
    said = fullScreenStarted(shortcutLabel(FULL_SCREEN) ?? 'The same button', escapeKept)
    toast(said)
  })
}

/**
 * The distraction-free build on, and run again, off: the mode's own way in and its own way out
 * (src/ui/modes/buildOnly.ts: it is Build's, so turned on in another view it goes to Build first, and it is left
 * for that view again, with the windows as they were). Asking for it always ends with something to see: an
 * interface that is hidden is shown, on the way in and on the way out, which brings every window back.
 */
function toggleBuildOnly(): void {
  const ui = useUI.getState()
  if (!ui.showUI) ui.setShowUI(true)
  if (ui.buildOnly) leaveBuildOnly()
  else beginBuildOnly()
}

function commands(): CommandDef[] {
  return [
    {
      id: FULL_SCREEN,
      title: MODES.fullScreen.title,
      group: 'View',
      keys: ['Alt+Enter'],
      keywords: FULL_SCREEN_KEYWORDS,
      run: toggleFullScreen,
      // Presenting has the whole screen, taken or found, and gives it back by its own rule (../present.ts).
      enabled: () => !useUI.getState().presenting,
      checked: onScreen,
      meta: { hint: FULL_SCREEN_HINT, unavailable: FULL_SCREEN_WHILE_PRESENTING },
    },
    ...onlyIn('factory', [buildOnly()]),
    record(),
    recordTake(),
    recordings(),
  ]
}

/**
 * Record on, and run again, off: the tab of Basic that puts its one button on the stage (src/ui/record). The
 * take is the button's; the command only says whether the tab is on. It has no key: none is free on both a Mac
 * and Windows.
 */
function record(): CommandDef {
  const inBasic = (): boolean => !inFactory()
  return {
    id: MODES.record.command,
    title: MODES.record.title,
    group: 'View',
    keywords: RECORD_KEYWORDS,
    run: () => useUI.getState().setRecord(!useUI.getState().record),
    // Presenting shows the stage alone, and a take ends when it starts.
    enabled: () => inBasic() && !useUI.getState().presenting,
    checked: () => useUI.getState().record,
    meta: { only: 'basic', unavailable: () => (inBasic() ? BUILD_ONLY_WHILE_PRESENTING : RECORD_IN_BASIC) },
  }
}

/** Why "Start or stop recording" rests, the nearest cure first; null where it runs. */
function recordTakeRests(): string | null {
  const ui = useUI.getState()
  if (inFactory()) return RECORD_IN_BASIC
  if (ui.presenting) return BUILD_ONLY_WHILE_PRESENTING
  if (!ui.record) return RECORD_TAKE_WITH_RECORD
  if (useTake.getState().phase === 'taken') return RECORD_TAKE_IN_HAND
  return takeIsShown() ? RECORD_TAKE_SHOWN : null
}

/**
 * A take begins and, run again, ends: the press of the one button of Record's corner while it reads Record or
 * Stop (src/ui/record/RecordCorner.tsx), for a person who works by the list of commands. It runs where the tab
 * Record is on and no take is in hand, or one is being recorded; everywhere else it is greyed and says why. It
 * has no key, and no take holds it (src/record/recorder.ts).
 */
function recordTake(): CommandDef {
  return {
    id: RECORD_TAKE.command,
    title: RECORD_TAKE.title,
    group: 'View',
    keywords: RECORD_TAKE_KEYWORDS,
    run: () => (useTake.getState().phase === 'recording' ? stopTake() : startTake()),
    enabled: () => recordTakeRests() === null,
    meta: { only: 'basic', unavailable: () => recordTakeRests() ?? undefined },
  }
}

/**
 * The list of the kept recordings, open and, run again, closed (src/ui/record/TakeList.tsx). It runs while the
 * tab Record is on and a folder of recordings answers the page. It has no key.
 */
function recordings(): CommandDef {
  return {
    id: RECORDINGS_COMMAND.command,
    title: RECORDINGS_COMMAND.title,
    group: 'View',
    keywords: RECORDINGS_KEYWORDS,
    run: toggleTakeList,
    enabled: takeListOpens,
    checked: () => useTakesListed.getState().open,
    meta: { only: 'basic', unavailable: () => (useUI.getState().record ? RECORDINGS_NEED_SERVER : RECORDINGS_WITH_RECORD) },
  }
}

function buildOnly(): CommandDef {
  return {
    id: MODES.buildOnly.command,
    title: MODES.buildOnly.title,
    group: 'View',
    keys: ['Shift+Mod+\\'],
    keywords: BUILD_ONLY_KEYWORDS,
    run: toggleBuildOnly,
    // Presenting shows the stage alone and comes back to whatever it began in, this mode too.
    enabled: () => !useUI.getState().presenting,
    checked: () => useUI.getState().buildOnly,
    meta: { hint: BUILD_ONLY_HINT, unavailable: BUILD_ONLY_WHILE_PRESENTING },
  }
}

/** The modes' commands as they are registered right now: with their keys in AI factory, without them in Basic. */
export function modeCommands(): CommandDef[] {
  return inFactory() ? commands() : commands().map((def) => ({ ...def, keys: undefined }))
}

/*
 * The keys come and go with the interface (registering a command again keeps its place in the registry). THE
 * WHOLE SCREEN STAYS: which interface is shown changes what the window shows, not
 * whether it fills the screen. In Basic the lit button at the bottom right of the stage says how to leave it.
 */
useUI.subscribe((state, prev) => {
  if (state.appMode === prev.appMode) return
  // What was said as full screen started names the key of the interface it started in.
  unsayHowToLeave()
  if (getCommand(FULL_SCREEN)) registerCommands(splitDefs(modeCommands()))
})

/* However the whole screen was left (the key, the button, the browser's own Esc): what said how to leave it goes with it. */
onScreenChanged(() => {
  if (!onScreen()) unsayHowToLeave()
})
