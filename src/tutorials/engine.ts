import { untoast } from '../commands/context'
import { commandUnavailable } from '../commands/meta'
import { getCommand, isEnabled, onCommandRan } from '../commands/registry'
import { useRun } from '../factory'
import { inPractice, putPractice } from '../persistence/practice'
import { useKeeping } from '../persistence/status'
import { bridge } from '../scene/bridge'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import type { DockState, FactoryView, SidePanelTab } from '../store/uiStore'
import { keyboardOutOfChat } from '../ui/agent/actions'
import { FACTORY_VIEW_INFO } from '../ui/factory/views'
import { OPTIONS } from '../ui/shapeOptions/store'
import { sidePanelIsPointedAt } from '../ui/sidePanel/away'
import { designPartOf, sideTabOf } from '../ui/tutorials/places'
import type { DesignPart } from '../ui/tutorials/places'
import { carryOut, fieldInHand } from './acts'
import { goBack, sayOpened } from './address'
import { cardOnPage, cardsOwnKey, inCard, keyboardOnLeave, toCard, toLeave } from './cardOnPage'
import { doorOf, listedDoors, whyNotListed } from './doors'
import type { Door } from './doors'
import { readFacts, shapesNamed } from './facts'
import { docksAfterRebuild, setDocks, setStage, viewsHaveSaid } from './freshStage'
import { leftAt, noteDone, noteTask, readProgress } from './progress'
import { fillRunning, runningChanged, starting } from './running'
import { NO_TUTORIAL, useTutorial } from './store'
import { told } from './told'
import { cameraRests, frame, handsFree, handsIn, handsRest, kindHeld, LIMITS, standing, until } from './waiting'
import { waitSaid } from './waitWords'
import type { ID, NodeItem } from '../model/types'
import type { Check, Facts, Place, Task, Tutorial } from './types'
import type { Held } from './waitWords'

/**
 * The engine of the tutorials: which tutorial is in hand, which of its tasks, and whether that task is done.
 *
 * A tutorial runs only in a practice session (src/persistence/practice.ts). Everywhere else `start` changes
 * nothing and answers false, and the moment the tab stops being a practice session (another diagram was asked
 * onto its stage) the tutorial ends: nothing here can touch a person's own drawing.
 *
 * The app is whole while a tutorial runs: nothing is stopped, taken back or greyed. The engine only READS the
 * app's state to see a task done: whenever the document, the interface or the run changes, and a frame after
 * every key release and every click (a menu's row and the palette run their command after the press). Never on
 * a timer. Its store (./store.ts) and its subscriptions live in modules, never in the card: the card is unmounted
 * while the interface is hidden, and the engine goes on.
 *
 * Three things it reads from files of their own: the stage as a page starts it (./freshStage.ts), its waiting
 * (./waiting.ts), and the card as it stands on the page, with the keyboard's ways into it (./cardOnPage.ts).
 */

/** The facts as the task in hand began. */
let began: Facts | null = null
/**
 * A command the task in hand names in its keys has run since the task began, for a task that says what it asks
 * of the app as it stands (`ran`): from then on the task is done the moment the app stands so.
 */
let ranSince = false
/**
 * The shape the task in hand points at, held from the moment the task begins: what is written on it may be the
 * very thing the task changes. Null for a task that points at no shape, and where none of that name was there.
 */
let pointed: ID | null = null
/**
 * The tab of the side panel that was forward, and every dock as it stood, when each task of the tutorial in hand
 * FIRST began in this page.
 */
let panels = new Map<number, { side: SidePanelTab | null; dock: Record<FactoryView, DockState> }>()
/**
 * The task as whose place in the side panel came into hand the chat was in front, and the tab it gave way to (the
 * task's own); null with none. The card says so for as long as the chat stays away.
 */
let chatPutAway: { task: Task; behind: SidePanelTab } | null = null
/**
 * The person did the task before the one in hand themselves: not at a tutorial's first task, not where the card
 * carried the keys out ("Do it for me"), and not after "Back" or "Put it back". The chat is told (`told`): only
 * then is "I did it" the person's to say.
 */
let byPerson = false
/**
 * The card carried the keys of the task in hand out ("Do it for me"): from its first key until the next task
 * begins. The app may see such a task done only a moment after its last key (a view that opens, a run, a camera
 * that comes to rest), and the card did it all the same.
 */
let byCard = false
const CHAT_PUT_AWAY = 'The chat was put away for this task: {agent.chat} brings it back.'

/** The part of the Design tab that was opened for the task in hand, whose place is in it; null where none was. */
let partOpened: DesignPart | null = null

/** Closes that part again, where it is still open: what a tutorial opened for one task is not left over the stage for the next. */
function closePartOpened(): void {
  if (partOpened !== null && useUI.getState().panels[partOpened]) useUI.getState().togglePanel(partOpened)
  partOpened = null
}
/** By the tab's button, not by the chat's key: with the keyboard on the stage that key takes the keyboard into the chat. */
const PLACE_BEHIND_CHAT = 'This task is in the Design tab: press “Design”, above the chat.'

