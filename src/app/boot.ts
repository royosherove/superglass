import * as art from '../art'
import { registerAllCommands } from '../commands/defs'
import { allCommands, installHotkeys, runCommand } from '../commands/registry'
import { installStaysOnPage } from '../commands/staysOnPage'
import { layLeanRoom } from '../commands/shellSwitch'
import * as exportApi from '../export'
import { readTheWorkspace, startExtensions } from '../extend/start'
import type { WaitSign } from '../factory'
import { playStartsNoRun } from '../factory/picture'
import { nameNow } from '../factory/words'
import { initPersistence, inPractice, useKeeping } from '../persistence'
import { startsEmpty } from '../persistence/startsEmpty'
import { startRemoteSync } from '../remote'
import { innerTabsBy, nameAddedViewsBy, openDrawingsBy, readTheShelfBy } from '../remote/uiActions'
import { showOpeningView } from '../samples/browser/open'
import { bridge } from '../scene/bridge'
import { startLiveChanges } from '../scene/liveChanges'
import { room } from '../scene/stageRoom/room'
import * as sim from '../sim/simStore'
import { scenarioIdFromOutside, scenariosOf } from '../model/factory'
import { useDoc } from '../store/docStore'
import { openLeanInterface } from '../store/leanOpensIn'
import { keepsNothingOfTheApp } from '../store/browserMemory'
import { shellAtStart, startShell } from '../store/shellChoice'
import { startStoreSync } from '../store/sync'
import { loadFactoryViews } from './factoryViews'
import { fetchLeanInUse } from './leanFolder'
import { FACTORY_LENSES, isAddedView, isBuiltInView, useUI, withView } from '../store/uiStore'
import type { FactoryLens } from '../store/uiStore'
import { honourStartViews } from '../ui/canvas/startView'
import { tabForAgent } from '../ui/docTabs/agentTab'
import { showInTab } from '../ui/docTabs/linked'
import { layCopiedPacksAtStart } from '../ui/myShapes/start'
import { chooseLayerNames } from '../ui/settings/layerNameChoices'
import { playStartsNoRunHere } from '../ui/factory/picture/actions'
import { factoryViewParts, onFactoryViewsChanged } from '../ui/factory/slots'
import { viewName } from '../ui/factory/views'

/**
 * The pure halves of the AI factory, by the names they have on `window.__app.factory`
 * (docs/design/ai-factory-spec.md, 14.1, item 15): no React, no store, the same code the server runs. `words` is
 * how every time, sum, count and name on screen is said (`chipWords`, `runHeadline`, `setupLine` and the rest).
 * `waits` is the one reader of what work waits for, with the rule that names the bottleneck and the sentences
 * for both; `bottleneck` is the playbook, the trials and the bottleneck as text (ai-factory-toc.md, T9.1, T9.2).
 */
const PURE_HALVES: Record<string, () => Promise<object>> = {
  advice: () => import('../factory/advice'),
  findings: () => import('../factory/findings'),
  lenses: () => import('../factory/lenses'),
  story: () => import('../factory/story'),
  simulate: () => import('../factory/simulate'),
  observe: () => import('../factory/observe'),
  words: () => import('../factory/words'),
  waits: () => import('../factory/waits'),
  bottleneck: () => import('../factory/bottleneck'),
}

/** A sign of what work waits for as the scene reads it at a frame, with the shape it stands at: a row of `factory.waits.signs()`. */
type SignOnStage = { at: string } & WaitSign

/**
 * Calls `then` once the view that is open has registered its parts and the lifecycle has opened it
 * (src/ui/factory/lifecycle.ts: the part it plays is set, its `enter` is called); at once in Basic, where no
 * view opens. A view registers when its module has loaded, which may be before or after the runtime has.
 *
 * It is asked again when a view registers and when another view becomes the open one. The second is for a view
 * whose folder failed to load: it never registers, the lifecycle opens Build in its place (`viewLoadEnded`), and
 * nobody may register after that. What the address asked
 * for beside the view is then carried out in Build.
 */
