import { ChevronDown, Pencil } from 'lucide-react'
import { memo, useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import { useRun } from '../../../factory'
import type { FactoryGraph, Station } from '../../../factory/engine/types'
import { workName } from '../../../factory/story/path'
import { formatClock, kindName } from '../../../factory/words'
import { isTour, kindsOf } from '../../../model/factory'
import type { ArchDocument, NodeRef, Scenario, StationId } from '../../../model/types'
import { FACTORY_LIMITS, LIMITS } from '../../../model/validate'
import { Field, IconButton, Select, TextArea, TextField, isImeKey } from '../../kit'
import type { SelectOption } from '../../kit'
import { dropFocus } from '../../kit/focus'
import { ONE_PIECE } from '../shellWords'
import { useShellCommand } from '../useShellCommand'
import { setStart, setStory, setWhen, setWorkName } from './actions'
import { afterClick } from './afterClick'
import { useStory } from './store'
import type { StoryState } from './store'
import { ABOUT_ASKS, STORY_IS } from './storyWords'
import { showOpeningTyped } from './openingTyped'
import { useTyped } from './useTyped'

/**
 * The head of the Story tab (docs/design/ai-factory-spec.md, 9.4): the scenario's name (click to type), the one
 * sentence that says what a story is, and one fold, closed until a person or a command opens it: what the
 * scenario shows, what the piece of work is called, where it starts and as what, and when. A tour (2.3) has no
 * work of its own: nothing travels in it, so there is none to name and no shape it starts at.
 *
 * Also here, because the step in hand uses it too: the text field of the tab (`WordsField`), which knows how a
 * field takes the cursor when a command asks for it.
 */

/* ------------------------------------------------------------------ taking the cursor */

type FieldName = Exclude<StoryState['focus'], 'start' | 'waysOn' | 'steps' | 'problems' | null>

/** How many frames a field that cannot take the cursor yet (its tab is still coming onto the screen) is tried again. */
const FOCUS_TRIES = 20

/**
 * When `useStory.focus` names this field, it takes the cursor with its text selected and the request is cleared.
 * `ready` false: the field is not on the screen yet (the part that holds it is still folded).
 */
function useFocusRequest(name: FieldName, field: RefObject<HTMLInputElement | HTMLTextAreaElement | null>, ready = true): void {
  const wanted = useStory((state) => state.focus === name)
  useEffect(() => {
    if (!wanted || !ready) return
    let frame = 0
    let tries = 0
    const take = (): void => {
      const el = field.current
      if (el && !el.disabled) {
        el.focus()
        if (document.activeElement === el) {
          el.select()
          useStory.setState({ focus: null })
          return
        }
      }
      tries += 1
      if (tries < FOCUS_TRIES) frame = requestAnimationFrame(take)
      // A field that never came onto the screen must not take the cursor some time later.
      else useStory.setState({ focus: null })
    }
    take()
    return () => cancelAnimationFrame(frame)
  }, [wanted, ready, field])
}

/* ------------------------------------------------------------------------- a field */

export interface WordsFieldProps {
  value: string
  /** Every keystroke. */
  onChange: (value: string) => void
  /** Enter, and leaving the field: what was typed is to be kept. Called again with nothing to keep: does nothing. */
  onDone: () => void
  /** Escape: what was typed is dropped. */
  onCancel: () => void
  /** Several lines: Enter still ends, Shift+Enter starts a new line. */
  lines?: number
  /** The field `useStory.focus` asks for by this name. */
  focusName?: FieldName
  /** The part that holds the field is on the screen. */
  ready?: boolean
  readOnly?: boolean
  disabled?: boolean
  maxLength?: number
  placeholder?: string
  autoFocus?: boolean
  'aria-label'?: string
  className?: string
}

/**
 * A text field of the Story tab. Typing changes nothing in the document; Enter or leaving the field keeps what
 * was typed (one undo step) and Enter gives the keyboard back to the stage; Escape drops it. While the field
 * has the cursor, playing pauses: the words under the cursor must not change.
 */
export function WordsField({ value, onChange, onDone, onCancel, lines, focusName, ready = true, autoFocus, ...rest }: WordsFieldProps) {
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null)
  // Always called, also for a field no command asks for: 'name' is then never requested through this field.
  useFocusRequest(focusName ?? 'name', field, focusName !== undefined && ready)

  useEffect(() => {
    if (!autoFocus) return
    field.current?.focus()
    field.current?.select()
    // Only when the field comes onto the screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>): void => {
    // A key of an input method is not an Enter or an Escape of the field's.
    if (isImeKey(event.nativeEvent)) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onCancel()
      event.currentTarget.blur()
    } else if (event.key === 'Enter' && !event.altKey && !(lines !== undefined && event.shiftKey)) {
      event.preventDefault()
      // Leaving the field is what keeps the words.
      event.currentTarget.blur()
    }
  }
  const shared = {
    ref: field,
    value,
    onChange,
    onCommit: onDone,
    onBlur: onDone,
    onFocus: () => useRun.getState().pause(),
    onKeyDown,
    ...rest,
  }
  return lines === undefined ? <TextField {...shared} /> : <TextArea rows={lines} {...shared} />
}

