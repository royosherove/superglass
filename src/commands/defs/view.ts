import { NOT_BUNDLED } from '../../api/bundlesSaid'
import { nameInMarksWhole } from '../../api/labelSaid'
import { whyNoCable } from '../../geometry/routing'
import { backgroundOf } from '../../model/backgroundOf'
import { BACKGROUNDS } from '../../model/defaults'
import type { ID } from '../../model/types'
import { bridge } from '../../scene/bridge'
import { CANVAS_COLOUR } from '../../scene/overlay/showProperties'
import { useDoc } from '../../store/docStore'
import { stands } from '../../store/stands'
import { hiddenByPerson, useUI } from '../../store/uiStore'
import type { ViewPreset } from '../../store/uiStore'
import { shownSideTab } from '../../ui/agent/sideTabs'
import { arrowsMoveViewHere } from '../../ui/chrome/leanPlace'
import { staysHiddenSays } from '../../ui/chrome/statusText'
import { phaseOnStage, phaseShowsAll } from '../../ui/phases/hold'
import { everythingOf, NAME_ROOM_ALONE, shortName } from '../../ui/phases/words'
import { goToView, nextViewName } from '../../ui/inspector/views'
import { shapesWithOwnLabel } from '../../ui/look/edits'
import { labelsSayWithOwn } from '../../ui/look/words'
import { sidePanelOnScreen, toggleSidePanel } from '../../ui/sidePanel/away'
import { SIDE_PANEL } from '../../ui/sidePanel/words'
import { LARGER_TEXT_TITLE, SMALLER_TEXT_TITLE } from '../../ui/settings/textSizeCommands'
import { setCanvasColour } from '../canvasColour'
import { currentDoc, keyHint, toast } from '../context'
import type { CommandDef } from '../meta'
import { shortcutLabel } from '../registry'
import { shellSwitchCommands } from '../shellSwitch'
import { windowBackCommands } from '../windowBack'
import { BUNDLE_HINT, BUNDLE_TITLE } from './bundleWords'
import { LAYERS_APART_TITLE } from './layersApartWords'
import { themeCommands } from './themes'

/** Screen pixels one press of an arrow key pans the view. */
export const PAN_STEP = 80
export const ORBIT_STEP = 15
export const ZOOM_STEP = 1.25
/** Saved views with a shortcut of their own (Alt+1 … Alt+9). */
const SAVED_VIEW_SLOTS = 9

function hasCamera(): boolean {
  return bridge.camera !== null
}

function in3d(): boolean {
  return useUI.getState().viewMode === '3d'
}

function nothingSelected(): boolean {
  const { selection } = useUI.getState()
  return selection.nodeIds.length === 0 && selection.edgeIds.length === 0
}

/** True when the arrow keys have no shape to nudge: they move the view instead, also while a connector is selected. */
function noShapeSelected(): boolean {
  return useUI.getState().selection.nodeIds.length === 0
}

/**
 * Makes sure the stage is in the 3D view: preset viewpoints and tilted poses only exist there. The camera
 * rig follows the view mode at once, so the camera can be given its new place straight afterwards.
 */
function enter3d(): void {
  const ui = useUI.getState()
  if (ui.viewMode !== '3d') ui.setViewMode('3d')
}

function lookFrom(preset: ViewPreset): void {
  enter3d()
  bridge.camera?.setView(preset)
}

function presetCommand(preset: ViewPreset, title: string, key: string, keywords: string, hint: string): CommandDef {
  return {
    id: `view.${preset}`,
    title,
    group: 'View',
    keys: [key],
    keywords: `${keywords} camera look from angle viewpoint preset 3d`,
    run: () => lookFrom(preset),
    enabled: hasCamera,
    meta: { hint },
  }
}

type Way = 'left' | 'right' | 'up' | 'down'
export const WAYS: Array<{ id: Way; key: string; x: number; y: number }> = [
  { id: 'left', key: 'ArrowLeft', x: -1, y: 0 },
  { id: 'right', key: 'ArrowRight', x: 1, y: 0 },
  { id: 'up', key: 'ArrowUp', x: 0, y: -1 },
  { id: 'down', key: 'ArrowDown', x: 0, y: 1 },
]

/** Moves the view one step of an arrow key the way `way` points; nothing where no camera is on the stage. */
export function panOneStep(way: (typeof WAYS)[number]): void {
  bridge.camera?.panBy(way.x * PAN_STEP, way.y * PAN_STEP)
}

