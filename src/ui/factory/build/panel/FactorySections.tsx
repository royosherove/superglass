import { Plus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { getCommand, runCommand } from '../../../../commands/registry'
import { factoryGraph, stageScope } from '../../../../factory'
import { countFindings } from '../../../../factory/advice'
import type { FactoryGraph } from '../../../../factory/engine/types'
import { PALETTE } from '../../../../model/defaults'
import { DEFAULT_FACTORY_DOC, factoryOf } from '../../../../model/factory'
import { onlyExplains } from '../../../../model/saysNoWork'
import type { WorkKind, WorkKindId } from '../../../../model/types'
import { FACTORY_LIMITS, LIMITS } from '../../../../model/validate'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { chordOf, oneUndoStep } from '../../../inspector/bind'
import { endGesture, patchSettings } from '../../../inspector/edits'
import { Button, ColorField, IconButton, NumberField, Select, Switch, TextField, Tooltip } from '../../../kit'
import { showFindings } from '../actions'
import { useFindings } from '../store'
import { addKind, findingsWords, keepersWords, kindsWords, officeWith, ONLY_EXPLAINS, ONLY_EXPLAINS_MEANS, removeKind, renameKind, TAKES_PART_TIP, takesPartWords } from './factoryRows'
import type { Office } from './factoryRows'
import { UsualRow } from './fields'
import { glyphOptions } from './glyphOptions'
import { useKeyboardStays } from './shapeRows'
import './connectors.css'

/**
 * "Factory": what is said of the factory as a whole, shown first in the Design tab when nothing is selected
 * (docs/design/ai-factory-build.md, 3.4): the office hours, the document's own kinds of work, what takes part,
 * whether the drawing only explains, and the way to what there is to fix. The panel draws the section's title (`src/ui/factory/slots.ts`,
 * `InspectorSections.Diagram`). Every edit is one undo step.
 */

/* ------------------------------------------------------------ office hours */

function OfficeRows({ office, graph }: { office: Office; graph: FactoryGraph }) {
  const usual = DEFAULT_FACTORY_DOC.office
  const set = (next: Office) => useDoc.getState().updateFactory({ office: next })
  return (
    <>
      <UsualRow
        label="Office hours"
        row="office"
        own={office.from !== usual.from || office.to !== usual.to}
        usual={`${usual.from} to ${usual.to}`}
        onUsual={() => set({ ...office, from: usual.from, to: usual.to })}
      >
        <span className="bc-hours">
          <NumberField
            aria-label="Office hours start at this hour of the day"
            value={office.from}
            min={0}
            max={23}
            step={1}
            precision={2}
            onChange={(from) => set(officeWith(office, { from }))}
            {...oneUndoStep}
          />
          <span className="bc-unit">to</span>
          <NumberField
            aria-label="Office hours end at this hour of the day"
            value={office.to}
            min={1}
            max={24}
            step={1}
            precision={2}
            onChange={(to) => set(officeWith(office, { to }))}
            {...oneUndoStep}
          />
        </span>
      </UsualRow>
      <UsualRow
        label="Weekends too"
        className="bc-row--switch"
        own={office.weekends !== usual.weekends}
        usual="off"
        onUsual={() => set({ ...office, weekends: usual.weekends })}
      >
        <Switch checked={office.weekends} aria-label="Weekends too" onChange={(weekends) => set({ ...office, weekends })} />
      </UsualRow>
      <p className="bc-note">{keepersWords(graph)}</p>
    </>
  )
}

/* ----------------------------------------------------------- kinds of work */

/** The name of a kind: typed as a draft, handed over on Enter or when the field is left. A kind is never nameless. */
function KindName({ kind, open, onOpened }: { kind: WorkKind; open: boolean; onOpened: () => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const box = useRef<HTMLInputElement>(null)
  // A kind that was just added has its name open for typing.
  useEffect(() => {
    if (!open) return
    box.current?.focus()
    box.current?.select()
    onOpened()
  }, [open, onOpened])
  // Enter, or leaving the field after its text changed. A name that is nothing puts the old one back; a name
  // another kind has gets a number after it, so that no two kinds read the same in a list.
  const hand = (text: string) => {
    setDraft(null)
    renameKind(kind, text)
  }
  return (
    <TextField
      ref={box}
      value={draft ?? kind.name}
      aria-label={`Name of the kind ${kind.name}`}
      maxLength={LIMITS.name}
      autoComplete="off"
      spellCheck={false}
      onChange={setDraft}
      onCommit={hand}
      onBlur={() => setDraft(null)}
    />
  )
}

function KindRow({ kind, open, onOpened }: { kind: WorkKind; open: boolean; onOpened: () => void }) {
  const set = (change: Partial<WorkKind>) => useDoc.getState().setWorkKind({ ...kind, ...change })
  return (
    <div className="bc-kind" role="group" aria-label={`The kind ${kind.name}`}>
      <ColorField
        label={`Colour of ${kind.name}`}
        value={kind.color}
        swatches={PALETTE}
        onChange={(color) => set({ color })}
        {...oneUndoStep}
      />
      <KindName kind={kind} open={open} onOpened={onOpened} />
      <Select
        aria-label={`Glyph of ${kind.name}`}
        value={kind.glyph}
        options={glyphOptions(kind)}
        onChange={(glyph) => set({ glyph })}
      />
      <IconButton size="sm" icon={<X />} label={`Remove ${kind.name}`} tooltipSide="left" onClick={() => removeKind(kind)} />
    </div>
  )
}

function KindRows({ own }: { own: readonly WorkKind[] }) {
  /** The kind that was just added: its name is open for typing. */
  const [fresh, setFresh] = useState<WorkKindId | null>(null)
  const [opened] = useState(() => () => setFresh(null))
  const full = own.length >= FACTORY_LIMITS.kinds
  return (
    <div className="bc-kinds" data-build-row="kinds" role="group" aria-label="Kinds of work">
      <div className="bc-kinds__head">
        <span className="bc-kinds__title">Kinds of work</span>
        <span className="bc-kinds__count">{kindsWords(own.length)}</span>
      </div>
      {own.map((kind) => (
        <KindRow key={kind.id} kind={kind} open={fresh === kind.id} onOpened={opened} />
      ))}
      <Button className="bc-kinds__add" size="sm" icon={<Plus />} disabled={full} onClick={() => setFresh(addKind())}>
        Add a kind
      </Button>
      {full && <p className="bc-note">A diagram holds {FACTORY_LIMITS.kinds} kinds of its own at most.</p>}
    </div>
  )
}

/* ----------------------------------------------------------- only explains */

/** The setting by which a drawing says that nobody runs it: what it holds is then no reason to list what is to fix about a run. */
function OnlyExplainsRow({ on }: { on: boolean }) {
  return (
    <UsualRow label={ONLY_EXPLAINS} row="explains" className="bc-row--switch" own={on} usual="off" onUsual={() => patchSettings({ explains: undefined })} hint={on ? ONLY_EXPLAINS_MEANS : undefined}>
      <Tooltip content={ONLY_EXPLAINS_MEANS}>
        <Switch checked={on} aria-label={ONLY_EXPLAINS} onChange={(explains) => patchSettings({ explains: explains ? true : undefined })} />
      </Tooltip>
    </UsualRow>
  )
}

/* ------------------------------------------------------- check the factory */

/** Shows what there is to fix: the command when the view has registered it, the action itself until then. */
function check(): void {
  if (getCommand('build.findings')) runCommand('build.findings')
  else showFindings()
}

/* ----------------------------------------------------------------- the rows */

export function FactorySections(): ReactNode {
  const doc = useDoc((s) => s.doc)
  const found = countFindings(useFindings())
  // A number field of the hours may be let go of by the panel going away: its undo step is closed then.
  useEffect(() => endGesture, [])
  // A kind that is removed takes its × with it: the keyboard goes to the next kind's, or to "Add a kind".
  const [section, pressed] = useKeyboardStays()
  const factory = factoryOf(doc)
  const graph = factoryGraph()
  const takesPart = takesPartWords(graph, stageScope())
  return (
    <div ref={section} className="bc-rows" data-build-run="" {...pressed}>
      <OfficeRows office={factory.office} graph={graph} />
      <KindRows own={factory.kinds} />
      {takesPart === null ? (
        <p className="bc-note">No shape takes part in a run yet.</p>
      ) : (
        <Tooltip content={TAKES_PART_TIP}>
          <Button className="bc-takes" variant="ghost" onClick={() => useUI.getState().setLens('by')}>
            {takesPart}
          </Button>
        </Tooltip>
      )}
      <OnlyExplainsRow on={onlyExplains(doc)} />
      <div className="bc-check">
        <Button shortcut={chordOf('build.findings')} onClick={check}>
          Check the factory
        </Button>
        <span className="bc-note">{findingsWords(found)}</span>
      </div>
    </div>
  )
}
