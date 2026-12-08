import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { toast } from '../../../../commands/context'
import { runCommand } from '../../../../commands/registry'
import { openScenario, useRun } from '../../../../factory'
import type { Fix } from '../../../../factory/advice'
import { MEASURES } from '../../../../factory/engine'
import type { RunFinding } from '../../../../factory/findings'
import type { Try } from '../../../../factory/simulate/types'
import { KEEP_ARRIVING_TITLE } from '../../../../factory/words/loadTitles'
import { TONE_COLORS } from '../../../../model/factory'
import type { ID, MeasureId, StationId } from '../../../../model/types'
import { Button, cx, IconButton, isImeKey, MenuButton, Progress, TextField, Tooltip } from '../../../kit'
import type { MenuItem } from '../../../kit'
import { LucksLine } from '../../lucks/LucksLine'
import { LuckStanding } from '../../lucks/LuckStanding'
import { LucksMet } from '../../lucks/LucksMet'
import { LucksSpread } from '../../lucks/LucksSpread'
import { useLucksCounted } from '../../lucks/show'
import { openScenarioPicker, openView } from '../../shell'
import { RUN_AGAIN_SHORT, RUN_AGAIN_TITLE } from '../../shellWords'
import { runOr, useShellCommand } from '../../useShellCommand'
import { CaseButton } from '../../../case/CaseButton'
import { wasIsSlow } from '../model/score'
import { FEW_NOTE } from '../model/verdict'
import type { Scorecard as Score, ScoreRow } from '../model/score'
import { WHAT_IF_LIMITS, whatIfOf } from '../model/whatIf'
import { applyFix, keepWhatIf, nameWhatIf, seeInBuild, selectStation, setLength, setLoad, stepWhatIf, tryChanges, whatIfMenuItems } from '../session'
import { useSimulate } from '../store'
import { WHAT_IF_GONE } from './HereFields'

/**
 * The stage card of the Simulate view, part by part (docs/design/ai-factory-spec.md, 10.3), drawn from a
 * `Scorecard` as `model/score.ts` gives it. Nothing is worked out here: every word and number is the data's.
 * What a press does is an action of `session.ts`, a command of the registry, or the shell's own way of opening
 * a list.
 *
 * The short form is parts 1 to 7: the scenario, its load, the what-if, the whole verdict and what changed, the
 * things to try, three rows and "More". Unfolded, the card adds People, Cost and Escaped, the findings and the
 * notes. The foot is handed in by the card, which knows what is selected, and stands in both forms.
 */

export interface ScorecardProps {
  card: Score
  /** Part 2: the scenario's load in words, "40 at once". Null where nothing can run. */
  load?: string | null
  /** The scenario sends its lead and nothing else ('onePiece'), or tells the drawing and sends nothing ('tour'). */
  noLoad?: 'onePiece' | 'tour' | null
  /** The short form. */
  short: boolean
  /** The run is being worked out again: the numbers are the last ones, dimmed. */
  working: boolean
  /** How far it has been worked out, from 0 to 1 (`useRun.progress`); null while nobody knows how long the run will be. */
  progress?: number | null
  /** The what-if on the stage, when there is one: what is renamed, and what "Keep this load" keeps. */
  whatIfId: ID | null
  /** The scenario has a what-if to step to. */
  canStep: boolean
  /** Part 9: beside each finding, the first fix of the drawing's finding behind it that is a change; null reads "See". */
  fixes?: ReadonlyArray<Fix | null>
  /** The foot. */
  foot?: ReactNode
}

/** A piece of the card's own text that can be pressed. It keeps the kit's keyboard contract (docs/ui-kit.md, 2). */
function TextButton({ className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" data-k-control="" className={cx('sim-card-link', className)} {...rest}>
      {children}
    </button>
  )
}

