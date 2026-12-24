import { useMemo } from 'react'
import { resolveEdgeFactory } from '../../model/factory'
import { meaningOf } from '../../model/lineMeaning'
import type { LineMeaning } from '../../model/lineMeaning'
import type { EdgeItem, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { Field, Switch } from '../kit'
import { setEdgeMeaning } from './edits'
import { meaningLabel, meaningSentence, NOTHING_TRAVELS } from './meaningWords'
import { common, isMixed } from './mixed'

interface MeaningRowProps {
  edges: EdgeItem[]
  ids: ID[]
  /** The word of the table this row lays and takes off. */
  word: LineMeaning
  /** Whether the interface is AI factory, where a connector is something in a run. */
  factory: boolean
}

/**
 * One row of a line's look: whether the selected connectors say `word` of their two shapes. Its switch lays the
 * word on all of them or takes it off, and is named by the row at all times. While every one says it, the hint
 * tells which way it reads, and where only some do, that they differ; the sentence is the switch's title too, so
 * it is told before the press as well.
 */
export function MeaningRow({ edges, ids, word, factory }: MeaningRowProps) {
  const doc = useDoc((s) => s.doc)
  const says = common(edges, (edge) => meaningOf(edge) === word)
  const all = says === true
  const relations = useMemo(
    () => factory && all && edges.every((edge) => resolveEdgeFactory(doc, edge).role === 'link'),
    [factory, all, doc, edges],
  )
  const reads = meaningSentence(word)
  const saidAll = relations ? `${reads} ${NOTHING_TRAVELS}` : reads
  return (
    <Field label={meaningLabel(word)} hint={all ? saidAll : isMixed(says) ? 'Mixed' : undefined}>
      <Switch checked={all} title={reads} onChange={(next) => setEdgeMeaning(ids, next ? word : undefined)} />
    </Field>
  )
}
