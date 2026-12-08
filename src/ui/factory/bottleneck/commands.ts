import { toast } from '../../../commands/context'
import type { ViewCommandDef } from '../../../commands/defs/factory'
import { factoryGraph, openScenario, useRun } from '../../../factory'
import { bottleneckDocument } from '../../../factory/bottleneck'
import { verdict, whatIfOf, whatIfsOf } from '../../../factory/simulate'
import type { Constraint } from '../../../factory/waits'
import { KEEP_ARRIVING_TITLE } from '../../../factory/words/loadTitles'
import type { StationId, WhatIf } from '../../../model/types'
import { useUI } from '../../../store/uiStore'
import { focusDock } from '../shell'
import { whatIfActions } from '../whatIfActions'
import { WHAT_IF_SHOWN, WITHOUT_WHAT_IF_TITLE, WRITE_WHAT_IF_DOES, WRITE_WHAT_IF_FOUND_BY, WRITE_WHAT_IF_TITLE } from '../whatIfWords'
import { ASK_COPIES, ASK_PUTS, KEEP_TITLE } from './bottleneckWords'
import { triedWithDrawing } from './dock/rows'
import { suggestions } from './enter'
import { linesNow } from './panel/lines'
import { numberOf, rowKeyOf } from './panel/model'
import type { Of } from './panel/model'
import { useTab } from './panel/tabState'
import {
  adopt,
  agentCanBeAsked,
  askAgent,
  askWords,
  cannotKeep,
  context,
  goToWorst,
  handNow,
  joinPlay,
  keep,
  NO_LOAD_RUN,
  NO_WHAT_IF_SHOWN,
  NOTHING_KEPT,
  NOTHING_TO_PROVE,
  NOTHING_TO_TRY,
  noWhatIf,
  nothingInHand,
  onStage,
  playOnStage,
  plays,
  prove,
  putAside,
  stepPlay,
  takeBack,
  tryInHand,
  whatIfOfPlay,
} from './session'
import { lightChain } from './stageNotes'
import { useBottleneck } from './store'

/**
 * The Bottleneck view's own commands (ai-factory-toc.md, T7.2). `registerViewCommands` puts them in the group
 * Factory, enables each only while Bottleneck is open and lists them in the Factory menu's "Bottleneck" submenu,
 * in the palette and on the cheat sheet, in the order they have here: the six on the chords every view may use,
 * in the order of the grammar's table (docs/design/ai-factory-spec.md, 2.6), then those with no chord.
 *
 * The six chords mean in this view what they mean in every view: Shift+6 adds one of what the view makes (a thing
 * to try), Shift+8 and Shift+9 go to the previous and the next of its list, Shift+Y goes to what needs a look
 * (the bottleneck), Shift+Z does what is offered (tries the one that is picked), Shift+Q edits what is here (the number
 * the thing in hand sets).
 *
 * A command works nothing out and writes nothing itself: its body is an action of `session.ts`, of the view's
 * store or of the shell, the same one the card, the bar, the tab and the dock call. What a command adds is when
 * it can run and, when it cannot, what to do first. On screen an entry of the playbook is "a thing to try",
 * never "a play".
 */

/* ------------------------------------------------------------------ why not */

/** Why "Go to the bottleneck" cannot run while no bottleneck is named for the run on the stage. */
export const NONE_NAMED = 'No bottleneck is named for this run'
/** The same where the run keeps up and no wait is a tenth of the lead time: nothing limits what gets done (T7.2). */
export const KEEPS_UP = 'No bottleneck: it finishes what arrives'
/** "Change the number this sets" before the thing in hand has a what-if, and for one that sets no number of how many at once. */
export const TRY_IT_FIRST = 'Try it first: this changes the number its what-if sets'
export const NO_NUMBER = 'The one that is picked sets no number of how many at once'
/** The title of `bottleneck.join`, and the row of a thing to try's own menu in the tab. */
export const JOIN_TITLE = `Add this to the ${WHAT_IF_SHOWN}`
/** The title of `bottleneck.play.new`, and the picker's button at the head of the tab (./panel/Panel.tsx). */
export const NEW_PLAY_TITLE = 'Choose something to try…'
/** The title of `bottleneck.try`, and the name of its button on the bar under the stage (./Extras.tsx). */
export const TRY_TITLE = 'Try the one that is picked'
/** The title of `bottleneck.play.edit`, and the row of a thing to try's own menu in the tab. */
export const EDIT_TITLE = 'Change the number this sets'
/** `JOIN_TITLE` with nothing there to add to. */
export const NOTHING_TO_JOIN = NO_WHAT_IF_SHOWN
/** "Copy the bottleneck as text" before the text has anything to say. */
export const NOTHING_TO_COPY = 'There is nothing to copy yet'

