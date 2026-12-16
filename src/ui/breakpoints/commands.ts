import { toast, untoast } from '../../commands/context'
import { inFactory, onlyIn } from '../../commands/interface'
import type { CommandDef } from '../../commands/meta'
import { getCommand, registerCommands, shortcutLabel } from '../../commands/registry'
import type { Command, CommandGroup } from '../../commands/registry'
import { goBackToBreak, jumpToNextBreak, whyNoBreakToGoBackTo } from '../../factory/breakStop'
import type { JumpToBreak } from '../../factory/breakStop'
import type { ID } from '../../model/types'
import {
  BACK_HINT,
  BACK_KEYWORDS,
  BACK_TITLE,
  BREAKPOINT_KEYWORDS,
  BREAKPOINT_NAMES,
  breakpointHint,
  breakpointTitle,
  CLEAR_ALL_KEYWORDS,
  CLEAR_ALL_TITLE,
  cleared,
  clearedAll,
  inBasicPlay,
  JUMP_SAYS,
  NEXT_HINT,
  NEXT_KEYWORDS,
  NEXT_TITLE,
  NO_WAY_BACK,
  NONE_SET,
  PUT_BACK_KEYWORDS,
  PUT_BACK_TITLE,
  putBack,
  SELECT_A_SHAPE,
  SET_ONE_FIRST,
  TAKES_NONE,
  tooMany,
} from '../../runDebug/words'
import { useDoc } from '../../store/docStore'
import { breakpointsNow, breakpointsToPutBack, clearAllBreakpoints, MOST_BREAKPOINTS, putBackBreakpoints, setBreakpoints, takesBreakpoint, useRunDebug } from '../../store/runDebug'
import { useUI } from '../../store/uiStore'
import { unlessFirstRunOfPicture } from '../factory/picture/actions'
import { BACK_TO_BREAKPOINT, BREAKPOINT, CLEAR_ALL, TO_BREAKPOINT } from './ids'
import { sayAgainWhatWillNotStop } from './onStop'

/**
 * The commands of a breakpoint (./ids.ts names them): one sets a breakpoint on the selected shapes or clears
 * theirs, one clears every breakpoint of the drawing and then puts back what it cleared, one puts the run at the
 * next arrival at a breakpoint without playing and says what the clock answers that it did (`JUMP_SAYS`), one puts a run that left the stop of a breakpoint back at it. F9 is the breakpoint's key in the editors people debug code in; each has a second chord
 * with no function key, for a keyboard whose top row is the media keys.
 *
 * IN BOTH INTERFACES: a breakpoint pauses AI factory's run and Basic's data flow. The first two are the same in
 * both. The third is AI factory's alone: Basic's data flow keeps no record to look ahead in, so there it is
 * greyed and says how the flow gets to the next breakpoint. The fourth is AI factory's alone too, and has no key.
 */

/** The selected shapes of the open diagram, those of them that can take a breakpoint, and whether every one of those has one. */
function inHand(): { selected: number; shapes: ID[]; everyOneSet: boolean } {
  const { doc } = useDoc.getState()
  const selected = useUI.getState().selection.nodeIds.filter((id) => doc.nodes[id] !== undefined)
  const shapes = selected.filter((id) => takesBreakpoint(doc.nodes[id]))
  const set = breakpointsNow(doc)
  return { selected: selected.length, shapes, everyOneSet: shapes.length > 0 && shapes.every((id) => set.has(id)) }
}

/** Says what the jump to the next breakpoint did, where the stop does not say itself: by the answer of the clock. */
function sayJump(did: JumpToBreak): void {
  if (did === 'never') return sayAgainWhatWillNotStop()
  const said = JUMP_SAYS[did]
  if (said !== null) toast(said)
}

/** What the command is called right now: what a press will do for the selection. */
function setOrClearTitle(): string {
  const { shapes, everyOneSet } = inHand()
  return breakpointTitle(shapes.length, everyOneSet)
}

/** What the command says under its title right now: what that press will do, in the words of the interface in use. */
function setOrClearHint(): string {
  return breakpointHint(inFactory(), inHand().everyOneSet)
}

