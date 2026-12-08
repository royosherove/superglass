import type { AgentOption } from '../../remote/agent'
import { noChoiceWords } from '../agent/actions'
import { agent, useAgent } from '../agent/agent'
import { agentPick, PICK_WORDS, settingPick } from '../agent/picks'
import { canAnswer, effortInUse, harnessInUse, modelInUse } from '../agent/store'
import type { AgentState } from '../agent/store'
import { answeredBy, cannotAnswerWords } from '../agent/words'
import { Button, Field, Select } from '../kit'
import { CONNECTIONS_PART_ID, CONNECTIONS_TITLE, CONNECTIONS_WHOSE, LOOK, LOOK_AGAIN, LOOKING, LOOKING_FOR_AGENTS, NO_AGENT_LISTED, NO_LIST, NO_SERVER_HERE, NOT_LOOKED_YET } from './connectionsWords'
import type { SettingsPart } from './part'

/** No list: an agent that offers no choice of the kind, or no agent at all. */
const NO_OPTIONS: AgentOption[] = []

/** What the line under the rows says, by what the last look for the server found. */
function foundSays(state: Pick<AgentState, 'service' | 'harnesses' | 'harnessChoice' | 'defaultHarness' | 'modelChoices' | 'effortChoices'>): string {
  if (state.service === 'unknown') return NOT_LOOKED_YET
  if (state.service === 'checking') return LOOKING_FOR_AGENTS
  if (state.service === 'absent') return NO_SERVER_HERE
  if (state.service !== 'ready') return NO_LIST
  const inUse = harnessInUse(state)
  if (inUse === null) return NO_AGENT_LISTED
  return canAnswer(inUse) ? answeredBy(inUse.name, modelInUse(state)?.name ?? null, effortInUse(state)?.name ?? null) : cannotAnswerWords(inUse.name)
}

/**
 * The part "Connections" of Settings: what answers in the chat is also managed here. Its three rows are the
 * lists of the chat's header (the agent, its model, its effort), given what the header gives them and written
 * through the chat's own store: a choice made in one place stands in the other. Under them, what will answer in
 * the header's words, and what the server notes of that agent.
 *
 * THE PART ASKS THE SERVER NOTHING BY ITSELF. The server answers for its agents by starting each agent's
 * program, and Settings is opened for the mouse or the text size: so until the chat has looked, the part says
 * so and offers the look as a button. The first press makes the look that the chat's own door makes; a later
 * one is the chat's "Check again". The button is one element whatever is found, so that it keeps the keyboard.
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
  const answers = inUse !== null && canAnswer(inUse)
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
          <Field label={PICK_WORDS.model} hint={why('model')} className="settings__flag-row">
            <Select {...picks.model} />
          </Field>
          <Field label={PICK_WORDS.effort} hint={why('effort')} className="settings__flag-row">
            <Select {...picks.effort} />
          </Field>
        </div>
      )}
      <p className="settings__flag-whose" role="status">
        {says}
      </p>
      {service === 'ready' && inUse?.note && <p className="settings__flag-whose">{inUse.note}</p>}
      {/* Greyed and not switched off while the server is asked, as the dialog's own reset: a button switched off under the hand drops the keyboard to the page. */}
      <Button size="sm" className="settings__flag-reset" aria-disabled={looking || undefined} onClick={() => !looking && void agent.check(service !== 'unknown').catch(() => undefined)}>
        {looking ? LOOKING : service === 'unknown' ? LOOK : LOOK_AGAIN}
      </Button>
    </>
  )
}

/**
 * The part's row of the list of Settings' parts (./parts.ts). To the dialog's foot it is always at its defaults:
 * "Reset to defaults" is pressed for the mouse or the marker, and does not change which agent answers. Each of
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
