import { useId, useMemo, useState } from 'react'
import type { CSSProperties, UIEvent } from 'react'
import { NO_AMOUNT, shareSaid } from '../../commands/defs/sankeyWords'
import type { ID } from '../../model/types'
import { commitAmount } from '../../scene/overlay/amountField'
import { useDoc } from '../../store/docStore'
import { sankeyPickSays } from '../chrome/sankeyPicked'
import { cx } from '../kit/cx'
import { AmountCell } from './AmountCell'
import { linesMounted, MOUNTED_MOST, sheetOf } from './rows'
import type { BandLine, SheetSubject } from './rows'
import { amountHead, amountOf, AMOUNTS, rowName, SHARE_HEAD, SIDE } from './words'
import './sankeySheet.css'

/**
 * THE AMOUNTS OF A BAR OR OF A BAND OF A SANKEY, AS A SMALL SHEET: a row a band, its amount as a field, its share,
 * and under the rows the sums in the sentence that the status line says of a picked bar. The dialog of the
 * options alone draws it (the lists of parts say so).
 *
 * An amount is written by the field in place's own writer (`commitAmount`): one reader of what is typed, one
 * step of the store, one Undo. A text that is no amount stays in its cell over the field in place's sentence.
 * Of a long sheet only the lines near those in sight are mounted (`linesMounted`).
 */

/** What was typed into the cell of a band and is not kept. */
interface Typed {
  text: string
  refused: boolean
}

const NOTHING_TYPED: ReadonlyMap<ID, Typed> = new Map()

/** How many lines high the room is that stands in the place of lines that are not mounted (sankeySheet.css). */
const linesHigh = (lines: number) => ({ '--sankey-sheet-lines': lines }) as CSSProperties

/** The sums of a bar, in the sentence of the status line. */
function Sums({ bar }: { bar: ID }) {
  const says = useDoc((s) => sankeyPickSays(s.doc, { nodeIds: [bar], edgeIds: [] }, undefined))
  return says === null ? null : <p className="sankey-sheet__sums">{says}</p>
}

interface BandRowProps {
  line: BandLine
  /** A name of its own on the page, for what describes its field. */
  id: string
  typed: Typed | undefined
  onTyped: (band: ID, typed: Typed | undefined) => void
}

function BandRow({ line, id, typed, onTyped }: BandRowProps) {
  const name = rowName(line.names, line.back)
  const [shareId, refusalId] = [`${id}-share`, `${id}-refusal`]
  const refused = typed?.refused === true
  /** Writes what was typed as the amount; a text that is no amount stays, with its sentence. */
  const keep = (text: string): void => onTyped(line.band, commitAmount(line.band, text) === 'refused' ? { text, refused: true } : undefined)
  return (
    <>
      <tr className="sankey-sheet__line" data-band={line.band}>
        <th scope="row" className="sankey-sheet__name">
          {name}
        </th>
        <td>
          <AmountCell
            label={amountOf(name)}
            amount={String(line.value)}
            typed={typed?.text}
            refused={refused}
            describedBy={refused ? `${shareId} ${refusalId}` : shareId}
            onType={(text) => onTyped(line.band, { text, refused: false })}
            onKeep={keep}
            onGiveBack={() => onTyped(line.band, undefined)}
          />
        </td>
        <td id={shareId} className="sankey-sheet__share">
          {shareSaid(line.value, line.whole)}
        </td>
      </tr>
      {refused && (
        <tr className="sankey-sheet__refusal">
          <td id={refusalId} colSpan={3} role="alert">
            {NO_AMOUNT}
          </td>
        </tr>
      )}
    </>
  )
}

export function SankeySheet({ of, id }: SheetSubject) {
  const doc = useDoc((s) => s.doc)
  const { nodes, edges, sankeys } = doc
  const sheet = useMemo(() => sheetOf({ nodes, edges, sankeys }, { of, id }), [nodes, edges, sankeys, of, id])
  const [typed, setTyped] = useState(NOTHING_TYPED)
  /** The first line in sight of a long sheet, as its box is scrolled. */
  const [top, setTop] = useState(0)
  const rowId = useId()
  if (!sheet) return null

  const { lines } = sheet
  const long = lines.length > MOUNTED_MOST
  const { from, to } = linesMounted(lines.length, top)
  const onTyped = (band: ID, now: Typed | undefined): void =>
    setTyped((held) => {
      const next = new Map(held)
      if (now) next.set(band, now)
      else next.delete(band)
      return next
    })
  /** The box of a long sheet was scrolled: another line is the first in sight. */
  const onScroll = (e: UIEvent<HTMLDivElement>): void => {
    const box = e.currentTarget
    const line = box.querySelector('.sankey-sheet__line')?.getBoundingClientRect().height
    if (line) setTop(Math.floor(box.scrollTop / line))
  }

  return (
    <div className="sankey-sheet" data-testid="sankey-sheet">
      <div className={cx('sankey-sheet__box', long && 'sankey-sheet__box--long')} onScroll={long ? onScroll : undefined}>
        <table className="sankey-sheet__rows" aria-label={AMOUNTS}>
          <thead>
            <tr>
              <td />
              <th scope="col">{amountHead(sheet.unit)}</th>
              <th scope="col" className="sankey-sheet__share">
                {SHARE_HEAD}
              </th>
            </tr>
          </thead>
          <tbody>
            {from > 0 && (
              <tr className="sankey-sheet__room" style={linesHigh(from)} aria-hidden="true">
                <td colSpan={3} />
              </tr>
            )}
            {lines.slice(from, to).map((line, at) =>
              line.kind === 'head' ? (
                <tr key={line.key} className="sankey-sheet__line">
                  <th scope="rowgroup" colSpan={3} className="sankey-sheet__side">
                    {SIDE[line.side]}
                  </th>
                </tr>
              ) : (
                <BandRow key={line.key} line={line} id={`${rowId}-${from + at}`} typed={typed.get(line.band)} onTyped={onTyped} />
              ),
            )}
            {to < lines.length && (
              <tr className="sankey-sheet__room" style={linesHigh(lines.length - to)} aria-hidden="true">
                <td colSpan={3} />
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {sheet.sums.map((bar) => (
        <Sums key={bar} bar={bar} />
      ))}
    </div>
  )
}

/** The sheet as a part of what a shape has, and of what a connector has: of the one selected bar, of the one selected band. */
export const BarAmounts = ({ ids }: { ids: readonly ID[] }) => <SankeySheet of="bar" id={ids[0]} />
export const BandAmounts = ({ ids }: { ids: readonly ID[] }) => <SankeySheet of="band" id={ids[0]} />
