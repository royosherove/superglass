import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import type { SetupCause } from '../../api/agentSetup'
import { trialWhyOf } from '../../api/trialWhy'
import type { AgentHarness, AgentOption } from '../../remote/agent'
import { askTrial, TRIAL_WAIT_SECONDS } from '../../remote/trialAsked'
import type { TrialRead } from '../../remote/trialAsked'
import { noChoiceWords } from '../agent/actions'
import { agent, useAgent } from '../agent/agent'
import { linesLeft } from '../agent/linesLeft'
import { agentPick, PICK_WORDS, settingPick } from '../agent/picks'
import { canAnswer, effortInUse, harnessInUse, modelInUse } from '../agent/store'
import type { AgentState } from '../agent/store'
import { answeredBy, cannotAnswerWords, WAITING_SAYS } from '../agent/words'
import { Button, Field, Select } from '../kit'
import { CopyLine } from '../kit/CopyLine'
import { TRY_AGAIN, TRY_CANCEL, TRY_IT } from '../voice/hearing/words'
import type { VoiceListed, VoicesPage } from '../voice/serviceDoor'
import { keepVoice, keptVoice } from '../voice/serviceVoiceKept'
import { previewPlayer, servicesHanded, voiceHeard, voicesPage } from '../voice/voice'
import { notHanded, SPEECH_SERVICES } from '../voice/words'
import type { SpeechService, SpeechServiceId } from '../voice/words'
import { HEAR_IT, HEARD_SENTENCE, NOT_HEARD } from './agentVoiceWords'
import {
  CHOSEN_NOT_LISTED,
  CONNECTIONS_PART_ID,
  CONNECTIONS_TITLE,
  CONNECTIONS_WHOSE,
  copyLineName,
  FIRST_VOICE,
  HEAR_STOP,
  HEAR_WHAT,
  LIST_AGAIN,
  LIST_STOP,
  LIST_VOICES,
  LIST_WHAT,
  LISTED_TOO_OFTEN,
  listVoicesOf,
  LOOK,
  LOOK_AGAIN,
  LOOKING,
  LOOKING_FOR_AGENTS,
  NO_AGENT_LISTED,
  NO_LIST,
  NO_SERVER_HERE,
  NOT_ALL_VOICES,
  notListed,
  READS_CHOSEN,
  READS_FIRST,
  READS_WITH,
  RUN_THESE,
  SPEECH_HEADING,
  SPEECH_READY,
  SPEECH_WHAT,
  TRIAL_SAYS,
  TRY_WHAT,
  voicesOf,
} from './connectionsWords'
import { useInSight } from './inSight'
import type { SettingsPart } from './part'
import { VoiceListBox, VoiceName } from './voiceListBox'

/** No list: an agent that offers no choice of the kind, or no agent at all. */
const NO_OPTIONS: AgentOption[] = []

/** A key that is held down presses once: its repeats are left unanswered. */
const onceAKey = (event: KeyboardEvent<HTMLButtonElement>): void => {
  if (event.repeat) event.preventDefault()
}

/** What the line under the rows says of the last look for the server, where the rows do not say it: nothing before a look, and nothing while an agent answers. */
function foundSays(state: Pick<AgentState, 'service' | 'harnesses' | 'harnessChoice' | 'defaultHarness'>): string | null {
  if (state.service === 'unknown') return null
  if (state.service === 'checking') return LOOKING_FOR_AGENTS
  if (state.service === 'absent') return NO_SERVER_HERE
  if (state.service === 'unanswered') return WAITING_SAYS
  if (state.service !== 'ready') return NO_LIST
  const inUse = harnessInUse(state)
  if (inUse === null) return NO_AGENT_LISTED
  return canAnswer(inUse) ? null : cannotAnswerWords(inUse.name)
}

/** A trial of one agent: which agent of which list was asked, by the name that the list gives it, and what came of it. None yet while the server is asked. */
interface Trial {
  id: string
  name: string
  list: AgentHarness[]
  read: TrialRead | null
}