/** The what-if's name being typed where it stands. Enter or clicking away keeps it, Esc puts the old one back. */
function NameField({ id, name, onDone }: { id: ID; name: string; onDone: () => void }) {
  const [value, setValue] = useState(name)
  const input = useRef<HTMLInputElement>(null)
  /** Enter, Esc and the blur that follows them must not each end the edit: the first one decides. */
  const finished = useRef(false)

  useLayoutEffect(() => {
    input.current?.focus()
    input.current?.select()
  }, [])

  const finish = (keep: boolean, typed = value) => {
    if (finished.current) return
    finished.current = true
    // A name of nothing but spaces is not a name: `nameWhatIf` leaves the old one.
    if (keep) nameWhatIf(id, typed)
    onDone()
  }

  return (
    <TextField
      ref={input}
      size="sm"
      className="sim-card-name"
      value={value}
      onChange={setValue}
      aria-label="Name of the what-if"
      maxLength={WHAT_IF_LIMITS.name}
      spellCheck={false}
      autoComplete="off"
      onBlur={() => finish(true)}
      onCommit={(typed) => finish(true, typed)}
      onKeyDown={(e) => {
        if (isImeKey(e.nativeEvent)) return
        if (e.key === 'Enter' || e.key === 'Escape') {
          // Handled here in full, and kept from the stage, where Esc would clear the selection.
          e.preventDefault()
          e.stopPropagation()
          finish(e.key === 'Enter')
        }
      }}
    />
  )
}

/** The playback bar's own "What if" (`Extras.tsx`) lists the same what-ifs: one that stands open makes way for the card's. */
const OTHER_LIST = 'button.sim-extras-whatif[aria-expanded="true"]'

/** How long after it was asked for the list opens: after the palette or the menu that ran the command has closed. */
const OPENS_AFTER = 40

/** Part 3: "No what-if", or "What if:" and its name (a press renames it); the list of what-ifs; the one before and the one after. */
function WhatIfLine({ name, id, canStep }: { name: string | null; id: ID | null; canStep: boolean }) {
  const asked = useSimulate((s) => s.asked)
  const previous = useShellCommand('simulate.whatIf.previous')
  const next = useShellCommand('simulate.whatIf.next')
  const list = useShellCommand('simulate.whatIf.new')
  const holder = useRef<HTMLSpanElement>(null)
  /** The what-if whose name is being typed, and the asking that was answered last. */
  const [naming, setNaming] = useState<ID | null>(null)
  const [answered, setAnswered] = useState(asked?.tick ?? 0)

  // "Rename the what-if" from a key or the palette, and a what-if that was just made: its name becomes a field.
  if (asked && asked.tick !== answered) {
    setAnswered(asked.tick)
    if (asked.what === 'name' && id !== null) setNaming(id)
  }
  // Another what-if on the stage is not the one being named.
  if (naming !== null && naming !== id) setNaming(null)

  // 5.6: a what-if that went away while its name was being typed takes the field with it, and says why.
  const lastNamed = useRef<ID | null>(null)
  useEffect(() => {
    const was = lastNamed.current
    lastNamed.current = naming
    // The field closed because its what-if left the stage, not because the name was kept or given up.
    if (was !== null && naming === null && id !== was && whatIfOf(openScenario(), was) === null) toast(WHAT_IF_GONE)
  }, [naming, id])

  // "What if…" (Shift+6) opens the list here, its first row lit: a scripted click is how the kit tells a key
  // from a pointer. After the event that asked, because a palette or a menu that ran the command is still closing.
  useEffect(() => {
    let timer = 0
    const stop = useSimulate.subscribe((state, before) => {
      if (state.asked === before.asked || state.asked?.what !== 'whatIfs') return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        document.querySelector<HTMLButtonElement>(OTHER_LIST)?.click()
        const button = holder.current?.querySelector<HTMLButtonElement>('button')
        if (button && !button.disabled && button.getAttribute('aria-expanded') !== 'true') button.click()
      }, OPENS_AFTER)
    })
    return () => {
      stop()
      window.clearTimeout(timer)
    }
  }, [])

  return (
    <div className="sim-card-line sim-card-whatif" data-part="whatIf">
      {name === null || id === null ? (
        <span className="sim-card-grow sim-card-muted">{name === null ? 'No what-if' : `What if: ${name}`}</span>
      ) : naming === id ? (
        <>
          <span className="sim-card-muted">What if:</span>
          <NameField id={id} name={name} onDone={() => setNaming(null)} />
        </>
      ) : (
        <Tooltip content="Rename this what-if">
          <TextButton className="sim-card-grow" onClick={() => setNaming(id)}>
            <span className="sim-card-muted">What if: </span>
            {name}
          </TextButton>
        </Tooltip>
      )}
      <span className="sim-card-steps">
        <IconButton
          size="sm"
          icon={<ChevronLeft />}
          label={previous.title ?? 'Previous what-if'}
          data-command="simulate.whatIf.previous"
          shortcut={previous.chord}
          disabled={!canStep || !previous.enabled}
          onClick={() => runOr('simulate.whatIf.previous', () => stepWhatIf(-1))}
        />
        <IconButton
          size="sm"
          icon={<ChevronRight />}
          label={next.title ?? 'Next what-if'}
          data-command="simulate.whatIf.next"
          shortcut={next.chord}
          disabled={!canStep || !next.enabled}
          onClick={() => runOr('simulate.whatIf.next', () => stepWhatIf(1))}
        />
        <span ref={holder} className="sim-card-new" data-sim-whatifs="">
          <MenuButton size="sm" align="end" icon={<Plus />} label={list.title ?? 'What if…'} shortcut={list.chord} items={whatIfMenuItems} />
        </span>
      </span>
    </div>
  )
}

