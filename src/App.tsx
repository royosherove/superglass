import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import {
  clampSidePanelWidth,
  setSidePanelWidth,
  SIDE_PANEL_MAX,
  SIDE_PANEL_MIN,
  SIDE_PANEL_STEP,
  sidePanelWidth,
  useSidePanelWidth,
} from './app/sidePanelWidth'
import { ExportDialog } from './export/ExportDialog'
import { SceneCanvas } from './scene/SceneCanvas'
import { useLeanInUse } from './store/shellChoice'
import { isBuiltInView, useUI } from './store/uiStore'
import { useShownSideTab } from './ui/agent/sideTabs'
import { Boundary } from './ui/Boundary'
import { footLineFailed, placeLineFailed, toolLineFailed, useRailAway, useToolLineStands } from './ui/chrome/leanStands'
import { CommandPalette } from './ui/CommandPalette'
import { ExamplesDialog } from './ui/ExamplesDialog'
import { Dock } from './ui/factory/Dock'
import { FactoryStrip } from './ui/factory/FactoryStrip'
import { Legend } from './ui/factory/Legend'
import { PlaybackBar } from './ui/factory/PlaybackBar'
import { StageCard } from './ui/factory/StageCard'
import { FACTORY_VIEW_INFO, viewName } from './ui/factory/views'
import { Welcome } from './ui/factory/Welcome'
import { FlowBar } from './ui/FlowBar'
import { isImeKey } from './ui/kit'
import { LayerSign } from './ui/layerSign/LayerSign'
import { FlagCount } from './ui/flags/FlagCount'
import { AgentSign } from './ui/agentSign/AgentSign'
import { Offers } from './ui/suggest/Offers'
import { VoiceOnStage } from './ui/voice/VoiceOnStage'
import { ModesOnStage } from './ui/modes/mount'
import { usePartsShown, useTakenByMode } from './ui/modes/parts'
import { StatesCard } from './ui/states/StatesCard'
import { SelectionToolbar } from './ui/SelectionToolbar'
import { ShortcutsDialog } from './ui/ShortcutsDialog'
import { SidePanel } from './ui/SidePanel'
import { sidePanelGivesWay, sidePanelHasRoom, useSidePanelOpen } from './ui/sidePanel/away'
import { ShowSideButton } from './ui/sidePanel/SideButtons'
import { StatusBar } from './ui/StatusBar'
import { Toasts } from './ui/Toasts'
import { ToolRail } from './ui/ToolRail'
import { TopBar } from './ui/TopBar'
import { DocTabs } from './ui/docTabs/Strip'
import { TutorialLayer, TutorialsDialog } from './ui/tutorials/mount'
import { ViewBar } from './ui/ViewBar'
import { WatchHover } from './ui/runWatch/WatchHover'
import { WatchWindow } from './ui/runWatch/WatchWindow'
import { WhatIsCard } from './ui/whatIs/WhatIsCard'
import { RunDebugCard } from './ui/runDebug/RunDebugCard'
import { WrapDialog } from './ui/wrap/WrapDialog'
import { BlockDialog } from './ui/blocks/BlockDialog'
import { TeamMenu } from './ui/teams/TeamMenu'
import { MoveIntoDialog } from './ui/moveInto/MoveIntoDialog'
import { CheckPictureDialog } from './ui/connectors/arrange/CheckPictureDialog'
import { BrandMakeDialog } from './ui/brandMake/BrandMakeDialog'
import { PutCopyDialog } from './ui/insideCopy/PutCopyDialog'
import { UpdateCopyDialog } from './ui/insideCopy/UpdateCopyDialog'
import { LegendColoursDialog } from './ui/legendColours/LegendColoursDialog'
import { ExportSeveralDialog } from './ui/exportSeveral/ExportSeveralDialog'
import { FactoryFoldersDialog } from './ui/openFactory/FactoryFoldersDialog'
import { AllRecentDialog } from './ui/recentAll/AllRecentDialog'
import { PutInMenu } from './ui/putIn/PutInMenu'
import { SetStateMenu } from './ui/setState/SetStateMenu'
import { MyShapesDialog } from './ui/myShapes/MyShapesDialog'
import { TraceDialog } from './ui/factory/traces/TraceDialog'
import { ExtensionsDialog } from './ui/extend/ExtensionsDialog'
import { ExtendGuideDialog } from './ui/extendGuide/ExtendGuideDialog'
import { ExplainDialog } from './ui/explain/ExplainDialog'
import { ExplainViewer } from './ui/explain/Viewer'
import { NoteDocDialog } from './ui/noteDoc/NoteDocDialog'
import { ConnectToDialog } from './ui/connectTo/ConnectToDialog'
import { TurnIntoDialog } from './ui/turnInto/TurnIntoDialog'
import { ChatHistoryDialog } from './ui/agent/history/ChatHistoryDialog'
import { ConnectDialog } from './ui/connect/ConnectDialog'
import { ForgetQuestion } from './ui/linked/ForgetQuestion'
import { KeptList } from './ui/linked/KeptList'
import { LinkedQuestion } from './ui/linked/LinkedQuestion'
import { SettingsDialog } from './ui/settings/SettingsDialog'
import { RoadmapSheet } from './ui/roadmap/RoadmapSheet'
import { DecisionsDialog } from './ui/decisions/DecisionsDialog'
import { CaseDialog } from './ui/case/CaseDialog'
import { DocumentDialog } from './ui/deliver/DocumentDialog'
import { ShapeOptionsDialog } from './ui/shapeOptions/ShapeOptionsDialog'
import { OfferCard } from './ui/extend/OfferCard'
import { PackCard } from './ui/packs/PackCard'
import { DialogsRegion } from './ui/update/DialogsRegion'
import { FilesUpdated } from './ui/update/filesUpdated'
import { UpdateCard } from './ui/update/UpdateCard'
import { useLeanLines } from './app/leanFolder'
import { NARROW_WINDOW, windowIsNarrow } from './app/narrowWindow'

