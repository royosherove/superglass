import { FACTORY_LENS_IDS, FACTORY_VIEW_IDS } from '../../src/api'
import { LONGEST_FOUND_ID, show, showId, showSome } from '../../src/api/fields'
import { noPhasesSaid } from '../../src/api/phasesSaid'
import { BREAKPOINT_VERBS, droppedSaid, factoryAsked, FLOW_VERBS, isAddedViewId, matchedSaid, MOST_SLIDE, PAN_WAYS, PHASE_STEPS, phaseFromOutside, POSE_LIKE, letsWorkGo, LUCK_WORDS, presentsAlone, readSlide, readSpeed, RECORD_NEEDS_A_TAB, RECORD_VERBS, recordAnswered, refusedSaid, SEND_3D_WITH_IT, SHOW_ONLY_FIELDS, SLIDE_WORDS, SPEED_TAKES, THEME_WORDS, toldBack, WINDOW_WORDS, ZOOM_PERCENT } from '../../src/api/view'
import type { ShowOnlyField, UiBreakpointVerb, UiLuck, UiSlide, UiSpeed, ViewReport } from '../../src/api/view'
import { jsonOf } from '../../src/model/line'
import { MOVIE_SPEEDS } from '../../src/model/movie'
import { NAME } from '../../src/name.mjs'
import { ServerError } from '../client'
import type { SentActions } from '../client'
import { flag, list, number, parserSaid, text } from '../args'
import { DIAGRAM_ARGUMENT, GLOBAL_HELP } from '../command'
import type { Command, Context, Outcome } from '../command'
import { CliError, EXIT, UsageError } from '../errors'
import { readSource } from '../files'
import { noSuchStep, wrapped } from '../format'
import { commandName } from '../host/installed'
import { placeTyped, serveItWith } from '../many'
import { toCopy } from '../toCopy'
import { forgivingId, resolveWhere } from '../where'

/**
 * The view: what a person has in front of them in the app, and changing it from the command line. None of
 * this touches the diagram; it is sent to the tabs that have it open, so it needs the server.
 */

const VERBS = ['select', 'show-only', 'show-all', 'focus', 'hide', 'show', 'raise', 'let-down', 'layers-back', '2d', '3d', 'frame', 'zoom', 'pan', 'orbit', 'open', 'close', 'say', 'scenario', 'flow', 'breakpoint', 'theme', 'waits', 'spotlight', 'moving', 'present', 'record', 'phase', 'pose', 'window'] as const
type Verb = (typeof VERBS)[number]

const VIEWPOINTS = ['iso', 'top', 'front', 'side']
const TONES = ['info', 'success', 'error']
const PARTS = ['lead', 'load']
/** The pieces of work a run can be asked for by a word; a number names one too. "first" is the older word for the lead. */
export const WORK_WORDS = ['lead', 'slowest', 'costliest', 'failed'] as const

/** A rule for show-only as its options hold it: the values of each option that was given. */
type ShapeRule = Partial<Record<ShowOnlyField, string[]>>

/** The options of a rule, as a sentence names them: "--concept, --kind, --family, --does or --state". */
const RULE_OPTIONS = SHOW_ONLY_FIELDS.map((field) => `--${field}`).join(', ').replace(/, (?=[^,]*$)/, ' or ')

/** What a command that needs the app says where no server runs. A command with --dir works on the folder alone: once the folder is served it is sent without. */
export const notServedYet = ({ dir }: Context['globals']): string =>
  `which is served by the ${NAME.display} server, and none is running. Start one with "${serveItWith(dir)}", open the diagram ("${commandName()} open <diagram>"), then try again${dir === undefined ? '' : ' without --dir'}.`

/** The line that says how a diagram is opened in the app, for a person to copy: it names the diagram only where a shell hands its id on as it is. */
export const openItWith = (id: string, place = ''): string => `Open it with: ${commandName()} open ${toCopy(id, '<the diagram>', LONGEST_FOUND_ID)}${place}`

/** "none", however it is written: no what-if. */
export function isNone(written: string): boolean {
  return written.trim().toLowerCase() === 'none'
}

/**
 * A piece of work as it is written on a command line: "lead", "slowest", "costliest", "failed" or its number
 * ("first" is still read, as the lead). Undefined for anything else.
 */
export function workNamed(written: string): (typeof WORK_WORDS)[number] | number | undefined {
  const word = written.trim().toLowerCase()
  if (word === 'first') return 'lead'
  const known = WORK_WORDS.find((candidate) => candidate === word)
  if (known) return known
  return /^\d+$/.test(word) ? Number(word) : undefined
}

/** A speed as it is written on a command line: a step of the playback bar, or "faster" or "slower". Undefined for anything else. */
export function speedNamed(written: string): UiSpeed | undefined {
  const word = written.trim().toLowerCase()
  return readSpeed(word) ?? (/^\d+(\.\d+)?$/.test(word) ? readSpeed(Number(word)) : undefined)
}

/** The two interfaces of a tab, by the names an action takes. */
export const INTERFACES = ['factory', 'basic'] as const

/** Where a tab is taken in the AI factory, and a presentation that it starts, turns or ends where it is: every field is optional. */
export interface ScenarioView {
  /** The scenario to take in hand: its name or id. */
  scenario?: string
  view?: string
  part?: string
  /** A what-if's name or id; "none" takes the what-if off the stage. */
  whatIf?: string
  lens?: string
  play?: boolean
  /** A step to go to, 0 the first. */
  beat?: number
  /** A moment to go to instead, in seconds from the start of the run. */
  time?: number
  /** The piece of work to follow; "none" lets go of the one that is followed. */
  work?: string | number
  /** How fast the scenario plays: a step of the playback bar, or one step faster or slower. */
  speed?: UiSpeed
  /** One piece of work is sent into the run now. */
  sendOne?: true
  /** In Story: everything told so far is lit (true), or only the step again (false). */
  route?: boolean
  /** One of the forty runs of the load is shown: the worst, the typical one, the best, or the own run of the scenario. */
  luck?: UiLuck
  /** What is written on a shape: it is selected and brought into view. */
  pick?: string
  present?: boolean
  /** While the tab presents: the slide to turn to. */
  slide?: UiSlide
  /** The interface to take the tab to first. Default: AI factory where something of it is asked, else the one the tab is in. */
  interface?: (typeof INTERFACES)[number]
  /** What to do with a breakpoint, after the tab is where the rest takes it: the fields of the `breakpoint` action. */
  breakpoint?: { do: UiBreakpointVerb; shape?: string }
}

