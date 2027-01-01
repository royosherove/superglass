import { describe, expect, it } from 'vitest'
import { findConcepts } from '../api/catalogue'
import { parseArtwork } from '../art/parse'
import { packArtwork, shapeThemes } from '../art/registry'
import signs from '../art/signs.json'
import { fallbackTile } from '../art/tile'
import { wearsPictureOf } from '../art/wears'
import { shippedPacks } from '../packs/shipped'
import { guide } from '../fromFile/draft/guide'
import { ofAPackAfter } from '../testing/cameAfterAPack'
import { libraryEntries, searchLibrary } from '../ui/rail/library'
import { cloudMakers } from './cloudMakers'
import { conceptById, conceptLook, CONCEPTS, SHIPPED_PACKS } from './defaults'
import type { ConceptSpec } from './defaults'

/**
 * The shapes of the pack "Abstract bindings" (builtin/abstract): the parts of a software factory with no
 * product named. A card "Definition", a plain "Slot", seven stations, five gates, forms of intake, forms of verify, forms of learn, forms of release, parts of a platform, further parts of the line, tools of delivery and of testing, capabilities of stored and moving data, capabilities of running code and of models, capabilities of network, trust and operations, promises of a product and ways in which a team and its agents work. Orange is
 * the line, where work moves: a rounded square is a station, a diamond a gate, a circle a form of intake, of verify, of learn or of release, drawn
 * beside the others and joined into its station, a square a part of the platform that the line runs on
 * or a further part that stands along the line. A blue hexagon is a capability: a tool that a factory is built with, or a service of data, running code, models, network, trust or operations. A violet rounded square is a promise: what a product, its factory or the team keeps to, whatever it is built with; the durable store is one too. Icon tiles draws each with a tile of its own; the other
 * sets show the picture of the built-in shape it is most like.
 */