/** Why an agent was refused or failed, where its cause says more than that it is not known. */
function whyOf(read: { cause?: SetupCause; causeQuoted?: string }): string | undefined {
  if (read.cause !== undefined) return read.cause === 'unknown' ? undefined : trialWhyOf(read.cause)
  return read.causeQuoted === undefined ? undefined : TRIAL_SAYS.causeNamed(read.causeQuoted)
}

/** Why no trial was begun, or why its answer says nothing. */
function notTriedSays(name: string, read: Extract<TrialRead, { kind: 'not-begun' | 'not-known' }>): string {
  switch (read.why) {
    case 'no-part':
      return TRIAL_SAYS.noPart(name)
    case 'running':
      return TRIAL_SAYS.running(name)
    case 'resting':
      return TRIAL_SAYS.resting(name, read.kind === 'not-begun' ? read.seconds : undefined)
    case 'closing':
      return TRIAL_SAYS.closing(name)
    case 'unknown-agent':
      return TRIAL_SAYS.unknownAgent(name)
    case 'status':
      return read.kind === 'not-known' && read.status !== undefined ? TRIAL_SAYS.status(name, read.status) : TRIAL_SAYS.unread(name)
    case 'unread':
      return TRIAL_SAYS.unread(name)
    case 'silent':
      return TRIAL_SAYS.silent(name, TRIAL_WAIT_SECONDS)
    case 'gone':
      return TRIAL_SAYS.gone(name)
  }
}

/** The one sentence of what a trial of the agent `name` came to. */
function trialSays(name: string, read: TrialRead): string {
  switch (read.kind) {
    case 'answers':
      return TRIAL_SAYS.answers(name)
    case 'not-installed':
      return TRIAL_SAYS.notInstalled(name)
    case 'signed-out':
      return TRIAL_SAYS.signedOut(name)
    case 'timed-out':
      return TRIAL_SAYS.timedOut(name)
    case 'refused':
      return TRIAL_SAYS.refused(name, whyOf(read))
    case 'fault':
      return TRIAL_SAYS.fault(name, whyOf(read))
    case 'stopped':
      return TRIAL_SAYS.stopped(name)
    default:
      return notTriedSays(name, read)
  }
}

/** One page of the voices of a service as the server listed it. */
type Listed = Exclude<VoicesPage, string>

/**
 * The pages of voices that the part listed, for this visit of the page, and the service whose list is open:
 * Settings opened again shows the list and asks no page. The names and the languages of a service stay here,
 * in the memory of the page: this browser keeps the id of a chosen voice alone (../voice/serviceVoiceKept.ts).
 */
export const voicesListed = createStore<{ pages: Partial<Record<SpeechServiceId, Listed>>; open: SpeechServiceId | null }>()(() => ({ pages: {}, open: null }))

/** The voice that is kept for each service, as the browser holds it now. */
const keptNow = (): Record<SpeechServiceId, string | null> => Object.fromEntries(SPEECH_SERVICES.map((service) => [service.id, keptVoice(service.id)])) as Record<SpeechServiceId, string | null>

/** The sentence of "Hear it" of a service while it is asked or sounds: the part silences that line alone, never another line of the page's player. */
let heardLine: object | null = null

const hushHeard = (): void => {
  if (heardLine !== null) previewPlayer.stop()
}

/** Whether a name that a service wrote draws anything: a letter, a digit, a mark of punctuation or a symbol. */
const DRAWS = /[\p{L}\p{N}\p{P}\p{S}]/u

/** What a voice is shown by: its name as the service wrote it, and its id where that name draws nothing. */
const shownName = ({ id, name }: VoiceListed): string => (DRAWS.test(name) ? name : id)

/** The voice that "Hear it" reads with under this list: the marked row as the page listed it, the first voice of the page for the first row; null where the list holds no such voice. */
function voiceToHear(page: Exclude<VoicesPage, string>, chosen: string | null): string | null {
  if (chosen === null) return page.first === '' ? null : (page.voices[0]?.id ?? null)
  return page.voices.some((one) => one.id === chosen) ? chosen : null
}

