import { useSyncExternalStore } from 'react'
import { windowIsNarrow } from '../../app/narrowWindow'
import { browserKey, savedTabJson, saveTabJson, writeTabItem } from '../../store/browserMemory'
import { leanInUse } from '../../store/shellChoice'
import { freshSession, useUI } from '../../store/uiStore'
import type { SidePanelTab, UIState } from '../../store/uiStore'
import { shownSideTab, useShownSideTab } from '../agent/sideTabs'
import type { SideTabsState } from '../agent/sideTabs'
import { partShown } from '../modes/parts'

/**
 * The side panel away, and back as it was: the ONE rule of it (the side panel, with Design and Agent, can
 * be hidden). A person's wish (the button at the end of the panel's tabs, "Show side panel"),
 * a window that became narrow (src/App.tsx) and the distraction-free build (src/ui/modes/buildOnly.ts) are the
 * same deed, written here.
 *
 * There is no flag for "away". The Design tab with neither of its two parts open is no side panel at all
 * (`sidePanelOpen`), so the panel is put away by CLOSING it in the store, and everything that needs the panel
 * brings it as it always did: the chat's key shows the Agent tab, "Rename layer" the layers, "Show this view's
 * panel" the view's tab. What the panel showed is remembered here (`away`) and comes back
 *   - when a person asks for the panel (`toggleSidePanel`, the one command's deed): as it was;
 *   - when something else brought the panel, where it stands whole (`follow`): the parts that were open come
 *     back under what was brought, so the Design tab is never an empty one;
 *   - when the window that put it away is wide again (`sidePanelHasRoom`).
 * A view that OPENS asks for no panel (`viewOpensOn`): what a person put away stays away, and shows the view's
 * tab when it comes.
 *
 * THE DISTRACTION-FREE BUILD IS THE THIRD HAND, LAID OVER THE OTHER TWO. It takes the panel as it stands (`taken`)
 * and gives it back exactly as it ends, whatever a key of the mode brought meanwhile. While it lasts, a person's
 * hide of before and the window go on under it: what the window puts away and brings back is what the mode
 * holds (`standing`), not what the store shows. So the stage stays bare when a narrow window is made wide in the
 * mode, and no hand gives back over what another closed.
 *
 * THE SIMPLE UI (UI-v2) IS THE FOURTH HAND (src/store/shellChoice.ts). As it comes into use it holds what the
 * classic UI has (`heldForClassic`: the panel as it stands, what is put away, whether the window is narrow) and
 * closes the panel as a person's own hide does; as it goes it lays the three back, so the classic UI has exactly
 * what it had. It reads through `standing` and lays through `stand`: inside the distraction-free build it is the
 * mode's slot that it holds and lays. While it is in use the panel is closed until a person asks for it: a closed
 * panel is a person's hide whatever closed it (`personsHide`), so a view that opens brings none. What is asked
 * for is ONE PAGE (`onePage`): Layers, Properties, the open view's own page or the chat, and whatever comes takes
 * the place of what stood; "Show side panel" brings one page of what is remembered. No tab is drawn there and no
 * button stands at the drawing's corner (`sideDoorShown`): the simple UI's own head names the page, and who keeps
 * its places (src/ui/lean/placesKeep.ts) reads it by `sheetPage` and lays it by `laySheet`. What it holds is not
 * kept: after a reload the classic UI gets the panel as a page starts it.
 *
 * Kept as `panels` and `sidePanel` themselves are kept: for this page, and no longer. But for what the mode
 * holds, which the tab keeps while the mode lasts: that mode is not kept, so a page that is loaded again in it
 * starts without it, with the panel as it was before it.
 */

/** What the side panel shows: the two parts of the Design tab, and the tab that was asked for. */
type SideOpen = Pick<UIState, 'panels' | 'sidePanel'>

/** Who put the panel away: a person, or the window that became too narrow for it. */
type Hand = 'person' | 'window'

/** What the panel showed when it was put away, and by whom; null while nothing is put away. */
let away: { was: SideOpen; by: Hand } | null = null

/** Where the tab keeps what the distraction-free build holds (src/store/browserMemory.ts). */
const TAKEN_KEY = browserKey('buildOnly.sidePanel')

/**
 * What the distraction-free build holds: the panel as it stood when the mode took it, and as the window has left
 * it since. Null outside that mode.
 */
let taken: SideOpen | null = null

/** Holds `side` for the mode, for this page and for the tab; null: the mode holds nothing more. */
function take(side: SideOpen | null): void {
  taken = side
  if (side) saveTabJson(TAKEN_KEY, side)
  else writeTabItem(TAKEN_KEY, null)
}