const YELLOW = '#ffd23f'
const VIOLET = '#8f7df2'
const SMOKE = '#dfe5ee'
const ORANGE = '#ff9a3d'
const SKY = '#45b6ff'
const station = (part: string, wears: string) => ({ id: `abstract-station-${part}`, name: `${part[0].toUpperCase()}${part.slice(1)} station`, label: `${part[0].toUpperCase()}${part.slice(1)}`, kind: 'roundedBox', fill: ORANGE, wears })
const gate = (part: string, name: string, label: string) => ({ id: `abstract-gate-${part}`, name, label, kind: 'diamond', fill: ORANGE, wears: 'approval-gate' })
const form = (part: string, name: string, label: string, wears: string) => ({ id: `abstract-intake-${part}`, name, label, kind: 'ellipse', fill: ORANGE, wears })
/** The forms of intake, in the order of their files. */
const FORMS = [
  form('issue-tracker', 'Issue tracker intake', 'Issue tracker', 'new-ticket'),
  form('production-signal', 'Production alarm intake', 'Production alarm', 'alarm'),
  form('customer-voice', 'Customer feedback intake', 'Customer feedback', 'customer-need'),
  form('product-owner', 'Human request intake', 'Human request', 'chat-message'),
  form('test-finding', 'Failing check intake', 'Failing check', 'failed-build'),
  form('schedule', 'Scheduled intake', 'Scheduled work', 'schedule'),
  form('review-comment', 'Review comment intake', 'Review comment', 'pr-event'),
  form('dependency-feed', 'Package update intake', 'Package update', 'webhook'),
  form('agent-handoff', 'Agent handoff intake', 'Agent handoff intake', 'agent-handoff'),
]
const platformPart = (part: string, name: string, wears: string, label = name) => ({ id: `abstract-platform-${part}`, name, label, kind: 'box', fill: ORANGE, wears })
/** The parts of a platform, in the order of their files. */
const PLATFORM_PARTS = [
  platformPart('orchestration', 'Orchestration', 'code-step'),
  platformPart('context-memory', 'Context and memory', 'long-term-memory'),
  platformPart('isolated-runtime', 'Isolated runtime', 'computer'),
  platformPart('models-tools-identity', 'Access and identity', 'llm-gateway'),
  platformPart('policy-governance', 'Governance and policy', 'access-policy', 'Governance'),
  platformPart('observability-cost', 'Observability and spend', 'monitoring'),
]
const check = (part: string, name: string, label: string, wears: string) => ({ ...form(part, name, label, wears), id: `abstract-verify-${part}` })
/** The forms of verify, in the order of their files. */
const CHECKS = [
  check('build-and-unit', 'Build and test check', 'Build check', 'unit-tests'),
  check('acceptance-scenarios', 'Acceptance scenario check', 'Acceptance check', 'acceptance-tests'),
  check('preview-run', 'Preview run check', 'Preview run', 'preview-environment'),
  check('standards-review', 'Standards review', 'Standards review', 'code-review'),
  check('security-scan', 'Security scan check', 'Security scan check', 'security-scan'),
  check('eval-suite', 'Eval check', 'Eval check', 'evals'),
  check('compatibility', 'Backward compatibility check', 'Compatibility', 'contract-tests'),
  check('load-check', 'Performance check', 'Load check', 'performance-tests'),
]
const lesson = (part: string, name: string, label: string, wears: string) => ({ ...form(part, name, label, wears), id: `abstract-learn-${part}` })
/** The forms of learn, in the order of their files. */
const LESSONS = [
  lesson('release-watch', 'Release watch', 'Release watch', 'monitoring'),
  lesson('incident-review', 'Postmortem review', 'Incident review', 'production-issue'),
  lesson('eval-harvest', 'New eval cases', 'New evals', 'evals'),
  lesson('memory-write', 'Memory update', 'Memory update', 'memory-consolidation'),
  lesson('outcome-signal', 'Usage and impact', 'Impact', 'result'),
  lesson('lane-scorecard', 'Autonomy review', 'Autonomy review', 'evaluator'),
]
/** The parts of a factory that belong to no one station: a store and a rule that is checked all the time. */
const OTHERS = [
  { id: 'abstract-durable-store', name: 'Durable store', label: 'Durable store', kind: 'roundedBox', fill: VIOLET, wears: 'storage' },
  { id: 'abstract-invariant', name: 'Standing check', label: 'Standing check', kind: 'note', fill: YELLOW, wears: 'guardrail' },
]
/** The later forms of intake, in the order of their files, which stand after the parts of a platform. */
const LATER_FORMS = [
  form('direct-request', 'Direct request intake', 'Direct request', 'api-call'),
  form('outside-change', 'Contributed change intake', 'Contributed change', 'code-push'),
]
const release = (part: string, name: string, label: string, wears: string) => ({ ...form(part, name, label, wears), id: `abstract-release-${part}` })
/** The forms of release, in the order of their files. */
const RELEASES = [
  release('service-rollout', 'Service release', 'Service release', 'deploy'),
  release('schema-change', 'Database change release', 'Database change', 'deploy'),
  release('client-build', 'App build release', 'App build', 'cd-pipeline'),
  release('package-publish', 'Package release', 'Package release', 'package'),
  release('docs-publish', 'Docs release', 'Docs release', 'deploy'),
  release('infrastructure-apply', 'Infrastructure release', 'Infra release', 'deploy'),
]
const linePart = (part: string, name: string, label: string, wears: string) => ({ ...platformPart(part, name, wears), id: `abstract-line-${part}`, label })
/** The further parts of the line, in the order of their files. */
const LINE_PARTS = [
  linePart('admission', 'Admission', 'Admission', 'triage-agent'),
  linePart('hydration', 'Briefing', 'Briefing', 'code-step'),
  linePart('reply-in-place', 'Reply in place', 'Reply', 'post-message'),
  linePart('change-evidence', 'Change evidence', 'Change evidence', 'audit-log'),
  linePart('mid-run-stop', 'Stop and ask', 'Stop and ask', 'ask-person'),
  linePart('standards-checkpoint', 'Rules checkpoint', 'Rules checkpoint', 'evaluator'),
  linePart('risk-router', 'Risk triage', 'Risk triage', 'risk-router'),
]
const capability = (part: string, name: string, label: string, wears: string) => ({ id: `abstract-${part}`, name, label, kind: 'hexagon', fill: SKY, wears })
/** The tools that a factory delivers and tests with, then the services that keep and move data, then those that run code and serve models, then those of network, trust and operations, in the order of their files. */
const CAPABILITIES = [
  capability('source-control', 'Code host', 'Code host', 'source-control'),
  capability('ci-build', 'CI service', 'CI service', 'ci-pipeline'),
  capability('artifact-registry', 'Package registry', 'Package registry', 'artifact-registry'),
  capability('iac-provisioning', 'Infrastructure as code', 'Infra as code', 'deploy'),
  capability('preview-envs', 'Disposable environment', 'Disposable environment', 'preview-environment'),
  capability('feature-flags-delivery', 'Feature flag service', 'Feature flag service', 'feature-flag'),
  capability('deploy-orchestration', 'Deploy tool', 'Deploy tool', 'deploy'),
  capability('schema-migration', 'Schema migration', 'Schema migration', 'deploy'),
  capability('code-transformation', 'Bulk code change', 'Bulk code change', 'code-step'),
  capability('app-distribution', 'App distribution', 'App distribution', 'cd-pipeline'),
  capability('api-contracts', 'API contracts', 'API contracts', 'artifact-registry'),
  capability('docs-publishing', 'Docs portal', 'Docs portal', 'deploy'),
  capability('code-review', 'Review automation', 'Review automation', 'reviewer-agent'),
  capability('test-execution', 'System testing', 'System testing', 'e2e-tests'),
  capability('object-store', 'Object store', 'Object store', 'storage'),
  capability('kv-cache', 'Cache service', 'Cache service', 'cache'),
  capability('document-nosql', 'NoSQL database', 'NoSQL database', 'database'),
  capability('search-vector', 'Retrieval index', 'Retrieval index', 'rag-db'),
  capability('analytical-database', 'Analytical database', 'Analytical database', 'database'),
  capability('data-pipelines', 'Data pipeline', 'Data pipeline', 'service'),
  capability('realtime-sync', 'Realtime sync', 'Realtime sync', 'gateway'),
  capability('backup-recovery', 'Backup and restore', 'Backup and restore', 'storage'),
  capability('data-catalog-quality', 'Data inventory', 'Data inventory', 'context-graph'),
  capability('file-volume', 'File volume', 'File volume', 'storage'),
  capability('compute', 'App hosting', 'App hosting', 'service'),
  capability('sandbox-service', 'Sandbox service', 'Sandbox service', 'computer'),
  capability('browser-sandbox', 'Browsing sandbox', 'Browsing sandbox', 'mcp-server'),
  capability('jobs-and-workflows', 'Jobs and workflows', 'Jobs and workflows', 'code-step'),
  capability('media-processing', 'Media conversion', 'Media conversion', 'service'),
  capability('gpu-capacity', 'GPU capacity', 'GPU capacity', 'computer'),
  capability('dev-environments', 'Coding environment', 'Coding environment', 'dev-environment'),
  capability('model-service', 'Model service', 'Model service', 'llm-inference'),
  capability('model-gateway', 'Model gateway', 'Model gateway', 'llm-gateway'),
  capability('agent-memory', 'Agent memory', 'Agent memory', 'long-term-memory'),
  capability('agent-evaluation', 'Agent evaluation', 'Agent evaluation', 'evals'),
  capability('code-writing-agent', 'Code-writing agent', 'Code-writing agent', 'terminal-agent'),
  capability('agent-framework', 'Agent framework', 'Agent framework', 'cloud-session'),
  capability('company-knowledge', 'Company knowledge', 'Company knowledge', 'context-graph'),
  capability('web-search', 'Web search', 'Web search', 'mcp-server'),
  capability('document-parsing', 'Document parsing', 'Document parsing', 'llm-inference'),
  capability('messaging', 'Message broker', 'Message broker', 'queue'),
  capability('api-ingress', 'API gateway service', 'API gateway service', 'gateway'),
  capability('cdn-and-dns', 'CDN and DNS', 'CDN and DNS', 'gateway'),
  capability('outbound-comms', 'Customer notifications', 'Customer notifications', 'email'),
  capability('tool-connectivity', 'Tool connection', 'Tool connection', 'tool-gateway'),
  capability('private-networking', 'Private networking', 'Private networking', 'egress-gateway'),
  capability('auth-identity', 'Customer sign-in', 'Customer sign-in', 'access-policy'),
  capability('workload-agent-identity', 'Workload identity', 'Workload identity', 'credential-vault'),
  capability('secrets-config', 'Secrets service', 'Secrets service', 'credential-vault'),
  capability('policy-as-code', 'Policy as code', 'Policy as code', 'access-policy'),
  capability('app-authorization', 'User permissions', 'User permissions', 'access-policy'),
  capability('ai-guardrails', 'Agent guardrails', 'Agent guardrails', 'guardrail'),
  capability('security-scanning', 'Vulnerability scanning', 'Vulnerability scanning', 'security-scan'),
  capability('supply-chain-attestation', 'Build provenance', 'Build provenance', 'package'),
  capability('workforce-identity', 'Employee sign-in', 'Employee sign-in', 'access-policy'),
  capability('encryption-key-service', 'Encryption key service', 'Encryption key service', 'credential-vault'),
  capability('audit-evidence', 'Audit evidence', 'Audit evidence', 'audit-log'),
  capability('sensitive-data', 'Sensitive data masking', 'Sensitive data masking', 'guardrail'),
  capability('runtime-security', 'Intrusion detection', 'Intrusion detection', 'security-scan'),
  capability('observability', 'Monitoring service', 'Monitoring service', 'monitoring'),
  capability('cost-finops', 'Spend tracking', 'Spend tracking', 'budget'),
  capability('human-channels', 'Approval channels', 'Approval channels', 'inbox'),
  capability('work-tracking', 'Work tracker', 'Work tracker', 'task-board'),
  capability('payments-billing', 'Payments and billing', 'Payments and billing', 'external'),
  capability('spec-store', 'Spec store', 'Spec store', 'spec'),
  capability('software-catalog', 'Service inventory', 'Service inventory', 'context-graph'),
  capability('incident-response', 'Incident management', 'Incident management', 'on-call'),
  capability('product-analytics', 'Product analytics', 'Product analytics', 'monitoring'),
  capability('agent-payments', 'Agent payments', 'Agent payments', 'external'),
  capability('support-desk', 'Support desk', 'Support desk', 'conversation'),
]
const promise = (part: string, name: string, wears: string) => ({ id: `abstract-${part}`, name, label: name, kind: 'roundedBox', fill: VIOLET, wears })
/** What a product promises, in the order of their files. */
const PROMISES = [
  promise('recoverable-database', 'Recoverable database', 'database'),
  promise('low-latency-read-model', 'Fast read copy', 'cache'),
  promise('retrieval-corpus', 'Searchable documents', 'rag-db'),
  promise('analytics-sink', 'Reporting data', 'database'),
  promise('stateful-worker', 'Stateful worker', 'service'),
  promise('saga-transaction', 'Saga transaction', 'code-step'),
  promise('event-backbone', 'Event backbone', 'queue'),
  promise('slo-guarded-endpoint', 'Reliable endpoint', 'service'),
  promise('guarded-entry-point', 'Guarded entry point', 'gateway'),
  promise('client-release-train', 'Staged app rollout', 'cd-pipeline'),
  promise('signed-in-session', 'User session', 'access-policy'),
  promise('tenant-cell', 'Tenant isolation', 'service'),
  promise('personal-data-request', 'Personal data request', 'service'),
  promise('metered-api', 'Metered API', 'gateway'),
  promise('upload-pipeline', 'Upload pipeline', 'service'),
  promise('plan-entitlement', 'Customer entitlements', 'access-policy'),
  promise('in-product-assistant', 'In-product assistant', 'always-on-agent'),
  promise('customer-webhooks', 'Customer webhooks', 'queue'),
  promise('operator-console', 'Admin panel', 'app'),
  promise('tuned-model-release', 'Fine-tuned model', 'inference-endpoint'),
  promise('interface-contract', 'Stable API', 'contract-tests'),
  promise('standby-binding', 'Fallback provider', 'gateway'),
  promise('human-approval-gate', 'Human approval', 'approval-gate'),
  promise('cost-capped-inference', 'Budgeted model calls', 'llm-gateway'),
  promise('budget-envelope', 'Hard spending limit', 'budget'),
  promise('scoped-credential-lease', 'Short-lived credential', 'credential-vault'),
  promise('tool-access', 'Tool access', 'tool-gateway'),
]
/** How a team and its agents work, in the order of their files. */
const TEAMWORK = [
  promise('agent-workspace', 'Task workspace', 'dev-environment'),
  promise('leased-worker', 'Supervised worker', 'computer'),
  promise('eval-gated-model-slot', 'Eval-gated model', 'llm-inference'),
  promise('promotion-pipeline', 'Promotion pipeline', 'cd-pipeline'),
  promise('guarded-rollout', 'Gradual rollout', 'feature-flag'),
  promise('reversible-cutover', 'Reversible cutover', 'deploy'),
  promise('shared-memory', 'Team memory', 'long-term-memory'),
  promise('decision-ledger', 'Decision log', 'audit-log'),
  promise('drift-sentinel', 'Drift detection', 'monitor'),
  promise('incident-loop', 'Live fault handling', 'always-on-agent'),
  promise('agent-roster', 'Agent roster', 'skill-registry'),
  promise('untrusted-input-screen', 'Untrusted-input filter', 'guardrail'),
  promise('emergency-stop', 'Emergency stop', 'kill-switch'),
  promise('run-record', 'Run log', 'audit-log'),
  promise('dependency-twin', 'Mock service', 'service-twin'),
  promise('masked-data-copy', 'Masked data copy', 'database'),
  promise('staffed-role', 'Staffed role', 'human-in-the-loop'),
  promise('agent-pack', 'Agent preset', 'plugin'),
  promise('target-onboarding', 'Repository onboarding', 'access-policy'),
  promise('run-console', 'Factory control room', 'agent-console'),
  promise('standing-agent', 'Persistent agent', 'always-on-agent'),
  promise('agent-team', 'Agent team', 'swarm'),
  promise('cited-web-research', 'Cited web research', 'egress-gateway'),
  promise('release-dossier', 'Release record', 'audit-log'),
  promise('provider-watch', 'Provider watch', 'monitor'),
  promise('landing-zone', 'Landing zone', 'access-policy'),
]
const SHAPES = [
  { id: 'abstract-definition', name: 'Factory definition', label: 'Definition', kind: 'note', fill: YELLOW, wears: 'spec' },
  { id: 'abstract-slot', name: 'Slot', label: 'Slot', kind: 'hexagon', fill: SMOKE, wears: 'external' },
  station('intake', 'trigger'),
  station('specify', 'agent-step'),
  station('build', 'agent-step'),
  station('verify', 'evaluator'),
  station('accept', 'approval-gate'),
  station('release', 'cd-pipeline'),
  station('learn', 'self-learning-loop'),
  gate('spec', 'Spec gate', 'Spec gate'),
  gate('merge', 'Merge gate', 'Merge gate'),
  gate('deploy', 'Deploy gate', 'Deploy gate'),
  gate('binding-change', 'Binding-change gate', 'Binding gate'),
  gate('production-action', 'Production action gate', 'Ops gate'),
  ...FORMS,
  ...PLATFORM_PARTS,
  ...CHECKS,
  ...LESSONS,
  ...OTHERS,
  ...LATER_FORMS,
  ...RELEASES,
  ...LINE_PARTS,
  ...CAPABILITIES,
  ...PROMISES,
  ...TEAMWORK,
]
const IDS: readonly string[] = SHAPES.map((shape) => shape.id)
const concept = (id: string): ConceptSpec => conceptById(id)!
/** Twenty makers and products that a factory is often built with: the pack names none of them. */
const VENDORS = ['github', 'gitlab', 'bitbucket', 'jira', 'trello', 'zendesk', 'jenkins', 'circleci', 'vercel', 'netlify', 'cloudflare', 'aws', 'azure', 'google', 'kubernetes', 'docker', 'datadog', 'sentry', 'pagerduty', 'terraform']
const SIGNS = signs as Record<string, { glyph: string }>