/** A task whose place is the side panel itself, or in the panel's Design tab: that tab is where the person looks. */
function inSidePanel(task: Task): boolean {
  return ('region' in task.point && task.point.region === 'side') || sideTabOf(task.point) === 'design'
}

/**
 * The chat stands where the task points: the task's place is the side panel, and the panel shows the chat (the
 * person brought it back, or asked the agent at this task). No ring stands there then: the ring is never round
 * the chat.
 */
export function chatCoversPlace(task: Task): boolean {
  return inSidePanel(task) && useUI.getState().sidePanel === 'agent'
}

/**
 * What the card says of the chat at a task whose place is the side panel: which tab shows the place while the
 * chat covers it, and how the chat comes back while it is away because it was put away for the task. Null
 * otherwise.
 */
function chatNote(task: Task): string | null {
  if (chatCoversPlace(task)) return PLACE_BEHIND_CHAT
  return chatPutAway?.task === task ? CHAT_PUT_AWAY : null
}

/**
 * The chat is the tab the person has in front: the side panel shows it, or it was put away for a task and the
 * panel still shows the tab it gave way to (the person chose no other). So a chat that was put away is in front
 * again once a task begins whose place is not the side panel, also after "Back", "Do it for me" and "Put it back".
 */
function chatInFront(): boolean {
  const { sidePanel } = useUI.getState()
  return sidePanel === 'agent' || sidePanel === chatPutAway?.behind
}

/** Every opening, leave and end takes a new turn: an opening that was overtaken stops where it is. */
let turn = 0
let stops: Array<() => void> = []
let queued = false
/**
 * The opening that is putting the drawing back now, or doing the task for the person on the drawing it has just
 * put back ("Do it for me"), by its turn; whether a key or a press of the person's own came meanwhile, and when
 * the last one did; whether the drawing can be put back once more for it (`more`); and what the lesson's own
 * keys had open until it came (`own`). Null while the engine carries no key out.
 */
let puttingBack: { turn: number; acted: boolean; last: number; more: boolean; own: string[] } | null = null

/**
 * Whether the round that is putting the drawing back, or doing the task on it, is cut short: a key or a press of
 * the person's own came, and the drawing will be put back once more for it. Nothing more of that round is carried
 * out: the lesson's letters and its Enter would go into whatever that key opened, and the drawing they are for
 * is put back anyway.
 */
const cutShort = (): boolean => puttingBack !== null && puttingBack.acted && puttingBack.more

/**
 * Notes what the lesson's own keys have open (a name they type, a list or a dialog they open), until a key of the
 * person's own comes. The stage was set with none of these as the round began, so all the hands are in until
 * then is the lesson's own: it is not waited for as the person's, and goes when the drawing is put back once more.
 * Asked in the engine's own turn, right after a key it carried out: the page's listeners would be late for it (the
 * list of commands is opened by its key before the engine hears of that key).
 */
function noteOwn(): void {
  if (puttingBack !== null && !puttingBack.acted) puttingBack.own = handsIn()
}

/**
 * A key or a press of the person's own came (not one the engine carries out itself). While the drawing is being
 * put back it acts on a drawing that is not ready yet, so it is noted, and the drawing is put back once more
 * before the task begins. Nothing of the app is stopped for it: every key works as it always does. The page's
 * listeners say so (`watch`); at any other moment it is nothing.
 */
export function personActed(): void {
  if (puttingBack === null) return
  puttingBack.acted = true
  puttingBack.last = Date.now()
}

/** The keys that are held with another and do nothing by themselves. */
const HELD_KEYS: ReadonlySet<string> = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock'])

function held(check: Check, now: Facts, from: Facts): boolean {
  try {
    return check(now, from) === true
  } catch {
    // A check that cannot read what it asks for is not done.
    return false
  }
}

const written = (name: string): string => name.trim().toLowerCase()

/** Whether a task BEGINS by typing the name of the shape it points at: naming that shape is the task. */
function namesItsShape(task: Task): boolean {
  const first = task.keys[0]
  return first !== undefined && 'type' in first && 'shape' in task.point
}

/** A task's place that is a shape. */
type ShapePlace = Extract<Place, { shape: string }>

/** The shapes a task's place means, as the drawing stands: those of its kind where it says one, whatever is written on them; else those with its name written on them. */
function shapesMeant(point: ShapePlace): NodeItem[] {
  const { doc } = useDoc.getState()
  return point.kind === undefined ? shapesNamed({ doc }, point.shape) : Object.values(doc.nodes).filter((shape) => shape.concept === point.kind)
}

/** The shape a task means as it begins: of several its place means, the one whose name is open, else the one that is marked, else the first. */
function shapeToHold(point: ShapePlace): ID | null {
  const all = shapesMeant(point)
  const { editing, selection } = useUI.getState()
  const open = editing?.type === 'node' ? editing.id : null
  return (all.find((shape) => shape.id === open) ?? all.find((shape) => selection.nodeIds.includes(shape.id)) ?? all[0])?.id ?? null
}

/**
 * The shape a task points at, as the drawing stands; null where it is not there. It is the shape held since the
 * task began, and no other of the same name. With another name on it, it is still that shape where the task
 * points at it by its kind, where naming it is the task (the editor writes what is typed so far into the drawing
 * whenever the typing pauses) and while its name is open; pointed at by its name alone and closed with another
 * name on it, the shape of that name is gone.
 */
