import { nameInMarksWhole } from '../api/labelSaid'
import { MOST_TUTORIAL_LINE, TASK_IN_HAND } from '../api/tutorialMark.mjs'
import { getCommand, onCommandRan } from '../commands/registry'
import { openScenario, useRun } from '../factory'
import { conceptById, KINDS } from '../model/defaults'
import type { NodeItem } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { viewRow } from '../ui/factory/viewList'
import { FACTORY_VIEW_INFO } from '../ui/factory/views'
import { selectionTitle, shapeName } from '../ui/inspector/summary'
import { wayBack } from './address'
import { FOOT_WORDS, footButtons, nextWords } from './cardFoot'
import type { FootButton } from './cardFoot'
import type { Door } from './doors'
import { runningChanged } from './running'
import type { Told } from './running'
import { useTutorial } from './store'
import type { Act, Task } from './types'
import { chordAsText, keyOf, wordsAsText } from './words'

/**
 * What is said of the tutorial in hand to somebody who is asked about it: its title, every task's sentence with
 * the keys that do it, which task is in hand, what the card says under it, and what the app shows at this moment.
 * Plain text, line by line, made here and nowhere else. Three readers: the chat's turn about a tutorial (through
 * `told` of ./running.ts), "Copy the question" for a person with no agent, and the page's handle, by which a
 * walk reads what an agent is told.
 *
 * The tab makes it, never the server: a lesson reads the app, and a key reads otherwise on each machine. It says
 * what to do and what a done task showed, never why: the lessons have no such sentence.
 */

/** The title of the command that ran last since the task in hand began; null with none. */
let ranLast: string | null = null
/**
 * The list of commands itself, from the stage and from inside a field: opening it says nothing of what the person
 * did, so it is never "the last command that ran" (the command chosen from it is, once it has run).
 */
const THE_LIST_ITSELF: readonly string[] = ['help.palette', 'help.palette.fromField']

onCommandRan((id) => {
  if (THE_LIST_ITSELF.includes(id)) return
  const title = getCommand(id)?.title
  if (title && useTutorial.getState().phase === 'task') ranLast = title
})

// A task begins, or none is in hand any more: no command has run since. And the chat follows the tutorial
// through ./running.ts: it is told whenever what is said here may read otherwise (the card begins or ends
// carrying a task's keys out, too).
useTutorial.subscribe((now, was) => {
  const another = now.tutorial !== was.tutorial || now.phase !== was.phase || now.task !== was.task
  if (another) ranLast = null
  if (another || now.doing !== was.doing) runningChanged()
})

