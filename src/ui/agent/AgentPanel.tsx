import { useEffect, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { useKeeping } from '../../persistence/status'
import { agentApi } from '../../remote/agent'
import { useRemote } from '../../remote/status'
import { StatusLine } from '../kit'
import { agent, useAgent } from './agent'
import { AgentHeader } from './AgentHeader'
import { practising } from './asking'
import { isWorking, workingTurn } from './chat'
import { Composer } from './Composer'
import { Conversation } from './Conversation'
import { useFilesHeld } from './filesHeld'
import { lookWhetherKept, useKeptNow } from './history/keptNow'
import { useKeyboardKept } from './keyboardKept'
import { keepKeyboard } from './keyboardStays'
import { LOOKING_FOR_SERVER, NOT_KEPT_SAYS_CHAT } from './history/words'
import { HarnessMissing, LocalOnly, NoServer, PracticeDrawing, ServerWaits, ServiceFailed, Suggestions, Unavailable, Waiting } from './States'
import { useSavedOnOpening } from './savedOnOpening'
import { harnessInUse, TUTORIAL_CHAT } from './store'
import { useHeldFoot, useTabIsLow } from './tabLow'
import { useTaskLine, useTutorialTitle } from './aboutTutorial'
import { TutorialStart } from './TutorialChat'
import { dropToAdd, SAVING_TO_WORKSPACE } from './words'
import { pastedInTheChat, typedOnAButton } from './wordsIntoBox'

/**
 * The root of the chat's panel: everything of the chat stands in it, and `state` says which state it shows. Who
 * has the keyboard on a button anywhere in it is writing a message: a character typed there is laid in the
 * message box and the keyboard goes with it, and so are words pasted there, while a pasted picture waits above
 * the box (./wordsIntoBox.ts): no letter of a message is a key of the drawing, and no paste a shape on it. And
 * a press of the pointer on a button of the panel that has no list of its own does not take the keyboard of a
 * person who was writing out of the chat (./keyboardKept.ts). The same holds where the panel shows no message
 * box: what is written on a card's button or at a wait is never the drawing's. And the keyboard that stood on a
 * thing the panel takes off the page stays with the panel, each time it is drawn anew (./keyboardStays.ts).
 * Files dragged from a folder of the computer are taken anywhere on it: while they are held over it, it wears
 * the frame of the drawing's drop with one sentence, and let go they wait above the message box (./filesHeld.ts).
 * The lowest tab (./tabLow.ts) scrolls as a whole under its foot, so that the message box and Send stay in sight
 * whatever the header holds (src/styles/agent.css, "the lowest tab").
 */
export function ChatRoot({ state, children }: { state: string; children: ReactNode }) {
  const keyboardKept = useKeyboardKept()
  const root = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (root.current) keepKeyboard(root.current, agent)
  })
  const filesHeld = useFilesHeld(root)
  const { lowest } = useTabIsLow(root)
  useHeldFoot(root, lowest)
  return (
    <section
      ref={root}
      className={lowest ? 'agent agent--lowest' : 'agent'}
      aria-label="Agent chat"
      data-agent-panel=""
      data-agent-state={state}
      onKeyDown={(key) => typedOnAButton(key, agent)}
      onPaste={(paste) => pastedInTheChat(paste, agent)}
      {...keyboardKept}
    >
      {children}
      {filesHeld !== null && (
        <div className="so-drop agent__drop" role="status" data-testid="agent-drop-hint">
          <span className="so-drop__note">{dropToAdd(filesHeld)}</span>
        </div>
      )}
    </section>
  )
}

/**
 * The chat with an agent, in the side panel's Agent tab (docs/ARCHITECTURE.md §4.16).
 *
 * What it shows depends on where things stand, each state in plain words with its way out: no local server,
 * a server that gave no answer in time (the chat waits, and comes back by itself),
 * a server without the agent chat, a harness that is not installed; otherwise the conversation and the message
 * box. A diagram that is not in the workspace yet is saved there as its chat opens (./savedOnOpening.ts), and
 * stands as a state with its button only where it is not; while it is saved, by itself or at that button, the
 * tab shows that it waits. A tutorial's practice drawing is not in the
 * workspace either, and is never offered a place there: while its tutorial is in hand and the server takes a
 * turn about one, the tab is a chat about the tutorial (./aboutTutorial, ./TutorialChat); otherwise the way out
 * of its state is the way back.
 */
