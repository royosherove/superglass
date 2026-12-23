import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { useStore } from 'zustand'
import { runCommand, shortcutLabel } from '../../commands/registry'
import { useUI } from '../../store/uiStore'
import { Boundary } from '../Boundary'
import { Button } from '../kit'
import { focusToRestore, restoreFocus } from '../kit/focus'
import { useStagePlace } from '../stageRoom/useStagePlace'
import type { Form, PlaceHeard, StageThing } from '../stageRoom/useStagePlace'
import { cutBeneath } from './beneath'
import { trial } from './hearing/here'
import { trialListens } from './hearing/trial'
import { sendWay, setSendWay } from './sendWay'
import { agentOf, headOf, heardOf, shortLineOf, underTrial } from './signSays'
import type { VoiceState } from './store'
import { fromFaultToHearing, useVoice, voice } from './voice'
import { agentSignKeptOff, chatOnScreen } from './where'
import { beforeTheQuestion, CLOSE, FAULT, GO_ON, HEARING_TITLE, LISTENING, NO_PAUSE, NOT_NOW, orInTheList, QUIET, SAY_QUIET, SAY_SEND_IT, SAY_STOP, SEND_ONLY_ON_SAY, STOP_AGENT, STOP_LISTENING } from './words'
import './voice.css'

/** How long the person has been speaking, as "0:07": the level and the seconds stand where words cannot yet. */
function Seconds({ since }: { since: number }) {
  const [now, setNow] = useState(since)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [since])
  const seconds = Math.max(0, Math.floor((now - since) / 1000))
  return <span className="voice-sign__seconds">{`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`}</span>
}

/**
 * The one sentence before the browser's own question, true for this server, with "Go on". The person has just
 * pressed the microphone, so the keyboard is here: Enter goes on, Esc does not. When the sentence leaves with the
 * keyboard on it, what held the keyboard as it came has it again: the message box of a person who was writing.
 */
function Asking({ about, room }: { about: NonNullable<VoiceState['about']>; room: boolean }) {
  const goOn = useRef<HTMLButtonElement>(null)
  const [heldBefore] = useState(focusToRestore)
  useEffect(() => {
    goOn.current?.focus()
    return () => {
      if (document.activeElement === document.body) restoreFocus(heldBefore)
    }
  }, [heldBefore])
  return (
    <div
      className="voice-sign"
      role="dialog"
      aria-label="Before the microphone is turned on"
      data-voice-asking=""
      data-voice-room={room ? '' : undefined}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        voice.off()
      }}
    >
      <p className="voice-sign__words">{beforeTheQuestion(about)}</p>
      <div className="voice-sign__foot">
        <Button ref={goOn} variant="primary" shortcut="Enter" onClick={() => void voice.goOn()}>
          {GO_ON}
        </Button>
        <Button shortcut="Escape" onClick={voice.off}>
          {NOT_NOW}
        </Button>
      </div>
    </div>
  )
}

/** The sign's place whole: as large as the largest sign that listens, which grows inside it from its corner (./voice.css). */
const WHOLE: Form = (place) => {
  delete place.dataset.voiceShort
  delete place.dataset.folded
}

/**
 * The sign's place short: the sign then shows its head and one line under it, OF ONE SIZE whatever it has to
 * say (./voice.css: a short sign that grew by the seconds and by "Stop the
 * agent" was moved by the room when words came).
 */
const SHORT: Form = (place) => {
  place.dataset.voiceShort = ''
  delete place.dataset.folded
}

/**
 * The sign's place folded: the short sign's head over the button that stops it, in one narrow column and with no
 * line under them (./voice.css). The stage's room gives a thing its folded form only in the answer that would
 * hide it, and `data-folded` is what every folded thing of the room wears (the tools of a selection, folded to
 * one button).
 */
const FOLDED: Form = (place) => {
  place.dataset.voiceShort = ''
  place.dataset.folded = 'true'
}

/**
 * WHAT THE SIGN SAYS OF ITSELF TO THE STAGE'S ROOM AT A DESK, the one thing the voice says of where it stands:
 * a sign at the top of the left edge of the stage's free part, 12 px inside
 * it (the bar over a selection is wide and low: beside it along the top there is seldom room, down the left
 * edge there is; where the left edge has no clear place the room tries the top edge next: `sides`).
 * The room places the selection's own things and the bar over it before a sign (src/stageRoom/ranks.ts), so
 * the SIGN gives way and that bar never moves for it: it slides down its edge off
 * whatever is in its way, then stands short. It never asks to be hidden, because the microphone is never on
 * without its sign: where the room has no place for the short sign either (a low stage under the phases' window,
 * a shape pressed) it stands FOLDED, narrow enough for the strip a window leaves beside it; and where the room
 * finds no place even for that, its sheet stands it short at its corner. It takes presses (its buttons), so it
 * never arrives under a pointer that has just pressed. One object for as long as the sign stands: the room's
 * hook measures every size when it is first said and whenever the size shown changes.
 */