/** Which of the twenty the texts name, each as a word of its own. */
function vendorsIn(...texts: string[]): string[] {
  const said = texts.join(' ').toLowerCase().split(/[^a-z0-9]+/)
  return VENDORS.filter((vendor) => said.includes(vendor))
}

describe('the shapes of the pack "Abstract bindings"', () => {
  it('are the files of the pack, in the order of a factory\'s line: the card and the slot, the stations from intake to learn, the gates, the forms of intake, the parts of a platform, the forms of verify, the forms of learn, the parts that belong to no one station, the later forms of intake, the forms of release, the further parts of the line, the tools of delivery and of testing, the services of stored and moving data, those of running code and of models, those of network, trust and operations, what a product promises, then how a team and its agents work', () => {
    const pack = SHIPPED_PACKS.find((taken) => taken.id === 'abstract')
    expect(pack?.name).toBe('Abstract bindings')
    expect(pack?.about).toBe('The parts of a software factory with no product named: stations, gates and slots to bind to products later.')
    expect(pack?.shapes.map((shape) => shape.id).sort()).toEqual([...IDS].sort())
    expect(CONCEPTS.filter((spec) => spec.id.startsWith('abstract-')).map((spec) => spec.id)).toEqual(IDS)
  })

  it('stand at the end of Architecture, before the shapes of the packs that came after the pack "Cloud", each under its name and its label, with the outline and the colour of its kind', () => {
    for (const { id, name, label, kind, fill } of SHAPES) {
      expect(concept(id), id).toMatchObject({ name, label, group: 'Architecture', kind, style: { fill } })
    }
    const cameAfterCloud = ofAPackAfter('cloud')
    expect(CONCEPTS.filter((spec) => spec.group === 'Architecture' && !cameAfterCloud(spec.id)).map((spec) => spec.id).slice(-IDS.length)).toEqual(IDS)
  })

  it('name none of twenty makers and products in a name, a label, a hint or the words they are found by', () => {
    expect(new Set(VENDORS).size).toBe(20)
    for (const id of IDS) {
      const { name, label, hint, words } = concept(id)
      expect(vendorsIn(name, label, hint, words ?? ''), id).toEqual([])
    }
  })

  it('begin the words they are found by with the name of the pack, and keep to the room of a row of the Library', () => {
    for (const id of IDS) {
      const { name, hint, words } = concept(id)
      expect(words?.split(' ').slice(0, 2), id).toEqual(['abstract', 'bindings'])
      expect([name.length <= 40, hint.length <= 120, `${name} ${hint}`.length <= 117, (words ?? '').length <= 120], id).toEqual([true, true, true, true])
    }
  })

  it('says what it is, when to use it and how its shapes go together, and names none of the twenty in the three', () => {
    const pack = SHIPPED_PACKS.find((taken) => taken.id === 'abstract')
    const texts = [pack?.about, pack?.use, pack?.together].map((text) => text ?? '')
    expect(texts.filter((text) => text === '')).toEqual([])
    expect(vendorsIn(...texts)).toEqual([])
  })

  it('say in their files neither how they run nor what they are like, and name no sign and no plain outline', () => {
    const files = shippedPacks().find((pack) => pack.id === 'abstract')?.shapes ?? []
    expect(files.map((file) => file.id).sort()).toEqual([...IDS].sort())
    for (const file of files) {
      const said = Object.keys(JSON.parse(file.text) as Record<string, unknown>)
      expect(said.filter((key) => ['like', 'run', 'glyph', 'plain'].includes(key)), file.id).toEqual([])
    }
  })
})

