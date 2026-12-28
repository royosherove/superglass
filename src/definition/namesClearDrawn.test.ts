import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { checkReport } from '../api/check'
import { planLegs } from '../api/connectorCrossings'
import { FIT_MARGIN } from '../geometry/fitMargin'
import { getRoutes } from '../geometry/routing'
import { openedAs, savedAs } from '../import/definition/testing/openedAndSaved'
import { sample } from '../import/definition/testing/sample'
import { conceptById } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { SAMPLES, loadSample } from '../samples'
import { captionCrossings, captionRect } from '../samples/quality'
import type { PlanRoute } from '../samples/quality'
import { NAME_FLOOR } from '../scene/names/nameRules'
import { CARD_SHAPE, PART, formsOf, loadMap } from './map'
import type { DefinitionMap } from './map'
import { ONE_ROW } from './slotRows'
import { asKey } from './words'

const BREAK = String.fromCharCode(10)
const kept = (name: string): string => readFileSync(new URL(`./kept/${name}.definition.yaml`, import.meta.url), 'utf8')

let map: DefinitionMap
beforeAll(async () => {
  map = await loadMap()
})

const RUNTIME = 'platform.runtime'
/** What the stations of a made-up factory may use: two shapes of the platform and one of the product. */
const ALL_THREE = `${RUNTIME}, platform.models, product.orders`

interface Stage {
  readonly key: string
  readonly forms?: readonly string[]
  readonly uses?: string
}

/** A made-up factory of these stations, each what the map calls by its key and where one of them uses something, a platform and a product. */
const definitionOf = (stages: readonly Stage[]): string =>
  [
    'definition: 1',
    'factory: lamp-works',
    'name: "Lamp works"',
    'map: bindings-2026-12',
    'revision: 1',
    'line:',
    ...stages.flatMap(({ key, forms = [], uses }) => [
      `  - station: ${key}`,
      `    is: station-${key}`,
      ...(forms.length === 0 ? [] : [`    forms: { ${forms.map((form) => `${form}: {}`).join(', ')} }`]),
      ...(uses === undefined ? [] : [`    uses: [${uses}]`]),
    ]),
    ...(stages.some(({ uses }) => uses !== undefined) ? ['platform: { runtime: { is: platform-isolated-runtime }, models: { is: open-slot } }', 'product: { orders: { is: relational-db } }'] : []),
    '',
  ].join(BREAK)

