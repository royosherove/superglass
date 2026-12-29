import { Check, ChevronDown, ChevronRight, Ellipsis, Plus, X } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import type { KeyboardEvent } from 'react'
import { toast } from '../../../../commands/context'
import { factoryGraph, formatCount, openScenario, runNamed, useRun } from '../../../../factory'
import { fixesFor } from '../../../../factory/advice'
import type { Fix } from '../../../../factory/advice'
import { sayAfter } from '../../../../factory/bottleneck'
import { NO_WHAT_IF } from '../../../../factory/bottleneck/tried'
import { CANNOT_TELL } from '../../../../factory/bottleneck/text'
import { whatIfLines, whatIfsOf } from '../../../../factory/simulate'
import type { ArchDocument, ID } from '../../../../model/types'
import { FACTORY_LIMITS } from '../../../../model/validate'
import { useDoc } from '../../../../store/docStore'
import { graphAsDrawn } from '../../../lineCard/graphAsDrawn'
import { Button, cx, IconButton, isImeKey, MenuButton, Section, TextField, Tooltip } from '../../../kit'
import type { MenuItem } from '../../../kit'
import { useNameDraft } from '../../../nameDraft'
import { RestsOnUsual } from '../../quietDrawing/RestsOnUsual'
import { RUN_AGAIN } from '../../shellWords'
import { runOr, shellCommand, useShellCommand } from '../../useShellCommand'
import { whatIfActions } from '../../whatIfActions'
import { KEEP_WHAT_IF_ROW, WHAT_IF_SHOWN, WRITE_WHAT_IF_DOES, WRITE_WHAT_IF_ROW } from '../../whatIfWords'
import { KEEP_TITLE } from '../bottleneckWords'
import { EDIT_TITLE, JOIN_TITLE, NEW_PLAY_TITLE, NO_NUMBER, rowToEdit, TRY_IT_FIRST } from '../commands'
import {
  asDrawn,
  askWords,
  cannotKeep,
  context,
  cursorTo,
  handNow,
  joinPlay,
  keep,
  NO_LOAD_RUN,
  NOTHING_TO_TRY,
  NOTHING_TO_TRY_KEEPS_UP,
  plays,
  prove,
  putAside,
  takeBack,
  tryPlay,
  useSession,
  wasBeside,
} from '../session'
import { asideFor, useBottleneck } from '../store'
import { linesNow } from './lines'
import { BY_AGENT, EMPTY_WHAT_IF, pickerRows, PLAYBOOK_TITLE, stepNumber, tabOf } from './model'
import type { Heading, LookRow, Of, OtherRow, PlayRow, Result, Tab } from './model'
import { foldsFor, seenOffers, useTab } from './tabState'
import './panel.css'

/**
 * The side tab "Bottleneck" (ai-factory-toc.md, T3.4), top to bottom: "On top of:" (the scenario's own changes,
 * each with its ×), the playbook of the theory of constraints under its five headings, the scenario's other
 * what-ifs, what is worth a look in the run, and the foot. Everything it shows is worked out by `tabOf`
 * (./model.ts) from what the view's session reads once for the card, the tab and the commands; everything it
 * does is an action of the session (../session.ts) or of the shell's shared what-if actions. On screen an entry
 * of the playbook is "a thing to try".
 */

/** So many findings are listed before "Show all" (T3.4). One further down that carries the button of a thing to try stays in sight beside them. */
export const LOOKS_SHOWN = 6

/** A level in a word, for whoever cannot tell the dots apart by their colour. */
const LEVELS: Record<LookRow['level'], string> = { bad: 'Problem', warn: 'Warning', hint: 'Note' }

/**
 * The triangle beside a result, by the one rule of a gain: better, worse, or none where the line only moved. It
 * points the way the number went, as the mark beside "was" on the card does (10.3), in the tone for better or
 * worse; its name says which, so that colour and direction are never the only sign.
 */
function Triangle({ gain, went }: { gain: Result['gain']; went: Result['went'] }) {
  if (gain !== 'more' && gain !== 'less') return null
  const up = went !== null ? went === 'up' : gain === 'more'
  return (
    <span className="bn-tab__triangle" data-gain={gain} data-went={up ? 'up' : 'down'} role="img" aria-label={gain === 'more' ? 'better' : 'worse'}>
      {up ? '▲' : '▼'}
    </span>
  )
}