const SAID: StageThing = {
  id: 'voice-sign',
  kind: 'sign',
  keeps: 'asIs',
  pinRoom: 0,
  anchor: { at: 'edge', edge: 'left', along: 'start' },
  sides: ['left', 'above'],
  gap: 12,
  gives: ['slide', 'shrink'],
  pressable: true,
  fit: 'over',
  names: 'pass',
  forms: [WHOLE, SHORT],
  folded: FOLDED,
}

/**
 * The same, said as another object by the sentence before the browser's question, so that THE SIGN THAT FOLLOWS
 * IT IN THE SAME PLACE IS MEASURED ANEW. The sentence is never cut: short, it is as wide
 * as its one line, wider than any stage, and whole it is as large as the sign, so the size shown told the room's
 * hook nothing: the room went on holding that width as the sign's short size, found no place for a sign that had
 * to give way at once, and hid it for a pass. The sign's own short size is said last from its first moment.
 */
const ASKS: StageThing = { ...SAID }

/**
 * AT A DESK the sign stands in a place put where the stage's room says (`SAID`). THE PLACE IS TAKEN FOR A FORM
 * AT THE FORM'S LARGEST SIZE: whole, it is as large as the largest sign that listens,
 * and the sign grows inside it from its corner, from "Listening" to the spoken words to the agent's line; short,
 * it is the short sign's one size. So the room is asked once for a selection, and words never move the sign or
 * change its form: where no clear place holds the whole box the sign is short before a word is said. While
 * presenting no selection's bar is drawn and the room reads the sign where its sheet stands it
 * (`voice-sign-room` of src/stageRoom/ranks.ts). WHILE IT KEEPS ITS PLACE WITH A THING THAT TAKES A PRESS LYING ON
 * IT (the phases' window dropped there, until the room rests), the sign is cut where the thing covers it
 * (./beneath.ts): the thing shows whole and the press there is the thing's.
 */
function AtADesk({ asks, children }: { asks: boolean; children: ReactElement }) {
  const place = useRef<HTMLDivElement>(null)
  const beneath: PlaceHeard = (placed) => {
    if (place.current) place.current.style.clipPath = placed && !placed.hidden ? cutBeneath(placed.box, (placed.stood?.under ?? []).map((thing) => thing.box)) : ''
  }
  useStagePlace(place, asks ? ASKS : SAID, beneath)
  return (
    <div ref={place} className="voice-place">
      {children}
    </div>
  )
}

