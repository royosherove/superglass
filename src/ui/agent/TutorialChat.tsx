import { Button } from '../kit'
import { useTutorialStands } from './aboutTutorial'
import { tutorialAsks } from './asking'
import { personDidLast } from './chat'
import type { Chat } from './chat'
import { START_BLOCK } from './startBlock'
import { putInMessageBox } from './suggestions'

/*
 * What the Agent tab shows of a chat that is about a tutorial, beside the conversation: the empty chat's two
 * sentences, and the things to ask under the message box. The agent answers in words; the card does.
 */

/** The empty chat about a tutorial: who does what, in two short sentences. */
export function TutorialStart() {
  return (
    <div {...START_BLOCK} data-agent-tutorial-start="">
      <h3 className="agent__start-title">Ask about this tutorial</h3>
      <p className="agent__start-hint">The agent answers in words; the card does the task. Nothing is sent until you press Enter.</p>
    </div>
  )
}

/**
 * The things to ask under the message box, as the tutorial stands (`tutorialAsks`). A press puts the text in the
 * box, after what the person has written there, and sends nothing. Once the app has said that another task is in
 * hand because the person did the one before it themselves, the first reads "I did it. What next?" until the
 * person has written: not after "Do it for me" or "Back". A tutorial that was left, or is finished, has things of
 * its own to ask.
 */
export function TutorialAsks({ chat }: { chat: Chat | undefined }) {
  const asks = tutorialAsks(useTutorialStands(), personDidLast(chat))
  return (
    <ul className="agent__asks" aria-label="Things to ask about this tutorial">
      {asks.map((ask) => (
        <li key={ask}>
          <Button size="sm" className="agent__ask" data-agent-ask="" onClick={() => putInMessageBox(ask, { keep: true })}>
            {ask}
          </Button>
        </li>
      ))}
    </ul>
  )
}
