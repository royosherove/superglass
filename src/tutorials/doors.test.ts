// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { getCommand } from '../commands/registry'
import { FACTORY_VIEWS } from '../store/uiStore'
import { placeNames, regionTable } from '../ui/tutorials/places'
import { doors, listedDoors, whyNotListed } from './doors'
import type { Facts, Tutorial } from './types'
import { commandOfToken, tokensOf, wordsAsText } from './words'
// The lessons' seat's own: the views' own commands, which the app loads from the views' folders,
// and the sentences as they are printed with single-key shortcuts off.
import { menuWords, printedWithSingleKeysOff, registerEveryCommand } from './lessons/shared/tableTesting'

vi.mock('../export', () => ({ quickExport: vi.fn(async () => {}), copyImageToClipboard: vi.fn(async () => {}) }))
vi.mock('../persistence', () => ({ startNewDocument: vi.fn(), openFromFile: vi.fn(async () => {}), saveToFile: vi.fn() }))
vi.mock('../scene/interaction', () => ({ cancelActiveGesture: vi.fn(() => false) }))

/*
 * The table of tutorials held against the lessons and against the app: every row has its file and says what its
 * lesson says; every command a lesson names is in the real registry; every sentence is short, in sentence case
 * and writes no key out; and every task points somewhere.
 */

const lessons = new Map<string, Tutorial>()

beforeAll(async () => {
  // A lesson about a view names that view's own commands.
  registerEveryCommand()
  for (const door of doors()) if (door.load) lessons.set(door.id, await door.load())
})

/** Words a sentence may begin with a capital inside it: what is written on a shape, and the app's own names. */
const NAMES = new Set(['Order', 'Pack', 'Box', 'Ship', 'Undo', 'Edit', 'Play', 'Enter'])
// The lessons' seat's own: what is written on the shapes the other lessons' sentences name.
for (const name of ['Client', 'Check', 'Database']) NAMES.add(name)
// The seat of "A factory from the keyboard": what is written on the shapes that lesson's sentences name.
for (const name of ['Customer', 'Coding', 'Reviewer']) NAMES.add(name)
// The seat of the tutorial that builds a story: what is written on the shapes its sentences name, and the first
// word on the button that adds the first step, and the name of the box a step's words are typed in.
for (const name of ['Ticket', 'Agent', 'Review', 'Add', 'Caption']) NAMES.add(name)
// The seat that points every task at something to press: the words on a control a sentence names,
// in the side panel, in the scenario picker's own list, on the legend's button, and on the menus.
for (const name of ['Reading', 'New', 'Shapes', ...menuWords()]) NAMES.add(name)
/** A key or a chord written out: the card prints keys from the registry, so a sentence never does. */
const WRITTEN_KEY = /\b(Ctrl|Control|Shift|Alt|Option|Mod|Cmd|Command|Meta)\s*\+|[⌘⇧⌥⌃]|\bF\d{1,2}\b|\bpress [A-Z0-9=/]\b|\bEsc\b/

function sentences(tutorial: Tutorial): Array<{ where: string; text: string }> {
  const out = tutorial.tasks.flatMap((task) => [
    { where: `${tutorial.id}.${task.id}.say`, text: task.say },
    ...(task.then ? [{ where: `${tutorial.id}.${task.id}.then`, text: task.then }] : []),
  ])
  if (tutorial.end) out.push({ where: `${tutorial.id}.end`, text: tutorial.end })
  return out
}

describe('the table of tutorials', () => {
  // The lessons' seat's own: a lesson reads its row's words (./lessons/shared/row.ts), so the row is the one place for them and only the count is held here.
  it('has a file for every row, and every row counts its lesson’s tasks', () => {
    expect(doors().length).toBeGreaterThan(0)
    for (const door of doors()) {
      const lesson = lessons.get(door.id)
      expect(lesson, `${door.id}: src/tutorials/lessons/${door.id}.ts exports "tutorial"`).toBeDefined()
      if (!lesson) continue
      expect(lesson.id).toBe(door.id)
      expect(lesson.tasks.length, `${door.id}: how many tasks`).toBe(door.tasks)
    }
  })

  it('names every tutorial and every task in camelCase, each once', () => {
    const ids = doors().map((door) => door.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const [id, lesson] of lessons) {
      expect(id).toMatch(/^[a-z][A-Za-z0-9]*$/)
      const tasks = lesson.tasks.map((task) => task.id)
      expect(new Set(tasks).size, id).toBe(tasks.length)
      for (const task of tasks) expect(task, id).toMatch(/^[a-z][A-Za-z0-9]*$/)
    }
  })

  it('offers every row whose file is in the build and whose view is on the strip', () => {
    for (const door of doors()) expect(whyNotListed(door), door.id).toBeNull()
    expect(listedDoors().map((door) => door.id)).toEqual(doors().map((door) => door.id))
    expect(whyNotListed({ ...doors()[0], load: null })).toBe('no file')
  })

  it('keeps a title and what it is about short, and a row\'s search words off its own sentence', () => {
    for (const door of doors()) {
      expect(door.title.length, door.id).toBeLessThanOrEqual(48)
      expect(door.about.length, door.id).toBeLessThanOrEqual(120)
      expect(door.about, door.id).toMatch(/^[A-Z].*\.$/)
      expect(door.title, door.id).not.toMatch(/[{}]/)
      if (door.words) expect(door.about.toLowerCase(), door.id).not.toContain(door.words.toLowerCase())
      if (door.view) expect(FACTORY_VIEWS, door.id).toContain(door.view)
    }
  })
})