describe('how an abstract binding is drawn', () => {
  const others = shapeThemes().map((set) => set.id).filter((set) => set !== 'classic' && set !== 'tiles')

  it('is a tile of its own in Icon tiles, in its own colour, and no two of the pack are alike', () => {
    for (const { id, fill } of SHAPES) {
      expect(conceptLook(concept(id), 'tiles'), id).toMatchObject({ kind: 'art', art: `tiles/${id}` })
      expect(packArtwork(`tiles/${id}`)?.bodyFill, id).toBe(fill)
    }
    expect(new Set(IDS.map((id) => JSON.stringify(packArtwork(`tiles/${id}`)))).size).toBe(IDS.length)
  })

  it('is the tile that the app\'s own tile maker draws with the sign of its row in the table of signs', () => {
    for (const id of IDS) {
      const made = fallbackTile({ ...concept(id), glyph: SIGNS[id].glyph })
      expect(packArtwork(`tiles/${id}`), id).toEqual(parseArtwork(made as string).artwork)
    }
  })

  it.each([
    ['abstract-slot', 'scan', 'the four corners of an empty frame'],
    ['abstract-station-accept', 'merge', 'two lines joining into one'],
    ['abstract-gate-production-action', 'wrench', 'a wrench'],
  ])('%s wears the sign "%s": %s', (id, sign) => {
    expect(SIGNS[id]?.glyph).toBe(sign)
  })

  it('wears, in each of the other sets, that set\'s picture of the built-in shape it is most like', () => {
    expect(others).toHaveLength(7)
    for (const { id, wears } of SHAPES) {
      expect(wearsPictureOf(id), id).toBe(wears)
      for (const set of others) {
        expect(conceptLook(concept(id), set).art, `${id} in ${set}`).toBe(`${set}/${id}`)
        expect(packArtwork(`${set}/${id}`), `${id} in ${set}`).toEqual(packArtwork(`${set}/${wears}`))
      }
    }
  })

  it('is its outline in its colour in Classic shapes', () => {
    for (const { id, kind, fill } of SHAPES) {
      const look = conceptLook(concept(id), 'classic')
      expect({ kind: look.kind, art: look.art, fill: look.style.fill }, id).toEqual({ kind, art: undefined, fill })
    }
  })

  it('has a sign that no other shape of the pack has, and no other shape of Architecture or of Flow; a capability or a promise may wear the sign of one service of a cloud maker', () => {
    const mine = IDS.map((id) => SIGNS[id]?.glyph)
    expect(mine.filter((sign) => typeof sign !== 'string')).toEqual([])
    expect(new Set(mine).size).toBe(IDS.length)
    const mayShare = new Set([...CAPABILITIES, ...PROMISES, ...TEAMWORK].map((shape) => SIGNS[shape.id]?.glyph))
    const services = new Set(cloudMakers().flatMap((maker) => maker.shapes.map((shape) => shape.id)))
    const neighbours = CONCEPTS.filter((spec) => (spec.group === 'Architecture' || spec.group === 'Flow') && !IDS.includes(spec.id))
    const alike = neighbours.filter((spec) => mine.includes(SIGNS[spec.id]?.glyph))
    expect(alike.filter((spec) => !(services.has(spec.id) && mayShare.has(SIGNS[spec.id].glyph))).map((spec) => spec.id)).toEqual([])
  })
})

