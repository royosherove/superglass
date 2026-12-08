import type { DiagramBuilder } from '../builder'
import { DAY, HOUR, IN_TIME, MINUTE, skipped } from './kit'
import { FREE_ITS_PLACE } from '../../factory/words/callWaits'

/**
 * The scenarios of "Agent platform 2027" (docs/design/ai-factory-spec.md, 7.4, A): what the reference is told
 * and played with. The drawing (agentPlatform.ts) calls this once, after its shapes and connectors and before
 * its saved views. Every shape is named by the drawing's key, and every connector by `<from>_to_<to>` of those
 * keys: "Month-end -> Fetch ledgers" is `schedule_to_fetch`.
 *
 * THE SIX OF THE SPECIFICATION, in its order. Every name, "about", lead, hop, title, caption, what-if and
 * expectation is 7.4's, to the letter:
 *
 *   month_end   "Month-end close": forty closes at once, and the lead is Acme's. The first one, so it is in hand
 *               when the reference opens, and the walk (16, check 1) is told on it.
 *   parts       "The platform, part by part": a tour. Eight captions, no hop and nothing listed, so nothing
 *               travels (2.3); each step brings its part onto the stage (`shows`) and points at one shape of it.
 *   seen        "What people see, what the agents did": one question, a session of many steps, two posts.
 *   approval    "An approval that waits over a weekend": its expectation ships not met, and is met with its
 *               what-if. That is the lesson.
 *   mail        "Every email, then in batches": a day of mail and nothing else.
 *   swarm       "A thousand agents on a hundred computers".
 *
 * A step with a hop and no caption is a fold: it is told in the stop of the step before it (4.6). A step with
 * `at` and no hop points at a shape and moves nothing. The number in an expectation is this file's to tune to
 * what the engine gives (7.4's fifth rule); what is said to be met as drawn stays met, and the lesson stays the
 * lesson.
 *
 * THREE MORE, from the reference's first drawing, after the six and under the ids they had: a crash in a
 * durable workflow, a budget that runs out, a kill switch. The specification does not list them and nothing in
 * it speaks against them; each is told by a change with a moment or a fault in it, which a what-if cannot say.
 */

/**
 * Which thing to try of the Bottleneck view's playbook each of the reference's own what-ifs is, by its key
 * (ai-factory-toc.md, T5.3; `withPlays` of kit.ts): of "Month-end close", one more at once ("A second
 * reviewer"), ask for it sooner ("Clients upload within the hour"), spend less where there is room ("Half the
 * computers"), take the step out ("No human review"); of "An approval that waits over a weekend", let go while
 * it waits. The others are none of the thirty.
 */
export const PLATFORM_PLAYS: Readonly<Record<string, string>> = {
  second_reviewer: 'oneMore',
  upload_within_the_hour: 'sooner',
  half_the_computers: 'spendLess',
  no_human_review: 'takeOut',
  let_go: 'letGo',
}