/** The first fix a finding brings, as Observe offers it: the first choice of advice's first fix, when it is a change and not a place to go. */
function fixOfFinding(row: LookRow, doc: ArchDocument): Fix | null {
  if (!row.advice) return null
  try {
    const first = fixesFor(row.advice.code, row.advice.at, doc, graphAsDrawn(factoryGraph()), row.advice.outcome)[0]
    const chosen = first?.choices?.[0] ?? first
    return chosen && !chosen.go ? chosen : null
  } catch {
    return null
  }
}

/** The id of "Prove it" in the playbook (T5.3, row 1): the one thing to try whose button makes trials, not a what-if of its own. */
const PROVE = 'prove'

/**
 * A row's button, and Enter on it: tries the thing (the session's `tryPlay`: a what-if alone on the stage, a
 * fix, an expectation, a question for the agent). "Prove it" carries no change of its own: its button is the
 * command that tries the trials (`bottleneck.prove`, the session's `prove`), as the palette's row is. A button on
 * the screen acts or says why (T7.3): where that command cannot run, the press says the command's own reason.
 */
function tryRow(row: Pick<PlayRow, 'play'>): void {
  if (row.play !== PROVE) {
    void tryPlay(row.play)
    return
  }
  const command = shellCommand('bottleneck.prove')
  if (command.registered && !command.enabled) {
    if (command.unavailable !== undefined) toast(`${command.unavailable}.`)
    return
  }
  runOr('bottleneck.prove', () => void prove())
}

/** Moves the keyboard between the rows of one list with the arrows (the kit's rule for a list). */
function arrows(event: KeyboardEvent<HTMLElement>): void {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  const list = event.currentTarget.closest('[data-bn-list]')
  if (!list) return
  const stops = [...list.querySelectorAll<HTMLElement>('[data-bn-stop]')]
  const at = stops.indexOf(event.currentTarget)
  const next = stops[at + (event.key === 'ArrowDown' ? 1 : -1)]
  if (!next) return
  event.preventDefault()
  next.focus()
}

/**
 * Esc gives the keyboard back to the stage (the kit's rule for a panel), as a click on the stage does: what has
 * it lets go of it, and the keys are the stage's again. A menu that is open takes its own Escape first.
 */
function backToStage(event: KeyboardEvent<HTMLElement>): void {
  if (event.key !== 'Escape' || event.defaultPrevented) return
  const active = document.activeElement
  if (!(active instanceof HTMLElement) || !event.currentTarget.contains(active)) return
  event.preventDefault()
  event.stopPropagation()
  active.blur()
}

