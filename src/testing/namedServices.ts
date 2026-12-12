/**
 * The named services that have a shape of their own in the pack of their kind, each by its id with the name a
 * person types and the general shape that it is most like: it does in a run what that shape does. `after` names
 * the shape that it stands right behind in its pack where that is another one. The one table that the rows about
 * them read: one more service joins by one line.
 */
export const NAMED_SERVICES: readonly { id: string; name: string; like: string; after?: string }[] = [
  { id: 'github-issues', name: 'GitHub Issues', like: 'task-board' },
  { id: 'notion', name: 'Notion', like: 'spec' },
  { id: 'e2b', name: 'E2B', like: 'sandbox' },
  { id: 'claude-platform', name: 'Claude Platform', like: 'llm-inference', after: 'openrouter' },
  { id: 'octopus-deploy', name: 'Octopus Deploy', like: 'deploy' },
  { id: 'datadog', name: 'Datadog', like: 'monitoring' },
]

/** The named services that Icon tiles has no file for yet: the app makes the tile of each from its shape's file. A service leaves this list when its file is drawn. */
export const TILE_NOT_DRAWN_YET: readonly string[] = ['github-issues', 'notion', 'e2b', 'octopus-deploy', 'datadog']
