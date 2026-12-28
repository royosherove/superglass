import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import { ServerError } from '../cli/client'
import type { ArchClient } from '../cli/client'
import { INTERFACES, interfaceRefused, isNone, scenarioActions } from '../cli/commands/view'
import { noSuchStep } from '../cli/format'
import { FACTORY_VIEW_IDS } from '../src/api'
import type { UiAction, UiFactoryLens } from '../src/api'
import { show, showBare, showId } from '../src/api/fields'
import { noPhasesSaid } from '../src/api/phasesSaid'
import { BREAKPOINT_VERBS, droppedSaid, endsCut, EVERY_PHASE, FLOW_VERBS, isAddedViewId, leftUnopened, letsWorkGo, LONGEST_FLOW_NAME, LUCK_WORDS, matchedSaid, MAX_FLOW_ONLY, MOST_SLIDE, PAN_WAYS, PHASE_STEPS, RAISE_VERBS, phaseFromOutside, phaseStepOf, POSE_LIKE, presentsAlone, readSpeed, RECORD_NEEDS_A_TAB, RECORD_VERBS, recordAnswered, refusedSaid, slideAsked, SLIDE_WORDS, SPEED_TAKES, SPEED_WORDS, stepOrNamedSaid, toldBack, WINDOW_WORDS, ZOOM_PERCENT, SWITCH_WORDS, THEME_WORDS } from '../src/api/view'
import type { ShapeIsField, ShowOnlyField, UiLuck, UiSlide } from '../src/api/view'
import type { ArchDocument, Projection } from '../src/model/types'
import type { Connection } from './backend'
import { addedViewNamed } from './extend'

/**
 * The tools that act on what the person has in front of them in the app: the nine tools of the view (what they
 * look at, what is selected, shown and in focus, the camera, an inner diagram, a short message) and show_scenario,
 * the one view tool of the AI factory.
 *
 * They change what a person sees and never the diagram. Each sends view actions to the tabs that have the diagram
 * open and answers with what the page said of them. `createMcpServer` (mcp/server.ts) registers them where they
 * stand in the list of tools, and hands in what its other tools use as well.
 */

/**
 * A view by its id: one of the five, or one that was added (x-...). Which views are added only the Superglass server
 * knows, so such an id is passed on, and the server takes or refuses it.
 */
const viewRef = z.string().refine((view) => FACTORY_VIEW_IDS.some((id) => id === view) || isAddedViewId(view), {
  error: `Expected ${FACTORY_VIEW_IDS.join(', ')}, or the id of a view that was added (x-...)`,
})

/** What set_view was asked of the view itself: its arguments but the diagram, the data flow and another drawing. */
interface ViewAsked {
  mode?: '2d' | '3d'
  viewpoint?: 'iso' | 'top' | 'front' | 'side'
  frame?: 'all' | 'selection' | string[]
  layers?: string[]
  keepZoom?: boolean
  saved?: string
  pose?: Record<string, unknown>
  zoom?: 'in' | 'out' | number
  pan?: (typeof PAN_WAYS)[number]
  orbit?: (typeof PAN_WAYS)[number]
  projection?: Projection
  phase?: string
}

/**
 * The first argument of a call that has a value and is not one of `together`: what was given beside an argument
 * that goes alone. A tool is handed its arguments in the order of its own list, and that is the order here.
 */
export function givenBeside(asked: Readonly<Record<string, unknown>>, together: readonly string[]): string | undefined {
  return Object.keys(asked).find((name) => asked[name] !== undefined && !together.includes(name))
}

/** The two words that step the phase in hand, as a description of the tool names them. */
const STEPS_SAID = PHASE_STEPS.map((step) => `"${step}"`).join(' and ')

/** What set_view says the view is now: a part for each thing that was asked of it, none for what was left out. */
export function viewWords(asked: ViewAsked): string[] {
  const { mode, viewpoint, frame, layers, keepZoom, saved, pose, zoom, pan, orbit, projection, phase } = asked
  // The two words of a step: the drawing is not read here, and a phase that bears the word comes first.
  const step = phaseStepOf(phase)
  return [
    // A viewpoint is looked from in 3D: asked together with "2d" the page ends in 3D, and the first line says no other.
    mode ? `the ${mode === '2d' && !viewpoint ? '2D' : '3D'} view${mode === '2d' && viewpoint ? ' (a viewpoint is of the 3D view, so not 2D)' : ''}` : '',
    viewpoint ? `from ${viewpoint}` : '',
    frame ? `framing ${Array.isArray(frame) ? `${frame.length} ${frame.length === 1 ? 'shape' : 'shapes'}` : frame === 'all' ? 'everything' : 'the selection'}` : '',
    layers ? `at ${layers.length === 1 ? 'the layer' : 'the layers'} ${layers.map((layer) => showBare(layer)).join(', ')}` : '',
    keepZoom ? 'with the zoom kept' : '',
    saved ? `the saved view ${show(saved)}` : '',
    pose ? 'the camera at the pose that was given' : '',
    zoom === undefined ? '' : typeof zoom === 'number' ? `zoomed to ${zoom} %` : `one step ${zoom === 'in' ? 'closer' : 'further out'}`,
    pan ? `one step to the ${pan === 'up' ? 'top' : pan === 'down' ? 'bottom' : pan}` : '',
    orbit ? `one step round ${orbit === 'up' ? 'toward above' : orbit === 'down' ? 'toward the side' : `to the ${orbit}`}` : '',
    projection ? `${projection === 'orthographic' ? 'without' : 'with'} perspective` : '',
    phase === undefined ? '' : phaseFromOutside(phase) === null ? 'every phase' : step ? stepOrNamedSaid(step, show(phase)) : `the phase ${show(phase)} in hand`,
  ].filter(Boolean)
}

/** What show_scenario was asked to show, as it was typed: its arguments but the diagram, the scenario, the view, the interface and a breakpoint. */
interface ShownTyped {
  part?: 'lead' | 'load'
  whatIf?: string
  lens?: UiFactoryLens
  play?: boolean
  beat?: number
  time?: number
  work?: string | number
  speed?: string | number
  sendOne?: true
  route?: boolean
  luck?: UiLuck
  pick?: string
  present?: boolean
  slide?: UiSlide
}