export function shapeInHand(task: Task): NodeItem | null {
  if (!('shape' in task.point)) return null
  // None was there as the task began: the first the place means, whenever one is there.
  if (pointed === null) return shapesMeant(task.point)[0] ?? null
  const held = useDoc.getState().doc.nodes[pointed]
  if (!held) return null
  if (task.point.kind !== undefined || written(held.label) === written(task.point.shape) || namesItsShape(task)) return held
  const { editing } = useUI.getState()
  return editing?.type === 'node' && editing.id === held.id ? held : null
}

/**
 * What a task that BEGINS by typing a shape's name says when that name is not open to type into (Enter alone,
 * Escape or a press on the stage closed it): how it is opened again. Typed all the same, the letters would be
 * the app's single keys. While the shape's options stand (an Enter on the closed name opens them): that the name
 * is typed there; while they stand over anything else, how to come back to the shape. Null while the name is
 * open, or another field has the keyboard, and for every other task.
 */
function typingNote(task: Task): string | null {
  if (!namesItsShape(task)) return null
  const ui = useUI.getState()
  const options = ui.dialog === OPTIONS
  if (!options && (ui.editing !== null || fieldInHand() !== null)) return null
  const shape = shapeInHand(task)
  if (!shape) return null
  const marked = ui.selection.edgeIds.length === 0 && ui.selection.nodeIds.length === 1 && ui.selection.nodeIds[0] === shape.id
  const name = shape.label.trim()
  const which = name === '' ? 'with no name' : `named ${name}`
  if (options) {
    return marked
      ? 'Its options are open. Type the name in the field "Name" and press Enter, or press Esc to close them.'
      : `The options that are open are not of the shape ${which}. Press Esc to close them, select that shape and press {edit.text}.`
  }
  return marked ? 'The name is closed. Press {edit.text} to open it again.' : `The name is closed. Select the shape ${which} and press {edit.text} to open it again.`
}

/**
 * What the card says under the sentence: why the first command the task's keys run cannot run now, or how the
 * name it asks for is opened again. Null when the task can be done as said.
 */
function noteFor(task: Task): string | null {
  for (const act of task.keys) {
    if (!('run' in act)) continue
    const command = getCommand(act.run)
    return command && !isEnabled(command) ? (commandUnavailable(act.run) ?? null) : null
  }
  return typingNote(task)
}

/**
 * The one sentence where the task cannot be done as the app stands: the interface is another than the
 * tutorial's, the view or the mode another than the task says it is done in, the shape it points at is gone, or
 * the drawing is not what the task says it builds on (`ground`: said in the task's own sentence).
 */
function amissFor(tutorial: Tutorial, task: Task): string | null {
  const ui = useUI.getState()
  if (ui.appMode !== tutorial.app) return `This task is done in the ${tutorial.app === 'factory' ? 'AI factory' : 'Basic'} interface.`
  if (tutorial.app === 'factory' && task.where?.view !== undefined && ui.factoryView !== task.where.view) return `This task is done in ${FACTORY_VIEW_INFO[task.where.view].name}.`
  if (task.where?.mode !== undefined && ui.viewMode !== task.where.mode) return `This task is done in ${task.where.mode === '3d' ? '3D' : '2D'}.`
  if ('shape' in task.point && shapeInHand(task) === null) return 'The shape this task needs is gone.'
  if (task.ground !== undefined && began !== null && !held(task.ground.holds, readFacts(tutorial), began)) return task.ground.say
  return null
}

function stopWatching(): void {
  for (const stop of stops) stop()
  stops = []
}

/** Asks once more, after whatever is changing now has changed. */
function soon(): void {
  if (queued) return
  queued = true
  queueMicrotask(() => {
    queued = false
    check()
  })
}

function watch(): void {
  stopWatching()
  stops = [
    // Another diagram on the stage is the end of the practice session, and of the tutorial with it.
    useDoc.subscribe(() => (inPractice() ? soon() : end())),
    // A practice session can end with the drawing where it is (the tab is linked to a workspace): persistence says so.
    useKeeping.subscribe(() => {
      if (!inPractice()) end()
    }),
    useUI.subscribe(soon),
    useRun.subscribe(soon),
    // A command that ran and changed nothing the state shows: the task that asks for it may be done all the same.
    onCommandRan(commandRan),
  ]
  if (typeof window === 'undefined') return
  // A frame after a key release and a click: a menu's row and the palette run their command after the press.
  const afterInput = (): void => void frame().then(check)
  // A key or a press of the person's own (the browser says which are: the engine's own are not): noted while the
  // drawing is being put back. A key that is held goes on from a press that came before. A press in the card
  // does nothing to the drawing; a key that comes with the keyboard there is the card's only where a control of
  // the card answers it itself (`cardsOwnKey`): every other goes on to the app, and is heard as from anywhere.
  const onKey = (event: KeyboardEvent): void => {
    if (event.isTrusted && !event.repeat && !HELD_KEYS.has(event.key) && !cardsOwnKey(event)) personActed()
  }
  const onPress = (event: Event): void => {
    if (event.isTrusted && !inCard(event.target)) personActed()
  }
  window.addEventListener('keyup', afterInput, true)
  window.addEventListener('click', afterInput, true)
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('pointerdown', onPress, true)
  stops.push(() => {
    window.removeEventListener('keyup', afterInput, true)
    window.removeEventListener('click', afterInput, true)
    window.removeEventListener('keydown', onKey, true)
    window.removeEventListener('pointerdown', onPress, true)
  })
}

