import type { ID } from '../model/types'
import { flowEngine, forgetParkedRuns, swapParkedRuns, syncFlowTopology, wakeScene } from '../sim/runtime'
import { publishStats, restoreFlow, snapshotFlow, useSim } from '../sim/simStore'
import type { FlowSnapshot, SimState } from '../sim/simStore'
import { countAt, playsAfter, TAKE_CONTROLS_MOST, TAKE_MOST_MS } from './take'
import type { At, FlowControl, FlowMoment, TakeFlow } from './take'

/**
 * The data flow of a take, on the stage: how it is heard while a take is recorded, and how it is shown again.
 *
 * HEARD AT THE STORE OF THE FLOW. Play, Pause, Stop and a burst are asked of that store by every button, key,
 * command and script. For the time of a take the recorder stands in front of those four: each does what it did
 * and is noted with its time where it changed something. The speed is a setting of the drawing, which the
 * states of the take hold. Packets that a live feed or a script hands to the simulation past the store are not
 * in a take.
 *
 * SHOWN ON A LOAN. A replay and a film show the flow of the take on the one simulation of the stage, which is
 * the person's: their run, the runs that are set aside for their other diagrams and whether their flow played
 * are held from the loan to its end and are theirs again after it, as a run that compares equal (the simulation
 * copies a run that it takes back). The take's run at the press goes on the stage, and what was asked of the
 * flow is asked of the simulation itself at its time: the store's own Stop and burst speak to the person and
 * let go of what is set aside. From one moment to the next, time is not moved here: the stage's one clock of the
 * flow steps the flow of the take as it steps any, by the frames of a replay and by the pictures of a film. A
 * moment that is asked for by its time alone is reckoned from the press: the simulation is handed the time
 * between the controls of the take, as a film of the take hands it picture by picture.
 */

/** The latest moment of a take that the flow is brought to: the longest take, and a second for the frame that ended it. */
const MOMENT_MOST_MS = TAKE_MOST_MS + 1000

type Heard = Pick<SimState, 'play' | 'pause' | 'stop' | 'burst'>

export interface FlowHearing {
  /** What the take holds of the flow: it grows until `stop`. */
  readonly flow: TakeFlow
  /** True once the take holds as many controls as it may. */
  full: () => boolean
  /** The store has its own four again. Nothing where it has them already. */
  stop: () => void
}

/** Hears what is asked of the flow from now on. `ms` says the time of the take. */
export function hearFlow(ms: () => number): FlowHearing {
  const { play, pause, stop, burst, playing } = useSim.getState()
  const controls: Array<At<FlowControl>> = []
  const note = (is: FlowControl): void => {
    if (controls.length < TAKE_CONTROLS_MOST) controls.push({ ms: ms(), is })
  }
  const plays = (): boolean => useSim.getState().playing
  const heard: Heard = {
    play: () => {
      const played = plays()
      play()
      if (!played && plays()) note({ kind: 'play' })
    },
    pause: () => {
      const played = plays()
      pause()
      if (played) note({ kind: 'pause' })
    },
    stop: () => {
      const stood = !plays() && flowEngine.pristine
      stop()
      if (!stood) note({ kind: 'stop' })
    },
    burst: (nodeIds) => {
      const alone = !plays()
      burst(nodeIds)
      note({ kind: 'burst', from: nodeIds ?? [], alone })
    },
  }
  useSim.setState(heard)
  return {
    flow: { run: flowEngine.pristine ? null : snapshotFlow(), playing, controls },
    full: () => controls.length >= TAKE_CONTROLS_MOST,
    stop: () => {
      const now = useSim.getState()
      const found: Heard = { play, pause, stop, burst }
      const names = Object.keys(found) as Array<keyof Heard>
      // Only what is still the recorder's own goes back: whoever stood in front of it since stays.
      useSim.setState(Object.fromEntries(names.filter((name) => now[name] === heard[name]).map((name) => [name, found[name]])) as Partial<Heard>)
    },
  }
}

/** Sends a burst as the store of the flow sends one: from the shapes named, and from every shape that sends where none of them sent. */
function sendBurst(from: readonly ID[], alone: boolean): void {
  const topology = syncFlowTopology()
  const how = { free: alone }
  let sent = 0
  for (const id of from) sent += flowEngine.inject(id, 1, how)
  if (sent > 0) return
  for (const node of topology.nodes.values()) if (node.role === 'source' && node.out.length > 0) flowEngine.inject(node.id, 1, how)
}

