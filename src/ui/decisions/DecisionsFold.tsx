import { Fragment } from 'react'
import type { ReactNode } from 'react'
import { decisionsOf, tagOf } from '../../model/decisions'
import type { Decision } from '../../model/decisions'
import { headLine } from '../../model/decisionsText'
import type { ID } from '../../model/types'
import '../../scene/decisions/tag.css'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { KeptSection } from '../inspector/KeptSection'
import { PART } from '../inspector/partNames'
import { Button, cx } from '../kit'
import { useDecisionsAbout } from './about'
import './decisions.css'
import { addDecisionAboutSelection, openDecisions } from './store'
import { ADD_TITLE, ALL_DECISIONS, foldTitle } from './words'

/** How many of the drawing's decisions the fold names with nothing selected. */
const WITH_NONE = 5

/**
 * The fold "Decisions" of the Design tab, closed at first: with a selection the decisions about it, with none
 * the drawing's first five and the way to all of them; at its foot the way to add one. In Basic it shows only
 * where the drawing has a decision: Basic stays as it is until then.
 *
 * WHERE IT STANDS among the run's sections, which the panel hands it as its children: ABOVE them ("In a run")
 * while what is selected has a decision, so that its head is in view in a window 720 px high; under them
 * otherwise, where "In a run" keeps the place it had. It is ONE fold that moves: it stays as it was left.
 */
export function DecisionsFold({ nodeIds, edgeIds, children }: { nodeIds: readonly ID[]; edgeIds: readonly ID[]; children: ReactNode }) {
  const basic = useUI((s) => s.appMode === 'basic')
  const drawingHasNone = useDoc((s) => decisionsOf(s.doc).length === 0)
  const selected = nodeIds.length + edgeIds.length > 0
  const records = useDecisionsAbout(nodeIds, edgeIds)
  const run = <Fragment key="run">{children}</Fragment>
  if (basic && drawingHasNone) return [run]
  const fold = (
    <KeptSection key="fold" fold="decisions" title={foldTitle(records.length)} defaultOpen={false}>
      <DecisionRows records={records} selected={selected} />
    </KeptSection>
  )
  return selected && records.length > 0 ? [fold, run] : [run, fold]
}

/**
 * The fold's body with no frame: a row for each decision (with nothing selected the first five and the way to
 * all of them), and the way to add one. `data-part` names it as a part of what a shape has (inspector/partNames.ts).
 */
export function DecisionRows({ records, selected }: { records: readonly Decision[]; selected: boolean }) {
  const doc = useDoc((s) => s.doc)
  const shown = selected ? records : records.slice(0, WITH_NONE)
  return (
    <div className="decisions-fold" data-decisions="fold" data-part={PART.decisions}>
      {shown.map((record) => {
        const says = headLine(doc, record)
        const tag = tagOf(record)
        return (
          <button key={record.id} type="button" className="decisions-fold__row" aria-label={says} onClick={() => openDecisions({ record: record.id })}>
            <span className={cx('decision-tag', `decision-tag--${record.state}`)}>{tag}</span>
            <span>{says.slice(tag.length + 1)}</span>
          </button>
        )
      })}
      {!selected && records.length > 0 && (
        <Button size="sm" variant="ghost" onClick={() => openDecisions()}>
          {ALL_DECISIONS}
        </Button>
      )}
      <Button size="sm" onClick={addDecisionAboutSelection}>
        {ADD_TITLE}
      </Button>
    </div>
  )
}