/** Whether the card is on the page, or cannot be: there is no page, or the interface is hidden. */
function cardIsUp(): boolean {
  if (typeof document === 'undefined') return true
  const { showUI, presenting } = useUI.getState()
  return !showUI || presenting || cardOnPage()
}

const mine = (taken: number): boolean => taken === turn && inPractice() && useTutorial.getState().phase !== 'none'

/**
 * Waits until the person has let go of what `theirs` names, with no limit (`handsFree`); with none of it in hand
 * nothing is waited for. For as long as it waits they are told so in the app's ordinary voice: `says` gives the
 * sentence for what they hold now (null: nothing is promised). The voice lets a message go by itself after a few
 * seconds, and keeps one up, said once, that is said again meanwhile (`toast` of src/store/uiStore.ts; the page
 * keeps what the store holds: `dueAt` of src/ui/chrome/toastList.ts): so it is said in every frame in which they
 * hold something, and taken back as the waiting ends. What follows when they let go is then what they were told.
 */
async function untilLetGo(theirs: () => string[], says: (held: Held) => string | null): Promise<void> {
  let said: string | null = null
  const holds = (): boolean => {
    const held = kindHeld(theirs())
    if (held === null) return false
    const words = says(held)
    if (said !== null && said !== words) untoast(said)
    if (words !== null) useUI.getState().toast(words, 'info')
    said = words
    return true
  }
  if (!holds()) return
  await handsFree(holds)
  if (said !== null) untoast(said)
}

/**
 * Opens a tutorial: the practice drawing built anew and put on the stage; the stage set as a browser that
 * remembers nothing would start it; the camera on the whole drawing; and the first task begun once the camera
 * rests (else the framing itself would do a task that asks for a zoom). `then`: what the engine carries out
 * itself on that drawing once the task has begun ("Do it for me": the task's own keys); it is of the same round,
 * and its answer is the opening's.
 */
async function open(tutorial: Tutorial, taken: number, at = 0, then?: (index: number) => Promise<boolean>): Promise<boolean> {
  const mineToNote = { turn: taken, acted: false, last: 0, more: true, own: [] as string[] }
  // Read before the stage is set as a page starts it: the chat that was in front is in front again afterwards.
  // The keyboard leaves it all the same: the tasks' keys are carried out through whatever has the keyboard, and
  // the chat's message box would take them as a message, and send it at Enter.
  const chatForward = chatInFront()
  keyboardOutOfChat()
  try {
    for (let round = 0; ; round++) {
      puttingBack = mineToNote
      mineToNote.acted = false
      mineToNote.more = round < LIMITS.again
      mineToNote.own = []
      const index = await putBackOnce(tutorial, taken, at)
      if (index === null) return false
      if (!cutShort()) {
        beginTask(index, true, chatForward)
        if (then === undefined) return true
        const did = await then(index)
        if (!cutShort()) return did
        if (!mine(taken)) return false
        // The card stands as while the drawing is put back, which it will be once more: its buttons wait.
        nowOpening(tutorial, index)
      }
      // A key or a press of the person's own came while the drawing was being put back, or the task done on it:
      // it acted on a drawing that was not ready, and the round was cut short there (`cutShort`). Once the hands
      // have been still for a moment the drawing is put back once more: keys that come in a row are answered
      // together. A hand that never rests holds nothing up for good: it is waited for a moment only each time,
      // and after a few times the round is carried through and the task begins all the same. But what they took
      // into their hands meanwhile (a dialog, a name they are typing) is waited for until they let go of it:
      // putting the drawing back sets the stage with none of these, and would close it under their hands. What
      // the lesson's own keys had open as their key came (`noteOwn`) is not theirs: it goes with that putting
      // back, unwaited for.
      await handsRest(mineToNote)
      const theirs = (): string[] => handsIn().filter((held) => !mineToNote.own.includes(held))
      // Meanwhile the card says what it waits for, in place of "Putting the drawing back", and the app says so too.
      await untilLetGo(theirs, (held) => {
        if (!mine(taken)) return null
        if (useTutorial.getState().waitsFor !== held) useTutorial.setState({ waitsFor: held })
        return waitSaid(tutorial.title, held, true)
      })
      if (!mine(taken)) return false
    }
  } finally {
    if (puttingBack === mineToNote) puttingBack = null
  }
}

/**
 * The tutorial stands at "opening": the card's head says the task asked for while the drawing is put back, and
 * its buttons wait. The same task beginning again is not said again; another task is said as it begins, and
 * nothing is said meanwhile. "Leave" can be pressed all the while: where Escape moved the keyboard to it, the
 * card goes on saying what Enter and Escape do there. Answers whether this tutorial was in hand already.
 */