/** One thing the keyboard does for a task, in words: a command by the key that works now and its title. */
export function actAsText(act: Act): string {
  if ('run' in act) {
    const title = getCommand(act.run)?.title ?? act.run
    const chord = keyOf(act.run)
    return chord ? `press ${chordAsText(chord)} (“${title}”)` : `choose “${title}” from the list of commands`
  }
  if ('select' in act) {
    const names = (Array.isArray(act.select) ? act.select : [act.select]).map(nameInMarksWhole)
    return names.length === 1 ? `select the shape named ${names[0]}` : `select the shapes named ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  }
  if ('type' in act) return `type “${act.type}”`
  return `press ${chordAsText(act.press)}`
}

/** How often an act comes one after another before it is said once with its count: twice reads well as it is. */
const SAID_ONCE_FROM = 3

/** The keys of a task in words, one act after another: an act that comes three times or more in a row is said once, with how often. */
function keysAsText(keys: readonly Act[]): string {
  const said: Array<{ act: string; times: number }> = []
  for (const act of keys.map(actAsText)) {
    const last = said.at(-1)
    if (last?.act === act) last.times++
    else said.push({ act, times: 1 })
  }
  return said.flatMap(({ act, times }) => (times < SAID_ONCE_FROM ? Array.from({ length: times }, () => act) : [`${act} ${times} times`])).join(', then ')
}

/** A sentence that ends as a sentence: a full stop is added where it has no end of its own. */
function ended(text: string): string {
  const said = text.trim()
  return /[.!?…:]$/.test(said) ? said : `${said}.`
}

/**
 * A task's line: its number, the card's sentence, the keys that do it, and whether it is done or in hand. Where
 * that is longer than a line the keys go on a line of their own that names the task again, with the mark: broken
 * anywhere, "Done." or the mark of the task in hand could stand alone between two tasks, and nobody could tell
 * which of them it marks.
 */
function taskLines(task: Task, number: number, state: 'done' | 'inHand' | 'toCome'): string[] {
  const say = `${number}. ${ended(wordsAsText(task.say))}`
  const keys = keysAsText(task.keys)
  const mark = state === 'done' ? ' Done.' : state === 'inHand' ? ` ${TASK_IN_HAND}.` : ''
  if (keys === '') return [`${say}${mark}`]
  const whole = `${say} Keys: ${keys}.${mark}`
  return whole.length <= MOST_TUTORIAL_LINE ? [whole] : [say, `Keys of task ${number}: ${keys}.${mark}`]
}

/** Where a task is done, for a task that can only be done in one view or one mode; null for every other. */
function whereAsText(task: Task): string | null {
  const view = task.where?.view === undefined ? null : `the ${FACTORY_VIEW_INFO[task.where.view].name} view`
  const mode = task.where?.mode === undefined ? null : task.where.mode === '3d' ? '3D' : 'the flat (2D) view'
  const where = [view, mode].filter((part) => part !== null)
  return where.length === 0 ? null : `It is done in ${where.join(', in ')}.`
}

/** What a shape is, in a word or two: the concept it was made from by its own name ("AI agent"), else its kind. */
function kindOf(node: NodeItem): string {
  return conceptById(node.concept)?.name ?? KINDS[node.kind].name.toLowerCase()
}

function counted(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}

/** What is selected, as the lessons' own checks read it. */
function selectedAsText(): string {
  const { doc } = useDoc.getState()
  const { nodeIds, edgeIds } = useUI.getState().selection
  if (nodeIds.length === 0 && edgeIds.length === 0) return 'nothing'
  const one = nodeIds.length === 1 && edgeIds.length === 0 ? doc.nodes[nodeIds[0]] : undefined
  if (one) return `the ${kindOf(one)} ${nameInMarksWhole(shapeName(one))}`
  if (nodeIds.length === 0 && edgeIds.length === 1) return 'a connector'
  return selectionTitle(nodeIds.length, edgeIds.length)
}

/** In Story: the scenario in hand, how many steps it tells and where the stage stands, for who is asked how a story is built. */
function storyNow(): string {
  const { name, steps } = openScenario()
  const { beat } = useRun.getState()
  const told = steps.length === 0 ? 'which has no steps yet' : `a story of ${counted(steps.length, 'step')}`
  // With no steps the stage steps through what the work does by itself: a stop of that path is no step of a story.
  const at = beat < 0 ? 'the start' : steps.length === 0 ? `stop ${beat + 1} of the work's own path` : `step ${beat + 1}`
  return `In hand: the scenario ${nameInMarksWhole(name)}, ${told}. The stage is at ${at}.`
}

/** What the app shows now, in six lines at the most. */
function shownNow(): string[] {
  const ui = useUI.getState()
  const { doc } = useDoc.getState()
  const where = ui.appMode === 'factory' ? `AI factory, the ${viewRow(ui.factoryView)?.name ?? ui.factoryView} view` : 'Basic'
  const lines = [
    `The app shows ${where}, ${ui.viewMode === '3d' ? 'in 3D' : 'flat'}.`,
    `Selected: ${selectedAsText()}.`,
    `The practice drawing has ${counted(Object.keys(doc.nodes).length, 'shape')}, ${counted(Object.keys(doc.edges).length, 'connector')} and ${counted(doc.layers.length, 'layer')}.`,
  ]
  if (ui.appMode === 'factory' && ui.factoryView === 'story') lines.push(storyNow())
  if (ranLast !== null) lines.push(`The last command that ran: “${ranLast}”.`)
  const message = ui.toasts[ui.toasts.length - 1]?.message
  if (message) lines.push(`The app's last message: “${message.replace(/\s+/g, ' ').trim()}”.`)
  return lines
}

/**
 * A line as one or more lines of the length a server reads (it cuts a longer one): never cut, broken between two
 * words. The mark of the task in hand is looked for as one: a break that would fall inside it falls before it.
 */
export function brokenAtWords(line: string, most: number = MOST_TUTORIAL_LINE): string[] {
  const out: string[] = []
  let rest = line.replace(/\s+/g, ' ').trim()
  while (rest.length > most) {
    const last = rest.lastIndexOf(' ', most)
    const mark = rest.indexOf(TASK_IN_HAND)
    const insideMark = mark >= 0 && last > mark && last < mark + TASK_IN_HAND.length
    const space = insideMark ? rest.lastIndexOf(' ', mark) : last
    // A word longer than a line has no place to break: it is broken where the line ends.
    const at = space > 0 ? space : most
    out.push(rest.slice(0, at))
    rest = rest.slice(at).trimStart()
  }
  if (rest !== '') out.push(rest)
  return out
}

/**
 * What each button of the card's foot does, for somebody who cannot see the card, in the order they are said (what
 * does the task first). The button that asks an agent has no line: whoever reads this is the one who is asked.
 */
const BUTTON_DOES: Readonly<Record<Exclude<FootButton, 'ask'>, string>> = {
  putBack: 'puts the drawing and the stage back as the task in hand begins',
  doIt: 'does the task in hand',
  taskBack: 'goes one task back',
  leave: 'ends the tutorial',
  continue: 'goes on with the tutorial at the task it was left at',
  next: 'starts the next tutorial',
  all: 'opens the list of tutorials',
  back: 'takes the tab back to what it showed before the tutorial',
  close: 'closes the tab',
}
const SAID_IN_ORDER = Object.keys(BUTTON_DOES) as Array<keyof typeof BUTTON_DOES>

/**
 * The last line: whether the app goes on by itself, and the buttons the card has at this moment, each with what it
 * does. Which buttons, and the words on them, are read from where the card reads them (./cardFoot.ts): the line is
 * true of the card as it is, also once the tutorial was left or is finished. `next` is the tutorial the card's
 * "Next: ..." would start.
 */
function cardNow(next: Door | null): string {
  const { phase, amiss, closeRefused } = useTutorial.getState()
  const foot = footButtons({ phase, amiss: amiss !== null, next: next !== null, wayBack: wayBack() !== null })
  // Once the browser has refused to close the tab, the card says so in the button's place and has no such button.
  const has = (button: FootButton): boolean => foot.includes(button) && !(button === 'close' && closeRefused)
  // The button that starts the next tutorial has words, and is in the foot, only where there is one.
  const words: Readonly<Record<keyof typeof BUTTON_DOES, string | null>> = { ...FOOT_WORDS, next: next && nextWords(next.title) }
  const buttons = SAID_IN_ORDER.filter(has).map((button) => `“${words[button]}” ${BUTTON_DOES[button]}`)
  const goesOn = phase === 'ended' ? 'The tutorial is finished: no task is in hand.' : phase === 'left' ? 'The tutorial was left: the app does not go on with it by itself.' : 'The app goes on by itself when it sees the task done.'
  return `${goesOn} On the card, ${buttons.join(', ')}.`
}

/**
 * What is said of the tutorial in hand as the app stands now, line by line; null with no tutorial in hand. `next`
 * is the engine's word on the tutorial that would come next (the card names it on a button at the end); null with
 * none.
 */
export function toldLines(next: Door | null = null): string[] | null {
  const { tutorial, phase, task: index, note, amiss } = useTutorial.getState()
  if (!tutorial || phase === 'none') return null
  const total = tutorial.tasks.length
  const finished = phase === 'ended'
  const at = phase === 'left' ? `The person left it at task ${index + 1}.` : finished ? 'The person has finished it.' : `The person is at task ${index + 1}.`
  const lines = [`Tutorial “${tutorial.title}”: ${ended(tutorial.about)}`, `It has ${counted(total, 'task')}. ${at}`]
  tutorial.tasks.forEach((task, i) => {
    const done = finished || i < index
    const inHand = !done && i === index && (phase === 'task' || phase === 'opening')
    lines.push(...taskLines(task, i + 1, done ? 'done' : inHand ? 'inHand' : 'toCome'))
    if (done && task.then) lines.push(`After it the app showed: ${ended(wordsAsText(task.then))}`)
    if (!inHand) return
    const under = amiss ?? note
    if (under !== null) lines.push(`The card also says: ${ended(wordsAsText(under))}`)
    const where = whereAsText(task)
    if (where !== null) lines.push(where)
  })
  lines.push(...shownNow())
  lines.push(cardNow(next))
  return lines.flatMap((line) => brokenAtWords(line))
}

/**
 * The tutorial in hand, for the chat: the engine's answer to `told` of ./running.ts. Null with none in hand.
 * `byPerson` is the engine's word on how the task in hand came: the person did the one before it themselves;
 * `nextDoor` its word on the tutorial that would come next, asked whenever the lines are.
 */
export function told(byPerson: boolean, nextDoor: () => Door | null = () => null): Told | null {
  const { tutorial, phase, task: index, doing } = useTutorial.getState()
  if (!tutorial || phase === 'none') return null
  // In hand as the card's buttons have it: not while the card carries the task's keys out ("Do it for me").
  const task = phase === 'task' && !doing ? tutorial.tasks[index] : undefined
  return {
    title: tutorial.title,
    task: task ? { number: index + 1, of: tutorial.tasks.length, say: wordsAsText(task.say), byPerson } : null,
    finished: phase === 'ended',
    left: phase === 'left',
    lines: () => toldLines(nextDoor()) ?? [],
  }
}
