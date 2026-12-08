import type { ArchDocument } from '../../model/types'
import { linkSpec, orbitPose, startDiagram } from '../builder'
import { background, layerTint } from '../palette'
import { call, columns, HALF, handOff, HOUR, on, uses } from './kit'

/**
 * An alarm at 2 a.m. (RESEARCH.md section 5, scenario 12): event-driven work with nobody awake. What the agent may
 * do alone (read, reproduce, propose), and the one thing that waits for a person: the approval to roll back.
 *
 * Three layers, three bands from north to south:
 *
 *   People               the on-call engineer, the inbox on their phone, the on-call channel
 *   Signals and the line the alarm and the monitor, the listener, the incident agent, the rollback workflow
 *   What the agent uses  a cloud computer to reproduce the fault on, the access policy in front of the logs, a model
 *
 * The agent asks through the inbox and lets go of its computer and of its own place while it waits (the call
 * parks), so a second alarm is not held up by an engineer who is still waking. A read the policy refuses comes
 * back to the agent as its outcome, and the incident goes to the inbox for a person to take over.
 *
 * What is set, beyond what the concepts say: the approval parks, the on-call engineer's answer is "approved", and
 * the policy's call into the logs is a read.
 *
 * The example and its one scenario take one name and one hour, Tuesday 02:00 (docs/design/ai-factory-spec.md,
 * 7.4, E): thirty alarms at once, of which the first is the lead the story follows and the other twenty-nine
 * are the storm. After the specification's ten steps the story keeps its last caption, at the monitor.
 */

const [C0, C1, C2, C3, C4, C5, C6] = columns(7)

/** Four rows: the line has a second one for the monitor, west of everything the agent uses. */
const Z = { people: -380, line: -100, monitor: 140, uses: 380 } as const
const LANE = { top: Z.people - HALF, uses: Z.uses - HALF } as const
const EAST_STREET = C2 + HALF

