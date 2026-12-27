import type { CSSProperties } from 'react'
import { isItemRow, listsThemHere } from '../../commands/palette/onDrawing'
import type { DrawingRow } from '../../commands/palette/onDrawing'
import { EXPLANATION, GO_TO, namedAloud } from '../../find/words'
import { backgroundOf } from '../../model/backgroundOf'
import { useDoc } from '../../store/docStore'
import { ShapePicture } from '../inspector/pictures'
import { cx } from '../kit'
import { TypedPart } from './TypedPart'
import './find.css'

interface ItemRowProps {
  /** The row's id on the page: what the search field names as its active descendant. */
  id: string
  row: DrawingRow
  active: boolean
  /** The id of what the list says more of this row, heard after its name; absent where it says nothing more. */
  describedBy?: string
  /** Where the list places the row. */
  style: CSSProperties
  onPoint: () => void
  onChoose: () => void
}

/**
 * A row of the list of commands that is no command: an item of the drawing, or the last row under the items
 * where more are found than are listed: under those of the open drawing it opens the dialog of every item found,
 * under those of the other drawings it lists them all in place (`data-item` says which). An item's row is told
 * from a command's by more than its colour: the shape's
 * OWN picture stands where a command has a chip, a tick or nothing, and the row ends in the words "Go to". A
 * shape that its explanation found says the run of its words round the typed one, where "also:" stands. An
 * item's row has a name of its own for a screen reader: the shape's name and its kind, and why it cannot be
 * gone to as usual where it cannot (`namedAloud`).
 */
export function ItemRow({ id, row, active, describedBy, style, onPoint, onChoose }: ItemRowProps) {
  const background = useDoc((s) => backgroundOf(s.doc))
  const shared = { id, role: 'option', 'aria-selected': active, style, onMouseMove: onPoint, onClick: onChoose } as const
  if (!isItemRow(row)) {
    return (
      <div {...shared} data-item={listsThemHere(row) ? 'all-here' : 'all'} className={cx('palette__row', 'find-row', 'find-row--all', active && 'is-active')}>
        <span className="palette__lead" aria-hidden="true" />
        <span className="palette__title">{row.all}</span>
      </div>
    )
  }
  const { found, says } = row
  return (
    <div
      {...shared}
      aria-label={namedAloud(found, says.why)}
      aria-describedby={describedBy}
      aria-disabled={found.away || undefined}
      data-item={found.item.id}
      className={cx('palette__row', 'find-row', active && 'is-active', found.away && 'is-disabled')}
    >
      <span className="palette__lead" aria-hidden="true">
        <ShapePicture node={found.item.node} background={background} size={16} />
      </span>
      <span className="palette__title">
        <TypedPart text={says.name} runs={says.runs} />
      </span>
      {says.also && <span className="palette__also">also: {says.also}</span>}
      {says.explained && (
        <span className="palette__also find-row__explained">
          {EXPLANATION} “<TypedPart text={says.explained.said} runs={says.explained.runs} />”
        </span>
      )}
      <span className="palette__rest">
        <span className="palette__hint" title={says.about}>
          {says.about}
        </span>
      </span>
      {!found.away && <span className="find-row__go">{GO_TO}</span>}
    </div>
  )
}