describe('finding the abstract bindings', () => {
  const entries = libraryEntries()
  const leads = (typed: string): string | undefined => {
    const found = searchLibrary(entries, typed)
    return found.entries[found.best]?.id
  }

  it.each(['abstract', 'abstract bindings'])('"%s" lists every shape of the pack in the Library, the card first', (typed) => {
    expect(searchLibrary(entries, typed).entries.map((entry) => entry.id)).toEqual(IDS)
    expect(leads(typed)).toBe('abstract-definition')
  })

  it('"abstract" lists every shape of the pack to an agent that asks the catalogue', () => {
    expect(findConcepts('abstract').map((found) => found.id)).toEqual(IDS)
  })

  it.each([
    ['intake', 'abstract-station-intake'],
    ['specify', 'abstract-station-specify'],
    ['verify', 'abstract-station-verify'],
    ['learn', 'abstract-station-learn'],
    ['definition', 'abstract-definition'],
    ['slot', 'abstract-slot'],
    ['binding gate', 'abstract-gate-binding-change'],
    ['ops gate', 'abstract-gate-production-action'],
  ])('"%s", the whole name or the whole label of a shape of the pack, leads to it in the Library', (typed, id) => {
    expect(leads(typed)).toBe(id)
  })

  it('the whole name of each shape after the gates leads to it in the Library', () => {
    const named = [...FORMS, ...PLATFORM_PARTS, ...CHECKS, ...LESSONS, ...OTHERS, ...LATER_FORMS, ...RELEASES, ...LINE_PARTS, ...CAPABILITIES, ...PROMISES, ...TEAMWORK]
    expect(named.map((shape) => leads(shape.name.toLowerCase()))).toEqual(named.map((shape) => shape.id))
  })

  it('the whole label of each part of a platform and of each shape after them leads to it in the Library', () => {
    const labelled = [...PLATFORM_PARTS, ...CHECKS, ...LESSONS, ...OTHERS, ...LATER_FORMS, ...RELEASES, ...LINE_PARTS, ...CAPABILITIES, ...PROMISES, ...TEAMWORK]
    expect(labelled.map((shape) => leads(shape.label.toLowerCase()))).toEqual(labelled.map((shape) => shape.id))
  })

  it.each([
    ['build', 'build'],
    ['release', 'release'],
    ['accept', 'acceptance-tests'],
    ['spec', 'spec'],
    ['merge', 'merge-queue'],
    ['deploy', 'deploy'],
    ['gate', 'llm-gateway'],
    ['approval', 'approval-gate'],
    ['queue', 'queue'],
    ['triage', 'triage-agent'],
    ['review', 'reviewer-agent'],
    ['plan', 'planning'],
    ['rollback', 'rollback'],
    ['environments', 'cd-pipeline'],
    ['metrics', 'monitoring'],
    ['capability', 'mcp-server'],
    ['issue', 'production-issue'],
    ['develop', 'developer'],
    ['ci', 'ci-fixer-agent'],
    ['launch', 'release'],
    ['approve', 'reviewer'],
    ['ops', 'on-call'],
  ])('"%s" still leads to the shape it led to before the pack came', (typed, id) => {
    expect(leads(typed)).toBe(id)
  })

  it.each([
    ['workspace', 'abstract-agent-workspace'],
    ['migration', 'abstract-schema-migration'],
    ['payments', 'abstract-payments-billing'],
  ])('"%s", a whole word of the name of a shape of the pack that the older shapes only say of themselves, leads to it in the Library', (typed, id) => {
    expect(leads(typed)).toBe(id)
  })

  it.each([
    ['header', 'abstract-definition'],
    ['refine', 'abstract-station-specify'],
    ['retro', 'abstract-station-learn'],
  ])('"%s", a word that people type for a shape of the pack and that found nothing before, leads to it in the Library', (typed, id) => {
    expect(leads(typed)).toBe(id)
  })

  it('"approve" lists the three gates where a person approves, and not the station where the change lands', () => {
    const listed = searchLibrary(entries, 'approve').entries.map((entry) => entry.id)
    expect(listed.filter((id) => IDS.includes(id))).toEqual(['abstract-gate-spec', 'abstract-gate-merge', 'abstract-gate-deploy'])
  })

  it.each([
    ['abstract-definition', 'environments'],
    ['abstract-slot', 'open'],
    ['abstract-station-intake', 'alarm webhook schedule'],
    ['abstract-station-specify', 'story design'],
    ['abstract-station-build', 'agent session'],
    ['abstract-station-verify', 'check review'],
    ['abstract-station-accept', 'approve review protection'],
    ['abstract-station-release', 'rollback flag'],
    ['abstract-station-learn', 'memory metrics'],
    ['abstract-gate-spec', 'product owner'],
    ['abstract-gate-merge', 'request owner'],
    ['abstract-gate-deploy', 'change'],
    ['abstract-gate-binding-change', 'lock migration'],
    ['abstract-gate-production-action', 'scale'],
  ])('%s has none of "%s" among its search words: people type them for something else', (id, typedForOthers) => {
    const words = concept(id).words?.split(' ') ?? []
    expect(words.slice(0, 2)).toEqual(['abstract', 'bindings'])
    expect(words.filter((word) => typedForOthers.split(' ').includes(word))).toEqual([])
  })
})

describe('the guide of a drawing from a file', () => {
  it('names no shape of the pack and is as long as it was: it lists the ids of five families, and the pack stands in Architecture', () => {
    const lines = guide()
    expect(lines.filter((line) => line.includes('abstract-'))).toEqual([])
    expect(lines.join('').length).toBe(12511)
  })
})