/** The five as the commands name them (T7.2): Go to "1 Find it" … "5 Look again". */
const GO_TO: ReadonlyArray<{ id: string; of: Of; title: string; keywords: string }> = [
  { id: 'bottleneck.find', of: 1, title: 'Go to “1 Find it”', keywords: 'first identify what holds the factory back heading playbook' },
  { id: 'bottleneck.most', of: 2, title: 'Go to “2 Get the most out of it”', keywords: 'second exploit nothing bought heading playbook' },
  { id: 'bottleneck.pace', of: 3, title: 'Go to “3 Make everything else keep its pace”', keywords: 'third subordinate the rest heading playbook' },
  { id: 'bottleneck.add', of: 4, title: 'Go to “4 Add to it”', keywords: 'fourth elevate more costs money heading playbook' },
  { id: 'bottleneck.again', of: 5, title: 'Go to “5 Look again”', keywords: 'fifth has it moved begin again heading playbook' },
]

/* ------------------------------------------------------------------ the tab */

/** Brings the view's tab of the side panel forward, showing the interface when it is put away. */
function showTab(): void {
  const ui = useUI.getState()
  if (!ui.showUI) ui.setShowUI(true)
  if (ui.sidePanel !== 'view') ui.setSidePanel('view')
}

/** Opens one of the five in the tab and brings the tab forward. */
function goToHeading(of: Of): void {
  showTab()
  useBottleneck.getState().ask(of)
}

/** "Choose something to try…": the picker at the head of the playbook, every one by its heading. */
function pickPlay(): void {
  if (context() === null) {
    toast(NO_LOAD_RUN)
    return
  }
  showTab()
  useTab.getState().askPicker()
}

/* --------------------------------------------------------------- the bottleneck */

/** The shape a run's bottleneck is at; where the run keeps up, the shape most of the waiting is for. */
function namedAt(c: Constraint | null): StationId | null {
  if (c === null) return null
  return c.none === null || c.none === 'keepsUp' ? c.at : null
}

/** Why "Go to the bottleneck" has nowhere to go; undefined when it has. */
function nowhereToGo(): string | undefined {
  const c = useRun.getState().constraint
  if (namedAt(c) !== null) return undefined
  return c !== null && c.none === 'keepsUp' ? KEEPS_UP : NONE_NAMED
}

/** The shape "Go to the bottleneck" itself went to last: "again" is asked while that shape is still the one thing selected. */
let wentTo: StationId | null = null

/**
 * "Go to the bottleneck" (T7.2): selects the bottleneck of the whole run and brings it into view, and puts the
 * view's spotlight back on its chain. Asked again while the shape it went to is still the one thing selected:
 * the second line, then what has room, then round to the bottleneck. A shape a person selected, or another
 * command did (Alt+G goes by the moment), is no place in that round: the press then goes to the bottleneck.
 */
function goToBottleneck(): void {
  const c = useRun.getState().constraint
  const first = namedAt(c)
  if (c === null || first === null) return
  const stops = [...new Set([first, ...(c.second !== null ? [c.second] : []), ...c.room])]
  const graph = factoryGraph()
  const { nodeIds, edgeIds } = useUI.getState().selection
  const selected = edgeIds.length === 0 && nodeIds.length === 1 ? nodeIds[0] : null
  const here = wentTo !== null && selected !== null && graph.stations.get(wentTo)?.nodeId === selected ? stops.indexOf(wentTo) : -1
  // Each is tried in turn from the one after where it went last: a shape that is gone from the drawing is passed.
  for (let step = 1; step <= stops.length; step++) {
    const at = (here + step + stops.length) % stops.length
    if (!whatIfActions().selectStation(stops[at])) continue
    wentTo = stops[at]
    if (at === 0) lightChain()
    return
  }
}

/* ------------------------------------------------------- what the thing in hand sets */

/**
 * The what-if of the thing in hand, when the scenario has it: the one its row of the trail names; else, by the
 * session's one reading, the one that was made by it or holds exactly its changes (an example's own stands in
 * its place before it was run in this session).
 */
function whatIfInHand() {
  const { play, offer, tried } = handNow()
  if (play === null) return null
  const scenario = openScenario()
  const named = tried?.whatIf != null ? whatIfOf(scenario, tried.whatIf) : null
  return named ?? whatIfOfPlay(scenario, play.id, offer?.changes)
}

