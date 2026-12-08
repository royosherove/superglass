import { BotMessageSquare, Check, Copy } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { onCommandsChanged } from '../../commands/registry'
import { useUI } from '../../store/uiStore'
import { goBack, goToTutorial, wayBack } from '../../tutorials/address'
import { ENDED_KEYS, FOOT_WORDS, footButtons, nextWords } from '../../tutorials/cardFoot'
import type { FootButton } from '../../tutorials/cardFoot'
import { leftLeave } from '../../tutorials/cardOnPage'
import { back, closeTab, doIt, leave, nextDoor, putBack, resume } from '../../tutorials/engine'
import { useTutorial } from '../../tutorials/store'
import type { TutorialState } from '../../tutorials/store'
import { CARD_WAITS } from '../../tutorials/waitWords'
import { wordsAsText, wordsOf } from '../../tutorials/words'
import type { Word } from '../../tutorials/words'
import { ASK_THE_AGENT, ASK_THE_AGENT_DOES, askAboutTutorial, COPY_THE_QUESTION, COPY_THE_QUESTION_DOES, lookForAgent, useAgentCanBeAsked } from '../agent/asking'
import { usePaletteChord } from '../chrome/usePaletteChord'
import type { WelcomePlace } from '../factory/welcomeOnce'
import { Button, Kbd, Progress, StatusLine, Tooltip } from '../kit'
import { Clip } from './Clip'
import { Room } from './Room'
import { usePlace } from './usePlace'

/**
 * The tutorial's card: what to do now, in one sentence, at the top of the stage. It is the layer's only box, and
 * it NEVER takes the keyboard: the person's hands are on the stage. Its buttons are kit buttons, so a click
 * leaves the keyboard where it was; the key of "Tutorials" moves the keyboard into the card and back.
 *
 * It stands where the welcome card would (`placeWelcome`, through ./place.ts and ./usePlace.ts): at the top of the stage, clear of
 * the open view's card, every bar and the view cube. It says so itself (`data-stage-bar`), so the drawing is
 * framed clear of it, names keep off it, and the legend and the welcome card give way to it.
 */

/** Draws again when a key changes: the registry changed, or single-key shortcuts were switched. */
function useKeysNow(): number {
  const count = useRef(0)
  return useSyncExternalStore(
    (listener) =>
      onCommandsChanged(() => {
        count.current++
        listener()
      }),
    () => count.current,
    () => 0,
  )
}

/** The full stop, comma or closing bracket that a text begins with; '' where it begins with none, and for what is no text. */
const markFirst = (word: Word | undefined): string => (word?.kind === 'text' ? (/^[.,;:!?)]+/.exec(word.text)?.[0] ?? '') : '')

/**
 * A sentence of a lesson as the card draws it: its keys as key caps, as they are at this moment. A cap and the
 * mark right after it are one element that the sheet does not break: a full stop never stands alone on a line.
 */
export function Words({ text }: { text: string }): ReactNode {
  useKeysNow()
  // The key of the list follows more than the registry: the interface, and where this keyboard has its slash.
  usePaletteChord()
  const words = wordsOf(text)
  return words.map((word, i) => {
    if (word.kind === 'text') return <span key={i}>{words[i - 1]?.kind === 'key' ? word.text.slice(markFirst(word).length) : word.text}</span>
    if (word.kind === 'key') {
      const mark = markFirst(words[i + 1])
      if (mark === '') return <Kbd key={i} chord={word.chord} />
      return (
        <span key={i} className="tutorial-cap-with-mark">
          <Kbd chord={word.chord} />
          {mark}
        </span>
      )
    }
    return (
      <span key={i}>
        {word.chord && (
          <>
            <Kbd chord={word.chord} /> and{' '}
          </>
        )}
        “{word.title}”
      </span>
    )
  })
}

/** The card as it stood when a press of the pointer began inside it. */
interface Held {
  state: TutorialState
  place: WelcomePlace | null
}

/**
 * Nothing moves under a press. A press of the pointer closes a name that is being typed and takes the keyboard
 * from "Leave": the line under the sentence then comes or goes, the foot moves by a line, and the release would
 * no longer be on the button that was pressed, so the press would be lost. So from the moment a press begins
 * inside the card until it has been delivered, the card stays exactly as it stood; then it shows what is.
 */
