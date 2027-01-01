import type { ListState } from './firstRows'

/**
 * THE TABLE OF WHAT IS ON THE DRAWING: what a person types into the list of commands, on which drawing and in
 * which state, WHO LEADS the page's list (the first command or an item of the drawing) and which items stand in
 * it. The rule is `withItems` of ./onDrawing.ts; this is what it is held to, on the real registry
 * (./onDrawingRows.test.ts). ./firstRows.ts speaks of the commands alone and stays true of them: the commands
 * are in every list here, in its order.
 *
 * A row with no `sample` is of the example “Ticket to merged pull request” in the state it names (the states of
 * ./firstRows.ts). A row that names a `sample` puts that drawing on the stage as it opens, in B0 or in BASIC. No
 * import but the states' names: the table is words.
 */
export interface OnDrawingRow {
  typed: string
  state: Extract<ListState, 'B0' | 'B1' | 'BASIC'>
  /** The sample on the stage, where it is not the example. */
  sample?: string
  /** Shapes of these names added to the layer in hand first: a name the drawing does not have. */
  added?: readonly string[]
  /** A layer hidden first, by its name: what stands on it cannot be gone to. */
  hidden?: string
  /** Who has the first row of the page's list. */
  leads: 'command' | 'item'
  /** That row: the command's id, or the item's name. */
  first: string
  /** True where the command that leads stands greyed. */
  greyed?: true
  /** The items listed, by name, in their order. */
  items: readonly string[]
  /** The sentence of the rule the row holds. */
  rule: string
}

const PLATFORM = 'agent-platform-2027'
const c = (concept: string): string => `insert.concept.${concept}`

const TIE = 'a command whose title says the typing as well as the best name leads: Enter does what it always did'
const BETTER = 'a name that says the typing better than the first command’s title leads'
const KEYWORD = 'a command found only by a keyword gives way to a name on the drawing'
const GREYED = 'a command that cannot run never keeps the first row from an item that can be gone to'
const AFTER_GOING = 'after words that mean going, the name that follows them is asked, and the finder’s own command never counts'
const KIND = 'a bare kind of shape is its Insert row; what the drawing has of it stands under that one command'

/** The list's own names of shapes: a command leads wherever the list of commands is asked, selected shape or none. */
const THE_LISTS_OWN: OnDrawingRow[] = (['B0', 'B1'] as const).flatMap((state) => [
  { typed: 'reviewer', state, leads: 'command', first: c('reviewer'), items: ['Reviewer', 'Reviewer agent'], rule: TIE },
  { typed: 'rev', state, leads: 'command', first: c('reviewer'), items: ['Reviewer', 'Reviewer agent'], rule: TIE },
  { typed: 'agent', state, leads: 'command', first: c('agent'), items: ['Coding agent', 'Reviewer agent'], rule: 'a word that IS a command to the person typing (./alsoSaid.ts) is the first rung' },
  { typed: 'ci', state, leads: 'command', first: c('ci-pipeline'), items: ['CI pipeline'], rule: 'a word that IS a command to the person typing (./alsoSaid.ts) is the first rung' },
  { typed: 'ticket', state, leads: 'command', first: c('new-ticket'), items: ['New ticket'], rule: TIE },
])

/** The same names in Basic, where no row says “also:” and no word of ./alsoSaid.ts counts: the rest of the rule is the same. */
const THE_LISTS_OWN_IN_BASIC: OnDrawingRow[] = [
  { typed: 'reviewer', state: 'BASIC', leads: 'command', first: c('reviewer'), items: ['Reviewer', 'Reviewer agent'], rule: TIE },
  { typed: 'rev', state: 'BASIC', leads: 'command', first: c('reviewer'), items: ['Reviewer', 'Reviewer agent'], rule: TIE },
  { typed: 'agent', state: 'BASIC', leads: 'command', first: 'agent.chat', items: ['Coding agent', 'Reviewer agent'], rule: TIE },
  { typed: 'ci', state: 'BASIC', leads: 'command', first: c('ci-fixer-agent'), items: ['CI pipeline'], rule: TIE },
  { typed: 'ticket', state: 'BASIC', leads: 'command', first: c('new-ticket'), items: ['New ticket'], rule: TIE },
]