/** Why no breakpoint can be set or cleared, or nothing when one can: it acts on the selected shapes and on nothing else. */
function whyNone(): string | undefined {
  const { selected, shapes } = inHand()
  if (selected === 0) return SELECT_A_SHAPE
  return shapes.length === 0 ? TAKES_NONE : undefined
}

/**
 * Sets a breakpoint on the selected shapes or clears theirs. A SET IS NO MESSAGE ON THE PAGE:
 * a person who sees gets the mark on the shape, and a screen reader hears it from the stage's own status
 * line ("…, selected, breakpoint set": `breakpoints` of ../chrome/announce.ts). Clearing says what "Clear all
 * breakpoints" says, for those it cleared.
 */
function setOrClear(): void {
  const { shapes, everyOneSet } = inHand()
  if (setBreakpoints(useDoc.getState().doc, shapes, !everyOneSet).refused) {
    toast(tooMany(MOST_BREAKPOINTS), 'error')
    return
  }
  if (!everyOneSet) return
  refusalIsOver()
  toast(cleared(shapes.length), 'success')
}

/** One or more were cleared: the refusal that asked for it has been heeded, and goes. */
function refusalIsOver(): void {
  untoast(tooMany(MOST_BREAKPOINTS))
}

function anySet(): boolean {
  return breakpointsNow(useDoc.getState().doc).size > 0
}

/**
 * True while "clear all" is the command that PUTS BACK: none is set, and one or more of the breakpoints it cleared last would stand again (no breakpoint was
 * set or cleared since, and a shape that had one is there). A breakpoint is in no undo step, so the command that took them is the one that brings them back: by
 * the same key, the same row of the list and of the menus.
 */
function putsBack(): boolean {
  return !anySet() && breakpointsToPutBack(useDoc.getState().doc) > 0
}

/** What "clear all" is called and found by right now: by what a press will do. */
function clearAllWords(): Pick<Command, 'title' | 'keywords'> {
  return putsBack() ? { title: PUT_BACK_TITLE, keywords: PUT_BACK_KEYWORDS } : { title: CLEAR_ALL_TITLE, keywords: CLEAR_ALL_KEYWORDS }
}

/** What "Clear all breakpoints" says of these many, with the key that puts them back. */
function clearedAllSaid(count: number): string {
  return clearedAll(count, shortcutLabel(CLEAR_ALL))
}

/**
 * The sentence of the last "clear all" while what it took can be put back: it names the key that puts them back, and null once that way back has ended.
 */
let wayBackSaid: string | null = null

/**
 * The way back has ended: the sentence that names its key goes with it, if it is still up. The key now clears whatever breakpoint was set since, and no
 * sentence on the page may say that it puts the cleared ones back.
 */
function wayBackIsOver(): void {
  if (wayBackSaid === null) return
  untoast(wayBackSaid)
  wayBackSaid = null
}

/**
 * Clears every breakpoint of the drawing and says how they come back; pressed again while that holds, puts them back and says how many stand again. Each
 * sentence takes the other's down: the page never says both (the clear's goes where its way back ends: `wayBackIsOver`).
 */
function clearAllOrPutBack(): void {
  const { doc } = useDoc.getState()
  if (putsBack()) {
    toast(putBack(putBackBreakpoints(doc)), 'success')
    return
  }
  const count = clearAllBreakpoints(doc)
  refusalIsOver()
  untoast(putBack(count))
  wayBackSaid = clearedAllSaid(count)
  toast(wayBackSaid, 'success')
}

/**
 * Why the run cannot be put at the next breakpoint, or nothing when it can. Basic's data flow keeps no record
 * to look ahead in: there the flow is played to the next one, and the reason names the key that plays it.
 */
function whyNoNext(): string | undefined {
  if (!inFactory()) return inBasicPlay(shortcutLabel('flow.toggle'))
  return anySet() ? undefined : SET_ONE_FIRST
}

/**
 * Why the run cannot be put back at the stop of a breakpoint, or nothing when it can: the clock says which
 * (`whyNoBreakToGoBackTo`), and this file reckons nothing of it again.
 */
