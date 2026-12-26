import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { MOST_TUTORIAL_LINE, MOST_TUTORIAL_LINES, TASK_IN_HAND } from '../api/tutorialMark.mjs'
import { registerAllCommands } from '../commands/defs'
import { getCommand, runCommand, setSingleKeysEnabled } from '../commands/registry'
import { useRun } from '../factory'
import { factoryOf } from '../model/factory'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { doors } from './doors'
import { tutorial as factoryByKeys } from './lessons/factoryByKeys'
import { tutorial as firstSteps } from './lessons/firstSteps'
import { tutorial as storyBuild } from './lessons/storyBuild'
import { onRunningChanged } from './running'
import { NO_TUTORIAL, useTutorial } from './store'
import type { Phase } from './store'
import { actAsText, brokenAtWords, told, toldLines } from './told'
import type { Act, Tutorial } from './types'
import { wordsAsText } from './words'

/*
 * What is said of the tutorial in hand to somebody who is asked about it (an agent, or whoever the copied
 * question is pasted to): the tutorial, where the person is, every task with the keys that do it, the one in
 * hand, what the card says under it and what the app shows. Held on the lessons as they stand: no line of any
 * of them, at any task, is one the server would cut or leave out.
 */

const start = useUI.getState()

/** A tutorial in hand at a task (0 is the first), on its own practice drawing. */
function at(tutorial: Tutorial, task: number, phase: Phase = 'task', more: { note?: string; amiss?: string } = {}): string[] {
  useDoc.setState({ doc: tutorial.drawing(), past: [], future: [] })
  useTutorial.setState({ ...NO_TUTORIAL, tutorial, phase, task, note: more.note ?? null, amiss: more.amiss ?? null })
  return toldLines()!
}

const lineOf = (lines: string[], begins: string): string => lines.find((line) => line.startsWith(begins)) ?? ''

beforeAll(() => registerAllCommands())

beforeEach(() => {
  setSingleKeysEnabled(true)
  useUI.setState({ ...start, appMode: 'factory', factoryView: 'build', viewMode: '2d', selection: { nodeIds: [], edgeIds: [] }, toasts: [] })
})

afterEach(() => {
  useTutorial.setState({ ...NO_TUTORIAL })
  setSingleKeysEnabled(true)
})