/** A made-up factory: what it names, each under the block of a definition file that the map has it in, and the stations that use them. */
interface Works {
  key: string
  name: string
  blocks: Record<string, string[]>
  usedBy: Record<string, string[]>
}
const TOOL_WORKS: Works = {
  key: 'rope-works',
  name: 'Rope works',
  blocks: {
    platform: ['source-control', 'ci-build', 'artifact-registry', 'iac-provisioning', 'preview-envs', 'deploy-orchestration', 'schema-migration', 'code-transformation', 'code-review', 'test-execution'],
    product: ['feature-flags-delivery', 'app-distribution', 'api-contracts', 'docs-publishing'],
  },
  usedBy: {
    specify: ['product.api-contracts'],
    build: ['platform.source-control', 'platform.code-transformation', 'platform.ci-build'],
    verify: ['platform.preview-envs', 'platform.test-execution', 'platform.code-review'],
    release: ['platform.deploy-orchestration', 'platform.artifact-registry', 'platform.iac-provisioning', 'platform.schema-migration', 'product.feature-flags-delivery', 'product.app-distribution'],
    learn: ['product.docs-publishing'],
  },
}
const DATA_WORKS: Works = {
  key: 'salt-works',
  name: 'Salt works',
  blocks: {
    product: ['object-storage', 'kv-cache', 'document-nosql', 'search-vector', 'analytics-olap', 'data-pipelines', 'realtime-sync', 'backup-recovery', 'data-catalog-quality', 'file-storage'],
  },
  usedBy: {
    specify: ['product.data-catalog-quality'],
    build: ['product.object-storage', 'product.kv-cache', 'product.document-nosql', 'product.search-vector'],
    verify: ['product.backup-recovery'],
    release: ['product.data-pipelines', 'product.realtime-sync', 'product.file-storage'],
    learn: ['product.analytics-olap'],
  },
}
const RUN_WORKS: Works = {
  key: 'kite-works',
  name: 'Kite works',
  blocks: {
    platform: ['code-sandbox', 'browser-sandbox', 'dev-environments', 'model-gateway', 'agent-memory', 'evals-agent-tracing', 'coding-agent', 'knowledge-context'],
    product: ['compute', 'workflow-scheduling', 'media-processing', 'gpu-capacity', 'ai-inference', 'agent-framework', 'web-search', 'document-parsing'],
  },
  usedBy: {
    specify: ['platform.knowledge-context', 'product.web-search', 'product.document-parsing'],
    build: ['platform.coding-agent', 'platform.dev-environments', 'platform.code-sandbox', 'platform.model-gateway', 'product.agent-framework'],
    verify: ['platform.browser-sandbox', 'platform.evals-agent-tracing'],
    release: ['product.compute', 'product.workflow-scheduling', 'product.media-processing', 'product.gpu-capacity', 'product.ai-inference'],
    learn: ['platform.agent-memory'],
  },
}
const TRUST_WORKS: Works = {
  key: 'bell-works',
  name: 'Bell works',
  blocks: {
    platform: ['tool-connectivity', 'workload-agent-identity', 'policy-as-code', 'ai-guardrails', 'security-scanning', 'supply-chain-attestation', 'workforce-identity', 'audit-evidence', 'cost-finops', 'human-channels', 'work-tracking', 'spec-store', 'software-catalog', 'incident-response', 'agent-payments'],
    product: ['messaging', 'api-ingress', 'cdn-dns', 'outbound-comms', 'private-networking', 'auth-identity', 'secrets-config', 'app-authorization', 'key-management', 'sensitive-data', 'runtime-security', 'observability', 'payments-billing', 'product-analytics', 'support-desk'],
  },
  usedBy: {
    specify: ['platform.work-tracking', 'platform.spec-store', 'platform.software-catalog', 'product.support-desk'],
    build: ['platform.tool-connectivity', 'platform.workload-agent-identity', 'platform.ai-guardrails', 'product.secrets-config', 'product.messaging', 'product.payments-billing'],
    verify: ['platform.policy-as-code', 'platform.security-scanning', 'platform.supply-chain-attestation', 'platform.human-channels', 'product.sensitive-data', 'product.app-authorization'],
    release: ['platform.workforce-identity', 'platform.audit-evidence', 'product.api-ingress', 'product.cdn-dns', 'product.private-networking', 'product.auth-identity', 'product.key-management', 'product.outbound-comms'],
    learn: ['platform.cost-finops', 'platform.incident-response', 'platform.agent-payments', 'product.runtime-security', 'product.observability', 'product.product-analytics'],
  },
}
const PROMISE_WORKS: Works = {
  key: 'lamp-works',
  name: 'Lamp works',
  blocks: {
    platform: ['human-approval-gate', 'cost-capped-inference', 'budget-envelope', 'scoped-credential-lease', 'tool-grant'],
    product: ['recoverable-database', 'low-latency-read-model', 'retrieval-corpus', 'analytics-sink', 'stateful-worker', 'saga-workflow', 'event-backbone', 'slo-guarded-endpoint', 'edge-front-door', 'client-release-train', 'signed-in-session', 'tenant-cell', 'personal-data-request', 'metered-api', 'upload-pipeline', 'plan-entitlement', 'in-product-assistant', 'customer-webhooks', 'operator-console', 'tuned-model-release', 'interface-contract', 'standby-binding'],
  },
  usedBy: {
    specify: ['product.analytics-sink', 'product.retrieval-corpus', 'product.plan-entitlement', 'product.interface-contract'],
    build: ['platform.cost-capped-inference', 'platform.scoped-credential-lease', 'platform.tool-grant', 'product.stateful-worker', 'product.low-latency-read-model', 'product.tuned-model-release'],
    verify: ['platform.budget-envelope', 'product.tenant-cell', 'product.personal-data-request', 'product.signed-in-session', 'product.upload-pipeline'],
    release: ['platform.human-approval-gate', 'product.client-release-train', 'product.edge-front-door', 'product.standby-binding', 'product.recoverable-database', 'product.saga-workflow', 'product.customer-webhooks'],
    learn: ['product.slo-guarded-endpoint', 'product.event-backbone', 'product.metered-api', 'product.in-product-assistant', 'product.operator-console'],
  },
}
const TEAM_WORKS: Works = {
  key: 'reed-works',
  name: 'Reed works',
  blocks: {
    platform: ['agent-workspace', 'leased-worker', 'eval-gated-model-slot', 'promotion-pipeline', 'guarded-rollout', 'reversible-cutover', 'shared-memory', 'decision-ledger', 'drift-sentinel', 'incident-loop', 'agent-roster', 'untrusted-input-screen', 'emergency-stop', 'run-record', 'dependency-twin', 'masked-data-copy', 'staffed-role', 'agent-pack', 'target-onboarding', 'run-console', 'standing-agent', 'agent-team', 'web-lookup', 'release-dossier', 'provider-watch', 'landing-zone'],
  },
  usedBy: {
    specify: ['platform.agent-roster', 'platform.target-onboarding', 'platform.web-lookup', 'platform.decision-ledger', 'platform.shared-memory'],
    build: ['platform.agent-workspace', 'platform.leased-worker', 'platform.agent-pack', 'platform.agent-team', 'platform.standing-agent', 'platform.eval-gated-model-slot'],
    verify: ['platform.dependency-twin', 'platform.masked-data-copy', 'platform.untrusted-input-screen', 'platform.staffed-role'],
    release: ['platform.promotion-pipeline', 'platform.guarded-rollout', 'platform.reversible-cutover', 'platform.release-dossier', 'platform.landing-zone', 'platform.emergency-stop'],
    learn: ['platform.run-record', 'platform.run-console', 'platform.drift-sentinel', 'platform.incident-loop', 'platform.provider-watch'],
  },
}
/** A slot goes by the name of its shape in a made-up file. */
const keyOf = (is: string): string => asKey(conceptById(map.is[is].shape ?? '')?.name ?? is)
const fileOf = ({ key, name, blocks, usedBy }: Works): string =>
  [
    'definition: 1',
    `factory: ${key}`,
    `name: "${name}"`,
    'map: bindings-2026-12',
    'revision: 1',
    'line:',
    ...Object.entries(usedBy).map(([station, uses]) => `  - { station: ${station}, is: station-${station}, uses: [${uses.map((path) => path.replace(/[^.]+$/, keyOf)).join(', ')}] }`),
    ...Object.entries(blocks).flatMap(([block, named]) => [`${block}:`, ...named.map((is) => `  ${keyOf(is)}: { is: ${is} }`)]),
    '',
  ].join(BREAK)

