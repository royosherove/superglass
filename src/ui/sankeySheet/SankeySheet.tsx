import { useId, useMemo, useState } from 'react'
import { NO_AMOUNT, sendsOnSaid, shareSaid } from '../../commands/defs/sankeyWords'
import { oneLine } from '../../model/line'
import { amountSaid, isSankeyUnit, SANKEY_LIMITS } from '../../model/sankey'
import type { ID } from '../../model/types'
import { commitAmount } from '../../scene/overlay/amountField'
import { useDoc } from '../../store/docStore'
import { sankeyPickSays } from '../chrome/sankeyPicked'
import { Segmented } from '../kit/Segmented'
import { SheetRows } from '../kit/SheetRows'
import type { SheetLineTold } from '../kit/SheetRows'
import { TextField } from '../kit/TextField'
import { sheetOf } from './rows'
import type { BandLine, Reach, SheetLine, SheetSubject } from './rows'
import { SankeyRawView } from './SankeyRawView'
import { SHOW_AS, SHOWN_AS } from './sankeyRawWords'
import { SheetCell } from './SheetCell'
import { amountHead, amountOf, AMOUNTS, barNamed, FIND, ONE, REACH, rowName, rowUnder, SHARE_HEAD, showing, SIDE, UNIT, unitTooLong, WHOLE } from './words'
import './sankeySheet.css'

/**
 * THE AMOUNTS OF A SANKEY AS A SMALL SHEET: a row a band, its amount as a field, its share, and under the rows
 * the sums in the sentence that the status line says. A switch says how far it reaches: the bar or the band
 * that the options are about, or the whole Sankey, every band under the bar that it leaves, with the unit of
 * the Sankey as a field. Several bars of one Sankey have the whole sheet alone. The whole Sankey has a second
 * switch: its rows, or all of it as one table of text (./SankeyRawView.tsx). The dialog of the options alone
 * draws it (the lists of parts say so).
 *
 * An amount is written by the field in place's own writer (`commitAmount`): one reader of what is typed, one
 * step of the store, one Undo. A text that is no amount stays in its cell over the field in place's sentence.
 * Of a long sheet only the lines near those in sight are mounted (`SheetRows`).
 */

/** What was typed into a field and is not kept. */
interface Typed {
  text: string
  refused: boolean
}

const NOTHING_TYPED: ReadonlyMap<ID, Typed> = new Map()

/** How many columns the sheet has: the name, the amount, the share. */
const COLUMNS = 3

/** The lines that have a field: the row of a band, with its amount. */
const hasAmount = (line: SheetLine): boolean => line.kind === 'band'

/** The sums of a bar, or of all the bars of a Sankey together, in the sentence of the status line. */
function Sums({ bars }: { bars: readonly ID[] }) {
  const says = useDoc((s) => sankeyPickSays(s.doc, { nodeIds: bars, edgeIds: [] }, undefined))
  return says === null ? null : <p className="sankey-sheet__sums">{says}</p>
}

/** What the Sankey counts, as a field: kept by Enter and on leaving in one step of the store; emptied, the amounts are plain numbers. */
function UnitField({ sankey, unit }: { sankey: ID; unit: string | undefined }) {
  const [typed, setTyped] = useState<Typed>()
  const refusalId = useId()
  const refused = typed?.refused === true
  const keep = (text: string): boolean => {
    const said = oneLine(text)
    const kept = said === '' || isSankeyUnit(said)
    if (kept) useDoc.getState().setSankeyUnit(sankey, said === '' ? null : said)
    setTyped(kept ? undefined : { text, refused: true })
    return kept
  }
  return (
    <>
      <label className="sankey-sheet__unit">
        {UNIT}
        <SheetCell
          className="sankey-sheet__unit-field"
          label={UNIT}
          held={unit ?? ''}
          typed={typed?.text}
          refused={refused}
          describedBy={refused ? refusalId : undefined}
          onType={(text) => setTyped({ text, refused: false })}
          onKeep={keep}
          onGiveBack={() => setTyped(undefined)}
        />
      </label>
      {refused && (
        <p id={refusalId} className="sankey-sheet__unit-refusal" role="alert">
          {unitTooLong(SANKEY_LIMITS.unit)}
        </p>
      )}
    </>
  )
}

interface BandRowProps {
  line: BandLine
  /** The row stands under the head of the bar that its band leaves: it shows the bar that the band reaches. */
  under: boolean
  /** A name of its own on the page, for what describes its field. */
  id: string
  /** What the rows tell of the line: the place of its row, and of its field the walk and the stop of Tab. */
  told: SheetLineTold
  typed: Typed | undefined
  onTyped: (band: ID, typed: Typed | undefined) => void
}

function BandRow({ line, under, id, told, typed, onTyped }: BandRowProps) {
  const name = rowName(line.names, line.back)
  const [shareId, refusalId] = [`${id}-share`, `${id}-refusal`]
  const refused = typed?.refused === true
  /** Writes what was typed as the amount; a text that is no amount stays, with its sentence. */
  const keep = (text: string): boolean => {
    const kept = commitAmount(line.band, text) !== 'refused'
    onTyped(line.band, kept ? undefined : { text, refused: true })
    return kept
  }
  return (
    <>
      <tr className="sankey-sheet__line" data-band={line.band} aria-rowindex={told.row}>
        <th scope="row" className="sankey-sheet__name">
          {under ? rowUnder(line.names[line.names.length - 1], line.back) : name}
        </th>
        <td>
          <SheetCell
            className="sankey-sheet__amount"
            label={amountOf(name)}
            held={String(line.value)}
            typed={typed?.text}
            refused={refused}
            describedBy={refused ? `${shareId} ${refusalId}` : shareId}
            inRows={told.field}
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
        <tr className="sankey-sheet__refusal" aria-rowindex={told.row}>
          <td id={refusalId} colSpan={COLUMNS} role="alert">
            {NO_AMOUNT}
          </td>
        </tr>
      )}
    </>
  )
}

