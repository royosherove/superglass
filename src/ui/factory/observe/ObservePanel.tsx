import { useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, FocusEvent } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { stageScope, useRun } from '../../../factory'
import { LOOKS } from '../../../factory/observe'
import { TONE_COLORS } from '../../../model/factory'
import type { ArchDocument, FactoryRun, Selection } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { usePartOnStage } from '../../../store/shapeOnStage'
import { useUI } from '../../../store/uiStore'
import { Boundary } from '../../Boundary'
import { Section } from '../../kit'
import { connectorName, rowKind, shapeName, stationOnStage } from './panel/facts'
import { Findings } from './panel/Findings'
import { LookTable } from './panel/LookTable'
import { RowDetail } from './panel/RowDetail'
import { RunSection } from './panel/RunSection'
import { ShapeDetail } from './panel/ShapeDetail'
import { Summary } from './panel/Summary'
import { pickedRow, reading } from './reading'
import { useObserve } from './store'
import './panel/panel.css'

/** The tones of outcomes, as the model colours them everywhere, for the stylesheet. */
const TONES = {
  '--observe-good': TONE_COLORS.good,
  '--observe-warn': TONE_COLORS.warn,
  '--observe-bad': TONE_COLORS.bad,
  '--observe-plain': TONE_COLORS.plain,
} as CSSProperties

function capitalized(text: string): string {
  return text.length > 0 ? text[0].toUpperCase() + text.slice(1) : text
}

/** The names that the stage draws on the selection: on the first shape, else on the two ends of the first connector; '' for one with no name. */
const namesDrawn = (selection: Selection) => (drawn: ArchDocument): string[] => {
  const edge = drawn.edges[selection.edgeIds[0]]
  const ids = selection.nodeIds.length > 0 ? [selection.nodeIds[0]] : edge ? [edge.source.nodeId, edge.target.nodeId] : []
  return ids.map((id) => drawn.nodes[id]?.label.trim() ?? '')
}

/**
 * What the third section is called for a selection on the stage: the first shape's name, else the first
 * connector by the names of its ends ("CI pipeline to Reviewer agent"). A connector's label ("passed") does not
 * say which connector it is: the section's first lines say it. `names`: `namesDrawn` of the selection.
 */
function selectionTitle(selection: Selection, names: readonly string[]): string {
  const { doc } = useDoc.getState()
  const read = reading()
  const scope = useRun.getState().alone ? '' : stageScope()
  const nodeId = selection.nodeIds[0]
  if (nodeId !== undefined) {
    return names[0] || capitalized(read ? shapeName(read.graph, stationOnStage(scope, nodeId)) : 'a shape with no name')
  }
  const edgeId = selection.edgeIds[0]
  const edge = edgeId === undefined ? undefined : doc.edges[edgeId]
  if (!edge) return 'Selection'
  const [from, to] = names
  if (from && to) return `${from} to ${to}`
  return read ? connectorName(read.graph, stationOnStage(scope, edge.source.nodeId), stationOnStage(scope, edge.target.nodeId)) : 'Connector'
}

/** What Tab stops at inside a part of the tab, in the order of the page: its controls that are in the page and not hidden. */
function stopsIn(root: Element): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('button, input, [tabindex]')].filter(
    (el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && el.closest('[hidden]') === null,
  )
}

/**
 * The nearest thing round `el` that scrolls up and down: the side tab. It alone is scrolled: `scrollIntoView`
 * moves everything round it as well, the window under its bars too, where the tab cannot scroll far enough.
 */
function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let up = el.parentElement; up; up = up.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(up).overflowY)) return up
  }
  return null
}

/** True when the keyboard put the focus on a control (it shows its ring): a click leaves the keyboard with the stage. */
function byKeyboard(el: Element): boolean {
  try {
    return el.matches(':focus-visible')
  } catch {
    return true
  }
}

/**
 * The side tab named Observe (docs/design/ai-factory-spec.md, 11.4; docs/design/ai-factory-observe.md, 3.5): what
 * the run came to, what is worth a look, and the detail of whatever the person touched last. Three sections:
 * Run, always; Worth a look, which the view folds while something is picked; and a third whose title is what it
 * shows: a picked row, a selection on the stage, and with neither the Summary. It works nothing out itself:
 * every figure comes from the reader, from the run's totals or from the pure functions of src/factory/observe.
 */