/** What show_scenario says it showed: a part for each thing that was typed, none for what was left out. A step is said by the number that was typed: 1 is the first. */
export function shownWords(typed: ShownTyped): string[] {
  const { part, whatIf, lens, play, beat, time, work, speed, sendOne, route, luck, pick, present, slide } = typed
  const noWhatIf = whatIf !== undefined && isNone(whatIf)
  return [
    part ? `its ${part}` : '',
    whatIf === undefined ? '' : noWhatIf ? 'with no what-if' : `with the what-if ${show(whatIf)}`,
    lens ? `lens ${lens}` : '',
    beat !== undefined ? (play ? `playing from step ${beat}` : `at step ${beat}`) : time !== undefined ? (play ? `playing from ${time} s in` : `${time} s in`) : play ? 'playing' : '',
    work === undefined ? '' : letsWorkGo(work) ? 'asked to stop following a piece of work' : `asked to follow ${typeof work === 'number' ? `piece of work ${work}` : work === 'lead' || work === 'first' ? 'the lead' : work === 'failed' ? 'the first piece of work that failed' : `the ${work} piece of work`}`,
    speed === undefined ? '' : typeof speed === 'number' ? `asked to play at ${speed}×` : `asked to play one step ${speed}`,
    sendOne === true ? 'asked to send one piece of work' : '',
    route === undefined ? '' : route ? 'asked to light the route so far' : 'asked to light only the step',
    luck === undefined ? '' : `asked to show the ${luck} run`,
    pick !== undefined ? `pointing at ${show(pick)}` : '',
    present === undefined ? '' : present ? 'presenting' : 'not presenting',
    slide === undefined ? '' : `turning to ${slideAsked(slide)}`,
  ].filter(Boolean)
}

const shapeRefs = (what: string) => z.array(z.string().min(1)).describe(`${what}: shape ids ("n4") or labels ("API gateway"), of the diagram the user has on screen.`)

const viewDiagram = z
  .string()
  .optional()
  .describe('The inner diagram the shapes belong to (a sub-diagram id such as "g1", or "root" for the main diagram), when it is not the one the user has open: their tab is taken to that diagram first, and the answer says so. Usually left out.')

/** One line for the end of a view tool's answer: whether anyone saw it, and whether their tab had to go to another diagram for it. */
export function seenBy(sent: { tabs: number; diagram?: string; moved?: boolean }, url: string): string {
  if (sent.tabs === 0) return `Nobody has this diagram open in the app, so nobody saw that. The user can open it at ${url}`
  const done = sent.tabs === 1 ? 'Done in the tab that has the diagram open.' : `Done in the ${sent.tabs} tabs that have the diagram open.`
  if (!sent.moved) return done
  return `${done} The tab was showing another diagram, so it was taken to ${sent.diagram === undefined || sent.diagram === 'root' ? 'the main diagram' : `sub-diagram ${sent.diagram}`} first, and it is still there.`
}

/** What the file of the server hands the two functions below, in one object: what its other tools use as well. */
export interface ViewToolsGiven {
  /** Runs an action on the diagram an argument names, by id or by name. */
  onDiagram: <T>(written: string, action: (client: ArchClient, id: string, connection: Connection) => Promise<T>) => Promise<T>
  /** The one chat of the app's own agent that the process is for; left out for an agent outside. */
  ownChat: string | undefined
  say: (...blocks: string[]) => CallToolResult
  diagramId: z.ZodString
  /** The fields of a rule that say what a shape is, and the state of a shape in a rule, as update_where takes them. */
  shapeIs: Record<ShapeIsField, z.ZodType>
  shapeState: z.ZodType
  partSaid: (document: ArchDocument, part: 'lead' | 'load' | undefined) => string[]
  workRef: z.ZodType<string | number>
  PROJECTIONS_ASKED: [Projection, ...Projection[]]
  FACTORY_LENSES: [UiFactoryLens, ...UiFactoryLens[]]
}

/**
 * What the page said of a list that asked for its report, as every view tool answers it: `only` where the
 * list was dropped whole, which is then all there is to say; else how the answer `ends`. What the page refused
 * is an error, in the page's sentence; beside actions that were done, with what became of each.
 */
const afterPage = (sent: Awaited<ReturnType<ArchClient['sendUi']>>): { only: string } | { ends: string } => {
  // A list that the person's busy hand dropped changed nothing.
  const dropped = droppedSaid(sent)
  if (dropped !== null) return { only: dropped }
  const told = toldBack(sent)
  const refused = sent.tabs === 0 ? null : refusedSaid(sent)
  if (refused !== null) throw new Error(sent.did?.length === 1 ? refused : told)
  return { ends: told ? `\n${told}` : '' }
}

/** What focus_layers says first of a layer that it asked to raise, to let down, or of all layers put back: what was asked, before the page says what it did. */
/** How the data flow stands after each verb of set_view that plays, pauses or stops it. */
const FLOW_STANDS = { play: 'playing', pause: 'paused', stop: 'stopped' } as const

const raiseAsked = (verb: (typeof RAISE_VERBS)[number], layer: string | undefined): string =>
  layer === undefined ? 'Asked to put all layers back: raised layers come down, and layers hidden on the screen are back.' : verb === 'raise' ? `Asked to raise the layer ${showBare(layer)} one step, with nothing saved.` : `Asked to let the layer ${showBare(layer)} down one step.`

/** What focus_layers says first of a cut that it asked for, before the page says what shows. */
const cutAsked = (cut: string): string => (endsCut(cut) ? 'Asked to take the cut of layers away.' : `Asked to show only the layer ${showBare(cut)} and the layers beneath it, with nothing saved.`)

