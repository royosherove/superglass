import { lineToFinish } from '../../samples/factory/lineToFinish'
import type { Tutorial } from '../types'
import { playsOn } from './shared/facts'
import { asPractice } from './shared/practice'
import { rowOf } from './shared/row'

/**
 * "A first factory". AI factory, Build, flat, on the example "A line to finish", which has three things left to
 * fix on purpose. The person plays one piece of work, opens the list of what is worth fixing, goes to a thing
 * on it and fixes it.
 *
 * Each task was carried out by real keys in the app before it was written down. What the app does that the
 * last task stands on: the first fix does not make the list shorter (it closes the loop, and "Coding agent can
 * give up…" comes in its place), so the task is done when the thing that was fixed is gone, never by a count.
 *
 * The list has two doors, and they do not leave the same behind. The key opens it with nothing in hand, so
 * "Go to the next thing to fix" goes to the first thing. The words "3 worth fixing" above the drawing are a
 * button that opens it ON the first thing, so the same key then goes to the second, and that is the one fixed
 * (seen: "Coding agent can give up…" is on the list afterwards either way). So no sentence says which thing it
 * is, and the sentence that names the button leaves the count out: it changes.
 *
 * So the last two tasks point at the list and not at a shape: a click on the row of a thing goes to it, as the
 * key goes to the first thing that is not in hand, and the ring stands round that row; and by the key's door the
 * shape the fix is about is Coding agent, by the button's door it is CI pipeline, and by both the fix offered for
 * the thing in hand is a button of its row in the list, which the ring stands round (seen: a click on it does the
 * task as the key does).
 */

export const tutorial: Tutorial = {
  ...rowOf('factory'),
  drawing: () => asPractice(lineToFinish()),
  opens: { view: 'build', mode: '2d' },
  tasks: [
    {
      id: 'play',
      say: 'Press {run.toggle}, or the Play button under the drawing.',
      then: 'These shapes are parts of a factory: they do work, wait and hand on.',
      point: { command: 'run.toggle' },
      keys: [{ run: 'run.toggle' }],
      done: (now) => playsOn(now),
    },
    {
      id: 'dock',
      say: 'Press {factory.dock}, or click “worth fixing” in the ring above the drawing.',
      then: 'The list of what is worth fixing before this factory runs well.',
      // The words themselves, which are the button: the rest of the chip opens nothing.
      point: { place: 'strip.fix' },
      keys: [{ run: 'factory.dock' }],
      done: (now) => now.ui.dock.build.open,
    },
    {
      id: 'next',
      say: 'Press {build.finding.next}, or click the ringed line of the list under the drawing.',
      then: 'The shape that thing to fix is about is marked.',
      // The words of the first thing of the list that is not in hand: the one the key goes to, by either door to the list.
      point: { place: 'dock.thing' },
      keys: [{ run: 'build.finding.next' }],
      done: (now, began) => {
        const is = now.ui.selection.nodeIds
        const was = began.ui.selection.nodeIds
        return is.length > 0 && (is.length !== was.length || is.some((id, i) => id !== was[i]))
      },
    },
    {
      id: 'fix',
      say: 'Press {build.fix}, or click the fix offered for that thing in the list.',
      then: 'Fixed. A fix can bring up the next thing: here the agent may now give up.',
      point: { place: 'dock.fix' },
      keys: [{ run: 'build.fix' }],
      // Something that was to fix as the task began is no longer on the list, and the drawing was changed for it.
      done: (now, began) => now.undo > began.undo && began.run.advice.some((was) => !now.run.advice.some((is) => is.id === was.id)),
    },
  ],
  // One key the fewer than the last two tasks pressed: with single-key shortcuts off a key is printed as the
  // palette's key and the command's title, and two of them leave no room for the chat.
  end: 'Go on with {build.finding.next}. {agent.chat} opens a chat with an agent that draws for you.',
}
