import { Check, Copy, FolderOpen, GraduationCap, HardDriveUpload, Hourglass, PackageX, ServerOff, TriangleAlert } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { UIEvent, WheelEvent as ReactWheelEvent } from 'react'
import { IN_THE_FOLDER } from '../../files/words'
import { NAME } from '../../name.mjs'
import type { AgentHarness } from '../../remote/agent'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Button, EmptyState, IconButton, StatusLine } from '../kit'
import { focusAgentChat, leaveAgentChat } from './actions'
import { agent, useAgent } from './agent'
import { useKeyboardStays } from './keyboardStays'
import { OwnAgentLine, OwnAgentPart } from './OwnAgent'
import { putOwnAgentAway } from './ownAgentRows'
import { useLiveChord } from '../chrome/useCommand'
import { START_BLOCK } from './startBlock'
import { canAnswer, harnessInUse } from './store'
import { putInMessageBox, useViewSuggestions } from './suggestions'
import { AGENT_DOCS, cannotAnswerLine, EMPTY_DIAGRAM_SUGGESTIONS, folderInBrief, folderNoteLine, folderNoteWords, NAME_A_FOLDER, NO_SERVER, SERVE_COMMAND, SUGGESTIONS, WAITING_FOR_SERVER, waitingHint } from './words'

/* ------------------------------------------------------------ what hangs over the conversation */

/**
 * Two things hang over the conversation and push nothing (choosing an agent moves nothing): the note of the agent
 * in use, under the header, and the notice of an agent that is not installed, above the message box. So that
 * everything of the conversation can still be read, the conversation keeps a foot as high as the notice and a
 * head as high as the note: room to scroll its last line above the one and its first line below the other.
 *
 * The moment something comes to hang, or goes, is the moment of a choice, and then nothing may move or scroll by
 * itself. So the room comes with the person's own next scroll of the conversation (the wheel, the keys, the
 * scroll bar; the wheel over the hanging thing too), and so does the place of "Jump to latest" above the notice:
 * - the foot when the person scrolls on past the end, or away from it. Not at a choice, and not when the list
 *   itself follows its end: a list that follows its end would scroll into room nobody asked for;
 * - the head with a scroll of its own length, so that nothing is seen to move; at the very top, where there is
 *   nothing above, when the person asks for what is higher still.
 * When the hanging thing goes, the room that is out of view goes too (the foot at once, the head with the next
 * scroll); what of it is in view stays until it is scrolled away, because taking it would move what is read.
 *
 * The stylesheets read four lengths from the panel: --agent-room (the height between the header and the foot,
 * which neither hanging thing may fill: settings.css, agent.css), --agent-head, --agent-foot and --agent-jump.
 * The head and the foot are whole pixels (the hanging thing's height, rounded up): a list scrolls by whole pixels,
 * so only then is the scroll that brings the room exactly as long as the room.
 */
const CHAT = '[data-agent-panel]'
/** What scrolls between the header and the foot: the conversation, or the empty chat. */
const BOX = '.agent__log .k-msglist__scroll, .agent__start'
const KEYS_UP = ['ArrowUp', 'PageUp', 'Home']
const KEYS_DOWN = ['ArrowDown', 'PageDown', 'End', ' ']

/** How the person is scrolling the conversation; null at any other moment (a choice, a window that changes size). */
type Scrolling = 'up' | 'down' | 'moved' | null

interface Hanging {
  /** How high each one hangs now; 0 while it does not. */
  note: number
  notice: number
  /** The head and the foot the conversation has now, and how far "Jump to latest" stands above its place. */
  head: number
  foot: number
  jump: number
  /** Takes the listeners off the panel. */
  stop: () => void
}

const hanging = new WeakMap<HTMLElement, Hanging>()

function length(panel: HTMLElement, name: string, px: number): void {
  if (px > 0) panel.style.setProperty(name, `${Math.round(px * 100) / 100}px`)
  else panel.style.removeProperty(name)
}