/** The way of a connector as it is drawn, seen from above. */
const drawnWay: PlanRoute = (doc, edge) => getRoutes(doc).get(edge.id)?.samples
/** The connectors that run through a name, each with that name. */
const throughNames = (doc: ArchDocument): string[] => captionCrossings(doc, drawnWay).map(({ edge, caption }) => `${edge} through ${doc.nodes[caption].label}`)
/** The connectors that the check of a drawing finds run through a shape or through the name under it. */
const throughShapes = (doc: ArchDocument): string[] => checkReport(doc).findings.flatMap((finding) => (finding.kind === 'through' ? [finding.message] : []))

/**
 * The pairs of connectors to what is used that lie on one stretch of a line though they have neither a shape nor a
 * slot in common: on such a stretch one cannot see which of the two leads where.
 */
function onOneStretch(doc: ArchDocument): string[] {
  const uses = Object.values(doc.edges).filter((edge) => edge.factory?.role === 'uses')
  const legs = uses.map((edge) => planLegs(getRoutes(doc).get(edge.id)?.points ?? []))
  const over = (a: number, b: number, c: number, d: number): boolean => Math.min(Math.max(a, b), Math.max(c, d)) - Math.max(Math.min(a, b), Math.min(c, d)) > 1
  const meet = (a: (typeof legs)[number][number], b: (typeof legs)[number][number]): boolean => {
    const along = Math.max(Math.abs(a.az - a.bz), Math.abs(b.az - b.bz), Math.abs(a.az - b.az)) < 4 && over(a.ax, a.bx, b.ax, b.bx)
    return along || (Math.max(Math.abs(a.ax - a.bx), Math.abs(b.ax - b.bx), Math.abs(a.ax - b.ax)) < 4 && over(a.az, a.bz, b.az, b.bz))
  }
  return uses.flatMap((one, at) =>
    uses.slice(at + 1).flatMap((other, after) => {
      const apart = one.source.nodeId !== other.source.nodeId && one.target.nodeId !== other.target.nodeId
      return apart && legs[at].some((a) => legs[at + 1 + after].some((b) => meet(a, b))) ? [`${one.source.nodeId} > ${one.target.nodeId} on ${other.source.nodeId} > ${other.target.nodeId}`] : []
    }),
  )
}

