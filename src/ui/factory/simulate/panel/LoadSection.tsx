import { ChevronDown } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { formatClock, formatSpan, openScenario } from '../../../../factory'
import type { FactoryGraph, Station } from '../../../../factory/engine/types'
import { formatCount } from '../../../../factory/words'
import { isTour, scenariosOf } from '../../../../model/factory'
import type { ID, NodeRef, Scenario, ScenarioStart } from '../../../../model/types'
import { FACTORY_LIMITS } from '../../../../model/validate'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { useGraphAsDrawn } from '../../../lineCard/graphAsDrawn'
import { Button, Field, isImeKey, MenuButton, Section, Select, TextField, Tooltip } from '../../../kit'
import type { MenuItem, SelectOption } from '../../../kit'
import { SourceTile } from '../../../workMark/SourceTile'
import { runOr, useShellCommand } from '../../useShellCommand'
import { everyFor, LENGTHS, RATES } from '../model/presets'
import { inForce, nodeRefOf, sourcesOf, stationsOf } from '../model/whatIf'
import { fieldWords } from '../model/words'
import { editScenario, selectStation, setLength, setLoad, setSourceRate } from '../session'
import { ARRIVES_WHOLE_RUN } from '../simulateWords'
import { OwnChanges } from './ScenarioSection'

/**
 * "Load" (docs/design/ai-factory-spec.md, 10.4): what the situation is. How work arrives in the scenario in
 * hand, for how long and from when; then the sources with their rates, or what the scenario lists, the number of
 * each a field; then what the scenario changes by itself. It describes the scenario; it does not try things. A
 * source's menu and the number of what is listed are the places in the view where a number is changed for the
 * scenario itself and not for a what-if.
 */

const ARRIVES: Array<SelectOption<Scenario['load']>> = [
  { value: 'stream', label: ARRIVES_WHOLE_RUN, description: 'The sources keep sending' },
  { value: 'one', label: 'Only what is listed here', description: 'What the scenario lists, or one piece of work' },
]

const DAYS: Array<SelectOption> = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, day) => ({ value: String(day), label }))

/**
 * The hour a clock starts at: its own, and 9 for a clock that names none, the hour the engine works such a run
 * out from, never midnight. The field's words and its chosen row both read it.
 */
const hourOf = (hour: number): number => (Number.isFinite(hour) ? hour : 9)