/** True while the list is told its place (below): that scroll event is nobody's scroll. */
let telling = false

/**
 * Tells the kit's list where it stands. The list learns its place from its scroll events alone: one that is
 * upward of the place it remembers is the person scrolling away, and any other that ends short of the end it
 * takes for its own following, and goes to the end again. Room that comes above what is in view changes the
 * number of every place, so the list is told twice: where the person has brought it, in the numbers it knows,
 * and then where that is in the new ones. Without this the next scroll upward that is shorter than the room
 * (one notch of a wheel under a note) read as no scroll upward at all, and the list went back to its end.
 */
function tell(box: HTMLElement): void {
  telling = true
  try {
    box.dispatchEvent(new Event('scroll'))
  } finally {
    telling = false
  }
}

/** Brings the head, the foot and the place of "Jump to latest" in line with what hangs, as far as the moment allows. */
function settle(panel: HTMLElement, state: Hanging, scrolling: Scrolling): void {
  const box = panel.querySelector<HTMLElement>(BOX)
  const at = box?.scrollTop ?? 0
  let to = at
  if (!box) {
    state.head = 0
    state.foot = 0
    state.jump = 0
  } else {
    const end = box.scrollHeight - box.clientHeight
    const atEnd = at >= end - 1
    // What of the foot is in view: taking that away would move what the person is reading.
    const inView = at <= 0 ? 0 : Math.min(state.foot, Math.max(0, at - (end - state.foot)))
    const comes = scrolling === 'up' || scrolling === 'down' || (scrolling === 'moved' && !atEnd)
    const foot = Math.max(comes ? state.notice : Math.min(state.foot, state.notice), inView)
    // Scrolled on past the end: into the foot, as far as it goes (where a list that follows its end goes anyway).
    if (scrolling === 'down' && atEnd && foot > state.foot) to += foot - state.foot
    state.foot = foot
    if (scrolling) {
      state.jump = state.notice
      if (state.note > state.head) {
        if (at > 0) to += state.note - state.head
        if (at > 0 || scrolling !== 'down') state.head = state.note
      } else if (state.note < state.head) {
        const gone = scrolling === 'down' ? state.head - state.note : Math.min(state.head - state.note, at)
        state.head -= gone
        to = Math.max(0, to - gone)
      }
    }
  }
  const shifts = box !== null && to !== at
  if (shifts) tell(box)
  length(panel, '--agent-head', state.head)
  length(panel, '--agent-foot', state.foot)
  length(panel, '--agent-jump', state.jump)
  if (shifts) {
    box.scrollTop = to
    tell(box)
  }
  if (state.note === 0 && state.notice === 0 && state.head === 0 && state.foot === 0 && state.jump === 0) {
    state.stop()
    hanging.delete(panel)
    length(panel, '--agent-room', 0)
  }
}

/** The panel's record of what hangs in it; the first time, with the listeners that hear the person scroll. */
function hangingIn(panel: HTMLElement): Hanging {
  const known = hanging.get(panel)
  if (known) return known
  const inBox = (target: EventTarget | null) => target instanceof Element && target.closest(BOX) !== null
  const onScroll = (e: Event) => {
    if (!telling && e.target instanceof Element && e.target.matches(BOX)) settle(panel, state, 'moved')
  }
  const onWheel = (e: WheelEvent) => {
    if (e.deltaY !== 0 && inBox(e.target)) settle(panel, state, e.deltaY < 0 ? 'up' : 'down')
  }
  const onKey = (e: KeyboardEvent) => {
    // The keys that scroll the conversation are the ones pressed on the list itself, not on a button in it.
    if (!(e.target instanceof Element) || !e.target.matches(BOX) || e.metaKey || e.ctrlKey || e.altKey) return
    if (KEYS_UP.includes(e.key)) settle(panel, state, 'up')
    else if (KEYS_DOWN.includes(e.key)) settle(panel, state, 'down')
  }
  const state: Hanging = {
    note: 0,
    notice: 0,
    head: 0,
    foot: 0,
    jump: 0,
    stop: () => {
      panel.removeEventListener('scroll', onScroll, true)
      panel.removeEventListener('wheel', onWheel, true)
      panel.removeEventListener('keydown', onKey, true)
    },
  }
  panel.addEventListener('scroll', onScroll, { capture: true, passive: true })
  panel.addEventListener('wheel', onWheel, { capture: true, passive: true })
  panel.addEventListener('keydown', onKey, true)
  hanging.set(panel, state)
  return state
}