/**
 * What the classic UI had of the side panel, held while the simple UI (UI-v2) is in use: the panel as it stood,
 * what was put away, whether the window was narrow, and whether a switch in this page took the panel and not
 * a page's start. Null where nothing is held. The page's own: not kept.
 */
let heldForClassic: { stood: SideOpen; away: { was: SideOpen; by: Hand } | null; narrow: boolean; bySwitch: boolean } | null = null

/** Whether the simple UI has the panel by a switch in this page: the switch closed it, so what stands there since was asked for. */
export function leanTookPanelBySwitch(): boolean {
  return heldForClassic?.bySwitch === true
}

/** What the store shows of the side panel. */
function inStore(): SideOpen {
  const { panels, sidePanel } = useUI.getState()
  return { panels, sidePanel }
}

/** The panel as a person's hide and the window find it: what the mode holds while it lasts, what the store shows otherwise. */
function standing(): SideOpen {
  return taken ?? inStore()
}

/** Lays the panel where `standing` reads it. */
function stand(side: SideOpen): void {
  if (taken) take(side)
  else useUI.setState(side)
}

const anyPart = (panels: UIState['panels']): boolean => panels.layers || panels.inspector

/** The Design tab with neither part open is no side panel at all. `tab`: the one that shows (`shownSideTab`). */
const open = (tab: SidePanelTab, panels: UIState['panels']): boolean => tab !== 'design' || anyPart(panels)

/** True while the side panel has something to show. The interface may still be hidden: see `sidePanelOnScreen`. */
function sidePanelOpen(ui: SideTabsState & Pick<UIState, 'panels'> = useUI.getState()): boolean {
  return open(shownSideTab(ui), ui.panels)
}

/** `sidePanelOpen` for a component: asked again when the tab, a part or what the open view registered changes. */
export function useSidePanelOpen(): boolean {
  const tab = useShownSideTab()
  const panels = useUI((s) => s.panels)
  return open(tab, panels)
}

/** True while a person sees the side panel: it has something to show and the interface is shown. */
export function sidePanelOnScreen(): boolean {
  const ui = useUI.getState()
  return ui.showUI && sidePanelOpen(ui)
}

/**
 * Whether the button that brings the panel back stands at the window's edge: while the panel is away, where the
 * interface in force keeps that button (the distraction-free build promises a bare stage: src/ui/modes/parts.ts),
 * and in no picture: not while one is made, nor while someone presents. Never in the simple UI, whose place line
 * has every page by its name.
 */
export function sideDoorShown(ui: Pick<UIState, 'showUI' | 'buildOnly' | 'exporting' | 'presenting'>, panelOpen: boolean): boolean {
  return partShown('sideDoor', ui) && !ui.exporting && !ui.presenting && !panelOpen && !leanInUse()
}

/**
 * The parts of the Design tab that are in the page: the open ones; and with none open, the ones that come back,
 * out of sight (the panel is not drawn, or shows another tab): what the distraction-free build holds, or else what
 * was put away. So what a person folded or scrolled in them is as they left it when the panel comes back. Each
 * answer is a list this file or the store holds, never one made for the asking: a component is told of a change
 * by a new list.
 */
function sidePartsInPage(): UIState['panels'] {
  const { panels } = useUI.getState()
  return [panels, taken?.panels, away?.was.panels].find((parts) => parts !== undefined && anyPart(parts)) ?? panels
}

const onStoreChange = (changed: () => void): (() => void) => useUI.subscribe(changed)

/** `sidePartsInPage` for the side panel: asked again at every change of the store, which each putting away and coming back is. */
export function useSidePartsInPage(): UIState['panels'] {
  return useSyncExternalStore(onStoreChange, sidePartsInPage)
}

/** The panel closed, as the store holds it. Made anew at each call: the store shares its parts with nobody. */
function closed(): SideOpen {
  return { panels: { layers: false, inspector: false }, sidePanel: 'design' }
}

/** A page of the simple UI's sheet: the one thing that stands at the right of the drawing there. */
export type SheetPage = 'layers' | 'properties' | 'view' | 'agent'

/** What a page is read from: the tab that shows, and the two parts of Design. */
type SheetState = SideTabsState & Pick<UIState, 'panels'>

/** The panel with `page` and nothing else. Made anew at each call, as `closed` is. */
function alone(page: SheetPage): SideOpen {
  if (page === 'view' || page === 'agent') return { ...closed(), sidePanel: page }
  return { panels: { layers: page === 'layers', inspector: page === 'properties' }, sidePanel: 'design' }
}