function PlayRowView({ row, scenario }: { row: PlayRow; scenario: string }) {
  const tryIt = useShellCommand('bottleneck.try')
  const edit = useShellCommand('bottleneck.play.edit')
  const editing = useTab((s) => s.editing === row.key)
  const number = useRef<HTMLButtonElement>(null)
  const own = row.key === row.play

  // "Change the number this sets" puts the keyboard on the row's number.
  useEffect(() => {
    if (editing) number.current?.focus()
  }, [editing])

  const menu = (): MenuItem[] => [
    { id: 'join', label: JOIN_TITLE, disabled: !row.joins, onSelect: () => void joinPlay(row.play) },
    {
      id: 'edit',
      label: EDIT_TITLE,
      // The chord stands on the one row its press would go to (the command's own answer: the thing whose what-if
      // with a number is on the stage, else the row in hand), so that no other row shows a key that acts elsewhere.
      shortcut: rowToEdit() === row.key ? edit.chord : undefined,
      disabled: row.number === null || row.whatIf === null,
      // Greyed, it says why, in the command's own words.
      description: row.whatIf === null ? TRY_IT_FIRST : row.number === null ? NO_NUMBER : undefined,
      onSelect: () => {
        if (row.whatIf !== null) whatIfActions().putOnStage(row.whatIf)
        useTab.getState().edit(row.key)
      },
    },
    {
      id: 'aside',
      label: 'Not now',
      checked: row.aside,
      onSelect: () => (row.aside ? useBottleneck.getState().takeUp(scenario, row.play) : putAside(row.play)),
    },
  ]

  /** ↑ and ↓ on the number change the row's what-if, which is on the stage: the change joins it (10.6, rule 2). */
  const onNumberKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    // Enter or Esc ends the changing and the keyboard stays on the row; Esc after that is the tab's, back to the stage.
    if (event.key === 'Enter' || (event.key === 'Escape' && editing)) {
      event.preventDefault()
      event.stopPropagation()
      useTab.getState().edit(null)
      return
    }
    if ((event.key !== 'ArrowUp' && event.key !== 'ArrowDown') || row.number === null) return
    event.preventDefault()
    event.stopPropagation()
    const next = stepNumber(row.number, event.key === 'ArrowUp' ? 1 : -1)
    if (next === null) return
    if (row.whatIf !== null && useRun.getState().whatIf !== row.whatIf) whatIfActions().putOnStage(row.whatIf)
    whatIfActions().tryChanges([next])
  }

  return (
    <li className={cx('bn-tab__row', row.hand && 'is-hand', row.aside && 'is-aside')} data-play={row.play} data-key={row.key} data-testid="bottleneck-row" aria-current={row.hand ? 'true' : undefined}>
      <div className="bn-tab__row-head">
        {row.whatIf !== null && (
          <Tooltip content={row.staged ? 'This what-if is shown' : 'Show this what-if'}>
            <input
              type="radio"
              className="bn-tab__radio"
              name="bottleneck-on-stage"
              checked={row.staged}
              aria-label={`${row.name}: shown`}
              onChange={() => whatIfActions().putOnStage(row.whatIf)}
            />
          </Tooltip>
        )}
        <button
          type="button"
          className="bn-tab__name"
          data-bn-stop=""
          data-k-control=""
          onClick={() => (own ? cursorTo(row.play) : whatIfActions().putOnStage(row.whatIf))}
          onKeyDown={(event) => {
            arrows(event)
            // Enter on the row tries it (T5.4); a press only puts the cursor there.
            if (event.key === 'Enter' && own && row.button !== null) {
              event.preventDefault()
              tryRow(row)
            }
          }}
        >
          {row.name}
          {row.called !== null && <span className="bn-tab__called"> · {row.called}</span>}
        </button>
        {row.agent && <span className="bn-tab__agent">{BY_AGENT}</span>}
        {own && !row.hand && row.button !== null && row.short !== null && (
          <Button size="sm" aria-label={`${row.button}: ${row.name}`} onClick={() => tryRow(row)}>
            {row.short}
          </Button>
        )}
        {own && <MenuButton label={`More for ${row.name}`} icon={<Ellipsis size={14} />} items={menu} size="sm" align="end" />}
      </div>
      {(row.hand || row.result !== null || !own) && row.why !== '' && <p className="bn-tab__why">{row.why}</p>}
      {row.hand && row.usual && <p className="bn-tab__note">Read from usual numbers.</p>}
      {row.staged && dropsChange() && <StagedChanges row={row} />}
      {row.result !== null && (
        <p className="bn-tab__result" data-testid="bottleneck-result">
          {row.result.say} <Triangle gain={row.result.gain} went={row.result.went} />
        </p>
      )}
      {row.watch !== null && <p className="bn-tab__watch">{row.watch}</p>}
      {row.number !== null && row.whatIf !== null && (row.staged || editing) && (
        <p className="bn-tab__number">
          {row.number.label}{' '}
          <button
            type="button"
            ref={number}
            className="bn-tab__number-value"
            data-k-control=""
            aria-label={`${row.number.label}: ${formatCount(row.number.value)}. Up and down change it.`}
            onKeyDown={onNumberKey}
            onBlur={() => editing && useTab.getState().edit(null)}
          >
            {formatCount(row.number.value)}
          </button>
        </p>
      )}
      {row.hand && own && row.button !== null && (
        <div className="bn-tab__act">
          <Button size="sm" variant="primary" shortcut={tryIt.chord} onClick={() => tryRow(row)}>
            {row.button}
          </Button>
        </div>
      )}
    </li>
  )
}

/**
 * What the what-if of a thing to try holds while it is on the stage, a line a change in the words of their one
 * writer (`whatIfLines`), each with Simulate's own × where the shell brings the action (T3.4:
 * "the × beside each change of the what-if on the stage"), as under "Other what-ifs". After "Add to the
 * what-if on the stage" it holds more than the thing's own change, and each can be taken out where it stands.
 */
function StagedChanges({ row }: { row: PlayRow }) {
  const ctx = asDrawn(context())
  const whatIf = ctx ? whatIfsOf(ctx.scenario).find((one) => one.id === row.whatIf) : undefined
  if (!ctx || !whatIf || (whatIf.changes ?? []).length === 0) return null
  return (
    <ul className="bn-tab__changes" aria-label={`What ${row.called ?? row.name} changes`}>
      {whatIfLines(whatIf, ctx.graph).map((line, index) => (
        <li key={`${index} ${line}`} className="bn-tab__change">
          <span className="bn-tab__why">{line}</span>
          <IconButton icon={<X size={13} />} label={`Take out: ${line}`} size="sm" onClick={() => whatIfActions().dropWhatIfChange?.(whatIf.id, index)} />
        </li>
      ))}
    </ul>
  )
}