/**
 * For the note and the notice: what the element that hangs takes (`ref`, `onWheel`, `onScroll`). While it hangs
 * the panel knows its height (the conversation keeps that much room for it) and the height it may have at the
 * most; and the wheel over it scrolls the conversation under it. One so long that it scrolls in itself scrolls
 * first, as far as it goes that way, and hands what is left of the wheel on to the conversation.
 */
function useHangs(which: 'note' | 'notice') {
  const ref = useRef<HTMLDivElement>(null)
  /** Where the element stood in itself when it last told of a scroll: its place before the wheel that is heard now. */
  const place = useRef(0)
  useLayoutEffect(() => {
    const el = ref.current
    const panel = el?.closest<HTMLElement>(CHAT)
    if (!el || !panel) return
    const head = panel.querySelector('.agent__head')
    const foot = panel.querySelector('.agent__foot')
    const measure = () => {
      // The room between the header and the foot first: how high the element may be depends on it.
      const from = head?.getBoundingClientRect().bottom ?? panel.getBoundingClientRect().top
      const to = foot?.getBoundingClientRect().top ?? panel.getBoundingClientRect().bottom
      length(panel, '--agent-room', to - from)
      // The record is asked for each time: one with nothing in it is put down (a tab that is not showing).
      const state = hangingIn(panel)
      state[which] = Math.ceil(el.getBoundingClientRect().height)
      settle(panel, state, null)
    }
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    for (const watched of [el, panel, head, foot]) if (watched) observer?.observe(watched)
    return () => {
      observer?.disconnect()
      const state = hanging.get(panel)
      if (!state) return
      state[which] = 0
      settle(panel, state, null)
    }
  }, [which])

  const onWheel = (e: ReactWheelEvent<HTMLElement>) => {
    const el = e.currentTarget
    const panel = el.closest<HTMLElement>(CHAT)
    const box = panel?.querySelector<HTMLElement>(BOX)
    if (!panel || !box || e.deltaY === 0) return
    let by = e.deltaY
    if (e.deltaMode === 1) by *= 16
    else if (e.deltaMode === 2) by *= box.clientHeight
    // What the hanging thing takes of the wheel itself: as far as it can still scroll that way. That is nothing
    // where it does not scroll in itself or stands at its own end (under two pixels is the rounding of its three
    // lengths, not room to scroll). The rest of the wheel goes on to the conversation. Its place is the one it
    // last told of, not the one it has now: a browser may have scrolled it by this wheel before the wheel is
    // heard here, and that scroll would be counted a second time.
    const most = el.scrollHeight - el.clientHeight
    const from = Math.max(0, Math.min(place.current, most))
    const can = by < 0 ? from : most - from
    const rest = Math.abs(by) - (can < 2 ? 0 : can)
    if (rest <= 0) return
    const state = hanging.get(panel)
    if (state) settle(panel, state, by < 0 ? 'up' : 'down')
    box.scrollTop += by < 0 ? -rest : rest
  }
  const onScroll = (e: UIEvent<HTMLElement>) => {
    place.current = e.currentTarget.scrollTop
  }
  return { ref, onWheel, onScroll }
}