function panCommand(way: (typeof WAYS)[number]): CommandDef {
  return {
    id: `view.pan.${way.id}`,
    title: `Pan ${way.id}`,
    group: 'View',
    // The same keys nudge the selected shapes; these answer when there is no shape for them to nudge, and where
    // a run is watched in the simple UI, where the arrows move the view whatever is selected (./readArrows.ts).
    keys: [way.key],
    keywords: 'scroll move view camera slide arrow',
    repeat: true,
    run: () => panOneStep(way),
    enabled: () => hasCamera() && (noShapeSelected() || arrowsMoveViewHere()),
    meta: { family: { id: 'view.pan', title: 'Pan the view (with no shape selected)' } },
  }
}

function orbitCommand(way: (typeof WAYS)[number]): CommandDef {
  return {
    id: `view.orbit.${way.id}`,
    title: `Orbit ${way.id}`,
    group: 'View',
    keys: [`Alt+Shift+${way.key}`],
    keywords: 'rotate turn spin camera around tilt 3d',
    repeat: true,
    run: () => bridge.camera?.orbitBy(way.x * ORBIT_STEP, way.y * ORBIT_STEP),
    enabled: () => hasCamera() && in3d(),
    meta: { family: { id: 'view.orbit', title: 'Orbit the 3D view in 15° steps' } },
  }
}

function settingCommand(
  id: string,
  title: string,
  keywords: string,
  key: string | undefined,
  read: () => boolean,
  write: (on: boolean) => void,
  hint?: string | (() => string | undefined),
  sheetTitle?: string,
): CommandDef {
  return {
    id,
    title,
    group: 'View',
    keys: key ? [key] : undefined,
    keywords: `${keywords} show hide toggle`,
    run: () => write(!read()),
    checked: read,
    meta: hint || sheetTitle ? { hint, sheetTitle } : undefined,
  }
}

function backgroundCommand(preset: (typeof BACKGROUNDS)[number]): CommandDef {
  return {
    id: `view.background.${preset.id}`,
    title: `${CANVAS_COLOUR}: ${preset.name}`,
    group: 'View',
    keywords: `backdrop colour color canvas stage paper ${preset.id}`,
    run: () => setCanvasColour(preset.color),
    checked: () => backgroundOf(currentDoc()).toLowerCase() === preset.color.toLowerCase(),
    meta: { swatch: preset.color },
  }
}

function saveView(): void {
  const camera = bridge.camera
  if (!camera) return
  const views = currentDoc().views
  // The lowest "View n" that is free, as the panel's button names it: never two views with one name.
  const name = nextViewName(views)
  const id = useDoc.getState().saveView(name, camera.getPose())
  if (!stands(id)) return
  // The place the view has after the save: while a drawing is presented it is laid after the slide in hand (../slides.ts).
  const slot = currentDoc().views.findIndex((view) => view.id === id) + 1
  const recall = slot <= SAVED_VIEW_SLOTS ? shortcutLabel(`view.saved.${slot}`) : undefined
  toast(`Saved this view as ${nameInMarksWhole(name)}.${recall ? ` Press ${recall} to come back to it.` : ''}`, 'success')
}

/** The same trip the saved view's button in the panel makes: into the view it was saved in, then to its camera. */
function goToSavedView(slot: number): void {
  const view = currentDoc().views[slot - 1]
  if (view) void goToView(view)
}

function savedViewCommand(slot: number): CommandDef {
  return {
    id: `view.saved.${slot}`,
    title: `Go to saved view ${slot}`,
    group: 'View',
    keys: [`Alt+${slot}`],
    keywords: 'camera bookmark recall restore viewpoint',
    run: () => goToSavedView(slot),
    enabled: () => hasCamera() && currentDoc().views.length >= slot,
    meta: {
      family: { id: 'view.saved', title: 'Go to a saved view' },
      hint: () => currentDoc().views[slot - 1]?.name,
    },
  }
}

/**
 * The second line of the drawing's two zoom rows: whose the zoom is, and the command for who pressed the key every
 * other page answers with larger words: here that key makes the diagram larger.
 */
function zoomIsTheDrawings(forTheWords: string): string {
  return `The drawing. For the words of menus and panels: ${forTheWords}`
}

