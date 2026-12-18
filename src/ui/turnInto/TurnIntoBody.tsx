import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { shapesDrawn } from '../../commands/changeShape'
import { isNodeEditable } from '../../model/layers'
import { shapeThemeOf } from '../../model/themes'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Dialog, Kbd } from '../kit'
import type { TypedAhead } from '../kit'
import { familyLayout } from '../rail/families'
import { chosenName, entryOf } from '../wrap/chooser'
import type { KindChoice } from '../wrap/chooser'
import { KindChooser } from '../wrap/KindChooser'
import { shapeName } from '../wrap/words'
import { changeShapeTo } from './change'
import { offerFor } from './own'
import { listShown } from './secondPress'
import { dialogTitle, LIST, nowLine, OUTLINES_ONLY, ZONES_TOO } from './words'
import './turnInto.css'

const close = (): void => useUI.getState().openDialog(null)

/** The keys of the dialog, said under the list: nothing here needs a key that is not on the screen. */
const KEYS = (
  <div className="turn-into__keys">
    <span>
      <Kbd chord="ArrowLeft" />
      <Kbd chord="ArrowRight" />
      <Kbd chord="ArrowUp" />
      <Kbd chord="ArrowDown" />
      Choose
    </span>
    <span>
      <Kbd chord="Enter" />
      Change shape
    </span>
    <span>
      <Kbd chord="Escape" />
      Close
    </span>
  </div>
)

/**
 * "Change the shape of {name}": the list of every shape (the wrap's own chooser) open on what the selected
 * shapes are, lit and in view among its neighbours. Typing narrows the list, the arrows walk it, Enter or a
 * click changes the shapes and closes; Esc closes and nothing has changed. Choosing what they are already
 * closes and changes nothing. The shapes are the selected ones that may be changed: the title counts those.
 * `typedAhead` is what was typed while this body was on its way: the list's search begins with it.
 */
export default function TurnIntoBody({ typedAhead }: { typedAhead: TypedAhead }) {
  const doc = useDoc((s) => s.doc)
  const basic = useUI((s) => s.appMode === 'basic')
  const selection = useUI((s) => s.selection.nodeIds)
  // The selected shapes that may be changed, as the stage draws them: the ones choosing a row changes (./change.ts).
  const nodes = useMemo(() => shapesDrawn(doc, selection.flatMap((id) => doc.nodes[id] ?? []).filter((node) => isNodeEditable(doc, node))), [doc, selection])
  const theme = shapeThemeOf(doc)
  // What the shapes were when the dialog opened: the list does not turn round under the pointer for a live change.
  const [opened] = useState(nodes)
  const { entries, own, outlinesOnly, zones } = useMemo(() => offerFor(opened, theme, basic), [opened, theme, basic])
  const now = entryOf(entries, own, theme)
  // Where what the shapes are is no row of the list (several sorts, a picture) nothing is chosen: no row is framed, and Enter takes none.
  const chosen = now ? own : null

  // The time of a second press counts from the first frame that shows the list, not from this render (./secondPress.ts).
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => listShown(performance.now()))
    return () => {
      cancelAnimationFrame(frame)
      listShown(null)
    }
  }, [])

  // A live change took every shape: there is nothing left to ask about.
  const gone = nodes.length === 0
  useEffect(() => {
    if (gone) close()
  }, [gone])
  if (gone) return null

  const choose = (choice: KindChoice): void => {
    const to = entryOf(entries, choice, theme)
    close()
    if (to) changeShapeTo(to)
  }

  return (
    <Dialog open onClose={close} title={dialogTitle(nodes.map(shapeName))} width={560} footer={KEYS}>
      <div className="turn-into" data-turn-into="">
        {(own === null || now) && (
          <p className="turn-into__now" data-turn-into-now="" data-own-mark={now ? '' : undefined}>
            {nowLine(now ? chosenName(now) : null)}
          </p>
        )}
        {(outlinesOnly || zones) && (
          <p className="turn-into__now" data-turn-into-only="">
            {zones ? ZONES_TOO : OUTLINES_ONLY}
          </p>
        )}
        {/* Without the shape theme a search stays inside the list: AWS's services are ready-made shapes too. */}
        <KindChooser entries={entries} theme={outlinesOnly || zones ? undefined : theme} chosen={chosen} inItsSection typedAhead={typedAhead} onChoose={choose} grid={familyLayout(theme) === 'grid'} label={LIST} />
      </div>
    </Dialog>
  )
}
