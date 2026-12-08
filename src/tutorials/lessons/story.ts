import type { ArchDocument, Scenario } from '../../model/types'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import type { Tutorial } from '../types'
import { asPracticeWithOwnScenarios } from './shared/practice'
import { rowOf } from './shared/row'

/**
 * The tutorial about Story: tell one piece of work. AI factory, on the example "Ticket to merged pull request",
 * its second scenario, which is told step by step. The person opens the view, takes a step and takes it back,
 * lets the story tell itself, adds the step the story still lacks, and presents.
 *
 * Every word of the view comes from the registry and from the table of tutorials: its name is never written here.
 *
 * Each task was carried out by real keys in the app before it was written down. What the app does that the
 * tasks stand on: "Add the next step" adds a step by itself where one way leads on; where several do, as from
 * Reviewer, it asks which (the keyboard goes to the rows under the view's own button) and the step is added
 * once one is chosen. The example's story ends at Main branch, from which no connector leads on, so "Add the
 * next step along the main path" is greyed there. So the practice drawing's story stops ONE STEP SHORT of the
 * example's, at Reviewer, and the step the person adds with "Add the next step along the main path" is the one that merges the
 * pull request: the stage shows it arrive, with a caption written for it, and the keyboard stays on the stage.
 */

/** The scenario the example tells step by step: its second. Without one there is no story to tell, and the lesson says so. */
function toldOf(example: ArchDocument): Scenario {
  const told = example.factory?.scenarios[1]
  if (!told) throw new Error('The example of the tutorial about Story has no second scenario')
  return told
}

/** The example as a practice drawing whose told story lacks its last step: that one is the person's to add. */
function drawing(): ArchDocument {
  const doc = asPracticeWithOwnScenarios(ticketToPullRequest())
  toldOf(doc).steps.pop()
  return doc
}

export const tutorial: Tutorial = {
  ...rowOf('story'),
  drawing,
  // By the name the example itself gives it: a practice drawing's scenarios have ids of their own.
  opens: { view: 'build', mode: '2d', scenario: toldOf(ticketToPullRequest()).name },
  tasks: [
    {
      id: 'open',
      say: 'Press {factory.view.story}, or the tab “{view:story}”.',
      then: 'A story tells the lead step by step, with a caption at each.',
      point: { place: 'views.story' },
      keys: [{ run: 'factory.view.story' }],
      // The view is open and has words on the stage: before the first step, what the scenario is about.
      done: (now) => now.ui.factoryView === 'story' && (now.run.caption?.text ?? '').trim() !== '',
    },
    {
      id: 'step',
      say: 'Press {run.stepForward}, or the button “{title:run.stepForward}” under the drawing.',
      then: 'The lead takes one step along a connector, and the caption says what happens.',
      point: { command: 'run.stepForward' },
      keys: [{ run: 'run.stepForward' }],
      done: (now, began) => now.run.beat > began.run.beat,
    },
    {
      id: 'back',
      say: 'Press {run.stepBack}, or the button “{title:run.stepBack}”, to take the step back.',
      point: { command: 'run.stepBack' },
      keys: [{ run: 'run.stepBack' }],
      done: (now, began) => now.run.beat < began.run.beat,
    },
    {
      id: 'tell',
      say: 'Press {run.toggle}, or the Play button, and again to stop.',
      then: 'The story tells itself, one step after the other.',
      point: { command: 'run.toggle' },
      keys: [{ run: 'run.toggle' }, { run: 'run.toggle' }],
      done: [(now) => now.run.playing, (now) => !now.run.playing],
    },
    {
      id: 'add',
      say: 'Press {story.wayOn.first} (Factory menu, {view:story}: “{title:story.wayOn.first}”).',
      then: 'A step of your own: the lead goes on along the next connector, and a caption is written for it.',
      // Its row in the Factory menu, under the view's own name. No button of the page does it in one press as the
      // task begins: two ways lead on from the shape the story stops at, so the view's own "Add a step" asks
      // which before it adds one, and that shape is off the stage once the story has told itself (the view
      // keeps the work in sight).
      point: { menu: 'factory', row: 'story.wayOn.first' },
      keys: [{ run: 'story.wayOn.first' }],
      done: (now, began) => now.scenario.id === began.scenario.id && now.scenario.steps.length > began.scenario.steps.length,
    },
    {
      id: 'present',
      say: 'Press {factory.present}, or the button “{title:factory.present}”: only the stage is left, for an audience. Then press {key:Escape}.',
      point: { command: 'factory.present' },
      keys: [{ run: 'factory.present' }, { press: 'Escape' }],
      done: [(now) => now.ui.presenting, (now) => !now.ui.presenting],
    },
  ],
}