function subscribeToNarrowWindow(onChange: () => void): () => void {
  const query = window.matchMedia?.(NARROW_WINDOW)
  query?.addEventListener('change', onChange)
  return () => query?.removeEventListener('change', onChange)
}

/**
 * In a narrow window the side panel would squeeze the stage until its floating bars collide, so it starts closed
 * there and floats over the stage when the user opens it (shell.css). That goes for the chat with an agent as for
 * the layers and the properties: narrowing the window puts the chat away, and its conversation and draft are kept.
 * What was open comes back when the window is wide again, unless the user chose other panels in the meantime; a
 * chat they opened in the narrow window stays open. It is the deed that "Hide side panel" does for a person,
 * written once: src/ui/sidePanel/away.ts.
 */
function useSidePanelGivesWayToStage(): void {
  const narrow = useSyncExternalStore(subscribeToNarrowWindow, windowIsNarrow)
  // Before the first paint, so a window that starts narrow never shows the panel for a frame.
  useLayoutEffect(() => {
    if (narrow) sidePanelGivesWay()
    else sidePanelHasRoom()
  }, [narrow])
}

/**
 * The left edge of the side panel. Drag it, or move it with the arrow keys, to make the panel wider or narrower;
 * a double-click puts the standard width back, and Escape in the middle of a drag abandons it. The panel has one
 * width whatever tab it shows (sidePanelWidth.ts), so it changes only when the person changes it here.
 */