export function viewCommands(): CommandDef[] {
  const settings = () => currentDoc().settings
  const update = useDoc.getState().updateSettings
  return [
    {
      id: 'view.fit',
      title: 'Zoom to fit',
      group: 'View',
      keys: ['1'],
      keywords: 'all everything frame whole diagram extents reset home',
      run: () => bridge.camera?.fit('all'),
      enabled: hasCamera,
    },
    {
      id: 'view.2d',
      title: '2D view',
      group: 'View',
      keys: ['2'],
      keywords: 'flat top down whiteboard plan mode two dimensional',
      run: () => useUI.getState().setViewMode('2d'),
      checked: () => !in3d(),
    },
    {
      id: 'view.3d',
      title: '3D view',
      group: 'View',
      keys: ['3'],
      keywords: 'space perspective layers stacked mode three dimensional walk around',
      run: () => useUI.getState().setViewMode('3d'),
      checked: in3d,
    },
    {
      id: 'view.toggleMode',
      title: 'Switch between 2D and 3D',
      group: 'View',
      keys: ['`'],
      keywords: 'flip mode toggle flat space',
      run: () => useUI.getState().setViewMode(in3d() ? '2d' : '3d'),
    },
    presetCommand('top', 'Top view', '4', 'above plan overhead', 'Straight down, like the 2D view'),
    presetCommand('front', 'Front view', '5', 'elevation face', 'Level with the layers, from the front'),
    presetCommand('side', 'Side view', '6', 'elevation profile right left', 'Level with the layers, from the side'),
    presetCommand('iso', 'Isometric view', '7', 'corner three quarter diagonal axonometric', 'From a corner, looking down'),
    {
      id: 'view.fitSelection',
      title: 'Zoom to selection',
      group: 'View',
      keys: ['F'],
      keywords: 'frame focus selected find centre center',
      // With nothing selected there is still something sensible to frame: everything.
      run: () => bridge.camera?.fit(nothingSelected() ? 'all' : 'selection'),
      enabled: hasCamera,
      meta: { hint: 'Or to everything, when nothing is selected' },
    },
    {
      id: 'view.zoomIn',
      title: 'Zoom in',
      group: 'View',
      // With Shift as well: that is how Mod and plus is typed on most keyboards, and the browser would zoom the page.
      keys: ['=', 'Shift+=', 'Mod+=', 'Shift+Mod+='],
      keywords: 'closer bigger magnify plus',
      repeat: true,
      run: () => bridge.camera?.zoomBy(ZOOM_STEP),
      enabled: hasCamera,
      meta: { hint: zoomIsTheDrawings(LARGER_TEXT_TITLE) },
    },
    {
      id: 'view.zoomOut',
      title: 'Zoom out',
      group: 'View',
      keys: ['-', 'Mod+-', 'Shift+Mod+-'],
      keywords: 'further smaller minus',
      repeat: true,
      run: () => bridge.camera?.zoomBy(1 / ZOOM_STEP),
      enabled: hasCamera,
      meta: { hint: zoomIsTheDrawings(SMALLER_TEXT_TITLE) },
    },
    {
      id: 'view.zoomReset',
      title: 'Zoom to 100%',
      group: 'View',
      keys: ['Mod+0', '0', 'Shift+Mod+0'],
      keywords: 'actual size reset one hundred percent default',
      run: () => bridge.camera?.zoomTo(100),
      enabled: hasCamera,
    },
    ...WAYS.map(panCommand),
    ...WAYS.map(orbitCommand),
    {
      id: 'view.projection',
      title: '3D without perspective',
      group: 'View',
      keys: ['Shift+O'],
      keywords: 'perspective parallel camera lens flat isometric toggle',
      run: () => {
        const ui = useUI.getState()
        ui.setProjection(ui.projection === 'perspective' ? 'orthographic' : 'perspective')
      },
      enabled: in3d,
      checked: () => useUI.getState().projection === 'orthographic',
      meta: { hint: 'No perspective: parallel lines stay parallel' },
    },
    settingCommand(
      'view.dive',
      // The words of the switch in the layers panel and of the View menu: one name for the setting everywhere.
      'Fade layers as you zoom through them',
      'dive ghost fade zoom pass through storeys floors x-ray see inside explain walk down',
      'Shift+V',
      () => useUI.getState().dive,
      (on) => useUI.getState().setDive(on),
      'In 3D, a layer you zoom past turns into a ghost',
    ),
    // The companion of the dive: with both on, each layer hands over to the one below as the camera comes down.
    settingCommand(
      'view.reveal',
      'Reveal lower layers as you zoom in',
      'appear into view fog of war hidden unseen below underneath next deep deeper enough through uncover unveil discover gradually storeys floors explain present',
      undefined,
      () => useUI.getState().reveal,
      (on) => useUI.getState().setReveal(on),
      'In 3D, a layer appears once you zoom down to it',
    ),
    settingCommand(
      'view.grid',
      'Show grid',
      'lines dots squares',
      'G',
      () => settings().showGrid,
      (on) => update({ showGrid: on }),
      undefined,
      'Show or hide the grid',
    ),
    settingCommand(
      'view.snap',
      'Snap to grid',
      'snapping align magnet',
      'Shift+G',
      () => settings().snapToGrid,
      (on) => update({ snapToGrid: on }),
      undefined,
      'Snap to grid, on or off',
    ),
    settingCommand(
      'view.sheets',
      'Show layer sheets',
      'planes floors plates surfaces',
      'Alt+U',
      () => settings().showLayerPlanes,
      (on) => {
        update({ showLayerPlanes: on })
        // The flat view draws no sheet: the switch changes nothing a person sees there, so it says what it did.
        if (!in3d()) toast(`Layer sheets ${on ? 'on' : 'off'}. They show in 3D.`)
      },
      'The translucent sheet under each layer',
    ),
    settingCommand(
      'view.shadows',
      'Show shadows',
      'shade drop shadow light depth',
      'Shift+W',
      () => settings().showShadows,
      (on) => update({ showShadows: on }),
      'Shapes cast soft shadows in the 3D view',
    ),
    settingCommand(
      'view.bundles',
      BUNDLE_TITLE,
      'bundle cable curved wires group',
      undefined,
      () => settings().bundles === true,
      (on) => {
        update({ bundles: on ? true : undefined })
        // The stage routes this drawing for its next frame: asked here first, the routes are worked out once.
        const cause = on ? whyNoCable(currentDoc()) : null
        if (cause) toast(NOT_BUNDLED[cause])
      },
      BUNDLE_HINT,
    ),
    settingCommand(
      'view.layersApart',
      LAYERS_APART_TITLE,
      'stack floors separate spread side by side overlap',
      undefined,
      () => settings().layersApart === true,
      (on) => update({ layersApart: on ? true : undefined }),
    ),
    settingCommand(
      'view.labels',
      'Labels face the camera',
      // "Lie flat" is the other choice in the properties panel: typed here it has to find this switch.
      'text names billboard flat lie lying upright readable',
      'Shift+B',
      () => settings().labelMode === 'billboard',
      (on) => update({ labelMode: on ? 'billboard' : 'flat' }),
      // The switch is found by the name of either state, so its row says which one the diagram is in. With the
      // labels flat already, "lie flat" and Enter stands them up: the row has to have said that they lie flat.
      // And, only while a shape shows its name its own way whatever this switch says, how many do.
      () => labelsSayWithOwn(settings().labelMode === 'billboard' ? 'Now they do, instead of lying flat on their shapes' : 'Now they lie flat on their shapes', shapesWithOwnLabel(currentDoc())),
    ),
    // The readable names (src/scene/names): a name too small to read is drawn once more at a size that can be.
    // This browser's switch, the same in Basic and in AI factory: kept over a reload, not in the document, so
    // not undone. Off, nothing of the names is on the stage and it is drawn as it was before there were any.
    // Made as every other switch of View is, so that the palette finds it by "hide", "show" and "toggle" too.
    settingCommand(
      'view.names',
      'Readable names',
      'names labels read small zoom text size',
      'Alt+N',
      () => useUI.getState().names,
      (on) => {
        useUI.getState().setNames(on)
        toast(on ? 'Names smaller than 11 pixels are drawn at 11.' : 'Names are drawn as the diagram has them.')
      },
      'Names smaller than 11 pixels are drawn at 11',
    ),
    settingCommand(
      'view.gizmo',
      'Show the move arrows',
      'axis arrows transform handles 3d',
      'W',
      () => useUI.getState().gizmo,
      (on) => useUI.getState().setGizmo(on),
      'Arrows on the selection for moving it along one axis in 3D',
      'Show or hide the move arrows',
    ),
    {
      id: 'view.showOnlySelection',
      title: 'Show only the selection',
      group: 'View',
      keys: ['Alt+Q'],
      keywords: 'isolate hide the rest others everything else solo filter narrow just these alone focus unselected',
      run: showOnlySelection,
      enabled: () => showingOnly() || selectionToShow().length > 0,
      checked: showingOnly,
      meta: { hint: 'Hides everything else. Again to show it all' },
    },
    {
      id: 'view.showAll',
      title: 'Show everything',
      group: 'View',
      keys: ['Alt+Shift+Q'],
      keywords: 'all unhide bring back reveal whole diagram end isolate unfilter restore hidden shapes',
      run: showEverything,
      enabled: somethingToBringBack,
      meta: { hint: 'Brings back what “Show only the selection” took off the stage', unavailable: () => phaseShowsAll() ?? 'Everything is showing' },
    },
    {
      id: 'view.ui',
      title: 'Hide or show the panels and bars',
      group: 'View',
      keys: ['Mod+\\'],
      keywords: 'hide chrome panels toolbars zen presentation present clean distraction free full stage only',
      run: () => {
        const ui = useUI.getState()
        const hiding = ui.showUI
        ui.setShowUI(!hiding)
        // With every panel gone there is nothing left to click: say how to get back.
        if (hiding) toast(`The interface is hidden. Press ${shortcutLabel('view.ui') ?? 'the same keys'} to bring it back.`)
      },
      checked: () => useUI.getState().showUI,
      meta: { hint: 'Only the stage stays; the same keys bring everything back' },
    },
    {
      // The whole side panel, before its two parts: hidden and brought back as it was (src/ui/sidePanel/away.ts).
      id: SIDE_PANEL.command,
      title: SIDE_PANEL.title,
      group: 'View',
      keys: ['Alt+\\'],
      keywords: SIDE_PANEL.keywords,
      run: toggleSidePanel,
      enabled: notPresenting,
      checked: sidePanelOnScreen,
      meta: { hint: SIDE_PANEL.hint, names: SIDE_PANEL.names, unavailable: SIDE_PANEL.whilePresenting },
    },
    {
      // The same command from inside a text field: the chat's message box above all, where J and a click on
      // "Agent" put the keyboard. It is separate because `allowInInputs` applies to all of a command's keys, and
      // only a chord with Mod may run where a key types.
      id: `${SIDE_PANEL.command}.fromField`,
      title: SIDE_PANEL.title,
      group: 'View',
      keys: ['Alt+Mod+\\'],
      hidden: true,
      allowInInputs: true,
      run: toggleSidePanel,
      enabled: notPresenting,
    },
    {
      id: 'view.panel.layers',
      title: 'Show layers panel',
      group: 'View',
      keys: ['Alt+X'],
      keywords: 'sidebar hide toggle',
      run: () => showPanel('layers'),
      checked: () => panelShown('layers'),
    },
    {
      id: 'view.panel.inspector',
      title: 'Show properties panel',
      group: 'View',
      keys: ['Alt+C'],
      keywords: 'inspector sidebar style settings hide toggle',
      run: () => showPanel('inspector'),
      checked: () => panelShown('inspector'),
    },
    ...windowBackCommands(),
    ...shellSwitchCommands(),
    {
      // The look of the interface. (What the shapes are drawn with is the shape theme: see ./themes.ts.)
      id: 'view.theme',
      title: 'Switch between dark and light',
      group: 'View',
      keywords: 'theme interface mode appearance night day colours',
      run: () => {
        const ui = useUI.getState()
        ui.setTheme(ui.theme === 'dark' ? 'light' : 'dark')
      },
      meta: { hint: () => (useUI.getState().theme === 'dark' ? 'To light' : 'To dark') },
    },
    ...BACKGROUNDS.map(backgroundCommand),
    ...themeCommands(),
    {
      id: 'view.saveView',
      title: 'Save this view',
      group: 'View',
      keys: ['Alt+Shift+S'],
      keywords: 'camera bookmark remember viewpoint store',
      run: saveView,
      enabled: hasCamera,
      meta: { hint: 'The first nine get a shortcut each' },
    },
    ...Array.from({ length: SAVED_VIEW_SLOTS }, (_, i) => savedViewCommand(i + 1)),
  ]
}

