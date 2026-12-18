import { useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent, RefObject } from 'react'
import { keyWord } from '../../commands/registry'
import { sameBut } from '../../geometry/routing'
import type { ArchDocument } from '../../model/types'
import { flowLines, sankeySays, THE_LOOPS } from '../../sim/flowLines'
import type { FlowLine } from '../../sim/flowLines'
import { colourShown, showAll, someShownAlone, useShownAlone } from '../../sim/shownAlone'
import { useDoc } from '../../store/docStore'
import { FLOW_MARKS, FROM_OUTSIDE, fromShape, moreMarks, moreToShow, SHOW_ALL, SHOW_FEWER, SHOW_THEM_ALL, showOnlyLoopsTip, showOnlyTip } from '../../workMark/words'
import { cx, Tooltip } from '../kit'
import { control } from '../kit/focus'
import { useFlowGraph, useLoopsTravel } from './autoShown'
import { followLinePress, lineClicked } from './linePress'
import { MarkTile, RingTile } from './MarkTile'
import { keepListWhole, useListWhole } from './wholeList'
import './flowMarks.css'

/**
 * Basic's stage says which colour is from which shape: above the data flow's bar, one line for each marked
 * shape of the diagram on the stage, a dot of its colour (data is a dot there) and "from" with the shape's
 * name; and while data flows (`flowing`), after them, the lines of what flows (sim/flowLines.ts, which makes
 * them all). Where it has no line it draws nothing, and the stage is what it always was.
 *
 * At rest it is a list and takes no press. While data flows each line is a button that shows the dots of its
 * colour alone (sim/shownAlone.ts, by the presses of ./linePress.ts), and while some are shown alone a last
 * line shows every colour again. Where a loop of the diagram carries arrowheads, one line more, after the
 * colours, is pressed as they are and shows the loops: a ring before its word, and no "from". They are controls of the kit: one that the pointer pressed lets the keyboard
 * go, as a button of the bar does, so that Space plays; one that Tab reached keeps Space and Enter.
 *
 * Where more flows than the list has lines for, the line that counts the rest is a button too: its press lists
 * them all, and the same button then folds the list again (./wholeList.ts keeps which). The whole list is no
 * higher than its bound (flowMarks.css); past it the lines scroll inside the block.
 *
 * While a Sankey plays, a first row of words says what one of its dots stands for and how long a round takes
 * (`sankeySays` of sim/flowLines.ts); the block stands for that row alone where no colour has a line.
 */
