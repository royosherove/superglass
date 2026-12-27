import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { backgroundOf } from '../../model/backgroundOf'
import type { NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { isMixed } from '../inspector/mixed'
import { Tooltip } from '../kit'
import type { Side } from '../kit'
import { control } from '../kit/focus'
import { useLayer, useOutsidePointerDown } from '../kit/layer'
import { PopoverPanel } from '../kit/Popover'
import { boxOf } from '../kit/useFloating'
import { shapeOnScreen, textsOnScreen } from '../whatIs/onStage'
import { Chooser } from './Chooser'
import { chipStands } from './door'
import { pairOf } from './pair'
import type { Pair } from './pair'
import { sameStanding, shapesWithTexts, standing } from './stand'
import type { Standing } from './stand'
import { CHIP } from './words'
import './shapeColours.css'

/**
 * The chip on the bar over selected shapes that shows their two colours as a pair, as the shape wears them: a
 * sample in the background with a letter A in the text's colour. It opens the chooser of both (./Chooser.tsx).
 * It stands in a box the bar has already: it is the kit's popover with a trigger of its own drawing.
 */

export interface ColoursChipProps {
  nodes: NodeItem[]
  /** The side of the bar that faces away from the selection: the chooser opens there. */
  away: Side
  /** In the group of the quick fills, where it stands a little nearer to the last of them. */
  amongFills?: boolean
}

const BAR = '[data-testid="selection-toolbar"]'

/**
 * Where the chooser stands for a chip (./stand.ts): clear of the bar and of the selected shapes as the window
 * shows them now, with what the scene writes at them (their readable names, the lines under them). `chooser` is the chooser once it is drawn; before that it has no size. `oneRow` is whether it
 * shows one row at a time already.
 */
function standingFor(chip: HTMLElement, nodes: readonly NodeItem[], away: Side, chooser: HTMLElement | null, oneRow: boolean): Standing {
  const bar = [boxOf(chip.closest(BAR))].filter((box) => box !== null)
  const shapes = shapesWithTexts(
    nodes.map((n) => shapeOnScreen(n.id)).filter((box) => box !== null),
    textsOnScreen('hand'),
    textsOnScreen('badges'),
  )
  const size = { width: chooser?.offsetWidth ?? 0, height: chooser?.offsetHeight ?? 0 }
  return standing(chip.getBoundingClientRect(), bar, shapes, away, size, { width: window.innerWidth, height: window.innerHeight }, oneRow)
}

/** A half of the pair for the stylesheet: its colour, or that the shapes differ in it. */
const half = (value: Pair['sample']) => (value === null ? undefined : isMixed(value) ? 'mixed' : 'one')

export function ColoursChip({ nodes, away, amongFills = false }: ColoursChipProps) {
  const canvas = useDoc((s) => backgroundOf(s.doc))
  const look = useDoc((s) => s.doc.settings.palette)
  const pair = pairOf(nodes, canvas, look)
  /** Where the open chooser stands and in which form; null while it is closed. */
  const [open, setOpen] = useState<Standing | null>(null)
  const chip = useRef<HTMLButtonElement>(null)
  const layer = useLayer()
  const id = useId()
  const shut = () => setOpen(null)
  useOutsidePointerDown(open !== null, layer.path, shut, [chip])
  // The command "Background and text colours…" opens the chooser of the chip that is on the bar (./door.ts).
  useEffect(() =>
    chipStands(() => {
      if (chip.current) setOpen(standingFor(chip.current, nodes, away, null, false))
    }),
  )
  // Once the chooser is drawn it has a size: it then stands where that size is clear of the bar and the shapes.
  useLayoutEffect(() => {
    if (!open || !chip.current) return
    const next = standingFor(chip.current, nodes, away, document.getElementById(id), open.oneRow)
    if (!sameStanding(next, open)) setOpen(next)
  }, [open, nodes, away, id])
  const colours = {
    '--shapecol-sample': typeof pair.sample === 'string' ? pair.sample : undefined,
    '--shapecol-letter': typeof pair.letter === 'string' ? pair.letter : undefined,
  } as CSSProperties
  return (
    <>
      <Tooltip content={pair.name} side={away}>
        <button
          ref={chip}
          type="button"
          className={amongFills ? 'shapecol-chip shapecol-chip--fills' : 'shapecol-chip'}
          aria-label={pair.name}
          aria-haspopup="dialog"
          aria-expanded={open !== null}
          aria-controls={open ? id : undefined}
          data-shape-colours-chip=""
          style={colours}
          {...control}
          onClick={(e) => setOpen(open ? null : standingFor(e.currentTarget, nodes, away, null, false))}
        >
          <span className="shapecol-chip__sample" data-sample={half(pair.sample)} aria-hidden="true">
            {pair.letter !== null && (
              <span className="shapecol-chip__letter" data-letter={half(pair.letter)}>
                A
              </span>
            )}
          </span>
        </button>
      </Tooltip>
      {/* Closed by Esc or by Enter on a colour, the keyboard goes where the kit sends it after every palette of the bar: to the chip where keys opened the chooser from it, else back to the stage. */}
      {open && (
        <PopoverPanel id={id} layer={layer} anchor={open.stand.anchor} side={open.stand.side} align="start" label={CHIP} className="k-colorpop shapecol" onClose={shut}>
          {({ close }) => <Chooser pair={pair} oneRow={open.oneRow} quickFills={amongFills} close={close} />}
        </PopoverPanel>
      )}
    </>
  )
}