function usePressHeld(place: WelcomePlace | null): { held: Held | null; onPress: () => void } {
  const [held, setHeld] = useState<Held | null>(null)
  const letGo = useRef<(() => void) | null>(null)
  useEffect(() => () => letGo.current?.(), [])

  const onPress = (): void => {
    // A press whose release was never heard does not hold the card for good: the next press holds it anew.
    letGo.current?.()
    setHeld({ state: useTutorial.getState(), place })
    const stop = (): void => {
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
      window.removeEventListener('blur', release)
      letGo.current = null
    }
    const release = (): void => {
      stop()
      // After the click the release makes: it follows the release at once, before any timer.
      window.setTimeout(() => setHeld(null), 0)
    }
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
    window.addEventListener('blur', release)
    letGo.current = stop
  }
  return { held, onPress }
}

export function Card() {
  const card = useRef<HTMLDivElement>(null)
  const measured = usePlace(card)
  const live = useTutorial()
  const { held, onPress } = usePressHeld(measured)
  // The chat looks for its agents as the card appears: what its button says at the first reading is no guess.
  useEffect(lookForAgent, [])
  const canAsk = useAgentCanBeAsked()
  const place = held ? held.place : measured
  // The task a button is pressed at is the one the card shows: a press of the pointer may itself do that task.
  const { tutorial, phase, task: index, before, note, amiss, doing, asking, waitsFor, begun, finished, said, closeRefused } = held ? held.state : live
  if (!tutorial || phase === 'none') return null

  const total = tutorial.tasks.length
  const task = tutorial.tasks[index]
  const ended = phase === 'ended'
  const number = ended ? total : index + 1
  const from = wayBack()
  const next = ended ? nextDoor() : null
  // Which buttons the foot has is one rule (src/tutorials/cardFoot.ts): what an agent is told of the card
  // names the same ones.
  const foot = footButtons({ phase, amiss: amiss !== null, next: next !== null, wayBack: from !== null })
  const has = (button: FootButton): boolean => foot.includes(button)
  // One line under the sentence at the most, so the card keeps its height: what Escape just did, else why the
  // task cannot be done at all as the app stands, else why it cannot be done as said.
  const under = asking ? 'Enter leaves the tutorial. Esc goes back to the drawing.' : (amiss ?? note)
  const waits = phase === 'opening' || doing
  const yours = task !== undefined && task.keys.length === 0
  const close = closeRefused ? (
    <span className="tutorial-card__closed">You can close this tab.</span>
  ) : (
    <Button size="sm" data-tutorial-button="close" onClick={closeTab}>
      {FOOT_WORDS.close}
    </Button>
  )

  return (
    <div
      ref={card}
      className="tutorial-card"
      role="region"
      aria-label="Tutorial"
      data-stage-bar=""
      data-tutorial-card={tutorial.id}
      data-phase={phase}
      data-task={ended ? undefined : task?.id}
      data-placed={place ? '' : undefined}
      style={place ? { left: place.left, top: place.top, width: place.width } : undefined}
      onPointerDownCapture={onPress}
    >
      <div className="tutorial-card__head">
        <h2 className="tutorial-card__title">{tutorial.title}</h2>
        <span className="tutorial-card__count" data-tutorial-count="">
          {phase === 'left' ? `Left at ${number} of ${total}` : `${number} of ${total}`}
        </span>
      </div>
      <Progress className="tutorial-card__progress" value={(ended ? total : index) / total} />

      <div className="tutorial-card__words">
        {phase === 'opening' && (waitsFor === null ? <StatusLine busy>Putting the drawing back</StatusLine> : <StatusLine>{CARD_WAITS[waitsFor]}</StatusLine>)}

        {(phase === 'task' || ended) && before !== null && (
          <p className="tutorial-card__then" data-tutorial-then="">
            <Check className="tutorial-card__tick" aria-hidden="true" />
            <span>
              <Words text={before} />
            </span>
          </p>
        )}
        {phase === 'task' && task && (
          <p className="tutorial-card__say" data-tutorial-say="">
            <Words text={task.say} />
          </p>
        )}
        {(phase === 'task' || (phase === 'opening' && asking)) && under !== null && (
          <p className="tutorial-card__note" data-tutorial-note={asking ? 'leave' : amiss !== null ? 'amiss' : 'note'}>
            <Words text={under} />
          </p>
        )}
        {ended && tutorial.end && (
          <p className="tutorial-card__say" data-tutorial-end="">
            <Words text={tutorial.end} />
          </p>
        )}
        {/* The hands are still on the drawing: the card says which key brings the keyboard to its buttons. */}
        {ended && (
          <p className="tutorial-card__keys" data-tutorial-keys="">
            <Words text={ENDED_KEYS} />
          </p>
        )}
      </div>
      <Room tutorial={tutorial} />

      <div className="tutorial-card__foot">
        {has('putBack') && (
          <Button size="sm" variant="primary" data-tutorial-button="putBack" disabled={waits} onClick={() => putBack(index)}>
            {FOOT_WORDS.putBack}
          </Button>
        )}
        {has('taskBack') && (
          <Button size="sm" data-tutorial-button="taskBack" disabled={waits || index === 0} onClick={() => back(index)}>
            {FOOT_WORDS.taskBack}
          </Button>
        )}
        {has('doIt') && (
          <Button
            size="sm"
            data-tutorial-button="doIt"
            disabled={waits || yours}
            title={yours ? 'This one is yours.' : undefined}
            onClick={() => void doIt(index)}
          >
            {FOOT_WORDS.doIt}
          </Button>
        )}
        {/* Always there while a task is in hand, and a press always does something: with nobody to ask, it copies
            the question. What a press will do is said before it: to a pointer that rests on it, and to the keyboard
            as it comes. */}
        {has('ask') && (
          <Tooltip content={canAsk ? ASK_THE_AGENT_DOES : COPY_THE_QUESTION_DOES} side="bottom">
            <Button size="sm" icon={canAsk ? <BotMessageSquare /> : <Copy />} data-tutorial-button="ask" disabled={waits} onClick={askAboutTutorial}>
              {canAsk ? ASK_THE_AGENT : COPY_THE_QUESTION}
            </Button>
          </Tooltip>
        )}
        {/* Never disabled: a tutorial is never a trap, also while the drawing is put back. */}
        {has('leave') && (
          <Button size="sm" data-tutorial-button="leave" onClick={leave} onBlur={leftLeave}>
            {FOOT_WORDS.leave}
          </Button>
        )}
        {has('continue') && (
          <Button size="sm" variant="primary" data-tutorial-button="continue" onClick={resume}>
            {FOOT_WORDS.continue}
          </Button>
        )}
        {has('next') && next && (
          <Button size="sm" variant="primary" data-tutorial-button="next" onClick={() => goToTutorial(next.id)}>
            {nextWords(next.title)}
          </Button>
        )}
        {has('all') && (
          <Button size="sm" data-tutorial-button="all" onClick={() => useUI.getState().openDialog('tutorials')}>
            {FOOT_WORDS.all}
          </Button>
        )}
        {has('back') && (
          <Button size="sm" data-tutorial-button="back" onClick={() => goBack()}>
            {FOOT_WORDS.back}
          </Button>
        )}
        {has('close') && close}
      </div>

      {/* The task's clip, after the foot in the page: the keyboard walks the foot first. A clip a tutorial: its digests are made for one. */}
      <Clip key={tutorial.id} tutorial={tutorial} index={index} phase={phase} doing={doing} />

      {/* Said once when a task begins, and "Done." when it is done: each is a node of its own, new each time. The
          node of a task stays while the drawing is put back for the same task: it is not said once more. */}
      <div className="tutorial-card__polite" role="status" aria-live="polite" data-tutorial-polite="">
        {finished > 0 && <span key={`done-${tutorial.id}-${finished}`}>Done. </span>}
        {(phase === 'task' || phase === 'opening') && said !== null && tutorial.tasks[said] && <span key={`task-${begun}`}>{wordsAsText(tutorial.tasks[said].say)}</span>}
        {ended && tutorial.end && <span key="end">{wordsAsText(tutorial.end)}</span>}
      </div>
    </div>
  )
}