/**
 * The page that stands at the right of the drawing, as the simple UI (UI-v2) names it: by the tab that shows;
 * under Design, Properties where both parts are open; null where the panel is closed. Pure.
 */
export function sheetPage(ui: SheetState): SheetPage | null {
  const tab = shownSideTab(ui)
  if (tab !== 'design') return tab
  if (ui.panels.inspector) return 'properties'
  return ui.panels.layers ? 'layers' : null
}

/** True where the panel shows `page` and nothing beside it or under it. */
function standsAlone(ui: SheetState, page: SheetPage): boolean {
  if (sheetPage(ui) !== page) return false
  return shownSideTab(ui) === 'design' ? !(ui.panels.layers && ui.panels.inspector) : !anyPart(ui.panels)
}

/**
 * The simple UI's sheet, laid by who keeps its places (src/ui/lean/placesKeep.ts). A page: it stands alone and
 * nothing is remembered under it. None: the panel is closed, the keyboard goes back to the stage, and `brings`
 * is what "Show side panel" brings next. It lays where `standing` reads, shows no hidden interface, and leaves
 * the store untouched where the panel stands so already: its own lay tells the keeper of the places nothing.
 */
export function laySheet(page: SheetPage | null, brings: SheetPage): void {
  away = page === null ? { was: alone(brings), by: 'person' } : null
  const now = { ...useUI.getState(), ...standing() }
  if (page === null ? !sidePanelOpen(now) : standsAlone(now, page)) return
  stand(page === null ? closed() : alone(page))
  if (page === null) keyboardOutOfPanel()
}

/** The panel as a page starts it: what comes when a person asks for a panel and nothing is remembered. */
function fresh(): SideOpen {
  const { panels, sidePanel } = freshSession()
  return { panels, sidePanel }
}

/**
 * What the panel shows as it comes back: the parts that were open, and any that are open now, under the tab
 * that is asked for now; under the tab that was, where Design is asked for and none of its parts is open. Pure.
 */
export function broughtBack(was: SideOpen, now: SideOpen): SideOpen {
  const panels = { layers: was.panels.layers || now.panels.layers, inspector: was.panels.inspector || now.panels.inspector }
  const nothingInFront = now.sidePanel === 'design' && !anyPart(now.panels)
  return { panels, sidePanel: nothingInFront ? was.sidePanel : now.sidePanel }
}

/**
 * `now` with what is put away under it. Parts that are open now stand alone: a person chose them, and nothing
 * older is laid over them. A chat or a view's tab that came alone since something was put away is a visit: what
 * was put away lies under it.
 */
function overWhatIsAway(now: SideOpen): SideOpen {
  return away && !anyPart(now.panels) ? broughtBack(away.was, now) : now
}

/**
 * Closes the panel where it stands and remembers what it showed, with what was put away already under it. A
 * person's hide stays a person's when the window closes what is closed already.
 */
function putAway(by: Hand): void {
  away = { was: overWhatIsAway(standing()), by: away?.by === 'person' ? 'person' : by }
  stand(closed())
}

/** Lays what was put away back under what the panel shows now, and remembers nothing more. */
function comeBack(): void {
  if (!away) return
  const { was } = away
  away = null
  stand(broughtBack(was, standing()))
}

/**
 * True where a panel that something brought stands whole: not in a narrow window, where it floats over the
 * stage; not in the distraction-free build nor in the simple UI, where what a key brings comes alone; and not
 * while a picture is made, when a capture opens another view on its way and puts the tab back itself
 * (src/export/story/capture.ts).
 */
function standsWhole(): boolean {
  return taken === null && !leanInUse() && !useUI.getState().exporting && !windowIsNarrow()
}

/**
 * Something brought the panel while what it showed is put away: where it stands whole, the rest comes back with
 * it. Asked of the store as it stands, not of what a listener is told: one listener may have changed it for the
 * next.
 */
function follow(): void {
  // In the simple UI a closed panel never keeps "the view's tab" asked for: it would be a panel the moment a view that has a tab opens.
  const ui = useUI.getState()
  if (leanInUse() && ui.sidePanel === 'view' && !sidePanelOpen(ui)) useUI.setState({ sidePanel: 'design' })
  if (away && sidePanelOpen() && standsWhole()) comeBack()
}

useUI.subscribe(follow)

