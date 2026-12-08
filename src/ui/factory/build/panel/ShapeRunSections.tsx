import { RotateCcw } from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { runCommand } from '../../../../commands/registry'
import { ownKeys, runSentence } from '../../../../factory/build'
import { formatShare } from '../../../../factory/words'
import type { ID } from '../../../../model/types'
import { chordOf, oneUndoStep } from '../../../inspector/bind'
import { Button, IconButton, Select, Slider, Switch } from '../../../kit'
import type { SelectOption, Side } from '../../../kit'
import { workLeaves } from '../../../../workMark/leaves'
import { MarkRow } from '../../../workMark/MarkRow'
import { backToUsual } from '../actions'
import { USUAL_FOR_ALL } from '../buildWords'
import { TeamRow } from '../../../teams/TeamRow'
import { AboutSection } from './AboutSection'
import { CountField, Fold, KindSelect, MIXED_WORD, MoneyField, OutcomesField, ShareField, SpanField, UsualRow } from './fields'
import {
  BASIC_FLOW_LINE,
  budgetLine,
  eachOutcomes,
  editEachOutcomes,
  editRow,
  hasBasicFlowSettings,
  innerName,
  putRowBack,
  rowId,
  sameValue,
  settledRows,
  takePart,
  useKeyboardStays,
  useShapeReading,
  WORDS,
} from './shapeRows'
import type { RowPlaces, ShapePart, ShapeReading, ShapeRow } from './shapeRows'
// The lists of a row say their words whole (`WORDS`): that rule is in the stylesheet the three sections share.
import './connectors.css'

/**
 * "In a run" for the selected shapes (docs/design/ai-factory-build.md, 3.4 and 7.5): the rows that matter for
 * that kind of shape, the rest behind "More", then "About it". The properties panel draws the section's title
 * and fold and mounts this afresh for every selection (`src/ui/factory/slots.ts`, `InspectorSections.Shape`).
 *
 * What the rows are and what an edit writes is `shapeRows.ts`; here each row gets the field of its kind. The
 * floating toolbar (`quick/ShapeQuick.tsx`) mounts the same fields a second time, through `ShapeControl`.
 */

/* ------------------------------------------------------------ the controls */

/** A row whose value is one of a few choices, in words. */
function ChoiceSelect({ row, label, side, onCommit }: { row: ShapeRow; label?: string; side?: Side; onCommit: (value: unknown) => void }) {
  const choices = row.field.options ?? []
  const options: Array<SelectOption> = choices.map((choice, index) => ({ value: String(index), label: choice.label }))
  const at = row.value === null ? -1 : choices.findIndex((choice) => sameValue(choice.value, row.value))
  return (
    <Select
      // In a row of the panel the words are read whole: "Sometimes much longer" takes a second line.
      className={WORDS}
      value={at < 0 ? null : String(at)}
      options={options}
      placeholder={row.value === null ? MIXED_WORD : 'Custom'}
      aria-label={label}
      side={side}
      onChange={(index) => {
        const choice = choices[Number(index)]
        if (choice && !sameValue(choice.value, row.value)) onCommit(choice.value)
      }}
    />
  )
}

export interface ShapeControlProps {
  row: ShapeRow
  reading: ShapeReading
  /** In the floating toolbar: a time is picked from a list, a count has "×" before it and no word after it. */
  quick?: boolean
  /**
   * The side of the selection the floating toolbar stands on (`InspectorSections.ShapeQuick`): a list this
   * control opens then opens on that side, away from the selected shape. Without it a list opens below.
   */
  opens?: 'above' | 'below'
}

