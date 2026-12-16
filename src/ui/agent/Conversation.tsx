import { BookOpen, Check, CircleAlert, CircleStop, Copy, Dot, Eye, ListChecks, Minus, Pencil, Plus, Users } from 'lucide-react'
import { Fragment, memo, useCallback, useEffect, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { saysStyleChanged } from '../../api/agentStyle'
import { openDiagramOfWorkspace } from '../../remote/openDiagram'
import { useUI } from '../../store/uiStore'
import { Button, MessageList, StatusLine } from '../kit'
import { focusAgentChat } from './actions'
import { agent, useAgent } from './agent'
import { ACTIVITY_FOLD, activitySummary, answerCopyText, elapsedWords, endWords, isTakingLong, isWorking, saidAfter, turnAnsweredBy } from './chat'
import type { ActivityLine, Chat, ChatTurn } from './chat'
import { copyText, isCopyKey, textIsSelected } from './copy'
import { RichText } from './RichText'
import { SaidFiles } from './SaidFiles'
import { SaidPictures } from './SaidPictures'
import { PutBackStyle } from './StyleBack'
import type { StyleTurn } from './StyleBack'
import { pasteToAskAgain } from './words'

const KIND_ICONS: Record<string, ReactNode> = {
  read: <BookOpen />,
  add: <Plus />,
  change: <Pencil />,
  remove: <Minus />,
  view: <Eye />,
  agent: <Users />,
}

function kindIcon(kind: string): ReactNode {
  return KIND_ICONS[kind] ?? <Dot />
}

/** The way into a diagram the agent made: one press, or Enter or Space on it, opens it in place of the diagram on the stage. */
function OpenMade({ id }: { id: string }) {
  return (
    <Button size="sm" variant="ghost" data-agent-open-made={id} onClick={() => void openDiagramOfWorkspace(id)}>
      Open it
    </Button>
  )
}

/** What a line of the things done offers beside it: the way into the diagram it made, or the way back from a change of the person's style guide. */
function lineOffers(entry: ActivityLine, of: StyleTurn | null): ReactNode {
  if (entry.diagram !== undefined) return <OpenMade id={entry.diagram} />
  return of !== null && saysStyleChanged(entry.line) ? <PutBackStyle {...of} /> : undefined
}

/** One thing the agent did, with what it offers beside it. `of`: the turn it was done in, once the server has named it. */
function DidLine({ entry, of }: { entry: ActivityLine; of: StyleTurn | null }) {
  return (
    <StatusLine icon={kindIcon(entry.kind)} action={lineOffers(entry, of)}>
      {entry.line}
    </StatusLine>
  )
}

/** The things the agent did between two stretches of text: a quiet line each, one line when there are many. */
function Activity({ lines, live, of }: { lines: ActivityLine[]; live: boolean; of: StyleTurn | null }) {
  const [open, setOpen] = useState(false)
  if (lines.length <= ACTIVITY_FOLD) {
    return (
      <div className="agent__activity">
        {lines.map((entry, i) => (
          <DidLine key={i} entry={entry} of={of} />
        ))}
      </div>
    )
  }
  const { count, label, latest } = activitySummary(lines)
  return (
    <div className="agent__activity">
      <StatusLine
        icon={<ListChecks />}
        action={
          <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Hide steps' : `Show all ${count}`}
          </Button>
        }
      >
        {label}. {live ? 'Latest' : 'Last'}: {latest}
      </StatusLine>
      {lines.map((entry, i) => lineOffers(entry, of) !== undefined && <DidLine key={i} entry={entry} of={of} />)}
      {open && (
        <ol className="agent__steps" aria-label="Steps">
          {lines.map((entry, i) => (
            <li key={i}>{entry.line}</li>
          ))}
        </ol>
      )}
    </div>
  )
}

/** Re-renders now and then while `on`, for the line that says how long the agent has been at it. */
function useClock(on: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!on) return
    const timer = window.setInterval(() => setNow(Date.now()), 5000)
    return () => window.clearInterval(timer)
  }, [on])
  return now
}