/**
 * "Hear it" under the open list of a service, with the sentence of what a press sends: drawn only while the
 * list is open and its marked row is a voice of the list. A press says one sentence of the app with that voice
 * through the page's one player: ONE LINE to that service, with the id of the voice as the list of this visit
 * told it and never a value that the browser kept. While the line is asked or sounds the button says a word of
 * stopping, and a second press ends the request and the sound. Both end too at every pick in the list, when
 * the button leaves the page (the list closes, Settings closes), when the row goes out of sight and when the
 * page is hidden. A press that failed tells one sentence, never a word of the server.
 */
function HearVoice({ service, voice, onSaid }: { service: SpeechService; voice: string; onSaid: (said: string) => void }) {
  const [sounding, setSounding] = useState(false)
  const line = useRef<HTMLDivElement>(null)
  const seen = useInSight(line)

  useEffect(() => hushHeard, [service.id, voice])
  useEffect(() => {
    if (!seen) hushHeard()
  }, [seen])
  useEffect(() => {
    const hidden = (): void => {
      if (document.visibilityState === 'hidden') hushHeard()
    }
    document.addEventListener('visibilitychange', hidden)
    return () => document.removeEventListener('visibilitychange', hidden)
  }, [])

  const press = (): void => {
    onSaid('')
    if (sounding) return hushHeard()
    const heard = voiceHeard(service.id, voice)
    if (heard === 'failed') return onSaid(NOT_HEARD)
    const mine = {}
    heardLine = mine
    setSounding(true)
    previewPlayer.say(
      HEARD_SENTENCE,
      (news) => {
        if (news === 'began' || heardLine !== mine) return
        heardLine = null
        setSounding(false)
        if (news !== 'ended') onSaid(heard.often() ? LISTED_TOO_OFTEN : NOT_HEARD)
      },
      heard.speaker,
    )
  }

  const says = sounding ? HEAR_STOP : HEAR_IT
  return (
    <div ref={line} className="settings__part-end settings__speech-hear">
      <p className="settings__flag-whose">{HEAR_WHAT}</p>
      <Button size="sm" aria-label={listVoicesOf(service.name, says)} onClick={press} onKeyDown={onceAKey}>
        {says}
      </Button>
    </div>
  )
}

/**
 * The speech services of the app, as the last lines of the part: DRAWN ONLY WHERE THE SERVER OF THE PAGE SAID
 * WHICH SERVICES IT WAS HANDED, and read from what the page learned as it loaded: drawing them asks nothing.
 * Each service is a row with its state: "Ready" where the server was started with a key for it (no service is
 * asked to say so), else the sentence that names the variable to set, on a line of its own that breaks. For a
 * screen reader the row is a group that the name of its service names and its state describes.
 *
 * A SERVICE THAT IS READY HAS ONE BUTTON, AND IT ASKS ONLY AT A PRESS: one page of the voices of that service
 * through the door of the page, with no text. A press while the server is asked ends the request and sends
 * nothing. What comes back is drawn as text, in one list box that is open for one service at a time. Its first
 * row is the way back: it keeps nothing, and the first voice of the service reads. A choice holds at once and
 * is kept in this browser as the id of the voice: the command of that service then reads with it. THE ONE LINE
 * OF TEXT THAT IS SENT FROM HERE IS THE SENTENCE OF "HEAR IT" (`HearVoice`), at a press of that button under an
 * open list. A press that fails says one sentence where a screen reader hears it, never a word of the server,
 * and nothing is asked again by itself.
 */