function SideEdge() {
  const width = useSidePanelWidth()
  const edge = useRef<HTMLDivElement>(null)
  // Which pointer drags the edge, where it and the edge were when the drag began, and the width asked for then
  // (more than the edge's own in a window too narrow for it).
  const drag = useRef<{ pointerId: number; x: number; width: number; asked: number } | null>(null)

  // On the shell itself, whose grid lays the column out (shell.css), and before the first paint.
  useLayoutEffect(() => {
    edge.current?.closest<HTMLElement>('.app')?.style.setProperty('--side-w', `${width}px`)
  }, [width])

  // Escape in the middle of a drag abandons it, as it does every other drag in the app: the panel is as wide as
  // it was when the press began and nothing is remembered. A press of the mouse leaves the keyboard where it was,
  // so the key is caught here on its way down: it belongs to the drag, and must not go on to clear the selection
  // or leave the open diagram.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const from = drag.current
      if (!from || e.key !== 'Escape' || isImeKey(e)) return
      e.preventDefault()
      e.stopPropagation()
      // First of all: giving the pointer up below must not end the drag the usual way, which keeps the width.
      drag.current = null
      const el = edge.current
      el?.closest<HTMLElement>('.app')?.style.setProperty('--side-w', `${from.asked}px`)
      setSidePanelWidth(from.asked, { remember: false })
      // What is left of the gesture is nobody's: the pointer is no longer the edge's.
      if (el?.hasPointerCapture(from.pointerId)) el.releasePointerCapture(from.pointerId)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [])

  // The width the panel has on the screen: less than the one asked for in a window too narrow for it.
  const [shown, setShown] = useState(0)
  useLayoutEffect(() => {
    const side = edge.current?.parentElement
    if (!side || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => setShown(Math.round(side.getBoundingClientRect().width)))
    observer.observe(side)
    return () => observer.disconnect()
  }, [])
  const now = shown || width

  /**
   * Asks for a width and keeps the one that was given: a window too narrow for it shows the panel narrower, to
   * leave the stage its room (shell.css), and that is then the width the person chose.
   */
  const resize = (wanted: number, remember: boolean) => {
    const side = edge.current?.parentElement
    const app = side?.closest<HTMLElement>('.app')
    if (!side || !app) return
    app.style.setProperty('--side-w', `${clampSidePanelWidth(wanted)}px`)
    const given = clampSidePanelWidth(side.getBoundingClientRect().width)
    app.style.setProperty('--side-w', `${given}px`)
    setSidePanelWidth(given, { remember })
  }

  const startDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const side = e.currentTarget.parentElement
    if (e.button !== 0 || !side) return
    drag.current = { pointerId: e.pointerId, x: e.clientX, width: side.getBoundingClientRect().width, asked: sidePanelWidth() }
    // The edge keeps the pointer while it is over the stage, so the drag never reaches the diagram.
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const endDrag = () => {
    if (!drag.current) return
    drag.current = null
    setSidePanelWidth(sidePanelWidth())
  }

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const side = e.currentTarget.parentElement
    if (!side || e.metaKey || e.ctrlKey || e.altKey) return
    const from = side.getBoundingClientRect().width
    const wanted =
      e.key === 'ArrowLeft'
        ? from + SIDE_PANEL_STEP
        : e.key === 'ArrowRight'
          ? from - SIDE_PANEL_STEP
          : e.key === 'Home'
            ? SIDE_PANEL_MIN
            : e.key === 'End'
              ? SIDE_PANEL_MAX
              : null
    if (wanted === null) return
    e.preventDefault()
    resize(wanted, true)
  }

  return (
    <div
      ref={edge}
      className="app__side-edge"
      role="separator"
      aria-orientation="vertical"
      aria-label="Side panel width"
      aria-valuemin={SIDE_PANEL_MIN}
      aria-valuemax={SIDE_PANEL_MAX}
      aria-valuenow={now}
      aria-valuetext={`${now} pixels`}
      tabIndex={0}
      title="Drag to make the side panel wider or narrower. Double-click for the standard width."
      // The keyboard stays where it was: dragging the edge must not take Delete and the arrow keys from the stage.
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={startDrag}
      onPointerMove={(e) => {
        const from = drag.current
        if (from) resize(from.width + from.x - e.clientX, false)
      }}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
      onDoubleClick={() => resize(SIDE_PANEL_MIN, true)}
      onKeyDown={onKeyDown}
    />
  )
}

