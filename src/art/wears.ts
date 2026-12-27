/**
 * The concepts that not every set has drawn yet, each with the concept it is most like. In a set that has not
 * drawn one of them it wears that set's picture of the other, under its own id (`textOf` of ./registry.ts); a
 * set that has drawn it shows its own, as Icon tiles does for the shapes of Kiro, of Strands, of the abstract
 * bindings and of the Open Factory Spec. None of them
 * is among the files every set's folder holds (`builtInFolderConcepts` of ./check.ts). So a shape made
 * meanwhile names its own picture and shows it the moment its set draws it. A row leaves this table when every
 * shipped set holds its pictures.
 *
 * A shape that comes with the app has no row here where its own file says what it is like and names a glyph: its
 * file is its row (`readLikeFrom`). A shape that says what it is like and names no glyph needs a row to wear a picture.
 */
const WEARS: ReadonlyMap<string, string> = new Map([
  ['kiro-mobile', 'kiro-web'],
  ['kiro-crew', 'kiro-ide'],
  ['kiro-vscode', 'vscode-copilot'],
  ['kiro-acp', 'ide'],
  ['kiro-headless', 'kiro-cli'],
  ['strands-factory', 'cloud-session'],
  ['strands-harness', 'terminal-agent'],
  ['strands-harness-sdk', 'terminal-agent'],
  ['strands-decider', 'decision-model'],
  ['strands-stash', 'file-context'],
  ['strands-labs', 'plugin'],
  ['strands-shell', 'mcp-server'],
  ['strands-evals', 'evals'],
  ['linked-diagram', 'spec'],
  ['abstract-definition', 'spec'],
  ['abstract-slot', 'external'],
  ['abstract-station-intake', 'trigger'],
  ['abstract-station-specify', 'agent-step'],
  ['abstract-station-build', 'agent-step'],
  ['abstract-station-verify', 'evaluator'],
  ['abstract-station-accept', 'approval-gate'],
  ['abstract-station-release', 'cd-pipeline'],
  ['abstract-station-learn', 'self-learning-loop'],
  ['abstract-gate-spec', 'approval-gate'],
  ['abstract-gate-merge', 'approval-gate'],
  ['abstract-gate-deploy', 'approval-gate'],
  ['abstract-gate-binding-change', 'approval-gate'],
  ['abstract-gate-production-action', 'approval-gate'],
  ['abstract-intake-product-owner', 'chat-message'],
  ['abstract-intake-test-finding', 'failed-build'],
  ['abstract-intake-review-comment', 'pr-event'],
  ['open-factory-configuration', 'file-context'],
  ['open-factory-stage', 'agent-step'],
  ['open-factory-gate', 'ask-person'],
  ['open-factory-start', 'new-ticket'],
  ['open-factory-end', 'result'],
  ['open-factory-foreman', 'orchestrator'],
  ['open-factory-worker', 'custom-agent'],
  ['open-factory-automation', 'trigger'],
  ['open-factory-webhook', 'webhook'],
  ['open-factory-runner', 'computer'],
  ['open-factory-scorer', 'evaluator'],
  ['open-factory-benchmark', 'evals'],
  ['github-issues', 'task-board'],
  ['jira', 'task-board'],
  ['linear', 'task-board'],
  ['notion', 'spec'],
  ['e2b', 'computer'],
  ['docker-sandboxes', 'computer'],
  ['ollama', 'inference-endpoint'],
  ['octopus-deploy', 'deploy'],
  ['datadog', 'monitoring'],
  ['net-router', 'gateway'],
  ['net-switch', 'gateway'],
  ['net-firewall', 'egress-gateway'],
  ['net-load-balancer', 'gateway'],
  ['net-server', 'computer'],
  ['net-access-point', 'gateway'],
  ['net-modem', 'gateway'],
  ['net-internet', 'external'],
  ['gauge', 'monitoring'],
  ['metric', 'monitoring'],
  ['counter', 'monitoring'],
  ['rate', 'monitoring'],
  ['threshold', 'monitoring'],
  ['programs-script', 'code-step'],
  ['programs-system-service', 'service'],
  ['programs-config-file', 'file-context'],
  ['programs-data-file', 'file-context'],
  ['programs-log-file', 'audit-log'],
  ['programs-terminal-session', 'dev-environment'],
  ['programs-cli-tool', 'saved-command'],
  ['programs-process', 'service'],
  ['programs-timer', 'schedule'],
  ['programs-environment-variable', 'secret'],
  ['clickhouse', 'database'],
  ['databricks', 'database'],
  ['databricks-foreign-catalog', 'table'],
  ['azure-data-explorer', 'database'],
  ['iceberg-table', 'table'],
  ['delta-table', 'table'],
  ['parquet-files', 'storage'],
  ['mdf-recording', 'storage'],
  ['signal-catalog', 'file-context'],
  ['dataset', 'storage'],
  ['edelbyte', 'database'],
  ['data-catalog', 'table'],
  ['ingestion-job', 'step'],
  ['topic', 'queue'],
  ['query-engine', 'service'],
  ['data-warehouse', 'database'],
  ['dashboard', 'service'],
  ['notebook', 'file-context'],
  ['openclaw', 'always-on-agent'],
  ['nemoclaw', 'always-on-agent'],
  ['nanoclaw', 'always-on-agent'],
  ['hermes-agent', 'always-on-agent'],
  ['instinct', 'always-on-agent'],
  ['claude-duet', 'always-on-agent'],
  ['grok-bot', 'always-on-agent'],
  ['meta-muse', 'always-on-agent'],
  ['openai-dots', 'always-on-agent'],
  ['data-parts-record', 'table'],
  ['data-parts-key', 'secret'],
  ['data-parts-pointer', 'memory-index'],
  ['data-parts-column', 'table'],
  ['data-parts-index', 'memory-index'],
  ['data-parts-schema', 'spec'],
  ['data-parts-query', 'filter'],
  ['data-parts-expiry', 'schedule'],
  ['data-parts-ledger', 'audit-log'],
  ['data-parts-change-stream', 'event-stream'],
  ['identity-parts-role', 'identity'],
  ['identity-parts-token', 'secret'],
  ['identity-parts-permission', 'access-policy'],
  ['identity-parts-group', 'person'],
])

/** See `readLikeFrom`. Until it is called the table alone answers. */
let likeSaidByFile: (conceptId: string) => string | undefined = () => undefined

/**
 * Says where the files of the shapes are read: what a shape is like, by its id, where its own file says so and names
 * a glyph; undefined for any other id. This file imports nothing, so it is told (`setLikeSource` of ./registry.ts).
 */
export function readLikeFrom(source: (conceptId: string) => string | undefined): void {
  likeSaidByFile = source
}

/** The concept whose picture a concept wears in a set that has not drawn it, by id: its row's, else what its own file says; undefined for any other id. */
export function wearsPictureOf(conceptId: string): string | undefined {
  return WEARS.get(conceptId) ?? likeSaidByFile(conceptId)
}
