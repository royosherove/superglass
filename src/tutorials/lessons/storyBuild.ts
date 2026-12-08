import { factoryOf } from '../../model/factory'
import type { ArchDocument, ScenarioStep } from '../../model/types'
import { linkSpec, startDiagram } from '../../samples/builder'
import { columns, handOff, PITCH } from '../../samples/factory/kit'
import { layerTint } from '../../samples/palette'
import { FIRST_STEP } from '../../ui/factory/story/nextStep'
import { FOOT_WORDS } from '../cardFoot'
import type { Facts, Tutorial } from '../types'
import { asPracticeWithOwnScenarios } from './shared/practice'
import { rowOf } from './shared/row'

/**
 * The tutorial that builds a story: AI factory, in Story, on a drawing of its own. The person adds the first
 * step, writes what it says, chooses where the work goes at a fork, ends the story with words alone, then plays
 * and presents it.
 *
 * The drawing is four shapes with names of one word. Ticket starts the work (nothing in the view asks for a
 * start), every connector is a hand-off, and Agent hands on two ways: to Review and to Chat. So the first step
 * has one way to go, the second has two, and from Review nothing leads on. Its one scenario is the document's
 * own and has no step: its id stays what it is while steps are added (the built-in scenario is copied at its
 * first edit, under another id).
 *
 * Each task was carried out by real keys in the app before it was written down. What the app does that the
 * tasks stand on: the key that adds a step takes the only way there is; with one shape marked that a way leads
 * to, it takes that way; where no connector leads on, it adds a step that is only a caption, the cursor in its
 * box; and a caption is the document's once Enter is pressed. A step that MOVES the work does not give its box
 * the keyboard (the key pressed again walks the line): so no sentence here says to type straight after the key
 * but where the step is of words alone, and the end says the difference.
 *
 * Every task says what it builds on (`ground`): a person who undoes, deletes, keeps the whole path or makes
 * another scenario is told so on the card, with the way back and what the way back takes. A ticked line that is
 * no longer true of the screen then stands with that note beside it, never alone.
 */

const NAMES = { ticket: 'Ticket', agent: 'Agent', review: 'Review', chat: 'Chat' } as const

const SCENARIO = 'One ticket'

const [WEST, MIDDLE, EAST] = columns(3)

