import { Bot, Braces, User } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Doer, ID } from '../../../../model/types'
import { Segmented } from '../../../kit'
import { doerTitle } from '../commands'
import { Ink } from '../panel/fields'
import { editRow, quickRows, useShapeReading } from '../panel/shapeRows'
import type { ShapeRow } from '../panel/shapeRows'
import { ShapeControl } from '../panel/ShapeRunSections'
import '../panel/panel.css'

/**
 * The run properties a person changes most, at the shape (docs/design/ai-factory-build.md, 3.5): the same
 * fields as the rows of "In a run", mounted a second time at the left end of the floating selection toolbar
 * (`src/ui/factory/slots.ts`, `InspectorSections.ShapeQuick`). The bar puts them in a group of its own, named
 * "In a run" (`ui/inspector/toolbar/RunQuick.tsx`); for a selection with nothing to offer this returns nothing,
 * and the group takes no room. Usual values are in muted ink and a person's own in full ink, as in the panel;
 * what is entered here shows there and under the shape at once, because both read the document.
 */

const DOERS: ReadonlyArray<{ value: Doer; label: string; title: string; icon: ReactNode }> = [
  { value: 'agent', label: 'Agent', title: doerTitle('agent'), icon: <Bot /> },
  { value: 'code', label: 'Code', title: doerTitle('code'), icon: <Braces /> },
  { value: 'person', label: 'Person', title: doerTitle('person'), icon: <User /> },
]

/** "Done by" as three pictures, with their words where the bar has room. */
function DoerPictures({ row }: { row: ShapeRow }) {
  return (
    <Segmented<Doer | ''>
      className="bf-doer"
      aria-label="Done by"
      value={typeof row.value === 'string' && DOERS.some((doer) => doer.value === row.value) ? (row.value as Doer) : ''}
      options={DOERS.map((doer) => ({ value: doer.value, label: doer.label, title: doer.title, icon: doer.icon }))}
      onChange={(by) => {
        if (by !== '') editRow(row, by)
      }}
    />
  )
}

export function ShapeQuick({ nodeIds, opens }: { nodeIds: readonly ID[]; opens: 'above' | 'below' }): ReactNode {
  const reading = useShapeReading(nodeIds)
  const rows = quickRows(reading)
  if (rows.length === 0) return null
  // The bar draws the group these stand in ("In a run") and its hairline: what is returned is its controls.
  return (
    <span className="bf-quick" data-opens={opens}>
      {rows.map((row) => (
        <Ink key={row.key} own={row.own}>
          {/* "×" stands for "At once", and the three pictures and the list of times say what they are. */}
          {row.key !== 'by' && row.key !== 'workers' && row.key !== 'takes' && <span className="bf-quick__label">{row.field.label}</span>}
          {/* A list a control opens ("Takes", "Sends") opens where the bar's own menus do: away from the shape. */}
          {row.key === 'by' ? <DoerPictures row={row} /> : <ShapeControl row={row} reading={reading} quick opens={opens} />}
        </Ink>
      ))}
    </span>
  )
}