describe('every lesson', () => {
  it('names only commands the app has: in its keys and in its sentences', () => {
    for (const lesson of lessons.values()) {
      for (const task of lesson.tasks) {
        for (const act of task.keys) if ('run' in act) expect(getCommand(act.run), `${lesson.id}.${task.id} runs ${act.run}`).toBeDefined()
        if ('command' in task.point) expect(getCommand(task.point.command), `${lesson.id}.${task.id} points at ${task.point.command}`).toBeDefined()
      }
      for (const { where, text } of sentences(lesson)) {
        for (const token of tokensOf(text)) {
          const command = commandOfToken(token)
          if (command !== null) expect(getCommand(command), `${where}: {${token}}`).toBeDefined()
          else if (token.startsWith('view:')) expect(FACTORY_VIEWS as readonly string[], `${where}: {${token}}`).toContain(token.slice(5))
        }
      }
    }
  })

  it('says each thing in one short sentence, in sentence case, and writes no key out', () => {
    for (const lesson of lessons.values()) {
      for (const { where, text } of sentences(lesson)) {
        const said = wordsAsText(text)
        expect(said.length, `${where}: “${said}”`).toBeLessThanOrEqual(120)
        expect(said, where).not.toMatch(/[{}]/)
        expect(text, where).toMatch(/^[A-Z{]/)
        expect(text, where).toMatch(/\.$/)
        expect(text.replace(/\{[^{}]+\}/g, ''), `${where} writes a key out`).not.toMatch(WRITTEN_KEY)
        // After the first word a capital only begins a sentence, or a name the test knows.
        const words = text.replace(/\{[^{}]+\}/g, 'key').split(/\s+/)
        words.forEach((word, i) => {
          const bare = word.replace(/[^A-Za-z0-9]/g, '')
          if (i === 0 || !/^[A-Z][a-z]/.test(bare)) return
          const begins = /[.:(]$/.test(words[i - 1])
          expect(begins || NAMES.has(bare), `${where}: “${word}” begins with a capital`).toBe(true)
        })
        // What stands in quotation marks is typed or read off the screen (“queue” finds the shape of that name): no word of the lesson's own.
        const own = text.toLowerCase().replace(/“[^”]*”/g, '')
        for (const word of ['tour', 'walk', 'lesson', 'station', 'node', 'edge', 'queue', 'click here']) expect(own, where).not.toMatch(new RegExp(`\\b${word}\\b`))
      }
    }
  })

  it('points somewhere at every task: a command, a place this build knows, a shape or a part of the window', () => {
    for (const lesson of lessons.values()) {
      for (const task of lesson.tasks) {
        const { point } = task
        expect(point, `${lesson.id}.${task.id}`).toBeDefined()
        if ('place' in point) expect(placeNames(), `${lesson.id}.${task.id}`).toContain(point.place)
        else if ('shape' in point) expect(point.shape.trim(), `${lesson.id}.${task.id}`).not.toBe('')
        else if ('region' in point) expect(Object.keys(regionTable()), `${lesson.id}.${task.id}`).toContain(point.region)
        else expect('menu' in point ? point.row : point.command, `${lesson.id}.${task.id}`).toMatch(/^[a-z]+\./)
      }
    }
  })

  it('builds its practice drawing anew each time, named as one, with an id of its own', () => {
    for (const lesson of lessons.values()) {
      const one = lesson.drawing()
      const two = lesson.drawing()
      expect(one.name, lesson.id).toMatch(/^Practice: /)
      expect(one.id, lesson.id).not.toBe(two.id)
      expect(one, lesson.id).not.toBe(two)
    }
  })

  it('has no task that is done as it begins, on its own drawing', () => {
    for (const lesson of lessons.values()) {
      const doc = lesson.drawing()
      const none = { doc, undo: 0, redo: 0, ui: { zoomPercent: 100, viewMode: lesson.opens?.mode ?? '2d', selection: { nodeIds: [], edgeIds: [] }, editing: null }, run: { status: 'none', beat: -1 }, own: undefined, shows: () => false } as unknown as Facts
      const first = lesson.tasks[0]
      for (const check of Array.isArray(first.done) ? first.done.slice(0, 1) : [first.done]) expect(check(none, none), `${lesson.id}.${first.id}`).toBe(false)
    }
  })
})

// The lessons' seat's own: asked here once, for every lesson, and in no lesson's own test.
describe('every lesson, with single-key shortcuts off', () => {
  it('is printed otherwise: a single key is then the palette’s key and the command’s title', () => {
    const on = [...lessons.values()].flatMap((lesson) => sentences(lesson).map(({ text }) => wordsAsText(text)))
    const off = [...lessons.values()].flatMap((lesson) => printedWithSingleKeysOff(lesson).map(({ said }) => said))
    expect(off).not.toEqual(on)
  })

  it('still says each thing in 120 characters at the most', () => {
    for (const lesson of lessons.values()) {
      for (const { where, said } of printedWithSingleKeysOff(lesson)) expect(said.length, `${lesson.id}.${where}: “${said}”`).toBeLessThanOrEqual(120)
    }
  })
})
