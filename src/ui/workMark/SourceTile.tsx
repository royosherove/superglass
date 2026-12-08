import type { ReactNode } from 'react'
import type { StationId } from '../../model/types'
import { markOfShape } from '../../scene/factory/stageMarks'
import { sourceWearsMark } from '../../workMark/words'
import { Tooltip } from '../kit'
import { MarkTile } from './MarkTile'
import './sourceTile.css'

/**
 * The tile beside a source, where a list of a view names the sources with a colour each:
 * a marked source wears its mark, in the colour, with the icon and in the form its work has on the stage,
 * so that the list and the stage say the same; any other wears what the list gives it (`unmarked`: the colour
 * of the kind of work it sends). `says`: what the list says of the source's tile, which a marked one says too.
 */
export function SourceTile({ source, says, unmarked }: { source: StationId; says: string | undefined; unmarked: ReactNode }) {
  const mark = markOfShape(source)
  if (!mark) return unmarked
  const words = sourceWearsMark(says)
  return (
    <Tooltip content={words}>
      <span className="source-tile" role="img" aria-label={words} data-testid="source-mark">
        <MarkTile mark={mark} />
      </span>
    </Tooltip>
  )
}