/** What "Change the number this sets" changes: a what-if that sets a number of how many at once, and the row of the tab it stands in. */
interface ToEdit {
  whatIf: WhatIf
  /** Which of the five the row stands under. */
  of: Of
  /** The row's key in the tab (`PlayRow.key`). */
  key: string
}

/**
 * What "Change the number this sets" finds (T5.4), or why it finds nothing.
 *
 * First the thing whose what-if is on the stage, when that what-if sets a number: it is what the card and the
 * row say the result of. Right after a Try the rule has moved on to the next thing in hand (T3.3, part 6), and
 * the number a person then changes is the one just tried ("for less … the cursor is offered on the play's
 * number, since the cut went too far"). With the cursor on a tried row that is the same thing: its what-if is on
 * the stage. Else the thing in hand, when the scenario has a what-if of it that sets a number (an example's own
 * stands in its place before it was run in this session); that what-if then goes on the stage.
 *
 * It asks only for a what-if that sets a number: whether the thing is offered again is no question here (a thing
 * whose own what-if is on the stage is "This what-if already has this.", and that is the one to change).
 */
function toEdit(): ToEdit | string {
  const none = noContext()
  if (none !== undefined) return none
  const staged = onStage()
  const stagedFor = playOnStage()
  if (staged !== null && stagedFor !== null && numberOf(staged.changes) !== null) {
    const row = plays().find((one) => one.play.id === stagedFor)
    const key = row ? rowKeyOf(row, whatIfsOf(openScenario()), staged.id) : null
    if (row && key !== null) return { whatIf: staged, of: row.play.of, key }
  }
  const hand = handNow()
  if (hand.play === null) return noHand() ?? reason(NOTHING_TO_TRY)
  const whatIf = whatIfInHand()
  if (!whatIf) return TRY_IT_FIRST
  return numberOf(whatIf.changes) === null ? NO_NUMBER : { whatIf, of: hand.of, key: hand.play.id }
}

/** Why "Change the number this sets" cannot run; undefined when it can. */
function nothingToEdit(): string | undefined {
  const found = toEdit()
  return typeof found === 'string' ? found : undefined
}

/**
 * The row of the tab a press of Shift+Q is about (its `PlayRow.key`): the row whose number takes the keyboard;
 * where the command can only say why, the row in hand, whose reason it says. Null: no row. A row's menu shows
 * the chord beside "Change the number this sets" on this row alone, so that a control shows the key of what it runs
 * and no row shows a key that would act on another (T7.3: no chord with two meanings that could both answer).
 */
export function rowToEdit(): string | null {
  const found = toEdit()
  return typeof found === 'string' ? (handNow().play?.id ?? null) : found.key
}

/** "Change the number this sets" (T5.4): the thing's what-if goes on the stage and the keyboard on its number in its row; ↑ and ↓ change it. */
function editInHand(): void {
  const found = toEdit()
  if (typeof found === 'string') return
  if (useRun.getState().whatIf !== found.whatIf.id) whatIfActions().putOnStage(found.whatIf.id)
  // The row's heading is unfolded without asking for the heading itself, which would take the keyboard: the
  // keyboard is the number's.
  showTab()
  useTab.getState().setFold(openScenario().id, found.of, true)
  useTab.getState().edit(found.key)
}

/* ------------------------------------------------------------------ the agent */

/** "Put this question in the chat" (T3.3, part 7): the question of the idea in hand; else the view's first suggestion. Nothing is sent. */
function ask(): void {
  const { play, offer } = handNow()
  const question = offer !== null && offer.makes === 'idea' ? (offer.ask ?? play?.name ?? '') : suggestions[0]
  askAgent(question)
}

/* ------------------------------------------------------------------ as text */

/**
 * "Copy the bottleneck as text" (T8.2): the export "The bottleneck", for a person, from its one writer. The
 * verdict it is handed is the card's and the export's: made against the record the
 * stage holds beside the run, so that with a what-if on the stage the copy begins "Still falls behind at …" as
 * they do, and the text a person copies and the file they export are one text in every state. With a what-if
 * on the stage it is handed the two counts of a line that moved too, as the export hands them: "… The line
 * moved to Coding agents: 546 in line, was 185."
 */
