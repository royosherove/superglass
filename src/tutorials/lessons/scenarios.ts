import { factoryOf } from '../../model/factory'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import type { Facts, Tutorial } from '../types'
import { playsOn, readsLoad } from './shared/facts'
import { asPractice } from './shared/practice'
import { rowOf } from './shared/row'

/**
 * "Scenarios: what work arrives". AI factory, Build, flat, on the example "Ticket to merged pull request", which
 * has two scenarios of its own, the first with a load. The person plays the lead of the first, sees its load in
 * Simulate, comes back, takes the second scenario in hand, plays it, and makes a scenario of their own from it.
 *
 * Each task was carried out by real keys in the app before it was written down. What the app does that the
 * order of the tasks stands on: "Next scenario" puts the playhead back before the first step, so playing again
 * is not done as it begins; and the scenario a person makes has no load, so the load is shown before it.
 *
 * The picker above the drawing has one row more than the drawing has scenarios: "A working day", which every
 * drawing can play. With that one in hand the lines that follow ("In this one CI goes red once", "it goes round
 * once more") would not be true (seen), so the sentence names the row to choose, and the task waits for it.
 */

/** The scenarios the drawing itself holds. */
const ownScenarios = (facts: Pick<Facts, 'doc'>): readonly { id: string }[] => factoryOf(facts.doc).scenarios

/** Whether the scenario in hand is the drawing's second: the one in which CI goes red once. */
const secondInHand = (facts: Facts): boolean => ownScenarios(facts)[1]?.id === facts.scenario.id

export const tutorial: Tutorial = {
  ...rowOf('scenarios'),
  drawing: () => asPractice(ticketToPullRequest()),
  opens: { view: 'build', mode: '2d' },
  tasks: [
    {
      id: 'play',
      say: 'Press {run.toggle}, or the Play button under the drawing.',
      then: 'One piece of work travels the factory: the lead of this scenario.',
      point: { command: 'run.toggle' },
      keys: [{ run: 'run.toggle' }],
      done: (now) => playsOn(now),
    },
    {
      id: 'load',
      say: 'Press {factory.view.simulate}, or the tab “{view:simulate}”.',
      then: '{view:simulate} plays the scenario’s load, all the work it sends, and gives a verdict.',
      point: { place: 'views.simulate' },
      keys: [{ run: 'factory.view.simulate' }],
      done: (now) => now.ui.factoryView === 'simulate' && readsLoad(now),
    },
    {
      id: 'home',
      say: 'Press {factory.view.build}, or the tab “{view:build}”, to come back.',
      point: { place: 'views.build' },
      keys: [{ run: 'factory.view.build' }],
      done: (now) => now.ui.factoryView === 'build',
    },
    {
      id: 'other',
      say: 'Press {scenario.next}, or choose “…and CI goes red once” in the picker above the drawing.',
      then: 'A scenario says what work arrives. In this one CI goes red once.',
      point: { place: 'strip.scenario' },
      keys: [{ run: 'scenario.next' }],
      // The one the sentence names is in hand; any other row of the picker leaves the task in hand, and the key
      // goes on round to that one. Two checks, so that it is never done as it begins: where the task began with
      // that scenario in hand already, it must have been left first. The first check holds from the start where
      // the task began with another, so the engine, which reads the checks only after it has pressed the key
      // ("Do it for me"), counts both at once.
      done: [(now, began) => !secondInHand(began) || !secondInHand(now), (now) => secondInHand(now)],
    },
    {
      id: 'again',
      say: 'Press {run.toggle} again, or the ringed Play button.',
      then: 'The same factory, another piece of work: it goes round once more.',
      point: { command: 'run.toggle' },
      keys: [{ run: 'run.toggle' }],
      // The run on the stage is of the scenario in hand, and it has moved on.
      done: (now) => playsOn(now) && now.run.run?.scenario.id === now.scenario.id,
    },
    {
      id: 'own',
      // The rows by the words on them (src/ui/factory/ScenarioPicker.tsx): the lesson's test holds them against that file.
      say: 'Press {scenario.fromHere}, or pick New: “From the path this run took”.',
      then: 'A scenario of your own, told along the way this piece of work went. It is in the picker.',
      point: { place: 'strip.scenario' },
      keys: [{ run: 'scenario.fromHere' }],
      // The drawing holds a scenario it did not hold as the task began, and that one is in hand.
      done: (now, began) => {
        const before = ownScenarios(began)
        return ownScenarios(now).length > before.length && !before.some((scenario) => scenario.id === now.scenario.id)
      },
    },
  ],
  end: 'Every scenario has a lead and may have a load. “{title:scenario.new.day}” makes one.',
}
