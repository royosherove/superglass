import type { ArchDocument } from '../../model/types'
import { linkSpec, orbitPose, startDiagram } from '../builder'
import type { StepSpec } from '../builder'
import { background, layerTint } from '../palette'
import { call, columns, HALF, handOff, HOUR, MINUTE, on, PITCH, uses, withPlays } from './kit'
import { FREE_ITS_PLACE } from '../../factory/words/callWaits'

/**
 * Every email, filtered, answered; then in batches (RESEARCH.md section 5, scenario 6): the example the owner's
 * reference gives itself. A mailbox is a stream of events; a listener turns each into a signal; a filter keeps
 * three in ten; an agent drafts a reply to each one kept and a person approves it before it is sent.
 *
 * Three layers, three bands from north to south:
 *
 *   People      the conversation, the inbox of approvals and the person who answers them
 *   The intake  mailbox, listener, filter, batch, and the email agent
 *   What the agent uses   cloud computers, the customer's folder, a model, the mail tool
 *
 * As drawn the batch lets every mail through on its own: one agent run and one approval for each. The what-if
 * "In batches of twenty" turns it on (twenty mails, or what an hour brings, become one run), and the day is
 * there to compare with and without it.
 *
 * Its two scenarios are the specification's (docs/design/ai-factory-spec.md, 7.4, D), word for word: one mail
 * told from the mailbox to the reply, with a working day of mail as its load; and the same mail on a Friday at
 * six, when the approval waits until Monday and the agent keeps its computer all weekend unless the ask lets go.
 *
 * What is set, beyond what the concepts say: a mail arrives every three minutes; the batch is off; a reply is a
 * small job (four agents at once, two minutes, 20,000 tokens, 30 cents) that reads the folder twice and asks the
 * model three times; an approval takes the account owner two minutes, and they approve it or change it.
 */

const [C0, C1, C2, C3, C4, C5, C6] = columns(7)

const Z = { people: -PITCH, intake: 0, uses: PITCH } as const
const LANE = { uses: Z.intake + HALF } as const
const EAST_STREET = C4 + HALF

/** What turning the batch on means: twenty mails, or what an hour brings. */
const BATCHED = { gathers: 20, patience: HOUR } as const