/** The measure each row is judged by: which way is better is the engine's to say (10.3, "was"). */
const MEASURE_OF: Readonly<Record<ScoreRow['id'], MeasureId>> = { done: 'done', leadTime: 'leadTime', waitsMost: 'line', people: 'peopleTime', cost: 'costPerDone', escaped: 'escaped' }

/**
 * The mark beside "was": it points the way the number went, in the tone for better or worse. Its tooltip and
 * its name say "better" or "worse", so colour is never the only sign.
 */
function Mark({ row, better }: { row: ScoreRow['id']; better: boolean }) {
  const word = better ? 'Better' : 'Worse'
  // More done is better and it went up; a shorter lead time is better and it went down.
  const up = better === (MEASURES[MEASURE_OF[row]].better === 'more')
  return (
    <Tooltip content={`${word} than the run it is compared with`}>
      <span className="sim-card-mark" data-better={better ? 'yes' : 'no'} data-went={up ? 'up' : 'down'} role="img" aria-label={word.toLowerCase()}>
        {up ? '▲' : '▼'}
      </span>
    </Tooltip>
  )
}

/** The shape a click on a row goes to: the shape to change (for a line in an inbox, whoever serves it), else the shape the row is about. */
function goesTo(row: ScoreRow): StationId | undefined {
  return row.toChange ?? row.at
}

/**
 * One row of parts 6 and 8: its name, its number, and under the number what says more about it; "was" stands
 * at the end of its last line. Of the first three rows the short form keeps one line each: the number, "was",
 * and after the shape that waits most its line ("Inbox, for Reviewer, 9 in line"). One row keeps its second line
 * there: "Lead time" where its "was" is the slow time, so that this run's slow time stands beside it.
 */
function Row({ row, short }: { row: ScoreRow; short: boolean }) {
  const at = goesTo(row)
  const line = short && at !== undefined && row.detail !== undefined ? row.detail.split(', ')[0] : ''
  const was = row.was !== undefined && (
    <dd className="sim-card-was">
      was {row.was}
      {typeof row.better === 'boolean' && <Mark row={row.id} better={row.better} />}
    </dd>
  )
  // The short form keeps the second line of "Lead time" where its "was" is the slow one: the two slow times stand together.
  const two = (!short || wasIsSlow(row)) && row.detail !== undefined
  return (
    <div className={cx('sim-card-row', two && 'sim-card-row--two')} data-row={row.id}>
      <dt className="sim-card-label">{row.label}</dt>
      <dd className="sim-card-value">
        {at === undefined ? (
          row.value
        ) : (
          <>
            <Tooltip content="Select the shape to change and bring it into view">
              <TextButton onClick={() => selectStation(at)}>{row.value}</TextButton>
            </Tooltip>
            {line !== '' && `, ${line}`}
          </>
        )}
      </dd>
      {!two && was}
      {two && <dd className="sim-card-detail">{row.detail}</dd>}
      {two && was}
      <LucksSpread id={row.id} short={short} />
    </div>
  )
}

