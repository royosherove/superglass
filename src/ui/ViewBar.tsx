import { Grid3x3, Magnet, Maximize, Minus, Plus, ScanSearch } from 'lucide-react'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { CommandButton, CommandIconButton } from './chrome/CommandButton'
import { DiagramBreadcrumb } from './chrome/DiagramBreadcrumb'
import { PerspectiveIcon } from './chrome/PerspectiveIcon'
import { Toolbar, ToolbarGroup } from './kit'
import { StageModeButtons } from './modes/ModeButtons'
import { usePartsShown } from './modes/parts'
import { VisitedCorner } from './visited/Corner'
import './chrome/chrome.css'

/** The four fixed viewpoints of the 3D view, 3ds Max style. */
const PRESETS = [
  { command: 'view.top', text: 'Top', label: 'Look straight down, like the 2D view' },
  { command: 'view.front', text: 'Front', label: 'Look from the front' },
  { command: 'view.side', text: 'Side', label: 'Look from the side' },
  { command: 'view.iso', text: 'Iso', label: 'Look from a corner, at an angle' },
]

/**
 * What the chrome floats over the stage: the view controls in the bottom-right corner and, while the diagram
 * inside a shape is open, the breadcrumb in the top-left one.
 *
 * The lower bar (grid, fit, zoom) is the same in both views so its buttons never move; the 3D view adds a
 * second bar above it for the camera. Beside the lower bar, on its row, stand "Full screen" and "Present"
 * (./modes/ModeButtons.tsx says which mode's button stands where). On a very narrow stage the lower bar sheds
 * its grid and fit groups (chrome.css) rather than run into the flow bar, which shares the bottom edge.
 *
 * The simple UI (UI-v2) takes the bars and Basic's two arrows off the drawing unless the open place has its
 * classic bars (./modes/parts.ts). The breadcrumb always stands: it alone draws the field of "Rename this
 * diagram" and the buttons to a level in between.
 */
export function ViewBar() {
  const viewMode = useUI((s) => s.viewMode)
  const projection = useUI((s) => s.projection)
  const zoomPercent = useUI((s) => s.zoomPercent)
  const showGrid = useDoc((s) => s.doc.settings.showGrid)
  const snapToGrid = useDoc((s) => s.doc.settings.snapToGrid)
  const shown = usePartsShown()

  if (!shown('viewBar')) return <DiagramBreadcrumb />
  return (
    <>
      <VisitedCorner />
      <DiagramBreadcrumb />
      <div className="chrome-viewbar">
        <StageModeButtons />
        <div className="chrome-viewbar__stack">
          {viewMode === '3d' && (
            <Toolbar className="chrome-viewbar__bar" aria-label="Camera">
              <ToolbarGroup className="chrome-viewbar__presets">
                {PRESETS.map((preset) => (
                  <CommandButton
                    key={preset.command}
                    command={preset.command}
                    label={preset.label}
                    aria-label={`${preset.text} view`}
                    variant="ghost"
                    size="sm"
                    className="chrome-viewbar__preset"
                  >
                    {preset.text}
                  </CommandButton>
                ))}
              </ToolbarGroup>
              <ToolbarGroup>
                <CommandIconButton
                  command="view.projection"
                  icon={<PerspectiveIcon />}
                  label="Perspective, like a camera"
                  pressed={projection === 'perspective'}
                />
              </ToolbarGroup>
            </Toolbar>
          )}
          <Toolbar className="chrome-viewbar__bar" aria-label="Zoom and grid">
            <ToolbarGroup className="chrome-viewbar__grid">
              <CommandIconButton command="view.grid" icon={<Grid3x3 />} label="Grid" toggle={showGrid} />
              <CommandIconButton command="view.snap" icon={<Magnet />} label="Snap to grid" toggle={snapToGrid} />
            </ToolbarGroup>
            <ToolbarGroup className="chrome-viewbar__fit">
              <CommandIconButton command="view.fit" icon={<Maximize />} label="Zoom to fit" />
              <CommandIconButton command="view.fitSelection" icon={<ScanSearch />} label="Zoom to selection" />
            </ToolbarGroup>
            <ToolbarGroup className="chrome-viewbar__zooms">
              <CommandIconButton command="view.zoomOut" icon={<Minus />} label="Zoom out" />
              <CommandButton
                command="view.fit"
                label="Zoom to fit"
                aria-label={`Zoom ${zoomPercent}%. Zoom to fit`}
                variant="ghost"
                size="sm"
                className="chrome-viewbar__zoom"
              >
                {zoomPercent}%
              </CommandButton>
              <CommandIconButton command="view.zoomIn" icon={<Plus />} label="Zoom in" />
            </ToolbarGroup>
          </Toolbar>
        </div>
      </div>
    </>
  )
}
