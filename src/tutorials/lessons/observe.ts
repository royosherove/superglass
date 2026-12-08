import { useRun } from '../../factory'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { caseInHand, problems } from '../../ui/factory/observe/reading'
import { useObserve } from '../../ui/factory/observe/store'
import { SHAPES_SHOW } from '../../ui/factory/shellWords'
import type { Facts, Tutorial } from '../types'
import { readsLoad } from './shared/facts'
import { asPracticeWithOwnScenarios } from './shared/practice'
import { rowOf } from './shared/row'

/**
 * The tutorial about Observe: every piece of work. AI factory, on the example "Ticket to merged pull request",
 * its first scenario, which has a load: a working week of tickets, simulated (the lesson opens no recorded
 * run). The person opens the view, reads the load, follows one piece of work, goes to what went wrong for it,
 * and changes the lens.
 *
 * Every word of the view comes from the registry and from the table of tutorials: its name is never written here.
 *
 * Each task was carried out by real keys in the app before it was written down. What the app does that the
 * tasks stand on: Observe keeps the part of the scenario that was on the stage, and Build plays the lead, so
 * the view opens on ONE piece of work, where "Next piece of work" is greyed ("This run has one piece of
 * work"). So the load is asked for first, before a piece of work is followed: by the switch "One piece of work | All the work"
 * of the view's own tab in the side panel, which the ring stands round (its command has no key).
 * And "Next problem" changes neither which piece of work is followed nor the selection: it opens that piece
 * of work's trace and picks the row where it went wrong, which only the view's own store holds.
 *
 * "Next problem" looks only at the piece of work that is followed, and most pieces of this load end well or
 * are still open with nothing gone wrong: for those it says "Nothing else went wrong for this piece of work"
 * and changes nothing. So a piece of work counts as followed here once it is one something went wrong for
 * (the first row is: the list has the failures first), and the task stays in hand after a click on another.
 */

/** What the lesson reads of the view's own store and of its reading of the run. It changes nothing in either. */
interface Seen {
  /** The row that is picked under the drawing; null with none. */
  picked: string | null
  /** The rows under the drawing are one piece of work's own: its trace is open. */
  traced: boolean
  /** How many things went wrong for the piece of work that is followed; 0 with none followed. */
  wrong: number
}

function see(): Seen {
  const { picked, scope } = useObserve.getState()
  const { followCase } = useRun.getState()
  return { picked: picked?.row ?? null, traced: scope === 'one', wrong: followCase !== null && caseInHand() === followCase ? problems().length : 0 }
}

const seen = (facts: Facts): Seen => facts.own as Seen

/** A row of the trace of a piece of work something went wrong for is picked: how "Next problem" leaves the rows. */
const atProblem = (facts: Facts): boolean => seen(facts).traced && seen(facts).picked !== null && seen(facts).wrong > 0

export const tutorial: Tutorial = {
  ...rowOf('observe'),
  drawing: () => asPracticeWithOwnScenarios(ticketToPullRequest()),
  opens: { view: 'build', mode: '2d' },
  facts: see,
  tasks: [
    {
      id: 'open',
      say: 'Press {factory.view.observe}, or the tab “{view:observe}”.',
      then: 'The rows under the drawing are what one piece of work did, shape by shape: the lead.',
      point: { place: 'views.observe' },
      keys: [{ run: 'factory.view.observe' }],
      // The view is open with its rows under the drawing, and the run they read is worked out.
      done: (now) => now.ui.factoryView === 'observe' && now.ui.dock.observe.open && now.run.status === 'ready',
    },
    {
      id: 'load',
      // The switch by the words on it (src/ui/factory/observe/panel/RunSection.tsx): the lesson's test holds them against that file.
      say: 'In the {view:observe} tab on the right, under Reading, choose: “All the work”.',
      then: 'Each row is now one piece of work: how it ended, how long it took and what it cost.',
      point: { place: 'side.reading' },
      // No key of its own: the switch runs this command.
      keys: [{ run: 'observe.part.load' }],
      done: (now) => readsLoad(now),
      where: { view: 'observe' },
    },
    {
      id: 'follow',
      // The first row is the piece of work the key takes too: "Next problem" has something to go to for it.
      say: 'Press {observe.work.next}, or click the first row under the drawing.',
      then: 'One piece of work is followed: the stage shows its way.',
      point: { region: 'dock' },
      keys: [{ run: 'observe.work.next' }],
      // Another piece of work is followed than as the task began, and something went wrong for it: the next task has somewhere to go.
      done: (now, began) => now.run.followCase !== null && now.run.followCase !== began.run.followCase && seen(now).wrong > 0,
    },
    {
      id: 'problem',
      // The button stands on the bar under the drawing, beside the step buttons: no part of the view's own panel.
      // The sentence names the row as well: a click on another row while this task is in hand follows a piece of
      // work for which the key and the button find nothing (seen), and the card then says which one they find it for.
      say: 'Press {observe.problem.next}, or the button “{title:observe.problem.next}”, while the first row is the one followed.',
      then: 'The rows are this piece of work’s own now, and the one where it went wrong is marked.',
      point: { command: 'observe.problem.next' },
      keys: [{ run: 'observe.problem.next' }],
      // The trace is open, and another row is picked than as the task began: the one the problem is at.
      done: (now, began) => atProblem(now) && seen(now).picked !== seen(began).picked,
      // "Next problem" pressed before the card names it has done all of this already, and pressed again it
      // changes nothing where that problem is the piece of work's last: the task is done by the key all the same.
      ran: atProblem,
    },
    {
      id: 'lens',
      // The legend's button by the words it begins with, whatever the shapes show at that moment.
      say: `Press {factory.lens.next}, or the button “${SHAPES_SHOW}: …” in the legend, and choose another row.`,
      then: 'The shapes show one thing at a time; the legend says which.',
      point: { place: 'legend.lens' },
      keys: [{ run: 'factory.lens.next' }],
      done: (now, began) => now.ui.lens.observe !== began.ui.lens.observe,
    },
  ],
}