describe('what is told of the tutorial in hand', () => {
  it('is nothing with no tutorial in hand', () => {
    expect(toldLines()).toBeNull()
    expect(told(false)).toBeNull()
  })

  it('says the tutorial, how many tasks it has and where the person is', () => {
    const lines = at(firstSteps, 0)
    expect(lines[0]).toBe(`Tutorial “${firstSteps.title}”: ${firstSteps.about}`)
    expect(lines[1]).toBe('It has 9 tasks. The person is at task 1.')
  })

  it('says every task in the card\'s sentence with the keys that do it, and marks the one in hand', () => {
    const lines = at(firstSteps, 0)
    expect(lineOf(lines, '1. ')).toBe(`1. Zoom in: press = or the button “Zoom in”, or scroll. Keys: press = (“Zoom in”). ${TASK_IN_HAND}.`)
    expect(lineOf(lines, '2. ')).toBe('2. Click the shape named Pack, or press Tab until it is marked. Keys: select the shape named “Pack”.')
    expect(lineOf(lines, '4. ')).toBe('4. Type a name for it, then press Enter. Keys: type “Ship”, then press Enter.')
    expect(lines.filter((line) => /^\d+\. /.test(line))).toHaveLength(9)
    expect(lines.filter((line) => line.includes(TASK_IN_HAND))).toHaveLength(1)
  })

  it('says "Done" of each task before the one in hand, and what the app showed after it where the lesson says so', () => {
    const lines = at(firstSteps, 2)
    expect(lines[1]).toBe('It has 9 tasks. The person is at task 3.')
    expect(lineOf(lines, '1. ')).toMatch(/ Done\.$/)
    expect(lines[lines.indexOf(lineOf(lines, '1. ')) + 1]).toBe('After it the app showed: This is a practice drawing: nothing here is kept.')
    // The second task has no such line: the third follows it at once.
    expect(lineOf(lines, '2. ')).toMatch(/ Done\.$/)
    expect(lines[lines.indexOf(lineOf(lines, '2. ')) + 1]).toBe(lineOf(lines, '3. '))
    expect(lineOf(lines, '3. ')).toMatch(new RegExp(` ${TASK_IN_HAND}\\.$`))
    expect(lineOf(lines, '4. ')).not.toMatch(/Done|TASK IN HAND/)
  })

  it('says where a tutorial was left, and that one is finished, and marks no task as in hand then', () => {
    const left = at(firstSteps, 3, 'left')
    expect(left[1]).toBe('It has 9 tasks. The person left it at task 4.')
    expect(left.some((line) => line.includes(TASK_IN_HAND))).toBe(false)
    const ended = at(firstSteps, 8, 'ended')
    expect(ended[1]).toBe('It has 9 tasks. The person has finished it.')
    expect(ended.filter((line) => / Done\.$/.test(line))).toHaveLength(9)
    expect(ended.some((line) => line.includes(TASK_IN_HAND))).toBe(false)
  })

  it('reads a key as the card reads it at this moment: another with single-key shortcuts off', () => {
    expect(lineOf(at(firstSteps, 6), '7. ')).toContain('press 3 (“')
    setSingleKeysEnabled(false)
    const off = lineOf(at(firstSteps, 6), '7. ')
    expect(off).not.toContain('press 3 (“')
    expect(off).toMatch(/Keys: (press \S+ \(“|choose “)/)
  })

  it('says the line the card has under its sentence, and where a task is done that can only be done in one place', () => {
    const lines = at(firstSteps, 0, 'task', { amiss: 'This task is done in the AI factory interface.' })
    expect(lines[lines.indexOf(lineOf(lines, '1. ')) + 1]).toBe('The card also says: This task is done in the AI factory interface.')
    const placed: Tutorial = { ...firstSteps, tasks: [{ ...firstSteps.tasks[0], where: { view: 'story', mode: '3d' } }] }
    expect(at(placed, 0)).toContain('It is done in the Story view, in 3D.')
  })

  it('says what the app shows: the interface and the view, flat or 3D, what is selected and how much is drawn', () => {
    const lines = at(firstSteps, 0)
    expect(lines).toContain('The app shows AI factory, the Build view, flat.')
    expect(lines).toContain('Selected: nothing.')
    expect(lines).toContain('The practice drawing has 2 shapes, 1 connector and 1 layer.')
    const { doc } = useDoc.getState()
    const pack = Object.values(doc.nodes).find((node) => node.label === 'Pack')!
    useUI.setState({ appMode: 'basic', viewMode: '3d', selection: { nodeIds: [pack.id], edgeIds: [] } })
    expect(toldLines()).toContain('The app shows Basic, in 3D.')
    expect(toldLines()).toContain('Selected: the rounded box “Pack”.')
    useUI.setState({ selection: { nodeIds: Object.keys(doc.nodes), edgeIds: [] } })
    expect(toldLines()).toContain('Selected: 2 shapes.')
    useUI.setState({ selection: { nodeIds: [], edgeIds: Object.keys(doc.edges) } })
    expect(toldLines()).toContain('Selected: a connector.')
  })

  it('says in Story which scenario is in hand, how many steps it tells and where the stage stands; in another view nothing of it', () => {
    expect(at(storyBuild, 0).some((line) => line.startsWith('In hand:'))).toBe(false)
    useUI.setState({ factoryView: 'story' })
    expect(toldLines()).toContain('In hand: the scenario “One ticket”, which has no steps yet. The stage is at the start.')
    useRun.setState({ beat: 1 })
    expect(toldLines()).toContain("In hand: the scenario “One ticket”, which has no steps yet. The stage is at stop 2 of the work's own path.")
    const { doc } = useDoc.getState()
    const scenario = factoryOf(doc).scenarios[0]
    const steps = Object.keys(doc.edges).slice(0, 2).map((edge, at) => ({ id: `st_${at}`, hops: [{ edge }], say: 'The work moves on.' }))
    useDoc.setState({ doc: { ...doc, factory: { ...factoryOf(doc), scenarios: [{ ...scenario, steps }] } } })
    useRun.setState({ beat: 1 })
    expect(toldLines()).toContain('In hand: the scenario “One ticket”, a story of 2 steps. The stage is at step 2.')
    useRun.setState({ beat: -1 })
  })

  it('names the last command that ran since the task began, and no command of another task', () => {
    at(firstSteps, 0)
    expect(toldLines()!.some((line) => line.startsWith('The last command that ran'))).toBe(false)
    expect(runCommand('view.3d')).toBe(true)
    expect(toldLines()).toContain(`The last command that ran: “${getCommand('view.3d')!.title}”.`)
    useTutorial.setState({ task: 1 })
    expect(toldLines()!.some((line) => line.startsWith('The last command that ran'))).toBe(false)
    // Nor a command of the same task as it was in hand before: after "Back" it begins anew.
    useTutorial.setState({ task: 0 })
    expect(toldLines()!.some((line) => line.startsWith('The last command that ran'))).toBe(false)
  })

  it('never names the list of commands as the last command that ran: opening it says nothing of what the person did', () => {
    at(firstSteps, 0)
    expect(runCommand('help.palette')).toBe(true)
    expect(toldLines()!.some((line) => line.startsWith('The last command that ran'))).toBe(false)
    useUI.setState({ dialog: null })
    expect(runCommand('view.3d')).toBe(true)
    expect(runCommand('help.palette')).toBe(true)
    expect(toldLines()).toContain(`The last command that ran: “${getCommand('view.3d')!.title}”.`)
  })

  it('nor the list as it is opened from inside a field: so it is opened with the keyboard in the chat\'s message box', () => {
    at(firstSteps, 0)
    expect(runCommand('view.3d')).toBe(true)
    expect(runCommand('help.palette.fromField')).toBe(true)
    expect(toldLines()).toContain(`The last command that ran: “${getCommand('view.3d')!.title}”.`)
  })

  it('says the app\'s message while one is on the screen', () => {
    at(firstSteps, 0)
    useUI.setState({ toasts: [{ id: 1, message: 'Nothing to undo', tone: 'info' }] })
    expect(toldLines()).toContain("The app's last message: “Nothing to undo”.")
  })

  it('ends by saying that the app goes on by itself and what the card\'s buttons do', () => {
    expect(at(firstSteps, 0).at(-1)).toBe('The app goes on by itself when it sees the task done. On the card, “Do it for me” does the task in hand, “Back” goes one task back, “Leave” ends the tutorial.')
  })

  it('names "Put it back" among the card\'s buttons while the task cannot be done as the app stands: the card has it then', () => {
    expect(at(firstSteps, 0, 'task', { amiss: 'This task is done in the AI factory interface.' }).at(-1)).toBe('The app goes on by itself when it sees the task done. On the card, “Put it back” puts the drawing and the stage back as the task in hand begins, “Do it for me” does the task in hand, “Back” goes one task back, “Leave” ends the tutorial.')
  })

  it('once the tutorial was left, ends with the buttons the card has then, and with none of a task in hand', () => {
    expect(at(firstSteps, 1, 'left').at(-1)).toBe('The tutorial was left: the app does not go on with it by itself. On the card, “Continue” goes on with the tutorial at the task it was left at, “Close this tab” closes the tab.')
    // The browser would not close the tab: the card says so in the button's place, and has no such button.
    useTutorial.setState({ closeRefused: true })
    expect(toldLines()!.at(-1)).toBe('The tutorial was left: the app does not go on with it by itself. On the card, “Continue” goes on with the tutorial at the task it was left at.')
  })

  it('once the tutorial is finished, ends with the buttons the card has then: the next tutorial by its name where the engine knows of one, and the list', () => {
    at(firstSteps, 8, 'ended')
    const next = doors().find((door) => door.id !== firstSteps.id)!
    expect(toldLines(next)!.at(-1)).toBe(`The tutorial is finished: no task is in hand. On the card, “Next: ${next.title}” starts the next tutorial, “All tutorials” opens the list of tutorials, “Close this tab” closes the tab.`)
    expect(toldLines()!.at(-1)).toBe('The tutorial is finished: no task is in hand. On the card, “All tutorials” opens the list of tutorials, “Close this tab” closes the tab.')
    expect(told(false, () => next)!.lines().at(-1)).toBe(toldLines(next)!.at(-1))
  })

  it('gives the chat the title, the task in hand as the card says it with the engine\'s word on who did the one before, and the lines as they read when asked for', () => {
    at(firstSteps, 1)
    const now = told(true)!
    expect(now.title).toBe(firstSteps.title)
    expect(now.task).toEqual({ number: 2, of: 9, say: 'Click the shape named Pack, or press Tab until it is marked.', byPerson: true })
    expect(told(false)!.task?.byPerson).toBe(false)
    expect(now.lines()).toEqual(toldLines())
  })

  it('gives the chat no task in hand once the tutorial was left or is finished, and says which of the two it is', () => {
    at(firstSteps, 1)
    expect(told(true)!.finished).toBe(false)
    useTutorial.setState({ phase: 'left' })
    expect([told(true)!.task, told(true)!.finished, told(true)!.left]).toEqual([null, false, true])
    useTutorial.setState({ phase: 'ended', task: 8 })
    expect([told(true)!.task, told(true)!.finished, told(true)!.left]).toEqual([null, true, false])
  })

  it('gives the chat no task in hand while the card carries its keys out ("Do it for me"): the card\'s buttons wait then, and so does whatever asks about the task', () => {
    at(firstSteps, 1)
    const heard: Array<number | null> = []
    const stop = onRunningChanged(() => heard.push(told(false)!.task?.number ?? null))
    useTutorial.setState({ doing: true })
    useTutorial.setState({ doing: false })
    stop()
    expect(heard).toEqual([null, 2])
  })
})

describe('a task whose sentence, keys and mark are longer than a line together', () => {
  const long: Tutorial = { ...firstSteps, tasks: [{ ...firstSteps.tasks[0], say: `${'Press the key and look at what the app shows then. '.repeat(4)}Go on.` }, firstSteps.tasks[1]] }

  it('is told in two lines, the sentence and then its keys: the line of the keys names the task again and holds the mark', () => {
    const lines = at(long, 0)
    const first = lines.indexOf(lineOf(lines, '1. '))
    expect(lines[first]).toBe(`1. ${long.tasks[0].say}`)
    expect(lines[first + 1]).toBe(`Keys of task 1: press = (“Zoom in”). ${TASK_IN_HAND}.`)
    expect(lines[first + 2]).toMatch(/^2\. /)
  })

  it('says "Done" on the line of the keys too, and what the app showed after it on the line after that', () => {
    const lines = at(long, 1)
    const first = lines.indexOf(lineOf(lines, '1. '))
    expect(lines.slice(first + 1, first + 3)).toEqual(['Keys of task 1: press = (“Zoom in”). Done.', 'After it the app showed: This is a practice drawing: nothing here is kept.'])
  })
})

describe('an act in words', () => {
  it('is a command by the key that works now and its title, or by its title in the list of commands', () => {
    expect(actAsText({ run: 'view.zoomIn' })).toBe('press = (“Zoom in”)')
    expect(actAsText({ run: 'help.singleKeys' })).toMatch(/^choose “.+” from the list of commands$/)
  })

  it('names for the list of commands the one key a card’s sentence names, with single-key shortcuts on and off: never a second key for the list in one line', () => {
    const list = getCommand('help.palette')!.title
    for (const singleKeys of [true, false]) {
      setSingleKeysEnabled(singleKeys)
      expect(actAsText({ run: 'help.palette' }), `single-key shortcuts ${singleKeys ? 'on' : 'off'}`).toBe(`press ${wordsAsText('{help.palette}')} (“${list}”)`)
    }
    setSingleKeysEnabled(true)
    expect(actAsText({ run: 'help.palette' })).toBe(`press / (“${list}”)`)
  })

  it('is the shapes to select by their names, the text to type and a key by its name', () => {
    expect(actAsText({ select: 'Pack' })).toBe('select the shape named “Pack”')
    expect(actAsText({ select: ['Order', 'Pack', 'Ship'] })).toBe('select the shapes named “Order”, “Pack” and “Ship”')
    expect(actAsText({ type: 'Ship' })).toBe('type “Ship”')
    expect(actAsText({ press: 'Enter' })).toBe('press Enter')
    expect(actAsText({ press: 'ArrowUp' })).toBe('press Up arrow')
  })
})

describe('the keys of a task in words', () => {
  const zoom: Act = { run: 'view.zoomIn' }
  /** The line of the first task of “First steps”, were it done by these keys. */
  const doneBy = (keys: Act[]): string => lineOf(at({ ...firstSteps, tasks: [{ ...firstSteps.tasks[0], keys }, firstSteps.tasks[1]] }, 0), '1. ')

  it('say an act that comes three times or more one after another once, with how often, and an act that comes twice both times', () => {
    expect(doneBy([zoom, zoom, zoom])).toContain(' Keys: press = (“Zoom in”) 3 times. ')
    expect(doneBy([zoom, zoom, { press: 'Enter' }, zoom, zoom, zoom, zoom])).toContain(' Keys: press = (“Zoom in”), then press = (“Zoom in”), then press Enter, then press = (“Zoom in”) 4 times. ')
  })

  it('say every other task of every lesson as each of its acts in words, one after another: one task has such a row of one act', async () => {
    const lessons = await Promise.all(
      doors()
        .filter((door) => door.load !== null)
        .map((door) => door.load!()),
    )
    const repeating: string[] = []
    for (const lesson of lessons) {
      for (const [index, task] of lesson.tasks.entries()) {
        const acts = task.keys.map(actAsText)
        if (acts.some((act, i) => i > 1 && act === acts[i - 1] && act === acts[i - 2])) repeating.push(`${lesson.id}/${task.id}`)
        else if (acts.length > 0) expect(at(lesson, index).join(' '), `${lesson.id}/${task.id}`).toContain(`${acts.join(', then ')}.`)
      }
    }
    // “A factory from the keyboard” walks the mark along its line: the key that marks the next shape, six times.
    expect(repeating).toEqual(['factoryByKeys/walk'])
    const walk = factoryByKeys.tasks.findIndex((task) => task.id === 'walk')
    expect(lineOf(at(factoryByKeys, walk), `${walk + 1}. `)).toContain(` Keys: ${actAsText({ run: 'select.next' })} 6 times. `)
  })
})

describe('a line that is longer than the server reads', () => {
  it('is never cut: it goes on in a following line, broken between two words', () => {
    const long = Array.from({ length: 120 }, (_, i) => `word${i}`).join(' ')
    const parts = brokenAtWords(long)
    expect(parts.length).toBeGreaterThan(1)
    expect(parts.every((part) => part.length <= MOST_TUTORIAL_LINE)).toBe(true)
    expect(parts.join(' ')).toBe(long)
  })

  it('leaves a line that fits as it is', () => {
    expect(brokenAtWords('One short line.')).toEqual(['One short line.'])
  })

  it('breaks a word that is longer than a line where the line ends, and leaves the words before it whole', () => {
    expect(brokenAtWords(`ab ${'x'.repeat(30)}`, 20)).toEqual(['ab', 'x'.repeat(20), 'x'.repeat(10)])
  })

  it('never breaks inside the mark of the task in hand: a break that would fall there falls before it', () => {
    const line = `4. ${'word '.repeat(8)}${TASK_IN_HAND}.`
    // Every place a line of this length could end inside the mark, from after its first word to before its last.
    for (let most = line.indexOf(TASK_IN_HAND) + 5; most < line.length; most++) {
      const parts = brokenAtWords(line, most)
      expect(parts.at(-1), `a line of ${most}`).toBe(`${TASK_IN_HAND}.`)
      expect(parts.join(' '), `a line of ${most}`).toBe(line)
    }
  })
})

describe('every lesson as it stands, at every task of it', () => {
  // With single-key shortcuts off a key reads "choose … from the list of commands": the longest lines of all.
  it.each([
    ['on', true],
    ['off', false],
  ])('is told in at most 60 lines of at most 240 characters, with one line that holds the mark of the task in hand whole and names that task: single-key shortcuts %s', async (_, singleKeys) => {
    setSingleKeysEnabled(singleKeys)
    const lessons = await Promise.all(
      doors()
        .filter((door) => door.load !== null)
        .map((door) => door.load!()),
    )
    expect(lessons.length).toBeGreaterThanOrEqual(9)
    for (const lesson of lessons) {
      for (let task = 0; task < lesson.tasks.length; task++) {
        const lines = at(lesson, task)
        const where = `${lesson.id}, task ${task + 1}`
        expect(lines.length, where).toBeLessThanOrEqual(MOST_TUTORIAL_LINES)
        expect(Math.max(...lines.map((line) => line.length)), where).toBeLessThanOrEqual(MOST_TUTORIAL_LINE)
        const marked = lines.filter((line) => line.includes(TASK_IN_HAND))
        expect(marked, where).toHaveLength(1)
        // The mark stands with its task: on the task's own line, or on the line of its keys, which names it again.
        expect(marked[0].startsWith(`${task + 1}. `) || marked[0].startsWith(`Keys of task ${task + 1}: `), `${where}: ${marked[0]}`).toBe(true)
        expect(lines.every((line) => line === line.trim() && line !== ''), where).toBe(true)
      }
      expect(at(lesson, lesson.tasks.length - 1, 'ended').length, lesson.id).toBeLessThanOrEqual(MOST_TUTORIAL_LINES)
    }
  })
})