/** Why "interface": "basic" cannot go with what else is asked, in one sentence that names both; null where it can. */
export function interfaceRefused(wanted: ScenarioView): string | null {
  const field = wanted.interface === 'basic' ? factoryAsked(wanted) : undefined
  return field === undefined ? null : `"interface": "basic" does not go with "${field}": a scenario, a view, a part, a what-if, a lens, a step, a moment, a piece of work and a shape to point at belong to AI factory. Leave one of the two out.`
}

/**
 * The two view actions that take a tab somewhere in the AI factory (docs/api.md, "The view"): `factory`, and
 * `playback` when there is a step, a moment, a piece of work or a shape to go to. Pure; the server checks them.
 * The interface: the one that is asked; else none where nothing but presenting or a slide is asked, so that a
 * tab presents where it is; else AI factory. A speed, a piece of work let go, one piece of work sent, the route
 * of a story lit and a breakpoint go last, in that order, each as an action of its own; asked alone they are
 * the whole list, and the tab is taken nowhere.
 */
export function scenarioActions(wanted: ScenarioView): Array<Record<string, unknown>> {
  const letsGo = letsWorkGo(wanted.work)
  const work = letsGo ? undefined : wanted.work
  const last = [
    ...(wanted.speed === undefined ? [] : [{ type: 'playback', do: 'speed', speed: wanted.speed }]),
    ...(letsGo ? [{ type: 'playback', do: 'allWork' }] : []),
    ...(wanted.sendOne === true ? [{ type: 'playback', do: 'sendOne' }] : []),
    ...(wanted.route === undefined ? [] : [{ type: 'playback', do: wanted.route ? 'route' : 'stepOnly' }]),
    ...(wanted.luck === undefined ? [] : [{ type: 'playback', do: 'luck', luck: wanted.luck }]),
    ...(wanted.breakpoint === undefined ? [] : [{ type: 'breakpoint', ...wanted.breakpoint }]),
  ]
  if (last.length > 0 && wanted.interface === undefined && factoryAsked(wanted) === undefined && !presentsAlone(wanted)) return last
  const mode = wanted.interface ?? (presentsAlone(wanted) ? undefined : 'factory')
  const factory: Record<string, unknown> = { type: 'factory', ...(mode === undefined ? {} : { mode }) }
  if (wanted.view !== undefined) factory.view = wanted.view
  if (wanted.scenario !== undefined) factory.scenario = wanted.scenario
  if (wanted.part !== undefined) factory.part = wanted.part
  if (wanted.whatIf !== undefined) factory.whatIf = isNone(wanted.whatIf) ? null : wanted.whatIf
  if (wanted.lens !== undefined) factory.lens = wanted.lens
  if (wanted.present !== undefined) factory.present = wanted.present
  if (wanted.slide !== undefined) factory.slide = wanted.slide
  const actions = [factory]
  if (wanted.play || wanted.beat !== undefined || wanted.time !== undefined || work !== undefined || wanted.pick !== undefined) {
    // A step, a piece of work or a shape to look at is something to stop at: without "play" the tab pauses there
    // (a bare seek would leave a scenario that is playing to run on).
    const playback: Record<string, unknown> = { type: 'playback', do: wanted.play ? 'play' : 'pause' }
    if (wanted.beat !== undefined) playback.beat = wanted.beat
    else if (wanted.time !== undefined) playback.time = wanted.time
    if (work !== undefined) playback.follow = work === 'first' ? 'lead' : work
    if (wanted.pick !== undefined) playback.pick = wanted.pick
    actions.push(playback)
  }
  return [...actions, ...last]
}

/** The two words of a switch: after --route, where on lights everything that the story told so far and off only the step again, and after the verbs waits, spotlight and moving. */
const ON_OFF: ReadonlyMap<string, boolean> = new Map([['on', true], ['off', false]])

/** What "view … scenario" is told where no scenario, or more than one, stands after it, or where what is asked without one goes somewhere. */
const SCENARIO_NEEDS = '"view scenario" needs one scenario: its name (in quotes when it has spaces) or its id. With none after it, it takes --speed, --work none, --send-one, --route and --luck alone, and the tab is taken nowhere.'

/** The options of "view … scenario" by the field of the action each one becomes. */
const SCENARIO_FLAGS: Record<string, string> = { view: '--view', part: '--part', whatIf: '--what-if', lens: '--lens', present: '--present', beat: '--beat', time: '--time', follow: '--work', pick: '--pick', speed: '--speed' }

/**
 * A refusal of "view … scenario" in the words of the command line: the server says which action of the list it
 * refused and names its field ('actions[0] (factory): "whatIf" …'); whoever typed flags is told the flag.
 */
export function scenarioRefusalInFlags(message: string): string {
  return message
    .replace(/^actions\[\d+\] \((?:factory|playback)\): /, '')
    .replace(/^"(view|part|whatIf|lens|present|beat|time|follow|pick|speed)"(:?) /, (_all, field: string, colon: string) => `${SCENARIO_FLAGS[field]}${colon} `)
    .replace(/; null for none\.$/, '; none takes the what-if off.')
}

/** A verb of the `breakpoint` action as the command line writes it: "clearAll" is clear-all. */
const dashed = (verb: string): string => verb.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
/** The verbs of "view … breakpoint", as a sentence lists them. */
const BREAKPOINT_WORDS = BREAKPOINT_VERBS.map(dashed).join(', ')

/**
 * A refusal of "view … flow" in the words of the command line: the server names the field of the action
 * ('actions[0] (flow): "only" …'); whoever typed options is told the option.
 */
export function flowRefusalInFlags(message: string): string {
  return message.replace(/^actions\[\d+\] \(flow\): /, '').replace(/^"only(?:\[\d+\])?" /, '--only ')
}

/**
 * What a page says of a slide in the words of the command line: the page names the fields of the action
 * ('"present": true starts one'); whoever typed words is told the words.
 */
export function presentInWords(sentence: string, place = ''): string {
  return sentence.replace('"present": true starts one', `"${commandName()} view <diagram> present${place}" starts one`).replace('"slide": "first" goes', '"present first" goes')
}