function SpeechServices() {
  const answered = useStore(servicesHanded.store, (handed) => handed.listed)
  const told = useStore(servicesHanded.store, (handed) => handed.ids)
  const { pages, open } = useStore(voicesListed)
  const [chosen, setChosen] = useState(keptNow)
  const [asking, setAsking] = useState<SpeechServiceId | null>(null)
  const [said, setSaid] = useState('')
  const ids = useId()
  /** The request of a page of voices that runs: ended by a press and with the part. */
  const asked = useRef<AbortController | null>(null)
  const end = (): void => {
    asked.current?.abort()
    asked.current = null
  }
  useEffect(() => end, [])
  if (!answered) return null

  const list = (service: SpeechService): void => {
    const running = asking
    hushHeard()
    end()
    setAsking(null)
    setSaid('')
    if (running === service.id) return
    const mine = new AbortController()
    asked.current = mine
    setAsking(service.id)
    void voicesPage(service.id, mine.signal).then((page) => {
      if (asked.current !== mine) return
      asked.current = null
      setAsking(null)
      if (typeof page === 'string') return setSaid(page === 'none' ? notHanded(service) : page === 'often' ? LISTED_TOO_OFTEN : notListed(service.name))
      voicesListed.setState((before) => ({ pages: { ...before.pages, [service.id]: page }, open: service.id }))
    })
  }
  const pick = (service: SpeechService, voice: string | null): void => {
    setSaid('')
    // The first row and the row of the first voice are one voice to hear: a pick ends the sound there too.
    hushHeard()
    keepVoice(service.id, voice)
    setChosen(keptNow())
  }
  /** Which voice reads for a service that is ready: by its name once a list is in, and by its id only where that name draws nothing. */
  const reads = (service: SpeechService) => {
    const voice = chosen[service.id]
    if (voice === null) return READS_FIRST
    const page = pages[service.id]
    if (page === undefined) return READS_CHOSEN
    const listed = page.voices.find((one) => one.id === voice)
    if (listed === undefined) return CHOSEN_NOT_LISTED
    return (
      <>
        {READS_WITH} <VoiceName className="settings__voice-name">{shownName(listed)}</VoiceName>
        {/* Read on the page, and left out of what describes the row to a screen reader: behind the box of a name it would be said after a blank. */}
        <span aria-hidden="true">.</span>
      </>
    )
  }

  return (
    <>
      <p className="settings__speech-head">{SPEECH_HEADING}</p>
      <p className="settings__flag-whose">{SPEECH_WHAT}</p>
      {SPEECH_SERVICES.map((service) => {
        const ready = told.includes(service.id)
        const page = ready && open === service.id ? pages[service.id] : undefined
        const button = asking === service.id ? LIST_STOP : pages[service.id] === undefined ? LIST_VOICES : LIST_AGAIN
        const toHear = page === undefined ? null : voiceToHear(page, chosen[service.id])
        return (
          <div key={service.id} className="settings__speech-row" data-speech={service.id} role="group" aria-labelledby={`${ids}${service.id}-name`} aria-describedby={`${ids}${service.id}-state`}>
            <div className="settings__speech-line">
              <span id={`${ids}${service.id}-name`} className="settings__speech-name">
                {service.name}
              </span>
              {ready && (
                <Button size="sm" aria-label={listVoicesOf(service.name, button)} onClick={() => list(service)} onKeyDown={onceAKey}>
                  {button}
                </Button>
              )}
            </div>
            <p id={`${ids}${service.id}-state`} className="settings__flag-whose settings__speech-state">
              {ready ? (
                <>
                  {SPEECH_READY}. {reads(service)}
                </>
              ) : (
                notHanded(service)
              )}
            </p>
            {page !== undefined && (
              <VoiceListBox
                rows={[{ key: null, name: FIRST_VOICE, hint: page.first === '' ? '' : shownName(page.voices[0]) }, ...page.voices.map((voice) => ({ key: voice.id, name: shownName(voice), hint: voice.language }))]}
                marked={chosen[service.id] === null || page.voices.some((one) => one.id === chosen[service.id]) ? chosen[service.id] : undefined}
                label={voicesOf(service.name)}
                strangersHints
                onPick={(voice) => pick(service, voice)}
              />
            )}
            {page?.more && <p className="settings__flag-whose">{NOT_ALL_VOICES}</p>}
            {toHear !== null && <HearVoice service={service} voice={toHear} onSaid={setSaid} />}
          </div>
        )
      })}
      {told.length > 0 && <p className="settings__flag-whose">{LIST_WHAT}</p>}
      {/* In the page while the rows are, so that a screen reader hears what a press came to: empty, it takes no room. */}
      <p className="settings__flag-whose settings__speech-said" role="status">
        {said}
      </p>
    </>
  )
}