function nowOpening(tutorial: Tutorial, task: number): boolean {
  const was = useTutorial.getState()
  const again = was.tutorial?.id === tutorial.id
  useTutorial.setState({ ...NO_TUTORIAL, tutorial, phase: 'opening', task, ...(again ? { begun: was.begun, finished: was.finished, said: was.said === task ? task : null, asking: was.asking && keyboardOnLeave() } : {}) })
  return again
}

/**
 * Puts the practice drawing and the stage back as the task asked for begins, once. Answers the task that is to
 * begin (an earlier one where a task before could not be carried out); null where nothing may be put back, or
 * the opening was overtaken.
 */
async function putBackOnce(tutorial: Tutorial, taken: number, at: number): Promise<number | null> {
  if (!inPractice() || !putPractice(tutorial.drawing())) return null
  began = null
  ranSince = false
  pointed = null
  const last = Math.max(0, Math.min(at, tutorial.tasks.length - 1))
  const again = nowOpening(tutorial, last)
  if (!again) panels = new Map()
  runningChanged()
  watch()
  if (!again) sayOpened(tutorial.id)
  setStage(tutorial)
  // A view says how its dock starts as its folder loads: every view on the strip has said so first. The views
  // load whatever the interface, so a tutorial of Basic leaves the docks as a fresh browser has them too.
  await until(viewsHaveSaid)
  if (!mine(taken)) return null
  setDocks(tutorial)
  // The card first: the stage frames a drawing clear of what floats on it.
  await until(() => cardIsUp() && (typeof document === 'undefined' || bridge.camera !== null))
  if (!mine(taken)) return null
  bridge.camera?.fit('all', { animate: false })
  await cameraRests()
  if (!mine(taken)) return null
  // The tasks before the one asked for are carried out by their own keys, each seen done before the next: the
  // drawing is then as that task begins. Where one does not come about the tutorial stands at that task.
  let index = 0
  while (index < last && (await carried(tutorial, index, taken))) index++
  if (!mine(taken)) return null
  if (index > 0) {
    await cameraRests()
    if (!mine(taken)) return null
  }
  return index
}

/**
 * Carries one task out by its keys and waits, with the limit, until the app says it is done: its checks held
 * one after another since its keys began. False where a key could not be carried out or the task was not seen done.
 */
async function carried(tutorial: Tutorial, index: number, taken: number): Promise<boolean> {
  const task = tutorial.tasks[index]
  const from = readFacts(tutorial)
  const checks = Array.isArray(task.done) ? task.done : [task.done]
  let reached = 0
  /** A command the task's keys name has run since they began; and the app has stood as the task asks since then. */
  let since = false
  let ran = false
  const done = (): boolean => {
    if (ran) return true
    const now = readFacts(tutorial)
    if (since && standsAsAsked(task, now, from)) ran = true
    while (reached < checks.length && held(checks[reached], now, from)) reached++
    return ran || reached >= checks.length
  }
  // What holds for a moment only (an export begins, then ends) is seen as the stores change, not a frame later.
  // And a command that ran where the app already stood as the task asks changes nothing: it is heard of instead,
  // and the app is asked from then on (the command may still be moving the view as it has run).
  const stopSeeing = [
    useDoc.subscribe(done),
    useUI.subscribe(done),
    useRun.subscribe(done),
    onCommandRan((id) => {
      if (!namesCommand(task, id)) return
      since = true
      done()
    }),
  ]
  // The round goes on while the opening is the one in hand and no key of the person's own has cut it short.
  const goesOn = (): boolean => mine(taken) && !cutShort()
  // What a key opens a frame late (a row of the lesson's own list runs after its Enter) is noted as the task is waited for.
  const seenDone = (): boolean => {
    noteOwn()
    return done()
  }
  try {
    if (!(await carryOut(task.keys, until, goesOn, noteOwn))) return false
    return (await until(() => !goesOn() || seenDone())) && goesOn()
  } finally {
    for (const stop of stopSeeing) stop()
  }
}

/**
 * A task begins. `rebuilt`: the drawing and the stage were just put back for it (it is not the task before that
 * was done by hand); `chatForward`: the chat was in front as that putting back began.
 */
