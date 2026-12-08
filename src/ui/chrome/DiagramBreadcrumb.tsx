import { ArrowUp, ChevronRight, Ellipsis } from 'lucide-react'
import { Fragment, useSyncExternalStore } from 'react'
import { getCommand, runCommand } from '../../commands/registry'
import { diagramDepth } from '../../model/diagrams'
import { closeDiagram, closeTo, closeToRoot } from '../../scene/diagramTransition'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { OpenCrumbWords } from '../inside/OpenCrumbWords'
import { Button, Kbd, MenuButton, Toolbar, ToolbarGroup, Tooltip } from '../kit'
import type { MenuItem } from '../kit'
import { sameTrail, trailCrumbs, trailParts } from './breadcrumbTrail'
import type { TrailCrumb } from './breadcrumbTrail'
import { NameField } from './NameField'
import { useCommand } from './useCommand'
import { useFocusBack } from './useFocusBack'

const BACK = 'Back to the diagram above'

let lastTrail: TrailCrumb[] = []

/**
 * The trail right now. The very same array for as long as no name or level changed, which is what
 * useSyncExternalStore asks of a snapshot and what keeps the breadcrumb still while shapes are dragged about.
 */
function trailSnapshot(): TrailCrumb[] {
  const next = trailCrumbs(useDoc.getState().doc)
  if (!sameTrail(lastTrail, next)) lastTrail = next
  return lastTrail
}

function useTrail(): TrailCrumb[] {
  return useSyncExternalStore(useDoc.subscribe, trailSnapshot)
}

function reportFailure(err: unknown): void {
  console.error('Going back to the diagram above failed', err)
  const reason = err instanceof Error ? err.message : String(err)
  useUI.getState().toast(`Could not go back to that diagram: ${reason}`, 'error')
}

/** Collapses back to a diagram further up the trail in one move, however many levels that is. */
async function climbTo(crumb: TrailCrumb): Promise<void> {
  if (crumb.diagramId === null) {
    await closeToRoot()
    return
  }
  // False means a transition is already running, or that diagram is not above this one: nothing to insist on.
  await closeTo(diagramDepth(useDoc.getState().doc) - crumb.levelsUp)
}

/**
 * The breadcrumb floating at the top-left of the stage while the diagram inside a shape is open
 * (ARCHITECTURE.md section 4.10): a way back, then the path from the root diagram down to the open one.
 * Every diagram on the way is a button that collapses back to it; the open diagram's name can be edited in place.
 * It goes away with the rest of the interface and during a capture.
 */
export function DiagramBreadcrumb() {
  const trail = useTrail()
  const shown = useUI((s) => s.showUI && !s.exporting)
  if (!shown || trail.length === 0) return null
  return <Breadcrumb trail={trail} />
}

function Breadcrumb({ trail }: { trail: TrailCrumb[] }) {
  const close = useCommand('diagram.close')
  // A diagram takes a fraction of a second to open or close, and going back is unavailable meanwhile. Greying
  // the button out for that long would only make the bar blink as it appears; a press then simply does nothing.
  const moving = useUI((s) => s.diagramTransition !== null)

  const goBack = () => {
    // Through the command when there is one, so the button does exactly what the menu and the keys do.
    if (getCommand('diagram.close')) runCommand('diagram.close')
    else closeDiagram().catch(reportFailure)
  }

  return (
    <Toolbar className="chrome-crumbs" aria-label="Diagram path" data-testid="diagram-breadcrumb">
      <ToolbarGroup>
        <Tooltip
          // Esc goes back too, once there is nothing else for it to cancel; the command has a chord of its own.
          content={
            <>
              {BACK} <Kbd chord="Escape" />
              {close.chord ? ' or' : null}
            </>
          }
          shortcut={close.chord}
          side="bottom"
        >
          <Button
            variant="ghost"
            icon={<ArrowUp />}
            className="chrome-crumbs__back"
            aria-label={BACK}
            disabled={close.registered && !close.enabled && !moving}
            onClick={goBack}
          />
        </Tooltip>
      </ToolbarGroup>
      <ToolbarGroup className="chrome-crumbs__trail">
        {trailParts(trail).map((part, i) => (
          <Fragment key={part.type === 'folded' ? 'folded' : (part.crumb.diagramId ?? 'root')}>
            {i > 0 && <ChevronRight className="chrome-crumbs__sep" aria-hidden="true" />}
            {part.type === 'folded' ? (
              <FoldedCrumbs crumbs={part.crumbs} />
            ) : part.crumb.levelsUp === 0 ? (
              <OpenCrumb crumb={part.crumb} />
            ) : (
              <AncestorCrumb crumb={part.crumb} />
            )}
          </Fragment>
        ))}
      </ToolbarGroup>
    </Toolbar>
  )
}

/** A diagram further up: pressing it collapses back to it. */
function AncestorCrumb({ crumb }: { crumb: TrailCrumb }) {
  return (
    <Tooltip content={`Back to ${crumb.name}`} side="bottom">
      <Button variant="ghost" className="chrome-crumbs__crumb" onClick={() => void climbTo(crumb).catch(reportFailure)}>
        {crumb.name}
      </Button>
    </Tooltip>
  )
}

/** The diagrams in the middle of a deep trail, behind one button. */
function FoldedCrumbs({ crumbs }: { crumbs: TrailCrumb[] }) {
  const items = (): MenuItem[] =>
    crumbs.map((crumb) => ({
      id: crumb.diagramId ?? 'root',
      label: crumb.name,
      onSelect: () => void climbTo(crumb).catch(reportFailure),
    }))
  return <MenuButton label="Diagrams in between" icon={<Ellipsis />} items={items} tooltipSide="bottom" />
}

/**
 * The diagram that is open: its name, which turns into a field when pressed, or when something else asks for
 * it (`useUI.renamingDiagram`, so that a command can start the rename; the store ends it when another diagram
 * comes onto the stage).
 */
function OpenCrumb({ crumb }: { crumb: TrailCrumb }) {
  const renaming = useUI((s) => s.renamingDiagram)
  const setRenaming = useUI((s) => s.setRenamingDiagram)
  const { button, began, ended } = useFocusBack(renaming)

  if (renaming) {
    return (
      <NameField
        name={crumb.name}
        label="Name of this diagram"
        className="chrome-crumbs__field"
        onFinish={(next, byKey) => {
          if (next && crumb.diagramId) useDoc.getState().renameSubDiagram(crumb.diagramId, next)
          ended(byKey)
          setRenaming(false)
        }}
      />
    )
  }

  return (
    <Tooltip content={<OpenCrumbWords name={crumb.name} />} side="bottom">
      <Button
        variant="ghost"
        className="chrome-crumbs__crumb chrome-crumbs__crumb--open"
        aria-current="location"
        // The visible name first, so speech and voice control match what is on screen.
        aria-label={`${crumb.name}. Rename this diagram`}
        ref={button}
        onClick={(e) => {
          began(e)
          setRenaming(true)
        }}
      >
        {crumb.name}
      </Button>
    </Tooltip>
  )
}