/** An hour of the day as a clock reads it: 9 is "09:00", 9.5 is "09:30". A clock that names no hour reads "09:00". */
function hourWords(hour: number): string {
  const minutes = Math.round(hourOf(hour) * 60)
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

const HOURS: Array<SelectOption> = Array.from({ length: 24 }, (_, hour) => ({ value: String(hour), label: hourWords(hour) }))

/** The row of "Runs for" a scenario is at; null when it lasts a time of its own. A stream that lasts "until the work is done" runs for a working day. */
function lengthOf(scenario: Scenario): string | null {
  const { lasts } = scenario.clock
  if (!(lasts > 0)) return scenario.load === 'one' ? 'untilDone' : 'day'
  return LENGTHS.find((length) => length.lasts === lasts)?.id ?? null
}

const nameOf = (station: Station | undefined): string => station?.label.replace(/\s+/g, ' ').trim() || 'A shape with no name'

/** How many a listed start sends: a whole number from 1. */
const countOf = (start: ScenarioStart): number => Math.max(1, Math.round(typeof start.count === 'number' && Number.isFinite(start.count) ? start.count : 1))

/** A whole number as a person types it: digits, with spaces or commas between the thousands. Null for anything else. */
function readCount(text: string): number | null {
  const digits = text.replace(/[\s,]/g, '')
  return /^\d+$/.test(digits) ? Number(digits) : null
}

/** What is said when what was typed for a listed start is no such number, and the number it had is put back. */
const NOT_A_COUNT = 'How many arrive is a whole number, 1 or more.'

const sameAt = (a: NodeRef, b: NodeRef): boolean => a.node === b.node && (a.diagram ?? null) === (b.diagram ?? null)

/** What is said when nothing is listed and only what is listed arrives. */
function nothingListed(scenario: Scenario, sources: readonly Station[]): string {
  if (isTour(scenario)) return 'Nothing listed. This scenario is a tour of the drawing: nothing travels.'
  if (scenario.steps.length > 0) return 'None listed: one piece of work follows the story from its first step.'
  return sources.length === 0 ? 'None listed, and no shape of this diagram sends work.' : `None listed: one piece of work leaves ${nameOf(sources[0])} at the start.`
}

/** `open` and `onOpenChange`: the tab folds "Load" by itself where the panel is short (see `Panel.tsx`); left out, the section keeps its own fold. */
export function LoadSection({ open, onOpenChange }: { open?: boolean; onOpenChange?: (open: boolean) => void }) {
  useDoc((s) => s.doc)
  useUI((s) => s.scenarioId)
  const build = useShellCommand('factory.view.build')
  const scenario = openScenario()
  const graph = useGraphAsDrawn()
  const sources = sourcesOf(graph)
  const stream = scenario.load === 'stream'
  const { day } = scenario.clock
  // A clock that names no hour starts at 09:00: that row is the field's chosen one, so its list opens there and
  // Enter straight away keeps the hour the field shows (the kit's list would open on its first row, midnight).
  const hour = hourOf(scenario.clock.hour)
  const length = lengthOf(scenario)
  const { office } = graph

  // A length that goes with one way of arriving only ("Until the work is done": a stream never is) is greyed for the other, with the reason.
  const lengths: Array<SelectOption> = LENGTHS.map((row) =>
    row.load !== undefined && row.load !== scenario.load
      ? { value: row.id, label: row.name, description: 'With only what is listed here', disabled: true }
      : { value: row.id, label: row.name },
  )

  // With a stream the lead is one piece of work among what the sources send: only a start that sends more than
  // the lead is listed under them. With only what is listed, every start is.
  const listed = scenario.starts.map((start, index) => ({ start, index })).filter(({ start, index }) => !stream || index > 0 || countOf(start) > 1)
  const starts =
    listed.length === 0 ? null : (
      <ul className="sim-panel-list sim-panel-starts" aria-label="What is listed">
        {listed.map(({ start, index }) => (
          <StartRow key={`${index} ${start.at.diagram ?? ''} ${start.at.node}`} start={start} index={index} scenario={scenario} graph={graph} />
        ))}
      </ul>
    )

  return (
    <Section title="Load" collapsible open={open} onOpenChange={onOpenChange} className="sim-panel-load">
      <Field label="Work arrives" className="sim-panel-field">
        <Select value={scenario.load} options={ARRIVES} onChange={setLoad} />
      </Field>
      <Field label="Runs for" className="sim-panel-field">
        <Select value={length} options={lengths} placeholder={formatSpan(scenario.clock.lasts)} onChange={setLength} />
      </Field>
      <Field label="Starts" className="sim-panel-field">
        <Select
          aria-label="The day the run starts on"
          value={Number.isInteger(day) && day >= 0 && day <= 6 ? String(day) : null}
          options={DAYS}
          placeholder="Day"
          onChange={(value) =>
            editScenario((draft) => {
              draft.clock.day = Number(value)
            })
          }
        />
        <Select
          aria-label="The hour the run starts at"
          value={Number.isInteger(hour) && hour >= 0 && hour <= 23 ? String(hour) : null}
          options={HOURS}
          placeholder={hourWords(hour)}
          onChange={(value) =>
            editScenario((draft) => {
              draft.clock.hour = Number(value)
            })
          }
        />
      </Field>

      {stream ? (
        <div className="sim-panel-group">
          <h4 className="sim-panel-subhead">Sources</h4>
          {sources.length === 0 ? (
            <p className="sim-panel-note">No shape of this diagram sends work.</p>
          ) : (
            <ul className="sim-panel-list" aria-label="Sources">
              {sources.map((station) => (
                <SourceRow key={station.id} station={station} scenario={scenario} graph={graph} />
              ))}
            </ul>
          )}
          {starts}
        </div>
      ) : (
        <div className="sim-panel-group">
          <h4 className="sim-panel-subhead">What is listed</h4>
          {starts ?? <p className="sim-panel-note">{nothingListed(scenario, sources)}</p>}
        </div>
      )}

      <OwnChanges scenario={scenario} graph={graph} />

      <div className="sim-panel-office">
        <p className="sim-panel-note">
          People work {hourWords(office.from)} to {hourWords(office.to)}, {office.weekends ? 'every day of the week' : 'Monday to Friday'}.
        </p>
        <Button size="sm" variant="ghost" shortcut={build.chord} disabled={!build.enabled} onClick={() => runOr('factory.view.build', () => useUI.getState().setFactoryView('build'))}>
          Change in Build
        </Button>
      </div>
    </Section>
  )
}

/** A source: its mark where it has one, else the tile of the kind of work it makes; its name, how often it sends in this scenario, and the menu that changes that. */
function SourceRow({ station, scenario, graph }: { station: Station; scenario: Scenario; graph: FactoryGraph }) {
  const target = nodeRefOf(station)
  const name = nameOf(station)
  const kind = station.makes ? graph.kinds.get(station.makes) : undefined
  // The colour alone says nothing to someone who cannot see it: the tile is named after the kind.
  const sends = kind ? `Sends work of the kind: ${kind.name}` : undefined
  const now = inForce(graph, scenario, null, target, 'every')
  const every = now?.value
  const changed = now?.from === 'scenario' && every !== now.drawn
  const drawn = typeof now?.drawn === 'number' ? now.drawn : station.every

  const items = (): MenuItem[] =>
    RATES.map((rate) => {
      const gives = everyFor(rate.id, drawn)
      return {
        id: rate.id,
        label: rate.name,
        checked: gives === null ? !changed : changed && gives === every,
        onSelect: () => setSourceRate(target, rate.id),
      }
    })

  return (
    <li className="sim-panel-source">
      {/* A marked source wears its mark, as its work does on the stage (ui/workMark); any other, the colour of the kind it sends. */}
      <SourceTile
        source={station.id}
        says={sends}
        unmarked={
          kind ? (
            <Tooltip content={sends}>
              <span className="sim-panel-tile" style={{ background: kind.color }} role="img" aria-label={sends} />
            </Tooltip>
          ) : (
            <span className="sim-panel-tile" aria-hidden="true" />
          )
        }
      />
      <Tooltip content={`Select ${name} on the stage`}>
        <Button size="sm" variant="ghost" className="sim-panel-name" onClick={() => selectStation(station.id)}>
          {name}
        </Button>
      </Tooltip>
      {/* The rate in the words of the line under the sources ("starts work every 30 min", "starts work only when asked"): one thing is said one way. */}
      <span className="sim-panel-rate">{fieldWords('every', every)}</span>
      {changed && <span className="sim-panel-drawn">(drawn: {fieldWords('every', now?.drawn, true)})</span>}
      <MenuButton size="sm" align="end" className="sim-panel-often" icon={<ChevronDown />} label={`How often ${name} sends`} items={items} />
    </li>
  )
}

/**
 * Work the scenario sends on purpose: "40 at Month-end, at the start", "1 at Coding agent, Tue 11:00, as pull
 * request". The number is a field: a whole number from 1, as many as a file holds at most. What is typed is a
 * draft in the field (5.6): it is written once, on Enter or when the field is left, as one undo step, and it
 * stays through a change of the scenario from elsewhere. A number that had to be held to those bounds, or
 * something typed that is no whole number at all, is answered in a toast. When what it is the number of is
 * gone, the field goes with it and a toast says so.
 */
function StartRow({ start, index, scenario, graph }: { start: ScenarioStart; index: number; scenario: Scenario; graph: FactoryGraph }) {
  const many = countOf(start)
  const [station] = stationsOf(graph, start.at)
  const where = station ? nameOf(station) : '(a shape that is gone)'
  const kind = start.kind ? graph.kinds.get(start.kind)?.name : undefined
  const when = start.when > 0 ? formatClock(scenario.clock, start.when) : 'at the start'
  /** What is being typed; null while the field shows the number the scenario has. */
  const [draft, setDraft] = useState<string | null>(null)
  /** What the draft is the number of, for when the row is taken away under it. */
  const held = useRef<{ scenario: ID; at: NodeRef; typing: boolean }>({ scenario: scenario.id, at: start.at, typing: false })

  useLayoutEffect(() => {
    held.current = { scenario: scenario.id, at: start.at, typing: draft !== null }
  })
  useLayoutEffect(
    () => () => {
      const was = held.current
      if (!was.typing) return
      const hand = openScenario()
      const { toast } = useUI.getState()
      if (hand.id !== was.scenario) {
        // Another scenario in hand is somebody's choice; a scenario that is no longer there was removed.
        if (!scenariosOf(useDoc.getState().doc).some((one) => one.id === was.scenario)) toast('The scenario you were writing was removed by another change.')
        return
      }
      const still = hand.starts[index]
      if (!still || !sameAt(still.at, was.at)) toast('The listed work you were writing was removed by another change.')
    },
    [index],
  )

  const write = () => {
    if (draft === null) return
    setDraft(null)
    const typed = readCount(draft)
    const { toast } = useUI.getState()
    // Not a whole number ("1.5", "-3", "4e2", words, nothing at all): the one the scenario has is back in the
    // field, and a sentence says why, as one does for a number that is too small or too large.
    if (typed === null) {
      toast(NOT_A_COUNT)
      return
    }
    const count = Math.min(FACTORY_LIMITS.work, Math.max(1, typed))
    if (count !== typed) toast(typed < 1 ? 'At least 1 arrives.' : `At most ${formatCount(FACTORY_LIMITS.work)} arrive at one moment.`)
    if (count === many) return
    editScenario((scenarioDraft) => {
      const one = scenarioDraft.starts[index]
      if (one) one.count = count
    })
  }

  return (
    <li className="sim-panel-start">
      <TextField
        size="sm"
        className="sim-panel-count"
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        aria-label={`How many arrive at ${where}`}
        value={draft ?? formatCount(many)}
        onChange={setDraft}
        onBlur={write}
        onKeyDown={(e) => {
          // A key of an input method is its own.
          if (isImeKey(e.nativeEvent)) return
          if (e.key === 'Enter') {
            e.preventDefault()
            e.stopPropagation()
            write()
          } else if (e.key === 'Escape' && draft !== null) {
            // The first Esc takes back what was typed; the next one gives the keyboard back to the stage.
            e.preventDefault()
            e.stopPropagation()
            setDraft(null)
          }
        }}
      />
      <span className="sim-panel-line">
        at {where}, {when}
        {kind ? `, as ${kind}` : ''}
      </span>
    </li>
  )
}