function beginTask(index: number, rebuilt = false, chatForward = false): void {
  const { tutorial } = useTutorial.getState()
  const task = tutorial?.tasks[index]
  if (!tutorial || !task) return
  // It begins by the person's own hand where the task before was done (no rebuild) and the card did not do it.
  byPerson = !rebuilt && !byCard
  byCard = false
  // After a rebuild the side panel shows the tab that was forward when this task first began, and a dock that
  // stood open then is open again: a view brings its own tab forward, and opens its dock by itself, only the
  // first time in a page, and the rebuild has set both as a page starts. So the keys of the tasks before, carried
  // out again, would leave them otherwise than they first did. Only after a rebuild: where the task begins by
  // the person's own hand, the panel and the docks are as the person has them.
  const first = panels.get(index)
  const ui = useUI.getState()
  // The chat is never remembered as a task's tab, and it is never taken from a person who is reading in it: in
  // front as the task begins, or as the drawing began to be put back, it stays or comes back in front.
  const chat = rebuilt ? chatForward : chatInFront()
  if (first === undefined) panels.set(index, { side: chat ? null : ui.sidePanel, dock: ui.dock })
  else if (rebuilt) {
    if (!chat && first.side !== null && ui.sidePanel !== first.side) useUI.setState({ sidePanel: first.side })
    const checks = Array.isArray(task.done) ? task.done : [task.done]
    const facts = readFacts(tutorial)
    const docks = docksAfterRebuild(ui.dock, first.dock, (opened) => {
      const so = { ...facts, ui: { ...facts.ui, dock: opened } }
      return checks.every((check) => held(check, so, so))
    })
    if (docks !== ui.dock) useUI.setState({ dock: docks })
  }
  // But a task whose place is the side panel itself brings its own tab forward (the ring stands round that
  // place, never round the chat), and the card says how the chat comes back.
  const ownTab = inSidePanel(task)
  const forward: SidePanelTab = ownTab ? (first?.side ?? 'design') : 'agent'
  chatPutAway = chat && ownTab ? { task, behind: forward } : null
  if (chat && useUI.getState().sidePanel !== forward) useUI.setState({ sidePanel: forward })
  // A panel the person put away comes back, as it was, for a task whose place is the panel or in one of its
  // tabs: what the card names is on the screen. The ONE call that brings it (src/ui/sidePanel/away.ts).
  const placeTab = sideTabOf(task.point)
  if (ownTab || placeTab !== null) sidePanelIsPointedAt()
  // A place that is in one tab of the side panel is on the page only while the panel shows that tab: the tab comes
  // forward as the task begins, whatever the panel showed.
  if (placeTab !== null && useUI.getState().sidePanel !== placeTab) useUI.setState({ sidePanel: placeTab })
  // And a place in a part of the Design tab only while that part is open. Where nothing brought it (a narrow
  // window keeps the panel away), the part is opened for the task, and floats over the stage as a view's tab does;
  // it is closed again as a task begins whose place is elsewhere: the stage is the next task's whole.
  const part = designPartOf(task.point)
  if (part !== partOpened) closePartOpened()
  if (part !== null && !useUI.getState().panels[part]) {
    useUI.getState().togglePanel(part)
    partOpened = part
  }
  pointed = 'shape' in task.point ? shapeToHold(task.point) : null
  began = readFacts(tutorial)
  ranSince = false
  useTutorial.setState((was) => ({
    phase: 'task',
    task: index,
    got: 0,
    note: noteFor(task) ?? chatNote(task),
    amiss: amissFor(tutorial, task),
    doing: false,
    // Escape moved the keyboard to "Leave" while the drawing was being put back, and it is there still.
    asking: rebuilt && was.asking && keyboardOnLeave(),
    // Said once as it begins: the same task beginning again after a rebuild is not said again.
    begun: was.said === index ? was.begun : was.begun + 1,
    said: index,
  }))
  noteTask(tutorial.id, index + 1)
}

function taskDone(): void {
  const { tutorial, task: index } = useTutorial.getState()
  const task = tutorial?.tasks[index]
  if (!tutorial || !task) return
  const before = task.then ?? null
  if (index + 1 < tutorial.tasks.length) {
    // The next task begins at once.
    useTutorial.setState((was) => ({ before, finished: was.finished + 1 }))
    beginTask(index + 1)
    return
  }
  began = null
  ranSince = false
  pointed = null
  noteDone(tutorial.id)
  useTutorial.setState((was) => ({ phase: 'ended', before, note: null, amiss: null, doing: false, asking: false, got: 0, finished: was.finished + 1 }))
}

/**
 * Whether a command is one a task may be done by, by itself: the task says what it asks of the app as it stands
 * (`ran`), and its keys name that command. For a task whose key may change nothing the state shows.
 */
function namesCommand(task: Task, id: string): boolean {
  return task.ran !== undefined && task.keys.some((act) => 'run' in act && act.run === id)
}

/** Whether the app stands as such a task asks of it (`ran`). False for a task that says no such thing. */
function standsAsAsked(task: Task, now: Facts, from: Facts): boolean {
  return task.ran !== undefined && held(task.ran, now, from)
}

/**
 * A command ran, after it ran. Where it is the task's own (`namesCommand`), the task is done the moment the app
 * stands as the task asks (`ran`): now, or at any moment after. The command may still be moving the view as it
 * has run (a fit glides for a moment, and a shape that was off the stage is still off it), and a move that only
 * pans changes nothing a store holds: so the app is asked once more when the view has come to rest.
 */
function commandRan(id: string): void {
  const { tutorial, phase, task: index } = useTutorial.getState()
  const task = tutorial?.tasks[index]
  if (!tutorial || !task || phase !== 'task' || began === null || !inPractice() || !namesCommand(task, id)) return
  ranSince = true
  check()
  if (ranSince) void cameraRests(standing).then(check)
}

