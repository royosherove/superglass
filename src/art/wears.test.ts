import { describe, expect, it } from 'vitest'
import { CONCEPTS, conceptById, conceptLook, SHIPPED_PACKS } from '../model/defaults'
import { TILE_NOT_DRAWN_YET } from '../testing/namedServices'
import { builtInFolderConcepts } from './check'
import { drawableConcepts } from './grammar'
import { CLASSIC_THEME, packArtIds, packArtwork, registerShapeTheme, shapeThemes, themeArtId } from './registry'
import { wearsPictureOf } from './wears'

/**
 * A concept that not every set has drawn yet wears, in a set that has not drawn it, the set's picture of the
 * concept it is most like, under its own id. Icon tiles has drawn the shapes of Kiro, of Strands, of the
 * abstract bindings and of the Open Factory Spec. A concept that has a sign of its own (a named service) is
 * drawn as a tile of its own in every set and wears a picture in none: its row keeps it out of the files that
 * every set's folder holds.
 */

const picture = (fill: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect x="8" y="8" width="80" height="80" fill="${fill}" data-role="body"/></svg>`

const WEARERS = CONCEPTS.filter((concept) => wearsPictureOf(concept.id) !== undefined)
const wears = (id: string, worn: string | undefined): string => `${id} wears ${worn}`

/** What the files of the shapes say: each shape whose own file says what it is like and names a glyph, with that word. */
const SAID_BY_FILES = new Map(SHIPPED_PACKS.flatMap((pack) => pack.shapes.flatMap((shape) => (shape.like === undefined || shape.glyph === undefined ? [] : [[shape.id, shape.like] as const]))))
const SETS = shapeThemes().filter((theme) => theme.id !== CLASSIC_THEME)

// A set that has drawn the picture one of them wears, and nothing else.
registerShapeTheme({ id: 'wears-few', name: 'Few', description: '' }, { 'kiro-web': picture('#112233') })

describe('a concept that not every set has drawn yet', () => {
  it('is one of the list by name, or a shape after them whose own file says what it is like and names a glyph; each a concept a set can draw that wears the picture of one a set has drawn', () => {
    // The list is closed: it holds the shapes that it names. Where the file of one of them says what the shape is like and names a glyph, the line is what the file says.
    const LIST = [
      'openclaw wears always-on-agent',
      'nemoclaw wears always-on-agent',
      'nanoclaw wears always-on-agent',
      'hermes-agent wears always-on-agent',
      'instinct wears always-on-agent',
      'claude-duet wears always-on-agent',
      'grok-bot wears always-on-agent',
      'meta-muse wears always-on-agent',
      'openai-dots wears always-on-agent',
      'kiro-mobile wears kiro-web',
      'kiro-crew wears kiro-ide',
      'kiro-vscode wears vscode-copilot',
      'kiro-acp wears ide',
      'kiro-headless wears kiro-cli',
      'strands-factory wears cloud-session',
      'strands-harness wears terminal-agent',
      'strands-harness-sdk wears terminal-agent',
      'ollama wears inference-endpoint',
      'strands-decider wears decision-model',
      'strands-stash wears file-context',
      'notion wears spec',
      'strands-labs wears plugin',
      'strands-shell wears mcp-server',
      'github-issues wears task-board',
      'jira wears task-board',
      'linear wears task-board',
      'octopus-deploy wears deploy',
      'datadog wears monitoring',
      'strands-evals wears evals',
      'e2b wears computer',
      'docker-sandboxes wears computer',
      'linked-diagram wears spec',
      'gauge wears monitoring',
      'metric wears monitoring',
      'counter wears monitoring',
      'rate wears monitoring',
      'threshold wears monitoring',
      'open-factory-configuration wears file-context',
      'open-factory-stage wears agent-step',
      'open-factory-gate wears ask-person',
      'open-factory-start wears new-ticket',
      'open-factory-end wears result',
      'open-factory-foreman wears orchestrator',
      'open-factory-worker wears custom-agent',
      'open-factory-automation wears trigger',
      'open-factory-webhook wears webhook',
      'open-factory-runner wears computer',
      'open-factory-scorer wears evaluator',
      'open-factory-benchmark wears evals',
      'abstract-definition wears spec',
      'abstract-slot wears external',
      'abstract-station-intake wears trigger',
      'abstract-station-specify wears agent-step',
      'abstract-station-build wears agent-step',
      'abstract-station-verify wears evaluator',
      'abstract-station-accept wears approval-gate',
      'abstract-station-release wears cd-pipeline',
      'abstract-station-learn wears self-learning-loop',
      'abstract-gate-spec wears approval-gate',
      'abstract-gate-merge wears approval-gate',
      'abstract-gate-deploy wears approval-gate',
      'abstract-gate-binding-change wears approval-gate',
      'abstract-gate-production-action wears approval-gate',
      'abstract-intake-issue-tracker wears new-ticket',
      'abstract-intake-production-signal wears alarm',
      'abstract-intake-customer-voice wears customer-need',
      'abstract-intake-product-owner wears chat-message',
      'abstract-intake-test-finding wears failed-build',
      'abstract-intake-schedule wears schedule',
      'abstract-intake-review-comment wears pr-event',
      'abstract-intake-dependency-feed wears webhook',
      'abstract-intake-agent-handoff wears agent-handoff',
      'abstract-platform-orchestration wears code-step',
      'abstract-platform-context-memory wears long-term-memory',
      'abstract-platform-isolated-runtime wears computer',
      'abstract-platform-models-tools-identity wears llm-gateway',
      'abstract-platform-observability-cost wears monitoring',
      'abstract-intake-direct-request wears api-call',
      'abstract-intake-outside-change wears code-push',
      'abstract-release-service-rollout wears deploy',
      'abstract-release-schema-change wears deploy',
      'abstract-release-client-build wears cd-pipeline',
      'abstract-release-package-publish wears package',
      'abstract-release-docs-publish wears deploy',
      'abstract-release-infrastructure-apply wears deploy',
      'abstract-line-admission wears triage-agent',
      'abstract-line-hydration wears code-step',
      'abstract-line-reply-in-place wears post-message',
      'abstract-line-change-evidence wears audit-log',
      'abstract-line-mid-run-stop wears ask-person',
      'abstract-line-standards-checkpoint wears evaluator',
      'abstract-line-risk-router wears risk-router',
      'cloudflare-workers wears function',
      'cloudflare-pages wears service',
      'cloudflare-r2 wears storage',
      'cloudflare-d1 wears database',
      'cloudflare-kv wears database',
      'cloudflare-durable-objects wears service',
      'cloudflare-queues wears queue',
      'cloudflare-dns wears gateway',
      'cloudflare-cdn wears gateway',
      'cloudflare-load-balancing wears gateway',
      'cloudflare-waf wears egress-gateway',
      'cloudflare-tunnel wears service',
      'cloudflare-containers wears service',
      'cloudflare-agents wears service',
      'cloudflare-vectorize wears database',
      'cloudflare-hyperdrive wears service',
      'cloudflare-images wears service',
      'cloudflare-stream wears service',
      'cloudflare-access wears gateway',
      'cloudflare-gateway wears egress-gateway',
      'cloudflare-ddos-protection wears egress-gateway',
      'cloudflare-argo-smart-routing wears gateway',
      'cloudflare-wan wears service',
      'cloudflare-network-interconnect wears service',
      'cloudflare-registrar wears gateway',
      'cloudflare-spectrum wears gateway',
      'cloudflare-bot-management wears egress-gateway',
      'cloudflare-api-shield wears egress-gateway',
      'cloudflare-turnstile wears egress-gateway',
      'cloudflare-ssl-tls wears credential-vault',
      'cloudflare-magic-transit wears service',
      'cloudflare-network-firewall wears egress-gateway',
      'cloudflare-workflows wears code-step',
      'cloudflare-workers-ai wears bedrock',
      'cloudflare-ai-gateway wears llm-gateway',
      'cloudflare-client-side-security wears egress-gateway',
      'cloudflare-warp wears service',
      'cloudflare-browser-isolation wears egress-gateway',
      'cloudflare-email-security wears egress-gateway',
      'azure-app-service wears service',
      'azure-functions wears function',
      'azure-kubernetes-service wears service',
      'azure-container-apps wears service',
      'azure-blob-storage wears storage',
      'azure-sql-database wears database',
      'azure-cosmos-db wears database',
      'azure-service-bus wears queue',
      'azure-front-door wears gateway',
      'azure-load-balancer wears gateway',
      'azure-api-management wears gateway',
      'azure-key-vault wears credential-vault',
      'gcp-cloud-run wears service',
      'gcp-cloud-run-functions wears function',
      'gcp-kubernetes-engine wears service',
      'gcp-compute-engine wears computer',
      'gcp-cloud-storage wears storage',
      'gcp-cloud-sql wears database',
      'gcp-firestore wears database',
      'gcp-bigquery wears database',
      'gcp-pubsub wears queue',
      'gcp-cloud-load-balancing wears gateway',
      'gcp-cloud-cdn wears gateway',
      'gcp-cloud-dns wears gateway',
      'net-router wears gateway',
      'net-switch wears gateway',
      'net-firewall wears egress-gateway',
      'net-load-balancer wears gateway',
      'net-server wears computer',
      'net-access-point wears gateway',
      'net-modem wears gateway',
      'net-internet wears external',
      'programs-script wears code-step',
      'programs-system-service wears service',
      'programs-config-file wears file-context',
      'programs-data-file wears file-context',
      'programs-log-file wears audit-log',
      'programs-terminal-session wears dev-environment',
      'programs-cli-tool wears saved-command',
      'programs-process wears service',
      'programs-timer wears schedule',
      'programs-environment-variable wears secret',
      'data-catalog wears table',
      'ingestion-job wears step',
      'topic wears queue',
      'query-engine wears service',
      'data-warehouse wears database',
      'dashboard wears service',
      'notebook wears file-context',
      'clickhouse wears database',
      'databricks wears database',
      'databricks-foreign-catalog wears table',
      'azure-data-explorer wears database',
      'iceberg-table wears table',
      'delta-table wears table',
      'parquet-files wears storage',
      'mdf-recording wears storage',
      'signal-catalog wears file-context',
      'dataset wears storage',
      'edelbyte wears database',
      'azure-virtual-machines wears computer',
      'azure-virtual-machine-scale-sets wears service',
      'azure-static-web-apps wears client',
      'azure-container-instances wears computer',
      'azure-container-registry wears artifact-registry',
      'azure-batch wears automation',
      'azure-files wears storage',
      'azure-queue-storage wears queue',
      'azure-disk-storage wears storage',
      'azure-database-for-postgresql wears database',
      'azure-database-for-mysql wears database',
      'azure-managed-redis wears cache',
      'azure-event-hubs wears queue',
      'azure-event-grid wears event-message',
      'azure-logic-apps wears code-step',
      'azure-virtual-network wears service',
      'azure-application-gateway wears gateway',
      'azure-dns wears gateway',
      'azure-firewall wears egress-gateway',
      'azure-vpn-gateway wears service',
      'azure-expressroute wears service',
      'azure-private-link wears service',      'gcp-app-engine wears service',
      'gcp-batch wears automation',
      'gcp-hyperdisk wears storage',
      'gcp-filestore wears storage',
      'gcp-spanner wears database',
      'gcp-alloydb wears database',
      'gcp-bigtable wears database',
      'gcp-memorystore wears cache',
      'gcp-dataflow wears service',
      'gcp-dataproc wears service',
      'data-parts-record wears table',
      'data-parts-key wears secret',
      'data-parts-pointer wears memory-index',
      'data-parts-column wears table',
      'data-parts-index wears memory-index',
      'data-parts-schema wears spec',
      'data-parts-query wears filter',
      'data-parts-expiry wears schedule',
      'data-parts-ledger wears audit-log',
      'data-parts-change-stream wears event-stream',
      'identity-parts-role wears identity',
      'identity-parts-token wears secret',
      'identity-parts-permission wears access-policy',
      'identity-parts-group wears person',
      'azure-entra-id wears access-policy',
      'azure-managed-identities wears access-policy',
      'azure-monitor wears monitoring',
      'azure-application-insights wears traces',
      'azure-log-analytics wears monitoring',
      'azure-foundry wears bedrock',
      'azure-machine-learning wears inference-endpoint',
      'gcp-cloud-tasks wears queue',
      'gcp-cloud-scheduler wears event-message',
      'gcp-workflows wears code-step',
      'gcp-apigee wears gateway',
      'gcp-cloud-armor wears egress-gateway',
      'gcp-cloud-interconnect wears service',
      'gcp-cloud-vpn wears service',
      'gcp-secret-manager wears credential-vault',
    ]
    const listed = new Set(LIST.map((line) => line.slice(0, line.indexOf(' '))))
    expect(WEARERS.filter((concept) => listed.has(concept.id)).map((concept) => wears(concept.id, wearsPictureOf(concept.id)))).toEqual(LIST)
    expect(LIST.filter((line) => SAID_BY_FILES.has(line.slice(0, line.indexOf(' '))))).toEqual(WEARERS.filter((concept) => listed.has(concept.id) && SAID_BY_FILES.has(concept.id)).map((concept) => wears(concept.id, SAID_BY_FILES.get(concept.id))))
    for (const concept of WEARERS.filter((concept) => !listed.has(concept.id))) expect(wears(concept.id, wearsPictureOf(concept.id)), concept.id).toBe(wears(concept.id, SAID_BY_FILES.get(concept.id)))
    const inFolders = builtInFolderConcepts().map((concept) => concept.id)
    for (const concept of WEARERS) {
      expect(drawableConcepts(), concept.id).toContain(concept)
      expect(inFolders, concept.id).toContain(wearsPictureOf(concept.id))
      expect(inFolders, concept.id).not.toContain(concept.id)
    }
  })

  it('wears, where its own file says what it is like and names a glyph, what the file says', () => {
    for (const [id, like] of SAID_BY_FILES) expect(wearsPictureOf(id), id).toBe(like)
  })

  it('is no concept that a set has drawn, and nothing that is no concept', () => {
    expect(wearsPictureOf('kiro-web')).toBeUndefined()
    expect(wearsPictureOf('strands-box')).toBeUndefined()
    expect(wearsPictureOf('constructor')).toBeUndefined()
  })

  it('is drawn, in a set that has not drawn it, with that set\'s picture of the concept it is most like, under its own id; one that has a sign of its own is drawn as its own tile', () => {
    expect(SETS).toHaveLength(8)
    const drawn = new Set(packArtIds())
    for (const set of SETS) {
      for (const concept of WEARERS) {
        const id = `${set.id}/${concept.id}`
        expect(themeArtId(set.id, concept.id), id).toBe(id)
        expect(packArtwork(id), id).not.toBeNull()
        if (drawn.has(id)) continue
        const worn = packArtwork(`${set.id}/${wearsPictureOf(concept.id)}`)
        if (concept.glyph === undefined) expect(packArtwork(id), id).toEqual(worn)
        else expect(packArtwork(id), id).not.toEqual(worn)
      }
    }
  })

  it('has no picture in the classic theme, nor in a set that has not drawn the picture it wears', () => {
    expect(themeArtId(CLASSIC_THEME, 'kiro-mobile')).toBeNull()
    expect(themeArtId('wears-few', 'kiro-crew')).toBeNull()
    expect(packArtwork('wears-few/kiro-crew')).toBeNull()
  })

  it('is drawn in a set from outside that has neither drawn it nor brought a grammar with what Icon tiles shows for it, its own picture or the one it wears there, whether the set is there or not', () => {
    expect(themeArtId('x-wears-away', 'kiro-mobile')).toBe('x-wears-away/kiro-mobile')
    expect(packArtwork('x-wears-away/kiro-mobile')).toEqual(packArtwork('tiles/kiro-mobile'))
    expect(packArtwork('x-wears-away/linked-diagram')).toEqual(packArtwork('tiles/spec'))
    expect(themeArtId('x-wears-away', 'strands-box')).toBeNull()
  })

  it('has a file of its own in Icon tiles where it is a shape of Kiro, of Strands, of the abstract bindings or of the Open Factory Spec, and no other shape has', () => {
    const own = packArtIds().filter((id) => WEARERS.some((concept) => id.endsWith(`/${concept.id}`)))
    const inIconTiles = WEARERS.filter((concept) => concept.id !== 'linked-diagram' && !TILE_NOT_DRAWN_YET.includes(concept.id)).map((concept) => `tiles/${concept.id}`)
    expect(own.sort()).toEqual(inIconTiles.sort())
    for (const id of own) {
      const [set, concept] = id.split('/')
      expect(packArtwork(id), id).not.toEqual(packArtwork(`${set}/${wearsPictureOf(concept)}`))
    }
  })

  it('lands as a shape with the size and the colour of the picture it wears', () => {
    const worn = conceptLook(conceptById('kiro-web')!, 'pictograms')
    expect(conceptLook(conceptById('kiro-mobile')!, 'pictograms')).toEqual({ ...worn, art: 'pictograms/kiro-mobile' })
  })

  it('lands in Icon tiles with its own picture, in its own colour', () => {
    expect(packArtwork('tiles/kiro-mobile')?.bodyFill).toBe(conceptById('kiro-mobile')?.style?.fill)
    expect(conceptLook(conceptById('kiro-mobile')!, 'tiles')).not.toEqual({ ...conceptLook(conceptById('kiro-web')!, 'tiles'), art: 'tiles/kiro-mobile' })
  })

  it('gets its own picture the moment a set draws it', () => {
    expect(packArtwork('wears-few/kiro-mobile')?.bodyFill).toBe('#112233')
    registerShapeTheme({ id: 'wears-few', name: 'Few', description: '' }, { 'kiro-mobile': picture('#abcdef') })
    expect(packArtwork('wears-few/kiro-mobile')?.bodyFill).toBe('#abcdef')
    expect(packArtwork('wears-few/kiro-web')?.bodyFill).toBe('#112233')
    expect(packArtIds()).toContain('wears-few/kiro-mobile')
  })
})