function onceViewIsOpen(then: () => void): void {
  const said = (): boolean => {
    const { appMode, factoryView } = useUI.getState()
    return appMode !== 'factory' || Object.keys(factoryViewParts(factoryView)).length > 0
  }
  // A task of its own: the lifecycle opens a view in a microtask after the view has registered.
  const later = (): void => void setTimeout(then, 0)
  if (said()) {
    later()
    return
  }
  let stops: Array<() => void> = []
  const look = (): void => {
    if (!said()) return
    for (const stop of stops) stop()
    stops = []
    later()
  }
  stops = [
    onFactoryViewsChanged(look),
    useUI.subscribe((state, prev) => {
      if (state.factoryView !== prev.factoryView || state.appMode !== prev.appMode) look()
    }),
  ]
}

/**
 * One-time startup, before the first render:
 * load the document, wire the stores together, register commands and hotkeys, apply URL options.
 *
 * URL OPTIONS (handy for demos, screenshots and tests)
 *   ?sample=<id>        start from a built-in example instead of the autosaved document
 *   ?mode=2d|3d         start in the 2D or the 3D view (also at a first run, when the example the app starts on
 *                       would open another way)
 *   ?theme=dark|light   UI theme
 *   ?ui=0               hide all chrome, leaving only the stage
 *   ?app=factory|basic  the AI factory interface or the Basic one
 *   ?shell=lean|full    the simple UI (UI-v2) or the classic one, for this load
 *   ?view=build|story|simulate|observe   the AI factory view to open
 *   ?scenario=<id or name>               the scenario in hand
 *   ?lens=<id>          the lens of that view: none, setup, by, memory, unattended, record, people, waiting, load,
 *                       cost, time, outcomes, teams (?overlay=<id> is read as the same)
 *   ?part=lead|load     the part of the scenario on the stage, over the one the open view plays
 *   ?whatif=<name>      the what-if of the scenario in hand to put on the stage (its name, or its id)
 *   ?beat=<n> | ?at=<seconds>            where the playhead stands: a step of the scenario, or a moment of the run
 *   ?play=1             play the scenario at once
 *   ?present=1          present, on a bare stage, once the view is open
 * The AI factory ones override what this browser remembers for this load only: they are not remembered themselves.
 */