/** A command to run in a terminal, with a button that copies it. */
function CommandLine({ command }: { command: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(timer)
  }, [copied])

  const copy = () => {
    navigator.clipboard.writeText(command).then(
      () => setCopied(true),
      () => useUI.getState().toast('The command could not be copied. Select it and copy it by hand.', 'error'),
    )
  }
  return (
    <div className="agent__command">
      <code className="agent__command-text">{command}</code>
      <IconButton
        size="sm"
        icon={copied ? <Check /> : <Copy />}
        label={copied ? 'Copied' : 'Copy the command'}
        data-agent-focus=""
        onClick={copy}
      />
    </div>
  )
}

/**
 * Asks the server again. While that is under way the button stays where it is and keeps the keyboard (a button
 * that is switched off drops it to the page): it says "Checking" and takes no second press. When the answer
 * changes what the panel shows, the button goes, and the keyboard goes on to the message box or to the new
 * state's way out.
 */
function CheckAgain({ focus = false }: { focus?: boolean }) {
  const checking = useAgent((s) => s.service === 'checking' || s.refreshing)
  return (
    <Button
      size="sm"
      aria-disabled={checking || undefined}
      {...(focus ? { 'data-agent-focus': '' } : {})}
      onClick={(e) => {
        if (checking) return
        const button = e.currentTarget
        // A click with the mouse leaves no ring on the button, and must not leave the keyboard on one either.
        const byKeyboard = button.matches(':focus-visible')
        void agent.check(true).then(() => window.setTimeout(() => !button.isConnected && focusAgentChat(!byKeyboard), 0))
      }}
    >
      {checking ? 'Checking' : 'Check again'}
    </Button>
  )
}

/**
 * Looking for the server, fetching the diagram or a chat, saving the drawing to the workspace: a quiet line,
 * nothing to do but wait. The keyboard of someone who came to the chat stands on it meanwhile
 * (`data-agent-wait`: `focusAgentChat` of ./actions), so that what they type is the chat's from the first
 * letter (./wordsIntoBox.ts), and goes on to what the panel shows next (./keyboardStays.ts).
 */
export function Waiting({ children }: { children: string }) {
  useKeyboardStays()
  return (
    <div className="agent__state" data-agent-wait="" tabIndex={-1}>
      <StatusLine busy>{children}</StatusLine>
    </div>
  )
}

/** No Superglass server behind this page: what it is for, and the one command that starts it. */
export function NoServer() {
  return (
    <div className="agent__state">
      <EmptyState
        icon={<ServerOff />}
        title={NO_SERVER}
        hint={`The agent chat starts your own agent (Claude Code, Kiro CLI and others) on this computer and lets it draw here. Run this in a terminal, ${IN_THE_FOLDER}, then carry on in the page it opens.`}
        action={
          <div className="agent__actions">
            <CommandLine command={SERVE_COMMAND} />
            <CheckAgain />
          </div>
        }
      />
    </div>
  )
}

/**
 * A server is expected and the page stopped waiting for its answer: it is busy, or the browser could not get
 * through to it (the app is open in many tabs). Nothing says that it is not running, so neither does this state:
 * it says that the chat waits and comes back by itself (the chat looks again every few seconds while the page is
 * seen: `unanswered` in ./store.ts). Only where the page has no link of its own to the server either does it
 * name the command, in a sentence: the server may have been stopped.
 */
export function ServerWaits() {
  const linked = useRemote((s) => s.connected)
  return (
    <div className="agent__state">
      <EmptyState icon={<Hourglass />} title={WAITING_FOR_SERVER} hint={waitingHint(linked ? null : SERVE_COMMAND)} action={<CheckAgain focus />} />
    </div>
  )
}

/** The server is there but answers 501 for the agent chat. */
export function Unavailable() {
  return (
    <div className="agent__state">
      <EmptyState
        icon={<TriangleAlert />}
        title="The agent chat is not available on this server yet"
        hint={`The ${NAME.display} server behind this page is older than the app and has no agent chat. Update ${NAME.display}, start the server again, then check again.`}
        action={<CheckAgain focus />}
      />
    </div>
  )
}