/** Registers the nine tools of the view, in the order in which the list of tools says them. */
export function registerViewTools(server: McpServer, given: ViewToolsGiven): void {
  const { onDiagram, ownChat, say, diagramId, shapeIs, shapeState, PROJECTIONS_ASKED } = given

  /**
   * Sends view actions to the tabs showing a diagram, asks what the page did with them, and says what happened and what the person now sees.
   * `done` is the first sentence of the answer, or makes it from the actions as the server sent them on, with shapes by id.
   * Where a page left another diagram of the workspace unopened, the line that says where the list was done is not said.
   * `chat`: the chat of this agent, named for a list that the server holds to a turn of that chat; what the server then refuses is the error of the tool.
   */
  const sendView = (id: string, actions: UiAction[] | Array<Record<string, unknown>>, diagram: string | undefined, done: string | ((sent: readonly UiAction[]) => string), chat?: string): Promise<CallToolResult> =>
    onDiagram(id, async (client, name) => {
      const sent = await client.sendUi(name, actions, diagram, true, chat)
      const page = afterPage(sent)
      const where = leftUnopened(sent) ? '' : `\n${seenBy(sent, client.urlOf(name))}`
      return say('only' in page ? page.only : `${typeof done === 'string' ? done : done(sent.actions)}${where}${page.ends}`)
    })

  server.registerTool(
    'get_view',
    {
      title: 'What the user is looking at',
      description:
        'What the user has in front of them in the app right now: which shapes and connectors are selected, whether only some shapes are shown, which phase is in hand (its name and its place, and whether the stage shows every phase all the same), which layers are in focus, which inner diagram is open, whether they are in the 2D or the 3D view, the zoom and where they look from, how many shapes are in their window, the layers hidden on their screen, whether their hand is busy, in the Basic interface whether the data flow is playing, paused or stopped and, when only some of its data is shown, which shapes send it, with the tab Record on whether a take is being recorded, held or played and how long it is, and while they present, which slide is up (a step of the story, a saved view or a phase) and of how many. It also says how their page stands: dark or light, the signs for waiting work, the spotlight, moving lines. Use it when the request says "this", "these", "the selected ones" or "what I am looking at", and before changing the view. It reads only; it says so when nobody has the diagram open.',
      inputSchema: z.strictObject({ id: diagramId }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ id }) =>
      onDiagram(id, async (client, name) => {
        const view = await client.view(name)
        return say(view.view === null ? `Nobody has ${showId(name)} open in the app right now, so there is no view to report. The user can open it at ${client.urlOf(name)}` : `${view.text}\n(${view.tabs === 1 ? 'one tab has' : `${view.tabs} tabs have`} ${showId(name)} open; revision ${view.revision})`)
      }),
  )

  server.registerTool(
    'select',
    {
      title: 'Select shapes in the app',
      description:
        'Select shapes (and connectors) in the user\'s app, replacing their selection: to point at what you are talking about, or to hand them a set to work on. An empty call clears the selection. Changes only what is selected, never the diagram. To hide everything else as well, use show_only.',
      inputSchema: z.strictObject({
        id: diagramId,
        shapes: shapeRefs('The shapes to select').optional(),
        connectors: z.array(z.string().min(1)).optional().describe('Connector ids ("e3") to select as well.'),
        frame: z.boolean().optional().describe('true: also move the view so the selection fills it. Default false.'),
        diagram: viewDiagram,
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ id, shapes, connectors, frame, diagram }) => {
      const actions: Array<Record<string, unknown>> = [{ type: 'select', shapes: shapes ?? [], connectors: connectors ?? [] }]
      if (frame && (shapes?.length ?? 0) > 0) actions.push({ type: 'view', fit: 'selection' })
      const count = (shapes?.length ?? 0) + (connectors?.length ?? 0)
      return sendView(id, actions, diagram, count === 0 ? 'Cleared the selection.' : `Selected ${count} ${count === 1 ? 'thing' : 'things'}.`)
    },
  )

  server.registerTool(
    'show_only',
    {
      title: 'Show only some shapes',
      description:
        'Show only some shapes, and the connectors between them, in the user\'s app; everything else is hidden from view until show_all. Give "where" when the request says what the shapes are: "only show me the agents" is { "family": "Agents" }, "show only the planned ones" is { "state": "planned" }, and the answer says which shapes matched. Give "shapes" for anything else ("hide everything except the data path", "just the things that talk to the queue"): read the diagram, pick the shapes, name them. Nothing is deleted or changed, and the user can bring everything back themselves. The view is framed on what is shown unless "frame" is false.',
      inputSchema: z.strictObject({
        id: diagramId,
        shapes: shapeRefs('The shapes to keep on screen').min(1).optional(),
        where: z.looseObject({ ...shapeIs, state: shapeState } satisfies Record<ShowOnlyField, z.ZodType>).optional().describe('In the place of "shapes": a rule, and every shape of the diagram that matches it is kept on screen. Every field given must hold; a list means any of its values. { "family": "Agents" } keeps the agents.'),
        frame: z.boolean().optional().describe('false: leave the view where it is. Default true: frame what is shown.'),
        diagram: viewDiagram,
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ id, shapes, where, frame, diagram }) => {
      const actions: Array<Record<string, unknown>> = [{ type: 'showOnly', ...(shapes !== undefined && { shapes }), ...(where !== undefined && { where }) }]
      // The shapes of a rule are known only to the server: a fit of everything frames what is shown alone.
      if (frame !== false) actions.push({ type: 'view', fit: shapes ?? 'all' })
      const shown = shapes === undefined ? (sent: readonly UiAction[]) => matchedSaid(sent.flatMap((action) => (action.type === 'showOnly' ? action.shapes : []))) : `${shapes.length} ${shapes.length === 1 ? 'shape' : 'shapes'}`
      return sendView(id, actions, diagram, typeof shown === 'string' ? `Showing only ${shown}; show_all brings the rest back.` : (sent) => `Showing only ${shown(sent)}; show_all brings the rest back.`)
    },
  )

  server.registerTool(
    'show_all',
    {
      title: 'Show everything again',
      description: 'Undo show_only: every shape of the diagram is shown again in the user\'s app, and so is a layer that focus_layers took off the screen with "hide". Also turns layer focus off when "layers" is true.',
      inputSchema: z.strictObject({
        id: diagramId,
        layers: z.boolean().optional().describe('true: also put every layer back in focus (undo focus_layers). Default false.'),
        frame: z.boolean().optional().describe('true: also frame the whole diagram. Default false.'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ id, layers, frame }) => {
      const actions: Array<Record<string, unknown>> = [{ type: 'showAll' }]
      if (layers) actions.push({ type: 'focusLayers', layers: [] })
      if (frame) actions.push({ type: 'view', fit: 'all' })
      return sendView(id, actions, undefined, 'Everything is shown again.')
    },
  )

  server.registerTool(
    'focus_layers',
    {
      title: 'Focus on layers',
      description:
        'Put some layers in focus in the user\'s app: the others are dimmed, so the eye goes to the ones named. For "focus on the data layer", "dim everything but Agents and Tools". An empty list turns focus off. "hide" takes layers off the screen instead, for "hide the People layer": they go from every window that has the diagram open, with NOTHING SAVED; "show" brings back the layers named and leaves the others hidden, for "bring the Data layer back", and says where the user had hidden a layer themselves; show_all, "hide": [] or a reload brings them back, and so does the user\'s own "Show everything". Layers stay where they are and nothing in the diagram changes (to hide a layer for good, saved in the diagram and taken back with one undo, that is apply_ops with the operation updateLayer visible: false). "raise" takes ONE layer a step higher in the 3D view, with the layers above it, so that the user sees under it ("raise the Data layer", "a bit higher"); "letDown" takes it a step back; "putAllBack": true ends it for all. Each goes alone in its call, at once or not at all, with NOTHING SAVED.',
      inputSchema: z.strictObject({
        id: diagramId,
        layers: z.array(z.string().min(1)).optional().describe('Layer names ("Data") or ids ("l2"). Empty: no focus, every layer as usual. Needed unless "hide", "show", "raise", "letDown", "putAllBack" or "cut" is given.'),
        hide: z.array(z.string().min(1)).optional().describe('Layers to take off the screen with nothing saved, by name or id. Empty: every layer hidden this way is back.'),
        show: z.array(z.string().min(1)).optional().describe('Layers to bring back on the screen, by name or id: each that was hidden there is back, and the others stay hidden.'),
        raise: z.string().min(1).optional().describe('ONE layer, by name or id, to raise by one step with the layers above it. A second call raises it a step more. The answer says how far it is raised, or why it stays.'),
        letDown: z.string().min(1).optional().describe('ONE raised layer, by name or id, to let down by one step.'),
        putAllBack: z.literal(true).optional().describe('true: every raised layer comes down, and every layer hidden on the screen is back.'),
        cut: z.string().min(1).optional().describe('ONE layer, by name or id: only it and the layers beneath it show, with nothing saved, for "show only the Data layer and what is under it". "none" takes the cut away, whoever set it (a layer of that name: by its id). Alone in its call. The answer says what shows.'),
        diagram: viewDiagram,
      }),
      // A raise asked twice goes two steps.
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ id, layers, hide, show, raise, letDown, putAllBack, cut, diagram }) => {
      const given = Object.entries({ raise, letDown, putAllBack, cut, layers, hide, show }).flatMap(([name, value]) => (value === undefined ? [] : [name]))
      const verb = RAISE_VERBS.find((word) => given.includes(word))
      const alone = verb ?? (cut === undefined ? undefined : 'cut')
      if (alone !== undefined) {
        // One action of its own, and no focus beside it: the focus and the hidden layers of the user stay as they stand.
        const beside = given.find((name) => name !== alone)
        if (beside !== undefined) throw new Error(`"${alone}" goes alone in its call, beside "id" and "diagram": "${beside}" was given too, so nothing was sent. Send each in a call of its own.`)
      }
      if (cut !== undefined) return sendView(id, [{ type: 'focusLayers', cut: endsCut(cut) ? null : cut }], diagram, cutAsked(cut))
      if (verb !== undefined) {
        const layer = verb === 'raise' ? raise : verb === 'letDown' ? letDown : undefined
        return sendView(id, [{ type: 'raiseLayer', do: verb, ...(layer === undefined ? {} : { layer }) }], diagram, raiseAsked(verb, layer))
      }
      // The focus is left as it is where only "hide" or "show" is given.
      const focus = layers === undefined && (hide !== undefined || show !== undefined) ? {} : { layers: layers ?? [] }
      const action: Record<string, unknown> = { type: 'focusLayers', ...focus, ...(hide === undefined ? {} : { hide }), ...(show === undefined ? {} : { show }) }
      const said = [
        layers === undefined ? '' : layers.length === 0 ? 'Layer focus is off.' : `In focus: ${layers.map((layer) => showBare(layer)).join(', ')}.`,
        hide === undefined ? '' : hide.length === 0 ? 'Every layer that an agent hid is back on the screen.' : `Hidden on the screen, nothing saved: ${hide.map((layer) => showBare(layer)).join(', ')}. show_all brings ${hide.length === 1 ? 'it' : 'them'} back.`,
        // Said before the page answers: true also of a layer that was on the screen, or that is hidden in the diagram itself.
        show === undefined ? '' : `Back on the screen, if hidden there: ${show.map((layer) => showBare(layer)).join(', ')}.`,
      ].filter(Boolean)
      return sendView(id, [action], diagram, said.join(' ') || 'Layer focus is off.')
    },
  )

  server.registerTool(
    'set_view',
    {
      title: 'Change how the diagram is looked at',
      description:
        `Change the user's view of the diagram: the flat 2D view or the 3D view, a viewpoint in 3D (iso, top, front, side), and what fills the view (everything, the selection, or the shapes you name). For "show it in 3D", "look from the top", "zoom to the payment services", "fit everything", "zoom in", "go to the Data layer", "move a bit to the left", "turn it a little to the left", "show it without perspective". A zone is a shape: name it in "frame" to go to it and what stands in it. Give any of them: the view and the viewpoint come first, then what is framed, then "zoom", "pan", "orbit" and "projection". The answer ends with what the person now sees; while they drag, type or turn the view themselves, the command waits for their hand (a window never waits: it opens at once or is dropped), and while they present their view is left alone and the answer says so (show_scenario drives a talk). This moves their camera, not the diagram; to keep a camera position in the diagram use the operation saveView. In the Basic interface it also drives the data flow: "flow" plays, pauses or stops it, and "flowOnly" shows only the data that the shapes you name send, like a click on their rows in the colour legend above the play bar. "flow": "burst" sends one burst of packets, alone in its call and at once or not at all. "phase" puts a phase of the drawing in hand on the canvas, and "pose" lays the whole camera in one step. "phase": ${STEPS_SAID} step one phase on or back, and the answer names the phase now in hand. There it records too: "record" starts or stops a take of what happens on the canvas, plays it or discards it. For "open the checkout diagram", "drawing" alone brings another diagram of the workspace to the front. For "show me the shortcuts" or "open the tutorials", "window" opens a window of the app on the person's page, and "windowAt" says where in it ("packs" in Settings). For "make it dark" or "stop the moving lines", "theme", "waits", "spotlight" or "moving" alone turns that switch of their page.`,
      inputSchema: z.strictObject({
        id: diagramId,
        mode: z.enum(['2d', '3d']).optional().describe('"2d": flat, from above, like a classic diagram. "3d": the layers stacked in space.'),
        viewpoint: z.enum(['iso', 'top', 'front', 'side']).optional().describe('3D only: where to look from. "iso" is the usual three-quarter view.'),
        frame: z.union([z.enum(['all', 'selection']), z.array(z.string().min(1)).min(1)]).optional().describe('What to fit into the view: "all", "selection", or a list of shapes (ids or labels).'),
        layers: z.array(z.string().min(1)).min(1).optional().describe('Layers to go to, by name ("Data") or id: their shapes are framed, with the shapes of "frame" when both are given.'),
        keepZoom: z.boolean().optional().describe('true, with a list in "frame" or with "layers": the least move that brings them into the window, at the zoom the person has. Nothing moves when they are in sight.'),
        saved: z.string().min(1).optional().describe('A saved view of the diagram, by its name ("Overview") or id: the person\'s camera goes there, as their own press on it does. Alone, or with "zoom" or "pan". The operation saveView makes one (get_view gives the camera to keep).'),
        // Any object is taken here: the server refuses what is no pose, with the sentence the other doors give.
        pose: z
          .record(z.string(), z.unknown())
          .optional()
          .describe(`The whole camera in one step, written as "camera" of get_view and as a saved view: ${POSE_LIKE}. "position" is where it stands and "target" what it looks at, each [x, y, z] with y up; "zoom" counts without perspective. The person's camera flies there as to a saved view, and the page turns to the flat view for a camera that looks straight down without perspective, else to 3D. Alone, or with "phase".`),
        zoom: z
          // Any number is taken here: one outside the range is refused by the server, with the sentence the other two doors give.
          .union([z.enum(['in', 'out']), z.number()])
          .optional()
          .describe(`"in" or "out": one step, as the person's own key. A number: that percent, as their status bar shows it (${ZOOM_PERCENT.least} to ${ZOOM_PERCENT.most}). With "frame": the shape in the middle at that percent, its neighbours in sight.`),
        pan: z.enum(PAN_WAYS).optional().describe('One step sideways, as the person\'s arrow key.'),
        orbit: z.enum(PAN_WAYS).optional().describe('One step round the diagram in the 3D view, as the person\'s key: "left" and "right" go round it, "up" looks more from above, "down" more from the side.'),
        projection: z.enum(PROJECTIONS_ASKED).optional().describe('3D only: "orthographic" shows the 3D view without perspective (parallel lines stay parallel), "perspective" with it.'),
        phase: z
          .string()
          .min(1)
          .max(200)
          .optional()
          .describe(`Put a phase of the drawing in hand on the canvas, by its name ("Pilot") or id, as the person's press on the phase bar: the canvas shows the drawing as of that phase. "${EVERY_PHASE}" puts every phase back. The tab stays where it is and nothing presents. ${STEPS_SAID} step one phase on or back from the phase in hand, as the arrows of the phase bar, and stay at an end: the answer names the phase now in hand. A phase with such a name or id comes first.`),
        flow: z
          .enum(FLOW_VERBS)
          .optional()
          .describe('The data flow of the Basic interface: "play", "pause" or "stop" it, like the buttons of its play bar. "burst" sends one packet from each selected shape, or from every source: alone in its call, nothing saved; the answer says how many went. get_view says whether it is playing, paused or stopped.'),
        flowOnly: z
          .array(z.string().min(1).max(LONGEST_FLOW_NAME))
          .max(MAX_FLOW_ONLY)
          .optional()
          .describe('Show only the data that these shapes send. Name each by its label in the colour legend above the play bar ("Rider [Person]") or by its id. An empty list shows every colour again. If the flow is stopped, also pass "flow": "play". A name that matches no legend row changes nothing: the error lists the rows that exist.'),
        record: z
          .enum(RECORD_VERBS)
          .optional()
          .describe('Record of the Basic interface, as the button at the top right of the canvas: "start" turns the tab Record on and begins a take of what happens on the canvas, your own changes too; "stop" ends it and holds the take, and also ends a replay or cancels a film that is being saved; "play" shows the held take on the canvas; "discard" forgets it, and is refused for a take that the person began: that one is theirs to discard. The answer says how the take stands, and get_view says it too. The person saves a take as a film with Save beside Play. Alone: give no other argument with it.'),
        diagram: viewDiagram,
        // Any text is taken here: the server refuses what is no id of a diagram, with the sentence the other doors give.
        drawing: z.string().optional().describe('Another diagram of the workspace, by its id (list_diagrams shows them): it comes to the front in the tab it has, or opens in a new tab beside the one the person is on. Alone: give no other argument with it.'),
        window: z
          .enum(WINDOW_WORDS)
          .optional()
          .describe('A window of the app, opened on the page of the person where their own key or menu row opens it: "shortcuts" (the keyboard shortcuts), "tutorials" (their list), "settings", "roadmap" (of a drawing with phases), "factoryFolders" (those of the workspace), "explanationPicture" (the picture that explains the selected item, large). Nothing else is done, and nothing opens over a window that stands. Alone, or with "windowAt".'),
        // Any text is taken here: the server refuses what is no place, with the sentence the other doors give.
        windowAt: z.string().optional().describe('Where "window" opens. With "settings": a tab ("general", "look", "agent", "packs") or a part ("zoneWalls", "cardStay", "connections", "textSize", "hearing", "voice"). With "tutorials": the id of one tutorial: the list opens at its row and the tutorial is not started. No other window takes it.'),
        theme: z.enum(THEME_WORDS).optional().describe('The page of the person in "dark" or "light", by their own command: their browser keeps it. Alone in its call beside "id", at once or not at all; the answer is the word of the page. Not done while they present or record a take. get_view says how it stands.'),
        waits: z.boolean().optional().describe('The signs that a run draws for waiting work in AI factory: true draws them, false hides them, by the command of the person: their browser keeps it. Alone in its call beside "id", at once or not at all; the answer is the word of the page. get_view says how it stands.'),
        spotlight: z.boolean().optional().describe('The spotlight while presenting: true turns it on, false off, by the command of the person: their browser keeps it. Alone in its call beside "id", and before a talk: it is not turned while the person presents; the answer is the word of the page. get_view says how it stands.'),
        moving: z.boolean().optional().describe('Every travelling dash and pulsing glow on the person\'s page: true lets them move, false holds them still, by their own command. No drawing is changed and no browser keeps it: a reload starts the lines. Not the "animate" of a connector. Alone in its call beside "id". get_view says how it stands.'),
      }),
      // A burst asked twice sends twice.
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (asked) => {
      const { id, mode, viewpoint, frame, layers, keepZoom, saved, pose, zoom, pan, orbit, projection, phase, flow, flowOnly, record, diagram, drawing, window, windowAt } = asked
      const turned = SWITCH_WORDS.find((word) => asked[word] !== undefined)
      if (turned !== undefined) {
        const beside = givenBeside(asked, ['id', turned])
        if (beside !== undefined) throw new Error(`"${turned}" goes alone in its call, beside "id": "${beside}" was given too, so nothing was sent.`)
        // What became of it is the page's to say. Under its chat the server holds the switch to a turn that the person typed.
        return sendView(id, [{ type: 'view', [turned]: asked[turned] }], undefined, `Asked for the switch "${turned}" of the page of the person.`, ownChat)
      }
      if (window !== undefined || windowAt !== undefined) {
        if (givenBeside(asked, ['id', 'window', 'windowAt']) !== undefined) {
          throw new Error('"window" goes alone, or with "windowAt": it opens a window of the app, and every other argument is about the view of the diagram. Send them in a call of their own.')
        }
        if (window === undefined) throw new Error('"windowAt" says where a window opens: send "window" with it.')
        // What became of it is the page's to say: the window by its title, or why it did not open.
        // Under its chat the server holds the window to a turn that the person typed.
        return sendView(id, [{ type: 'open', what: window, ...(windowAt === undefined ? {} : { at: windowAt }) }], undefined, `Asked for the window "${window}".`, ownChat)
      }
      if (record !== undefined) {
        if (givenBeside(asked, ['id', 'record']) !== undefined) {
          throw new Error('"record" goes alone: it starts, stops, plays or discards a take. Send what changes the view in a call of its own.')
        }
        return onDiagram(id, async (client, name) => {
          const sent = await client.sendUi(name, [{ type: 'record', do: record }], undefined, true)
          if (sent.tabs === 0) throw new Error(`Nobody has this diagram open in the app, so nothing was done. ${RECORD_NEEDS_A_TAB} The user can open it at ${client.urlOf(name)}`)
          const page = afterPage(sent)
          return say('only' in page ? page.only : recordAnswered(sent))
        })
      }
      if (drawing !== undefined) {
        if (givenBeside(asked, ['id', 'drawing']) !== undefined) {
          throw new Error('"drawing" goes alone: it brings another diagram of the workspace to the stage, and every other argument is about the diagram that is there. Send them in a call of their own.')
        }
        // What became of it is the page's to say: the tab that came to the front, a new tab, or why none.
        return sendView(id, [{ type: 'openDrawing', drawing }], undefined, `Asked for the diagram ${showBare(drawing)}.`)
      }
      if (flow === 'burst') {
        const beside = givenBeside(asked, ['id', 'diagram', 'flow'])
        if (beside !== undefined) throw new Error(`"flow": "burst" goes alone in its call, beside "id" and "diagram": "${beside}" was given too, so nothing was sent.`)
        // What became of it is the page's to say: how many packets went, or why none did.
        return sendView(id, [{ type: 'flow', do: flow }], diagram, 'Asked for one burst of the data flow, with nothing saved.')
      }
      const action: Record<string, unknown> = { type: 'view' }
      if (mode !== undefined) action.mode = mode
      if (viewpoint !== undefined) action.preset = viewpoint
      if (frame !== undefined) action.fit = frame
      if (layers !== undefined) action.layers = layers
      if (keepZoom !== undefined) action.keepZoom = keepZoom
      if (saved !== undefined) action.saved = saved
      if (pose !== undefined) action.pose = pose
      if (zoom !== undefined) action.zoom = zoom
      if (pan !== undefined) action.pan = pan
      if (orbit !== undefined) action.orbit = orbit
      if (projection !== undefined) action.projection = projection
      if (phase !== undefined) action.phase = phaseFromOutside(phase)
      const said = viewWords(asked)
      const viewSaid = `The view is now: ${said.join(', ') || 'unchanged (give mode, viewpoint, frame, layers, saved, pose, zoom, pan, orbit, projection or phase)'}.`
      if (flow === undefined && flowOnly === undefined) return sendView(id, [action], diagram, viewSaid)
      if (flow === 'stop' && flowOnly !== undefined && flowOnly.length > 0) throw new Error('"flow": "stop" shows every colour again: send "flowOnly" empty or leave it out.')
      // The data flow has an action of its own: sent alone where nothing of the view was asked, else after the view.
      const flowAction = { type: 'flow', ...(flow === undefined ? {} : { do: flow }), ...(flowOnly === undefined ? {} : { only: flowOnly }) }
      const flowSaid = [
        flow === undefined ? '' : FLOW_STANDS[flow],
        flowOnly === undefined ? '' : flowOnly.length === 0 ? 'every colour shown' : `showing only the data from ${flowOnly.map((name) => show(name)).join(', ')}`,
      ].filter(Boolean)
      try {
        return await sendView(id, said.length > 0 ? [action, flowAction] : [flowAction], diagram, `${said.length > 0 ? `${viewSaid} ` : ''}The data flow is now: ${flowSaid.join(', ')}.`)
      } catch (error) {
        // The server names the fields of the action; whoever called the tool is told its arguments.
        if (error instanceof ServerError && error.status === 400) throw new Error(error.message.replace(/^(actions\[\d+\] \(flow\): )"only/, '$1"flowOnly').replace(/^(actions\[\d+\] \(flow\): )"do"/, '$1"flow"'), { cause: error })
        throw error
      }
    },
  )

  server.registerTool(
    'open_inner_diagram',
    {
      title: 'Open the diagram inside a shape',
      description:
        'Open, in the user\'s app, the diagram a shape explodes into (its sub-diagram), so they see the inside. The shape must have one: the outline shows "explodes into g1", and the operation createSubDiagram makes one. After this the view tools are about the inner diagram, and operations on it take "diagram": "<its id>". close_inner_diagram goes back. With "tab": true the inner diagram also gets a tab of its own on the user\'s strip of open diagrams, and the answer says what became of it.',
      inputSchema: z.strictObject({
        id: diagramId,
        shape: z.string().min(1).describe('The shape to open: its id or label. The id or name of the sub-diagram itself works too.'),
        tab: z.unknown().optional().describe('true: one page alone obeys (the one whose view get_view reads), goes inside and gives the inner diagram a tab of its own on its strip of open diagrams; the answer says whether the tab opened, was there already, or why there is none. Leave it out and every page that shows the diagram goes inside.'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    // With `tab` the page says what became of it, so the first sentence says what was asked; a value that is not true is the server's to refuse.
    async ({ id, shape, tab }) =>
      tab === undefined
        ? sendView(id, [{ type: 'openDiagram', shape }], undefined, `Opened the diagram inside ${showBare(shape)}.`)
        : sendView(id, [{ type: 'openDiagram', shape, tab }], undefined, `Asked for the diagram inside ${showBare(shape)} in a tab of its own.`),
  )

  server.registerTool(
    'close_inner_diagram',
    {
      title: 'Go back out of an inner diagram',
      description: 'Close the inner diagram the user has open in the app and go back to the diagram it belongs to (one level up).',
      inputSchema: z.strictObject({ id: diagramId }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ id }) => sendView(id, [{ type: 'closeDiagram' }], undefined, 'Went back one level.'),
  )

  server.registerTool(
    'say',
    {
      title: 'Show a short message in the app',
      description:
        'Show a short message on the user\'s screen in the app (a toast that fades by itself): to tell them something happened where they are looking, such as "Showing only the 6 agents". One short sentence. Not for answers or explanations: those go in your reply.',
      inputSchema: z.strictObject({
        id: diagramId,
        message: z.string().min(1).max(300).describe('The message: one short sentence in plain words.'),
        tone: z.enum(['info', 'success', 'error']).optional().describe('"info" (default), "success" when something finished, "error" when something could not be done.'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ id, message, tone }) => sendView(id, [tone === undefined ? { type: 'toast', message } : { type: 'toast', message, tone }], undefined, 'Shown.'),
  )
}

/** Registers show_scenario. */
export function registerShowScenario(server: McpServer, given: ViewToolsGiven): void {
  const { onDiagram, ownChat, say, diagramId, partSaid, workRef, FACTORY_LENSES } = given

  server.registerTool(
    'show_scenario',
    {
      title: 'Show a scenario in the app',
      description:
        'The one view tool of the AI factory: take the user\'s tab to the AI factory interface and, as given, to a scenario, a view, the part of the scenario that plays, a what-if, a lens, a step or a moment, a piece of work to follow and a shape to point at; or set how fast it plays ("speed" alone changes nothing else); or start a presentation where the tab is, which the user walks slide by slide with their own keys ("present": true alone changes no interface), and turn its slide when they ask ("slide"); or do what the user does with a breakpoint ("breakpoint" alone changes no interface, no view and no scenario). "sendOne": true sends one piece of work into the run now, and "route" lights the route of the story so far (true) or only its step (false): each at once or not at all, NOTHING SAVED. For "show me how a ticket becomes a pull request", "play the busy day", "go to the step where CI fails", "show me where memory is read and written" ("lens": "memory"), "why did pull request 27 take so long" ("view": "observe", "work": 27, "pick": the shape). It changes what they see, never the diagram. ' +
        'Views: build (the drawing and its run properties), story (the lead, step by step, with captions), simulate (the load in time, with the scorecard), observe (the record of the run, as a trace), bottleneck (the load in time, with the one place that limits how much gets done and the things to try on it), movie (the lead filmed along its camera marks, to play and to export), phases (the drawing as of each phase, with the numbers of every phase side by side). The answer says whether anyone saw it.',
      inputSchema: z.strictObject({
        id: diagramId,
        scenario: z.string().min(1).max(200).optional().describe('The scenario to take in hand: its name or id. Default: the one the tab has in hand.'),
        view: viewRef.optional().describe(`The view to open: ${FACTORY_VIEW_IDS.join(', ')}, or the id of a view that was added (x-...). Default: the one the tab is in.`),
        part: z.enum(['lead', 'load']).optional().describe('The part of the scenario on the stage: "lead" (its first piece of work alone) or "load" (everything it sends). Default: what the view plays (Build and Story the lead, Simulate and Bottleneck the load).'),
        whatIf: z.string().min(1).max(200).optional().describe('Put one of the scenario\'s what-ifs on the stage: its name or id. "none" takes the what-if off.'),
        lens: z.enum(FACTORY_LENSES).optional().describe('What the shapes show and what is lit: none, setup (the numbers), by (who does the work), memory (memory and context), unattended (what runs by itself), record (what leaves a record), people, teams (which team each shape is of, and the connectors between teams), and with a run waiting, load (how busy), cost, time, outcomes.'),
        play: z.boolean().optional().describe('true: play it from where it is. Default false.'),
        beat: z.number().int().min(1).optional().describe('Go to this step and stop there (with "play": play from it), numbered as get_diagram and set_scenario number them: 1 is the first. A step that is not there is refused, with how many there are.'),
        time: z.number().min(0).optional().describe('Instead of "beat": go to this moment, in seconds from the start of the run.'),
        // The words of a piece of work and one more, which follows none. A union says only "Invalid input": the refusal lists what is accepted here.
        work: z
          .union([workRef, z.literal('none')], {
            error: (issue) => `Expected "lead", "slowest", "costliest", "failed", the number of a piece of work (1 is the first that entered) or "none" (stop following), not ${show(issue.input)}`,
          })
          .optional()
          .describe('The piece of work to follow: "lead", its number (as run_scenario lists them), or the "slowest", the "costliest" or the first that "failed". ("first" is the older word for "lead".) The answer names the piece of work that is followed; one the run does not have is refused, with how they are numbered. While one is followed, "beat" counts its own hops. "none": stop following; in Observe the list shows all work again. Alone, it changes nothing else.'),
        speed: z
          .union([z.number(), z.enum(SPEED_WORDS)])
          .optional()
          .describe(`How fast the scenario plays: ${SPEED_TAKES}. It plays and pauses nothing. The answer says the speed afterwards, or why it stayed.`),
        pick: z.string().min(1).max(200).optional().describe('What is written on a shape (or its id): select it and bring it into view; in Observe its first row is picked; in the other views what waits for it is lit and framed with it, where work waits for it. While the tab is presenting the shape is brought into view and not left selected.'),
        present: z.boolean().optional().describe('true: present (the interface hidden, the stage full screen, larger captions). Alone, the tab presents where it is: in AI factory the steps of the story are the slides, in Basic the saved views, in the Phases view the phases. The answer names the keys by which the user walks it. false: leave presenting.'),
        slide: z
          .union([z.enum(SLIDE_WORDS), z.number().int().min(1).max(MOST_SLIDE)])
          .optional()
          .describe('While the tab presents: turn the slide, as the user\'s own key does: "next", "back", "first" (in AI factory the start, before the first step) or the number of a slide (1 is the first). The answer says the slide in hand, or why nothing was turned. get_view says which slide is up.'),
        interface: z.enum(INTERFACES).optional().describe('Take the tab to this interface first: "factory" (AI factory) or "basic". Default: AI factory where a scenario, a view, a part, a what-if, a lens, a step, a moment, a piece of work or a shape is given; else the interface the tab is in.'),
        sendOne: z.literal(true).optional().describe('true: send one piece of work into the run now, as the key of the user does, from the source they have selected or from the first one. Where no run stands one is made first. The answer says that it was sent, or why not.'),
        route: z.boolean().optional().describe('In the Story view: true lights every shape and connector that the story told so far, false only the step again. The answer says what is lit, or why nothing changed.'),
        luck: z.enum(LUCK_WORDS).optional().describe('One of the 40 runs of the load on the stage of the user: "worst", "typical", "best", or "own" for the own run of the scenario again. The 40 runs are worked out in the Simulate view: with no count there the answer says why not. At once or not at all; nothing is written into the diagram.'),
        breakpoint: z
          .strictObject({ do: z.enum(BREAKPOINT_VERBS), shape: z.string().min(1).max(200).optional() })
          .optional()
          .describe('What the user does with a breakpoint, done by their own commands: { "do": "set" | "clear", "shape": what is written on a shape, or its id }, or { "do": "clearAll" | "putBack" | "next" | "back" }: clear every breakpoint, put the cleared ones back, put the run at the next arrival at a breakpoint, or back at the stop it left. A breakpoint pauses the run of AI factory, and also pauses the data flow of the Basic interface. The answer is what the page says after it; get_view lists the breakpoints and the stop. To go on from a stop: "play": true.'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (typed) => {
      const { id, scenario, view, part, whatIf, lens, play, beat, time, work, sendOne, route, luck, pick, present, slide, interface: taken, breakpoint } = typed
      if (beat !== undefined && time !== undefined) throw new Error('Give either "beat" (a step) or "time" (a moment), not both.')
      // A number that is no step of the playback bar is refused here, with the list: nothing is sent.
      const speed = readSpeed(typed.speed)
      if (typed.speed !== undefined && speed === undefined) throw new Error(`"speed" must be ${SPEED_TAKES}, not ${show(typed.speed)}.`)
      const wanted = { scenario, view, part, whatIf, lens, play, beat: beat === undefined ? undefined : beat - 1, time, work, speed, sendOne, route, luck, pick, present, slide, interface: taken, breakpoint }
      const twoInterfaces = interfaceRefused(wanted)
      if (twoInterfaces !== null) throw new Error(twoInterfaces)
      const actions = scenarioActions(wanted)
      const did = shownWords(typed)
      const showing = scenario === undefined ? 'Showing the scenario in hand' : `Showing the scenario ${show(scenario)}`
      // A call that only presents or turns a slide shows no scenario: it says what it asked of the tab, whose own words follow.
      const asked = [present === undefined ? '' : present ? 'to present where it is' : 'to stop presenting', slide === undefined ? '' : `for ${slideAsked(slide)}`].filter(Boolean).join(' and ')
      // A view that was added is said by its name, which the server's shelf knows: asked once the tab was sent there.
      const inView = async (client: ArchClient): Promise<string> =>
        view === undefined ? '' : isAddedViewId(view) ? ` in the view ${await addedViewNamed(client, view)}` : ` in the ${view[0].toUpperCase()}${view.slice(1)} view`
      return onDiagram(id, async (client, name) => {
        let sent
        try {
          // Under its chat the server holds "present": true to a turn that the person typed.
          sent = await client.sendUi(name, actions, undefined, true, ownChat)
        } catch (error) {
          if (!(error instanceof ServerError)) throw error
          // A piece of work the run does not have: the server names its field, this tool its argument.
          if (error.status === 400 && error.message.startsWith('"follow" ')) throw new Error(error.message.replace('"follow" ', '"work" '), { cause: error })
          // A step that is not there. The server counts steps from 0; this tool numbers them from 1, as the outline does.
          if (beat === undefined || error.steps === undefined) throw error
          throw new Error(noSuchStep('"beat"', beat, error.steps, scenario ? show(scenario) : 'the scenario in hand', '', error.following), { cause: error })
        }
        // Which piece of work that is, is the run's to say: the server works out the run of the tab's stage and
        // says it. Where it cannot know which part a tab shows (none has reported yet), the tab's own report does.
        const followed =
          work === undefined || letsWorkGo(work)
            ? ''
            : sent.following === undefined
              ? ' get_view says which piece of work the tab now follows ("Following: …").'
              : sent.note !== undefined
                ? ` ${sent.note}`
                : sent.following === null
                  ? ''
                  : ` That is ${JSON.stringify(sent.following)}.`
        const page = afterPage(sent)
        if ('only' in page) return say(page.only)
        // A speed, a piece of work let go or sent, the route of a story, one of the forty runs or a breakpoint asked alone shows no scenario: whether a tab took it, then the page's own words.
        if (actions[0].type !== 'factory') return say(`${seenBy(sent, client.urlOf(name))}${page.ends}`)
        if (presentsAlone(wanted)) return say(`Asked the tab ${asked}.\n${seenBy(sent, client.urlOf(name))}${page.ends}`)
        const { document } = await client.get(name)
        const why = [...partSaid(document, part), ...(view === 'phases' ? noPhasesSaid(document) : [])].map((line) => `\n${line}`).join('')
        return say(`${showing}${await inView(client)}${did.length > 0 ? `, ${did.join(', ')}` : ''}.${followed}${why}\n${seenBy(sent, client.urlOf(name))}${page.ends}`)
      })
    },
  )
}
