import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { commandUnavailable } from '../../commands/meta'
import { voicesAsked } from '../../voice/aloud/browsersOwn'
import type { VoiceHere, VoiceNotOffered } from '../../voice/aloud/browsersOwn'
import { Button, Switch, TextField, Tooltip } from '../kit'
import { aloudWay, setAloud } from '../voice/aloudWay'
import { ALOUD } from '../voice/commands'
import { canReadAloud, previewPlayer, whyNoVoice } from '../voice/voice'
import { chooseVoice, voiceChoice } from '../voice/voiceChoice'
import { ALOUD_HINT, ALOUD_TITLE } from '../voice/words'
import { AGENT_VOICE_PART_ID, AGENT_VOICE_TITLE, BROWSER_DEFAULT, HEAR_IT, HEARD_SENTENCE, moreVoices, NO_VOICE_MATCHES, NOT_HEARD, readsInstead, SEARCH_VOICES, VOICE_ROWS_MOST, VOICES_LIST } from './agentVoiceWords'
import { useInSight } from './inSight'
import type { SettingsPart } from './part'

/**
 * The voices of this computer as the browser last answered, with the one that reads, and those that are not
 * offered for their name: the heading's line and the rows read one answer.
 */
const listed = createStore<{ voices: readonly VoiceHere[]; notOffered: readonly VoiceNotOffered[] }>()(() => ({ voices: [], notOffered: [] }))

/** Asks the browser anew: as Settings opens, as the rows come into sight, at each pick and at each press of "Hear it". */
const ask = (): void => listed.setState(voicesAsked(globalThis, voiceChoice.getState().key))

/** The sentence of "Hear it" while it is with the voice: the part silences that line alone, never an answer of the agent. */
let said: object | null = null

const hush = (): void => {
  if (said !== null) previewPlayer.stop()
}

/**
 * Says the sentence from its beginning in the voice that reads now, and tells whether it could not be heard: a
 * line that was silenced is no fault. A browser may tell what became of the line before the asking is over.
 */
function hear(notHeard: (failed: boolean) => void): void {
  ask()
  const line = {}
  said = line
  notHeard(false)
  const handed = previewPlayer.say(HEARD_SENTENCE, (news) => {
    if (news === 'began') return
    if (said === line) said = null
    notHeard(news !== 'ended')
  })
  if (handed || said !== line) return
  said = null
  notHeard(true)
}

/** One row of the list: the browser's default first, which keeps nothing, then each voice by its name and its language. */
interface Row {
  key: string | null
  name: string
  hint: string
}

const rowsOf = (voices: readonly VoiceHere[]): Row[] => [{ key: null, name: BROWSER_DEFAULT, hint: voices.find((voice) => voice.isDefault)?.name ?? '' }, ...voices.map(({ key, name, lang }) => ({ key, name, hint: lang }))]

/** Whether a row holds the letters typed, in its name or in what stands after it, small and capital letters alike. */
const holds = (row: Row, typed: string): boolean => `${row.name}\n${row.hint}`.toLowerCase().includes(typed.trim().toLowerCase())

/**
 * The rows that the list draws of those that hold the letters typed: the browser's default, then the first
 * voices up to the bound, in their order. The marked row is always one of them: a voice further down takes the
 * last place.
 */
function drawnOf(rows: readonly Row[], marked: string | null): readonly Row[] {
  const most = VOICE_ROWS_MOST + (rows[0]?.key === null ? 1 : 0)
  if (rows.length <= most) return rows
  const at = rows.findIndex((row) => row.key === marked)
  return at < most ? rows.slice(0, most) : [...rows.slice(0, most - 1), rows[at]]
}

/** Where a key takes the choice from the row at `at` in a list of `rows`: the arrows by one row, Home and End to the ends. */
function rowAfter(key: string, at: number, rows: number): number | null {
  const to: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows - 1 }
  return key in to ? Math.max(0, Math.min(rows - 1, to[key])) : null
}

/**
 * The name of a voice on one line, cut at its end where it is short of room (./settings.css). Cut, it is whole
 * at a rest of the pointer: the bubble draws it as text, and no attribute of the page holds a name.
 */
function VoiceName({ className, children }: { className: string; children: string | undefined }) {
  const [cut, setCut] = useState(false)
  return (
    <Tooltip content={cut ? <bdi className="settings__voice-whole">{children}</bdi> : null}>
      <bdi className={className} onPointerEnter={(e) => setCut(e.currentTarget.scrollWidth > e.currentTarget.clientWidth)}>
        {children}
      </bdi>
    </Tooltip>
  )
}

/**
 * What stands beside the part's heading: the name of the voice that reads now, and the switch that has the
 * answers read aloud. The heading says what the switch turns. The switch is the row of the list of commands and
 * of the menu Agent: one choice, turned in either place. It is greyed where the browser has no voice of this computer, keeps what was kept, and says
 * as its title why: the command's own reason, so the rows need not be opened to read it. While the voice that a
 * person chose is not offered for its name and another voice reads, one line under the heading's line says so:
 * what was kept is compared with the voices of the browser and never drawn, and each name stands as text.
 */