/** The server answered something unexpected when asked for its harnesses. */
export function ServiceFailed({ error }: { error: string | null }) {
  return (
    <div className="agent__state">
      <EmptyState
        icon={<TriangleAlert />}
        title="The agent chat could not start"
        hint={error ?? 'The server did not say what went wrong.'}
        action={<CheckAgain focus />}
      />
    </div>
  )
}

/**
 * The diagram on the stage is not in the workspace, and was not saved there as its chat opened
 * (./savedOnOpening.ts says where): one button puts it there and carries on. What is typed or pasted with the
 * keyboard on the button presses it and waits for the message box (`data-agent-to-box`: ./wordsIntoBox.ts).
 *
 * A press gives the button the keyboard, whoever pressed and however. While the drawing is saved the tab shows
 * that it waits in this state's place (./AgentPanel.tsx): the keyboard goes from the button to the wait in that
 * redraw and on to the box as the tab is linked to the saved drawing (./keyboardStays.ts). A button that stayed
 * to say that it saves lost the keyboard to the page: the kit lets go of a button the pointer pressed, at its
 * own press or at a door's, and a space typed on a button presses it.
 *
 * Where the save fails the state stands again with the reason under its button, and the app has said it in its
 * own voice (`save` of ./store). The button is `tried` then: a press of its own or a door asks the save again,
 * and what is typed on it is kept for the box and asks the server nothing (./wordsIntoBox.ts).
 */
export function LocalOnly() {
  useKeyboardStays()
  const error = useAgent((s) => s.saveError)
  return (
    <div className="agent__state">
      <EmptyState
        icon={<HardDriveUpload />}
        title="This diagram lives only in this browser"
        hint="The agent works on diagrams in the workspace folder. Saving puts this one there as a file and keeps it in step with what you draw."
        action={
          <div className="agent__actions">
            <Button
              variant="primary"
              data-agent-focus=""
              data-agent-to-box={error === null ? '' : 'tried'}
              onClick={(press) => {
                press.currentTarget.focus({ preventScroll: true })
                void agent.save().then(() => focusAgentChat())
              }}
            >
              Save to the workspace and continue
            </Button>
            {error && (
              <StatusLine tone="danger" icon={<TriangleAlert />}>
                {error}
              </StatusLine>
            )}
          </div>
        }
      />
    </div>
  )
}

/**
 * A tutorial's practice drawing is on the stage (src/persistence/practice.ts). It is nobody's work, so it is never
 * offered a place in the workspace: saving it there would end the tutorial and leave a file nobody asked for. The
 * state says what the drawing is and where an agent does draw (a tutorial's last card may name the chat's key, and
 * whoever comes by it is told the way on). Its one button is the way back, with the key that does the same
 * (`data-agent-back`: `toggleAgentChat` of ./actions).
 */
export function PracticeDrawing() {
  const chord = useLiveChord('agent.chat')
  return (
    <div className="agent__state" data-agent-practice="">
      <EmptyState
        icon={<GraduationCap />}
        title="This is a tutorial's practice drawing"
        hint="It is not saved, and the agent does not see it. The agent draws on a diagram of your own: File, New diagram starts one in place of this practice drawing."
        action={
          <Button shortcut={chord} data-agent-focus="" data-agent-back="" onClick={leaveAgentChat}>
            Back to the Design tab
          </Button>
        }
      />
    </div>
  )
}

/**
 * Where an agent of the person's own is added, said where the agent in use cannot answer (it is not installed,
 * or nobody is signed in to it): the file, and the document that says how.
 */
export function AddAnAgent() {
  return (
    <p className="agent__notice-more" data-agent-add="">
      To add an agent of your own, or a model, edit <code>agent.json</code> in the workspace folder:{' '}
      <a href={AGENT_DOCS} target="_blank" rel="noreferrer" data-k-control="">
        docs/agent.md
      </a>{' '}
      says how.
    </p>
  )
}