export function AgentPanel({ active }: { active: boolean }) {
  const service = useAgent((s) => s.service)
  const serviceError = useAgent((s) => s.serviceError)
  const announcement = useAgent((s) => s.announcement)
  const connected = useRemote((s) => s.connected)
  const diagram = useRemote((s) => s.documentId)
  const opening = useRemote((s) => s.state === 'loading')
  const practice = useKeeping(practising)
  const tutorial = useTutorialTitle()
  const takesTutorials = useAgent((s) => s.tutorials)
  /** The tab is a chat about the tutorial in hand: a practice tab, on a server that takes a turn about one. */
  const tutorialChat = diagram === null && practice && takesTutorials && tutorial !== null
  /** What the chat on the stage is about: the workspace diagram, else the tutorial in hand; null with neither. */
  const about = diagram ?? (tutorialChat ? TUTORIAL_CHAT : null)
  const chat = useAgent((s) => (about ? s.chats[about] : undefined))
  const restoring = useAgent((s) => (about ? s.restoring[about] === true : false))
  const inUse = useAgent((s) => harnessInUse(s))
  const fallback = useAgent((s) => s.harnesses.find((h) => h.installed && h.id === s.defaultHarness) ?? s.harnesses.find((h) => h.installed) ?? null)

  // Look for the server the first time the tab is shown, and again when the app finds one by itself.
  useEffect(() => {
    if (!active) return
    const now = agent.store.getState().service
    if (now === 'unknown' || (now === 'absent' && connected)) void agent.check()
  }, [active, connected])

  // What is on the stage has its own chat; bring it back if this tab was reloaded.
  useEffect(() => {
    if (active && service === 'ready' && about) void agent.openChat(about)
  }, [active, service, about])

  useTaskLine(active && tutorialChat)

  // While the server cannot write chats, the chat of a diagram says so itself: asked as that chat shows and as
  // each of its turns ends, which is when the server writes it.
  const keepsChats = useAgent((s) => s.keepsChats)
  const turnsEnded = chat ? chat.turns.filter((turn) => !isWorking(turn)).length : 0
  const notKept = useKeptNow((s) => s.problem)
  useEffect(() => {
    if (active && service === 'ready' && keepsChats && diagram !== null) void lookWhetherKept(agentApi)
  }, [active, service, keepsChats, diagram, turnsEnded])

  const savedByItself = useSavedOnOpening(active, active && service === 'ready' && about === null && !opening && !practice)
  // A save asked for at the state's own button shows as the one made by itself does: the button makes way for the
  // wait, which holds the keyboard and what is typed until the message box is there (./keyboardStays.ts).
  const saving = useAgent((s) => s.saving)

  const ready = service === 'ready' && about !== null
  const working = workingTurn(chat) !== undefined
  const started = chat !== undefined && (chat.turns.length > 0 || (chat.said?.length ?? 0) > 0)
  const missing = ready && inUse && !inUse.installed ? inUse : null

  let state = null
  if (service === 'unknown' || service === 'checking') state = <Waiting>{LOOKING_FOR_SERVER}</Waiting>
  else if (service === 'absent') state = <NoServer />
  else if (service === 'unanswered') state = <ServerWaits />
  else if (service === 'unavailable') state = <Unavailable />
  else if (service === 'failed') state = <ServiceFailed error={serviceError} />
  else if (about === null) state = opening ? <Waiting>Opening the diagram from the workspace</Waiting> : practice ? <PracticeDrawing /> : savedByItself || saving ? <Waiting>{SAVING_TO_WORKSPACE}</Waiting> : <LocalOnly />
  else if (restoring) state = <Waiting>{tutorialChat ? 'Bringing back this chat' : "Bringing back this diagram's chat"}</Waiting>

  return (
    <ChatRoot state={state ? service : 'chat'}>
      {ready && about && <AgentHeader diagram={about} started={started} tutorial={tutorialChat ? tutorial : null} />}
      {started && chat ? <Conversation chat={chat} /> : ready && !state ? tutorialChat ? <TutorialStart /> : <Suggestions /> : null}
      {state ? (
        <div className={started ? 'agent__foot' : 'agent__body'}>{state}</div>
      ) : (
        about && (
          <div className="agent__foot">
            {notKept !== null && keepsChats && diagram !== null && (
              <StatusLine tone="danger" className="agent__not-kept">
                {NOT_KEPT_SAYS_CHAT}
              </StatusLine>
            )}
            {missing && <HarnessMissing harness={missing} fallback={fallback && fallback.id !== missing.id ? fallback : null} />}
            <Composer diagram={about} tutorial={tutorialChat} working={working} blocked={missing ? `${missing.name} is not installed, so nothing can be sent to it.` : null} />
          </div>
        )
      )}
      {/* What a screen reader hears: each finished answer once, not the whole conversation again. */}
      <div className="agent__sr" aria-live="polite" aria-atomic="false">
        {announcement.text && <p key={announcement.n}>{announcement.text}</p>}
      </div>
    </ChatRoot>
  )
}