/**
 * App shell. Regions (see styles/shell.css):
 *
 *   ┌───────────────────────────── top bar ─────────────────────────────┐
 *   │ factory strip (AI factory only): view tabs, scenario, the run     │
 *   │ rail │                     stage                      │   side    │
 *   │      │  canvas + floating bars (selection, view, and   │ layers    │
 *   │      │  the flow bar or, in AI factory, the playback   │ inspector │
 *   │      │  bar and the open view's card)                  │ (or the   │
 *   │      ├────────────────────────────────────────────────┤ agent chat│
 *   │      │ dock (AI factory only; the open view's)         │ or the    │
 *   │      │                                                │ view's tab)│
 *   └──────────────────────────── status bar ───────────────────────────┘
 *
 * The two interfaces (docs/design/ai-factory-core.md, section 1): in Basic the strip, the dock, the playback bar
 * and the card are not mounted at all, so Basic is exactly what it was. Nor are the two shared cards that AI
 * factory has on the stage beside the view's own: the legend at the bottom left and the welcome card at the top
 * centre (docs/design/ai-factory-spec.md, 2.7 and 2.11).
 *
 * In the distraction-free build the top bar goes by a class (shell.css), laid while the mode has the bar away,
 * and the strip, the playback bar, the legend and the welcome card are not mounted: which part a mode keeps is
 * asked of src/ui/modes/parts.ts.
 *
 * In the simple UI (UI-v2) the top bar's cell holds the top line and the strip's cell the place line, each in
 * the place of the classic part and at its height, so the stage does not move for them; the strip of open
 * diagrams stands under the top line as it stands under the top bar, and the open drawings are rows under the
 * drawing's name as well. The two lines come
 * from a folder that is fetched when first wanted (src/app/leanFolder.ts): until it has come, the classic part
 * stands in each cell. Both lines stand in Basic too: while the simple UI is in use the window has the strip's
 * row in both of the app's interfaces (the class that lays the rows is `app--factory`), and in Basic that cell
 * holds the place line, or nothing until it has come, never the strip. What the app says stands at the right of
 * the place line there, and who has the voice is asked of src/ui/chrome/leanStands.ts: the strip's boundary
 * tells that file when the place line failed, and the pop-ups speak again. The status bar's cell holds the foot
 * line, at the cell's own height, or the status bar until the folder has come; its boundary tells the same file
 * when the foot line failed. Above the foot line the same cell holds the tool line for as long as that file says
 * that it stands, and a class makes the cell taller by it (shell.css), from the instant the simple UI is chosen:
 * the line's place is there before the folder has come. A tool line that fails tells the file through a
 * boundary of its own and is taken out with that boundary, so the cell is the foot line's alone again. The
 * rail's cell is not mounted while that file says that the rail is away (the simple UI in use, neither the foot
 * line nor the tool line failed, the open place without its classic bars): the tool line holds what the rail
 * gave, and a class gives the rail's width to the stage (shell.css).
 */