export function ObservePanel() {
  useObserve((s) => s.revision)
  const detail = useObserve((s) => s.detail)
  const look = useObserve((s) => s.look)
  const selection = useUI((s) => s.selection)
  useRun((s) => s.followCase)
  // The title of a selection is worked out for the diagram on the stage: drawn again when another one is opened.
  useDoc((s) => s.doc.openDiagramId ?? null)
  const names = usePartOnStage(useShallow(namesDrawn(selection)))
  // Drawn again when a comparison comes or goes, so that a button that goes with it does not take the keyboard along.
  useRun((s) => s.comparing !== null)
  // "Show all" is asked of one run: the next run is shown as it opens, six sentences at most.
  const [allOf, setAllOf] = useState<FactoryRun | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  /** The control of the tab the keyboard is on, and which of the tab's sections it is in. */
  const held = useRef<{ el: HTMLElement; section: number } | null>(null)
  /** The block of the look that is chosen, under the Summary: its name and its table. */
  const lookBlock = useRef<HTMLDivElement>(null)

  const read = reading()
  const row = read ? pickedRow() : null
  const selected = selection.nodeIds.length + selection.edgeIds.length > 0
  // Of a picked row and a selection, the one the person touched last; with neither, always the Summary (11.4).
  const third: 'row' | 'selection' | 'summary' | null = !read ? null : row && (detail === 'row' || !selected) ? 'row' : selected ? 'selection' : 'summary'
  const folded = third === 'row' || third === 'selection'
  // The row of a piece of work itself is its Summary.
  const summed = third === 'summary' || (third === 'row' && row !== null && row.type === 'work')
  const title = third === 'row' && row ? rowKind(row) : third === 'selection' ? selectionTitle(selection, names) : 'Summary'

  // A detail that stopped working is tried again with the next thing that is touched.
  const detailKey =
    third === 'row' && row ? `row:${row.case}:${row.id}` : third === 'selection' ? `selection:${selection.nodeIds[0] ?? selection.edgeIds[0] ?? ''}` : `${third}:${look}`

  const onFocus = (e: FocusEvent<HTMLDivElement>): void => {
    const el = e.target
    const root = panel.current
    if (!root || !byKeyboard(el)) {
      held.current = null
      return
    }
    const sections = [...root.querySelectorAll('.k-section')]
    held.current = { el, section: sections.findIndex((section) => section.contains(el)) }
  }
  const onBlur = (): void => {
    held.current = null
  }

  // A control that is pressed from the keyboard and is gone once its work is done (a "Show" whose section the
  // view folds, a line of the log that is followed, "Stop comparing") does not drop the keyboard onto the stage:
  // it goes to the first control of the section it was in, else to the nearest one after it (docs/ui-kit.md,
  // keyboard rule 2: only Esc gives the keyboard back to the stage).
  useLayoutEffect(() => {
    const was = held.current
    const root = panel.current
    if (!was || !root || was.el.isConnected) return
    held.current = null
    const active = document.activeElement
    if (active !== null && active !== document.body) return
    const sections = [...root.querySelectorAll('.k-section')]
    const from = Math.max(0, Math.min(was.section, sections.length - 1))
    const order = [...sections.slice(from), ...sections.slice(0, from).reverse()]
    for (const section of order) {
      const stop = stopsIn(section)[0]
      if (!stop) continue
      stop.focus({ preventScroll: true })
      return
    }
  })

  // A look that is chosen brings what it lists to the top of the tab: its table stands under the run, the findings
  // and the Summary, below the foot of a window of 1280 by 720, where nothing said that it was there.
  useLayoutEffect(() => {
    const block = look === 'all' ? null : lookBlock.current
    const tab = block && scrollerOf(block)
    if (block && tab) tab.scrollTop += block.getBoundingClientRect().top - tab.getBoundingClientRect().top
  }, [look])

  return (
    <div ref={panel} className="observe-panel" data-testid="observe-panel" data-detail={third ?? 'none'} style={TONES} onFocus={onFocus} onBlur={onBlur}>
      <Section title="Run">
        <Boundary name="Run">
          <RunSection />
        </Boundary>
      </Section>
      {read && (
        // Folded by the view when something is picked, open again when nothing is; in between it is the person's.
        <Section key={folded ? 'folded' : 'open'} title="Worth a look" collapsible defaultOpen={!folded}>
          <Boundary name="Worth a look">
            <Findings all={allOf === read.run} onAll={(all) => setAllOf(all ? read.run : null)} />
          </Boundary>
        </Section>
      )}
      {third !== null && (
        <Section title={title}>
          <Boundary key={detailKey} name={title}>
            {summed ? (
              <>
                <Summary caseId={third === 'row' && row ? row.case : undefined} />
                {look !== 'all' && (
                  // A look other than Everything keeps its table, under the Summary and under its own name.
                  <div ref={lookBlock} className="observe-panel__block" data-testid="observe-look">
                    <h4 className="observe-panel__subhead">{LOOKS[look].name}</h4>
                    <LookTable look={look} />
                  </div>
                )}
              </>
            ) : third === 'row' && row ? (
              <RowDetail row={row} />
            ) : (
              <ShapeDetail />
            )}
          </Boundary>
        </Section>
      )}
    </div>
  )
}