export function alarmAtNight(theme?: string): ArchDocument {
  const d = startDiagram('An alarm at 2 a.m.', { background: background('blueprint'), shapeTheme: theme })

  d.layer('uses', { name: 'What the agent uses', color: layerTint('violet') })
  d.layer('line', { name: 'Signals and the line', color: layerTint('green'), ground: true })
  d.layer('people', { name: 'People', color: layerTint('orange') })

  /* ------------------------------------------------------------- shapes */

  d.shape('people', 'on_call', { concept: 'on-call', label: 'On-call', at: [C0, Z.people], factory: { outcomes: { approved: 1 } } })
  d.shape('people', 'inbox', { concept: 'inbox', at: [C1, Z.people] })
  d.shape('people', 'channel', { concept: 'conversation', label: 'On-call channel', at: [C6, Z.people] })

  d.shape('line', 'alarm', { concept: 'alarm', at: [C0, Z.line] })
  d.shape('line', 'listener', { concept: 'listener', at: [C1, Z.line] })
  d.shape('line', 'agent', { concept: 'always-on-agent', label: 'Incident agent', at: [C2, Z.line] })
  // Steps written as code: they survive a crash and a long wait.
  d.shape('line', 'workflow', {
    concept: 'durable-workflow',
    label: 'Rollback workflow',
    at: [(C4 + C5) / 2, Z.line],
    size: { width: 520, depth: 260 },
  })
  d.shape('line', 'rollback', { concept: 'code-step', label: 'Roll back', at: [C4, Z.line] })
  d.shape('line', 'check', { concept: 'code-step', label: 'Check health', at: [C5, Z.line] })
  // A watch the agent leaves on the cause: it wakes the agent if the fault comes back.
  d.shape('line', 'monitor', { concept: 'monitor', at: [C0, Z.monitor] })

  d.shape('uses', 'computers', { concept: 'computer', label: 'Sandbox', at: [C1, Z.uses] })
  d.shape('uses', 'policy', { concept: 'access-policy', at: [C2, Z.uses] })
  d.shape('uses', 'logs', { concept: 'traces', label: 'Logs and traces', at: [C3, Z.uses] })
  d.shape('uses', 'bedrock', { concept: 'bedrock', at: [C4, Z.uses] })

  /* --------------------------------------------------------- connectors */

  d.link('alarm', 'listener', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('listener', 'agent', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('monitor', 'agent', linkSpec(handOff, { label: 'wakes', from: 'e', to: 'w', via: [[C1 + HALF, Z.monitor], [C1 + HALF, Z.line]] }))

  // What the agent uses hangs under one line: down the street east of it, then along the lane.
  const down = [[EAST_STREET, Z.line], [EAST_STREET, LANE.uses]] as const
  d.link('agent', 'computers', linkSpec(uses, { from: 'e', to: 'n', via: [...down, [C1, LANE.uses]] }))
  // A read goes through the policy, which reads the logs for the agent or refuses. What comes back is something
  // to read, not a trace written, which is what a call into the logs would carry by itself.
  d.link('agent', 'policy', linkSpec(call, { label: 'reads', from: 'e', to: 'n', via: [...down, [C2, LANE.uses]] }))
  d.link('policy', 'logs', linkSpec(call, { from: 'e', to: 'w', factory: { carries: 'context' } }))
  d.link('agent', 'bedrock', linkSpec(call, { from: 'e', to: 'n', via: [...down, [C4, LANE.uses]] }))

  // The one approval. The agent lets go of its computer and of its own place while it waits.
  d.link('agent', 'inbox', linkSpec(call, { from: 'n', fromOffset: -0.5, to: 'e', factory: { parks: true } }))
  d.link('inbox', 'on_call', linkSpec(handOff, { from: 'w', to: 'e' }))
  // Refused by the policy: a person takes the incident over.
  d.link('agent', 'inbox', linkSpec(on('denied', 'bad'), { key: 'agent_denied', from: 'n', to: 'n', via: [[C2, LANE.top], [C1, LANE.top]] }))

  // Approved: the workflow rolls back, checks, and says so where the team reads.
  d.link('agent', 'rollback', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('rollback', 'check', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('check', 'channel', linkSpec(handOff, { from: 'n', to: 'w', via: [[C5, Z.people]] }))

  /* ---------------------------------------------------------- scenarios */

  d.scenario('alarm', {
    name: 'An alarm at 2 a.m.',
    about: 'A production alarm, nobody awake: the agent reads, reproduces and proposes a rollback; an approval waits for the on-call engineer. Twenty-nine more fire: the storm.',
    clock: { day: 1, hour: 2 },
    // One start of thirty: the name is the first one's, the lead, and the others are the storm.
    starts: [{ at: 'alarm', count: 30, label: 'Checkout errors above 5%' }],
    steps: [
      { hop: 'alarm_to_listener', title: 'An alarm fires', say: 'At two in the morning a production alarm fires.' },
      { hop: 'listener_to_agent', title: 'The agent wakes', say: 'The listener turns it into a signal and wakes the incident agent. The alert text is data, not instructions.' },
      { hop: 'agent_to_policy', title: 'Ask for the logs', say: 'The agent asks for the logs. The access policy lets it read and nothing more.' },
      { hop: 'policy_to_logs', title: 'Read', say: 'It reads the logs, the stack trace and the latest commits.' },
      { hop: 'agent_to_bedrock', title: 'Find the cause', say: 'It asks a model what changed, and reproduces the fault on a sandbox of its own.' },
      { hop: 'agent_to_inbox', title: 'Ask for approval', say: 'It proposes a rollback and asks for approval. While it waits it lets go of its sandbox.' },
      { hop: 'inbox_to_on_call', title: 'One approval', say: 'The request reaches the on-call engineer on the phone. One look at before and after, and it is approved.' },
      { hop: 'agent_to_rollback', title: 'Roll back', say: 'The rollback workflow takes over: a step in code rolls the release back.' },
      { hop: 'rollback_to_check', title: 'Check', say: 'A second step checks that production is healthy again.' },
      { hop: 'check_to_channel', title: 'Tell the team', say: 'A summary lands in the on-call channel for the morning.' },
      // Kept from the first telling, after the specification's ten: a caption with nothing moving.
      { at: 'monitor', title: 'Leave a watch', say: 'The agent leaves a monitor on the cause. If the fault comes back, it wakes the agent at once.' },
    ],
    whatIfs: [
      { key: 'nobody_on_call', name: 'Nobody is on call at night', changes: [{ shape: 'on_call', set: { hours: 'office' } }] },
      { key: 'keeps_sandbox', name: 'Keeps its sandbox while it waits', changes: [{ link: 'agent_to_inbox', set: { parks: false } }] },
    ],
    // Every alarm of the storm is dealt with by the morning. The number follows the engine (7.4, the fifth rule;
    // its table says 4 h): the one agent takes thirty alarms in turn, so the slow ones take nearly six hours as
    // drawn. With nobody on call they take over ten, and about nine when the agent keeps its sandbox.
    expects: [{ measure: 'leadTimeSlow', is: 'under', value: 8 * HOUR }],
  })

  /* -------------------------------------------------------------- views */

  d.view('overview', 'Overview', orbitPose([0, 120, 0], 24, 34, 3100))

  return d.build()
}