/** The sign of a fault takes no keyboard: Esc closes it from wherever the keyboard is, and does there whatever else it does. */
function useEscCloses(shown: boolean): void {
  useEffect(() => {
    if (!shown) return
    const close = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') voice.off()
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [shown])
}

/** The sign where it stands: by itself while presenting, in its place at a desk. `asks`: it is the sentence before the browser's question. */
const stood = (presenting: boolean, sign: ReactElement, asks = false): ReactElement => (presenting ? sign : <AtADesk asks={asks}>{sign}</AtADesk>)

/**
 * The sign of the microphone, on the stage (a person can speak with their agent in the app): there
 * whenever a track is open, with the side panel closed, in the distraction-free build and while presenting, so
 * the microphone is never on unseen. It says "Listening", shows the words as they are written down and what
 * became of them, and where the chat is off the page the agent's one line; that the agent works it says only
 * where the sign of an agent at work is kept off the stage (while someone presents). A press on it
 * stops listening, or the agent. It is part of the page: in no picture and no clip. It takes no keyboard: the
 * command "Talk to the agent" and the words "stop listening" turn the microphone off without a pointer; the
 * sign of a pause the browser did not end leaves by itself (./store.ts, `leaveLater`); the sign of a pause that a
 * dialog began says once why under its head, stays while a dialog stands and leaves the same way after; under the list of
 * commands alone it says "Paused" and that it goes on when the list closes, and then says "Listening" again; the sign of a fault
 * stays until it is closed: by its button, by the next press on the microphone or by Esc (`useEscCloses`).
 * WHILE PRESENTING its words take a room's size, by the window's width as the phases' plate does;
 * at a desk it is as it was. Where nothing can hear it offers "How the app hears…"; while "Try it" of that part of Settings
 * holds a track, the sign behind the dialog says so in its head and nothing under it.
 * WHILE AN ANSWER IS READ ALOUD, and only then, its head says "Reading aloud" and its one button says "Quiet" and
 * silences the voice; with the microphone off the sign comes with the line and leaves with it. The button keeps
 * its place and its size in every form, so no form grows; for a moment after the line has ended a press on it
 * does nothing (./store.ts, `signPressed`).
 */
function Sign() {
  const exporting = useUI((s) => s.exporting)
  const chatSeen = useUI(chatOnScreen)
  const agentSignOff = useUI(agentSignKeptOff)
  const presenting = useUI((s) => s.presenting)
  const sendsByItself = useStore(sendWay, (s) => s.way === 'pause')
  const state = useVoice((s) => s)
  const trying = useStore(trial.store, trialListens)
  useEscCloses(state.mic === 'off' && state.faultInSign)
  if (exporting) return null
  if (state.mic === 'asking' && state.about) return stood(presenting, <Asking about={state.about} room={presenting} />, true)
  const live = state.mic === 'opening' || state.mic === 'on'
  const paused = state.mic === 'paused'
  const reading = state.reading === 'aloud'
  if (!live && !paused && !state.faultInSign && !reading) return null

  const said = trying ? underTrial(state) : state
  const head = headOf(state, agentSignOff, trying)
  const { words, struck, says } = heardOf(said)
  const agent = agentOf(state, chatSeen, agentSignOff)
  const line = shortLineOf(said, chatSeen)
  // While the head says that an answer is read, the level and the stretch are the loudspeaker's: the dot stands still.
  const still = reading && !trying
  const speaking = state.stretch === 'speaking' && !still
  const level = { '--voice-level': still ? 0 : Math.min(1, state.level * 4) } as CSSProperties
  return stood(
    presenting,
    <div className="voice-sign" data-voice-sign={state.mic} data-voice-room={presenting ? '' : undefined} data-voice-short-size={LISTENING} style={level}>
      <div className="voice-sign__head">
        {live && <span className="voice-sign__dot" data-voice-speaking={speaking ? '' : undefined} />}
        <span className="voice-sign__state">{head.whole}</span>
        <span className="voice-sign__brief" aria-hidden="true">
          {head.brief}
        </span>
        {state.mic === 'on' && speaking && state.speakingSince !== null && <Seconds since={state.speakingSince} />}
      </div>
      <p className="voice-sign__line" aria-hidden="true" data-voice-line="">
        {line.words !== null && (
          <span className="voice-sign__line-words" data-voice-struck={line.struck ? '' : undefined}>
            “{line.words}”
          </span>
        )}
        {line.then !== null && <span className="voice-sign__line-then">{line.then}</span>}
      </p>
      <div role="status">
        {said.fault !== null && !live && <p className="voice-sign__says">{FAULT[said.fault]}</p>}
        {words !== undefined && (
          <p className="voice-sign__words" data-voice-struck={struck ? '' : undefined}>
            “{words}”
          </p>
        )}
        {says !== null && <p className="voice-sign__says">{says}</p>}
        {state.noPause !== null && (
          <p className="voice-sign__says" data-voice-no-pause="">
            {NO_PAUSE[state.noPause]}
            {state.noPause === 'too-loud' && !sendsByItself && says !== SAY_SEND_IT && ` ${SAY_SEND_IT}`}
          </p>
        )}
        {agent !== null && (
          <p className="voice-sign__agent" data-voice-agent="">
            {agent}
          </p>
        )}
      </div>
      <div className="voice-sign__foot">
        {state.noPause === 'too-loud' && sendsByItself && (
          <Button tabIndex={-1} data-voice-send-on-say="" onClick={() => setSendWay('say')}>
            {SEND_ONLY_ON_SAY}
          </Button>
        )}
        {!live && state.fault !== null && (
          <Button tabIndex={-1} variant="primary" data-voice-hearing="" onClick={fromFaultToHearing}>
            {HEARING_TITLE}
          </Button>
        )}
        <Button tabIndex={-1} data-voice-stop="" data-voice-quiet={reading ? '' : undefined} onClick={voice.signPressed}>
          <span className="voice-sign__stop" data-voice-short-size={STOP_LISTENING}>
            {reading ? QUIET : live ? STOP_LISTENING : CLOSE}
          </span>
        </Button>
        {live && state.agentWorking && (
          <Button tabIndex={-1} onClick={() => runCommand('agent.stop')}>
            {STOP_AGENT}
          </Button>
        )}
        {live && <span className="voice-sign__hint">{reading ? SAY_QUIET : SAY_STOP}</span>}
        {!live && state.fault !== null && <span className="voice-sign__hint">{orInTheList(shortcutLabel('help.palette'))}</span>}
      </div>
    </div>,
  )
}

export function VoiceOnStage() {
  return (
    <Boundary name="Listening">
      <Sign />
    </Boundary>
  )
}