export function emailsFiltered(theme?: string): ArchDocument {
  const d = startDiagram('Every email, filtered, answered', { background: background('blueprint'), shapeTheme: theme })

  d.layer('uses', { name: 'What the agent uses', color: layerTint('violet') })
  d.layer('intake', { name: 'The intake', color: layerTint('green'), ground: true })
  d.layer('people', { name: 'People', color: layerTint('orange') })

  /* ------------------------------------------------------------- shapes */

  d.shape('people', 'conversation', { concept: 'conversation', at: [C3, Z.people] })
  d.shape('people', 'inbox', { concept: 'inbox', at: [C5, Z.people] })
  d.shape('people', 'owner', {
    concept: 'human-in-the-loop',
    label: 'Account owner',
    at: [C6, Z.people],
    factory: { takes: 2 * MINUTE, outcomes: { approved: 0.85, changed: 0.15 } },
  })

  d.shape('intake', 'mailbox', { concept: 'event-stream', label: 'Mailbox', at: [C0, Z.intake], factory: { every: 3 * MINUTE } })
  d.shape('intake', 'listener', { concept: 'listener', at: [C1, Z.intake] })
  d.shape('intake', 'filter', { concept: 'filter', at: [C2, Z.intake] })
  // Off as drawn: every mail goes on by itself. The what-if turns it on.
  d.shape('intake', 'batch', { concept: 'batch', at: [C3, Z.intake], factory: { gathers: 0, patience: 0 } })
  d.shape('intake', 'agent', {
    concept: 'ephemeral-agent',
    label: 'Email agent',
    at: [C4, Z.intake],
    factory: { workers: 4, takes: 2 * MINUTE, tokens: 20_000, cost: 0.3 },
  })

  d.shape('uses', 'computers', { concept: 'computer', label: 'Cloud computers', at: [C2, Z.uses] })
  d.shape('uses', 'folder', { concept: 'folder', label: 'Customer folder', at: [C3, Z.uses] })
  d.shape('uses', 'bedrock', { concept: 'bedrock', at: [C5, Z.uses] })
  d.shape('uses', 'mail', { concept: 'mcp-server', label: 'Mail tool', at: [C6, Z.uses] })

  /* --------------------------------------------------------- connectors */

  d.link('mailbox', 'listener', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('listener', 'filter', linkSpec(handOff, { from: 'e', to: 'w' }))
  // What the filter drops ends there, and is counted.
  d.link('filter', 'batch', linkSpec(on('kept'), { from: 'e', to: 'w' }))
  d.link('batch', 'agent', linkSpec(handOff, { from: 'e', to: 'w' }))

  // What the agent uses hangs under one line: down the street east of it, then along the lane.
  const down = [[EAST_STREET, Z.intake], [EAST_STREET, LANE.uses]] as const
  d.link('agent', 'computers', linkSpec(uses, { from: 'e', to: 'n', via: [...down, [C2, LANE.uses]] }))
  d.link('agent', 'folder', linkSpec(call, { label: 'reads', from: 'e', to: 'n', via: [...down, [C3, LANE.uses]], factory: { times: 2 } }))
  d.link('agent', 'bedrock', linkSpec(call, { from: 'e', to: 'n', via: [...down, [C5, LANE.uses]], factory: { times: 3 } }))

  // The one place a person comes in: an approval to send.
  d.link('agent', 'inbox', linkSpec(call, { label: 'asks', from: 'n', fromOffset: 0.5, to: 'w' }))
  d.link('inbox', 'owner', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('agent', 'mail', linkSpec(call, { label: 'sends', from: 'e', to: 'n', via: [...down, [C6, LANE.uses]] }))
  d.link('agent', 'conversation', linkSpec(call, { label: 'posts', from: 'n', fromOffset: -0.5, to: 'e' }))

  /* ---------------------------------------------------------- scenarios */

  /** The lead of both scenarios: one mail with a name, from the mailbox. */
  const lead = [{ at: 'mailbox', label: 'A question about an invoice' }] as const

  /** The ten steps both scenarios tell. `ask` and `approve` are the captions of the two steps that differ. */
  const steps = (ask: string, approve: string): StepSpec[] => [
    { hop: 'mailbox_to_listener', title: 'A mail arrives', say: 'A mail arrives in the watched mailbox.' },
    { hop: 'listener_to_filter', title: 'An event becomes a signal', say: 'The listener turns the event into a signal the agents can act on.' },
    { hop: 'filter_to_batch', title: 'Kept', say: 'The filter, a rule in code, keeps this one. Seven in ten it drops, and no agent runs for them.' },
    { hop: 'batch_to_agent', title: 'One run for one mail', say: 'The batch is off, so the mail goes on by itself: one agent run for this one mail.' },
    { hop: 'agent_to_folder', title: 'Read the thread', say: "The email agent reads the thread and the customer's folder." },
    { hop: 'agent_to_bedrock', title: 'Draft a reply', say: 'It asks a model to draft the reply.' },
    { hop: 'agent_to_inbox', title: 'Ask to send', say: ask },
    { hop: 'inbox_to_owner', title: 'A person approves', say: approve },
    { hop: 'agent_to_mail', title: 'Send, once', say: 'The agent sends the reply, once.' },
    { hop: 'agent_to_conversation', title: 'Say so', say: 'It says so in the conversation, in one line.' },
  ]

  d.scenario('mail', {
    name: 'Every email, filtered, answered',
    about: 'A day of mail. A rule in code drops most of it, and each mail that is kept starts one agent run and asks for one approval.',
    starts: lead,
    load: 'stream',
    clock: { lasts: 8 * HOUR },
    steps: steps('It asks for approval to send. The request waits in the inbox.', 'The account owner reads the draft and approves it.'),
    whatIfs: [
      {
        key: 'batched',
        name: 'In batches of twenty',
        about: 'Twenty mails, or what an hour brings, go on as one run with one approval.',
        changes: [{ shape: 'batch', set: BATCHED, say: 'The batch is on: 20 mails, or what an hour brings, go on as one' }],
      },
      { key: 'keeps_half', name: 'The filter keeps half', changes: [{ shape: 'filter', set: { outcomes: { kept: 0.5, dropped: 0.5 } } }] },
      { key: 'let_go', name: FREE_ITS_PLACE, changes: [{ link: 'agent_to_inbox', set: { parks: true } }] },
    ],
    // The first is met only in batches: that is what the batch is for.
    expects: [
      { measure: 'touches', is: 'under', value: 12 },
      { measure: 'costPerDone', is: 'under', value: 0.5 },
    ],
  })

  d.scenario('weekend', {
    name: 'A reply that waits over the weekend',
    about: 'The same mail on a Friday at six. The agent asks for approval and nobody answers until Monday: what does it hold meanwhile?',
    starts: lead,
    clock: { day: 4, hour: 18 },
    steps: steps('Friday, 18:00. It asks for approval to send. Nobody is there.', 'Monday, 09:00. The first thing the account owner sees.'),
    whatIfs: [{ key: 'let_go_weekend', name: FREE_ITS_PLACE, changes: [{ link: 'agent_to_inbox', set: { parks: true } }] }],
    // Not met as drawn: the agent keeps its computer from Friday evening to Monday morning.
    expects: [{ measure: 'cost', at: 'computers', is: 'under', value: 1 }],
  })

  /* -------------------------------------------------------------- views */

  d.view('overview', 'Overview', orbitPose([380, 0, 280], 24, 34, 2900))
  d.view('intake', 'Along the intake', orbitPose([-120, 60, 0], -50, 22, 2200))

  // "Let go while it waits" is that thing to try of the playbook, in both scenarios (ai-factory-toc.md, T5.3).
  return withPlays(d.build(), { let_go: 'letGo', let_go_weekend: 'letGo' })
}