/** The last line of a turn: what the agent is doing right now, or how the turn ended. */
function TurnEnd({ turn, last, resting }: { turn: ChatTurn; last: boolean; resting: boolean }) {
  const stopping = useAgent((s) => s.stopping === turn.key)
  const working = isWorking(turn)
  const now = useClock(working)

  if (working) {
    let words = turn.status === 'sending' ? 'Sending' : 'Working'
    if (stopping) words = 'Stopping'
    else if (isTakingLong(turn, now)) {
      words = `Still working, ${elapsedWords(now - turn.startedAt)} so far. You can keep drawing, or stop the agent.`
    }
    return (
      <StatusLine busy className="agent__end">
        {words}
      </StatusLine>
    )
  }
  // A message whose pictures this page holds no bytes of cannot be asked again from here: a line says what to do, in the button's place.
  const unheld = turn.pictures?.some((picture) => picture.data === undefined) === true
  const askAgain = (
    <Button
      size="sm"
      variant="ghost"
      onClick={(e) => {
        // A click with the mouse leaves no ring on the button, and must not leave the keyboard on one either.
        const byKeyboard = e.currentTarget.matches(':focus-visible')
        void agent.retry(turn.key)
        // The button is about to go (a new turn is the last one now): the keyboard moves to the box, where Esc
        // stops the agent and the next message starts.
        focusAgentChat(!byKeyboard)
      }}
    >
      {turn.status === 'failed' ? 'Try again' : 'Ask again'}
    </Button>
  )
  // Under the last turn; and under every message that was not sent (it failed and holds no name of the server),
  // wherever it stands, while no agent works: a press sends it again as the newest message, and its row stays.
  // Once the server took a message that a press under a row sent, that row has no button any more.
  const notSent = turn.status === 'failed' && turn.id === null
  const again = !turn.sentAgain && (last || (resting && notSent)) && turn.message && (unheld ? <span className="agent__pictures-again">{pasteToAskAgain(turn.pictures?.length ?? 0)}</span> : askAgain)
  // How the turn ended, in the words that are also what copying it gives (`endWords`).
  const words = endWords(turn)
  if (turn.status === 'stopped') {
    return (
      <StatusLine icon={<CircleStop />} action={again} className="agent__end">
        {words}
      </StatusLine>
    )
  }
  if (turn.status === 'failed') {
    return (
      <StatusLine tone="danger" icon={<CircleAlert />} action={again} className="agent__end">
        {words}
      </StatusLine>
    )
  }
  if (words) return <StatusLine className="agent__end">{words}</StatusLine>
  return null
}

/** A message of the conversation: what the person asked in a turn, or the agent's answer to it. */
const MESSAGE = '[data-agent-msg]'

/** The names of a turn's two messages, as `data-agent-msg` carries them. */
function messageIds(turn: ChatTurn): { asked: string; answer: string } {
  return { asked: `${turn.key}:you`, answer: `${turn.key}:agent` }
}

/** ↑, ↓, Home and End on a message take the keyboard to its neighbour, the first or the last. True when the key was one of them. */
function moveAmongMessages(from: HTMLElement, key: string): boolean {
  if (key !== 'ArrowUp' && key !== 'ArrowDown' && key !== 'Home' && key !== 'End') return false
  const all = [...(from.closest('.agent__log')?.querySelectorAll<HTMLElement>(MESSAGE) ?? [])]
  const at = all.indexOf(from)
  const to = key === 'ArrowUp' ? all[at - 1] : key === 'ArrowDown' ? all[at + 1] : key === 'Home' ? all[0] : all[all.length - 1]
  if (to && to !== from) to.focus()
  return true
}

interface TurnProps {
  /** The chat the turn is of: its pictures are asked of the server by it. */
  chatId: string
  turn: ChatTurn
  last: boolean
  /** True while no agent works in the chat. */
  resting: boolean
  /** Which of the turn's two messages Tab stops at, if either: the conversation has one such stop. */
  stop: 'asked' | 'answer' | null
  /** True for two seconds after the answer was copied: its button says so. */
  copied: boolean
  /** The keyboard came to a message: Tab stops there from now on. */
  onStop: (id: string) => void
  /** Copies a message: the answer by its button, either message by Mod+C. */
  onCopy: (id: string, text: string, whose: 'asked' | 'answer') => void
}

