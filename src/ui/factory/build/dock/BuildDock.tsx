import { X } from 'lucide-react'
import { drawingOfRun, graphOfRun, runNamesGraph, useRun } from '../../../../factory'
import { countFindings, readDrawing } from '../../../../factory/advice'
import { notMeantToRun } from '../../../../model/notMeantToRun'
import { restLine } from '../../picture/actions'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { IconButton, Switch } from '../../../kit'
import { HIDE_DOCK } from '../../shellWords'
import { runOr, useShellCommand } from '../../useShellCommand'
import { useBuild, useFindings } from '../store'
import { FixList } from './FixList'
import { runLine } from './rows'
import './dock.css'

/**
 * What the Build view puts in the dock under the stage (docs/design/ai-factory-spec.md, 8.6): "To fix". From
 * the top: how many things there are to fix, the switch "Show ideas" and the dock's close button; the lines
 * that read the drawing (`readDrawing`); one line about the run on the stage while there is one, in the
 * strip's own sentence; then the list of findings, each sentence with its fixes beside it. The region is the
 * shell's (`src/ui/factory/Dock.tsx`); this fills it.
 */
export function BuildDock() {
  const findings = useFindings()
  const showIdeas = useBuild((s) => s.showIdeas)
  const run = useRun((s) => s.run)
  const status = useRun((s) => s.status)
  const close = useShellCommand('factory.dock')
  // Words, not objects: a drag of a shape changes the document sixty times a second and these lines stay as they are.
  // The lines read the drawing as the stage shows it: another phase in hand is another drawing.
  useUI((s) => s.phaseHolds?.phase)
  const drawing = useDoc((s) => restLine(drawingOfRun(s.doc), graphOfRun()) ?? readDrawing(drawingOfRun(s.doc), graphOfRun()).join('\n'))
  const onStage = run !== null && (status === 'ready' || status === 'old')
  const fromRun = useDoc((s) => (onStage && run ? runLine(run, runNamesGraph(), !notMeantToRun(s.doc)) : ''))
  const { toFix } = countFindings(findings)

  return (
    <div className="build-dock" data-testid="build-dock">
      <div className="build-dock__head">
        <h2 className="build-dock__title">
          To fix{' '}
          <span className="build-dock__count" data-testid="build-dock-count">
            {toFix}
          </span>
        </h2>
        <Switch label="Show ideas" checked={showIdeas} onChange={(on) => useBuild.getState().setShowIdeas(on)} />
        <IconButton
          icon={<X />}
          label={HIDE_DOCK}
          size="sm"
          shortcut={close.chord}
          disabled={!close.enabled}
          data-testid="build-dock-close"
          onClick={() => runOr('factory.dock', () => useUI.getState().setDock({ open: false }))}
        />
      </div>
      <FixList>
        {/* The lines scroll with the list, whose rows they are: read on the way in, passed by the arrow keys. */}
        <div className="build-dock__lines" role="rowgroup" data-testid="build-dock-lines">
          {drawing.split('\n').map((line, index) => (
            <div key={index} role="row" className="build-dock__line">
              <span role="gridcell">{line}</span>
            </div>
          ))}
          {fromRun && (
            <div role="row" className="build-dock__line" data-testid="build-dock-run">
              <span role="gridcell">{fromRun}</span>
            </div>
          )}
        </div>
      </FixList>
    </div>
  )
}
