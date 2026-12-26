import { MAKER_SHAPES } from './makerPacks.ts'
import { NAMED_AGENTS } from './namedAgents.ts'

/**
 * The named services that have a shape of their own in the pack of their kind, each by its id with the name a
 * person types and the general shape that it is most like: it does in a run what that shape does. `after` names
 * the shape that it stands right behind in its pack where that is another one. The one table that the rows about
 * them read: one more service joins by one line.
 */
export const NAMED_SERVICES: readonly { id: string; name: string; like: string; after?: string }[] = [
  { id: 'github-issues', name: 'GitHub Issues', like: 'task-board' },
  { id: 'jira', name: 'Jira', like: 'task-board', after: 'github-issues' },
  { id: 'linear', name: 'Linear', like: 'task-board', after: 'jira' },
  { id: 'notion', name: 'Notion', like: 'spec' },
  { id: 'e2b', name: 'E2B', like: 'sandbox' },
  { id: 'docker-sandboxes', name: 'Docker Sandboxes', like: 'sandbox', after: 'e2b' },
  { id: 'claude-platform', name: 'Claude Platform', like: 'llm-inference', after: 'openrouter' },
  { id: 'ollama', name: 'Ollama', like: 'inference-endpoint', after: 'sagemaker-endpoint' },
  { id: 'octopus-deploy', name: 'Octopus Deploy', like: 'deploy' },
  { id: 'datadog', name: 'Datadog', like: 'monitoring' },
]

/**
 * How each icon set draws Claude Platform, by the set's folder: the picture is that set's own picture of
 * Claude Code in other colours. `turns` is the words of Claude Code's file whose colour becomes Claude Platform's own, at every place they stand.
 * `frame`, where a set has one, is one more part, named by the words that begin its outline, whose value `turns`
 * takes the colour of Claude Code. Every icon set has its line.
 */
export const CLAUDE_PLATFORM_DRAWN: readonly { set: string; turns: string; frame?: { part: string; turns: string } }[] = [
  { set: 'tiles', turns: 'fill="#0d1626"' },
  { set: 'factory-floor', turns: 'fill="#d97757"', frame: { part: 'd="M1 4.5', turns: 'fill="#2b303b"' } },
  { set: 'pictograms', turns: 'fill="#d97757"' },
  { set: 'silhouettes', turns: 'fill="#b5522f"', frame: { part: 'd="M1.25 21', turns: 'fill="#863d23"' } },
  { set: 'notation', turns: 'fill="#8760ca" data-raise="1"' },
  { set: 'schematic', turns: '"#048254"' },
  { set: 'slate', turns: 'fill="#eab3ff"' },
]


/** The named always-on agents whose tile Icon tiles has drawn: the mark of each recalls the logo of its maker. */
export const NAMED_AGENTS_DRAWN: readonly string[] = ['grok-bot', 'meta-muse']

/**
 * The named services, the named always-on agents and the shapes of a cloud maker's services that Icon tiles has no file for yet: the app makes the
 * tile of each from its shape's file. A shape leaves this list when its file is drawn.
 */
export const TILE_NOT_DRAWN_YET: readonly string[] = [
  'github-issues',
  'docker-sandboxes',
  'ollama',
  'octopus-deploy',
  'datadog',
  ...MAKER_SHAPES.map((shape) => shape.id),
  ...NAMED_AGENTS.map((agent) => agent.id).filter((id) => !NAMED_AGENTS_DRAWN.includes(id)),
]