/** Each sentence of the rule on the example's own shapes. */
const THE_RULE: OnDrawingRow[] = [
  { typed: 'new ticket', state: 'B0', leads: 'command', first: c('new-ticket'), items: ['New ticket'], rule: TIE },
  { typed: 'pipeline', state: 'B0', leads: 'command', first: c('ci-pipeline'), items: ['CI pipeline'], rule: KIND },
  { typed: 'go to b', state: 'B0', leads: 'command', first: 'factory.view.build', items: ['Main branch', 'AWS Bedrock', 'CI pipeline', 'Conversation', 'Tools'], rule: '“go to b” is Go to Build: its title begins with the typing, as a word of “Main branch” begins with what follows' },
  { typed: 'bedrock', state: 'B0', leads: 'command', first: c('bedrock'), items: ['AWS Bedrock'], rule: TIE },
  { typed: 'computers', state: 'B0', leads: 'item', first: 'Cloud computers', items: ['Cloud computers'], rule: KEYWORD },
  { typed: 'store', state: 'B0', added: ['Data store'], leads: 'item', first: 'Data store', items: ['Data store'], rule: KEYWORD },
  { typed: 'back', state: 'B0', added: ['Backlog'], leads: 'item', first: 'Backlog', items: ['Backlog'], rule: GREYED },
  ...['go to reviewer', 'go to the reviewer', 'find reviewer', 'where is reviewer'].map((typed): OnDrawingRow => ({ typed, state: 'B0', leads: 'item', first: 'Reviewer', items: ['Reviewer', 'Reviewer agent'], rule: AFTER_GOING })),
  { typed: 'go to', state: 'B0', leads: 'command', first: 'select.byName', items: [], rule: 'a going word alone is the list of commands as it was' },
  { typed: 'search', state: 'B0', leads: 'command', first: 'select.byName', items: [], rule: 'a going word alone is the list of commands as it was' },
  { typed: 'search index', state: 'B0', added: ['Search index'], leads: 'item', first: 'Search index', items: ['Search index'], rule: 'a going word that is a shape’s first word: the shape is found by what follows it' },
  { typed: 'find duplicates', state: 'B0', added: ['Find duplicates'], leads: 'item', first: 'Find duplicates', items: ['Find duplicates'], rule: 'a going word that is a shape’s first word: the shape is found by what follows it' },
  { typed: 'search', state: 'BASIC', added: ['Search index'], leads: 'item', first: 'Search index', items: ['Search index'], rule: 'a going word alone that is a shape’s first word is asked whole' },
]

/**
 * “find” before a word of "Show what to fix" is that command's own word: it is no name of a shape,
 * so the list is the list of commands as it was and the dialog does not take the first row.
 */
const AS_IT_WAS = 'a wording that finds a row by its own words is the list it was'
const WHAT_TO_FIX: OnDrawingRow[] = [
  { typed: 'find issues', state: 'B0', leads: 'command', first: 'build.findings', items: [], rule: AS_IT_WAS },
  { typed: 'find problems', state: 'B0', leads: 'command', first: 'build.findings', items: [], rule: AS_IT_WAS },
  // As the list always had it: "Mark this finding as intended" leads, greyed with nothing to fix, and "Show what to fix" is second.
  { typed: 'find advice', state: 'B0', leads: 'command', first: 'build.intended', greyed: true, items: [], rule: AS_IT_WAS },
]

/**
 * After a wording a name follows, Enter never adds a shape: a shape to add whose SECOND
 * LINE holds the wording (“… to consolidate memory and find better ways”) is no row of those words.
 */
const NEVER_ADDS = 'after a wording a name follows, a shape to add that only its second line finds does not lead'
const A_NAME_FOLLOWS: OnDrawingRow[] = ['find memory', 'find ways', 'search vectors', 'where is memory'].flatMap((typed): OnDrawingRow[] => [
  { typed, state: 'B0', leads: 'command', first: 'select.byName', items: [], rule: NEVER_ADDS },
  { typed, state: 'B0', sample: PLATFORM, leads: 'command', first: 'select.byName', items: [], rule: NEVER_ADDS },
])