const Turn = memo(function Turn({ chatId, turn, last, resting, stop, copied, onStop, onCopy }: TurnProps) {
  const working = isWorking(turn)
  const ids = messageIds(turn)
  const answer = working ? '' : answerCopyText(turn)
  // What the turn was asked with: the agent, and its model and its effort where one was chosen.
  const by = turnAnsweredBy(turn)

  /** The keys of a message: Mod+C copies it, the arrows go to its neighbours. Tab, Esc and the rest are the kit's. */
  const keys = (whose: 'asked' | 'answer') => (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented) return
    if (isCopyKey(e)) {
      // Text the person selected is theirs to copy, and the browser does that. So is a message that is still arriving.
      const text = whose === 'asked' ? turn.message : answerCopyText(turn)
      if (textIsSelected() || !text) return
      e.preventDefault()
      e.stopPropagation()
      onCopy(whose === 'asked' ? ids.asked : ids.answer, text, whose)
      return
    }
    // The arrows move among the messages only from a message itself: inside it they belong to what has the keyboard.
    if (e.target !== e.currentTarget || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
    if (moveAmongMessages(e.currentTarget, e.key)) {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  return (
    <div className="agent__turn" data-agent-turn={turn.status}>
      {turn.message && (
        <div
          className="agent__said"
          data-agent-msg={ids.asked}
          data-k-control=""
          tabIndex={stop === 'asked' ? 0 : -1}
          onFocus={() => onStop(ids.asked)}
          onKeyDown={keys('asked')}
        >
          <span className="agent__sr">You asked: </span>
          <SaidPictures chatId={chatId} turn={turn} stop={stop === 'asked'} />
          <SaidFiles names={turn.fileNames} />
          {/* The bubble itself, border and padding: a drag with the mouse that starts anywhere on it starts in the message, never in the words for a screen reader. */}
          <div className="agent__said-text">{turn.message}</div>
        </div>
      )}
      <div
        className="agent__answer"
        data-agent-msg={ids.answer}
        data-k-control=""
        tabIndex={stop === 'answer' ? 0 : -1}
        onFocus={() => onStop(ids.answer)}
        onKeyDown={keys('answer')}
      >
        <span className="agent__sr">The agent: </span>
        {by && (
          <p className="agent__by" data-agent-by="">
            {by}
          </p>
        )}
        {turn.items.map((item, i) =>
          item.type === 'text' ? (
            <RichText key={i} text={item.text} />
          ) : (
            <Activity key={i} lines={item.lines} live={working && i === turn.items.length - 1} of={turn.id === null ? null : { chatId, turn: turn.id }} />
          ),
        )}
        <TurnEnd turn={turn} last={last} resting={resting} />
        {answer && (
          <div className="agent__tools" data-copied={copied ? '' : undefined}>
            <Button
              size="sm"
              variant="ghost"
              icon={copied ? <Check /> : <Copy />}
              data-agent-copy=""
              // One stop for Tab in the whole conversation: the button of the message the keyboard is on.
              tabIndex={stop === 'answer' ? 0 : -1}
              onClick={() => onCopy(ids.answer, answer, 'answer')}
            >
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
        )}
      </div>
    </div>
  )
})

/** The app's own lines that stand after so many turns: quiet, and plainly neither the person's nor the agent's. */
function AppLines({ chat, after }: { chat: Chat; after: number }) {
  return saidAfter(chat, after).map((line) => (
    <p key={line.key} className="agent__app-line" data-agent-app-line="" title={line.whole}>
      <span className="agent__sr">The app: </span>
      {line.whole === undefined ? (
        line.text
      ) : (
        // A path cut in its middle for the eyes: whole for a resting pointer (the title) and a screen reader.
        <>
          <span aria-hidden="true">{line.text}</span>
          <span className="agent__sr">{line.whole}</span>
        </>
      )}
    </p>
  ))
}

/** How long an answer's button says "Copied". */
const COPIED_MS = 2000

/**
 * The conversation so far. It follows its end while the answer arrives, unless the person scrolled up to read.
 *
 * Every text in it can be selected with the mouse and copied as text is anywhere. Every answer that has ended
 * has a Copy button, shown while the pointer or the keyboard is on the answer: it copies what the agent wrote,
 * as it wrote it. The messages can be walked with the keyboard: Tab stops at one of them (the last, until the
 * keyboard has been on another), ↑ and ↓ go to its neighbours, and Mod+C copies the message the keyboard is on.
 */
export function Conversation({ chat }: { chat: Chat }) {
  const [stop, setStop] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)

  useEffect(() => {
    if (copied === null) return
    const timer = window.setTimeout(() => setCopied(null), COPIED_MS)
    return () => window.clearTimeout(timer)
  }, [copied])

  const onCopy = useCallback((id: string, text: string, whose: 'asked' | 'answer') => {
    void copyText(text).then((ok) => {
      if (!ok) return
      // An answer's own button says it; a message of the person's has none, so the app does.
      if (whose === 'answer') setCopied(id)
      else useUI.getState().toast('Copied your message.')
    })
  }, [])

  // Tab stops at one message: the one the keyboard was on last, else the last of the conversation.
  const lastTurn = chat.turns[chat.turns.length - 1]
  const known = stop !== null && chat.turns.some((turn) => stop === messageIds(turn).asked || stop === messageIds(turn).answer)
  const at = known ? stop : lastTurn ? messageIds(lastTurn).answer : null

  return (
    <MessageList aria-label="Conversation with the agent" pinKey={`${chat.chatId}:${chat.turns.length}:${chat.said?.length ?? 0}`} className="agent__log">
      <AppLines chat={chat} after={0} />
      {chat.turns.map((turn, i) => {
        const ids = messageIds(turn)
        return (
          <Fragment key={turn.key}>
            <Turn
              chatId={chat.chatId}
              turn={turn}
              last={i === chat.turns.length - 1}
              resting={!isWorking(lastTurn)}
              stop={at === ids.asked ? 'asked' : at === ids.answer ? 'answer' : null}
              copied={copied === ids.answer}
              onStop={setStop}
              onCopy={onCopy}
            />
            <AppLines chat={chat} after={i + 1} />
          </Fragment>
        )
      })}
      {/* For a screen reader: the button's word changes where it cannot hear it. */}
      <p className="agent__sr" role="status">
        {copied !== null ? 'Copied' : ''}
      </p>
    </MessageList>
  )
}