async function copyAsText(): Promise<void> {
  const ctx = context()
  if (!ctx) return
  let text = ''
  try {
    const said = verdict(ctx.run, ctx.graph, ctx.reader, useRun.getState().comparing?.run ?? null)
    // Where a line moved, the two counts as the card and the tab count them.
    const lines = linesNow(ctx)
    // The rows as the dock has them, with the drawing handed in: the rounds before read as in the exported file.
    text = bottleneckDocument(ctx.run, ctx.graph, ctx.reader, said, { doc: ctx.doc, scenario: ctx.scenario, trials: triedWithDrawing(), ...(lines ? { lines } : {}) })
  } catch {
    text = ''
  }
  if (text.trim() === '') {
    toast(`${NOTHING_TO_COPY}.`)
    return
  }
  try {
    await navigator.clipboard.writeText(text)
    toast('Copied the bottleneck as text.', 'success')
  } catch {
    toast('The text could not be copied: this browser does not let a page write to the clipboard.', 'error')
  }
}

/** A sentence of the session as a reason of the registry: those have no full stop (the palette and a press add their own). */
function reason(sentence: string): string
function reason(sentence: string | undefined): string | undefined
function reason(sentence: string | undefined): string | undefined {
  return sentence?.replace(/\.$/, '')
}

/** Why a command that reads the load's run cannot: there is none whole yet. */
function noContext(): string | undefined {
  return context() === null ? reason(NO_LOAD_RUN) : undefined
}

/** Why nothing is in hand, as a reason. */
function noHand(): string | undefined {
  return reason(nothingInHand())
}

/** The id of "Prove it" in the playbook (T5.3, row 1). */
const PROVE = 'prove'

/**
 * Why "Prove it" cannot run; undefined when it can. The answer is the playbook's own, for the thing to try "Prove
 * it": it fits wherever a shape is named to try (the bottleneck; where the run keeps up, the shape most of the
 * waiting is for, T5.2) and a trial of it is still to be made, and says its reason otherwise. So the command, the
 * row's button, Enter on the row and Shift+Z with it in hand can run in the same runs.
 */
function nothingToProve(): string | undefined {
  const why = noContext()
  if (why !== undefined) return why
  const row = plays().find((one) => one.play.id === PROVE)
  if (row && row.offer !== null) return undefined
  return reason(row?.not ?? NOTHING_TO_PROVE)
}

/* ---------------------------------------------------------------- the commands */

