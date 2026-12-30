import { useLayoutEffect, useMemo, useRef } from 'react'
import type { RefObject } from 'react'
import { openDiagramName } from '../model/diagrams'
import { useDoc } from '../store/docStore'
import { useSelectedEdges, useSelectedNodes } from '../store/selectors'
import { usePartOnStage } from '../store/shapeOnStage'
import { useUI } from '../store/uiStore'
import { ExplainSection } from './explain/ExplainSection'
import { useGroupHeld } from './groups/heldNow'
import { WaysList } from './inside/WaysList'
import { InsideCopyPlace } from './insideCopy/InsideCopyPlace'
import { bandsTitle, useAllBands } from './inspector/bands'
import { ConnectorSections } from './inspector/ConnectorSections'
import { DiagramSections, WholeDocumentNote } from './inspector/DiagramSections'
import { HeaderHint } from './inspector/HeaderHint'
import { DecisionsFold } from './decisions/DecisionsFold'
import { NeedsSection } from './definition/NeedsSection'
import { RunSections } from './inspector/RunSections'
import { ShapeSections } from './inspector/ShapeSections'
import { selectionDetail, selectionHint, selectionPack, selectionTitle } from './inspector/summary'
import { useCommitBeforeOutsidePress } from './inspector/useCommitBeforeOutsidePress'
import './inspector/inspector.css'

/**
 * Publishes the width of the scroller's scrollbar gutter as `--insp-gutter`. Where scrollbars take up room
 * the gutter is always reserved (so fields never jump sideways), and the stylesheet uses this to give the
 * space back from the fields' right margin, keeping them lined up with the layers panel above.
 */
function useScrollbarGutter(scroller: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const measure = () => el.style.setProperty('--insp-gutter', `${el.offsetWidth - el.clientWidth}px`)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [scroller])
}

/**
 * The properties panel: fills the side column below the layers panel and shows what can be changed about
 * the current selection (or about the diagram, when nothing is selected).
 *
 * Every group of sections is always mounted and merely hidden when it does not apply, so a section the
 * user folded stays folded while they click around the diagram.
 *
 * The two interfaces (docs/design/ai-factory-core.md, 1.5) differ in three things here. Basic has its "Data
 * flow" sections, last. AI factory has, in their place, what the selection does in a run, in every one of its
 * views, and says nothing of data flow; and there it comes first, with how the selection looks after it, under
 * a title of its own (section 11 of the design). Each interface mounts its own sections and not the
 * other's; those are the ones in KeptSection.tsx, which keep their fold through a visit to the other interface.
 * And under its header AI factory says in one line what the one selected shape is, when it was made from a
 * concept (docs/design/ai-factory-spec.md, 8.4); Basic has no such line.
 */
export function Inspector() {
  const nodes = useSelectedNodes()
  const edges = useSelectedEdges()
  const factory = useUI((s) => s.appMode === 'factory')
  // The diagram on the stage: the document itself, or the diagram inside a shape while one is open.
  const diagramName = useDoc((s) => openDiagramName(s.doc))
  const root = useRef<HTMLElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  useCommitBeforeOutsidePress(root)
  useScrollbarGutter(scroller)

  const nodeIds = useMemo(() => nodes.map((n) => n.id), [nodes])
  const edgeIds = useMemo(() => edges.map((e) => e.id), [edges])
  const nothing = nodes.length === 0 && edges.length === 0
  const both = nodes.length > 0 && edges.length > 0
  // Said by the names that the stage draws: a phase, or a step of a told story, may give a shape another one.
  const detail = usePartOnStage((drawn) => selectionDetail(nodes.map((node) => drawn.nodes[node.id] ?? node), edges, drawn.nodes, diagramName))
  const hint = factory ? selectionHint(nodes, edges) : ''
  const pack = factory ? selectionPack(nodes, edges) : ''
  const group = useGroupHeld()
  const bands = useAllBands(edges)

  return (
    <section ref={root} className="insp" aria-label="Properties" data-testid="inspector">
      <header className="insp__head">
        <h2 className="insp__title">{bands && nodes.length === 0 ? bandsTitle(edges.length) : selectionTitle(nodes.length, edges.length, group)}</h2>
        {detail && <span className="insp__detail">{detail}</span>}
      </header>
      {/* Pinned like the header it qualifies: it must not scroll away from the settings it is about. */}
      {nothing && <WholeDocumentNote />}
      {hint && <HeaderHint text={hint} />}
      {pack && <HeaderHint text={pack} testId="inspector-pack" />}
      <div ref={scroller} className="insp__scroll">
        <div className="insp__body">
          <ExplainSection nodes={nodes} edges={edges} />
          <NeedsSection nodes={nodes} factory={factory} together={both} />
          {nothing && <InsideCopyPlace />}
          {nothing && <WaysList through />}
          <DecisionsFold nodeIds={nodeIds} edgeIds={edgeIds}>{factory && <RunSections nodeIds={nodeIds} edgeIds={edgeIds} />}</DecisionsFold>
          <DiagramSections shown={nothing} factory={factory} />
          <ShapeSections nodes={nodes} essentials={both} factory={factory} />
          <ConnectorSections edges={edges} essentials={both} factory={factory} />
        </div>
      </div>
    </section>
  )
}