export function FlowMarks({ flowing }: { flowing: boolean }) {
  // Of a shape the list says its mark and its name: shapes that only moved are the shapes it has.
  const [shapes] = useState(shapesButPlaces)
  const nodes = useDoc(shapes)
  const whole = useListWhole()
  // At rest the list says the marked shapes alone: it reads neither the graph of the flow nor the loops.
  const graph = useFlowGraph(flowing)
  const { lines, more } = flowLines(nodes, graph, flowing, useLoopsTravel(flowing), whole)
  // The amounts and the unit of a Sankey are read only while data flows.
  const drawing = useDoc((s) => flowing && s.doc)
  const says = drawing ? sankeySays(drawing, graph) : null
  const alone = useShownAlone()
  const block = useRef<HTMLDivElement>(null)
  // Open only where a fold would hide lines: a list that names them all anyway keeps the box of the folded one.
  const open = whole && more > 0
  const scrolls = useScrolls(block, open, lines.length)
  if (lines.length === 0 && says === null) return null
  const some = flowing && someShownAlone(alone)
  const mark = (line: FlowLine) => (
    <span key={line.key} className="flow-marks__mark" role="listitem">
      {flowing ? (
        <Tooltip content={(line.color === THE_LOOPS ? showOnlyLoopsTip : showOnlyTip)(keyWord('Shift'), keyWord('Mod'))}>
          <button
            {...control}
            type="button"
            className={cx('flow-marks__line', some && !colourShown(line.color, alone) && 'is-grey')}
            aria-pressed={some && colourShown(line.color, alone)}
            onPointerDown={(e) => followLinePress(e, line.color)}
            onClick={(e) => lineClicked(e, line.color)}
          >
            <LineWords line={line} />
          </button>
        </Tooltip>
      ) : (
        <LineWords line={line} />
      )}
    </span>
  )
  return (
    // `data-stage-bar`: the selection toolbar keeps off whatever floats on the stage, as it does off the readout.
    <div ref={block} className={cx('flow-marks', open && 'is-whole', scrolls && 'is-scrolling')} role="list" aria-label={FLOW_MARKS} data-testid="flow-marks" data-stage-bar="">
      {/* Words and no control, in a row of their own above the lines: what a dot of a Sankey stands for. */}
      {says !== null && (
        <span className="flow-marks__mark flow-marks__mark--all" role="listitem" data-testid="flow-says">
          {says}
        </span>
      )}
      {lines.filter((line) => line.color !== THE_LOOPS).map(mark)}
      {/* Lines are counted only while data flows: the count is a button wherever it stands, the same one folded and whole. */}
      {more > 0 && (
        <span className={cx('flow-marks__mark', open && 'flow-marks__mark--fewer')} role="listitem">
          <Tooltip content={whole ? null : SHOW_THEM_ALL}>
            <button {...control} type="button" className="flow-marks__all" aria-expanded={whole} aria-label={whole ? undefined : moreToShow(more)} onClick={() => keepListWhole(!whole)}>
              {whole ? SHOW_FEWER : moreMarks(more)}
            </button>
          </Tooltip>
        </span>
      )}
      {lines.filter((line) => line.color === THE_LOOPS).map(mark)}
      {/* By what was picked and not by a look: the block does not move under a press that is held. */}
      {flowing && alone.picked.length > 0 && (
        <span className="flow-marks__mark flow-marks__mark--all" role="listitem">
          <button {...control} type="button" className="flow-marks__all" onClick={showEvery}>
            {SHOW_ALL}
          </button>
        </span>
      )}
    </div>
  )
}

/** True where the same shapes stand in both, each the same but for its place. */
function sameButPlaces(before: ArchDocument['nodes'], now: ArchDocument['nodes']): boolean {
  if (before === now) return true
  const ids = Object.keys(now)
  return ids.length === Object.keys(before).length && ids.every((id) => before[id] !== undefined && sameBut(before[id], now[id], 'position'))
}

/** Reads the shapes of the document: the object it read last for as long as no shape differs in more than its place. */
function shapesButPlaces(): (state: { doc: ArchDocument }) => ArchDocument['nodes'] {
  let read: ArchDocument['nodes'] | null = null
  return ({ doc }) => (read && sameButPlaces(read, doc.nodes) ? read : (read = doc.nodes))
}

/** A dot of the line's colour and where data in that colour is from; on the line of the loops a ring and its word. */
function LineWords({ line }: { line: FlowLine }) {
  if (line.color === THE_LOOPS) {
    return (
      <>
        <RingTile />
        <span className="flow-marks__name">{line.name}</span>
      </>
    )
  }
  const name = <span className="flow-marks__name">{fromShape(line.name)}</span>
  return (
    <>
      <MarkTile mark={{ color: line.color, form: 'dot' }} />
      {line.outside ? (
        <span className="flow-marks__from">
          {name}
          {FROM_OUTSIDE}
        </span>
      ) : (
        name
      )}
    </>
  )
}

/** Whether the lines of the block scroll inside it, while it is `watched`: measured before the paint, when the count of its lines changes and when its box does. */
function useScrolls(block: RefObject<HTMLElement | null>, watched: boolean, lines: number): boolean {
  const [scrolls, setScrolls] = useState(false)
  useLayoutEffect(() => {
    const el = block.current
    if (!watched || !el) return
    const measure = () => setScrolls(el.scrollHeight > el.clientHeight)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [block, watched, lines])
  return watched && scrolls
}

/** "Show all" leaves the block with its press: where the keyboard pressed it, the keyboard goes on from the first line. */
function showEvery(e: MouseEvent<HTMLButtonElement>): void {
  if (e.currentTarget.matches(':focus-visible')) e.currentTarget.closest('.flow-marks')?.querySelector('button')?.focus()
  showAll()
}
