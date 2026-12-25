import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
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
import { CONNECTIONS_PART_ID, CONNECTIONS_TITLE, CONNECTIONS_WHOSE, copyLineName, LOOK, LOOK_AGAIN, LOOKING, LOOKING_FOR_AGENTS, NO_AGENT_LISTED, NO_LIST, NO_SERVER_HERE, RUN_THESE, TRIAL_SAYS, TRY_WHAT } from './connectionsWords'
import type { SettingsPart } from './part'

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