/** The commands of T7.2: the six of the grammar in the table's order, then those with no chord, in the chapter's order. */
export function bottleneckCommands(): ViewCommandDef[] {
  return [
    // Shift+6, Shift+8 and Shift+9 run whatever there is and say themselves when there is nothing: none is ever
    // greyed in this view, so none of the three keys is ever read as the plain digit (the lens is 9).
    {
      id: 'bottleneck.play.new',
      title: NEW_PLAY_TITLE,
      keys: ['Shift+6'],
      keywords: 'playbook suggestion idea add new pick list theory of constraints toc what-if empty',
      run: pickPlay,
      meta: { hint: 'Every one by its heading; what does not fit says why' },
    },
    {
      id: 'bottleneck.play.previous',
      title: 'The previous thing to try',
      keys: ['Shift+8'],
      keywords: 'playbook suggestion before back cycle cursor',
      run: () => stepPlay(-1),
      meta: { hint: 'Through those that fit' },
    },
    {
      id: 'bottleneck.play.next',
      title: 'The next thing to try',
      keys: ['Shift+9'],
      keywords: 'playbook suggestion after forward cycle cursor',
      run: () => stepPlay(1),
      meta: { hint: 'Through those that fit' },
    },
    {
      id: 'bottleneck.go',
      title: 'Go to the bottleneck',
      keys: ['Shift+Y'],
      keywords: 'constraint throughput blocked blocking holds back limits select find toc theory of constraints second line room',
      run: goToBottleneck,
      enabled: () => nowhereToGo() === undefined,
      meta: { hint: 'Selects the shape that limits what the factory gets done; again: the second line, then what has room', unavailable: nowhereToGo },
    },
    {
      id: 'bottleneck.try',
      title: TRY_TITLE,
      keys: ['Shift+Z'],
      keywords: 'playbook suggestion what-if run experiment do it first offered',
      run: () => void tryInHand(),
      enabled: () => nothingInHand() === undefined,
      meta: { hint: 'Shown alone, compared with “No what-if”', unavailable: noHand },
    },
    {
      id: 'bottleneck.play.edit',
      title: EDIT_TITLE,
      keys: ['Shift+Q'],
      keywords: 'number at once edit value more fewer what-if in hand',
      run: editInHand,
      enabled: () => nothingToEdit() === undefined,
      meta: { hint: 'Of the one that is picked: up and down change its what-if', unavailable: nothingToEdit },
    },

    // With no chord, in the palette and the Factory menu's "Bottleneck" submenu (T7.2).
    {
      id: 'bottleneck.prove',
      title: 'Prove it',
      keywords: 'trial test try rule shortage one more at once works all hours bottleneck sure',
      run: () => void prove(),
      enabled: () => nothingToProve() === undefined,
      meta: { hint: 'Three trials, one after the other; one undo takes them all back', unavailable: nothingToProve },
    },
    {
      id: 'bottleneck.worst',
      title: 'Go to the worst moment',
      keywords: 'playhead time longest line seek when',
      run: () => void goToWorst(),
      meta: { hint: 'When the line for the bottleneck was longest' },
    },
    {
      id: 'bottleneck.keep',
      title: KEEP_TITLE,
      keywords: 'part of the scenario ground round next bottleneck look again on top of',
      run: () => void keep(),
      enabled: () => cannotKeep() === undefined,
      meta: { hint: 'The change becomes the scenario’s own', unavailable: () => reason(cannotKeep()) },
    },
    {
      id: 'bottleneck.back',
      title: 'Remove the change that was kept last',
      keywords: 'undo keep on top of own change remove ground round',
      run: () => void takeBack(),
      enabled: () => (openScenario().changes?.length ?? 0) > 0,
      meta: { unavailable: reason(NOTHING_KEPT) },
    },
    {
      id: 'bottleneck.adopt',
      title: WRITE_WHAT_IF_TITLE,
      keywords: `${WRITE_WHAT_IF_FOUND_BY} diagram for real`,
      run: () => void adopt(),
      enabled: () => onStage() !== null,
      meta: { hint: WRITE_WHAT_IF_DOES, unavailable: reason(NO_WHAT_IF_SHOWN) },
    },
    {
      id: 'bottleneck.none',
      title: WITHOUT_WHAT_IF_TITLE,
      keywords: 'baseline plain as it is take off stage clear',
      run: noWhatIf,
      checked: () => useRun.getState().whatIf === null,
    },
    {
      id: 'bottleneck.join',
      title: JOIN_TITLE,
      keywords: 'join combine together both what is in hand',
      run: () => {
        const { play } = handNow()
        if (play !== null) joinPlay(play.id)
      },
      enabled: () => nothingInHand() === undefined && onStage() !== null,
      meta: { hint: 'The one that is picked joins what is there', unavailable: () => noHand() ?? reason(NOTHING_TO_JOIN) },
    },
    {
      id: 'bottleneck.aside',
      title: 'Skip this thing to try for now',
      keywords: 'put aside skip later dismiss what is in hand',
      run: () => putAside(),
      enabled: () => nothingInHand() === undefined,
      meta: { hint: 'Puts the one that is picked aside, in this browser, for this scenario', unavailable: () => noHand() ?? reason(NOTHING_TO_TRY) },
    },
    {
      id: 'bottleneck.ask',
      // A press copies the question where nobody can be asked, and the title says so as the card's button does
      // (`askWords`): ./index.ts makes the commands again when the chat's answer changes.
      title: askWords(),
      // With the words of both titles: either typed whole finds the command, whichever of the two it has now.
      keywords: 'question chat suggest idea help what would you try put copy',
      run: ask,
      meta: { hint: () => (agentCanBeAsked() ? ASK_PUTS : ASK_COPIES) },
    },
    ...GO_TO.map(
      ({ id, of, title, keywords }): ViewCommandDef => ({
        id,
        title,
        keywords,
        run: () => goToHeading(of),
      }),
    ),
    {
      id: 'bottleneck.tried',
      title: 'Show what was tried',
      keywords: 'dock table runs results compare tried list rounds trials',
      run: () => void focusDock(),
    },
    {
      id: 'bottleneck.copy',
      title: 'Copy the bottleneck as text',
      keywords: 'clipboard share paste markdown export sentence things to try',
      run: () => void copyAsText(),
      enabled: () => noContext() === undefined,
      meta: { hint: 'The verdict, the bottleneck, the things to try and what was tried', unavailable: noContext },
    },
    {
      id: 'bottleneck.card',
      title: 'Fold or unfold the card',
      keywords: 'collapse short whole stage card',
      run: () => {
        const store = useBottleneck.getState()
        store.foldCard(!store.cardFolded)
      },
    },
    {
      id: 'bottleneck.load.stream',
      title: KEEP_ARRIVING_TITLE,
      keywords: 'load work arrives sources keep sending many whole stream',
      run: () => whatIfActions().sendStream(),
      checked: () => openScenario().load === 'stream',
      meta: { hint: 'The sources keep sending' },
    },
  ]
}
