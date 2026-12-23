import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import type { Check, Tutorial } from '../types'
import { readsLoad } from './shared/facts'
import { asPracticeWithOwnScenarios } from './shared/practice'
import { rowOf } from './shared/row'

/**
 * The tutorial about Simulate: a verdict and a what-if. AI factory, on the example "Ticket to merged pull
 * request", its first scenario, which has a load and four what-ifs of its own. The person opens the view, puts
 * two what-ifs on the stage one after the other, writes the second into the drawing, and takes that back.
 *
 * Every word of the view comes from the registry and from `FACTORY_VIEW_INFO`: its name is never written here.
 *
 * Each task was carried out by real keys in the app before it was written down. What the app does that the
 * tasks stand on: the first what-if of the example sends twice the tickets; the command of the fourth task has
 * no key (the list of commands finds it, and it has a row in the Factory menu), writes the what-if into the
 * drawing and takes it off the stage; and Undo then brings both back: the drawing as it was, with the what-if
 * on the stage again. So the end names the command that shows the factory as drawn.
 */

/** A what-if is on the stage, and it is another than as the task began: how "Next what-if" leaves the stage each time. */
const anotherWhatIf: Check = (now, began) => now.run.whatIf !== null && now.run.whatIf !== began.run.whatIf

export const tutorial: Tutorial = {
  ...rowOf('simulate'),
  // Its scenarios under ids of their own: the view keeps the what-if on the stage BY SCENARIO, so under the
  // example's own ids a drawing put back by "Do it for me" opened the view with the what-if of the time before
  // (seen: it then did the first three tasks and not the fourth; under ids of their own it does all five).
  drawing: () => asPracticeWithOwnScenarios(ticketToPullRequest()),
  opens: { view: 'build', mode: '2d' },
  tasks: [
    {
      id: 'open',
      say: 'Press {factory.view.simulate}, or the tab “{view:simulate}”.',
      then: 'The card says whether this factory keeps up with its load.',
      point: { place: 'views.simulate' },
      keys: [{ run: 'factory.view.simulate' }],
      done: (now) => now.ui.factoryView === 'simulate' && readsLoad(now),
    },
    {
      id: 'whatIf',
      say: 'Press {simulate.whatIf.next}, or the button “{title:simulate.whatIf.next}” on the view’s card.',
      then: 'A what-if changes one thing, here twice the tickets, and the verdict says what that does.',
      point: { command: 'simulate.whatIf.next' },
      keys: [{ run: 'simulate.whatIf.next' }],
      done: anotherWhatIf,
    },
    {
      id: 'other',
      say: 'Once more: press {simulate.whatIf.next}, or the button “{title:simulate.whatIf.next}” on the view’s card.',
      point: { command: 'simulate.whatIf.next' },
      keys: [{ run: 'simulate.whatIf.next' }],
      done: anotherWhatIf,
    },
    {
      id: 'make',
      say: 'Choose “{title:simulate.whatIf.adopt}” in the list of commands ({help.palette}), or under {view:simulate} in the Factory menu.',
      then: 'The drawing now is what the what-if tried.',
      point: { menu: 'factory', row: 'simulate.whatIf.adopt' },
      // No key of its own: the list of commands, as the clip shows, or its row in the Factory menu, where the ring stands.
      keys: [{ run: 'simulate.whatIf.adopt' }],
      // The drawing was changed, and the what-if is off the stage: it is the factory's own now.
      done: (now, began) => now.undo > began.undo && now.run.whatIf === null,
    },
    {
      id: 'undo',
      say: 'Press {edit.undo}, or choose Undo in the Edit menu.',
      then: 'And the drawing is as it was.',
      point: { menu: 'edit', row: 'edit.undo' },
      keys: [{ run: 'edit.undo' }],
      done: (now, began) => now.undo < began.undo,
    },
  ],
  end: 'In the list of commands, “{title:simulate.whatIf.none}” shows the factory as it is drawn again.',
}