function drawing(): ArchDocument {
  const d = startDiagram('Build a story')
  d.layer('line', { name: 'The line', color: layerTint('green'), ground: true })

  d.shape('line', 'ticket', { concept: 'new-ticket', label: NAMES.ticket, at: [WEST, 0] })
  d.shape('line', 'agent', { concept: 'ephemeral-agent', label: NAMES.agent, at: [MIDDLE, 0] })
  d.shape('line', 'review', { concept: 'agent-step', label: NAMES.review, at: [EAST, 0] })
  // South-east of Agent: the caption under the drawing stands in the middle, clear of it.
  d.shape('line', 'chat', { concept: 'conversation', label: NAMES.chat, at: [EAST, PITCH] })

  d.link('ticket', 'agent', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('agent', 'review', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('agent', 'chat', linkSpec(handOff, { from: 's', to: 'w' }))

  d.scenario('told', { name: SCENARIO, about: 'One ticket goes to an agent, which hands it on.', starts: [{ at: 'ticket' }] })
  return asPracticeWithOwnScenarios(d.build())
}

/** What is written on the shape a step moves the work to; null for a step that moves nothing, or moves it otherwise than along one connector. */
function arrivesAt(facts: Pick<Facts, 'doc'>, step: ScenarioStep | undefined): string | null {
  if (step?.hops.length !== 1 || step.hops[0].back) return null
  const connector = facts.doc.edges[step.hops[0].edge]
  return connector ? (facts.doc.nodes[connector.target.nodeId]?.label ?? null) : null
}

/** The story the person builds: the steps of the practice drawing's own scenario, as the document holds them, whatever scenario is in hand. */
function story(facts: Pick<Facts, 'doc'>): readonly ScenarioStep[] {
  return factoryOf(facts.doc).scenarios[0]?.steps ?? []
}

/** The story so far is these moves and no other, in this order: each the name of the shape a step arrives at, null for words alone. */
function tells(facts: Pick<Facts, 'doc'>, moves: ReadonlyArray<string | null>): boolean {
  const steps = story(facts)
  return steps.length === moves.length && steps.every((step, i) => arrivesAt(facts, step) === moves[i])
}

/** The scenario in hand is the practice drawing's own: a scenario a person makes in the middle takes the steps that follow, and the story stands still. */
function inHand(facts: Pick<Facts, 'doc' | 'scenario'>): boolean {
  return facts.scenario.id === factoryOf(facts.doc).scenarios[0]?.id
}

/** The story a task builds on stands: it is the one in hand, and it tells one of these; where none is named, it has a step to tell. */
function stands(facts: Pick<Facts, 'doc' | 'scenario'>, ...stories: ReadonlyArray<ReadonlyArray<string | null>>): boolean {
  if (!inHand(facts)) return false
  return stories.length === 0 ? story(facts).length > 0 : stories.some((moves) => tells(facts, moves))
}

const said = (step: ScenarioStep | undefined): string => (step?.say ?? '').trim()

/**
 * What “Put it back” takes, on every note that offers it. The button makes the practice drawing anew and carries
 * the tasks before out again by the tutorial's keys: a caption a person typed is then the app's or the
 * tutorial's, a scenario a person made is gone, and no Undo brings either back. Said before it is pressed.
 */
const PUT_BACK_TAKES = 'your own words and scenarios are removed'

/** The note's end from the third task on, where “Put it back” has steps to make again. */
const PUT_BACK_REBUILDS = `“${FOOT_WORDS.putBack}” builds the story again: ${PUT_BACK_TAKES}.`

/**
 * What the two tasks that tell the story build on: the story in hand is the one the tasks built, and it has a
 * step. Its steps may be moved or deleted (the card has just said how) while one is left; another scenario in
 * hand would be told in its place, and a story of no steps tells nothing.
 */
const TOLD_IN_HAND = { holds: (now: Facts) => stands(now), say: `The steps built here are not in hand. ${PUT_BACK_REBUILDS}` }

export const tutorial: Tutorial = {
  ...rowOf('storyBuild'),
  drawing,
  // By its name: a practice drawing's scenarios have ids of their own. The storyboard stays closed: the steps are made in the view's tab.
  opens: { view: 'story', mode: '2d', scenario: SCENARIO, dock: false },
  tasks: [
    {
      id: 'first',
      say: `Press {story.addStep}, or the button “${FIRST_STEP}”.`,
      then: 'Step 1 is in the list: the work moves from Ticket to Agent, and a caption is written for it.',
      point: { place: 'story.add' },
      keys: [{ run: 'story.addStep' }],
      done: (now) => tells(now, [NAMES.agent]),
      // “Keep this path as a story”, a button beside the ringed one, makes every step at once.
      ground: {
        holds: (now) => stands(now, [], [NAMES.agent]),
        say: `This task adds the first step alone. “${FOOT_WORDS.putBack}” empties the story: ${PUT_BACK_TAKES}.`,
      },
    },
    {
      id: 'say',
      say: 'Press {story.caption}, type what happens at this step, then press {key:Enter}.',
      // True of the caption the app wrote too: an Undo at the next task takes the person's words back, not this line's truth.
      then: 'The step’s caption stands under the drawing and on its row.',
      point: { place: 'story.caption' },
      keys: [{ run: 'story.caption' }, { type: 'An agent takes the ticket.' }, { press: 'Enter' }],
      // The one step by its place, not its id: a step undone and added again is that step under a new id.
      done: (now, began) => {
        const [step] = story(now)
        return tells(now, [NAMES.agent]) && said(step) !== '' && said(step) !== said(story(began)[0])
      },
      // An Undo here takes step 1 away; the caption's key with no step keeps the whole path as a story.
      ground: {
        holds: (now) => stands(now, [NAMES.agent]),
        say: `The story is not the one step to Agent. “${FOOT_WORDS.putBack}” makes that step again: ${PUT_BACK_TAKES}.`,
      },
    },
    {
      id: 'where',
      say: 'Click Review, or press {select.next} until it is marked. Then press {story.addStep}.',
      then: 'From Agent the work can go two ways: the step took the one you marked.',
      point: { shape: NAMES.review },
      keys: [{ select: NAMES.review }, { run: 'story.addStep' }],
      done: (now) => tells(now, [NAMES.agent, NAMES.review]),
      ground: {
        holds: (now) => stands(now, [NAMES.agent], [NAMES.agent, NAMES.review]),
        // Undo first: it takes one step back and keeps what the person typed.
        say: `{edit.undo} takes one step back. ${PUT_BACK_REBUILDS}`,
      },
    },
    {
      id: 'last',
      // The words can be typed at once HERE only: the step is of words alone, so its box has the keyboard.
      say: 'Press {story.addStep}: nothing leads on from Review, so this step is words alone. Type them, then {key:Enter}.',
      // The arrows and the cross are drawn on the row in hand alone, while the pointer is over the list or the keyboard in it.
      then: 'With the pointer over the list, the row in hand shows arrows that move its step and a cross that deletes it.',
      point: { place: 'story.add' },
      keys: [{ run: 'story.addStep' }, { type: 'The review is done.' }, { press: 'Enter' }],
      done: (now) => tells(now, [NAMES.agent, NAMES.review, null]) && said(story(now)[2]) !== '',
      // A step left empty (Escape in its box) and the key pressed again, as the sentence says, makes a second step of words.
      ground: {
        holds: (now) => stands(now, [NAMES.agent, NAMES.review], [NAMES.agent, NAMES.review, null]),
        say: `This task adds one step of words alone. ${PUT_BACK_REBUILDS}`,
      },
    },
    {
      id: 'tell',
      say: 'Press {run.toggle}, or the Play button under the drawing, and again to stop.',
      then: 'The story tells itself: each step with its caption.',
      point: { command: 'run.toggle' },
      keys: [{ run: 'run.toggle' }, { run: 'run.toggle' }],
      done: [(now) => now.run.playing, (now) => !now.run.playing],
      ground: TOLD_IN_HAND,
    },
    {
      id: 'present',
      say: 'Press {factory.present}, or the “{title:factory.present}” button under the drawing: only the stage is left. Then press {key:Escape}.',
      point: { command: 'factory.present' },
      keys: [{ run: 'factory.present' }, { press: 'Escape' }],
      done: [(now) => now.ui.presenting, (now) => !now.ui.presenting],
      ground: TOLD_IN_HAND,
    },
  ],
  end: 'A story is a scenario told in steps. Words alone are typed at once; a move of the work takes them in the box “Caption”.',
}