function whyNoWayBack(): string | undefined {
  const why = whyNoBreakToGoBackTo()
  return why === null ? undefined : NO_WAY_BACK[why]
}

/** Where the four are filed: with the run's commands in AI factory, with the data flow's in Basic. */
function filedUnder(): CommandGroup {
  return inFactory() ? 'Factory' : 'Flow'
}

/**
 * A command's title and its group are fixed texts in the registry. What "set or clear" does follows the
 * selection and the breakpoints that stand, what "clear all" does follows whether it has something to put back
 * (its keywords turn with its title), and where the four are filed follows the interface. So a command
 * is registered again, in its place and with everything else as it was, whenever one of them turns (as
 * `retitleWrite` of ../explain/commands.ts and "Present" of ../../commands/defs/factory.ts are): the menu's
 * row, the list of commands, the sheet of keys and the key then say one thing.
 */
function registerAnew(): void {
  const group = filedUnder()
  const turned = [BREAKPOINT, CLEAR_ALL, TO_BREAKPOINT, BACK_TO_BREAKPOINT].flatMap((id) => {
    const registered = getCommand(id)
    if (!registered) return []
    const words = id === BREAKPOINT ? { title: setOrClearTitle() } : id === CLEAR_ALL ? clearAllWords() : {}
    const now = { ...registered, ...words, group }
    return registered.title === now.title && registered.group === group ? [] : [now]
  })
  if (turned.length > 0) registerCommands(turned)
}

useUI.subscribe((state, prev) => {
  if (state.selection !== prev.selection || state.appMode !== prev.appMode) registerAnew()
})
useDoc.subscribe((state, prev) => {
  if (state.doc !== prev.doc) registerAnew()
})
useRunDebug.subscribe((state, prev) => {
  // The store lets go of what "clear all" took in the very change that next sets or clears a breakpoint, by any road, or puts them back: the way back ends there.
  if (state.taken !== prev.taken) wayBackIsOver()
  if (state.kept !== prev.kept || state.taken !== prev.taken) registerAnew()
})

export function breakpointCommands(): CommandDef[] {
  const group = filedUnder()
  return [
    {
      id: BREAKPOINT,
      // What a press will do for the selection, and the title says so: `registerAnew`.
      title: setOrClearTitle(),
      group,
      keys: ['F9', 'Alt+P'],
      keywords: BREAKPOINT_KEYWORDS,
      run: setOrClear,
      enabled: () => whyNone() === undefined,
      meta: { hint: setOrClearHint, unavailable: whyNone, names: BREAKPOINT_NAMES },
    },
    {
      id: CLEAR_ALL,
      // What a press will do, and the title and the keywords say so: `registerAnew`.
      ...clearAllWords(),
      group,
      keys: ['Alt+Shift+P', 'Shift+Mod+F9'],
      run: clearAllOrPutBack,
      enabled: () => anySet() || putsBack(),
      meta: { unavailable: NONE_SET },
    },
    {
      id: TO_BREAKPOINT,
      title: NEXT_TITLE,
      group,
      keys: ['Shift+F9', 'Alt+J'],
      keywords: NEXT_KEYWORDS,
      run: unlessFirstRunOfPicture(() => sayJump(jumpToNextBreak())),
      enabled: () => whyNoNext() === undefined,
      // AI factory's alone: the sheet of keys leaves it out in Basic, and the list of commands says there what to do.
      meta: { hint: NEXT_HINT, only: 'factory', unavailable: whyNoNext },
    },
    // AI factory's alone, with no key: what happens at a stop follows from the stop that the clock writes again, and the command says nothing.
    ...onlyIn('factory', [
      {
        id: BACK_TO_BREAKPOINT,
        title: BACK_TITLE,
        group,
        keywords: BACK_KEYWORDS,
        run: () => void goBackToBreak(),
        enabled: () => whyNoWayBack() === undefined,
        meta: { hint: BACK_HINT, unavailable: whyNoWayBack },
      },
    ]),
  ]
}