/** Part 5: one thing to try. It makes a what-if and puts it on the stage. */
function TryButton({ one }: { one: Try }) {
  return (
    <>
      {one.above !== undefined && <p className="sim-card-above">{one.above}</p>}
      <Button size="sm" className="sim-card-try" data-try={one.id} onClick={() => tryChanges(one.changes)}>
        {one.label}
      </Button>
    </>
  )
}

/** Parts 9 and 10: at most two findings, at most two notes. */
const MOST_FINDINGS = 2
const MOST_NOTES = 2

/**
 * The one action offered. "See it in Build" where work stops moving opens Build on the shape the verdict is
 * about; "Keep this load and try fixes" makes the load that was tried part of the scenario.
 */
function offer(action: Score['offers'][number]['action'], verdict: Score['verdict'], whatIfId: ID | null): void {
  if (action === 'build') {
    if (verdict.kind === 'stalled' && verdict.at !== undefined) seeInBuild(verdict.at)
    else openView('build')
  } else if (action === 'examples') runCommand('file.examples')
  else if (action === 'stream') runOr('simulate.load.stream', () => setLoad('stream'))
  else if (action === 'keepLoad') {
    if (whatIfId !== null) keepWhatIf(whatIfId)
  } else if (action === 'week') setLength('week')
}

/** How a finding's level is marked beside its colour, and named for a screen reader. */
const LEVELS: Readonly<Record<RunFinding['level'], { mark: string; name: string; tone: keyof typeof TONE_COLORS }>> = {
  bad: { mark: '●', name: 'Went wrong', tone: 'bad' },
  warn: { mark: '▲', name: 'Worth a look', tone: 'warn' },
  hint: { mark: '○', name: 'An idea', tone: 'plain' },
}

/** Part 9: one finding of the run: its level, its sentence, and its first fix or "See". */
function FindingRow({ finding, fix }: { finding: RunFinding; fix: Fix | null }) {
  const level = LEVELS[finding.level] ?? LEVELS.hint
  const at = finding.at
  const fixes = at !== undefined && fix !== null && fix.go === undefined
  let action: ReactNode = null
  if (fixes && fix.choices && fix.choices.length > 0) {
    const choices = fix.choices
    action = <MenuButton size="sm" align="end" label={fix.label} items={() => choices.map((choice): MenuItem => ({ id: choice.id, label: choice.label, onSelect: () => applyFix(choice, at) }))} />
  } else if (fixes) {
    action = (
      <Button size="sm" data-fix={fix.id} onClick={() => applyFix(fix, at)}>
        {fix.label}
      </Button>
    )
  } else if (at !== undefined) {
    action = (
      <Tooltip content="Select this shape and bring it into view">
        <TextButton className="sim-card-see" onClick={() => selectStation(at)}>
          See
        </TextButton>
      </Tooltip>
    )
  }
  return (
    <div className="sim-card-finding" data-part="finding" data-level={finding.level} data-code={finding.code}>
      <span className="sim-card-dot" style={{ color: TONE_COLORS[level.tone] }} aria-hidden="true">
        {level.mark}
      </span>
      <p className="sim-card-findingsay">
        <span className="sim-card-hidden">{level.name}: </span>
        {finding.say}
        {finding.id.startsWith('notMet:') && <LucksMet index={Number(finding.id.slice('notMet:'.length))} where="card" />}
      </p>
      {action !== null && <span className="sim-card-findingfix">{action}</span>}
    </div>
  )
}