function HeadingView({ heading, scenario, staged }: { heading: Heading; scenario: string; staged: boolean }) {
  const misfits = useTab((s) => s.misfits[heading.of] === true)
  const keepIt = useShellCommand('bottleneck.keep')
  const id = `bottleneck-heading-${heading.of}`
  // "5 Look again" begins with where the bottleneck is now, and the way to keep what was tried and begin again (T5.3, T5.6).
  const where = heading.of === 5 && heading.open && staged ? whereNow() : null
  const whyNot = heading.of === 5 && staged ? cannotKeep() : undefined
  return (
    <li className={cx('bn-tab__heading', heading.open && 'is-open')} data-of={heading.of} data-testid="bottleneck-heading">
      <h4 className="bn-tab__heading-title">
        <button
          type="button"
          className="bn-tab__fold"
          data-k-control=""
          aria-expanded={heading.open}
          aria-controls={id}
          onClick={() => useTab.getState().setFold(scenario, heading.of, !heading.open)}
        >
          <span className="bn-tab__mark" aria-hidden="true">
            {heading.settled ? <Check size={13} /> : heading.open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </span>
          <span className="bn-tab__heading-name">
            {heading.of} {heading.name}
            {heading.settled && <span className="bn-tab__sr">, settled</span>}
          </span>
          {heading.note !== null && (!heading.open || heading.noteStays) && !(heading.of === 1 && heading.settled) && <span className="bn-tab__heading-note"> · {heading.note}</span>}
        </button>
      </h4>
      {heading.answer !== null && <p className="bn-tab__answer">{heading.answer}</p>}
      {/* "1 Find it", found and folded, keeps the way to try it in sight: "Prove it" (T3.2). */}
      {heading.of === 1 && heading.settled && !heading.open && heading.rows.some((row) => row.button !== null && row.key === row.play) && (
        <div className="bn-tab__found">
          {heading.rows
            .filter((row) => row.button !== null && row.key === row.play)
            .map((row) => (
              <Button key={row.key} size="sm" data-play={row.play} onClick={() => tryRow(row)}>
                {row.button}
              </Button>
            ))}
        </div>
      )}
      {heading.open && (
        <div id={id} className="bn-tab__heading-body">
          <p className="bn-tab__asks">{heading.asks}</p>
          {heading.of === 5 && staged && (
            <div className="bn-tab__again">
              {where !== null && where !== '' && <p className="bn-tab__why">{where}</p>}
              <Button size="sm" disabled={whyNot !== undefined} aria-describedby={whyNot !== undefined ? `${id}-why` : undefined} onClick={() => runOr('bottleneck.keep', () => void keep())}>
                {keepIt.title ?? KEEP_TITLE}
              </Button>
              {whyNot !== undefined && (
                <p id={`${id}-why`} className="bn-tab__note">
                  {whyNot}
                </p>
              )}
            </div>
          )}
          {heading.rows.length > 0 && (
            <ul className="bn-tab__rows" data-bn-list="">
              {heading.rows.map((row) => (
                <PlayRowView key={row.key} row={row} scenario={scenario} />
              ))}
            </ul>
          )}
          {heading.misfits.length > 0 && (
            <div className="bn-tab__misfits">
              <button type="button" className="bn-tab__more" data-k-control="" aria-expanded={misfits} onClick={() => useTab.getState().showMisfits(heading.of, !misfits)}>
                {formatCount(heading.misfits.length)} that {heading.misfits.length === 1 ? 'does' : 'do'} not fit here
                {misfits ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" />}
              </button>
              {misfits && (
                <ul className="bn-tab__misfit-list">
                  {heading.misfits.map((misfit) => (
                    <li key={misfit.play} className="bn-tab__misfit" data-play={misfit.play}>
                      <span className="bn-tab__misfit-name">{misfit.name}</span>
                      <span className="bn-tab__misfit-why">{misfit.not}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  )
}

/**
 * Where the bottleneck is now, against the run the what-if on the stage is compared with: the view's one sentence
 * for it (`sayAfter`), handed what the card hands it (the two counts of a line that moved: `linesNow`), so that
 * it is one sentence in both places (T6).
 */
function whereNow(): string | null {
  const ctx = asDrawn(context())
  const was = wasBeside()
  if (!ctx || !was || was.constraint === null) return null
  try {
    return sayAfter(ctx.constraint, was.constraint, ctx.run.totals, was.summary.totals, ctx.graph, linesNow(ctx))
  } catch {
    return null
  }
}

/** Whether the shell has the action that makes an empty what-if: there where the view that registered brings it, as Simulate does. */
function makesEmpty(): boolean {
  return typeof whatIfActions().newWhatIf === 'function'
}

/** Whether the shell has the action that takes one change out of a what-if: there where the view that registered brings it, as Simulate does. */
function dropsChange(): boolean {
  return typeof whatIfActions().dropWhatIfChange === 'function'
}

/**
 * "An empty what-if" (the picker's last row, T7.2; the "+" of "Other what-ifs", T3.4): the shell's shared action
 * makes a what-if with no change and puts it on the stage, one undo step; with 24 what-ifs in the scenario it
 * says the session's own sentence and makes nothing. The name of the one it made is then ready to type, in its
 * row of "Other what-ifs".
 */
function addEmptyWhatIf(): void {
  if (!makesEmpty()) return
  const before = new Set(whatIfsOf(openScenario()).map((whatIf) => whatIf.id))
  whatIfActions().newWhatIf?.()
  const made = whatIfsOf(openScenario()).find((whatIf) => !before.has(whatIf.id))
  if (made) useTab.getState().rename(made.id)
}

/** A what-if's name, being typed in its row. Enter, or leaving the field, takes what was typed; Escape leaves the name as it stands. */
function NameField({ row, onDone }: { row: OtherRow; onDone: (byKey: boolean) => void }) {
  const { input, value, onChange, typed } = useNameDraft(row.name)
  const finished = useRef(false)

  const finish = (keep: boolean, byKey: boolean) => {
    // Taking the focused field away can fire one more blur; the naming is over by then.
    if (finished.current) return
    finished.current = true
    // A name of nothing but spaces is not a name: the shared action leaves the old one.
    if (keep && typed !== null) whatIfActions().nameWhatIf?.(row.whatIf, typed)
    onDone(byKey)
  }

  return (
    <TextField
      ref={input}
      size="sm"
      className="bn-tab__rename"
      value={value}
      onChange={onChange}
      aria-label="Name of the what-if"
      maxLength={FACTORY_LIMITS.whatIfName}
      spellCheck={false}
      autoComplete="off"
      onBlur={() => finish(true, false)}
      onKeyDown={(event) => {
        // A key of an input method is its own: Enter accepts a candidate there, Escape takes one back.
        if (isImeKey(event.nativeEvent) || (event.key !== 'Enter' && event.key !== 'Escape')) return
        event.preventDefault()
        event.stopPropagation()
        finish(event.key === 'Enter', true)
      }}
    />
  )
}

/**
 * "Other what-ifs" (T3.4): the scenario's what-ifs that are no thing to try's, in Simulate's own radio list,
 * "No what-if" first, each with Simulate's menu for a row in its order: Rename, `WRITE_WHAT_IF_ROW`, Delete;
 * then Duplicate and `KEEP_WHAT_IF_ROW`. Every row is an action of the shell's that both views call.
 */
function OtherRows({ rows, staged }: { rows: readonly OtherRow[]; staged: boolean }) {
  const renaming = useTab((s) => s.renaming)
  const list = useRef<HTMLUListElement>(null)
  /** The row whose radio takes the keyboard once its name was typed with the keys. */
  const next = useRef<ID | null>(null)

  useEffect(() => {
    if (renaming !== null || next.current === null) return
    const id = next.current
    next.current = null
    const row = [...(list.current?.querySelectorAll<HTMLElement>('[data-what-if]') ?? [])].find((el) => el.dataset.whatIf === id)
    row?.querySelector<HTMLElement>('input[type="radio"]')?.focus()
  }, [renaming])

  // A what-if that is gone from the scenario while its name was to be typed (an undo, a delete elsewhere) ends
  // the typing. One the scenario has and the tab does not list yet is waited for: the tab reads the last whole
  // record, and the row of a what-if that was just made comes with the record of its run.
  const gone = renaming !== null && !whatIfsOf(openScenario()).some((whatIf) => whatIf.id === renaming)
  useEffect(() => {
    if (gone) useTab.getState().rename(null)
  }, [gone])

  const menuOf = (row: OtherRow) => (): MenuItem[] => {
    // An empty what-if has nothing to write into the drawing or the scenario: both rows say so, in the words of the one writer of a what-if's lines.
    const nothing = row.empty ? { disabled: true, description: row.lines[0]?.replace(/\.$/, '') } : {}
    const items: MenuItem[] = []
    if (typeof whatIfActions().nameWhatIf === 'function') items.push({ id: 'rename', label: 'Rename', onSelect: () => useTab.getState().rename(row.whatIf) })
    items.push({ id: 'adopt', label: WRITE_WHAT_IF_ROW, description: WRITE_WHAT_IF_DOES, ...nothing, onSelect: () => whatIfActions().adoptWhatIf(row.whatIf) })
    items.push({ id: 'delete', label: 'Delete', danger: true, onSelect: () => whatIfActions().dropWhatIf(row.whatIf) })
    items.push({ type: 'separator' })
    if (typeof whatIfActions().copyWhatIf === 'function') items.push({ id: 'duplicate', label: 'Duplicate', onSelect: () => whatIfActions().copyWhatIf?.(row.whatIf) })
    items.push({ id: 'keep', label: KEEP_WHAT_IF_ROW, ...nothing, onSelect: () => whatIfActions().keepWhatIf(row.whatIf) })
    return items
  }

  const endNaming = (id: ID, byKey: boolean) => {
    if (byKey) next.current = id
    useTab.getState().rename(null)
  }

  return (
    <ul className="bn-tab__others" ref={list} data-bn-list="" role="radiogroup" aria-label={`The ${WHAT_IF_SHOWN}`}>
      <li className="bn-tab__other">
        <label className="bn-tab__other-label">
          <input type="radio" className="bn-tab__radio" name="bottleneck-on-stage" data-bn-stop="" checked={!staged} onChange={() => runOr('bottleneck.none', () => whatIfActions().putOnStage(null))} onKeyDown={arrows} />
          <span className="bn-tab__other-name">{NO_WHAT_IF}</span>
        </label>
      </li>
      {rows.map((row) => (
        <li key={row.whatIf} className={cx('bn-tab__other', row.staged && 'is-staged')} data-what-if={row.whatIf} data-testid="bottleneck-other">
          <div className="bn-tab__row-head">
            {renaming === row.whatIf ? (
              <NameField row={row} onDone={(byKey) => endNaming(row.whatIf, byKey)} />
            ) : (
              <>
                <label className="bn-tab__other-label">
                  <input type="radio" className="bn-tab__radio" name="bottleneck-on-stage" data-bn-stop="" checked={row.staged} onChange={() => whatIfActions().putOnStage(row.whatIf)} onKeyDown={arrows} />
                  <span className="bn-tab__other-name">{row.name}</span>
                </label>
                {row.agent && <span className="bn-tab__agent">{BY_AGENT}</span>}
                <MenuButton label={`More for ${row.name}`} icon={<Ellipsis size={14} />} items={menuOf(row)} size="sm" align="end" />
              </>
            )}
          </div>
          {/* What the what-if on the stage holds, a line a change; each with Simulate's own × where the shell brings
              the action, so that a change can be taken out where it is listed (T3.4). */}
          {row.staged &&
            (row.empty || !dropsChange() ? (
              row.lines.map((line) => (
                <p key={line} className="bn-tab__why">
                  {line}
                </p>
              ))
            ) : (
              <ul className="bn-tab__changes" aria-label={`What ${row.name} changes`}>
                {row.lines.map((line, index) => (
                  <li key={`${index} ${line}`} className="bn-tab__change">
                    <span className="bn-tab__why">{line}</span>
                    <IconButton icon={<X size={13} />} label={`Take out: ${line}`} size="sm" onClick={() => whatIfActions().dropWhatIfChange?.(row.whatIf, index)} />
                  </li>
                ))}
              </ul>
            ))}
          {row.result !== null && (
            <p className="bn-tab__result">
              {row.result.say} <Triangle gain={row.result.gain} went={row.result.went} />
            </p>
          )}
        </li>
      ))}
    </ul>
  )
}

function LookRows({ rows, doc }: { rows: readonly LookRow[]; doc: ArchDocument }) {
  const all = useTab((s) => s.all)
  if (rows.length === 0) return <p className="bn-tab__note">Nothing stands out in this run.</p>
  // The first six; and, of the rest, the findings that carry the button of a thing to try: the chapter's five come
  // after the run's eight, and what they suggest is what this view is for (T12, check 12, with no press between).
  const shown = all ? rows : rows.filter((row, index) => index < LOOKS_SHOWN || (row.play !== null && row.play.button !== null))
  return (
    <>
      <ul className="bn-tab__looks" data-testid="bottleneck-findings">
        {shown.map((row) => {
          const fix = fixOfFinding(row, doc)
          const at = row.at
          return (
            <li key={row.id} className="bn-tab__look" data-level={row.level} data-code={row.code}>
              <span className="bn-tab__dot" data-level={row.level} aria-hidden="true" />
              <p className="bn-tab__look-say">
                <span className="bn-tab__sr">{LEVELS[row.level]}: </span>
                {row.say}
              </p>
              <div className="bn-tab__look-acts">
                {at !== null && (
                  <Button size="sm" variant="ghost" aria-label={`Show: ${row.say}`} onClick={() => void whatIfActions().selectStation(at)}>
                    Show
                  </Button>
                )}
                {fix !== null && at !== null && (
                  <Button size="sm" onClick={() => whatIfActions().applyFix(fix, at)}>
                    {fix.label}
                  </Button>
                )}
                {row.play !== null && row.play.button !== null && (
                  <Button size="sm" data-play={row.play.play} onClick={() => tryRow(row.play!)}>
                    {row.play.button}
                  </Button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {(all ? rows.length > LOOKS_SHOWN : shown.length < rows.length) && (
        <div className="bn-tab__more-row">
          <Button size="sm" variant="ghost" onClick={() => useTab.getState().showAll(!all)}>
            {all ? 'Show fewer' : `Show all ${formatCount(rows.length)}`}
          </Button>
        </div>
      )}
    </>
  )
}

function Foot({ cannot }: { cannot: readonly string[] }) {
  const open = useTab((s) => s.cannot)
  const seed = useRun((s) => s.run?.seed)
  const again = useShellCommand('run.again')
  return (
    <footer className="bn-tab__foot">
      {cannot.length > 0 && (
        <div className="bn-tab__cannot">
          <button type="button" className="bn-tab__more" data-k-control="" aria-expanded={open} onClick={() => useTab.getState().showCannot(!open)}>
            {CANNOT_TELL}
            {open ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" />}
          </button>
          {open && (
            <ul className="bn-tab__cannot-list" data-testid="bottleneck-cannot">
              {cannot.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="bn-tab__luck">
        <span>A model, not a forecast.</span> <span>{runNamed(seed ?? openScenario().clock.seed)}.</span>{' '}
        <Button size="sm" variant="ghost" shortcut={again.chord} disabled={!again.enabled} onClick={() => runOr('run.again', () => useRun.getState().rerun({ reseed: true }))}>
          {RUN_AGAIN}
        </Button>
      </p>
    </footer>
  )
}

/**
 * The picker "Choose something to try…" (T7.2): every one by its heading, one that does not fit greyed with its reason;
 * last, "An empty what-if", where the shell has the action that makes one.
 */
function pickerItems(tab: Tab): MenuItem[] {
  const items: MenuItem[] = []
  let heading: Of | null = null
  for (const row of pickerRows(tab)) {
    if (row.of !== heading) {
      if (items.length > 0) items.push({ type: 'separator' })
      heading = row.of
    }
    items.push({
      id: row.play,
      label: row.name,
      note: `${row.of} ${row.heading}`,
      description: row.not ?? undefined,
      disabled: row.not !== null,
      checked: row.play === tab.hand ? true : undefined,
      onSelect: () => cursorTo(row.play),
    })
  }
  if (makesEmpty()) {
    if (items.length > 0) items.push({ type: 'separator', pin: true })
    items.push({ id: 'empty', label: EMPTY_WHAT_IF, onSelect: addEmptyWhatIf })
  }
  return items
}

export function BottleneckPanel() {
  const doc = useDoc((s) => s.doc)
  // Everything the session reads (the run, its bottleneck, the trail, the what-if on the stage, the scenario in
  // hand, the view's store): the tab is drawn again when any of it changes, with the card.
  useSession()
  const asideAll = useBottleneck((s) => s.aside)
  const asked = useBottleneck((s) => s.asked)
  const foldsAll = useTab((s) => s.folds)
  const picker = useTab((s) => s.picker)
  const newOne = useShellCommand('bottleneck.play.new')
  const root = useRef<HTMLDivElement>(null)
  const answered = useRef({ asked: asked?.tick ?? 0, picker })

  const scenario = openScenario()
  const ctx = asDrawn(context())
  const rows = plays()
  const hand = handNow()
  const aside = asideFor({ aside: asideAll }, scenario.id)
  const folds = foldsFor({ folds: foldsAll }, scenario.id)
  // What an idea's button says now: "Put this question in the chat", or "Copy the question" with nobody signed in (the session's one answer, as on the card).
  const ask = askWords()
  const tab = useMemo(() => {
    if (!ctx) return null
    try {
      return tabOf(ctx, rows, { of: hand.of, hand: hand.play?.id ?? null, aside, folds, seen: seenOffers(ctx.scenario.id, rows, ctx.whatIf?.id ?? null), ask })
    } catch {
      // Not worked out: the tab says there is nothing to read, and the rest of the screen stands.
      return null
    }
  }, [ctx, rows, hand.of, hand.play, aside, folds, ask])

  // The card (a click on one of its five numbers) and the commands "Go to 1 Find it" … ask for a heading: it unfolds and comes into view.
  useEffect(() => {
    if (!asked || asked.tick === answered.current.asked) return
    answered.current.asked = asked.tick
    useTab.getState().setFold(scenario.id, asked.of, true)
    const el = root.current?.querySelector<HTMLElement>(`[data-of="${asked.of}"] .bn-tab__fold`)
    el?.scrollIntoView?.({ block: 'nearest' })
    el?.focus()
  }, [asked, scenario.id])

  // "Choose something to try…" (Shift+6) opens the picker, which stands at the head of the playbook.
  useEffect(() => {
    if (picker === answered.current.picker) return
    answered.current.picker = picker
    root.current?.querySelector<HTMLElement>('.bn-tab__picker button, button.bn-tab__picker')?.click()
  }, [picker])

  if (!ctx || !tab) {
    return (
      <div className="bn-tab" ref={root} data-testid="bottleneck-panel" onKeyDown={backToStage}>
        <Section title={PLAYBOOK_TITLE} level={2}>
          <p className="bn-tab__note">{NO_LOAD_RUN}</p>
        </Section>
      </div>
    )
  }

  const staged = ctx.whatIf !== null
  return (
    <div className="bn-tab" ref={root} data-testid="bottleneck-panel" onKeyDown={backToStage}>
      {tab.onTopOf.length > 0 && (
        <Section title="On top of:" level={2} className="bn-tab__ground">
          <ul className="bn-tab__ground-list" data-testid="bottleneck-ground">
            {tab.onTopOf.map((line, at) => (
              <li key={`${line.index} ${line.say}`} className="bn-tab__ground-line">
                <span>{line.say}</span>
                <IconButton
                  icon={<X size={13} />}
                  label={`Take back: ${line.say}`}
                  size="sm"
                  onClick={() => (at === tab.onTopOf.length - 1 ? void takeBack() : whatIfActions().dropOwnChange(line.index))}
                />
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section
        title={PLAYBOOK_TITLE}
        level={2}
        className="bn-tab__playbook"
        actions={<MenuButton label={newOne.title ?? NEW_PLAY_TITLE} icon={<Plus size={14} />} items={() => pickerItems(tab)} shortcut={newOne.chord} size="sm" align="end" className="bn-tab__picker" startAtChecked />}
      >
        <RestsOnUsual run={ctx.run} className="bn-tab__note" />
        {tab.nothing !== null && <p className="bn-tab__note">{tab.nothing === 'keepsUp' ? NOTHING_TO_TRY_KEEPS_UP : NOTHING_TO_TRY}</p>}
        <ol className="bn-tab__five" data-testid="bottleneck-five">
          {tab.headings.map((heading) => (
            <HeadingView key={heading.of} heading={heading} scenario={scenario.id} staged={staged} />
          ))}
        </ol>
      </Section>
      <Section
        title="Other what-ifs"
        level={2}
        className="bn-tab__section"
        actions={
          <>
            <span className="bn-tab__count">{formatCount(tab.others.length)}</span>
            {makesEmpty() && <IconButton icon={<Plus size={14} />} label={EMPTY_WHAT_IF} size="sm" className="bn-tab__plus" onClick={addEmptyWhatIf} />}
          </>
        }
      >
        <OtherRows rows={tab.others} staged={staged} />
      </Section>
      <Section title="Worth a look" level={2} className="bn-tab__section" actions={<span className="bn-tab__count">{formatCount(tab.look.length)}</span>}>
        <LookRows rows={tab.look} doc={doc} />
      </Section>
      <Foot cannot={tab.cannot} />
    </div>
  )
}