/** The field of a row's kind, showing what the selected shapes say and writing what is entered to all of them. */
export function ShapeControl({ row, reading, quick = false, opens }: ShapeControlProps): ReactNode {
  const { field } = row
  const side: Side | undefined = opens === undefined ? undefined : opens === 'above' ? 'top' : 'bottom'
  const commit = (value: unknown) => editRow(row, value)
  // In the toolbar no row names the control, so the control names itself.
  const label = quick ? field.label : undefined
  const number = typeof row.value === 'number' ? row.value : null
  // A usual value typed again as it stands and entered becomes the person's own (the design, section 4).
  const unset = !row.allOwn
  switch (field.kind) {
    case 'span':
      return (
        <SpanField
          value={number}
          onCommit={commit}
          label={label}
          unset={unset}
          zero={field.zero}
          min={field.min}
          max={field.max}
          pick={quick}
          side={side}
          rate={row.key === 'every'}
          {...oneUndoStep}
        />
      )
    case 'count':
    case 'tokens':
      return (
        <CountField
          value={number}
          onCommit={commit}
          label={label}
          unset={unset}
          zero={field.zero}
          // "Mixed" has no word after it. The unit's place is kept, so the box is the same one when a number comes
          // (a count with no word after it, "Holds at most", has no such place at any value).
          unit={quick ? undefined : number === null && field.unit !== undefined ? '' : field.unit}
          prefix={quick && row.key === 'workers' ? '×' : undefined}
          min={field.min}
          max={field.max}
          // "20k" is how tokens are said. In a count of people or of runs "6m" was six minutes in the wrong row.
          letters={field.kind === 'tokens'}
          {...oneUndoStep}
        />
      )
    case 'share':
      // "Varies" behind "More" is the slider for a value that is none of its words.
      if (row.key === 'varies') {
        return (
          <Slider
            min={0}
            max={1}
            step={0.05}
            value={number ?? 0}
            format={number === null ? () => MIXED_WORD : (share) => formatShare(share)}
            onChange={commit}
            aria-label={label}
            {...oneUndoStep}
          />
        )
      }
      return (
        <ShareField
          value={number}
          onCommit={commit}
          label={label}
          unset={unset}
          // "Mixed" has no words after it, as for a count: "Mixed of visits" says nothing. The unit's place is kept.
          unit={quick ? undefined : number === null && field.unit !== undefined ? '' : field.unit}
          min={field.min}
          max={field.max}
          {...oneUndoStep}
        />
      )
    case 'money':
      return (
        <MoneyField
          value={number}
          onCommit={commit}
          label={label}
          unset={unset}
          zero={field.zero}
          // "Mixed" has no word after it, as for a count. The unit's place is kept.
          unit={quick ? undefined : number === null && field.unit !== undefined ? '' : field.unit}
          min={field.min}
          max={field.max}
          {...oneUndoStep}
        />
      )
    case 'choice':
      return <ChoiceSelect row={row} label={label} side={side} onCommit={commit} />
    case 'workKind':
      return (
        <KindSelect
          className={WORDS}
          value={typeof row.value === 'string' ? row.value : null}
          onCommit={commit}
          label={label}
          kinds={[...reading.graph.kinds.values()]}
          options={field.options}
          side={side}
        />
      )
    case 'outcomes':
      // Shapes that differ: a line for every way any of them can end, and an edit made on each one's own.
      return row.value === null ? (
        <OutcomesField outcomes={null} onChange={commit} ofEach={eachOutcomes(reading, row)} onEach={(edit) => editEachOutcomes(reading, row, edit)} />
      ) : (
        <OutcomesField outcomes={row.value as Record<string, number>} onChange={commit} />
      )
    case 'switch':
      // Shapes that differ: the word says so beside the switch, and a press turns it on for all of them.
      return row.value === null ? (
        <Switch checked={false} onChange={commit} label={MIXED_WORD} aria-label={`${field.label}: ${MIXED_WORD}`} />
      ) : (
        <Switch checked={row.value === true} onChange={commit} aria-label={label} />
      )
  }
}

/**
 * The row that has the keyboard, or whose list or menu is open (`rowId`): the one that stays the control it is
 * while a value is typed, stepped or chosen in it. Null when the keyboard is elsewhere.
 */
function rowInHand(): string | null {
  if (typeof document === 'undefined') return null
  const row =
    document.activeElement?.closest<HTMLElement>('[data-build-run] [data-build-row]') ??
    document.querySelector<HTMLElement>('[data-build-run] [data-build-row] [aria-expanded="true"]')?.closest<HTMLElement>('[data-build-row]')
  return row?.dataset.buildRow ?? null
}

function PanelRow({ row, reading }: { row: ShapeRow; reading: ShapeReading }) {
  return (
    <UsualRow
      label={row.field.label}
      row={rowId(row)}
      own={row.own}
      usual={row.usual}
      usualFor={row.usualFor}
      onUsual={() => putRowBack(reading, row)}
      hint={row.field.hint}
      className={row.field.kind === 'outcomes' ? 'bf-row--lines' : undefined}
    >
      <ShapeControl row={row} reading={reading} />
    </UsualRow>
  )
}

