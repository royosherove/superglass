// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { readFactory } from '../../factory/engine/graph'
import { factoryOf } from '../../model/factory'
import type { ScenarioStep } from '../../model/types'
import { STORY_IS } from '../../ui/factory/story/storyWords'
import { FOOT_WORDS } from '../cardFoot'
import type { Facts } from '../types'
import { wordsAsText } from '../words'
import { checksOf, factsAsItOpens, itIsDoneByItsMoves, readAsDocument, selecting, shapeId, shapeNames, taskOf, walked, withRun, withUi } from './shared/tableTesting'
import type { Moves } from './shared/tableTesting'
import { tutorial } from './storyBuild'

/*
 * The tutorial that builds a story held against the app with no browser: its practice drawing, where it opens,
 * and what tells each task done: not as it begins, by its own thing, and not by another. What every lesson is
 * held to alike is in ../doors.test.ts.
 */

/** The steps of the practice drawing's own scenario, as the document holds them. */
const story = (facts: Pick<Facts, 'doc'>): ScenarioStep[] => factoryOf(facts.doc).scenarios[0].steps

/** The facts with that scenario telling these steps: in the document, and as the scenario in hand. */
function telling(facts: Facts, steps: ScenarioStep[]): Facts {
  const factory = factoryOf(facts.doc)
  const scenario = { ...factory.scenarios[0], steps }
  return { ...facts, undo: facts.undo + 1, scenario, doc: { ...facts.doc, factory: { ...factory, scenarios: [scenario, ...factory.scenarios.slice(1)] } } }
}

/** A step that moves the work along the one connector that arrives at the shape of this name, with the caption the app writes for it. */
function into(facts: Facts, name: string): ScenarioStep {
  const to = shapeId(facts, name)
  const connector = Object.values(facts.doc.edges).find((edge) => edge.target.nodeId === to)
  if (!connector) throw new Error(`No connector arrives at ${name}`)
  return { id: `st_${name}`, hops: [{ edge: connector.id }], say: `The work goes to ${name}.` }
}

const WORDS_ALONE: ScenarioStep = { id: 'st_words', hops: [], say: '' }

/** What a person's keys do to the app's state, one task at a time (seen in the app: each as written here). */
const MOVES: Moves = {
  first: [(facts) => telling(facts, [into(facts, 'Agent')])],
  // Enter keeps what was typed: the caption is the document's from then on.
  say: [(facts) => telling(facts, [{ ...story(facts)[0], say: 'An agent takes the ticket.' }])],
  where: [(facts) => selecting(telling(facts, [...story(facts), into(facts, 'Review')]), ['Review'])],
  last: [(facts) => telling(facts, [...story(facts), { ...WORDS_ALONE, say: 'The review is done.' }])],
  tell: [(facts) => withRun(facts, { playing: true, beat: 0 }), (facts) => withRun(facts, { playing: false })],
  present: [(facts) => withUi(facts, { presenting: true }), (facts) => withUi(facts, { presenting: false })],
}

/** The tasks walked once by those moves: every test reads this one walk, so the document a task begins on is found again in what Undo goes back through. */
const WALK = walked(tutorial, MOVES)

function before(id: string): Facts {
  const at = WALK.find((one) => one.task.id === id)
  if (!at) throw new Error(`No task ${id}`)
  return at.began
}

/** The app's state each time the document changed on the way through the tasks, oldest first: what Undo goes back through. */
const HISTORY: Facts[] = [WALK[0].began, ...WALK.flatMap((one) => one.after)].filter((facts, i, all) => i === 0 || facts.doc !== all[i - 1].doc)

/** The facts with the document as it was this many changes ago; as they are where there is nothing more to undo. */
function undone(facts: Facts, times: number): Facts {
  const at = HISTORY.findIndex((one) => one.doc === facts.doc)
  if (at < 0) throw new Error('A document that the walk never met')
  const was = HISTORY[Math.max(0, at - times)]
  return { ...facts, doc: was.doc, scenario: was.scenario }
}

const arrivesAtAgent = (step: ScenarioStep | undefined, facts: Facts): boolean => step?.hops[0]?.edge === into(facts, 'Agent').hops[0].edge

/**
 * The wrong turns a person takes in the middle of a task (the look at the built tutorial took each by real keys),
 * as what they leave in the app's state; null where the app offers no such turn.
 */
