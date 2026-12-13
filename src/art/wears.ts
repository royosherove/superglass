/**
 * The concepts that not every set has drawn yet, each with the concept it is most like. In a set that has not
 * drawn one of them it wears that set's picture of the other, under its own id (`textOf` of ./registry.ts); a
 * set that has drawn it shows its own, as Icon tiles does for the shapes of Kiro, of Strands, of the abstract
 * bindings and of the Open Factory Spec. None of them
 * is among the files every set's folder holds (`builtInFolderConcepts` of ./check.ts). So a shape made
 * meanwhile names its own picture and shows it the moment its set draws it. A row leaves this table when the
 * seven folders hold its pictures.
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
  ['notion', 'spec'],
  ['e2b', 'computer'],
  ['claude-platform', 'llm-inference'],
  ['octopus-deploy', 'deploy'],
  ['datadog', 'monitoring'],
  ['cloudflare-workers', 'function'],
  ['cloudflare-pages', 'service'],
  ['cloudflare-r2', 'storage'],
  ['cloudflare-d1', 'database'],
  ['cloudflare-kv', 'database'],
  ['cloudflare-durable-objects', 'service'],
  ['cloudflare-queues', 'queue'],
  ['cloudflare-dns', 'gateway'],
  ['cloudflare-cdn', 'gateway'],
  ['cloudflare-load-balancing', 'gateway'],
  ['cloudflare-waf', 'egress-gateway'],
  ['cloudflare-tunnel', 'service'],
  ['openclaw', 'always-on-agent'],
  ['nemoclaw', 'always-on-agent'],
  ['nanoclaw', 'always-on-agent'],
  ['hermes-agent', 'always-on-agent'],
  ['instinct', 'always-on-agent'],
])

/** The concept whose picture a concept wears in a set that has not drawn it, by id; undefined for any other id. */
export function wearsPictureOf(conceptId: string): string | undefined {
  return WEARS.get(conceptId)
}
