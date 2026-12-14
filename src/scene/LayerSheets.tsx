import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Group } from 'three'
import { useShallow } from 'zustand/react/shallow'
import { layerElevation } from '../model/layers'
import type { ID, Layer } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { useNameTabsOnStage } from '../ui/settings/layerNameChoices'
import { useSheetFit } from '../ui/settings/sheetFitChoices'
import { flatStageSpeaksNow } from '../ui/layerSign/speaks'
import { standAbout } from './layerMotion/field'
import { followLayerMotion } from './layerMotion/follow'
import { layerMotionFrame, onLayerMotion, sheetField, sheetSlide, sheetsOnTheirWay } from './layerMotion/motion'
import { TravelMarks } from './layerMotion/TravelMarks'
import { pageIsFilm } from './stage/cubeShown'
import { followFloors } from './stage/sheets/floorSelection'
import { GridPlane } from './stage/sheets/GridPlane'
import { followCut } from './stage/sheets/layerCut'
import { LayerSheet } from './stage/sheets/LayerSheet'
import { followActiveLayer, onLayerInHand } from './stage/sheets/pulse'
import { layerSheet } from './stage/sheets/sheetBox'
import { endStepBack, isSteppingBack, keepStepBackFor, startStepBack } from './stage/sheets/stepBack'
import { TAB } from './stage/sheets/tabSlide'
import { stageView } from './stage/viewState'

/**
 * When the frame callback of the sheets runs: after the camera's rig (stage/CameraRig.tsx) and before every
 * ordinary one. It tells the keeper of layers on their way which moment the frame is a picture of, and whoever
 * reads the keeper in that frame must come after it: the shapes, and the sheets too, which are this component's
 * own children and so subscribed before it. Not positive: that would take rendering away from react-three-fiber.
 */
const SHEETS_FRAME_PRIORITY = -0.25

/** What a sheet is handed of its layer, whether the layer is in the document or has just left it. */
const sheetOf = (layer: Layer) => ({ layerId: layer.id, name: layer.name, tint: layer.color, solid: layer.solid ?? 0, outlineOnly: layer.outlineOnly === true })

/** A sheet that has left has no name tab, and so no width to report. */
const noTab = { tabOffset: 0, tabRun: 0, onTabWidth: () => {} }

/**
 * The layers as you see them in space: in the 3D view every visible layer is a faint tinted sheet with a border and
 * a name tab (and, when the document has shadows switched on, the shadows of what stands on it); the active layer
 * also carries the grid. A hidden layer has no sheet but keeps its name tab, with an eye that shows it again
 * (stage/sheets/TabEye.tsx). With the sheets hidden every layer keeps its name tab and nothing else, unless a
 * person switched that off in Settings (stage/sheets/nameTabs.ts). A layer can make its sheet solid (`Layer.solid`): a floor that hides what lies under it. In the 2D view the sheets are gone and the grid is an endless whiteboard: no sheet is
 * drawn there, the active layer's neither (the flat view has no surface to light up; there the active layer is
 * told by its row in the pane and its name in the status bar, as it always was, and in AI factory by its words
 * on the page, src/ui/layerSign, while the other layers step back for a moment, stage/sheets/stepBack.ts).
 *
 * Only the name tabs take part in picking (a click makes that layer the active one; a press that is held shows
 * only that layer and the ones beneath it, stage/sheets/layerCut.ts): sheets, borders and grid let the pointer
 * through. Nothing here is animated by React: the sheets fade and the grid changes shape in frame
 * callbacks that follow the camera rig (see stage/viewState.ts) and the dive through the layers
 * (scene/layerDive.ts), so they are right in every frame, including the ones an exporter renders by hand.
 *
 * This is also where the stage hears of the cut and of the active layer changing: mounted in every view, flat
 * or 3D, with the sheets drawn or not, it tells the dive where the cut is, starts the pulse of a sheet whose
 * layer has just become the active one, and makes the other layers step back when that layer was asked for.
 * And it lets go of the selection a floor comes to hide (stage/sheets/floorSelection.ts).
 *
 * A layer that an act made is seen forming, one that an act removed closing, and the layers that stand at
 * another height for it sliding there (scene/layerMotion). What React must draw for it
 * is read from the keeper, which tells in the act's own microtask, so that it is committed before the act's
 * first frame: a sheet that forms wears the look of the sheet in hand, and a sheet that has left the document
 * is drawn a moment longer, as `layer-sheet-leaving`. The grid goes with the layer in hand: its group opens
 * with that layer's field and rides its slide.
 */