/** T1 to T4 of the seat's brief on “Agent platform 2027”, in AI factory and in Basic. */
const ON_THE_REFERENCE: OnDrawingRow[] = (['B0', 'BASIC'] as const).flatMap((state): OnDrawingRow[] => [
  // "Record" is Basic's: there its title says "reco" as well as the name does. In AI factory it is greyed and the name leads.
  ...['reco', 'RECO'].map((typed): OnDrawingRow => (state === 'BASIC' ? { typed, state, sample: PLATFORM, leads: 'command', first: 'view.record', items: ['Reconcile'], rule: TIE } : { typed, state, sample: PLATFORM, leads: 'item', first: 'Reconcile', items: ['Reconcile'], rule: GREYED })),
  { typed: 'conc', state, sample: PLATFORM, leads: 'item', first: 'Reconcile', items: ['Reconcile'], rule: GREYED },
  { typed: 'partner', state, sample: PLATFORM, leads: 'item', first: 'Partner', items: ['Partner', 'Ledger system', 'Filing system'], rule: BETTER },
  { typed: 'rev', state, sample: PLATFORM, leads: 'command', first: c('reviewer'), items: ['Reviewer', 'Review app', 'Reviewer approves'], rule: TIE },
  { typed: 'workflow', state, sample: PLATFORM, leads: 'command', first: c('durable-workflow'), items: ['Month-end close', 'Batch', 'Classify documents', 'Explain exceptions', 'Fetch ledgers'], rule: KIND },
  { typed: 'find workflow', state, sample: PLATFORM, leads: 'item', first: 'Month-end close', items: ['Month-end close', 'Batch', 'Classify documents', 'Explain exceptions', 'Fetch ledgers'], rule: AFTER_GOING },
  { typed: 'find step', state, sample: PLATFORM, leads: 'item', first: 'Fetch ledgers', items: ['Fetch ledgers', 'Classify documents', 'Reconcile', 'Explain exceptions', 'File and notify'], rule: AFTER_GOING },
  ...['go to partner', 'where is partner'].map((typed): OnDrawingRow => ({ typed, state, sample: PLATFORM, leads: 'item', first: 'Partner', items: ['Partner', 'Ledger system', 'Filing system'], rule: AFTER_GOING })),
])

/** In Basic: ten typings that find a command by a keyword, its second line or scattered letters, and stand in a shape's name. */
const A_KEYWORD_IN_BASIC: OnDrawingRow[] = [
  { typed: 'coding', state: 'BASIC', leads: 'item', first: 'Coding agent', items: ['Coding agent'], rule: KEYWORD },
  { typed: 'apps', state: 'BASIC', sample: PLATFORM, leads: 'item', first: 'Apps', items: ['Apps'], rule: KEYWORD },
  { typed: 'month', state: 'BASIC', sample: PLATFORM, leads: 'item', first: 'Month-end', items: ['Month-end', 'Month-end close'], rule: KEYWORD },
  { typed: 'mail', state: 'BASIC', sample: PLATFORM, leads: 'item', first: 'Mail stream', items: ['Mail stream', 'Mail agent runtime', 'Mail agent'], rule: KEYWORD },
  { typed: 'documents', state: 'BASIC', sample: PLATFORM, leads: 'item', first: 'Wait for documents', items: ['Wait for documents', 'Classify documents'], rule: KEYWORD },
  { typed: 'approves', state: 'BASIC', sample: PLATFORM, leads: 'item', first: 'Reviewer approves', items: ['Reviewer approves'], rule: KEYWORD },
  { typed: 'notify', state: 'BASIC', sample: PLATFORM, leads: 'item', first: 'File and notify', items: ['File and notify'], rule: KEYWORD },
  { typed: 'tools', state: 'BASIC', sample: PLATFORM, leads: 'item', first: 'Tools', items: ['Tools', 'Traces'], rule: KEYWORD },
  { typed: 'acme', state: 'BASIC', sample: PLATFORM, leads: 'item', first: 'Acme\'s files', items: ['Acme\'s files', 'Acme\'s systems'], rule: KEYWORD },
  { typed: 'computers', state: 'BASIC', sample: PLATFORM, leads: 'item', first: 'Cloud computers', items: ['Cloud computers'], rule: KEYWORD },
]

/** A greyed first command over an item that cannot be gone to: the list is what it was, the item under its first row. */
const NOT_ON_THE_STAGE: OnDrawingRow[] = [
  { typed: 'conc', state: 'B0', sample: PLATFORM, hidden: 'Workflows', leads: 'command', first: 'diagram.applySimilar.type', greyed: true, items: ['Reconcile'], rule: 'the items lead only where the first of them can be gone to' },
  { typed: 'rev', state: 'B0', sample: PLATFORM, hidden: 'Workflows', leads: 'command', first: c('reviewer'), items: ['Reviewer', 'Review app', 'Reviewer approves'], rule: 'what cannot be gone to is listed last' },
]