/* ------------------------------------------------------------------------ the head */

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const

/** An hour of the day as the clock of a run prints it: "09:00". */
function hourWords(hour: number): string {
  return formatClock({ day: 0, hour, lasts: 0, seed: 0 }, 0).slice(4)
}

function nameOf(station: Station): string {
  return station.label.replace(/\s+/g, ' ').trim() || 'A shape with no name'
}

function refOf(station: Station): NodeRef {
  return station.diagram ? { node: station.nodeId, diagram: station.diagram } : { node: station.nodeId }
}

/** The shape a scenario's work starts at: the one its first start names, else the first source. */
function startOf(graph: FactoryGraph, scenario: Scenario): Station | undefined {
  const at = scenario.starts[0]?.at
  if (!at) return graph.entries.length > 0 ? graph.stations.get(graph.entries[0]) : undefined
  for (const station of graph.stations.values()) {
    if (station.nodeId === at.node && station.diagram === (at.diagram ?? null)) return station
  }
  return undefined
}

/**
 * Where work can start: the document's sources first, then every other shape that takes part in a run. Those of
 * the main diagram by name, then those of the diagrams inside shapes under the shape that opens their diagram
 * ("Inside Coding agent"). A diagram that several shapes open has a copy of its shapes for each of them, and a
 * start names the shape, not the copy: such a shape is listed once, as the copy a start there is read as.
 */
function startOptions(graph: FactoryGraph, current: Station | undefined): Array<SelectOption<StationId>> {
  const options: Array<SelectOption<StationId>> = []
  const listed = new Set<StationId>()
  const add = (station: Station, description?: string): void => {
    if (listed.has(station.id)) return
    listed.add(station.id)
    options.push(description === undefined ? { value: station.id, label: nameOf(station) } : { value: station.id, label: nameOf(station), description })
  }
  for (const id of graph.entries) {
    const station = graph.stations.get(id)
    if (station) add(station, 'Work starts here')
  }
  const main: Station[] = []
  const inner: Array<{ station: Station; outer: string }> = []
  const places = new Set<string>()
  for (const station of graph.stations.values()) {
    if (station.role === 'none') continue
    if (station.parent === null) {
      main.push(station)
      continue
    }
    const place = `${station.diagram ?? ''}|${station.nodeId}`
    if (places.has(place)) continue
    places.add(place)
    const outer = graph.stations.get(station.parent)
    inner.push({ station, outer: outer ? nameOf(outer) : 'a shape' })
  }
  main.sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
  for (const station of main) add(station)
  inner.sort((a, b) => a.outer.localeCompare(b.outer) || nameOf(a.station).localeCompare(nameOf(b.station)))
  for (const { station, outer } of inner) add(station, `Inside ${outer}`)
  // A start at a shape that takes no part in a run was not made here: it is shown, so that it can be seen and changed.
  if (current && !listed.has(current.id)) {
    const outer = current.parent === null ? undefined : graph.stations.get(current.parent)
    add(current, outer ? `Inside ${nameOf(outer)}` : undefined)
  }
  return options
}

/** The class of the list "Starts at", by which "Start elsewhere" finds it. */
const STARTS_AT = 'story-head__start'

/** A last word up to this long stays on one line with the pencil; a longer one must be free to break. */
const LAST_WORD_HELD = 18

/** A name as what comes before its last word, and that word: the pencil stays on the last word's line, never on a line of its own. */
function lastWordOf(name: string): { before: string; last: string } {
  const at = name.trimEnd().lastIndexOf(' ') + 1
  const last = name.slice(at)
  return last.trim().length > LAST_WORD_HELD ? { before: name, last: '' } : { before: name.slice(0, at), last }
}

export interface StoryHeaderProps {
  doc: ArchDocument
  graph: FactoryGraph
  scenario: Scenario
}