/**
 * The part "Connections" of Settings: what answers in the chat is also managed here. Its three rows are the
 * lists of the chat's header (the agent, its model, its effort), given what the header gives them and written
 * through the chat's own store: a choice made in one place stands in the other. Under them a line only where it
 * says more than they do (that the app is looking, that no server or no list answered, that the agent cannot
 * answer yet), and what the server notes of that agent; where that agent cannot answer yet and the server lists
 * the lines to run in a terminal on this computer, each stands under the note with a button that copies it. What
 * will answer is shown by the lists: its sentence is in the page for a screen reader, which hears it as a look
 * ends, and is not drawn.
 *
 * THE PART ASKS THE SERVER NOTHING BY ITSELF. The server answers for its agents by starting each agent's
 * program, and Settings is opened for the mouse or the text size: so until the chat has looked, the part
 * offers the look as a button. The first press makes the look that the chat's own door makes; a later
 * one is the chat's "Check again". The button is one element whatever is found, so that it keeps the keyboard.
 *
 * "TRY IT" ASKS ONLY AT A PRESS. Where the look found a server that says that it tries agents, a button beside
 * the list of agents asks it once to try the agent in use (../../remote/trialAsked.ts), and the region under
 * the rows says what came of it. A press while the server is asked ends the request and sends nothing. The
 * answer is of the agent and of the list that it was asked under: it goes when another agent is chosen and
 * when a look brings a new list, and a trial that still runs ends with it, as it does when the part leaves the page.
 *
 * THE SPEECH SERVICES ARE ITS LAST LINES, only where the server said which it was handed (SpeechServices, above).
 */