/** The keys of the slots of the platform and of the product, in the order in which a file names them. */
const slotKeysOf = (text: string): string[] => [...text.matchAll(/^ {2}([a-z0-9-]+):/gm)].map(([, key]) => key)

/** The part of a window of 1280 by 720 that the whole drawing is fitted to when it opens. */
const STAGE = { width: 1280, height: 540 }
/**
 * The connectors that run through a name while the whole drawing is in the window: a name is read there at its
 * floor, so it is wider and taller on the drawing than it lies on it. The line that enters a station ends under
 * that station's own name.
 */
function throughNamesFitted(doc: ArchDocument): string[] {
  const nodes = Object.values(doc.nodes)
  const across = (axis: 'x' | 'z'): number => {
    const places = nodes.map((node) => node.position[axis])
    return Math.max(...places) - Math.min(...places) + nodes[0].size.width
  }
  const zoom = Math.min(STAGE.width / across('x'), STAGE.height / across('z')) * (1 - 2 * FIT_MARGIN)
  const names = nodes.flatMap((node) => {
    const lies = captionRect(node)
    const larger = Math.max(1, NAME_FLOOR / (node.style.fontSize * zoom))
    return lies === null ? [] : [{ node, west: node.position.x - ((lies.maxX - lies.minX) * larger) / 2, east: node.position.x + ((lies.maxX - lies.minX) * larger) / 2, north: lies.minZ, south: lies.minZ + (lies.maxZ - lies.minZ) * larger }]
  })
  return Object.values(doc.edges).flatMap((edge) =>
    names.flatMap(({ node, west, east, north, south }) => {
      const meets = planLegs(getRoutes(doc).get(edge.id)?.points ?? []).some((leg) => Math.max(leg.ax, leg.bx) > west && Math.min(leg.ax, leg.bx) < east && Math.max(leg.az, leg.bz) > north && Math.min(leg.az, leg.bz) < south)
      return meets && node.id !== edge.target.nodeId ? [`${doc.nodes[edge.source.nodeId].label} through ${node.label}`] : []
    }),
  )
}

/** The examples of the app that hold the card of a definition, each as the file that it is saved as. */
const EXAMPLES = SAMPLES.map(({ id }) => ({ id, doc: loadSample(id) })).flatMap(({ id, doc }) => (doc !== null && Object.values(doc.nodes).some((node) => node.concept === CARD_SHAPE) ? [{ id, doc }] : []))
const WITH_FORMS = ['intake', 'verify', 'release', 'learn'] as const