/** Asks whether the task in hand is done, and goes on when it is. */
export function check(): void {
  const { tutorial, phase, task: index, got, note, amiss } = useTutorial.getState()
  if (!tutorial || phase !== 'task' || began === null) return
  if (!inPractice()) {
    end()
    return
  }
  const task = tutorial.tasks[index]
  const checks = Array.isArray(task.done) ? task.done : [task.done]
  const now = readFacts(tutorial)
  let reached = got
  while (reached < checks.length && held(checks[reached], now, began)) reached++
  // Done by what it changed; or, its own command having run since it began, by the app standing as it asks.
  if (reached >= checks.length || (ranSince && standsAsAsked(task, now, began))) {
    taskDone()
    return
  }
  const says = noteFor(task) ?? chatNote(task)
  const wrong = amissFor(tutorial, task)
  if (reached !== got || says !== note || wrong !== amiss) useTutorial.setState({ got: reached, note: says, amiss: wrong })
}

/** Every start that is asked for takes a number: one whose lesson comes late knows that a later one was asked for. */
let asks = 0

/** What a person is told where a tutorial's lesson did not load. */
const notOpened = (door: Door): string => `The tutorial “${door.title}” could not be opened. Choose it from the list to try again.`

/**
 * A tutorial's lesson did not load (the network is down, or the build was replaced under the page). Nothing was
 * put on the stage and no tutorial came into hand. One sentence says so, as the page says that there is no
 * tutorial of a name (src/ui/tutorials/mount.tsx): a message that goes by itself and lets a press through to
 * the list, which opens to choose the tutorial again. While a practice drawing is being put back the list stays
 * shut, as by every other door to it (src/ui/tutorials/commands.ts): the stage is being set as a page starts it.
 */
function lessonDidNotLoad(door: Door): void {
  const ui = useUI.getState()
  ui.toast(notOpened(door), 'info')
  const { phase } = useTutorial.getState()
  if (phase === 'opening') return
  ui.openDialog('tutorials')
  if (phase === 'none') backOnceListCloses()
}

/**
 * No tutorial is in hand, so there is no card and no "Leave": the list is all the person has of the tutorials.
 * Closed with nothing chosen, a tab that a tutorial took from an example goes back to the address it had, as
 * "Leave" takes it there (./address.ts). A tab of a tutorial's own has no such address: it stays as it is.
 */
function backOnceListCloses(): void {
  const asked = asks
  const stop = useUI.subscribe((ui) => {
    if (ui.dialog === 'tutorials') return
    stop()
    // A row that is chosen closes the list and asks for its tutorial in the same press: looked at after that press.
    queueMicrotask(() => {
      if (asks === asked && inPractice()) goBack()
    })
  })
}

/** A tutorial's lesson loaded. Where it was chosen again while the sentence that it could not be opened is still up, the sentence is let go of. */
function lessonLoaded(door: Door): void {
  const ui = useUI.getState()
  const stale = ui.toasts.find((toast) => toast.message === notOpened(door))
  if (stale) ui.dismissToast(stale.id)
}

/**
 * Starts a tutorial in this tab, which must be a practice session: anywhere else nothing is changed and the
 * answer is false. It opens at the task asked for (1 is the first); with none asked, at the task it was left
 * at; else at its first. The tasks before that one are carried out by their keys on the practice drawing.
 * Where its lesson does not load the answer is false as well, and the person is told (`lessonDidNotLoad`).
 */
export async function start(id: string, task?: number): Promise<boolean> {
  if (!inPractice()) return false
  const door = doorOf(id)
  if (!door || door.load === null || whyNotListed(door) !== null) return false
  // The turn is taken once the lesson is here: until then an opening that is under way goes on, and it is not
  // stopped for a lesson that does not load. This start gives way to a later one, and to whatever took a turn
  // meanwhile (a button of the card, the end of the session).
  const asked = ++asks
  const before = turn
  // What the person's hands were in as the lesson was asked for. Nothing, where the page asks for the tutorial
  // its address names: it says so before a key can come, and this engine was still on its way then.
  const stood = starting() ? [] : handsIn()
  let tutorial: Tutorial | null = null
  try {
    tutorial = await door.load()
  } catch {
    // Said below, and only where this start is still the last thing asked for: a later one has the word.
  }
  // What they took into their hands while the lesson was on its way is theirs: no stage is set under it, and no
  // list takes its place. The lesson starts once they have let go of it, and they are told so meanwhile, where
  // it is this lesson that will start then; what stood as they asked goes as ever.
  const tookMeanwhile = (): string[] => handsIn().filter((held) => !stood.includes(held))
  const title = tutorial?.title
  const starts = (): boolean => asked === asks && before === turn && inPractice()
  await untilLetGo(tookMeanwhile, (held) => (title !== undefined && starts() ? waitSaid(title, held, false) : null))
  if (!starts()) return false
  if (tutorial === null) {
    lessonDidNotLoad(door)
    return false
  }
  lessonLoaded(door)
  const first = task !== undefined && Number.isFinite(task) ? Math.round(task) : (leftAt(id) ?? 1)
  return open(tutorial, ++turn, Math.max(1, Math.min(first, tutorial.tasks.length)) - 1)
}

/** The task in hand, while one is and the engine is not at work on it. */
function inHand(): { tutorial: Tutorial; index: number; task: Task } | null {
  const { tutorial, phase, task: index, doing } = useTutorial.getState()
  const task = tutorial?.tasks[index]
  return tutorial && task && phase === 'task' && !doing && inPractice() ? { tutorial, index, task } : null
}

