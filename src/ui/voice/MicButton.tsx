import { Mic } from 'lucide-react'
import { useStore } from 'zustand'
import { Button, IconButton } from '../kit'
import { sendWay } from './sendWay'
import { fromFaultToHearing, useVoice, voice } from './voice'
import { micIsLit, useOffered } from './where'
import { FAULT, HEARING_TITLE, LISTEN_TITLE, micHelp, WRITING } from './words'
import './voice.css'

/** The microphone beside Send: lit for as long as the microphone is on. Not there where it is not offered. */
export function MicButton() {
  const offered = useOffered()
  const lit = useVoice(micIsLit)
  const way = useStore(sendWay, (s) => s.way)
  if (!offered) return null
  return <IconButton className="voice-mic" icon={<Mic />} label={LISTEN_TITLE} help={micHelp(way)} active={lit} data-voice-mic="" onClick={() => void voice.toggle()} />
}

/** Under the box, at its whole width, until the next press: why the microphone is off, and the way to what puts it right. */
export function FaultLine() {
  const fault = useVoice((s) => s.fault)
  if (fault === null) return null
  return (
    <div className="voice-fault">
      <p data-voice-fault="">{FAULT[fault]}</p>
      <Button size="sm" data-voice-hearing="" onClick={fromFaultToHearing}>
        {HEARING_TITLE}
      </Button>
    </div>
  )
}

/** Above the box while the microphone is on: the words as they are heard, never yet part of the message. */
export function HeardLine() {
  const soFar = useVoice((s) => s.soFar)
  const writing = useVoice((s) => s.mic === 'on' && s.stretch === 'writing')
  if (soFar === '' && !writing) return null
  return (
    <p className="voice-heard" data-voice-heard="">
      {soFar === '' ? WRITING : soFar}
    </p>
  )
}