const TURNS: Record<string, (facts: Facts) => Facts | null> = {
  'one Undo': (facts) => undone(facts, 1),
  'two Undos': (facts) => undone(facts, 2),
  // From Agent the work can go two ways: the key with Chat marked, or Chat chosen in the list that asks.
  'a step into Chat': (facts) => (arrivesAtAgent(story(facts).at(-1), facts) ? telling(facts, [...story(facts), into(facts, 'Chat')]) : null),
  // A press too many in the list that asks: one move more than the task asked for.
  'one step too many': (facts) => (story(facts).length > 0 ? telling(facts, [...story(facts), into(facts, 'Agent')]) : null),
  // “Keep this path as a story”, and the caption's key while the story has no step: every step at once.
  'the whole path kept': (facts) => (story(facts).length === 0 ? telling(facts, [into(facts, 'Agent'), into(facts, 'Review')]) : null),
  // Escape in the box of a step of words alone leaves the step, empty.
  'a step of words left empty': (facts) => (story(facts).length > 0 ? telling(facts, [...story(facts), { ...WORDS_ALONE, id: 'st_left' }]) : null),
  'a step deleted': (facts) => (story(facts).length > 0 ? telling(facts, story(facts).slice(0, -1)) : null),
  // A click on the cross of each row in turn: what the tick of card 5 teaches, to its end.
  'every step deleted': (facts) => (story(facts).length > 0 ? telling(facts, []) : null),
  // The picker's “New”, “An empty scenario”: it is in hand from then on, and the practice drawing's own stands still.
  'a new scenario made': (facts) => {
    const factory = factoryOf(facts.doc)
    const made = { ...factory.scenarios[0], id: 's_made', name: 'Scenario 2', steps: [] }
    return { ...facts, scenario: made, doc: { ...facts.doc, factory: { ...factory, scenarios: [...factory.scenarios, made] } } }
  },
}

const cellOf = (id: string, turn: string): string => `${id}: ${turn}`

/** The cells that cannot be reached: where the task begins, the app offers no such turn. */
const NO_SUCH_TURN = [
  ...['a step into Chat', 'one step too many', 'a step of words left empty', 'a step deleted', 'every step deleted'].map((turn) => cellOf('first', turn)),
  ...['say', 'where', 'last', 'tell', 'present'].map((id) => cellOf(id, 'the whole path kept')),
  ...['last', 'tell', 'present'].map((id) => cellOf(id, 'a step into Chat')),
]

/** The cells where the turn itself leaves the story off what the task builds on: the card says so at once, with “Put it back”. */
const SAID_AT_ONCE = Object.entries({
  first: ['the whole path kept', 'a new scenario made'],
  say: ['one Undo', 'two Undos', 'a step into Chat', 'one step too many', 'a step of words left empty', 'a step deleted', 'every step deleted', 'a new scenario made'],
  where: ['two Undos', 'a step into Chat', 'one step too many', 'a step of words left empty', 'a step deleted', 'every step deleted', 'a new scenario made'],
  last: ['one Undo', 'two Undos', 'one step too many', 'a step deleted', 'every step deleted', 'a new scenario made'],
  tell: ['every step deleted', 'a new scenario made'],
  present: ['every step deleted', 'a new scenario made'],
}).flatMap(([id, turns]) => turns.map((turn) => cellOf(id, turn)))

/** What every note that offers “Put it back” ends on: what the button takes, which no Undo brings back. */
const PUT_BACK_TAKES = 'your own words and scenarios are removed'

/** What the ticked line on a task's card says of the story (the line is the `then` of the task before), as a fact of the document. */
const TICK_HOLDS: Record<string, (facts: Facts) => boolean> = {
  // “Step 1 is in the list: the work moves from Ticket to Agent, and a caption is written for it.”
  say: (facts) => arrivesAtAgent(story(facts)[0], facts) && (story(facts)[0].say ?? '') !== '',
  // “The step’s caption stands under the drawing and on its row.”
  where: (facts) => (story(facts)[0]?.say ?? '') !== '',
  // “From Agent the work can go two ways: the step took the one you marked.”
  last: (facts) => story(facts).some((step) => step.hops[0]?.edge === into(facts, 'Review').hops[0].edge),
  // “… the row in hand shows arrows … and a cross …”: there is a row to be in hand.
  tell: (facts) => story(facts).length > 0,
  // “The story tells itself: each step with its caption.”: there is a step to tell (an Undo that empties the last caption is small, and known).
  present: (facts) => story(facts).length > 0,
}