/**
 * The task a press of one of the card's buttons was made at (0 is the first), where the caller knows; else the
 * task in hand. A press of the pointer closes a name that is being typed, and the name is kept: that may do the
 * task the press was made at, and the task in hand is then the next. The button is still that task's.
 */
function pressedAt(now: { index: number }, asked: number | undefined): number {
  return asked !== undefined && Number.isInteger(asked) && asked >= 0 && asked < now.index ? asked : now.index
}

/** "Put it back": the practice drawing and the stage as the task in hand begins. */
export function putBack(asked?: number): void {
  const now = inHand()
  if (now) void open(now.tutorial, ++turn, pressedAt(now, asked))
}

/** "Back": the task before, the practice drawing as that task begins. */
export function back(asked?: number): void {
  const now = inHand()
  const index = now ? pressedAt(now, asked) : 0
  if (now && index > 0) void open(now.tutorial, ++turn, index - 1)
}

/**
 * "Do it for me": the drawing is first put back as the task begins, then the app carries the task's keys out
 * through its own commands while the person watches, and goes on. It ends the same from any state: a key of the
 * person's own that comes meanwhile ends the task's keys as it ends a putting back, and both are done once more
 * when the hands have let go. A task with no keys is the person's own. `asked` is the task the button was
 * pressed at (0 is the first), where the caller knows.
 */
export async function doIt(asked?: number): Promise<boolean> {
  const now = inHand()
  if (!now) return false
  // The press itself may have done the task it was made at (it closes a name that was half typed, and the name
  // is kept). That task is the one asked for: it is put back as it begins and done by its keys, so the end is the
  // same as from any other state, and the task after it is not done unasked.
  const index = pressedAt(now, asked)
  const task = now.tutorial.tasks[index]
  if (task.keys.length === 0) return false
  const taken = ++turn
  return open(now.tutorial, taken, index, async (stands) => {
    // It stands at an earlier task where one before could not be carried out: that one is then in hand.
    if (stands !== index) return false
    useTutorial.setState({ doing: true })
    byCard = true
    let carriedOut = false
    try {
      const goesOn = (): boolean => mine(taken) && useTutorial.getState().phase === 'task' && !cutShort()
      carriedOut = await carryOut(task.keys, until, goesOn, noteOwn)
      return carriedOut
    } finally {
      if (taken === turn && useTutorial.getState().doing) useTutorial.setState({ doing: false })
      // Keys that could not all be carried out did no task: what the person does from there is their own doing.
      if (taken === turn && !carriedOut) byCard = false
    }
  })
}

/**
 * Leaves the tutorial. The task is remembered. A tab that held nothing of a person's before goes back to the
 * address it had; in a tab of the tutorial's own the practice drawing stays and the card folds.
 */
export function leave(): void {
  const { tutorial, phase, task } = useTutorial.getState()
  if (phase === 'none') return
  turn++
  // Left while the drawing was being put back (it can be left at every moment): the putting back stops where it
  // is, the task that was being opened is the one remembered, as the card says it, and "Continue" opens it anew.
  if (phase === 'opening' && tutorial) noteTask(tutorial.id, task + 1)
  if (goBack()) return
  if (phase !== 'ended') useTutorial.setState({ phase: 'left', note: null, amiss: null, doing: false, asking: false, waitsFor: null })
}

/** Goes on with a tutorial that was left, in the page it was left in. */
export function resume(): void {
  const { tutorial, phase } = useTutorial.getState()
  if (!tutorial || phase !== 'left') return
  if (!inPractice()) {
    end()
    return
  }
  // Left before its first task began: it opens anew.
  if (began === null) {
    void open(tutorial, ++turn, useTutorial.getState().task)
    return
  }
  useTutorial.setState({ phase: 'task' })
  check()
}

/** The tutorial ends where it stands: the card and the ring go, what was remembered stays, nothing is carried out. */
export function end(): void {
  if (useTutorial.getState().phase === 'none') return
  turn++
  stopWatching()
  began = null
  ranSince = false
  pointed = null
  panels = new Map()
  chatPutAway = null
  closePartOpened()
  byPerson = false
  byCard = false
  useTutorial.setState({ ...NO_TUTORIAL })
  runningChanged()
}

/** The next tutorial of the list that is not finished; null with none. */
export function nextDoor(): Door | null {
  const { done } = readProgress()
  const now = useTutorial.getState().tutorial?.id
  return listedDoors().find((door) => door.id !== now && !done.includes(door.id)) ?? null
}

/** Asks the browser to close the tab. Where it refuses, the card says that the tab can be closed. */
export function closeTab(): void {
  if (typeof window === 'undefined') return
  window.close()
  void frame().then(() => useTutorial.setState({ closeRefused: true }))
}

fillRunning({
  running: () => useTutorial.getState().phase !== 'none',
  toCard,
  toLeave,
  opening: () => useTutorial.getState().phase === 'opening',
  startHere: (id, task) => {
    if (!inPractice()) return false
    void start(id, task)
    return true
  },
  told: () => told(byPerson, nextDoor),
})