/**
 * ONE TYPED LETTER is too loose to go by: the first row is the list's own, the command
 * Enter always ran there, and what the drawing has stands under it. From two letters on a name leads again.
 */
const ONE_LETTER = 'an item leads only from two typed letters on: one letter is the list of commands as it was'
const ONE_LETTER_OR_TWO: OnDrawingRow[] = (['B0', 'BASIC'] as const).flatMap((state): OnDrawingRow[] => [
  { typed: 'p', state, sample: PLATFORM, leads: 'command', first: 'file.export.webp', items: ['Partner', 'Post to conversation', 'Ask a person', 'Access policy', 'Warm pool'], rule: ONE_LETTER },
  { typed: 'm', state, sample: PLATFORM, leads: 'command', first: 'file.export.webm', items: ['Month-end', 'Mail stream', 'Monitor', 'Month-end close', 'Mail agent runtime'], rule: ONE_LETTER },
  { typed: 'in', state, sample: PLATFORM, leads: 'item', first: 'Inbox', items: ['Inbox', 'Explain exceptions', 'Checkpoint', 'Filing system', 'Fetch ledgers'], rule: BETTER },
])

/**
 * A drawing that has a shape NAMED “Teams”. THE LAW HOLDS FOR A NAME TYPED WHOLE AND NOT FOR ITS
 * BEGINNING: “teams” is that shape's row “Go to”, the lens under it; “team” with a shape selected is the command that gives the selection a team (a word
 * that IS a command, ./alsoSaid.ts), the shape's row under it; with nothing selected the command is greyed and the shape's row leads, as it did; “by team” is the lens.
 */
const A_SHAPE_NAMED_TEAMS: OnDrawingRow[] = [
  { typed: 'teams', state: 'B0', added: ['Teams'], leads: 'item', first: 'Teams', items: ['Teams'], rule: 'a name typed whole finds its shape: the lens stands under it' },
  { typed: 'teams', state: 'B1', added: ['Teams'], leads: 'item', first: 'Teams', items: ['Teams'], rule: 'a name typed whole finds its shape: the lens stands under it' },
  { typed: 'team', state: 'B1', added: ['Teams'], leads: 'command', first: 'teams.set', items: ['Teams'], rule: 'a word that IS a command to the person typing (./alsoSaid.ts) is the first rung: the beginning of a name is not the name' },
  { typed: 'team', state: 'B0', added: ['Teams'], leads: 'item', first: 'Teams', items: ['Teams'], rule: BETTER },
  { typed: 'by team', state: 'B0', added: ['Teams'], leads: 'command', first: 'factory.lens.teams', items: [], rule: 'a phrase of the lens is no shape’s name' },
]

/** A name that was typed with one slip: nothing on the drawing and no command says what was typed, so the name is what was meant. */
const MEANT = 'a name typed with one slip leads over commands that only hold its letters'
const A_SLIP: OnDrawingRow[] = (['B0', 'BASIC'] as const).flatMap((state): OnDrawingRow[] => [
  ...['load-balancr', 'load balancr', 'load ballancer'].map((typed): OnDrawingRow => ({ typed, state, added: ['West load balancer', 'East load balancer'], leads: 'item', first: 'West load balancer', items: ['West load balancer', 'East load balancer'], rule: MEANT })),
  { typed: 'load-balancer', state, added: ['West load balancer'], leads: 'command', first: c('net-load-balancer'), items: ['West load balancer'], rule: TIE },
  { typed: 'rate limitr', state, added: ['Rate limiter'], leads: 'item', first: 'Rate limiter', items: ['Rate limiter'], rule: MEANT },
  { typed: 'find rate limitr', state, added: ['Rate limiter'], leads: 'item', first: 'Rate limiter', items: ['Rate limiter'], rule: AFTER_GOING },
  { typed: 'bakr', state, added: ['Baker'], leads: 'command', first: 'view.background.paper', items: [], rule: 'a word of fewer than five letters is read as it is typed' },
])

export const ON_DRAWING_ROWS: readonly OnDrawingRow[] = [
  ...THE_LISTS_OWN,
  ...THE_LISTS_OWN_IN_BASIC,
  ...THE_RULE,
  ...WHAT_TO_FIX,
  ...A_NAME_FOLLOWS,
  ...ON_THE_REFERENCE,
  ...A_KEYWORD_IN_BASIC,
  ...NOT_ON_THE_STAGE,
  ...ONE_LETTER_OR_TWO,
  ...A_SHAPE_NAMED_TEAMS,
  ...A_SLIP,
]