describe('the practice drawing of the tutorial that builds a story', () => {
  const graph = readFactory(tutorial.drawing())
  const named = (station: string): string => graph.stations.get(station)?.label ?? ''

  it('is four shapes with names of one word', () => {
    expect([...shapeNames(tutorial)].sort()).toEqual(['Agent', 'Chat', 'Review', 'Ticket'])
  })

  it('starts work at Ticket and nowhere else: nothing in the view asks for a start', () => {
    expect(graph.entries.map(named)).toEqual(['Ticket'])
    expect(graph.problems).toEqual([])
  })

  it('joins them by hand-offs alone: Ticket to Agent, and Agent two ways, to Review and to Chat', () => {
    expect([...graph.links.values()].map((link) => `${named(link.from)} > ${named(link.to)}: ${link.role}`)).toEqual(['Ticket > Agent: flow', 'Agent > Review: flow', 'Agent > Chat: flow'])
  })

  it('has one scenario of its own, with no step, under an id that is new each time', () => {
    const [one, two] = [tutorial.drawing(), tutorial.drawing()].map((doc) => factoryOf(doc).scenarios)
    expect(one.map((scenario) => [scenario.name, scenario.steps.length])).toEqual([[tutorial.opens?.scenario, 0]])
    expect(one[0].id).not.toBe(two[0].id)
  })

  it('is read as a document with nothing repaired', () => {
    expect(readAsDocument(tutorial)).toEqual({ warnings: [], repairs: 0 })
  })
})

describe('the table of the tutorial that builds a story', () => {
  it('runs in AI factory, is about Story, and opens there, flat, with the storyboard closed', () => {
    expect([tutorial.id, tutorial.app, tutorial.view, tutorial.opens?.view, tutorial.opens?.mode, tutorial.opens?.dock]).toEqual(['storyBuild', 'factory', 'story', 'story', '2d', false])
  })

  it('has that scenario in hand as it opens', () => {
    const facts = factsAsItOpens(tutorial)
    expect(facts.scenario.id).toBe(factoryOf(facts.doc).scenarios[0].id)
  })

  it('has its six tasks in the order a story is built: a step, its words, a step at a fork, the last words, then told and presented', () => {
    expect(tutorial.tasks.map((task) => task.id)).toEqual(['first', 'say', 'where', 'last', 'tell', 'present'])
  })

  it('carries each task out by the commands its sentence names, with the words typed and Enter or Escape where it says so', () => {
    expect(tutorial.tasks.map((task) => task.keys)).toEqual([
      [{ run: 'story.addStep' }],
      [{ run: 'story.caption' }, { type: 'An agent takes the ticket.' }, { press: 'Enter' }],
      [{ select: 'Review' }, { run: 'story.addStep' }],
      [{ run: 'story.addStep' }, { type: 'The review is done.' }, { press: 'Enter' }],
      [{ run: 'run.toggle' }, { run: 'run.toggle' }],
      [{ run: 'factory.present' }, { press: 'Escape' }],
    ])
    for (const task of tutorial.tasks) for (const act of task.keys) if ('run' in act || 'press' in act) expect(task.say, task.id).toContain('run' in act ? `{${act.run}}` : `{key:${act.press}}`)
  })

  it('rings what each sentence names: the button that adds a step, the box for the caption, the shape, Play and Present', () => {
    expect(tutorial.tasks.map((task) => task.point)).toEqual([{ place: 'story.add' }, { place: 'story.caption' }, { shape: 'Review' }, { place: 'story.add' }, { command: 'run.toggle' }, { command: 'factory.present' }])
  })

  it('never asks to light a shape: a step lights the two ends of its move by itself', () => {
    for (const task of tutorial.tasks) expect(`${task.say} ${task.then ?? ''}`, task.id).not.toMatch(/\blight/i)
  })

  it('ends on words of its own, shorter than what the view’s tab says, that say where a step’s words are typed', () => {
    expect(tutorial.end?.length).toBeLessThan(STORY_IS.length)
    expect(tutorial.end).not.toBe(STORY_IS)
    expect(tutorial.end).toMatch(/^A story is a scenario told in steps\. Words alone are typed at once; a move of the work takes them in the box “Caption”\.$/)
  })

  it('teaches typing straight after the key that adds a step only where that step is of words alone, and says so', () => {
    // A step that moves the work does not give “Caption” the keyboard: letters typed then are the app's single keys.
    const typedAfterTheKey = tutorial.tasks.filter((task) => task.keys.some((act, i) => 'run' in act && act.run === 'story.addStep' && 'type' in (task.keys[i + 1] ?? {})))
    expect(typedAfterTheKey.map((task) => task.id)).toEqual(['last'])
    expect(taskOf(tutorial, 'last').say).toContain('this step is words alone. Type them')
    for (const task of tutorial.tasks) if (task.id !== 'last') expect(task.say, task.id).not.toMatch(/\{story\.addStep\}[^.]*\btype\b/i)
  })

  it('ticks nothing the list does not show: the arrows and the cross of a row are said where they are drawn', () => {
    expect(taskOf(tutorial, 'last').then).toBe('With the pointer over the list, the row in hand shows arrows that move its step and a cross that deletes it.')
  })
})