/**
 * What there is to know about the agent in use (nobody is signed in to it, its recipe was never tried), with the
 * file that adds another. It hangs under the header, over the top of the conversation, as high as its words; it
 * can be put away, and comes again when another agent that has one is chosen (the header keeps which).
 */
export function HeadNote({ note, onPutAway }: { note: string; onPutAway: () => void }) {
  const hangs = useHangs('note')
  return (
    <div className="agent__head-note" data-agent-note="" {...hangs}>
      <div className="agent__head-note-top">
        <StatusLine icon={<TriangleAlert />}>{note}</StatusLine>
        <PutAway onPutAway={onPutAway} />
      </div>
      <AddAnAgent />
    </div>
  )
}

/**
 * The button that puts a hanging note away. `toBox`: what it puts away stands above the message box, so the
 * keyboard goes to the box at every press, a pointer's too: the next paste is then the chat's, not the drawing's.
 */
export function PutAway({ onPutAway, toBox = false }: { onPutAway: () => void; toBox?: boolean }) {
  return (
    <Button
      size="sm"
      onClick={(e) => {
        // The button is about to go: pressed from the keyboard, it hands the keyboard to the message box.
        const byKeyboard = e.currentTarget.matches(':focus-visible')
        onPutAway()
        if (toBox || byKeyboard) focusAgentChat()
      }}
    >
      Put away
    </Button>
  )
}

/**
 * What leaves the computer while a folder is set for the diagram, said before the first message: what the next
 * message asks for. `given`: the server's own sentence on what the agent in use is given there, where it has
 * one. It stands IN the header, its last block, and the conversation begins under it: it never hangs over a
 * question or an answer. A long path is cut in its middle for the eyes, so that the note is whole in the
 * narrowest panel, and said whole to a resting pointer and a screen reader. Put away, or gone by itself when
 * the server took a message with the folder, it comes again when another folder is set, or an agent is in use
 * whose sentence was not on it (the browser's memory keeps which: ./folderMemory.ts).
 *
 * `low`: the tab is low (./tabLow.ts). The note is then one line, a button that says who is sent what: a press
 * opens the note whole, with "Put away" under it, and the same press closes it to its line. The button is one
 * element open and closed, so the keyboard stays on it. Nothing of open or closed is kept: a note is drawn closed.
 */
export function FolderNote({ folder, given, low, onPutAway }: { folder: string; given: string | null; low: boolean; onPutAway: () => void }) {
  const [open, setOpen] = useState(false)
  const about = (path: string): string => (given === null ? folderNoteWords(path) : `${folderNoteWords(path)} ${given}`)
  const whole = about(folder)
  const shown = about(folderInBrief(folder))
  const sentence =
    shown === whole ? (
      whole
    ) : (
      <>
        <span aria-hidden="true">{shown}</span>
        <span className="agent__sr" data-agent-folder-note-whole="">
          {whole}
        </span>
      </>
    )
  if (!low)
    return (
      <div className="agent__next-note" data-agent-folder-note="" title={shown === whole ? undefined : whole}>
        <StatusLine icon={<FolderOpen />}>{sentence}</StatusLine>
        <PutAway onPutAway={onPutAway} />
      </div>
    )
  return (
    <div className="agent__next-note agent__next-note--low" data-agent-folder-note="" title={shown === whole ? undefined : whole}>
      <StatusLine icon={<FolderOpen />}>
        <button type="button" className="agent__note-line" aria-expanded={open} title={whole} onClick={() => setOpen(!open)}>
          {open ? (
            sentence
          ) : (
            <>
              <span className="agent__note-words">{folderNoteLine(folderInBrief(folder))}</span>
              <span className="agent__sr">{whole}</span>
            </>
          )}
          <span className="agent__note-turn" />
        </button>
      </StatusLine>
      {open && <PutAway onPutAway={onPutAway} />}
    </div>
  )
}

