import { shortcutLabel } from '../../commands/registry'
import { canEnter } from '../../model/diagrams'
import type { NodeItem } from '../../model/types'
import { goInsideByPress } from '../linked/goInside'
import { badgeHint } from '../../scene/nodes/badgeLayout'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { plural } from '../chrome/statusText'
import { DiagramPicture } from '../diagramPicture/DiagramPicture'
import { diagramInside } from '../inspector/diagramLinks'
import { shapeName } from '../wrap/words'
import type { WhatIsAt } from './when'

/**
 * How the diagram is opened, in the words of the hand that brought the card: a pointer clicks the row; keys
 * press the command's key, since a move of the pointer toward the row would take their card away (./hands.ts).
 */
function HowToOpen({ by, opensBy }: { by: WhatIsAt['by']; opensBy: string | undefined }) {
  const key = opensBy && <kbd className="whatis__key">{opensBy}</kbd>
  return by === 'keys' && key ? <span>Press {key} to open</span> : <span>Click to open {key}</span>
}

/**
 * The card's row for the diagram inside its shape: the name of that diagram, how many shapes it holds and how
 * to open it, and before them a small picture of the diagram where `picture` says so (`showsPicture`, ./when.ts;
 * the card that is open always shows it). The whole row is one button, and pressing it goes inside by the door
 * of the chip in the shape's corner. Nothing for a shape with no diagram inside. A shape that stands in its own
 * diagram (that diagram is open, or on the way back up) cannot be gone into: it gets the sentence alone, with no
 * picture, which would be out of date. In the card that a recording shows (`filmCard`) the row does not say how to
 * open it: who watches a video has nothing to press.
 */
export function InsideRow({ shape, by, picture }: { shape: NodeItem; by: WhatIsAt['by']; picture: boolean }) {
  const diagram = useDoc((s) => diagramInside(s.doc, shape))
  const enterable = useDoc((s) => canEnter(s.doc, shape.id))
  const filmed = useUI((s) => s.filmCard !== null)
  if (!diagram) return null
  if (!enterable) return <span className="whatis__inside">This is the diagram you are in</span>
  const name = shapeName(shape)
  const key = shortcutLabel('diagram.open')
  return (
    <button type="button" className="whatis__inside" aria-label={badgeHint(name, key)} onClick={() => void goInsideByPress(shape.id, { create: false })}>
      {picture && <DiagramPicture className="whatis__picture" diagramId={diagram.id} alt={`The diagram inside ${name}: ${diagram.name}`} />}
      <span className="whatis__inside-words">
        <strong>{diagram.name}</strong>
        <span>{plural(Object.keys(diagram.nodes).length, 'shape')}</span>
        {!filmed && <HowToOpen by={by} opensBy={key} />}
      </span>
    </button>
  )
}