/** What the card says of a scenario with no load (10.3). */
const NO_LOAD = {
  onePiece: 'This scenario sends one piece of work. There is nothing to queue.',
  tour: 'This scenario is a tour of the drawing: nothing travels.',
} as const

export function Scorecard({ card, load = null, noLoad = null, short, working, progress = null, whatIfId, canStep, fixes = [], foot }: ScorecardProps) {
  const again = useShellCommand('run.again')
  const build = useShellCommand('factory.view.build')
  const examples = useShellCommand('file.examples')
  const stream = useShellCommand('simulate.load.stream')
  const fold = useShellCommand('simulate.card')
  const foldCard = useSimulate((s) => s.foldCard)
  // With a count over forty runs on the card, the note about few pieces of work gives way to it.
  const counted = useLucksCounted()
  const { verdict } = card
  /** Nothing can run here: the card is the sentence and what to do about it. */
  const idle = card.state === 'empty' || card.state === 'nothingTakesPart'
  /** No run has been read yet: the verdict is "Working it out…", and that sentence is said once. */
  const first = verdict.kind === 'workingOut'
  const chords: Partial<Record<Score['offers'][number]['action'], string | undefined>> = { build: build.chord, examples: examples.chord, stream: stream.chord }

  const head = (
    <>
      {working && (
        <div className="sim-card-progress" aria-hidden="true">
          <Progress value={progress} />
        </div>
      )}
      <div className="sim-card-line" data-part="scenario">
        <Tooltip content="Choose a scenario">
          <TextButton className="sim-card-scenario sim-card-grow" onClick={() => openScenarioPicker()}>
            {card.scenario}
          </TextButton>
        </Tooltip>
        {first || idle || noLoad !== null ? null : working ? (
          <span className="sim-card-covers" role="status">
            Working it out…
          </span>
        ) : (
          <Tooltip content={card.coversTip}>
            <span className="sim-card-covers">
              {card.covers}
              <span className="sim-card-hidden">. {card.coversTip}</span>
            </span>
          </Tooltip>
        )}
      </div>
      {load !== null && !idle && (
        <p className="sim-card-load" data-part="load">
          {load}
        </p>
      )}
    </>
  )

  /** Something will not run: said over whatever else the card says, and a press opens Build on it. */
  const problems = card.problems !== null && (
    <p className="sim-card-problems" data-part="problems">
      <Tooltip content="Open Build on what will not run" shortcut={build.chord}>
        <TextButton onClick={() => seeInBuild()}>{card.problems}</TextButton>
      </Tooltip>
    </p>
  )

  // A scenario with no load: its name, what it sends, one sentence, how its one piece of work ended, one button.
  if (noLoad !== null && !idle) {
    return (
      <div className={cx('sim-card', working && 'sim-card--working')} data-testid="simulate-card" data-state={noLoad} data-form="noLoad" aria-busy={working || undefined}>
        {head}
        <div className="sim-card-body">
          {problems}
          <p className="sim-card-noload" data-part="noLoad">
            {NO_LOAD[noLoad]}
          </p>
          {noLoad === 'onePiece' && (first ? <p className="sim-card-headline" role="status">Working it out…</p> : card.headline !== '' && <p className="sim-card-headline" data-part="headline">{card.headline}</p>)}
          <div className="sim-card-buttons" data-part="offers">
            <Button size="sm" data-offer="stream" shortcut={stream.chord} onClick={() => offer('stream', verdict, whatIfId)}>
              {KEEP_ARRIVING_TITLE}
            </Button>
          </div>
        </div>
      </div>
    )
  }

  const hasRows = card.rows.length > 0
  const lead = card.rows.slice(0, 3)
  const rest = short ? [] : card.rows.slice(3)
  const { tries, offers, findings } = card
  const foldButton = hasRows && (
    <div className="sim-card-fold">
      {/* Its words say which way it goes, and `aria-expanded` says it to a screen reader: it has no popup, so to the kit it is a control like any other. */}
      <Tooltip content={short ? 'Show People, Cost, the findings and the notes' : 'Show the verdict and three rows'} shortcut={fold.chord}>
        <TextButton data-part="fold" aria-expanded={!short} onClick={() => foldCard(!short)}>
          {short ? 'More' : 'Less'}
        </TextButton>
      </Tooltip>
      <CaseButton />
    </div>
  )
  const hasModel = !short && !idle

  return (
    <div
      className={cx('sim-card', short && 'sim-card--short', working && 'sim-card--working')}
      data-testid="simulate-card"
      data-state={card.state}
      data-form={short ? 'short' : 'whole'}
      aria-busy={working || undefined}
    >
      {head}
      {!idle && <WhatIfLine name={card.whatIf} id={whatIfId} canStep={canStep} />}

      <div className="sim-card-body">
        {problems}
        <div className="sim-card-verdict" data-part="verdict" data-tone={verdict.tone} style={{ borderInlineStartColor: TONE_COLORS[verdict.tone] }}>
          <p className="sim-card-say" role={first ? 'status' : undefined}>
            {first ? 'Working it out…' : verdict.say}
          </p>
          {verdict.more !== undefined && <p className="sim-card-more">{verdict.more}</p>}
          {card.changed !== null && <p className="sim-card-changed">{card.changed}</p>}
        </div>
        <LucksLine short={short} />

        {offers.length > 0 && (
          <div className="sim-card-buttons" data-part="offers">
            {offers.map((one) => (
              <Button key={one.action} size="sm" data-offer={one.action} shortcut={chords[one.action]} disabled={one.action === 'keepLoad' && whatIfId === null} onClick={() => offer(one.action, verdict, whatIfId)}>
                {one.label}
              </Button>
            ))}
          </div>
        )}
        {tries.length > 0 && (
          <div className="sim-card-buttons" data-part="tries">
            {tries.map((one) => (
              <TryButton key={one.id} one={one} />
            ))}
          </div>
        )}

        {lead.length > 0 && (
          <dl className="sim-card-rows" data-part="rows">
            {lead.map((row) => (
              <Row key={row.id} row={row} short={short} />
            ))}
          </dl>
        )}
        {/*
          Part 7 stands where the card folds: under the third row, in both forms, so that it is one and the same
          button whichever way it goes and keeps the keyboard when Enter folds or unfolds the card. Folded, it is
          the last line of the result.
        */}
        {foldButton}
        {rest.length > 0 && (
          <dl className="sim-card-rows" data-part="more">
            {rest.map((row) => (
              <Row key={row.id} row={row} short={false} />
            ))}
          </dl>
        )}

        {/* What failed is a finding's to say ("… ended at CI pipeline, failed."); what was dropped no finding says. */}
        {!short && findings.slice(0, MOST_FINDINGS).map((finding, at) => <FindingRow key={finding.id} finding={finding} fix={fixes[at] ?? null} />)}
        {!short && card.dropped !== null && (
          <p className="sim-card-dropped" data-part="dropped">
            {card.dropped}
          </p>
        )}
        {!short &&
          card.notes.filter((note) => !(counted && note === FEW_NOTE)).slice(0, MOST_NOTES).map((note) => (
            <p key={note} className="sim-card-note" data-part="note">
              {note}
            </p>
          ))}
      </div>

      {/*
        Under the result: the foot, the last line. Nothing is held in place on a stage too low for the card: the
        shell's surface scrolls, so the result is never behind the foot, and a number that takes the cursor is
        brought into view (`HereFields`).
      */}
      {foot}

      {hasModel && (
        <div className="sim-card-line sim-card-model" data-part="model">
          <span className="sim-card-grow">A model, not a forecast. {card.luck}.</span>
          <Tooltip content={again.title ?? RUN_AGAIN_TITLE} shortcut={again.chord}>
            <TextButton className="sim-card-luck" onClick={() => runOr('run.again', () => useRun.getState().rerun({ reseed: true }))}>
              {RUN_AGAIN_SHORT}
            </TextButton>
          </Tooltip>
        </div>
      )}
      {hasModel && <LuckStanding />}
    </div>
  )
}