/**
 * The harness the person chose is not on this machine: what it is, how to get it, and the way round. It hangs
 * above the message box, over the foot of the conversation, as high as its words and never into the header.
 */
export function HarnessMissing({ harness, fallback }: { harness: AgentHarness; fallback: AgentHarness | null }) {
  const refreshing = useAgent((s) => s.refreshing)
  const hangs = useHangs('notice')
  return (
    <div className="agent__notice" role="group" aria-label="Agent not installed" {...hangs}>
      <StatusLine tone="danger" icon={<PackageX />}>
        {harness.name} is not installed on this computer. {harness.note ?? 'Install it, then check again.'}
      </StatusLine>
      <AddAnAgent />
      <div className="agent__notice-actions">
        {fallback && (
          <Button size="sm" variant="primary" onClick={() => agent.chooseHarness(fallback.id)}>
            Use {fallback.name}
          </Button>
        )}
        <Button size="sm" aria-disabled={refreshing || undefined} onClick={() => !refreshing && void agent.check(true)}>
          {refreshing ? 'Checking' : 'Check again'}
        </Button>
      </div>
    </div>
  )
}

/**
 * An empty chat: what the agent is for, and a few things to ask it. Choosing one puts it in the message box.
 * Where the open view of the AI factory interface offers its own under the box, that row is the one list
 * (12.4 gives one place), and the empty chat keeps its title and its sentence. Who answers is the header's to
 * say, in its three selects. An agent that cannot answer is said so here as well, at the end, under the things
 * to ask: the line comes and goes under everything else, so choosing an agent moves nothing above it. How an
 * agent of the person's own connects stands first (./OwnAgent.tsx), and as one line above that last line once it
 * stepped back.
 */
export function Suggestions() {
  const selected = useUI((s) => s.selection.nodeIds.length + s.selection.edgeIds.length)
  const fromView = useViewSuggestions().length > 0
  const inUse = useAgent((s) => harnessInUse(s))
  const empty = useDoc((s) => Object.keys(s.doc.nodes).length === 0)
  // On an empty diagram the ideas ask for a first drawing. With something selected, the first idea is about
  // that: the agent is told what is selected.
  const ideas = empty ? EMPTY_DIAGRAM_SUGGESTIONS : selected > 0 ? ['Explain what I have selected', ...SUGGESTIONS.slice(1)] : SUGGESTIONS
  const takesFolders = useAgent((s) => s.takesFolders)
  const cannot = inUse && !canAnswer(inUse) ? cannotAnswerLine(inUse.name) : null
  return (
    <div {...START_BLOCK}>
      <OwnAgentPart putAway={<PutAway toBox onPutAway={putOwnAgentAway} />} />
      <h3 className="agent__start-title">Build with an agent</h3>
      <p className="agent__start-hint">
        The agent sees the diagram, what you have selected and what you change as you go, and you can keep working
        while it does.{takesFolders && ` ${NAME_A_FOLDER}`}
      </p>
      {!fromView && (
        <ul className="agent__ideas" aria-label="Things to ask">
          {ideas.map((idea) => (
            <li key={idea}>
              <button type="button" className="agent__idea" data-k-control="" onClick={() => putInMessageBox(idea)}>
                {idea}
              </button>
            </li>
          ))}
        </ul>
      )}
      <OwnAgentLine />
      {/* Last, and cut after three lines: the whole of it for a resting pointer. */}
      {cannot !== null && (
        <p className="agent__start-who" data-agent-who="" title={cannot}>
          {cannot}
        </p>
      )}
    </div>
  )
}

/**
 * What the open view offers to ask, under the message box (12.4): quiet buttons in one row that wraps. A press
 * puts the text in the box, after what the person has written there, and sends nothing. Nothing in Basic, and
 * nothing for a view that offers none.
 */
export function ViewSuggestions() {
  const asks = useViewSuggestions()
  if (asks.length === 0) return null
  return (
    <ul className="agent__asks" aria-label="Things to ask in this view">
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
