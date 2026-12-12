import { Fragment } from 'react'
import { goingSelected } from '../../../../commands/selectedByGoing'
import { stageScope, useRun } from '../../../../factory'
import { LOOKS } from '../../../../factory/observe'
import type { Look, LookTable as LookTableData } from '../../../../factory/observe'
import type { ID } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { cx } from '../../../kit'
import { lookContext } from '../reading'
import { useObserve } from '../store'
import { nodeOnStage } from './facts'
import type { Fact } from './facts'

/** A value this short shares its line with the next fact (Cost and Tokens). */
const SHORT = 12

/**
 * Lines of a name and what there is to say of it. Cost and Tokens, one after the other and both short, share a
 * line, as the design draws them.
 */
export function Facts({ facts }: { facts: readonly Fact[] }) {
  if (facts.length === 0) return null
  const halves = new Set<number>()
  facts.forEach((fact, index) => {
    const next = facts[index + 1]
    if (fact.name === 'Cost' && next?.name === 'Tokens' && fact.value.length <= SHORT && next.value.length <= SHORT) halves.add(index).add(index + 1)
  })
  return (
    <dl className="observe-panel__facts">
      {facts.map((fact, index) => (
        <div key={`${fact.name}:${index}`} className={cx('observe-panel__fact', halves.has(index) && 'observe-panel__fact--half')}>
          <dt>{fact.name}</dt>
          <dd>{fact.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * A list that is about this moment, the playhead's ("Waiting on people now, Sat 12:00"), stands over the table,
 * as the design's 3.5 e draws it: who waits on whom now is read before the counts of the whole run. The look
 * says which of its lists that is (`lead`).
 */
function isNow(list: LookTableData['lists'][number]): boolean {
  return list.lead === true
}

function Lists({ lists }: { lists: LookTableData['lists'] }) {
  return lists.map((list, index) =>
    list.lines.length === 0 ? null : (
      <div key={`${list.title}:${index}`} className="observe-panel__block">
        <h4 className="observe-panel__subhead">{list.title}</h4>
        {list.lines.map((line, at) => (
          <p key={at}>{line}</p>
        ))}
      </div>
    ),
  )
}

/** The diagram on the stage as the run names it: its own, or the whole of a run of the open diagram alone. */
function scopeOnStage(): string {
  return useRun.getState().alone ? '' : stageScope()
}

function selectShape(nodeId: ID): void {
  useUI.getState().select({ nodeIds: [nodeId], edgeIds: [] })
  goingSelected(useUI.getState().selection)
}

/** A table a look gives, whatever of it is there: its sentence, its facts, its rows and its lists. */
function TableBody({ table }: { table: LookTableData }) {
  // Which shapes are on the stage changes with the diagram that is open.
  useDoc((s) => s.doc.openDiagramId ?? null)
  const nodes = useDoc.getState().doc.nodes
  const scope = scopeOnStage()
  const width = table.rows.reduce((most, row) => Math.max(most, row.cells.length), table.columns.length)

  return (
    <>
      {table.say.trim() !== '' && <p className="observe-panel__figures">{table.say}</p>}
      <Lists lists={table.lists.filter(isNow)} />
      <Facts facts={table.facts} />
      {table.rows.length > 0 && (
        <table className="observe-panel__table">
          {table.columns.length > 0 && (
            <thead>
              <tr>
                <th scope="col">
                  <span className="observe-panel__sr">Shape</span>
                </th>
                {table.columns.map((column, index) => (
                  <th key={index} scope="col">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {table.rows.map((row, index) => {
              const nodeId = row.station === null ? null : nodeOnStage(row.station, scope)
              const onStage = nodeId !== null && nodes[nodeId] !== undefined
              return (
                <Fragment key={`${row.station ?? ''}:${index}`}>
                  <tr>
                    <th scope="row" colSpan={row.cells.length === 0 ? width + 1 : 1} className={cx(row.cells.length === 0 && 'observe-panel__wide')}>
                      {onStage ? (
                        <button type="button" className="observe-panel__name" data-k-control="" onClick={() => selectShape(nodeId)}>
                          {row.name}
                        </button>
                      ) : (
                        row.name
                      )}
                    </th>
                    {row.cells.map((cell, at) => (
                      <td key={at}>{cell}</td>
                    ))}
                    {row.cells.length > 0 && row.cells.length < width && <td colSpan={width - row.cells.length} />}
                  </tr>
                  {row.note !== undefined && row.note !== '' && (
                    <tr>
                      <td colSpan={width + 1} className="observe-panel__note">
                        {row.note}
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      )}
      <Lists lists={table.lists.filter((list) => !isNow(list))} />
    </>
  )
}

function isEmpty(table: LookTableData): boolean {
  return table.say.trim() === '' && table.facts.length === 0 && table.rows.length === 0 && table.lists.every((list) => list.lines.length === 0)
}

/**
 * What a look says of the run in the tab's third section (docs/design/ai-factory-observe.md, 3.5 d and e): for
 * memory and context the stores with their reads and writes, for people who waits on whom. It stands under the
 * Summary and under the look's name while a look other than Everything is on; the table of Everything gave way
 * to the Summary (docs/design/ai-factory-spec.md, 11.4). What a look counts, it counts up to the playhead.
 */
export function LookTable({ look }: { look: Look }) {
  useObserve((s) => s.revision)
  // The Summary is of the whole piece of work; every other look is read again as the playhead is published.
  useRun((s) => (look === 'all' ? 0 : s.time))
  useRun((s) => s.followCase)
  const info = LOOKS[look]
  const context = lookContext()
  const table = context ? info.table(context) : null

  if (!table || isEmpty(table)) {
    return (
      <div className="observe-panel__block" data-testid="observe-look-empty">
        <p>{info.empty.title}</p>
        <p className="observe-panel__muted">{info.empty.hint}</p>
      </div>
    )
  }
  return (
    <div className="observe-panel__block" data-testid="observe-look-table" data-look={look}>
      <TableBody table={table} />
    </div>
  )
}