function AgentVoiceBeside() {
  const on = useStore(aloudWay, (way) => way.on)
  const reads = useStore(listed, ({ voices }) => voices.find((voice) => voice.reads))
  const chosen = useStore(voiceChoice, (choice) => choice.key)
  const notOffered = useStore(listed, (state) => state.notOffered.find((voice) => voice.key === chosen)?.name)
  useEffect(ask, [])
  return (
    <>
      <VoiceName className="settings__voice-reads">{reads?.name}</VoiceName>
      <Switch checked={on} onChange={setAloud} disabled={!canReadAloud()} title={commandUnavailable(ALOUD)} aria-label={ALOUD_TITLE} />
      {reads !== undefined && reads.key !== chosen && notOffered !== undefined && (
        <p className="settings__flag-whose settings__voice-instead" role="status">
          {readsInstead(
            <VoiceName key="chosen" className="settings__voice-name">
              {notOffered}
            </VoiceName>,
            <VoiceName key="reads" className="settings__voice-name">
              {reads.name}
            </VoiceName>,
          )}
        </p>
      )}
    </>
  )
}

/**
 * The rows of the part "Read the agent's answers aloud" of Settings, behind its heading: what the switch does, a field that
 * narrows the list, the voices of this computer with the browser's default first, and "Hear it". The list draws
 * a bounded count of voices and one line under it says how many more there are: the field looks through all of
 * them. The list is one stop of the Tab key and the arrow keys move the choice among the rows drawn; a choice holds at once, is kept in this
 * browser, and says nothing. "Hear it" says one sentence of the app in the voice that reads now, with the
 * switch on or off, through the page's one player. That sentence is silent at once when another voice is
 * chosen, when the rows go out of sight (closed, or another tab shows), when Settings closes and when the page
 * is hidden. Only voices that the browser says are made on this computer are listed: where there is none to
 * read with, the rows say why and offer nothing.
 */
function AgentVoicePart() {
  const voices = useStore(listed, (state) => state.voices)
  const chosen = useStore(voiceChoice, (choice) => choice.key)
  const [typed, setTyped] = useState('')
  const [notHeard, setNotHeard] = useState(false)
  const part = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const seen = useInSight(part)
  const option = useId()

  useEffect(() => (seen ? ask() : hush()), [seen])
  // Settings closed, by any of its ways, takes the part out of the page.
  useEffect(() => {
    const hidden = (): void => {
      if (document.visibilityState === 'hidden') hush()
    }
    document.addEventListener('visibilitychange', hidden)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      hush()
    }
  }, [])

  /** The row that is marked: the chosen voice where the list has it, else the browser's default. */
  const marked = voices.some((voice) => voice.key === chosen) ? chosen : null
  const matching = rowsOf(voices).filter((row) => holds(row, typed))
  const shown = drawnOf(matching, marked)
  const more = matching.length - shown.length
  const markedAt = shown.findIndex((row) => row.key === marked)
  // The marked row stays in sight inside the list, as the rows open and as the keys move it.
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [marked, seen])

  const pick = (key: string | null): void => {
    hush()
    setNotHeard(false)
    chooseVoice(key)
    ask()
  }
  const move = (event: KeyboardEvent): void => {
    const to = rowAfter(event.key, markedAt, shown.length)
    if (to === null) return
    event.preventDefault()
    if (to !== markedAt) pick(shown[to].key)
  }

  return (
    <div ref={part} className="settings__voice">
      {voices.length === 0 ? (
        <p className="settings__flag-whose" role="status">
          {whyNoVoice()}
        </p>
      ) : (
        <>
          <p className="settings__flag-whose">{ALOUD_HINT}.</p>
          <TextField value={typed} onChange={setTyped} placeholder={SEARCH_VOICES} aria-label={SEARCH_VOICES} />
          {shown.length === 0 ? (
            <p className="settings__flag-whose" role="status">
              {NO_VOICE_MATCHES}
            </p>
          ) : (
            <ul ref={list} className="settings__voices" role="listbox" aria-label={VOICES_LIST} tabIndex={0} aria-activedescendant={markedAt < 0 ? undefined : `${option}-${markedAt}`} onKeyDown={move}>
              {shown.map((row, at) => (
                <li key={row.key === null ? 'default' : `voice ${row.key}`} id={`${option}-${at}`} role="option" aria-selected={row.key === marked} onClick={() => pick(row.key)}>
                  {row.key === null ? <span>{row.name}</span> : <VoiceName className="settings__voice-name">{row.name}</VoiceName>}
                  {row.key === null ? <VoiceName className="settings__voice-name">{row.hint}</VoiceName> : <span>{row.hint}</span>}
                </li>
              ))}
            </ul>
          )}
          {more > 0 && (
            <p className="settings__flag-whose" role="status">
              {moreVoices(more)}
            </p>
          )}
          <div className="settings__part-end">
            <p className="settings__flag-whose" role="status">
              {notHeard && NOT_HEARD}
            </p>
            <Button size="sm" onClick={() => hear(setNotHeard)}>
              {HEAR_IT}
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

/**
 * The part's row of the list of Settings' parts (./parts.ts). To the dialog's foot it is always at its defaults:
 * the tab has no reset, and the first row of the list is the way back to the browser's own voice.
 */
export const AGENT_VOICE_PART: SettingsPart = {
  id: AGENT_VOICE_PART_ID,
  title: AGENT_VOICE_TITLE,
  Beside: AgentVoiceBeside,
  folds: true,
  Body: AgentVoicePart,
  preview: 'sound',
  atDefaults: () => true,
  reset: () => undefined,
  onChange: () => () => undefined,
}