/**
 * What a change of the store brought to the right of the drawing: the chat or a view's own page that newly
 * shows; else a part of Design that came on, Properties where both came at once; null where it brought neither.
 * The tab before the part: "Show side panel" brings a view's page with the parts that were put away under it,
 * and the page that then shows is the one that was asked for. Pure.
 */
export function broughtPage(now: SheetState, before: SheetState): SheetPage | null {
  const tab = shownSideTab(now)
  if (tab !== 'design' && tab !== shownSideTab(before)) return tab
  if (now.panels.inspector && !before.panels.inspector) return 'properties'
  return now.panels.layers && !before.panels.layers ? 'layers' : null
}

/**
 * ONE PAGE AT A TIME in the simple UI: what a change brought takes the place of what stood. Judged by what the
 * change brought and not by the two states alone: "Rename layer" and Story's step that shows a connector's
 * properties lay the part first and the tab after, and a rule that took a part off under a page in front would
 * leave a name asked for with no field. Then the store AS IT STANDS is laid to that page where it shows more:
 * one listener may have changed it for the next. Not while a picture is made: a capture opens another view on
 * its way and puts the tab back itself (src/export/story/capture.ts).
 */
function onePage(now: UIState, before: UIState): void {
  if (!leanInUse() || now.exporting) return
  const page = broughtPage(now, before)
  if (page !== null && !standsAlone(useUI.getState(), page)) useUI.setState(alone(page))
}

useUI.subscribe(onePage)

/** The keyboard goes back to the stage, where it was in the side panel: with nothing focused the keys are the diagram's. */
function keyboardOutOfPanel(): void {
  if (typeof document === 'undefined') return
  const active = document.activeElement
  if (active instanceof HTMLElement && active.closest('.app__side') !== null) active.blur()
}

/**
 * A person hides the side panel: it goes, the stage has its room, and the keyboard is on the stage. In the
 * distraction-free build what goes is what a key of that mode brought, and nothing is remembered of it: the
 * mode holds what comes back.
 */
function hideSidePanel(): void {
  if (taken) useUI.setState(closed())
  else putAway('person')
  keyboardOutOfPanel()
}

/**
 * The panel comes where it is not: as it was put away; as a page starts it where nothing is remembered, or
 * nothing that was open would show a panel. In the distraction-free build it comes as that mode holds it, over
 * what was put away before, and all of that stays remembered: it is a visit, the mode closes the panel again as
 * it ends, and what a person hid before the mode is still hidden after it.
 */
function bring(): void {
  const ui = useUI.getState()
  if (sidePanelOpen(ui)) return
  const was = taken ? overWhatIsAway(taken) : away?.was
  const next = broughtBack(was ?? fresh(), inStore())
  if (!taken) away = null
  useUI.setState(sidePanelOpen({ ...ui, ...next }) ? next : fresh())
}

/** A person asks for the side panel: the interface is shown, and the panel comes back as it was. Asked for, a panel always comes. */
function showSidePanel(): void {
  const ui = useUI.getState()
  if (!ui.showUI) ui.setShowUI(true)
  bring()
}

/** "Show side panel": hides the panel while a person sees it, and brings it back otherwise. */
export function toggleSidePanel(): void {
  if (sidePanelOnScreen()) hideSidePanel()
  else showSidePanel()
}

/** A person's hide, while it stands: they put the panel away, and nothing has brought it since. Null otherwise. */
function personsHide(): typeof away {
  // In the simple UI a closed panel is a person's hide, whatever closed it: the one remembered, or else the panel as a page starts it.
  if (leanInUse() && !sidePanelOpen()) return away ?? { was: fresh(), by: 'person' }
  return away?.by === 'person' && !sidePanelOpen() ? away : null
}

/**
 * A view that opens chooses the tab of the side panel: `tab` comes forward, but never in place of the chat,
 * which someone is reading. Opening a view is not asking for the panel: where a person
 * put it away it stays away, and the view's tab is remembered for when it comes back. Design is not remembered
 * so: a closed panel reads Design in the store, and a view that hands back the tab it was left with (Simulate,
 * Bottleneck) would hand back the hide itself.
 */
export function viewOpensOn(tab: SidePanelTab): void {
  const hide = personsHide()
  const inFront = hide ? hide.was.sidePanel : useUI.getState().sidePanel
  if (inFront === 'agent' || inFront === tab) return
  if (!hide) useUI.getState().setSidePanel(tab)
  else if (tab !== 'design') away = { ...hide, was: { ...hide.was, sidePanel: tab } }
}

/**
 * A tutorial's task begins whose place is the side panel: a panel the person put away comes back for it, as it
 * was, so that what the card names is on the screen. Only where it stands whole: a narrow window keeps the panel
 * away as it always did (floating, it would lie over the card).
 */