interface SankeySheetProps extends SheetSubject {
  /** Several bars of the Sankey are what the options are about: the sheet is of the whole Sankey and has no switch. */
  whole?: boolean
}

export function SankeySheet({ of, id, whole = false }: SankeySheetProps) {
  const doc = useDoc((s) => s.doc)
  const { nodes, edges, sankeys } = doc
  const [chosen, setChosen] = useState<Reach>('one')
  const reach = whole ? 'whole' : chosen
  /** The whole Sankey is shown as its rows, or as one table of text. */
  const [shownAs, setShownAs] = useState<keyof typeof SHOWN_AS>('rows')
  const raw = reach === 'whole' && shownAs === 'raw'
  /** The letters that a bar is looked for by. */
  const [find, setFind] = useState('')
  const sheet = useMemo(() => sheetOf({ nodes, edges, sankeys }, { of, id }, { reach, find }), [nodes, edges, sankeys, of, id, reach, find])
  const [typed, setTyped] = useState(NOTHING_TYPED)
  const rowId = useId()
  if (!sheet) return null

  const { unit } = sheet
  const onTyped = (band: ID, now: Typed | undefined): void =>
    setTyped((held) => {
      const next = new Map(held)
      if (now) next.set(band, now)
      else next.delete(band)
      return next
    })
  const head = (
    <>
      <td />
      <th scope="col">{amountHead(unit)}</th>
      <th scope="col" className="sankey-sheet__share">
        {SHARE_HEAD}
      </th>
    </>
  )
  const drawn = (line: SheetLine, at: number, told: SheetLineTold) => {
    const key = `${line.kind} ${line.key}`
    if (line.kind === 'band') return <BandRow key={key} line={line} under={reach === 'whole'} id={`${rowId}-${at}`} told={told} typed={typed.get(line.band)} onTyped={onTyped} />
    if (line.kind === 'head') {
      return (
        <tr key={key} className="sankey-sheet__line" aria-rowindex={told.row}>
          <th scope="rowgroup" colSpan={COLUMNS} className="sankey-sheet__side">
            {SIDE[line.side]}
          </th>
        </tr>
      )
    }
    return (
      <tr key={key} className="sankey-sheet__line" data-bar={line.bar} aria-rowindex={told.row}>
        <th scope="rowgroup" className="sankey-sheet__bar">
          {barNamed(line.name)}
        </th>
        <td colSpan={COLUMNS - 1} className="sankey-sheet__sends">
          {sendsOnSaid(amountSaid(line.sendsOn, unit))}
        </td>
      </tr>
    )
  }

  const rows = (
    <>
      {/* Other lines start at their top: the sheet of another reach, the rows that are found. */}
      <SheetRows key={`${reach} ${find}`} label={AMOUNTS} className="sankey-sheet__rows" head={head} columns={COLUMNS} lines={sheet.lines} hasField={hasAmount}>
        {drawn}
      </SheetRows>
      {sheet.finds && find.trim() !== '' && (
        <p className="sankey-sheet__showing" role="status">
          {showing(sheet.bands, sheet.of)}
        </p>
      )}
      {sheet.sums.map((bars) => (
        <Sums key={bars[0]} bars={bars} />
      ))}
    </>
  )

  return (
    <div className="sankey-sheet" data-testid="sankey-sheet">
      <div className="sankey-sheet__over">
        {!whole && (
          <Segmented
            size="sm"
            aria-label={REACH}
            value={reach}
            options={[
              { value: 'one', label: ONE[of] },
              { value: 'whole', label: WHOLE },
            ]}
            onChange={setChosen}
          />
        )}
        {reach === 'whole' && (
          <Segmented
            size="sm"
            aria-label={SHOW_AS}
            value={shownAs}
            options={[
              { value: 'rows', label: SHOWN_AS.rows },
              { value: 'raw', label: SHOWN_AS.raw },
            ]}
            onChange={setShownAs}
          />
        )}
        {!raw && sheet.finds && <TextField size="sm" className="sankey-sheet__find" aria-label={FIND} placeholder={FIND} value={find} onChange={setFind} />}
        {!raw && reach === 'whole' && <UnitField sankey={sheet.sankey} unit={unit} />}
      </div>
      {raw ? <SankeyRawView key={sheet.sankey} of={of} id={id} /> : rows}
    </div>
  )
}

/** The sheet as a part of what a shape has, and of what a connector has: of the one selected bar (of several bars, their whole Sankey), of the one selected band. */
export const BarAmounts = ({ ids }: { ids: readonly ID[] }) => <SankeySheet of="bar" id={ids[0]} whole={ids.length > 1} />
export const BandAmounts = ({ ids }: { ids: readonly ID[] }) => <SankeySheet of="band" id={ids[0]} />