function ConnectionsPart() {
  const service = useAgent((s) => s.service)
  const looking = useAgent((s) => s.service === 'checking' || s.refreshing)
  const harnesses = useAgent((s) => s.harnesses)
  const defaultHarness = useAgent((s) => s.defaultHarness)
  const inUse = useAgent((s) => harnessInUse(s))
  const model = useAgent((s) => modelInUse(s))
  const effort = useAgent((s) => effortInUse(s))
  const says = useAgent(foundSays)
  const tries = useAgent((s) => s.triesAgents)
  const [trial, setTrial] = useState<Trial | null>(null)
  /** The request of a trial that runs: ended by a press, with its answer's place and with the part. */
  const asked = useRef<AbortController | null>(null)
  const canTry = service === 'ready' && inUse !== null && tries
  if (trial !== null && !(canTry && trial.id === inUse.id && trial.list === harnesses)) setTrial(null)
  useEffect(() => {
    if (trial === null) asked.current?.abort()
  }, [trial])
  useEffect(() => () => asked.current?.abort(), [])
  const tryIt = (): void => {
    if (asked.current !== null) return asked.current.abort()
    if (inUse === null) return
    const mine = new AbortController()
    const now: Trial = { id: inUse.id, name: inUse.name, list: harnesses, read: null }
    asked.current = mine
    setTrial(now)
    void askTrial(inUse.id, mine.signal).then((read) => {
      if (asked.current === mine) asked.current = null
      setTrial((stands) => (stands === now ? { ...now, read } : stands))
    })
  }
  const answers = inUse !== null && canAnswer(inUse)
  /** What is left to run in a terminal before the agent in use can answer, as the last look left it. */
  const toRun = service === 'ready' && inUse !== null ? linesLeft(inUse) : []
  /** What will answer, in the header's words: heard and not drawn, because the lists show it. */
  const heard = service === 'ready' && inUse !== null && answers ? answeredBy(inUse.name, model?.name ?? null, effort?.name ?? null) : ''
  const picks = {
    model: settingPick('model', inUse?.name ?? null, inUse?.models ?? NO_OPTIONS, model, agent.chooseModel),
    effort: settingPick('effort', inUse?.name ?? null, inUse?.efforts ?? NO_OPTIONS, effort, agent.chooseEffort),
  }
  /** Why a list is greyed, under it: the agent in use offers no such choice. */
  const why = (which: 'model' | 'effort'): string | undefined => (inUse !== null && picks[which].disabled ? noChoiceWords(inUse.name, which, answers) : undefined)
  return (
    <>
      <p className="settings__flag-whose">{CONNECTIONS_WHOSE}</p>
      {service === 'ready' && (
        <div className="settings__flag-rows">
          <Field label={PICK_WORDS.agent} className="settings__flag-row">
            <Select {...agentPick(harnesses, defaultHarness, inUse)} />
          </Field>
          {canTry && (
            <Button size="sm" className="settings__try" onClick={tryIt} onKeyDown={onceAKey}>
              {trial === null ? TRY_IT : trial.read === null ? TRY_CANCEL : TRY_AGAIN}
            </Button>
          )}
          <Field label={PICK_WORDS.model} hint={why('model')} className="settings__flag-row">
            <Select {...picks.model} />
          </Field>
          <Field label={PICK_WORDS.effort} hint={why('effort')} className="settings__flag-row">
            <Select {...picks.effort} />
          </Field>
        </div>
      )}
      {canTry && <p className="settings__flag-whose">{TRY_WHAT}</p>}
      {/* In the page while the button is, so that a screen reader hears the answer: empty until a press, it takes no room. */}
      {canTry && (
        <div className="settings__tried" role="status">
          {trial !== null && trial.read === null && <p className="settings__flag-whose">{TRIAL_SAYS.asking(trial.name)}</p>}
          {trial !== null && trial.read !== null && <p className={trial.read.kind === 'answers' ? 'settings__tried-state' : 'settings__tried-plain'}>{trialSays(trial.name, trial.read)}</p>}
          {trial?.read?.kind === 'fault' && trial.read.line !== undefined && <p className="settings__tried-said">{TRIAL_SAYS.said(trial.read.line)}</p>}
        </div>
      )}
      {/* In the page from the first, so that a screen reader hears each change: drawn where it says more than the lists, only heard where they show it. */}
      <p className={says === null ? 'chrome-sr-only' : 'settings__flag-whose'} role="status">
        {says ?? heard}
      </p>
      {service === 'ready' && inUse?.note && <p className="settings__flag-whose">{inUse.note}</p>}
      {toRun.length > 0 && <p className="settings__flag-whose">{RUN_THESE}</p>}
      {toRun.map((line, at) => (
        <CopyLine key={`${at} ${line}`} text={line} label={copyLineName(line)} />
      ))}
      {/* Greyed and not switched off while the server is asked, as the dialog's own reset: a button switched off under the hand drops the keyboard to the page. */}
      <Button size="sm" className="settings__flag-reset" aria-disabled={looking || undefined} onClick={() => !looking && void agent.check(service !== 'unknown').catch(() => undefined)}>
        {looking ? LOOKING : service === 'unknown' ? LOOK : LOOK_AGAIN}
      </Button>
      <SpeechServices />
    </>
  )
}

/**
 * The part's row of the list of Settings' parts (./parts.ts). To the dialog's foot it is always at its defaults:
 * "Reset this tab to defaults" is pressed for the mouse or the marker, and does not change which agent answers. Each of
 * the three is one press to put back: the server's default leads no list but says so, "As it is set up" leads two.
 */
export const CONNECTIONS_PART: SettingsPart = {
  id: CONNECTIONS_PART_ID,
  title: CONNECTIONS_TITLE,
  Body: ConnectionsPart,
  atDefaults: () => true,
  reset: () => undefined,
  onChange: () => () => undefined,
}