/** What a page says of a step round in the flat view names the field of the action: after the verb orbit, which takes no other, it names the command to run first. */
export function orbitInWords(sentence: string, place = ''): string {
  return sentence.replace(SEND_3D_WITH_IT, `Run "${commandName()} view <diagram> 3d${place}" first.`)
}

/**
 * What the command says once the tabs have answered a list of actions: the sentences, the fields of --json and
 * the exit code. `asked`: the verb and the rule that were typed, the address of the server, what is said of
 * a drawing with no phases, and the place that was typed.
 */
export function sentSaid(sent: SentActions & ViewReport, asked: { verb: string | undefined; rule: ShapeRule; server: string; noPhases: string; place?: string }): Outcome {
  const { verb, rule, noPhases, place } = asked
  // After --work: the piece of work the tab follows, as the run says it, and why when it is not the one asked for.
  const follows = sent.following === undefined ? '' : sent.note !== undefined ? ` ${sent.note}` : sent.following === null ? '' : ` Following ${JSON.stringify(sent.following)}.`
  const went = sent.moved ? ` The tab was showing another diagram, so it was taken to ${sent.diagram === undefined || sent.diagram === 'root' ? 'the main diagram' : `sub-diagram ${sent.diagram}`} first.` : ''
  const records = verb === 'record'
  const seen = sent.tabs === 0 ? `Nobody has ${showId(sent.id)} open in the app, so ${records ? `nothing was done. ${RECORD_NEEDS_A_TAB}` : 'nobody saw it.'} ${openItWith(sent.id, place)}` : `Done in ${sent.tabs === 1 ? 'the tab' : `the ${sent.tabs} tabs`} that ${sent.tabs === 1 ? 'has' : 'have'} ${showId(sent.id)} open.${went}${follows}`
  const followed = sent.following === undefined ? {} : { following: sent.following, ...(sent.note === undefined ? {} : { note: sent.note }) }
  // What the page did with it, where a page said so: a list its person's busy hand dropped changed nothing.
  const dropped = droppedSaid(sent)
  // What a page says of a slide or of a step round names the fields of the action: after the verb present or orbit it is said in the words that were typed.
  const worded = (sentence: string): string => (verb === 'present' ? presentInWords(sentence, place) : verb === 'orbit' ? orbitInWords(sentence, place) : sentence)
  // What a page refused (a name that matches no row of its colour legend, a slide that is not there): nothing of that action was done there.
  const refusedByPage = sent.tabs === 0 ? null : refusedSaid(sent)
  const refused = refusedByPage === null ? null : worded(refusedByPage)
  const told = worded(toldBack(sent))
  // After a rule: which shapes it matched, as the server sent them on.
  const matched = Object.keys(rule).length === 0 ? '' : `Showing only ${matchedSaid(sent.actions.flatMap((action) => (action.type === 'showOnly' ? action.shapes : [])))}.\n`
  const reported = sent.did === undefined ? {} : { did: sent.did, ...(sent.view === undefined ? {} : { view: sent.view }), ...(sent.sees === undefined ? {} : { sees: sent.sees }) }
  return {
    json: { id: sent.id, server: asked.server, actions: sent.actions, tabs: sent.tabs, ...followed, ...(sent.diagram === undefined ? {} : { diagram: sent.diagram, moved: sent.moved === true }), ...reported },
    text: dropped ?? refused ?? (records && sent.tabs > 0 ? recordAnswered(sent) : `${matched}${told && sent.tabs > 0 ? `${seen}\n${told}` : seen}${noPhases}`),
    exit: sent.tabs === 0 || dropped !== null ? EXIT.unavailable : refused !== null ? EXIT.refused : EXIT.ok,
  }
}

/** True for what --actions holds as the actions themselves: a list, or one action, begins with a bracket. Anything else names a file. */
const typedHere = (written: string): boolean => ['[', '{', ''].includes(written.trimStart().charAt(0))