export const StoryHeader = memo(function StoryHeader({ doc, graph, scenario }: StoryHeaderProps) {
  const [open, setOpen] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const renameTitle = useShellCommand('scenario.rename').title
  const detailsId = useId()
  const wantsName = useStory((state) => state.focus === 'name')
  const wantsWork = useStory((state) => state.focus === 'work')
  const wantsStart = useStory((state) => state.focus === 'start')
  /**
   * "Start elsewhere" brought the keyboard to "Starts at". Once a shape is chosen there it goes back to the stage,
   * as Enter in a field of the tab gives it back: the key that adds the first step is heard again.
   */
  const cameForStart = useRef(false)

  // A command asks for a field of the head: the part that holds it comes onto the screen first.
  if (wantsName && !renaming) setRenaming(true)
  if ((wantsWork || wantsStart) && !open) setOpen(true)

  // "Start elsewhere": once the fold is open the keyboard is on the list of shapes the work can start at.
  useEffect(() => {
    if (!wantsStart || !open) return
    cameForStart.current = true
    document.getElementById(detailsId)?.querySelector<HTMLElement>(`.${STARTS_AT}`)?.focus()
    useStory.setState({ focus: null })
  }, [wantsStart, open, detailsId])

  const name = useTyped(scenario.name, (text) => setStory({ name: text }), scenario.id)
  const about = useTyped(scenario.about, (text) => setStory({ about: text }), scenario.id, showOpeningTyped)
  const called = useTyped(workName(scenario), (text) => setWorkName(text), scenario.id)
  const named = lastWordOf(scenario.name)
  // A scenario of captions only that lists nothing tells the drawing: it sends no work, so it has no lead.
  const tour = isTour(scenario)

  const start = tour ? undefined : startOf(graph, scenario)
  const makes = start?.makes || 'task'
  const kind = scenario.starts[0]?.kind
  const kinds: Array<SelectOption<string>> = [
    { value: '', label: kindName(doc, makes), description: 'What the shape makes' },
    ...kindsOf(doc)
      .filter((one) => one.id !== makes)
      .map((one) => ({ value: one.id, label: kindName(doc, one.id) })),
  ]
  const { day, hour } = scenario.clock
  const hours: Array<SelectOption<string>> = Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: hourWords(h) }))
  // An hour that is not a whole one (set by hand or by an agent) is shown as it is, among the others.
  if (!hours.some((option) => option.value === String(hour))) {
    hours.push({ value: String(hour), label: hourWords(hour) })
    hours.sort((a, b) => Number(a.value) - Number(b.value))
  }

  return (
    <section className="story-head" aria-label="The scenario">
      <div className="story-head__top">
        {renaming ? (
          <WordsField
            {...name}
            className="story-head__field"
            aria-label="Name of the scenario"
            maxLength={LIMITS.name}
            focusName="name"
            autoFocus={!wantsName}
            onDone={() => {
              name.onDone()
              setRenaming(false)
            }}
            onCancel={() => {
              name.onCancel()
              setRenaming(false)
            }}
          />
        ) : (
          <h2 className="story-head__name">
            <button type="button" className="story-head__rename" data-k-control="" title={renameTitle} onClick={() => setRenaming(true)}>
              <span className="story-head__words">
                {named.before}
                <span className="story-head__last">
                  {named.last}
                  <Pencil className="story-head__pencil" aria-hidden="true" />
                </span>
              </span>
            </button>
          </h2>
        )}
        <IconButton
          size="sm"
          className="story-head__fold"
          icon={<ChevronDown />}
          label={open ? 'Fold the scenario to its name' : 'The scenario: what it shows, the work, where it starts'}
          aria-expanded={open}
          aria-controls={detailsId}
          onClick={() => setOpen(!open)}
        />
      </div>
      <p className="story-head__is" data-testid="story-is">
        {STORY_IS}
      </p>
      <div id={detailsId} className="story-head__details" hidden={!open}>
        <Field label="What it shows" stack>
          <WordsField {...about} lines={3} maxLength={FACTORY_LIMITS.text} placeholder={ABOUT_ASKS} />
        </Field>
        <Field label={ONE_PIECE} stack hint={tour ? 'A tour has no lead: nothing travels in it.' : undefined}>
          <WordsField {...called} disabled={tour} maxLength={80} focusName="work" ready={open} placeholder={tour ? undefined : 'What the piece of work is called'} />
        </Field>
        <Field label="Starts at">
          <Select
            className={STARTS_AT}
            value={start?.id ?? null}
            placeholder="Choose a shape"
            options={startOptions(graph, start)}
            onChange={(id) => {
              const station = graph.stations.get(id)
              if (station) setStart(refOf(station), kind)
              if (!cameForStart.current) return
              cameForStart.current = false
              // Once the list has closed and handed the keyboard back to its own button.
              afterClick(dropFocus)
            }}
          />
        </Field>
        <Field label="as">
          <Select
            value={kind !== undefined && kind !== makes ? kind : ''}
            disabled={!start}
            options={kinds}
            onChange={(id) => {
              if (start) setStart(refOf(start), id === '' ? undefined : id)
            }}
          />
        </Field>
        <Field label="When" className="story-head__when">
          <Select aria-label="Day of the week it starts on" value={String(Math.floor(day))} options={WEEKDAYS.map((label, d) => ({ value: String(d), label }))} onChange={(d) => setWhen(Number(d), hour)} />
          <Select aria-label="Hour it starts at" className="story-head__hour" value={String(hour)} options={hours} onChange={(h) => setWhen(day, Number(h))} />
        </Field>
      </div>
    </section>
  )
})