/* ---------------------------------------------------------------- show only */

/** Whether a person or a story is showing only some shapes. A phase that holds the stage alone is not that: nothing was put out of sight. */
function showingOnly(): boolean {
  const ui = useUI.getState()
  return ui.shownNodeIds !== null && ui.shownBy !== 'phase'
}

/** Whether "Show everything" has something to bring back: what "show only" took off the stage, or a layer an agent set aside on this page. */
function somethingToBringBack(): boolean {
  return showingOnly() || useUI.getState().asideLayerIds.length > 0
}

/** The shapes "show only the selection" would keep: the selected ones, and both ends of every selected connector. */
function selectionToShow(): ID[] {
  const doc = currentDoc()
  const { selection } = useUI.getState()
  const ids = new Set<ID>(selection.nodeIds.filter((id) => doc.nodes[id]))
  for (const id of selection.edgeIds) {
    const edge = doc.edges[id]
    if (!edge) continue
    ids.add(edge.source.nodeId)
    ids.add(edge.target.nodeId)
  }
  return [...ids]
}

function shapeCount(count: number): string {
  return `${count} ${count === 1 ? 'shape' : 'shapes'}`
}

/** Said in the place of "Showing everything again" where a layer that the person hid in this window stays hidden: not everything shows. */
const SHOW_ONLY_OFF = 'Show only is off.'