/** The diagram inside a shape as the sentence names it: by its name in quotes, or as "the diagram inside". */
function innerWords(reading: ShapeReading, part: ShapePart): string {
  const name = innerName(reading.doc, part.node).trim()
  return name ? `'${name}'` : 'the diagram inside'
}

export function ShapeRunSections({ nodeIds, only }: { nodeIds: readonly ID[]; only?: 'run' | 'about' }): ReactNode {
  const reading = useShapeReading(nodeIds)
  /**
   * Where each row was drawn last, for as long as this is mounted for the selection (the panel mounts it afresh
   * for every one): the row that has the keyboard stays the control it is while a value is typed, stepped or
   * chosen in it, and the slider of "Varies" stays once it is shown (`settledRows`).
   */
  const [places, setPlaces] = useState<RowPlaces | null>(null)
  const [section, pressed] = useKeyboardStays()
  if (reading.parts.length === 0) return null
  if (only === 'about') return <AboutSection nodeIds={nodeIds} bare />
  const { takers, lead, more, places: settled } = settledRows(reading, places, rowInHand())
  // Remembered for the next drawing: the same places come back for as long as no row has changed its part.
  if (settled !== places) setPlaces(settled)
  const several = reading.parts.length > 1
  // Over the run's rows: the one door to a team that needs no word is on the screen before any scrolling.
  const team = <TeamRow nodeIds={nodeIds} />

  if (takers.length === 0) {
    return (
      <>
        {team}
        <div ref={section} className="bf-says" data-build-run="" {...pressed}>
          <p>{several ? 'These take no part in a run.' : 'Takes no part in a run.'}</p>
          <Button size="sm" onClick={() => takePart(reading)}>
            {several ? 'Let them take part' : 'Let it take part'}
          </Button>
        </div>
        {only !== 'run' && <AboutSection nodeIds={nodeIds} />}
      </>
    )
  }

  const inner = takers.every((part) => part.kind === 'inner')
  const one = takers.length === 1 ? takers[0] : null
  // Why a shape that was never made a start starts work: said of one shape, over its own rows.
  const standsIn = one && !inner ? runSentence(one.station, reading.graph) : null
  const budget = budgetLine(reading, takers)
  const anyOwn = takers.some((part) => ownKeys(part.node).length > 0)
  const ids = takers.map((part) => part.node.id)
  // Said for one shape, of the shape itself: what was set in Basic and a run does not read (the specification's 2.10).
  const basic = reading.parts.length === 1 && hasBasicFlowSettings(reading.parts[0].node)
  return (
    <>
      {team}
      <div ref={section} className="bf-rows" data-build-run="" {...pressed}>
        {inner && (
          <div className="bf-says">
            <p>
              {one
                ? `Work goes inside: ${innerWords(reading, one)} runs in its place. Its own time, outcomes and cost are not used.`
                : 'Work goes inside: the diagram inside each runs in its place. Their own time, outcomes and cost are not used.'}
            </p>
          </div>
        )}
        {standsIn !== null && (
          <div className="bf-says" data-build-stands-in="">
            <p>{standsIn}</p>
          </div>
        )}
        {lead.map((row) => (
          <PanelRow key={rowId(row)} row={row} reading={reading} />
        ))}
        {inner && one && (
          <div className="bf-says">
            <Button size="sm" shortcut={chordOf('diagram.open')} onClick={() => runCommand('diagram.open')}>
              Open the diagram
            </Button>
          </div>
        )}
        {/* What leaves these shapes looks like (ui/workMark): under the rows set on every shape, which keep their places, and above "More". */}
        <MarkRow nodeIds={takers.flatMap((part) => (workLeaves(part.kind) ? part.node.id : []))} />
        {(more.length > 0 || budget !== null) && (
          <Fold id="shape-more" title="More">
            {more.map((row) => (
              <PanelRow key={rowId(row)} row={row} reading={reading} />
            ))}
            {budget !== null && <p className="bf-note">{budget}</p>}
          </Fold>
        )}
        {basic && (
          <p className="bf-note" data-build-basic="">
            {BASIC_FLOW_LINE}
          </p>
        )}
        <IconButton
          className="bf-all"
          size="sm"
          icon={<RotateCcw />}
          label={USUAL_FOR_ALL}
          tooltipSide="left"
          disabled={!anyOwn}
          onClick={() => backToUsual(ids, [])}
        />
      </div>
      {only !== 'run' && <AboutSection nodeIds={nodeIds} />}
    </>
  )
}