/** The view actions a command line asks for (docs/api.md, "The view"). Pure. */
export function viewActions(
  verb: string,
  rest: readonly string[],
  options: {
    connectors?: readonly string[]
    viewpoint?: string
    frame?: string
    tone?: string
    keepView?: boolean
    where?: ShapeRule
    layers?: readonly string[]
    keepZoom?: boolean
    saved?: string
    zoom?: string
    projection?: string
    view?: string
    play?: boolean
    beat?: number
    time?: number
    part?: string
    whatIf?: string
    lens?: string
    work?: string
    speed?: string
    sendOne?: boolean
    route?: string
    luck?: string
    pick?: string
    present?: boolean
    interface?: string
    only?: readonly string[]
    all?: boolean
  } = {},
): Array<Record<string, unknown>> {
  const usage = (message: string): never => {
    throw new UsageError(message, 'view')
  }
  if (!(VERBS as readonly string[]).includes(verb)) usage(`"view" does not know ${show(verb)}. It takes: ${VERBS.join(', ')} (or nothing, to see what is on screen).`)
  if (options.viewpoint !== undefined && !VIEWPOINTS.includes(options.viewpoint)) usage(`--viewpoint must be one of ${VIEWPOINTS.join(', ')}, not ${show(options.viewpoint)}.`)
  if (options.tone !== undefined && !TONES.includes(options.tone)) usage(`--tone must be one of ${TONES.join(', ')}, not ${show(options.tone)}.`)
  if (options.interface !== undefined && verb !== 'present') usage(`--interface goes with present: ${commandName()} view <diagram> present --interface basic`)
  if (options.projection !== undefined && verb !== '3d') usage(`--projection goes with 3d: ${commandName()} view <diagram> 3d --projection orthographic`)
  if (options.interface !== undefined && !(INTERFACES as readonly string[]).includes(options.interface)) usage(`--interface must be one of ${INTERFACES.join(', ')}, not ${show(options.interface)}.`)
  const framed = (value: string | undefined): unknown => (value === undefined ? undefined : value === 'all' || value === 'selection' ? value : value.split(',').map((part) => part.trim()).filter(Boolean))
  const needs = (what: string): void => {
    if (rest.length === 0) usage(`"view ${verb}" needs ${what}.`)
  }
  const none = (): void => {
    if (rest.length > 0) usage(`"view ${verb}" takes nothing after it; got ${showSome(rest)}.`)
  }
  // A zoom as it is written, after the verb "zoom" or after --zoom: in, out, or a percent ("100", "100%"). The server holds the range.
  const zoomTo = (value: string, asked: string): 'in' | 'out' | number => {
    const written = value.trim().toLowerCase()
    if (written === 'in' || written === 'out') return written
    if (!/^\d+(\.\d+)?%?$/.test(written)) usage(`${asked} needs in, out or a percent from ${ZOOM_PERCENT.least} to ${ZOOM_PERCENT.most}, as the status bar shows it.`)
    return Number(written.replace('%', ''))
  }
  switch (verb as Verb) {
    case 'select':
      return [{ type: 'select', shapes: [...rest], connectors: [...(options.connectors ?? [])] }]
    case 'show-only': {
      const rule = options.where !== undefined && Object.keys(options.where).length > 0 ? options.where : undefined
      if (rule && rest.length > 0) usage(`"view show-only" takes shapes or a rule, not both: name the shapes (ids or labels), or give ${RULE_OPTIONS} and no shape.`)
      if (!rule) needs(`the shapes to show (ids or labels), or a rule: ${RULE_OPTIONS}`)
      const actions: Array<Record<string, unknown>> = [rule ? { type: 'showOnly', where: rule } : { type: 'showOnly', shapes: [...rest] }]
      // The shapes of a rule are known only to the server: a fit of everything frames what is shown alone.
      if (!options.keepView) actions.push({ type: 'view', fit: rule ? 'all' : [...rest] })
      return actions
    }
    case 'show-all':
      none()
      return [{ type: 'showAll' }]
    case 'focus':
      return [{ type: 'focusLayers', layers: [...rest] }]
    case 'hide':
      return [{ type: 'focusLayers', hide: [...rest] }]
    case 'show':
      needs('the layers to bring back (show-all brings back every layer)')
      return [{ type: 'focusLayers', show: [...rest] }]
    case 'raise':
    case 'let-down':
      if (rest.length !== 1) usage(`"view ${verb}" takes one layer, by its name or its id: ${verb === 'raise' ? 'it goes one step up in the 3D view, with the layers above it' : 'it comes one step down'}.`)
      return [{ type: 'raiseLayer', do: verb === 'raise' ? 'raise' : 'letDown', layer: rest[0] }]
    case 'layers-back':
      none()
      return [{ type: 'raiseLayer', do: 'putAllBack' }]
    case 'zoom':
      return [{ type: 'view', zoom: zoomTo(rest.length === 1 ? rest[0] : '', '"view zoom"') }]
    case 'pan':
    case 'orbit': {
      const way = PAN_WAYS.find((one) => rest.length === 1 && one === rest[0].trim().toLowerCase())
      if (!way) usage(`"view ${verb}" needs one of ${PAN_WAYS.join(', ')}: ${verb === 'pan' ? 'one step sideways, as the arrow key' : 'one step round the 3D view, as the key'}.`)
      return [{ type: 'view', [verb]: way }]
    }
    case '2d':
    case '3d': {
      none()
      const action: Record<string, unknown> = { type: 'view', mode: verb }
      if (options.viewpoint !== undefined) action.preset = options.viewpoint
      if (options.frame !== undefined) action.fit = framed(options.frame)
      if (options.zoom !== undefined) action.zoom = zoomTo(options.zoom, '--zoom')
      if (options.projection !== undefined) action.projection = options.projection
      return [action]
    }
    case 'frame': {
      if (options.saved !== undefined) {
        if (rest.length > 0 || (options.layers ?? []).length > 0 || options.keepZoom || options.viewpoint !== undefined) usage('--saved goes to a saved view as it was saved: give it with "frame" alone, or with --zoom.')
        return [{ type: 'view', saved: options.saved, ...(options.zoom === undefined ? {} : { zoom: zoomTo(options.zoom, '--zoom') }) }]
      }
      const layers = options.layers ?? []
      // With --layer and no shape, the layers' shapes alone are framed.
      const action: Record<string, unknown> = layers.length > 0 && rest.length === 0 ? { type: 'view' } : { type: 'view', fit: rest.length === 0 ? 'all' : rest.length === 1 && (rest[0] === 'all' || rest[0] === 'selection') ? rest[0] : [...rest] }
      if (layers.length > 0) action.layers = [...layers]
      if (options.keepZoom) action.keepZoom = true
      if (options.viewpoint !== undefined) action.preset = options.viewpoint
      if (options.zoom !== undefined) action.zoom = zoomTo(options.zoom, '--zoom')
      return [action]
    }
    case 'open':
      if (rest.length !== 1) usage('"view open" needs one shape: the one whose inner diagram to open.')
      return [{ type: 'openDiagram', shape: rest[0] }]
    case 'close':
      none()
      return [{ type: 'closeDiagram' }]
    case 'scenario': {
      // With no scenario named, only what is done where the tab stands is taken: anything that goes somewhere needs the scenario it goes to.
      const goesSomewhere = [options.view, options.part, options.whatIf, options.lens, options.beat, options.time, options.pick, options.present].some((asked) => asked !== undefined) || options.play === true || (options.work !== undefined && !letsWorkGo(options.work))
      const staysHere = options.speed !== undefined || letsWorkGo(options.work) || options.sendOne === true || options.route !== undefined || options.luck !== undefined
      if (rest.length > 1 || (rest.length === 0 && (goesSomewhere || !staysHere))) usage(SCENARIO_NEEDS)
      const oneOf = (option: string, value: string | undefined, allowed: readonly string[]): void => {
        if (value !== undefined && !allowed.includes(value)) usage(`${option} must be one of ${allowed.join(', ')}, not ${show(value)}.`)
      }
      // The id of a view that was added (x-...) is passed on: only the server knows which are added.
      if (!isAddedViewId(options.view)) oneOf('--view', options.view, FACTORY_VIEW_IDS)
      oneOf('--part', options.part, PARTS)
      oneOf('--lens', options.lens, FACTORY_LENS_IDS)
      if (options.play && options.beat !== undefined) usage('Give either --play or --beat, not both.')
      if (options.beat !== undefined && options.time !== undefined) usage('Give either --beat (a step) or --time (a moment), not both.')
      // "none" after --work lets go of the piece of work that is followed: it is read here alone, not where a run or a picture names its work.
      const work = options.work === undefined ? undefined : letsWorkGo(options.work) ? 'none' : workNamed(options.work)
      if (options.work !== undefined && work === undefined) usage(`--work must be one of ${WORK_WORDS.join(', ')}, the number of a piece of work, or none (stop following), not ${show(options.work)}.`)
      const speed = options.speed === undefined ? undefined : speedNamed(options.speed)
      if (options.speed !== undefined && speed === undefined) usage(`--speed must be ${SPEED_TAKES}, not ${show(options.speed)}.`)
      const route = options.route === undefined ? undefined : ON_OFF.get(options.route.trim().toLowerCase())
      if (options.route !== undefined && route === undefined) usage(`--route must be on (everything that the story told so far is lit) or off (only the step again), not ${show(options.route)}.`)
      const asksLuck = options.luck?.trim().toLowerCase()
      const luck = LUCK_WORDS.find((word) => word === asksLuck)
      if (options.luck !== undefined && luck === undefined) usage(`--luck must be one of ${LUCK_WORDS.join(', ')} (of the 40 runs of the load; own is the own run of the scenario), not ${show(options.luck)}.`)
      if (options.whatIf !== undefined && options.whatIf.trim() === '') usage('--what-if needs the name of a what-if, or none.')
      if (options.pick !== undefined && options.pick.trim() === '') usage('--pick needs what is written on a shape, or its id.')
      // Steps are numbered from 1 on the command line, as the outline numbers them; a beat counts from 0.
      return scenarioActions({
        scenario: rest[0],
        view: options.view,
        part: options.part,
        whatIf: options.whatIf,
        lens: options.lens,
        play: options.play,
        beat: options.beat === undefined ? undefined : options.beat - 1,
        time: options.time,
        work,
        speed,
        ...(options.sendOne ? { sendOne: true as const } : {}),
        route,
        luck,
        pick: options.pick,
        present: options.present,
      })
    }
    case 'present': {
      const word = rest[0]?.trim().toLowerCase()
      const slide = word === undefined || word === 'end' ? undefined : readSlide(/^\d+$/.test(word) ? Number(word) : word)
      if (rest.length > 1 || (word !== undefined && word !== 'end' && slide === undefined)) {
        usage(`"view present" takes nothing after it (start presenting), one of ${SLIDE_WORDS.join(', ')} or the number of a slide from 1 to ${MOST_SLIDE} (turn the slide), or end (stop presenting), not ${showSome(rest)}.`)
      }
      return scenarioActions({ interface: INTERFACES.find((id) => id === options.interface), ...(word === undefined ? { present: true } : word === 'end' ? { present: false } : { slide }) })
    }
    case 'flow': {
      const [verb, ...more] = rest
      const does = FLOW_VERBS.find((one) => one === verb)
      if (more.length > 0 || (verb !== undefined && does === undefined)) usage(`"view flow" takes one of ${FLOW_VERBS.join(', ')} after it, not ${showSome(rest)}.`)
      const only = options.only ?? []
      if (only.some((name) => name.trim() === '')) usage('--only needs a shape: its label in the colour legend above the play bar, or its id.')
      if (options.all && only.length > 0) usage('Give either --only (the shapes whose data to show alone) or --all (every colour again), not both.')
      if (does === 'stop' && only.length > 0) usage('"view flow stop" shows every colour again: leave --only out.')
      if (does === 'burst' && (only.length > 0 || options.all)) usage('"view flow burst" sends from the selected shapes or from every source: leave --only and --all out.')
      if (does === undefined && only.length === 0 && !options.all) usage(`"view flow" needs one of ${FLOW_VERBS.join(', ')}, or --only <shape>, or --all.`)
      return [{ type: 'flow', ...(does === undefined ? {} : { do: does }), ...(only.length > 0 ? { only: [...only] } : options.all ? { only: [] } : {}) }]
    }
    case 'phase': {
      const [phase, ...more] = rest
      if (phase === undefined || phase.trim() === '' || more.length > 0) return usage(`"view phase" takes one phase after it, by its name or its id, or none for every phase: not ${rest.length === 0 ? 'nothing' : showSome(rest)}. The words ${PHASE_STEPS.join(' and ')} step one phase on or back; a phase of the drawing with such a name or id comes first.`)
      return [{ type: 'view', phase: phaseFromOutside(phase) }]
    }
    case 'pose': {
      const written = rest.length === 1 ? rest[0] : ''
      try {
        return [{ type: 'view', pose: JSON.parse(written) }]
      } catch {
        return usage(`"view pose" takes the whole camera after it as one JSON text, as "camera" of the view says it: '${POSE_LIKE}'.`)
      }
    }
    case 'theme': {
      const theme = rest.length === 1 ? THEME_WORDS.find((word) => word === rest[0].trim().toLowerCase()) : undefined
      return theme === undefined ? usage(`"view theme" takes ${THEME_WORDS.join(' or ')} after it, not ${rest.length === 0 ? 'nothing' : showSome(rest)}.`) : [{ type: 'view', theme }]
    }
    case 'waits':
    case 'spotlight':
    case 'moving': {
      const on = rest.length === 1 ? ON_OFF.get(rest[0].trim().toLowerCase()) : undefined
      return on === undefined ? usage(`"view ${verb}" takes on or off after it, not ${rest.length === 0 ? 'nothing' : showSome(rest)}.`) : [{ type: 'view', [verb]: on }]
    }
    case 'window': {
      const [word, at, ...more] = rest
      const what = WINDOW_WORDS.find((one) => one === word)
      if (what === undefined || more.length > 0) return usage(`"view window" takes one of ${WINDOW_WORDS.join(', ')} after it, then a place where the window takes one, not ${rest.length === 0 ? 'nothing' : showSome(rest)}.`)
      return [at === undefined ? { type: 'open', what } : { type: 'open', what, at }]
    }
    case 'record': {
      const [word, ...more] = rest
      const does = RECORD_VERBS.find((one) => one === word)
      if (does === undefined || more.length > 0) return usage(`"view record" takes one of ${RECORD_VERBS.join(', ')} after it, not ${rest.length === 0 ? 'nothing' : showSome(rest)}.`)
      return [{ type: 'record', do: does }]
    }
    case 'breakpoint': {
      const [word, ...shape] = rest
      if (word === undefined) usage(`"view breakpoint" needs one of ${BREAKPOINT_WORDS}.`)
      const does = BREAKPOINT_VERBS.find((one) => one === word || dashed(one) === word)
      if (does === undefined) return usage(`"view breakpoint" takes one of ${BREAKPOINT_WORDS} after it, not ${show(word)}.`)
      if (does !== 'set' && does !== 'clear') {
        if (shape.length > 0) usage(`"view breakpoint ${dashed(does)}" takes nothing after it; got ${showSome(shape)}.`)
        return [{ type: 'breakpoint', do: does }]
      }
      if (shape.length === 0) usage(`"view breakpoint ${does}" needs a shape: what is written on it, or its id.`)
      return [{ type: 'breakpoint', do: does, shape: shape.join(' ') }]
    }
    default: {
      needs('the message')
      const message = rest.join(' ')
      return [options.tone === undefined ? { type: 'toast', message } : { type: 'toast', message, tone: options.tone }]
    }
  }
}