describe('the connectors of a drawing that is made of a definition file', () => {
  it('run through no name and no shape: the kept files, the sample of the reader and every example that holds a definition', () => {
    expect(EXAMPLES.length).toBeGreaterThan(0)
    const files = { first: kept('first'), second: kept('second'), sample: new TextDecoder().decode(sample.bytes), ...Object.fromEntries(EXAMPLES.map(({ id, doc }) => [id, savedAs(doc, map)])) }
    for (const [name, text] of Object.entries(files)) {
      const { doc } = openedAs(text, map)
      expect({ name, names: throughNames(doc), shapes: throughShapes(doc) }).toEqual({ name, names: [], shapes: [] })
    }
  })

  it.each(WITH_FORMS)('run through no name and no shape with any number of the forms of %s, alone and with a station beside it', (key) => {
    const forms = formsOf(map, `station-${key}`)
    for (let count = 1; count <= forms.length; count += 1) {
      const stage: Stage = { key, forms: forms.slice(0, count) }
      for (const stages of [[stage], [{ key: 'specify' }, stage, { key: 'build' }]]) {
        const { doc, made } = openedAs(definitionOf(stages), map)
        expect(made.forms).toBe(count)
        expect({ count, names: throughNames(doc), shapes: throughShapes(doc) }).toEqual({ count, names: [], shapes: [] })
      }
    }
  })

  it('run through no name and no shape with twelve forms, one more than the map lists for any station', () => {
    const forms = Array.from({ length: 12 }, (_, at) => `intake-made-up-${at + 1}`)
    const larger: DefinitionMap = { ...map, is: { ...map.is, 'station-intake': { ...map.is['station-intake'], forms }, ...Object.fromEntries(forms.map((form) => [form, { name: form, part: PART.form, of: 'station-intake' }])) } }
    const { doc, made } = openedAs(definitionOf([{ key: 'intake', forms }, { key: 'build' }]), larger)
    expect(made.forms).toBe(12)
    expect(throughNames(doc)).toEqual([])
    expect(throughShapes(doc)).toEqual([])
  })

  it.each([1, 2, 3, 4, 5, 6, 11])('run through no name and no shape where every station has up to %i forms and uses the platform and the product', (most) => {
    for (const uses of [RUNTIME, 'platform.models', 'product.orders', ALL_THREE]) {
      const { doc } = openedAs(definitionOf(['intake', 'build', 'verify', 'release', 'learn'].map((key) => ({ key, forms: formsOf(map, `station-${key}`).slice(0, most), uses }))), map)
      expect({ uses, names: throughNames(doc), shapes: throughShapes(doc) }).toEqual({ uses, names: [], shapes: [] })
    }
  })

  it.each([1, 2, 6])('run through no name as it is read when the whole drawing is in the window, with %i forms of release', (count) => {
    const { doc } = openedAs(definitionOf([{ key: 'intake', forms: formsOf(map, 'station-intake').slice(0, 2) }, { key: 'build' }, { key: 'release', forms: formsOf(map, 'station-release').slice(0, count) }]), map)
    expect(throughNamesFitted(doc)).toEqual([])
  })
})

describe.each([
  ['the tools of delivery and of testing', TOOL_WORKS],
  ['the services of stored and moving data', DATA_WORKS],
  ['the services that run code and serve models', RUN_WORKS],
  ['the services of network, trust and operations', TRUST_WORKS],
  ['what a product promises', PROMISE_WORKS],
  ['how a team and its agents work', TEAM_WORKS],
])('a definition file that names %s', (_said, works) => {
  const named = Object.values(works.blocks).flat()

  it('is drawn with the shape of each of them, under the name of that shape where the file calls it so, with no plain Slot, and with no connector through a name or a shape', () => {
    const { doc, made } = openedAs(fileOf(works), map)
    expect(named.map((is) => map.is[is].block)).toEqual(Object.entries(works.blocks).flatMap(([block, held]) => held.map(() => block)))
    const laid = new Map(Object.values(doc.nodes).map((node) => [node.concept, node.label]))
    expect(named.map((is) => asKey(laid.get(map.is[is].shape) ?? ''))).toEqual(named.map(keyOf))
    expect([laid.has('abstract-slot'), made.leftOut]).toEqual([false, []])
    expect({ names: throughNames(doc), shapes: throughShapes(doc) }).toEqual({ names: [], shapes: [] })
  })

  it('is drawn so that no two connectors of different stations and slots lie on one stretch', () => {
    expect(onOneStretch(openedAs(fileOf(works), map).doc)).toEqual([])
  })

  it('is written with its slots in the order of the file that was opened', () => {
    const text = fileOf(works)
    expect(slotKeysOf(savedAs(openedAs(text, map).doc, map))).toEqual(slotKeysOf(text))
  })

  it('is written again as the same file', () => {
    const text = savedAs(openedAs(fileOf(works), map).doc, map)
    expect(savedAs(openedAs(text, map).doc, map)).toBe(text)
    expect(named.filter((is) => !text.includes(`is: ${is}`))).toEqual([])
  })
})

