import { openScenario } from '../../factory'
import { reviewBottleneck } from '../../samples/factory/reviewBottleneck'
import { useBottleneck } from '../../ui/factory/bottleneck/store'
import type { Tutorial } from '../types'
import { asPracticeWithOwnScenarios } from './shared/practice'
import { rowOf } from './shared/row'

/**
 * The tutorial about the fifth view: what work waits for. AI factory, on the example "Review becomes the
 * bottleneck". The person opens the view, goes to the bottleneck, tries the one that is picked, keeps it, moves on to
 * the next thing to try, and hides and shows the signs.
 *
 * Every word of the view comes from the registry and from `FACTORY_VIEW_INFO`: its name is never written here.
 *
 * Each task was carried out by real keys in the app before it was written down. What the app does that the
 * order of the tasks stands on: "Keep this change and look for the next bottleneck" can run once a try gets more done, and not after
 * "Prove it", which takes the what-if off the stage; so proving is named at the end and is no task.
 *
 * The five things to try stand under the view's own name in the panel on the right. That tab is forward when
 * the view is opened for the first time in a page, and not always after that (after "Do it for me" the panel
 * shows Design, with the view's tab beside it): so the end says under which name they are, and not that the
 * panel shows them.
 */

/**
 * The thing to try a person put in hand for the scenario in hand, read from the view's own store: null while
 * the view's rule names it, the id of a thing to try once the person has moved on to another.
 */
function inHand(): string | null {
  return useBottleneck.getState().cursor[openScenario().id] ?? null
}

export const tutorial: Tutorial = {
  ...rowOf('bottleneck'),
  // Its scenarios under ids of their own: the view keeps the thing to try in hand, what was put aside and what
  // was kept BY SCENARIO, so under the example's own ids a second time in the same tab began with what the
  // first time left (seen: the thing to try `sendLess` in hand where the first time had `allHours`).
  drawing: () => asPracticeWithOwnScenarios(reviewBottleneck()),
  opens: { view: 'build', mode: '2d' },
  facts: inHand,
  tasks: [
    {
      id: 'open',
      say: 'Press {factory.view.bottleneck}, or the ringed tab.',
      then: 'The signs on the stage say what work waits for.',
      point: { place: 'views.bottleneck' },
      keys: [{ run: 'factory.view.bottleneck' }],
      done: (now) => now.ui.factoryView === 'bottleneck' && now.run.status === 'ready' && now.run.constraint !== null && now.run.constraint.at !== null,
    },
    {
      id: 'go',
      say: 'Press {bottleneck.go}, or click the ringed shape.',
      then: 'The bottleneck: the one shape that sets the pace of the whole factory.',
      point: { shape: 'Reviewers' },
      keys: [{ run: 'bottleneck.go' }],
      done: (now) => {
        const { nodeIds, edgeIds } = now.ui.selection
        return now.run.constraint !== null && now.run.constraint.at !== null && edgeIds.length === 0 && nodeIds.length === 1 && nodeIds[0] === now.run.constraint.at
      },
    },
    {
      id: 'try',
      say: 'Press {bottleneck.try}, or the button “{title:bottleneck.try}” under the drawing.',
      then: 'The card says what the try gets done, beside what was.',
      point: { command: 'bottleneck.try' },
      keys: [{ run: 'bottleneck.try' }],
      done: (now, began) => now.run.whatIf !== null && now.run.tried.length > began.run.tried.length,
    },
    {
      id: 'keep',
      say: 'Press the button “{title:bottleneck.keep}” under the drawing, or find it with {help.palette}.',
      then: 'What you tried is the scenario’s own now, and the bottleneck is looked for anew: it may have moved.',
      point: { command: 'bottleneck.keep' },
      // No key of its own: its button on the bar under the drawing, and the list of commands for the keyboard, as the sentence says.
      keys: [{ run: 'bottleneck.keep' }],
      done: (now, began) => now.run.whatIf === null && now.undo > began.undo,
    },
    {
      id: 'next',
      say: 'Press {bottleneck.play.next}, or choose {view:bottleneck}, then: “{title:bottleneck.play.next}”, in the Factory menu.',
      then: 'The next thing to try. There are five things in order, from finding the bottleneck to looking again.',
      point: { menu: 'factory', row: 'bottleneck.play.next' },
      keys: [{ run: 'bottleneck.play.next' }],
      done: (now, began) => now.own !== began.own,
    },
    {
      id: 'signs',
      say: 'Press {factory.waits} twice, or the eye in the legend twice.',
      then: 'The signs go, and come back.',
      point: { place: 'legend.waits' },
      keys: [{ run: 'factory.waits' }, { run: 'factory.waits' }],
      done: [(now) => now.ui.waits === false, (now) => now.ui.waits === true],
    },
  ],
  end: 'The list of commands has “{title:bottleneck.prove}”, three trials of what you tried; the five things are under {view:bottleneck} on the right.',
}