export const viewCommand: Command = {
  name: 'view',
  group: 'Drawing',
  summary: 'see what is on screen in the app, or change it: select, show only, focus, hide a layer, frame, zoom, 2D / 3D',
  usage: `${NAME.command} view <diagram> [select|show-only|show-all|focus|hide|show|raise|let-down|layers-back|2d|3d|frame|zoom|pan|orbit|open|close|say|scenario|flow|breakpoint|theme|waits|spotlight|moving|present|record|phase|pose|window] [arguments] [options]`,
  help: `With nothing after the diagram: says what the person who has it open in the app is looking at (the view,
the inner diagram that is open, what is selected, what is shown, the phase in hand, the layers in focus,
and while they present, which slide is up).

With a verb: changes that view in every tab that has the diagram open. The diagram itself is never
changed, nothing is saved and there is nothing to undo. Needs the server ("${NAME.command} serve"), because the
view lives in the app. The answer ends with what the person now sees. While they drag a shape, type,
turn the view or have a dialog open, the command waits for their hand; after three seconds it is
dropped whole and says so. The verb window never waits: the window opens at once or is dropped at once.
The verbs raise, let-down and layers-back never wait either: each is done at once or dropped at once.

  select [<shape>...]        select these shapes (ids or labels); none clears the selection
  show-only <shape>...       show only these shapes and the connectors between them, and frame them;
                             with no shape: the shapes that match ${RULE_OPTIONS}
  show-all                   show everything again, a layer taken off the screen with "hide" too
  focus [<layer>...]         put these layers in focus (the others are dimmed); none turns focus off
  hide [<layer>...]          take these layers off the screen in every tab, with nothing saved; none (or
                             show-all, or a reload) brings them back. For good: ${NAME.command} apply with
                             { "op": "updateLayer", "layer": "…", "visible": false }
  show <layer>...            bring these layers back on the screen and leave the others hidden;
                             show-all brings back every layer
  raise <layer>              take this layer one step up in the 3D view, with the layers above it, to
                             look under it; again for a step more. Nothing is saved, and a reload ends it
  let-down <layer>           take a raised layer one step down
  layers-back                let every raised layer down and bring back every layer hidden on the screen
  2d | 3d                    switch to the flat view or the 3D view
  frame [all|selection|<shape>...]   fit that into the view (default: everything); a zone is a shape
  zoom in|out|<percent>      one step closer or further out, as the person's key, or to a percent
                             (${ZOOM_PERCENT.least} to ${ZOOM_PERCENT.most}, as the status bar shows it)
  pan left|right|up|down     one step sideways, as the person's arrow key
  orbit left|right|up|down   one step round the 3D view, as the person's key: left and right go round
                             the diagram, up looks more from above, down more from the side
  open <shape>               open the diagram inside a shape
  close                      go back out of the inner diagram
  window <name> [<place>]    open a window of the app on the person's page, as their own key or menu row
                             does: shortcuts, tutorials, settings, roadmap, factoryFolders or
                             explanationPicture; after settings a place (general, look, agent, packs,
                             zoneWalls, cardStay, connections, textSize, hearing, voice), after tutorials
                             the id of one, whose row the list opens at; nothing is closed or started,
                             and nothing opens over a window that stands
  say <message>              show a short message on screen
  scenario <name>            go to the AI factory interface and take this scenario in hand; with its
                             options also open a view, choose the part that plays, put a what-if or a lens
                             on the stage, play it, go to a step, follow a piece of work, point at a shape,
                             or present; with no name, --speed, --work none, --send-one, --route and
                             --luck are asked where the tab stands, and it is taken nowhere
  flow [play|pause|stop|burst]
                             play, pause or stop the data flow of the Basic interface; with --only, show
                             only the data that those shapes send, like a click on their rows in the
                             colour legend above the play bar; with --all, every colour again;
                             burst sends one burst of packets from the shapes the person has selected,
                             or from every source, at once or not at all and with nothing saved
  record <start|stop|play|discard>
                             Record of the Basic interface, as the button at the top right of the canvas:
                             start a take of what happens on the canvas, stop it, play the take that is
                             held, or discard it; needs a tab that a person has open in Basic; the answer
                             says how the take stands; the person saves it as a film with Save beside Play
  phase <phase|none|next|back>
                             put a phase of the drawing in hand on the canvas, by its name or id, as a
                             press on the phase bar: the canvas shows the drawing as of that phase; none
                             puts every phase back; next and back step one phase on or back, as the
                             arrows of the phase bar, and the answer names the phase now in hand (a
                             phase with such a name or id comes first); the tab stays where it is
  pose '<json>'              lay the whole camera in one step, written as "camera" of the view says it
                             (position, target, projection, zoom): the camera flies there as to a saved
                             view, in the 2D or the 3D view that the pose is of
  breakpoint <set|clear> <shape>
  breakpoint <clear-all|put-back|next|back>
                             what the person does with a breakpoint, by their own commands: set one on
                             a shape or clear it, clear all of them, put the cleared ones back, put the
                             run at the next one, or back at the last stop; the page answers what its
                             screen says
  theme dark|light           turn the person's page dark or light, as their own command does: their
                             browser keeps it; at once or not at all, and not while they present or
                             record a take
  waits on|off               draw or hide the signs for waiting work in AI factory, as the person's own
                             command does: their browser keeps it; at once or not at all
  spotlight on|off           turn the spotlight while presenting on or off, as the person's own command
                             does: their browser keeps it; before a talk, not while the person presents
  moving on|off              let every travelling dash and pulsing glow on the person's page move (on) or
                             hold them still (off), as their own command does: no drawing is changed;
                             no browser keeps it: a reload starts them; not the "animate" of a connector
  present [next|back|first|<n>|end]
                             present where the tab is: the stage alone, which the person walks slide by
                             slide with their own keys (the steps of the story in AI factory, the saved
                             views in Basic, the phases in the Phases view); with next, back, first or a
                             number: turn the slide; with end: stop presenting

Arguments
${DIAGRAM_ARGUMENT}

Options
  --connector <id>       with select: also select this connector (repeat for more)
  --viewpoint <name>     with 3d or frame: look from iso, top, front or side
  --frame <what>         with 2d or 3d: also frame all, selection, or shapes separated by commas
  --keep-view            with show-only: do not frame what is shown
  --concept <concept>    with show-only and no shape: the shapes of this concept, by id or name
  --kind <kind>          with show-only and no shape: the shapes of this kind, such as cylinder
  --family <family>      with show-only and no shape: the shapes of this section of the catalogue,
                         such as Agents or Models
  --does <who>           with show-only and no shape: the shapes where agent, code, person or system
                         does the work in a run
  --state <word>         with show-only and no shape: the shapes whose state is this word, such as planned
                         (repeat one of the five for any of its values; where several of them are
                         given, a shape must match each)
  --layer <layer>        with frame: go to this layer, by name or id: its shapes are framed (repeat for more)
  --keep-zoom            with frame and shapes or --layer: the least move that brings them into the
                         window, at the zoom the person has
  --projection <name>    with 3d: perspective, or orthographic for 3D without perspective
  --saved <view>         with frame and nothing else: go to this saved view of the diagram, by name or id,
                         as the person's own press on it does
  --zoom <percent>       with frame, 2d or 3d: after the framing, zoom to this percent (or in, out): a
                         framed shape stands in the middle at that percent, its neighbours in sight
  --tone <tone>          with say: info (default), success or error
  --view <view>          with scenario: build, story, simulate, observe, bottleneck, movie or phases, or the
                         id of a view that was added (x-...)
  --part <part>          with scenario: lead (its first piece of work alone) or load (everything it sends)
  --what-if <name>       with scenario: put this what-if of the scenario on the stage; none takes it off
  --lens <lens>          with scenario: what the shapes show and what is lit, one of
${wrapped(FACTORY_LENS_IDS, 25, 100)}
                         (waiting, load, cost, time and outcomes need a run)
  --play                 with scenario: play it
  --beat <n>             with scenario: go to step n and stop there (1 is the first)
  --time <seconds>       with scenario: go to this moment of the run instead of a step
  --work <which>         with scenario: follow a piece of work: ${WORK_WORDS.join(', ')}, or its number.
                         The answer names it; while one is followed, --beat counts its own hops.
                         none stops following
  --speed <speed>        with scenario: how fast it plays: ${MOVIE_SPEEDS.join(', ')}, or faster or slower
                         (one step). It plays and pauses nothing
  --send-one             with scenario: send one piece of work into the run now, as the person's own key
                         does, from the source they have selected or from the first one
  --route <on|off>       with scenario: in the Story view, light everything that the story told so far
                         (on), or only the step again (off)
  --luck <which>         with scenario: show one of the 40 runs of the load on the stage: worst, typical,
                         best, or own (the own run of the scenario again). They are worked out in Simulate
  --pick <shape>         with scenario: select the shape with this written on it and bring it into view
                         (in Observe its first row is picked; elsewhere what waits for it is lit and
                         framed with it, where work waits for it; while presenting it is not left
                         selected)
  --present              with scenario: present (the interface hidden); --no-present leaves presenting
  --interface <which>    with present: take the tab to factory (AI factory) or basic first
  --only <shape>         with flow: show only the data that this shape sends; name it by its label in
                         the colour legend above the play bar, or by its id (repeat for more shapes)
  --all                  with flow: show every colour again
  --in <sub-diagram>     the inner diagram the shapes belong to, when it is not the one that is open
  --actions <json|file|->
                         send these actions as they are: a JSON list (docs/api.md, "The view").
                         A value that begins with [ or { is the list itself; anything else is the
                         name of a file that holds it (./ before a name that begins with [ or {),
                         and - is standard input
${GLOBAL_HELP}
                         (with --json: { view, tabs } or { actions, tabs })

Examples
  ${NAME.command} view checkout
  ${NAME.command} view checkout show-only "API gateway" Orders "Orders DB"
  ${NAME.command} view checkout show-only --family Agents
  ${NAME.command} view checkout show-only --state planned
  ${NAME.command} view checkout 3d --viewpoint iso --frame all
  ${NAME.command} view checkout focus Data
  ${NAME.command} view checkout frame --layer Data
  ${NAME.command} view checkout zoom in
  ${NAME.command} view checkout frame "Orders DB" --zoom 100
  ${NAME.command} view checkout hide "People and surfaces"
  ${NAME.command} view checkout show "People and surfaces"
  ${NAME.command} view checkout say "Showing the order path" --tone success
  ${NAME.command} view bike-share flow play --only "Rider [Person]"
  ${NAME.command} view bike-share flow --all
  ${NAME.command} view bike-share record start
  ${NAME.command} view bike-share phase Pilot
  ${NAME.command} view bike-share pose '${POSE_LIKE}'
  ${NAME.command} view ticket-line breakpoint set "Review agent"
  ${NAME.command} view ticket-line breakpoint next
  ${NAME.command} view bike-share present
  ${NAME.command} view bike-share present next
  ${NAME.command} view ticket-line scenario "Ticket to pull request" --view story --play
  ${NAME.command} view ticket-line scenario "A busy day" --view observe --work slowest --pick Reviewer --lens people`,
  options: {
    connector: { type: 'string', multiple: true },
    viewpoint: { type: 'string' },
    frame: { type: 'string' },
    'keep-view': { type: 'boolean' },
    ...Object.fromEntries(SHOW_ONLY_FIELDS.map((field) => [field, { type: 'string' as const, multiple: true }])),
    layer: { type: 'string', multiple: true },
    'keep-zoom': { type: 'boolean' },
    saved: { type: 'string' },
    zoom: { type: 'string' },
    projection: { type: 'string' },
    tone: { type: 'string' },
    view: { type: 'string' },
    part: { type: 'string' },
    'what-if': { type: 'string' },
    lens: { type: 'string' },
    play: { type: 'boolean' },
    beat: { type: 'string' },
    time: { type: 'string' },
    work: { type: 'string' },
    speed: { type: 'string' },
    'send-one': { type: 'boolean' },
    route: { type: 'string' },
    luck: { type: 'string' },
    pick: { type: 'string' },
    present: { type: 'boolean' },
    interface: { type: 'string' },
    only: { type: 'string', multiple: true },
    all: { type: 'boolean' },
    in: { type: 'string' },
    actions: { type: 'string' },
  },
  positionals: [1, 200],
  verbs: { at: 1, names: VERBS },
  run: async (ctx, args) => {
    const [diagram, verb, ...rest] = args.positionals
    const rule: ShapeRule = Object.fromEntries(SHOW_ONLY_FIELDS.map((field) => [field, list(args, field)]).filter(([, values]) => values.length > 0))
    const [misplaced] = verb === 'show-only' ? [] : Object.keys(rule)
    if (misplaced !== undefined) throw new UsageError(`--${misplaced} goes with show-only and no shape after it: ${commandName()} view <diagram> show-only --family Agents`, 'view')
    if (verb !== 'flow' && (list(args, 'only').length > 0 || flag(args, 'all') === true)) throw new UsageError(`--only and --all go with flow: ${commandName()} view <diagram> flow play --only <shape>`, 'view')
    // A window opens over the diagram that the tab shows, at once or not at all: no option of the view goes with it.
    const beside = verb === 'window' ? Object.keys(viewCommand.options ?? {}).filter((name) => (Array.isArray(args.values[name]) ? list(args, name).length > 0 : args.values[name] !== undefined)) : []
    if (beside.length > 0) throw new UsageError(`"view window" opens the window over the diagram that the tab shows and takes no option of the view: leave out ${beside.map((name) => `--${name}`).join(', ')}.`, 'view')
    const where = await resolveWhere(ctx.globals, ctx.io)
    if (where.kind !== 'server') {
      throw new CliError(
        `The view lives in the app, ${notServedYet(ctx.globals)}`,
        EXIT.unavailable,
      )
    }
    const { client } = where
    const id = forgivingId(diagram)
    const written = text(args, 'actions')
    const raw = written === undefined || typedHere(written) ? written : (await readSource(ctx.io, written)).text
    const beat = number(text(args, 'beat'), '--beat', { integer: true, min: 1 })

    if (verb === undefined && raw === undefined) {
      const view = await id.run((name) => client.view(name))
      return {
        json: { id: view.id, server: client.url, tabs: view.tabs, view: view.view, at: view.at },
        text: view.view === null ? `Nobody has ${showId(view.id)} open in the app. ${openItWith(view.id, placeTyped(ctx.globals))}` : `${view.text}\n${view.tabs === 1 ? 'One tab has' : `${view.tabs} tabs have`} ${showId(view.id)} open.`,
      }
    }

    let actions: unknown[]
    if (raw !== undefined) {
      if (verb !== undefined) throw new UsageError('Give either a verb or --actions, not both.', 'view')
      try {
        const parsed: unknown = jsonOf(raw)
        actions = Array.isArray(parsed) ? parsed : [parsed]
      } catch (error) {
        throw new UsageError(`--actions is not valid JSON (${parserSaid(error)}). It takes a list like [{"type":"showOnly","shapes":["n1","n2"]}].`, 'view')
      }
    } else {
      actions = viewActions(verb, rest, {
        connectors: list(args, 'connector'),
        viewpoint: text(args, 'viewpoint'),
        frame: text(args, 'frame'),
        tone: text(args, 'tone'),
        keepView: flag(args, 'keep-view') === true,
        where: rule,
        layers: list(args, 'layer'),
        keepZoom: flag(args, 'keep-zoom') === true,
        saved: text(args, 'saved'),
        zoom: text(args, 'zoom'),
        projection: text(args, 'projection'),
        view: text(args, 'view'),
        play: flag(args, 'play') === true,
        beat,
        time: number(text(args, 'time'), '--time', { min: 0 }),
        part: text(args, 'part')?.trim().toLowerCase(),
        whatIf: text(args, 'what-if'),
        lens: text(args, 'lens')?.trim().toLowerCase(),
        work: text(args, 'work'),
        speed: text(args, 'speed'),
        sendOne: flag(args, 'send-one') === true,
        route: text(args, 'route'),
        luck: text(args, 'luck'),
        pick: text(args, 'pick'),
        present: flag(args, 'present'),
        interface: text(args, 'interface')?.trim().toLowerCase(),
        only: list(args, 'only'),
        all: flag(args, 'all') === true,
      })
    }
    let sent
    try {
      sent = await id.run((name) => client.sendUi(name, actions, text(args, 'in'), true))
    } catch (error) {
      if (raw !== undefined || !(error instanceof ServerError)) throw error
      // A step that is not there. The server counts steps from 0; the command line numbers them from 1.
      if (beat === undefined || error.steps === undefined) {
        // Anything else the server refuses of a scenario's options (a what-if, a shape, a piece of work that is
        // not there): it names the action's field, the command line its option.
        if (verb === 'scenario' && error.status === 400) throw new CliError(scenarioRefusalInFlags(error.message), EXIT.refused)
        if (verb === 'flow' && error.status === 400) throw new CliError(flowRefusalInFlags(error.message), EXIT.refused)
        throw error
      }
      throw new CliError(noSuchStep('--beat', beat, error.steps, show(rest[0]), '', error.following), EXIT.refused, { steps: error.steps, ...(error.following === undefined ? {} : { following: error.following }) })
    }
    // Who opens the view Phases of a drawing with none is told what a phase is and how one is added.
    const noPhases = verb === 'scenario' && text(args, 'view') === 'phases' ? noPhasesSaid((await id.run((name) => client.get(name))).document).map((line) => `\n${line}`).join('') : ''
    return sentSaid(sent, { verb, rule, server: client.url, noPhases, place: placeTyped(ctx.globals) })
  },
}