export function LayerSheets() {
  const layers = useDoc((s) => s.doc.layers)
  const elevations = useDoc(useShallow((s) => s.doc.layers.map((l) => layerElevation(s.doc, l.id))))
  // What a sheet fits is a person's choice (Settings): when it turns the boxes are asked anew.
  useSheetFit()
  const rects = useDoc(useShallow((s) => s.doc.layers.map((l) => layerSheet(s.doc, l.id))))
  const background = useDoc((s) => s.doc.settings.background)
  const showSheets = useDoc((s) => s.doc.settings.showLayerPlanes)
  // The names of the layers stay without the sheets, unless a person switched that off in Settings.
  const showTabs = useNameTabsOnStage()
  const showGrid = useDoc((s) => s.doc.settings.showGrid)
  const showShadows = useDoc((s) => s.doc.settings.showShadows)
  const gridSize = useDoc((s) => s.doc.settings.gridSize)
  const activeLayerId = useUI((s) => s.activeLayerId)
  // Which layer new shapes go on is the editor's business, like the selection and the grid: a picture or a clip
  // of the stage draws every sheet alike (docs/ARCHITECTURE.md §4.2).
  const exporting = useUI((s) => s.exporting)
  // Nor does a stage that is being presented: it shows what the exported clip shows, and a sheet that lights up
  // and pulses as a story steps from layer to layer would be the editor talking over the telling.
  const presenting = useUI((s) => s.presenting)
  // Nor a movie that plays with the interface hidden: the page is the film then, and Play shows what the file shows.
  const film = useUI(pageIsFilm)

  // The sheets of a motion: the ones that form, and the ones that have left the document and close.
  const onTheirWay = useSyncExternalStore(onLayerMotion, sheetsOnTheirWay)
  /** The sheet in hand, a field's light and the grid are the editor's: a picture, a clip, a presented stage and a movie that plays draw every sheet alike. */
  const editing = !exporting && !presenting && !film
  const grid = useRef<Group>(null)

  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    const redraw = () => invalidate()
    const stopCut = followCut(redraw)
    const stopPulse = followActiveLayer(redraw)
    // A shape that an act sent to another layer is seen travelling there (scene/layerMotion).
    const stopTravels = followLayerMotion(redraw)
    // Where the flat stage says the layer in hand (AI factory's flat view: the sign's own question, so that the
    // words and the step back come together or not at all) the others step back for a layer that was asked for
    // (`[` and `]`, a row of the pane, a new layer), never for one that only followed the selection or took the
    // place of a layer that went away: a drawing does not blink when it is clicked or walked.
    const stopStepBack = onLayerInHand((moment) => {
      if (moment.askedFor && flatStageSpeaksNow()) startStepBack(moment.layerId, moment.reducedMotion)
    })
    // What a floor hides is let go of: a shape selected before its layer went under one, and what a sweep takes.
    const stopFloors = followFloors()
    return () => {
      stopCut()
      stopPulse()
      stopTravels()
      stopStepBack()
      endStepBack()
      stopFloors()
    }
  }, [invalidate])

  // A picture, a clip and a presentation show every layer whole: a step back that is under way ends with them.
  useEffect(() => {
    if (exporting || presenting) endStepBack()
  }, [exporting, presenting])

  // The others step back for the layer in hand and for no other: a step that was running for another layer ends
  // whichever way the layer in hand changed (Tab or a press right after a layer key; the layer taken back).
  useEffect(() => keepStepBackFor(activeLayerId), [activeLayerId])

  // Every shape reads the step back in its own frame callback: frames come for as long as it runs.
  useFrame(({ invalidate: again }, delta) => {
    if (isSteppingBack()) again()
    // So does a shape on its way to another layer: frames come until it has been drawn at rest.
    // It is told how long the frame took, as the camera is: a course that goes with the view keeps the camera's time.
    if (layerMotionFrame(undefined, delta * 1000)) again()
    // The grid goes with the layer in hand, by the share of 3D: it opens with that layer's field (nothing of it
    // before the field shows) and rides its slide. In the flat view it is the whiteboard: whole, and where it is.
    if (!grid.current) return
    const spatial = 1 - stageView.flat
    const field = sheetField(activeLayerId)
    standAbout(grid.current, field && { origin: field.origin, reach: field.reach * spatial + (1 - spatial) }, sheetSlide(activeLayerId) * spatial)
    grid.current.visible = !field || field.strength > 0 || spatial < 1
  }, SHEETS_FRAME_PRIORITY)

  const [tabWidths, setTabWidths] = useState<Record<ID, number>>({})
  // One stable callback per layer, so a tab only reports when its width really changes.
  const [reporters] = useState(() => new Map<ID, (width: number) => void>())
  const reporterFor = (id: ID) => {
    let report = reporters.get(id)
    if (!report) {
      report = (width) => setTabWidths((was) => (was[id] === width ? was : { ...was, [id]: width }))
      reporters.set(id, report)
    }
    return report
  }

  // A hidden layer keeps its name tab on the stage, where it is shown again: the editor's own, like the active
  // sheet, so a picture, a clip and a presented stage have the tabs of the layers that show and no other.
  const hasTab = (layer: Layer) => layer.visible || editing

  const activeIndex = layers.findIndex((l) => l.id === activeLayerId)
  const active = activeIndex >= 0 ? layers[activeIndex] : undefined
  const activeElevation = activeIndex >= 0 ? elevations[activeIndex] : 0
  const visibleElevations = elevations.filter((_, i) => layers[i].visible)
  const floor = Math.min(activeElevation, ...visibleElevations)

  // Sheets on the same plane would stack their tabs on top of each other: line them up along the edge instead.
  const tabEnd = new Map<number, number>()
  // How long each of those queues is: a queue slides along its edge as one (stage/sheets/tabSlide.ts).
  const tabRun = new Map<number, number>()
  layers.forEach((layer, index) => {
    if (!hasTab(layer)) return
    const before = tabRun.get(elevations[index])
    tabRun.set(elevations[index], (before === undefined ? 0 : before + TAB.gap) + (tabWidths[layer.id] ?? 0))
  })

  return (
    <group name="layer-sheets">
      {showTabs &&
        layers.map((layer, index) => {
          if (!hasTab(layer)) return null
          const elevation = elevations[index]
          const tabOffset = tabEnd.get(elevation) ?? 0
          tabEnd.set(elevation, tabOffset + (tabWidths[layer.id] ?? 0) + TAB.gap)
          return (
            <LayerSheet
              key={layer.id}
              {...sheetOf(layer)}
              rect={rects[index]}
              elevation={elevation}
              background={background}
              active={editing && layer.id === activeLayerId}
              lit={editing && onTheirWay.forming.includes(layer.id)}
              gone={false}
              hidden={!layer.visible}
              bare={!showSheets}
              shadows={showShadows}
              index={index}
              tabOffset={tabOffset}
              tabRun={tabRun.get(elevation) ?? 0}
              onTabWidth={reporterFor(layer.id)}
            />
          )
        })}
      {/* The sheets that have left the document, as their last document had them, each drawn past every live sheet. */}
      {onTheirWay.leaving.map(({ layer, doc }, i) => (
        <LayerSheet
          key={`leaving:${layer.id}`}
          {...sheetOf(layer)}
          {...noTab}
          rect={layerSheet(doc, layer.id)}
          elevation={layerElevation(doc, layer.id)}
          background={doc.settings.background}
          active={false}
          lit={editing}
          gone
          hidden={false}
          bare={false}
          shadows={doc.settings.showShadows}
          index={layers.length + i}
        />
      ))}
      <group ref={grid} name="layer-grid">
        {showGrid && active && !film && (
          <GridPlane
            layerId={active.id}
            rect={rects[activeIndex]}
            step={gridSize}
            background={background}
            elevation={activeElevation}
            floor={floor}
            hasSheet={active.visible && showSheets}
          />
        )}
      </group>
      <TravelMarks />
    </group>
  )
}