export interface FlowLoan {
  /**
   * The flow of the stage is the take's at this moment of it. An earlier moment than the last starts the flow of
   * the take again at the press, and so does `anew`, for a moment that comes after the stage was shown others
   * that are no part of what is played: they may have moved the connectors under the packets.
   */
  lay: (moment: FlowMoment, anew?: boolean) => void
  /**
   * The flow of the stage is the take's as it stood `ms` after the press, with its packets at their places: the
   * run of the press, each control up to then at its time, and the time between them handed to the simulation.
   * The same whatever was laid before. The readout of the flow counts the packets of that moment.
   */
  bring: (ms: number) => void
  /** The replay stands, or goes on: under one that stands the flow of the stage is off, and gone on it is as the take says at the moment last laid. */
  stand: (stands: boolean) => void
  /** The flow is the person's again. With `theirs` false another drawing has come: its flow is left as it stands. */
  giveBack: (theirs: boolean) => void
}

/** Takes the flow of the stage on a loan for `flow`. The person's flow stands from here until it is given back. */
export function lendFlow(flow: TakeFlow): FlowLoan {
  const person = { run: snapshotFlow(), playing: useSim.getState().playing, parked: swapParkedRuns(new Map<ID, FlowSnapshot>()) }
  /** How many controls of the take the flow of the stage was given; below nought before the press was laid. */
  let given = -1
  /** Whether the flow of the take plays at the moment last laid, and whether the replay stands. */
  let plays = false
  let still = false
  const turn = (playing: boolean): void => {
    if (useSim.getState().playing !== playing) useSim.setState({ playing })
    wakeScene()
  }
  /** The flow of the take plays or not from here; the stage follows unless the replay stands. */
  const takeTurns = (playing: boolean): void => {
    plays = playing
    turn(playing && !still)
  }
  const fromPress = (): void => {
    forgetParkedRuns()
    if (flow.run) restoreFlow(flow.run)
    else {
      syncFlowTopology()
      flowEngine.reset()
    }
    given = 0
    takeTurns(flow.playing)
  }
  /** Asks of the simulation what a control of the take asked of the flow. */
  const ask = (control: FlowControl): void => {
    if (control.kind === 'burst') sendBurst(control.from, control.alone)
    else if (control.kind === 'stop') {
      syncFlowTopology()
      flowEngine.reset()
      forgetParkedRuns()
    } else if (control.kind === 'play' && flowEngine.pristine) flowEngine.reset()
  }
  const give = (control: FlowControl): void => {
    ask(control)
    // The stage is turned at a control alone: a flow that stopped at a shape in between stands until the take plays it on.
    takeTurns(playsAfter(control))
  }
  /**
   * Hands the simulation time of the take in one step, which handles what falls in it in the order of its time:
   * the whole flow where the take plays, else what was sent to travel alone. A flow in which nothing flowed is handed none.
   */
  const pass = (seconds: number): void => {
    if (!(seconds > 0)) return
    if (plays) flowEngine.step(seconds)
    else if (!flowEngine.pristine) flowEngine.stepLive(seconds)
  }
  turn(false)
  return {
    lay: (moment, anew = false) => {
      if (anew || given < 0 || moment.given < given) fromPress()
      for (; given < moment.given; given += 1) give(flow.controls[given].is)
    },
    bring: (ms) => {
      const moment = Math.min(ms, MOMENT_MOST_MS)
      const upTo = countAt(flow.controls, moment)
      fromPress()
      let at = 0
      /** Time goes on to `to`, never back and never past the moment, whatever time a control says. */
      const passTo = (to: number): void => {
        const next = Math.min(Math.max(to, at), moment)
        pass((next - at) / 1000)
        at = next
      }
      for (; given < upTo; given += 1) {
        const control = flow.controls[given]
        passTo(control.ms)
        ask(control.is)
        plays = playsAfter(control.is)
      }
      passTo(moment)
      // The stage is turned once, as the take says at the moment, and wakes; the readout is told last.
      takeTurns(plays)
      publishStats()
    },
    stand: (stands) => {
      still = stands
      turn(plays && !stands)
    },
    giveBack: (theirs) => {
      if (!theirs) return
      restoreFlow(person.run)
      swapParkedRuns(person.parked)
      turn(person.playing)
    },
  }
}
