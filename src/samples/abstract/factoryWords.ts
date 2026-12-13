import type { PhaseSpec } from '../builder'
import { NAMES_AS_OF } from './products'
import type { Way } from './products'
import { AGENT_SAYS, MODEL_SAYS, SANDBOX_SAYS, SPEC_GATE_SAYS } from './sharedWords'
import type { SlotSays } from './sharedWords'

/**
 * The words of "Abstract factories with phases": its phases, what every shape and every line with words of its own
 * says when a person asks about it, and what each of its rows of products says.
 *
 * A station says what comes in, what leaves, what goes wrong without it, and last what it needs, by the names of
 * its slots. A gate says what it stops, then who decides in this factory, the same as its fact. The card says
 * how to read the drawing. No sentence names a product or a maker.
 */

/** The first phase holds the design alone; each later one is a way to fill the ten slots, and says which slots change. */
export const PHASES: readonly PhaseSpec[] = [
  { key: 'design', name: 'Design', about: 'The factory as stations, gates and slots: no product is named yet.' },
  { key: 'picked', name: 'As services', about: 'Every slot is filled, each with a single-purpose service or a service of a developer platform: examples, not recommendations.' },
  { key: 'cloud', name: 'One cloud', about: 'Eight slots move to services of one large cloud, and the work tracker and the model gateway keep the service they had: examples, not recommendations.' },
  { key: 'own', name: 'On your machines', about: 'Every slot moves to software that a team can run itself, open source in nine slots and a tool that runs on a laptop or on one machine as the coding agent: examples, not recommendations.' },
]

/** What the card, each station and each gate says, by the key of its shape. */
export const SAYS = {
  definition:
    'Start here. This card holds two rules for every slot. A slot says what is needed and names no product (the tool or service that fills it), so the factory can be designed first and a product swapped later. Putting a product into a slot is a binding, and it happens only at the Binding gate. “The line” holds what happens to the work; “Platform”, what the line needs; “Products”, what fills each slot.',
  intake:
    'Requests, bug reports and alarms come in, each in its own form. One queue of tasks leaves, all in the same form, each with a note of where it came from; duplicates are merged and noise is dropped. Without this station nobody can say what the factory has been asked to do. It keeps the queue in the work tracker.',
  specify:
    'A task comes in as someone wrote it, often one line. A spec leaves: what is to be built, and the checks that will prove it. Without this station the agent builds what it guessed, and Verify has nothing to check the change against. It keeps the spec in the spec store.',
  spec_gate: SPEC_GATE_SAYS,
  build:
    'An approved spec comes in; a change on a branch leaves, with a record of every step. An agent does the work inside a limit of time and money; after three failed tries a person takes over. Without the limits a task that cannot be done is retried forever. It needs a coding agent, a sandbox to run in and models behind a gateway.',
  verify:
    'A change on a branch comes in; a verdict leaves, with its evidence: test results, logs, screenshots. The checks belong to the factory, so the agent that wrote the change cannot weaken them. Without this station the first to test a change are its users. It runs the checks on CI runners.',
  merge_gate:
    "It stops a change from entering the main branch on its author's word alone. In this factory a rule passes a change of low risk whose checks are all green; any other goes to a person, with the reason. Whoever wrote a change never approves it.",
  accept:
    'An approved change comes in; it leaves as part of the main branch. Each change is tested once more on the newest main before it lands, because main moved while the change waited. Without this, two changes that each passed can break main together. It merges on the code host.',
  deploy_gate:
    'It stops a release from going further out while its health is unknown. In this factory a rule decides before each step of the rollout: go on while the signals are good, stop when one fails. So one bad release does not reach everyone.',
  release:
    'A merged change comes in; a version that users meet leaves. It goes out in steps that are watched, and each step can be stopped or taken back. Without steps a mistake reaches every user at once. It rolls out with the deploy tool.',
  learn:
    "Signals come in: from what was released, from the agents' runs and from users. Lessons leave, and new tasks go back to Intake. A person reads a lesson before it becomes a rule for agents. Without this station the factory makes the same mistake again. It reads the signals from monitoring.",
  ops_gate:
    'It stops an agent from changing what is running without asking. An agent may look for the cause of a failure without asking. In this factory a person answers every time, and only an act that can be undone is allowed: roll back, restart, switch a flag off. So a wrong fix at night does not become a second failure.',
  binding_gate:
    'A slot gets its product here and nowhere else, and changes it here. In this factory a person decides: they see what the change costs, what data it moves and how to go back, and their answer is kept. In this drawing each step from one phase to the next passed this gate.',
} as const satisfies Record<string, string>

/**
 * What each slot says, by the key of its shape: what the slot is and why the factory needs it, then three
 * questions for whatever fills it, each beside the need of the app's definition map that it asks about.
 */