/** Brings back everything "show only" took off the stage (ARCHITECTURE.md section 4.17). */
export function showEverything(): void {
  bringBackBut([])
}

/**
 * Escape's way out of "show only": as `showEverything`, but the layers that the person hid in this window
 * themselves stay hidden and stay theirs. They hid a layer to work under it, and Escape lets go of one thing.
 * What is said then names what stays and the way back, and not a count of shapes that are not all there.
 */
export function showEverythingButHiddenByHand(): void {
  bringBackBut(hiddenByPerson(useUI.getState()))
}

/** What "show only" hid and what an agent hid on this page come back; the layers of `stay` stay hidden, as the person's own. */
function bringBackBut(stay: readonly ID[]): void {
  const ui = useUI.getState()
  // A layer an agent set aside on this page is part of "everything" (src/remote/viewReach.ts).
  if (ui.asideLayerIds.length > stay.length) ui.setLayersAside(stay, stay)
  if (!showingOnly()) return
  ui.showOnly(null)
  const staying = currentDoc().layers.filter((layer) => stay.includes(layer.id))
  if (staying.length > 0) {
    toast(`${SHOW_ONLY_OFF} ${staysHiddenSays(staying, keyHint('view.showAll'))}`)
    return
  }
  // While a phase holds the stage, "everything" is everything of that phase: the set goes back to the phase.
  const phase = phaseOnStage()
  toast(phase ? everythingOf(shortName(phase.name, NAME_ROOM_ALONE)) : `Showing everything again: all ${shapeCount(Object.keys(currentDoc().nodes).length)}.`)
}