export function sidePanelIsPointedAt(): void {
  if (personsHide() && standsWhole()) bring()
}

/** The window became narrow: the panel gives way to the stage, and floats over it when something opens it there. */
export function sidePanelGivesWay(): void {
  putAway('window')
}

/**
 * The window is wide again. What the narrow window put away comes back, unless a person opened parts of their
 * own choosing there: those stay as they are and nothing older is laid over them. What a person put away stays
 * away, as they left it; a panel that something brought meanwhile stands whole again.
 */
export function sidePanelHasRoom(): void {
  if (!away) return
  if (away.by === 'person') follow()
  else if (anyPart(standing().panels)) away = null
  else comeBack()
}

/** The distraction-free build begins: it takes the panel as it stands, and the stage is bare. */
export function modeTakesSidePanel(): void {
  take(inStore())
  useUI.setState(closed())
}

/**
 * That mode ends: what it holds comes back exactly, whatever a key of the mode brought. `tabToo` is false where
 * another view has opened: which tab stands in front there is that view's to say, as whenever it opens.
 */
export function modeGivesSidePanelBack(tabToo: boolean): void {
  const held = taken
  take(null)
  if (held) useUI.setState(tabToo ? held : { panels: held.panels })
}

/**
 * That mode ends by a hand that laid the panel itself (a practice session, which starts fresh): nothing the mode
 * holds is laid over that, and what was put away before comes back under a panel that stands whole.
 */
export function modeLeavesSidePanelAsLaid(): void {
  take(null)
  follow()
}

/**
 * The simple UI (UI-v2) comes into use by a switch: what the classic UI has is held, where nothing is held yet,
 * and the panel goes as by a person's own hide. Never by `toggleSidePanel`: its way in shows a hidden interface.
 * `agentAtWork`: a chat that is in front while an agent works stays in front, alone, with the keyboard where it is.
 */
export function leanTakesSidePanel(agentAtWork: boolean): void {
  const chatStays = agentAtWork && taken === null && useUI.getState().sidePanel === 'agent'
  heldForClassic ??= { stood: standing(), away, narrow: windowIsNarrow(), bySwitch: true }
  putAway('person')
  if (chatStays) useUI.setState({ sidePanel: 'agent' })
  else keyboardOutOfPanel()
}

/**
 * The simple UI's rest, as a page starts in it and as "Put the window back as it opens" lays it: the panel
 * closed, and the panel as a page starts it remembered, so that asked for it comes as one page of that
 * (`onePage`: Properties), until who keeps the simple UI's places says what comes there (`laySheet`).
 * Remembered by this line itself and not by `putAway`, which remembers what stands: after a reload inside the
 * distraction-free build that is the closed panel the mode held.
 */
export function leanStartsSidePanel(): void {
  heldForClassic ??= { stood: fresh(), away: null, narrow: false, bySwitch: false }
  away = { was: fresh(), by: 'person' }
  stand(closed())
  keyboardOutOfPanel()
}

/**
 * The simple UI goes out of use: the classic UI has what it had, the very objects. Where the window is narrow
 * now and was not, or the other way round, the window's own hand follows once.
 */
export function leanGivesSidePanelBack(): void {
  if (!heldForClassic) return
  const held = heldForClassic
  heldForClassic = null
  away = held.away
  stand(held.stood)
  const narrow = windowIsNarrow()
  if (narrow && !held.narrow) sidePanelGivesWay()
  if (!narrow && held.narrow) sidePanelHasRoom()
  keyboardOutOfPanel()
}

/** What the tab kept of the side panel, when it is what `take` keeps there. */
function keptForTab(): SideOpen | null {
  const saved = savedTabJson(TAKEN_KEY)
  if (typeof saved !== 'object' || saved === null) return null
  const { panels, sidePanel } = saved as Partial<Record<keyof SideOpen, unknown>>
  if (typeof panels !== 'object' || panels === null) return null
  const { layers, inspector } = panels as Record<string, unknown>
  if (typeof layers !== 'boolean' || typeof inspector !== 'boolean') return null
  if (sidePanel !== 'design' && sidePanel !== 'agent' && sidePanel !== 'view') return null
  return { panels: { layers, inspector }, sidePanel }
}

/*
 * A page that was loaded again in the distraction-free build: the mode is not kept, so this page starts without
 * it, and what the mode held is given back before anything is drawn.
 */
taken = keptForTab()
modeGivesSidePanelBack(true)