describe('what tells each task of the tutorial that builds a story done', () => {
  itIsDoneByItsMoves(tutorial, MOVES)

  it('reads the story from the document: steps in another scenario in hand are not it', () => {
    const began = before('first')
    const [done] = checksOf(taskOf(tutorial, 'first'))
    expect(done({ ...began, scenario: { ...began.scenario, id: 's_another', steps: [into(began, 'Agent')] } }, began)).toBe(false)
  })

  it('asks for words of the person’s own on the first step: the caption the app wrote, or none, is not it', () => {
    const began = before('say')
    const [done] = checksOf(taskOf(tutorial, 'say'))
    expect(done(telling(began, [{ ...story(began)[0], say: '  ' }]), began)).toBe(false)
    expect(done(telling(began, [story(began)[0], into(began, 'Review')]), began)).toBe(false)
  })

  it('asks for the second step to arrive at Review: a step to Chat leaves the task not done, and off what it builds on', () => {
    const began = before('where')
    const task = taskOf(tutorial, 'where')
    const toChat = telling(began, [...story(began), into(began, 'Chat')])
    expect(checksOf(task)[0](toChat, began)).toBe(false)
    expect(task.ground?.holds(toChat, began)).toBe(false)
    // As it begins, and once the step to Review stands, nothing is to put back.
    expect(task.ground?.holds(began, began)).toBe(true)
    expect(task.ground?.holds(MOVES.where[0](began), began)).toBe(true)
  })

  it('asks for the last step to be words alone, with words: the step before they are typed is not it', () => {
    const began = before('last')
    const [done] = checksOf(taskOf(tutorial, 'last'))
    expect(done(telling(began, [...story(began), WORDS_ALONE]), began)).toBe(false)
    expect(done(telling(began, [...story(began), into(began, 'Chat')]), began)).toBe(false)
  })

  it('asks for the first step alone: a path kept whole is off what the task builds on', () => {
    const began = before('first')
    const task = taskOf(tutorial, 'first')
    const kept = telling(began, [into(began, 'Agent'), into(began, 'Review')])
    expect(checksOf(task)[0](kept, began)).toBe(false)
    expect(task.ground?.holds(kept, began)).toBe(false)
    expect(task.ground?.holds(began, began)).toBe(true)
    expect(task.ground?.holds(MOVES.first[0](began), began)).toBe(true)
  })

  it('asks for one last step: a second step of words after one left empty is off what the task builds on', () => {
    const began = before('last')
    const task = taskOf(tutorial, 'last')
    const empty = telling(began, [...story(began), WORDS_ALONE])
    const twice = telling(began, [...story(empty), { ...WORDS_ALONE, id: 'st_again', say: 'The end' }])
    expect(checksOf(task)[0](twice, began)).toBe(false)
    expect(task.ground?.holds(twice, began)).toBe(false)
    // As it begins, while the step waits for its words, and once they stand, nothing is to put back.
    expect(task.ground?.holds(began, began)).toBe(true)
    expect(task.ground?.holds(empty, began)).toBe(true)
    expect(task.ground?.holds(MOVES.last[0](began), began)).toBe(true)
  })

  it('is done by words on a first step that was undone and added again: the step by its place, whatever its id', () => {
    const began = before('say')
    const again = { ...story(began)[0], id: 'st_again' }
    const [done] = checksOf(taskOf(tutorial, 'say'))
    expect(done(telling(began, [again]), began)).toBe(false)
    expect(done(telling(began, [{ ...again, say: 'An agent takes it.' }]), began)).toBe(true)
  })

  it('builds the first step’s words on that one step: with it undone, or the whole path kept, the card says so', () => {
    const began = before('say')
    const task = taskOf(tutorial, 'say')
    expect(task.ground?.holds(began, began)).toBe(true)
    expect(task.ground?.holds(MOVES.say[0](began), began)).toBe(true)
    expect(task.ground?.holds(telling(began, []), began)).toBe(false)
    expect(task.ground?.holds(telling(began, [{ ...story(began)[0], say: 'Mine' }, into(began, 'Review')]), began)).toBe(false)
  })

  // Never a card that says nothing while what it asks cannot be done to its end.
  describe.each(tutorial.tasks.map((task) => task.id))('after a wrong turn at the task %s', (id) => {
    const task = taskOf(tutorial, id)
    const began = before(id)
    const off = (facts: Facts): boolean => task.ground !== undefined && !task.ground.holds(facts, began)
    const doneBy = (facts: Facts): { done: boolean; left: Facts } => {
      const after = MOVES[id].map((move) => (facts = move(facts)))
      return { done: checksOf(task).every((check, i) => check(after[i], began)), left: facts }
    }

    it.each(Object.keys(TURNS))('%s: the card says what happened, what “Put it back” takes and that it works; or its tick is true and the task is done as its sentence says', (turn) => {
      const cell = cellOf(id, turn)
      const turned = TURNS[turn](began)
      expect(turned === null, `${cell}: can it be reached`).toBe(NO_SUCH_TURN.includes(cell))
      if (turned === null) return
      expect(off(turned), `${cell}: is the note on the card`).toBe(SAID_AT_ONCE.includes(cell))
      if (off(turned)) {
        const note = wordsAsText(task.ground?.say ?? '')
        expect(note, cell).toContain(`“${FOOT_WORDS.putBack}”`)
        expect(note, cell).toContain(PUT_BACK_TAKES)
        // The way back: “Put it back” leaves the drawing as the task begins, where nothing is amiss and the task's own moves tell it done.
        expect(off(began), cell).toBe(false)
        expect(doneBy(began).done, cell).toBe(true)
        return
      }
      // Nothing is said: then the ticked line is true, and the task's own moves tell it done, or bring the card to say so.
      expect(TICK_HOLDS[id]?.(turned) ?? true, `${cell}: the ticked line is untrue, and the card says nothing`).toBe(true)
      const { done, left } = doneBy(turned)
      expect(done || off(left), `${cell}: not done, and the card says nothing`).toBe(true)
    })
  })

  it('names every cell of that table once: the ones no turn reaches, and the ones where the card speaks at once', () => {
    const cells = tutorial.tasks.flatMap((task) => Object.keys(TURNS).map((turn) => cellOf(task.id, turn)))
    expect(cells).toHaveLength(54)
    expect(new Set([...NO_SUCH_TURN, ...SAID_AT_ONCE]).size).toBe(NO_SUCH_TURN.length + SAID_AT_ONCE.length)
    for (const cell of [...NO_SUCH_TURN, ...SAID_AT_ONCE]) expect(cells).toContain(cell)
    expect(NO_SUCH_TURN).toHaveLength(13)
  })

  it('says the way back wherever a task can be left off what it builds on, in one short sentence that names the card’s button and writes no key out', () => {
    const grounded = tutorial.tasks.filter((task) => task.ground !== undefined)
    expect(grounded.map((task) => task.id)).toEqual(tutorial.tasks.map((task) => task.id))
    for (const { id, ground } of grounded) {
      const said = wordsAsText(ground?.say ?? '')
      expect(said, id).toContain(`“${FOOT_WORDS.putBack}”`)
      expect(said.length, `${id}: “${said}”`).toBeLessThanOrEqual(120)
      expect(said, id).not.toMatch(/[{}]/)
    }
    // “Put it back” makes the practice drawing anew and carries the tasks before out again by the tutorial's keys: what a person typed
    // or made since is gone for good (no Undo brings it back), and every note that offers the button says so before it is pressed.
    for (const { id, ground } of grounded) expect(ground?.say, id).toMatch(new RegExp(`“${FOOT_WORDS.putBack}” [a-z ]+: ${PUT_BACK_TAKES}\\.$`))
    // The gentler way, which keeps a person's words, is named first where one step went wrong.
    expect(taskOf(tutorial, 'where').ground?.say).toMatch(/^\{edit\.undo\} takes one step back\. /)
  })

  it('tells and presents a story that has a step: with every step deleted by its cross the card says so, with the way back', () => {
    for (const id of ['tell', 'present']) {
      const began = before(id)
      const { ground } = taskOf(tutorial, id)
      expect(ground?.holds(telling(began, []), began), id).toBe(false)
      // A step moved or deleted, as the card has just taught, is no fault while a step is left.
      expect(ground?.holds(telling(began, story(began).slice(1)), began), id).toBe(true)
      expect(ground?.holds(telling(began, [...story(began)].reverse()), began), id).toBe(true)
      expect(ground?.say, id).toMatch(/^The steps built here are not in hand\. /)
    }
  })

  it('names the Present button where the ring stands: under the drawing', () => {
    expect(taskOf(tutorial, 'present').say).toContain('the “{title:factory.present}” button under the drawing')
  })

  it('is not done by leaving a presentation that never began', () => {
    const began = before('present')
    const [presenting] = checksOf(taskOf(tutorial, 'present'))
    expect(presenting(withUi(began, { presenting: false }), began)).toBe(false)
  })
})
