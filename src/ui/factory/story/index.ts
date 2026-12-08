import { createElement, Fragment } from 'react'
import { registerFactoryView } from '../slots'
import './commands'
import { Extras } from './Extras'
import { storyHint } from './hint'
import { RecordingCard } from './RecordingCard'
import { StoryDock } from './StoryDock'
import { StoryPanel } from './StoryPanel'
import { enter, leave } from './telling'
import { WorkCard } from './WorkCard'

/**
 * The Story view of the AI factory interface (docs/design/ai-factory-spec.md, 9 and 5.7): what it puts in its
 * places, what happens when it opens and closes, and its commands. The app loads this file by itself
 * (src/app/factoryViews.ts) and nothing else imports the folder, so this is what puts the view on the screen.
 */

/** The card on the stage: "One piece of work", and under it the part that shows only while a story is being recorded. */
function Card() {
  return createElement(Fragment, null, createElement(WorkCard), createElement(RecordingCard))
}

/** What the Agent tab offers under its message box while Story is open (12.4). */
const SUGGESTIONS: readonly string[] = Object.freeze([
  'Tell the story of one request, start to finish',
  'Shorten every caption to one line',
  'Write presenter notes for each step',
  'Add a second way where a check fails',
])

registerFactoryView('story', {
  Panel: StoryPanel,
  // The storyboard: the view's timeline, a card for each stop. It starts closed, at one card's height, and Y
  // opens it; after that it is as the person left it.
  Dock: StoryDock,
  dock: { open: false, height: 132 },
  Card,
  // Record and Export, at the right end of the playback bar. Present is the shell's button, in every view.
  Extras,
  // The status bar's hint by what is going on: telling, recording, or the path the lead finds by itself. Null
  // where there is nothing to step through.
  hint: storyHint,
  enter,
  leave,
  // Story tells the lead alone: one piece of work, so its times and sums never change because someone
  // simulated (2.3). It shows a run the moment it opens: the shell asks the store for one after `enter` (5.3).
  part: 'lead',
  needsRun: true,
  suggestions: SUGGESTIONS,
})