/** A made-up factory: what each station and each slot uses, the forms of its first station, gates beside its line and standing checks. */
interface Mill {
  readonly stations: number
  readonly platform: number
  readonly product: number
  readonly uses: (from: string, at: number) => readonly string[]
  readonly forms?: readonly string[]
  readonly gates?: number
  readonly checks?: number
}
/** Keys that do not stand in the order of the alphabet, whatever their number. */
const keysOf = (word: string, count: number): string[] => Array.from({ length: count }, (_, at) => `${'qwertyuiop'[(at * 7) % 10]}-${word}-${count - at}`)
const STATIONS = ['intake', 'specify', 'build', 'verify', 'release', 'learn']
function millOf({ stations, platform, product, uses, forms = [], gates = 0, checks = 0 }: Mill): string {
  const used = (path: string, at: number): string => (uses(path, at).length > 0 ? `, uses: [${uses(path, at).join(', ')}]` : '')
  const block = (name: string, keys: readonly string[], is: string): string[] => (keys.length === 0 ? [] : [`${name}:`, ...keys.map((key, at) => `  ${key}: { is: ${is}${used(`${name}.${key}`, at)} }`)])
  return [
    'definition: 1',
    'factory: paper-mill',
    'name: "Paper mill"',
    'map: bindings-2026-12',
    'revision: 1',
    'line:',
    ...STATIONS.slice(0, stations).map((key, at) => `  - { station: ${key}, is: station-${key}${at === 0 && forms.length > 0 ? `, forms: { ${forms.map((form) => `${form}: {}`).join(', ')} }` : ''}${used(`line.${key}`, at)} }`),
    ...block('gates', keysOf('gate', gates), 'gate-merge'),
    ...block('platform', keysOf('tool', platform), 'agent-workspace'),
    ...block('product', keysOf('part', product), 'object-storage'),
    ...(checks > 0 ? ['invariants:', ...Array.from({ length: checks }, (_, at) => `  - { id: check-${at + 1}, check: made-up }`)] : []),
    '',
  ].join(BREAK)
}
/** Each station uses every fifth slot of a block, from its own place on. */
const everyFifth = (platform: number, product: number) => (from: string, at: number): string[] =>
  from.startsWith('line.') ? [...keysOf('tool', platform).map((key) => `platform.${key}`), ...keysOf('part', product).map((key) => `product.${key}`)].filter((_, nth) => nth % 5 === at || nth % 7 === at) : []

/** How wide and how high the shapes of a drawing stand, from middle to middle. */
function spreadOf(doc: ArchDocument): { readonly wide: number; readonly high: number } {
  const across = (axis: 'x' | 'z'): number => {
    const places = Object.values(doc.nodes).map((node) => node.position[axis])
    return Math.max(...places) - Math.min(...places)
  }
  return { wide: across('x'), high: across('z') }
}