export const SLOT_SAYS = {
  tracker: {
    about:
      'The one list of work: every task, who has it and how far it is. Without it people and agents take the same task twice, and nobody knows what waits.',
    asks: [
      ['agent-assignee', 'Can a task be given to an agent, not only to a person?'],
      ['dependency-graph', 'Does it know which task waits for which?'],
      ['event-feed', 'Does it tell the factory when a task changes?'],
    ],
  },
  spec_store: {
    about:
      'Where a spec is written down and kept, version by version. A spec that lives only in a chat cannot be approved at the Spec gate, and no change can be checked against it.',
    asks: [
      ['spec-location', 'Do specs live beside the code, or in a document tool?'],
      ['agent-access', 'Can an agent read and update a spec?'],
      ['drift-check', 'Does it notice when the code and the spec no longer agree?'],
    ],
  },
  sandbox: SANDBOX_SAYS,
  agent: AGENT_SAYS,
  gateway: {
    about:
      'One door in front of every model the factory uses. It sends each call to a model, turns to another when one fails, and stops a task that has spent its budget. Without it every agent holds keys of its own and nobody can cap the spending.',
    asks: [
      ['spend-cap', 'Can it cap what a task or a team spends?'],
      ['routing-policy', 'Does it turn to another model when one fails?'],
      ['credential-mode', "Who holds the model makers' keys: you, or the gateway?"],
    ],
  },
  model: MODEL_SAYS,
  ci: {
    about:
      'Machines that build and test a change when asked, many at once, and report the result back to the change. They belong to the factory, not to the agent: a builder must not be able to switch off its own checks.',
    asks: [
      ['concurrency', 'How many jobs can run at once?'],
      ['provisioning-time', 'How long until a machine is ready?'],
      ['isolation', 'Is each job walled off from the others?'],
    ],
  },
  code_host: {
    about:
      "Where the code lives with its whole history, and where a change is proposed, reviewed and merged. Every branch waits here and Accept merges here: the factory's code is in this one place.",
    asks: [
      ['merge-controls', 'Can it refuse a merge until the checks are green?'],
      ['review-model', 'How is a change reviewed there?'],
      ['agent-access', 'Can an agent use it without a browser?'],
    ],
  },
  deployer: {
    about:
      'What puts a built change onto the machines that serve users, a step at a time, and takes it back when a step goes wrong. Without it a release is a person with a checklist, and the Deploy gate has nothing to hold.',
    asks: [
      ['deploy-target', 'Where can it deploy to?'],
      ['rollout-strategy', 'Can it roll out in steps, a few users first?'],
      ['auto-rollback', 'Does it roll back by itself when health drops?'],
    ],
  },
  monitoring: {
    about:
      'The logs, numbers and errors of what runs, kept so that people and agents can ask questions of them. Learn reads them to see what a release did. Without them the factory learns only from complaints.',
    asks: [
      ['signals', 'Which signals does it keep: logs, metrics, traces, errors?'],
      ['agent-access', 'Can an agent query it?'],
      ['retention', 'How long does it keep them?'],
    ],
  },
} as const satisfies Record<string, SlotSays>

/**
 * What a row of products says, by its way: how it fills the slots, that its products are examples that were not
 * tried together, and the day of their names. A row that leaves slots as they were says why.
 */
export const ROW_SAYS = {
  picked: `One way to fill the ten slots: each with a single-purpose service or a service of a developer platform. Each product is an example of what can fill its slot, not a recommendation, and the ten were not tried together for this drawing. ${NAMES_AS_OF}`,
  cloud: `Eight slots take a service of one cloud. Two keep their product: this example names no such service for the work tracker and the model gateway. Each product is an example, not a recommendation, and the ten were not tried together for this drawing. ${NAMES_AS_OF}`,
  own: `All ten slots take software that a team can run itself: open source, and as the coding agent a tool that runs on a laptop or on one machine. Each product is an example, not a recommendation, and the ten were not tried together for this drawing. ${NAMES_AS_OF}`,
} as const satisfies Partial<Record<Way, string>>

/** What the card's line to its gate says. */
export const CARD_LINE_SAYS = "This gate carries out the card's second rule: a slot's product changes here and nowhere else."

/** The three ways back, against the direction of the work: the words on each line, and what it says when asked. */
export const WAYS_BACK = {
  newTasks: { label: 'new tasks', says: 'What the factory learns comes back as new tasks.' },
  asks: { label: 'asks', says: 'An agent that reads the signals and wants to act on what is running asks at this gate first.' },
  acts: { label: 'acts on what runs', says: 'An act that passed the gate: roll back, restart, or switch a flag off.' },
} as const