/**
 * Alt+Q, as in 3ds Max: only the selected shapes stay on the stage, with the connectors between them. While
 * that is on, a smaller selection narrows it further; pressed with nothing new selected (nothing at all, or
 * exactly what is showing) it brings everything back.
 */
function showOnlySelection(): void {
  const ui = useUI.getState()
  const wanted = selectionToShow()
  const shown = showingOnly() ? ui.shownNodeIds : null
  if (shown !== null && (wanted.length === 0 || (wanted.length === shown.length && wanted.every((id) => shown.includes(id))))) {
    showEverything()
    return
  }
  if (wanted.length === 0) return
  ui.showOnly(wanted)
  const total = ui.phaseHolds?.shapes.length ?? Object.keys(currentDoc().nodes).length
  toast(`Showing only ${wanted.length} of ${shapeCount(total)}. Press the same keys again, or Show everything${keyHint('view.showAll')}, to bring the rest back.`)
}

/**
 * True while another tab has the side of the window (the chat with an agent, or an AI factory view's own tab):
 * the layers and properties panels are in the Design tab. What is asked is what the panel shows, not what the
 * store holds: "the view's tab" shows Design where the view has no tab of its own (`shownSideTab`).
 */
function behindAgentChat(): boolean {
  return shownSideTab() !== 'design'
}

/** Presenting shows the stage alone, and showing the interface ends it (src/store/sync.ts): no key of a panel may. */
function notPresenting(): boolean {
  return !useUI.getState().presenting
}

/** True when the panel can be seen: switched on, with the interface showing and the Design tab in front. */
function panelShown(panel: 'layers' | 'inspector'): boolean {
  const ui = useUI.getState()
  return ui.showUI && !behindAgentChat() && ui.panels[panel]
}

/**
 * Toggles a side panel. Asking for a panel always ends with something to see: while the whole interface is
 * hidden it brings the interface back, and while the Agent tab covers the Design tab it shows the Design tab
 * (the panel is switched on underneath, so switching it "off" there would change nothing on screen).
 */
function showPanel(panel: 'layers' | 'inspector'): void {
  const ui = useUI.getState()
  if (!ui.showUI || behindAgentChat()) {
    if (!ui.showUI) ui.setShowUI(true)
    if (behindAgentChat()) ui.setSidePanel('design')
    if (!ui.panels[panel]) ui.togglePanel(panel)
    return
  }
  ui.togglePanel(panel)
}