export function boot(): void {
  // Asked before the start keeps anything of the app in this browser: one that keeps nothing is at its first run.
  const keptNothing = keepsNothingOfTheApp()
  const params = new URLSearchParams(window.location.search)
  // What decides whether the page starts on an empty diagram of the person's own (src/persistence/startsEmpty.ts)
  // is gathered here, before a drawing is chosen: the simple UI is this browser's own where the page would start
  // in it with no word of the address.
  const page = { simpleIsOwn: shellAtStart(null, keptNothing) === 'lean', address: params }
  initPersistence(page)
  // Automation (ARCHITECTURE §4.11): when the page is served by the local Superglass server, ?doc=<id> opens that
  // workspace diagram and keeps it in step with its file. Does nothing on plain static hosting. A browser that
  // kept nothing of the app and began on the empty diagram has nothing of a person's to show: behind a server it
  // opens the diagram of the workspace that was changed last.
  startRemoteSync(keptNothing && startsEmpty({ ...page, nothingCameBack: useKeeping.getState().nothingToBringBack }))
  // What the agent opened is said with the word on the view's tab, also for a view that was added.
  nameAddedViewsBy(viewName)
  readTheShelfBy(readTheWorkspace)
  openDrawingsBy(showInTab)
  innerTabsBy(tabForAgent)
  layCopiedPacksAtStart()
  startExtensions()
  startStoreSync()
  startLiveChanges()
  registerAllCommands()
  installHotkeys()
  installStaysOnPage()

  const ui = useUI.getState()
  const mode = params.get('mode')
  // A first run on the example: this browser had nothing to bring back and the page did not start empty, so it
  // started on the first-run example, and an example says how it opens (docs/design/ai-factory-spec.md, 2.11: the reference in 3D, on its saved view of
  // the whole). It is opened as the examples browser opens it: the view mode now, before the first picture, and
  // the saved view once the stage is up, which that function waits for. A view mode in the address wins, and a
  // browser that had a diagram of its own (or was sent to an example by a link) is not touched. Nor is a page
  // whose address names a workspace diagram (?doc=<id>): the example only stands there while that diagram is
  // fetched, and a diagram that is no example comes up as the app starts, flat.
  const firstRun = useKeeping.getState().firstRunSample
  const asked = mode === '2d' || mode === '3d' ? mode : null
  const forWorkspace = params.get('doc') !== null
  if (asked !== null) ui.setViewMode(asked)
  else if (firstRun !== null && !forWorkspace) showOpeningView(firstRun)
  // A drawing that says which view it opens with (its start view) opens there, now and whenever one comes onto
  // the stage. A view mode in the address wins, and so does this tab's own view after a reload; and the drawing
  // that stands there while a workspace diagram is fetched is no more shown its own way than an example is.
  honourStartViews({ namesViewMode: asked !== null, namesWorkspaceDiagram: forWorkspace })
  const theme = params.get('theme')
  if (theme === 'dark' || theme === 'light') useUI.setState({ theme })
  if (params.get('ui') === '0') ui.setShowUI(false)
  const app = params.get('app')
  if (app === 'factory' || app === 'basic') useUI.setState({ appMode: app })
  // A practice session answers for the browser's storage and keeps nothing: it is no first run, and in the classic UI.
  const practice = inPractice()
  startShell(practice ? null : params.get('shell'), keptNothing && !practice)
  openLeanInterface({ app, view: params.get('view') })
  layLeanRoom()
  fetchLeanInUse()
  const view = params.get('view')
  // One of the five, or a view that was added (it gives way to Build when no such view comes): laid round the
  // setter, so that the address is not remembered, with the view's lens and dock (`withView`).
  if (isBuiltInView(view) || isAddedView(view)) useUI.setState(withView(view))
  const scenario = params.get('scenario')
  if (scenario !== null) {
    const wanted = scenario.trim().toLowerCase()
    const all = scenariosOf(useDoc.getState().doc)
    const id = scenarioIdFromOutside(scenario)
    const found = all.find((s) => s.id === id) ?? all.find((s) => s.name.trim().toLowerCase() === wanted)
    if (found) ui.setScenario(found.id)
  }
  const lens = params.get('lens') ?? params.get('overlay')
  if (lens !== null && (FACTORY_LENSES as readonly string[]).includes(lens)) {
    const now = useUI.getState()
    useUI.setState({ lens: { ...now.lens, [now.factoryView]: lens as FactoryLens } })
  }

  // Handle for the browser console, the e2e tests and the screenshot harness.
  // `stageRoom`: the last pass of the stage's room (what it was told, every place it gave, the fit, the fixed boxes); null while nothing is declared; with a link's plates alone declared it holds their places and no thing.
  // `chooseLayerNames`: the one writer of whether the names of the layers stay while the sheets are hidden; the page that draws a picture lets them go by it.
  const debug: Record<string, unknown> = { useDoc, useUI, bridge, runCommand, allCommands, exportApi, sim, art, chooseLayerNames, get stageRoom() { return room.last() } }
  ;(window as unknown as { __app: typeof debug }).__app = debug
  // The same object under the name that the handle had before, so that a script written for that name still reaches the app.
  ;(window as unknown as Record<string, unknown>).__arch3d = debug
  // `factory` is the AI factory side: the run on the stage and its playback, the engine that works a run out, and
  // what the scene reads each frame; and beside them the pure halves (advice, findings, lenses, story, simulate,
  // observe, words, waits, bottleneck), each a plain object under its name. A view may put a handle of its own there too
  // (window.__app.factory.build), and one that takes a pure half's name (factory.observe) is laid over that
  // half, never put in its place: whatever is written to `factory`, the halves that have loaded are in it.
  const halves: Record<string, object> = {}
  const laid: Record<string, object> = {}
  let factory: Record<string, unknown> | undefined
  const withHalves = (next: unknown): Record<string, unknown> | undefined => {
    if (typeof next !== 'object' || next === null) return undefined
    const out: Record<string, unknown> = { ...next }
    for (const [name, half] of Object.entries(halves)) {
      const own = out[name]
      // What was made here the last time is still there: nothing to lay over again.
      if (own !== undefined && own === laid[name]) continue
      laid[name] = typeof own === 'object' && own !== null ? { ...half, ...own } : { ...half }
      out[name] = laid[name]
    }
    return out
  }
  Object.defineProperty(debug, 'factory', {
    enumerable: true,
    get: () => factory,
    set: (next: unknown) => {
      factory = withHalves(next)
    },
  })
  // Each is loaded apart from the rest, so that a fault in one cannot keep the app from starting, nor the others
  // from the handle.
  for (const [name, load] of Object.entries(PURE_HALVES)) {
    void load().then(
      (half) => {
        halves[name] = half
        delete laid[name]
        factory = withHalves(factory ?? {})
      },
      () => {},
    )
  }
  void import('../factory').then(
    ({ engine, factoryGraph, openScenario, pickScenario, shownAt, stage, useRun }) => {
      // Beside the run, the two things most of what is said of it is worked out from: the scenario in hand as it
      // is played (`openScenario()`) and the factory as the engine reads the drawing (`factoryGraph()`); and which
      // shapes a story that builds the factory up part by part has on the stage at a beat (`shownAt`, 6.6).
      // And under `waits`, beside the pure reader, the signs as the scene reads them at this frame: a row for
      // every shape whose look carries one, by the shape's id, with how far its beat is (ai-factory-toc.md, T9.3;
      // check 3 of its T12 reads `beat` here on frames taken while a scenario plays).
      const signs = (): SignOnStage[] => {
        const out: SignOnStage[] = []
        for (const at of factoryGraph().stations.keys()) {
          const sign = stage.stationLook(at).wait
          if (sign) out.push({ at, ...sign })
        }
        return out
      }
      const own = factory?.waits
      debug.factory = { ...factory, useRun, engine, stage, openScenario, factoryGraph, shownAt, waits: { ...(typeof own === 'object' ? own : null), signs } }
      // The scenario of the URL once more, the runtime's way: for this load only, without touching what this
      // browser remembers for the document. Then its part and the what-if to put on the stage, where to stand in
      // it, and whether to play.
      const scenarioId = useUI.getState().scenarioId
      if (params.get('scenario') !== null && scenarioId !== null) pickScenario(scenarioId, { remember: false })
      const part = params.get('part')
      const wantedPart = part === 'lead' || part === 'load' ? part : null
      if (wantedPart) useRun.getState().setPart(wantedPart)
      const whatIf = params.get('whatif')
      if (whatIf !== null) {
        const called = (name: string) => (openScenario().whatIfs ?? []).find((one) => one.id === name || one.name.trim().toLowerCase() === name.trim().toLowerCase())
        // A link written before the app renamed a shipped what-if still finds it.
        const found = called(whatIf) ?? called(nameNow(whatIf))
        if (found) useRun.getState().setWhatIf(found.id)
      }
      const beat = Number(params.get('beat'))
      const at = Number(params.get('at'))
      const play = params.get('play') === '1'
      const standAndPlay = (): void => {
        if (params.get('beat') !== null && Number.isFinite(beat)) useRun.getState().seekBeat(Math.max(0, Math.round(beat)))
        else if (params.get('at') !== null && Number.isFinite(at)) useRun.getState().seek(Math.max(0, at))
        if (play) useRun.getState().play()
      }
      // On a picture each of the three would make the first run where the view in hand waits for Play
      // (../factory/picture.ts), and a view says whether it does only once it is open: the address waits for it.
      // Where it does wait no run is made, and `play=1` asks what the key of Play asks.
      if (!playStartsNoRun(useDoc.getState().doc, useRun.getState().run !== null, true)) standAndPlay()
      else
        onceViewIsOpen(() => {
          if (!playStartsNoRunHere()) standAndPlay()
          else if (play) runCommand('run.toggle')
        })
      const present = params.get('present') === '1'
      if (wantedPart || present) {
        onceViewIsOpen(() => {
          // A view says which part it plays as it opens (useRun.wantPart): the address has the last word for this load.
          if (wantedPart) useRun.getState().setPart(wantedPart)
          // Presenting pauses what plays: with ?play=1 it plays on, on the bare stage.
          if (present && !useUI.getState().presenting && runCommand('factory.present') && play && !playStartsNoRunHere()) useRun.getState().play()
        })
      }
    },
    () => {},
  )
  loadFactoryViews()
}