export function platformScenarios(d: DiagramBuilder): void {
  /* ------------------------------------------------------ 1. Month-end close */

  d.scenario('month_end', {
    name: 'Month-end close',
    about: 'On the first of the month a durable workflow closes the books for each client: steps in code, steps by agents, a wait for the client, and one person at the gate.',
    // One start of forty: the name is the first one's (3.1), the others read "Task 2" to "Task 40".
    starts: [{ at: 'schedule', count: 40, label: 'Acme, March close' }],
    steps: [
      { hop: 'schedule_to_fetch', title: 'Month-end', say: 'It is the first of the month. The workflow starts one run for this client.' },
      { hop: 'fetch_to_ledger', title: 'The ledgers', say: 'A step in code fetches the ledgers. No model, no tokens, the same result every time.' },
      { hop: 'fetch_to_wait', title: 'Waits for the client', say: 'The run parks until the client uploads documents. It costs nothing while it waits.' },
      { hop: 'wait_to_classify', title: 'The documents are in', say: 'A day later the documents are in. An agent step reads and classifies them, on a cloud computer.' },
      { hop: 'classify_to_policy', title: 'Reads the folder', say: "It reads the client's folder on the shared filesystem. The access policy decides what it may open." },
      { hop: 'classify_to_reconcile', title: 'Reconciles', say: 'Code reconciles the books.' },
      { hop: 'reconcile_to_explain', title: 'Explains', say: 'An agent explains the four lines that do not add up.' },
      { hop: 'explain_to_gate', title: 'A gate', say: 'The workflow stops at a gate.' },
      { hop: 'gate_to_inbox', title: 'In the inbox', say: "The request lands in the reviewer's inbox, with the workings attached. The run holds nothing while it waits." },
      { hop: 'inbox_to_reviewer', title: 'A person decides', say: "The reviewer opens the firm's own review app, corrects two lines and approves." },
      { hop: 'gate_to_file', title: 'Filed', say: 'Approved. Code files the return and tells the client.' },
      { hop: 'file_to_filing', title: 'On record', say: 'And it is on record. One person touched it, once.' },
    ],
    whatIfs: [
      { key: 'second_reviewer', name: 'A second reviewer', changes: [{ shape: 'reviewer', set: { workers: 2 } }] },
      { key: 'upload_within_the_hour', name: 'Clients upload within the hour', changes: [{ shape: 'wait', set: { takes: HOUR } }] },
      { key: 'half_the_computers', name: 'Half the computers', changes: [{ shape: 'computers', set: { workers: 5 } }] },
      // The person is skipped, not the gate: the gate still asks, and the answer comes back at once (10.6, rule 9).
      { key: 'no_human_review', name: 'No human review', changes: [{ shape: 'reviewer', set: skipped('approved') }] },
    ],
    expects: [
      // Five days is the working week: the forty are started on Monday at nine, and the one reviewer keeps
      // office hours. On one luck in fifty the last reviews run over the weekend and the slow ones take seven
      // days. No number short of nine days holds on every luck, so this one stays what it means, and
      // "A second reviewer" is the what-if that makes the week more surely.
      { measure: 'leadTimeSlow', is: 'under', value: 5 * DAY },
      { measure: 'costPerDone', is: 'under', value: 2 },
      { measure: 'escaped', is: 'under', value: 6 },
    ],
  })

  /* -------------------------------------------- 2. The platform, part by part */

  d.scenario('parts', {
    name: 'The platform, part by part',
    about: 'The eight parts of the Agent platform 2027, one at a time.',
    steps: [
      {
        at: 'lead',
        title: 'Agents as actors',
        say: 'Each agent runs in a runtime of its own, with its own session, so different agent loops run safely side by side. A swarm is many copies of one agent.',
        shows: ['lead_runtime', 'lead', 'session', 'mail_runtime', 'mail', 'task_board', 'swarm'],
      },
      {
        at: 'computers',
        title: 'Environments and computers',
        say: "N agents work on M computers: clones of a checkpoint in the cloud, or a person's own machine.",
        shows: ['pool', 'checkpoint', 'computers', 'local'],
      },
      {
        at: 'policy',
        title: 'A filesystem with rules',
        say: 'One file tree for every agent and every computer. The access rules belong to the files, not to the machine.',
        shows: ['tree', 'policy', 'secrets', 'acme_files', 'client_files'],
      },
      {
        at: 'conversation',
        title: 'Session and conversation',
        say: 'People see a conversation. The session behind it is for inspecting, the way one reads code.',
        shows: ['partner', 'conversation', 'post', 'console'],
      },
      {
        at: 'inbox',
        title: 'The inbox',
        say: "People work from a focused inbox of approvals and questions, in the firm's own review app.",
        shows: ['inbox', 'reviewer', 'ask', 'apps', 'review_app', 'client_app'],
      },
      {
        at: 'listener',
        title: 'Listeners and monitors',
        say: "Streams of events from outside become signals, by a rule in code or by a model. Batches and monitors are the tenant's to define.",
        shows: ['schedule', 'stream', 'listener', 'filter', 'batch', 'monitor'],
      },
      {
        at: 'close',
        title: 'Workflows',
        say: 'Durable workflows written as code: steps in code, steps by agents, a wait of days, a gate.',
        shows: ['close', 'fetch', 'wait', 'classify', 'reconcile', 'explain', 'gate', 'file'],
      },
      {
        at: 'traces',
        title: 'What it stands on',
        say: "Models and tools behind gateways, the record down one side, and the business's own systems, which become databases for this layer.",
        shows: ['llm_gateway', 'bedrock', 'tool_gateway', 'tools', 'traces', 'audit_log', 'budget', 'kill_switch', 'acme_systems', 'ledger', 'filing'],
      },
    ],
  })

  /* ----------------------------------- 3. What people see, what the agents did */

  d.scenario('seen', {
    name: 'What people see, what the agents did',
    about: 'One question in a conversation. Behind it, a session of many steps. The person sees two posts.',
    starts: [{ at: 'partner', label: 'Where are we on the Acme close?' }],
    clock: { hour: 10 },
    steps: [
      { hop: 'partner_to_conversation', title: 'Someone asks', say: 'A partner asks in the conversation, as they would ask a colleague.' },
      { hop: 'conversation_to_lead', title: 'The turn reaches the agent', say: 'The turn reaches the lead agent. Who asked travels with it.' },
      { hop: 'lead_to_post', title: 'Working on it', say: 'It posts that it has started. That is the first thing anyone sees.' },
      { hop: 'post_to_conversation', say: '' },
      { hop: 'lead_to_llm_gateway', title: 'Behind the conversation', say: 'Then it works: model calls through the gateway,' },
      { hop: 'lead_to_tool_gateway', title: 'Tools', say: 'and tool calls. None of this is shown to the person.' },
      { hop: 'lead_to_session', title: 'The session', say: 'All of it is in the session, for whoever needs to inspect it.' },
      { at: 'console', title: 'For operators', say: 'An operator opens the session only to find out why an answer looks wrong.' },
      { at: 'conversation', title: 'Two posts', say: 'The partner saw two messages, for everything behind them.' },
    ],
  })

  /* --------------------------------- 4. An approval that waits over a weekend */

  d.scenario('approval', {
    name: 'An approval that waits over a weekend',
    about: 'Friday at six a request needs a sign-off. Nobody answers until Monday. What does the agent hold meanwhile?',
    starts: [{ at: 'partner', label: 'Refund for Acme' }],
    clock: { day: 4, hour: 18 },
    // As drawn the lead agent asks a person in one visit in five. This request is one of those.
    changes: [{ link: 'lead_to_ask', set: { share: 1 }, say: 'This request needs a sign-off' }],
    steps: [
      { hop: 'partner_to_conversation', title: 'Friday, 18:00', say: 'Friday at six in the evening a partner writes a request in the conversation.' },
      { hop: 'conversation_to_lead', title: 'The lead agent takes it', say: 'The lead agent takes it, and takes a cloud computer to work on.' },
      { hop: 'lead_to_llm_gateway', title: 'Works out what to do', say: 'It asks a model, through the gateway.' },
      { hop: 'lead_to_ask', title: 'Needs a sign-off', say: 'What it wants to do needs a sign-off, so it asks a person, with a tool call.' },
      { hop: 'ask_to_inbox', title: 'Into the inbox', say: 'The request waits in the inbox. Nobody is at work until Monday. What does the agent hold meanwhile?' },
      { hop: 'inbox_to_reviewer', title: 'Monday, 09:00', say: 'On Monday at nine the reviewer picks it up and approves.' },
      { hop: 'lead_to_post', title: 'Says so', say: 'The agent carries on and says what it did. The partner sees a post, not the session behind it.' },
      { hop: 'lead_to_task_board', title: 'Hands out the work', say: 'It puts the task on the board,' },
      { hop: 'task_board_to_swarm', title: 'The swarm', say: 'and an agent of the swarm claims it.' },
    ],
    whatIfs: [{ key: 'let_go', name: FREE_ITS_PLACE, changes: [{ link: 'lead_to_ask', set: { parks: true } }] }],
    // The lesson: not met as drawn (the agent keeps its computer from Friday evening to Monday morning), met
    // with the what-if.
    expects: [{ measure: 'cost', at: 'computers', is: 'under', value: 1, say: 'A computer is not held while people decide.' }],
  })

  /* ------------------------------------------ 5. Every email, then in batches */

  d.scenario('mail', {
    name: 'Every email, then in batches',
    about: 'A day of mail. A rule drops most of it; each mail that is kept starts an agent run and one approval. Then the same day in batches.',
    load: 'stream',
    starts: [{ at: 'stream', label: 'A question about an invoice' }],
    clock: { lasts: 8 * HOUR },
    // So that only the mail arrives: the other three sources send only when asked.
    changes: [
      { shape: 'partner', set: { every: 0 }, say: 'Nobody writes in the conversation today' },
      { shape: 'schedule', set: { every: 0 }, say: 'No month-end falls on this day' },
      { shape: 'monitor', set: { every: 0 }, say: 'No monitor is set for today' },
    ],
    steps: [
      { hop: 'stream_to_listener', title: 'A mail arrives', say: 'A mail arrives in the watched mailbox. So far it is only an event: nothing has decided whether it matters.' },
      { hop: 'listener_to_filter', title: 'Worth acting on?', say: 'The listener makes it a signal and a rule in code looks at it. Seven in ten stop here, and that is counted.' },
      { hop: 'filter_to_batch', title: 'Kept', say: 'This one is kept.' },
      { hop: 'batch_to_mail', title: 'One run for one mail', say: 'The batch is off, so the mail goes on by itself: one agent run for this one mail.' },
      { hop: 'mail_to_policy', title: 'Reads up', say: "The agent reads the client's folder, as far as the access policy lets it." },
      { hop: 'mail_to_llm_gateway', title: 'Drafts', say: 'It drafts a reply.' },
      { hop: 'mail_to_ask', title: 'Asks first', say: 'It may not send by itself. It asks for approval and waits, holding nothing.' },
      { hop: 'ask_to_inbox', say: '' },
      { hop: 'inbox_to_reviewer', title: 'A person decides', say: 'The request waits in the inbox until the reviewer opens it.' },
      { hop: 'mail_to_tool_gateway', title: 'Sends once', say: 'Approved. The agent sends the reply, once.' },
      { hop: 'mail_to_post', title: 'Says so', say: 'One line in the conversation says it is done. Nobody had to read the session.' },
    ],
    whatIfs: [
      { key: 'batches_of_twenty', name: 'In batches of twenty', changes: [{ shape: 'batch', set: { gathers: 20, patience: HOUR } }] },
      { key: 'filter_keeps_half', name: 'The filter keeps half', changes: [{ shape: 'filter', set: { outcomes: { kept: 0.5, dropped: 0.5 } } }] },
      // The stream is drawn every 15 minutes, the rate at which the day keeps up (7.4's fifth rule): ten times that.
      { key: 'ten_times_the_mail', name: 'Ten times the mail', changes: [{ shape: 'stream', set: { every: 1.5 * MINUTE } }] },
    ],
    expects: [
      { measure: 'touches', is: 'under', value: 20 },
      // Sixty cents, where 7.4 printed fifty (its fifth rule: the number follows the engine). A mail that is
      // answered costs about forty cents, and the mail still open at five o'clock is paid for too: a day that
      // keeps up comes to between $0.39 and $0.50 each, and one such day read "$0.50", not met. Under $0.60 is
      // met on every luck tried on which the day keeps up (190 of 200), and hardly ever with ten times the mail.
      { measure: 'costPerDone', is: 'under', value: 0.6 },
    ],
  })

  /* ----------------------------- 6. A thousand agents on a hundred computers */

  d.scenario('swarm', {
    name: 'A thousand agents on a hundred computers',
    about: 'The swarm of the reference: a thousand tasks, a thousand agents, a hundred machines to share.',
    starts: [{ at: 'task_board', kind: 'task', count: 1000, label: 'Migrate service 1 of 1,000' }],
    changes: [
      { shape: 'swarm', set: { workers: 1000 }, say: 'A thousand agents' },
      { shape: 'computers', set: { workers: 100 }, say: 'A hundred computers' },
      { shape: 'budget', set: { budget: 2000 }, say: 'Two thousand dollars to spend' },
    ],
    steps: [
      { at: 'task_board', title: 'A thousand tasks', say: 'A thousand tasks are on the board at once.' },
      { hop: 'task_board_to_swarm', title: 'Claimed', say: 'An agent of the swarm claims one. There are a thousand agents and a hundred computers.' },
      { hop: 'swarm_to_checkpoint', title: 'A clone', say: 'It works on a clone of the checkpoint, as soon as a computer is free.' },
    ],
    whatIfs: [
      { key: 'a_computer_each', name: 'A computer for each agent', changes: [{ shape: 'computers', set: { workers: 1000 } }] },
      { key: 'sixteen_agents', name: 'Sixteen agents', changes: [{ shape: 'swarm', set: { workers: 16 } }] },
    ],
    expects: [{ measure: 'leadTimeSlow', is: 'under', value: 4 * HOUR }],
  })

  /* ------------------------------ and three more, from the first drawing */

  d.scenario('crash', {
    name: 'A durable workflow survives a crash',
    about: 'One month-end close. The worker dies while an agent step reads the documents: the run waits a minute and carries on where it was, and the step is paid for once.',
    starts: [{ at: 'schedule' }],
    changes: [{ shape: 'classify', set: { fails: 1 }, say: 'The worker dies while the documents are being classified' }],
  })

  d.scenario('budget', {
    name: 'A budget runs out',
    about: `A working day on the whole platform with six dollars left in the budget. It says so at half, at four fifths and when gone; then no work starts: ${IN_TIME}.`,
    load: 'stream',
    clock: { lasts: 8 * HOUR },
    changes: [{ shape: 'budget', set: { budget: 6 }, say: 'Six dollars are left in the budget' }],
  })

  d.scenario('stop', {
    name: 'A kill switch stops the swarm',
    about: `Ten minutes in, a person presses the kill switch on a swarm with forty tasks. It finishes its claims, claims none for twenty minutes, then carries on: ${IN_TIME}.`,
    starts: [{ at: 'task_board', count: 40 }],
    changes: [{ shape: 'swarm', set: { hours: 'closed' }, from: 10 * MINUTE, until: 30 * MINUTE, say: 'A person presses the kill switch: the swarm stops for twenty minutes' }],
  })
}