describe('a definition file with more slots than fit beside its line', () => {
  it.each([7, 8, 11, 12, 13, 23, 24, 25, 40])('is written with its slots in the order of the file, with %i of the platform and as many of the product', (count) => {
    const text = millOf({ stations: 5, platform: count, product: count, uses: everyFifth(count, count) })
    const keys = slotKeysOf(text)
    expect([...keys].sort()).not.toEqual(keys)
    const { doc, made } = openedAs(text, map)
    expect(made.leftOut).toEqual([])
    expect(slotKeysOf(savedAs(doc, map))).toEqual(keys)
  })

  it.each([
    [7, 0],
    [24, 16],
    [0, 40],
    [100, 60],
  ])('is no more than three times as wide as it is high, and no higher than it is wide, with %i slots of the platform and %i of the product', (platform, product) => {
    const { wide, high } = spreadOf(openedAs(millOf({ stations: 5, platform, product, uses: everyFifth(platform, product) }), map).doc)
    expect(wide).toBeLessThanOrEqual(3 * high)
    expect(high).toBeLessThanOrEqual(wide)
  })

  it.each<[string, Mill]>([
    ['five stations, 24 slots of the platform and 16 of the product', { stations: 5, platform: 24, product: 16, uses: everyFifth(24, 16) }],
    ['forms at its first station', { stations: 5, platform: 20, product: 9, uses: everyFifth(20, 9), forms: ['intake-schedule', 'intake-issue-tracker', 'intake-review-comment', 'intake-test-finding'] }],
    ['gates beside the line that use slots', { stations: 2, platform: 20, product: 3, gates: 3, uses: (from, at) => (from.startsWith('gates.') ? [`platform.${keysOf('tool', 20)[at]}`, `platform.${keysOf('tool', 20)[19 - at]}`] : []) }],
    ['slots that use the next slot, one of another row and one of the other block', { stations: 3, platform: 20, product: 12, uses: (from, at) => (from.startsWith('platform.') && at % 4 === 0 ? [`platform.${keysOf('tool', 20)[at + 1]}`, `platform.${keysOf('tool', 20)[19 - at]}`, `product.${keysOf('part', 12)[at % 12]}`] : from.startsWith('product.') && at === 3 ? [`platform.${keysOf('tool', 20)[2]}`] : []) }],
  ])('has no connector through a name or a shape and no two of different shapes and slots on one stretch: %s', (_said, mill) => {
    const { doc, made } = openedAs(millOf(mill), map)
    expect(Object.values(doc.edges).filter((edge) => edge.factory?.role === 'uses').length).toBeGreaterThan(5)
    expect({ left: made.leftOut, names: throughNames(doc), shapes: throughShapes(doc), stretches: onOneStretch(doc) }).toEqual({ left: [], names: [], shapes: [], stretches: [] })
  })

  it('has its standing checks in rows of the same length, south of every slot', () => {
    const { doc, made } = openedAs(millOf({ stations: 5, platform: 24, product: 0, checks: 30, uses: everyFifth(24, 0) }), map)
    expect(made.checks).toBe(30)
    const placesOf = (group: string): Array<{ x: number; z: number }> => Object.values(doc.nodes).flatMap((node) => (node.id.startsWith(group) ? [node.position] : []))
    const [slots, checks] = [placesOf('platform.'), placesOf('invariants.')]
    expect(new Set(checks.map((each) => each.x)).size).toBe(new Set(slots.map((each) => each.x)).size)
    expect(Math.min(...checks.map((each) => each.z))).toBeGreaterThanOrEqual(Math.max(...slots.map((each) => each.z)) + 300)
  })

  it('begins with one slot more than the line has shapes, and than six: up to there each block stands in one row, half a step apart', () => {
    const rowsAt = (stations: number, count: number): string[] => {
      const { doc } = openedAs(millOf({ stations, platform: count, product: count, uses: everyFifth(count, count) }), map)
      return ['platform.', 'product.'].map((block) => Object.values(doc.nodes).flatMap((node) => (node.id.startsWith(block) ? [`${node.position.x},${node.position.z}`] : [])).join(' '))
    }
    const oneRow = (count: number, from: number, z: number): string => Array.from({ length: count }, (_, at) => `${from + 300 * at},${z}`).join(' ')
    expect(rowsAt(1, ONE_ROW)).toEqual([oneRow(ONE_ROW, 0, 600), oneRow(ONE_ROW, 150, 900)])
    expect(rowsAt(6, 6)).toEqual([oneRow(6, 0, 600), oneRow(6, 150, 900)])
    expect(rowsAt(6, 7)).not.toEqual([oneRow(7, 0, 600), oneRow(7, 150, 900)])
  })
})

describe('the forms of a station', () => {
  it('are saved in the order of their file, however many there are', () => {
    const forms = [...formsOf(map, 'station-intake')].reverse()
    for (let count = 1; count <= forms.length; count += 1) {
      const text = savedAs(openedAs(definitionOf([{ key: 'intake', forms: forms.slice(0, count) }, { key: 'build' }]), map).doc, map)
      expect([...text.matchAll(/intake-[a-z-]+(?=:)/g)].map(([form]) => form)).toEqual(forms.slice(0, count))
    }
  })

  it('leave the line of the stations where it is without them', () => {
    const stations = (stages: readonly Stage[]) => openedAs(definitionOf(stages), map).made.operations.flatMap((each) => (each.op === 'addShape' && /^line\.[a-z]+$/.test(each.id) ? [`${each.id} ${each.position.x},${each.position.z}`] : []))
    const keys = ['intake', 'build', 'verify', 'release', 'learn']
    expect(stations(keys.map((key) => ({ key, forms: formsOf(map, `station-${key}`) })))).toEqual(stations(keys.map((key) => ({ key }))))
  })
})