export default function App() {
  const theme = useUI((s) => s.theme)
  const showUI = useUI((s) => s.showUI)
  const topBarTaken = useTakenByMode('topBar')
  const shown = usePartsShown()
  const factory = useUI((s) => s.appMode === 'factory')
  const lean = useLeanInUse()
  const lines = useLeanLines(lean)
  const toolLineStands = useToolLineStands()
  const ToolLine = toolLineStands ? lines?.ToolLine : undefined
  const railAway = useRailAway()
  const factoryView = useUI((s) => s.factoryView)
  // The tab that is really on the screen: where a view has no tab of its own, "the view's tab" shows Design.
  const side = useShownSideTab()
  const agentOpen = side === 'agent'
  const sideVisible = useSidePanelOpen()
  const sideName = agentOpen ? 'Agent chat' : side === 'view' ? `${isBuiltInView(factoryView) ? FACTORY_VIEW_INFO[factoryView].name : viewName(factoryView)} panel` : 'Layers and properties'

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])
  useSidePanelGivesWayToStage()

  // No class for the tab that is open: the side column is the same width for every tab (SideEdge above).
  const className = ['app', factory || lean ? 'app--factory' : '', lean ? 'app--lean' : '', toolLineStands ? 'app--tool-line' : '', railAway ? 'app--no-rail' : '', showUI ? '' : 'app--stage-only', topBarTaken ? 'app--build-only' : '', sideVisible ? '' : 'app--no-side']
    .filter(Boolean)
    .join(' ')

  return (
    <div className={className}>
      <header className="app__top">
        <Boundary name="Top bar">{lines ? <lines.TopLine /> : <TopBar />}</Boundary>
        <Boundary name="Open diagrams">
          <DocTabs />
        </Boundary>
      </header>
      {(factory || lean) && shown('strip') && (
        <div className="app__strip">
          <Boundary name="Factory strip" onCatch={placeLineFailed}>
            {lines ? <lines.PlaceLine /> : factory ? <FactoryStrip /> : null}
          </Boundary>
        </div>
      )}
      {/* The simple UI does without the rail (src/ui/chrome/leanStands.ts). The rail's file stays in the first download all the same, for its sheet: AWS's door wears it where it hangs on the simple UI's list of shapes (src/ui/lean/AwsHolder.tsx). */}
      {!railAway && (
        <nav className="app__rail" aria-label="Tools and shapes">
          <Boundary name="Tools">
            <ToolRail />
          </Boundary>
        </nav>
      )}
      <main className="app__stage">
        <Boundary name="Stage">
          <SceneCanvas />
        </Boundary>
        <div className="app__overlay">
          <Boundary name="Selection toolbar">
            <SelectionToolbar />
          </Boundary>
          <WhatIsCard />
          <WatchHover />
          <ModesOnStage />
          {!lean && <LayerSign />}
          <FlagCount />
          <AgentSign />
          <Offers />
          <VoiceOnStage />
          <ShowSideButton />
          {showUI && (
            <>
              <Boundary name="Tutorial">
                <TutorialLayer />
              </Boundary>
              <Boundary name="View controls">
                <ViewBar />
              </Boundary>
              {/* The key to the marks of the states (bottom left): in every view, and only while a shape on the stage has a state. */}
              {shown('states') && (
                <Boundary name="States">
                  <StatesCard />
                </Boundary>
              )}
              {factory ? (
                <>
                  {shown('playbackBar') && (
                    <Boundary name="Playback controls">
                      <PlaybackBar />
                    </Boundary>
                  )}
                  {/* The card that steps a piece of work stands on the playback bar, and after it for the keyboard: a tutorial's card and the bars keep their places in the order of Tab. */}
                  <RunDebugCard />
                  <Boundary name="View card">
                    <StageCard />
                  </Boundary>
                  {/* The legend (bottom left) and the welcome card (top centre): shared, the same in every view. */}
                  {shown('legend') && (
                    <Boundary name="Legend">
                      <Legend />
                    </Boundary>
                  )}
                  {shown('welcome') && (
                    <Boundary name="Welcome card">
                      <Welcome />
                    </Boundary>
                  )}
                  {/* The watch window of a paused breakpoint: after every bar, drawn over what it lies on; it has its own boundary. */}
                  <WatchWindow />
                </>
              ) : (
                <Boundary name="Flow controls">
                  <FlowBar />
                </Boundary>
              )}
            </>
          )}
          <Boundary name="Picture viewer">
            <ExplainViewer />
          </Boundary>
        </div>
      </main>
      {factory && shown('dock') && (
        <div className="app__dock">
          <Boundary name="Dock">
            <Dock />
          </Boundary>
        </div>
      )}
      <aside className="app__side" aria-label={sideName}>
        <SidePanel />
        {/* After the panel, so that Tab reaches the tabs and the panel's own controls first. */}
        <SideEdge />
      </aside>
      <footer className="app__status">
        {ToolLine && (
          <Boundary name="Tool line" onCatch={toolLineFailed}>
            <ToolLine />
          </Boundary>
        )}
        <Boundary name="Status bar" onCatch={footLineFailed}>
          {lines ? <lines.FootLine /> : <StatusBar />}
        </Boundary>
      </footer>
      <DialogsRegion>
        <CommandPalette />
        <ShortcutsDialog />
        <ExamplesDialog />
        <ExportDialog />
        <ExportSeveralDialog />
        <WrapDialog />
        <BlockDialog />
        <MoveIntoDialog />
        <PutCopyDialog />
        <UpdateCopyDialog />
        <AllRecentDialog />
        <FactoryFoldersDialog />
        <LegendColoursDialog />
        <CheckPictureDialog />
        <BrandMakeDialog />
        <MyShapesDialog />
        <TraceDialog />
        <TutorialsDialog />
        <ExtensionsDialog />
        <ExtendGuideDialog />
        <ExplainDialog />
        <NoteDocDialog />
        <ConnectToDialog />
        <TurnIntoDialog />
        <PutInMenu />
        <TeamMenu />
        <SetStateMenu />
        <ChatHistoryDialog />
        <ConnectDialog />
        <SettingsDialog />
        <LinkedQuestion />
        <KeptList>
          <ForgetQuestion />
        </KeptList>
        <RoadmapSheet />
        <DecisionsDialog />
        <DocumentDialog />
        <CaseDialog />
        <ShapeOptionsDialog />
      </DialogsRegion>
      <OfferCard />
      <PackCard />
      <UpdateCard />
      <FilesUpdated />
      <Toasts />
    </div>
  )
}
