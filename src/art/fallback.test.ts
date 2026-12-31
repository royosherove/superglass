import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { cloudMakers } from '../model/cloudMakers'
import { CONCEPTS, conceptById, conceptLook, createDocument, createNode, KINDS, SHIPPED_PACKS } from '../model/defaults'
import { applyShapeTheme } from '../model/themes'
import { CUSTOM_GLYPHS } from '../glyphs/custom'
import { MAKER_SHAPES } from '../testing/makerPacks'
import { TILE_NOT_DRAWN_YET } from '../testing/namedServices'
import { signNodes, signOf } from './grammar'
import { parseArtwork } from './parse'
import { CLASSIC_THEME, packArtIds, packArtwork, registerShapeTheme, themeArtId } from './registry'
import { fallbackTile } from './tile'

/**
 * A picture for every part (docs/design/ai-factory-spec.md, 7.1 and 7.2): which concepts have a glyph, and what
 * stands in for the picture of such a concept in a theme that has not drawn it.
 */

const picture = (fill: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect x="8" y="8" width="80" height="80" fill="${fill}" data-role="body"/></svg>`

// A theme that has drawn two concepts: one that has a glyph (an inbox) and one that has none (a database).
registerShapeTheme({ id: 'fall-few', name: 'Few', description: '' }, { inbox: picture('#112233'), database: picture('#445566') })

/** The sign of each named service that has a shape of its own: what the service does. */
const NAMED_SERVICE_GLYPHS: Record<string, string> = {
  'github-issues': 'ticket-check', jira: 'list-todo', linear: 'milestone', notion: 'notebook-pen', e2b: 'square-terminal', 'docker-sandboxes': 'shield', 'claude-platform': 'braces', ollama: 'hard-drive',
  'octopus-deploy': 'layers', datadog: 'chart-line',
}

/**
 * The sign of each service of a cloud maker that this list names: what the service does. The list is closed: it holds the sign of the shapes
 * that it names, and a shape that came after them is held by its own file (`LATER`).
 */
const MAKER_GLYPHS: Record<string, string> = {
  'cloudflare-workers': 'file-code', 'cloudflare-pages': 'app-window', 'cloudflare-r2': 'archive', 'cloudflare-d1': 'table',
  'cloudflare-kv': 'key-round', 'cloudflare-durable-objects': 'box', 'cloudflare-queues': 'layers-2', 'cloudflare-dns': 'compass',
  'cloudflare-cdn': 'globe', 'cloudflare-load-balancing': 'split', 'cloudflare-waf': 'shield', 'cloudflare-tunnel': 'cable',
  'cloudflare-containers': 'ship', 'cloudflare-agents': 'brain-cog', 'cloudflare-vectorize': 'share-2', 'cloudflare-hyperdrive': 'database-zap',
  'cloudflare-images': 'image', 'cloudflare-stream': 'play', 'cloudflare-access': 'id-card', 'cloudflare-gateway': 'scan-search',
  'cloudflare-ddos-protection': 'waves', 'cloudflare-argo-smart-routing': 'shuffle', 'cloudflare-wan': 'combine', 'cloudflare-network-interconnect': 'link',
  'cloudflare-registrar': 'store', 'cloudflare-spectrum': 'binary', 'cloudflare-bot-management': 'bug', 'cloudflare-api-shield': 'circle-check',
  'cloudflare-turnstile': 'user-round', 'cloudflare-ssl-tls': 'pen-tool', 'cloudflare-magic-transit': 'life-buoy', 'cloudflare-network-firewall': 'octagon-alert',
  'cloudflare-workflows': 'iteration-cw', 'cloudflare-workers-ai': 'microchip', 'cloudflare-ai-gateway': 'glasses',
  'cloudflare-client-side-security': 'diff', 'cloudflare-warp': 'wifi', 'cloudflare-browser-isolation': 'presentation', 'cloudflare-email-security': 'at-sign',
  'azure-app-service': 'layout-dashboard', 'azure-functions': 'message-square-code', 'azure-kubernetes-service': 'anchor', 'azure-container-apps': 'boxes',
  'azure-blob-storage': 'file', 'azure-sql-database': 'text-search', 'azure-cosmos-db': 'braces', 'azure-service-bus': 'message-square',
  'azure-front-door': 'satellite-dish', 'azure-load-balancer': 'scale', 'azure-api-management': 'sliders-horizontal', 'azure-key-vault': 'lock',
  'azure-virtual-machines': 'circuit-board', 'azure-virtual-machine-scale-sets': 'repeat-2', 'azure-static-web-apps': 'upload',
  'azure-container-instances': 'component', 'azure-container-registry': 'download', 'azure-batch': 'clock',
  'azure-files': 'plug', 'azure-queue-storage': 'hourglass', 'azure-disk-storage': 'save',
  'azure-database-for-postgresql': 'puzzle', 'azure-database-for-mysql': 'orbit',
  'azure-managed-redis': 'bookmark', 'azure-event-hubs': 'wind', 'azure-event-grid': 'bell-ring',
  'azure-logic-apps': 'workflow', 'azure-virtual-network': 'group', 'azure-application-gateway': 'panels-top-left',
  'azure-dns': 'search', 'azure-firewall': 'construction', 'azure-vpn-gateway': 'handshake',
  'azure-expressroute': 'git-commit-horizontal', 'azure-private-link': 'target',
  'azure-entra-id': 'user-check', 'azure-managed-identities': 'hand-helping', 'azure-monitor': 'thermometer', 'azure-application-insights': 'microscope',
  'azure-log-analytics': 'chart-bar', 'azure-foundry': 'brain', 'azure-machine-learning': 'test-tubes',
  'gcp-cloud-run': 'package', 'gcp-cloud-run-functions': 'code', 'gcp-kubernetes-engine': 'network', 'gcp-compute-engine': 'cpu',
  'gcp-cloud-storage': 'folder-open', 'gcp-cloud-sql': 'square-kanban', 'gcp-firestore': 'scroll-text', 'gcp-bigquery': 'sigma',
  'gcp-pubsub': 'rss', 'gcp-cloud-load-balancing': 'waypoints', 'gcp-cloud-cdn': 'truck', 'gcp-cloud-dns': 'book',
  'gcp-app-engine': 'power', 'gcp-batch': 'list-todo', 'gcp-hyperdisk': 'blocks', 'gcp-filestore': 'file-diff',
  'gcp-spanner': 'badge-check', 'gcp-alloydb': 'layers', 'gcp-bigtable': 'tag',
  'gcp-memorystore': 'repeat', 'gcp-dataflow': 'git-branch', 'gcp-dataproc': 'drill',
  'gcp-cloud-tasks': 'clipboard-check', 'gcp-cloud-scheduler': 'alarm-clock', 'gcp-workflows': 'rotate-ccw',
  'gcp-apigee': 'gavel',
  'gcp-cloud-armor': 'custom:barred-gate',
  'gcp-cloud-interconnect': 'custom:site-to-cloud',
  'gcp-cloud-vpn': 'custom:locked-line',
  'gcp-secret-manager': 'custom:keyhole-sheet',
}

/** The sign of each named always-on agent that has a shape of its own: what the product does. */
const NAMED_AGENT_GLYPHS: Record<string, string> = { openclaw: 'satellite-dish', nemoclaw: 'shield', nanoclaw: 'group', 'hermes-agent': 'sprout', instinct: 'phone', 'claude-duet': 'bell', 'grok-bot': 'id-card', 'meta-muse': 'compass', 'openai-dots': 'cloud-moon' }

/** The last column of the table of 7.1, for the forty-five parts that are not zones, and "External system" (7.2). */
const GLYPHS: Record<string, string> = {
  'domain-owner': 'user-check', 'factory-engineer': 'user-cog', swarm: 'boxes', 'reviewer-agent': 'eye',
  'triage-agent': 'list-checks', 'ci-fixer-agent': 'wrench', 'verifier-agent': 'badge-check', watchdog: 'radar',
  'agent-session': 'scroll-text', 'post-message': 'send', 'ask-person': 'hand', conversation: 'messages-square',
  inbox: 'inbox', 'review-app': 'clipboard-check', app: 'app-window', 'agent-console': 'monitor',
  'event-stream': 'rss', listener: 'ear', monitor: 'telescope', 'code-step': 'braces', 'agent-step': 'bot',
  wait: 'hourglass', batch: 'package', join: 'merge', filter: 'funnel', 'risk-router': 'split',
  'memory-index': 'bookmark', 'context-graph': 'network', folder: 'folder', 'tool-gateway': 'router',
  'skill-registry': 'library', 'task-board': 'square-kanban', 'merge-queue': 'git-merge',
  'holdout-scenarios': 'lock', 'service-twin': 'replace', computer: 'server', checkpoint: 'history',
  'local-computer': 'laptop', 'access-policy': 'shield-check', secret: 'key-round', 'credential-vault': 'landmark',
  'egress-gateway': 'external-link', 'audit-log': 'file-search', budget: 'scale', 'kill-switch': 'power',
  external: 'building-2',
  identity: 'contact',
  ...NAMED_SERVICE_GLYPHS,
  ...MAKER_GLYPHS,
  ...NAMED_AGENT_GLYPHS,
}

/** The shapes of the packs of the cloud makers as their folders hold them, each with its pack. */
const OF_MAKERS = cloudMakers().flatMap((pack) => pack.shapes.map((shape) => ({ pack: pack.id, id: shape.id })))

/** The shapes of the pack "Business apps", as its folder holds them. */
const OF_BUSINESS_APPS = (SHIPPED_PACKS.find((pack) => pack.id === 'business-apps')?.shapes ?? []).map((shape) => ({ pack: 'business-apps', id: shape.id }))

/** Those that came after `MAKER_GLYPHS` was closed: the sign of each is the glyph that its own file names. */
const LATER = [...OF_MAKERS.filter((shape) => !Object.hasOwn(MAKER_GLYPHS, shape.id)), ...OF_BUSINESS_APPS]

/** The glyph that the file of a shape names, as the file says it. */
const glyphInFile = (pack: string, id: string): unknown =>
  (JSON.parse(readFileSync(fileURLToPath(new URL(`../../builtin/${pack}/shapes/${id}.json`, import.meta.url)), 'utf8')) as { glyph?: unknown }).glyph

/** The six zones among the fifty-one parts of 7.1: the table gives them no glyph, and a zone stays a region. */
const ZONES = ['agent-runtime', 'app-container', 'durable-workflow', 'shared-filesystem', 'warm-pool', 'tenant']

const WITH_GLYPH = CONCEPTS.filter((concept) => concept.glyph !== undefined)

/** The glyphs the app is made with: the list the glyph data is generated from. */
const GLYPH_NAMES = JSON.parse(readFileSync(fileURLToPath(new URL('../glyphs/names.json', import.meta.url)), 'utf8')) as string[]

describe('the glyph of a concept', () => {
  it('is set for the forty-five new parts that are not zones and for "External system", as the specification names them, for Identity, for the named services, for the nine named agents and for the services of the cloud makers that the list names', () => {
    const later = new Set(LATER.map((shape) => shape.id))
    expect(Object.fromEntries(WITH_GLYPH.filter((concept) => !later.has(concept.id)).map((concept) => [concept.id, concept.glyph]))).toEqual(GLYPHS)
    expect(WITH_GLYPH).toHaveLength(Object.keys(GLYPHS).length + LATER.length)
    expect(Object.keys(MAKER_GLYPHS)).toEqual(MAKER_SHAPES.map((shape) => shape.id).filter((id) => !later.has(id)))
  })

  it('is, for a service of a cloud maker that came after the list and for a business app, the glyph that its own file names: the app draws that glyph', () => {
    for (const { pack, id } of LATER) {
      const named = glyphInFile(pack, id)
      expect(named, id).toBeTypeOf('string')
      expect(conceptById(id)?.glyph, id).toBe(named)
      expect(signOf(conceptById(id)!), id).toBe(named)
      expect(signNodes(signOf(conceptById(id)!)), id).not.toBeNull()
    }
  })

  it('is on every service of a cloud maker a sign that no other shape of the three packs has', () => {
    const signs = OF_MAKERS.map((shape) => conceptById(shape.id)?.glyph)
    expect(signs.filter((sign) => sign === undefined)).toEqual([])
    expect(signs.filter((sign, at) => signs.indexOf(sign) !== at)).toEqual([])
  })

  it('names a glyph of the list the app is made with, or a sign that the app draws itself', () => {
    const drawn = [...GLYPH_NAMES, ...Object.keys(CUSTOM_GLYPHS)]
    for (const concept of WITH_GLYPH) expect(drawn, `${concept.id}: ${concept.glyph}`).toContain(concept.glyph)
    // Of the shapes that the lists name, those that wear a sign which the app draws itself.
    expect(WITH_GLYPH.filter((concept) => Object.hasOwn(GLYPHS, concept.id) && !GLYPH_NAMES.includes(concept.glyph ?? '')).map((concept) => concept.id)).toEqual(['gcp-cloud-armor', 'gcp-cloud-interconnect', 'gcp-cloud-vpn', 'gcp-secret-manager'])
  })

  it('is on no zone, and on no part of the general vocabularies but "External system", the business apps and the services of a cloud maker that stand in Flow or in Architecture by the shape that each is like', () => {
    for (const id of ZONES) {
      expect(conceptById(id)?.kind, id).toBe('zone')
      expect(conceptById(id)?.glyph, id).toBeUndefined()
    }
    expect(WITH_GLYPH.filter((concept) => concept.kind === 'zone')).toEqual([])
    // The table of twins keeps the shapes of a pack together; the catalogue places a later shape at its end: the two lists are held as sets.
    expect(WITH_GLYPH.filter((concept) => concept.group === 'Flow' || concept.group === 'Architecture').map((concept) => concept.id).sort()).toEqual(['external', ...OF_BUSINESS_APPS.map((shape) => shape.id), ...MAKER_SHAPES.map((shape) => shape.id).filter((id) => ['Flow', 'Architecture'].includes(conceptById(id)?.group ?? ''))].sort())
  })

  it('has a picture among the Icon tiles, one for each: a file, or for a named service or a service of a cloud maker whose file is not drawn yet the tile that the app makes', () => {
    const files = packArtIds()
    for (const concept of WITH_GLYPH) {
      expect(files.includes(`tiles/${concept.id}`), concept.id).toBe(!TILE_NOT_DRAWN_YET.includes(concept.id))
      expect(packArtwork(`tiles/${concept.id}`), concept.id).not.toBeNull()
    }
  })
})

describe('a part its theme has not drawn', () => {
  it('is answered under the theme\'s own id with the picture of the Icon tiles, when it has a glyph', () => {
    expect(themeArtId('fall-few', 'swarm')).toBe('fall-few/swarm')
    expect(packArtwork('fall-few/swarm')).not.toBeNull()
    expect(packArtwork('fall-few/swarm')).toEqual(packArtwork('tiles/swarm'))
    for (const concept of WITH_GLYPH) {
      if (concept.id === 'inbox') continue
      expect(themeArtId('fall-few', concept.id), concept.id).toBe(`fall-few/${concept.id}`)
      expect(packArtwork(`fall-few/${concept.id}`), concept.id).toEqual(packArtwork(`tiles/${concept.id}`))
    }
  })

  it('keeps the picture its theme has drawn: nothing stands in for that', () => {
    expect(themeArtId('fall-few', 'inbox')).toBe('fall-few/inbox')
    expect(packArtwork('fall-few/inbox')?.bodyFill).toBe('#112233')
    expect(packArtwork('fall-few/inbox')).not.toEqual(packArtwork('tiles/inbox'))
  })

  it('with ONE exception: a concept that has an official picture is drawn with that, whatever its theme has drawn', () => {
    // A theme that has drawn AWS Bedrock its own way: AWS's icon is shown, and the theme's file is not listed.
    registerShapeTheme({ id: 'fall-own-bedrock', name: 'Own Bedrock', description: '' }, { bedrock: picture('#112233'), inbox: picture('#778899') })
    expect(themeArtId('fall-own-bedrock', 'bedrock')).toBe('fall-own-bedrock/bedrock')
    expect(packArtwork('fall-own-bedrock/bedrock')).toBe(packArtwork('tiles/bedrock'))
    expect(packArtwork('fall-own-bedrock/bedrock')?.bodyFill).toBe('#01a88d')
    expect(packArtIds()).not.toContain('fall-own-bedrock/bedrock')
    // Everything else it has drawn is its own, as ever.
    expect(packArtwork('fall-own-bedrock/inbox')?.bodyFill).toBe('#778899')
    expect(packArtIds()).toContain('fall-own-bedrock/inbox')
    // And in the classic theme there is no picture for it at all.
    expect(themeArtId(CLASSIC_THEME, 'bedrock')).toBeNull()
  })

  it('is as it was when it has no glyph: no picture, though the Icon tiles have one', () => {
    for (const id of ['service', 'queue', 'step', 'slack', 'orchestrator']) {
      expect(conceptById(id)?.glyph, id).toBeUndefined()
      expect(packArtwork(`tiles/${id}`), id).not.toBeNull()
      expect(themeArtId('fall-few', id), id).toBeNull()
      expect(packArtwork(`fall-few/${id}`), id).toBeNull()
    }
    // What the theme has drawn of them is there, as ever.
    expect(packArtwork('fall-few/database')?.bodyFill).toBe('#445566')
  })

  it('has nothing standing in for it in the classic theme, nor in a theme that is not there', () => {
    expect(themeArtId(CLASSIC_THEME, 'swarm')).toBeNull()
    expect(packArtwork(`${CLASSIC_THEME}/swarm`)).toBeNull()
    expect(themeArtId('fall-no-such-theme', 'swarm')).toBeNull()
    expect(packArtwork('fall-no-such-theme/swarm')).toBeNull()
    // And a name that is no concept at all has nothing, in any theme.
    expect(themeArtId('fall-few', 'fall-no-such-concept')).toBeNull()
    expect(packArtwork('fall-few/fall-no-such-concept')).toBeNull()
    expect(packArtwork('swarm')).toBeNull()
  })

  it('is not among the pictures that have a file of their own', () => {
    const files = packArtIds()
    expect(files).toContain('fall-few/inbox')
    expect(files).not.toContain('fall-few/swarm')
    expect(files.filter((id) => id.startsWith('fall-few/'))).toEqual(['fall-few/database', 'fall-few/inbox'])
  })

  it('gets the picture its theme draws later, and a theme brought in later gets what stands in', () => {
    // Asked for before the theme is there: nothing, and that answer must not stick.
    expect(packArtwork('fall-late/swarm')).toBeNull()
    registerShapeTheme({ id: 'fall-late', name: 'Late', description: '' }, {})
    expect(themeArtId('fall-late', 'swarm')).toBe('fall-late/swarm')
    expect(packArtwork('fall-late/swarm')).toEqual(packArtwork('tiles/swarm'))
    registerShapeTheme({ id: 'fall-late', name: 'Late', description: '' }, { swarm: picture('#abcdef') })
    expect(packArtwork('fall-late/swarm')?.bodyFill).toBe('#abcdef')
    expect(packArtIds()).toContain('fall-late/swarm')
  })
})

describe('the look of a concept in a theme that has not drawn it', () => {
  it('is an artwork shape that names its picture in its own theme, with the footprint and colour of the picture that stands in', () => {
    const swarm = conceptById('swarm')!
    const tile = packArtwork('tiles/swarm')!
    expect(conceptLook(swarm, 'fall-few')).toEqual({
      kind: 'art',
      art: 'fall-few/swarm',
      size: { width: tile.width, depth: tile.depth, height: tile.height ?? KINDS.art.size.height },
      style: conceptLook(swarm, 'tiles').style,
    })
    expect(createNode({ layerId: 'l', concept: 'swarm', theme: 'fall-few' })).toMatchObject({ kind: 'art', art: 'fall-few/swarm', concept: 'swarm' })
  })

  it('is the basic shape in the classic theme, for a concept with no glyph, and for a zone', () => {
    expect(conceptLook(conceptById('swarm')!, CLASSIC_THEME)).toMatchObject({ kind: 'cloud' })
    expect(conceptLook(conceptById('swarm')!, CLASSIC_THEME).art).toBeUndefined()
    expect(conceptLook(conceptById('service')!, 'fall-few')).toMatchObject({ kind: 'roundedBox' })
    expect(conceptLook(conceptById('service')!, 'fall-few').art).toBeUndefined()
    for (const id of ZONES) {
      expect(conceptLook(conceptById(id)!, 'fall-few').kind, id).toBe('zone')
      expect(conceptLook(conceptById(id)!, 'fall-few').art, id).toBeUndefined()
    }
  })

  it('follows a change of theme both ways: the shape names the picture of the theme it is in, and is its basic shape again in the classic one', () => {
    const doc = createDocument('Themes')
    const layerId = doc.layers[0].id
    const basic = createNode({ id: 'n', layerId, concept: 'inbox', theme: CLASSIC_THEME })
    expect(basic.kind).toBe('pipe')
    const classic = { ...doc, nodes: { n: basic }, settings: { ...doc.settings, shapeTheme: CLASSIC_THEME } }
    // Into a theme that has drawn it: the theme's own picture.
    const few = applyShapeTheme(classic, 'fall-few')
    expect(few.nodes.n).toMatchObject({ kind: 'art', art: 'fall-few/inbox' })
    expect(packArtwork(few.nodes.n.art)?.bodyFill).toBe('#112233')
    // Into a theme that has drawn nothing: the picture of the Icon tiles, under that theme's id.
    registerShapeTheme({ id: 'fall-none', name: 'None', description: '' }, {})
    const none = applyShapeTheme(few, 'fall-none')
    expect(none.nodes.n).toMatchObject({ kind: 'art', art: 'fall-none/inbox' })
    expect(packArtwork(none.nodes.n.art)).toEqual(packArtwork('tiles/inbox'))
    // And back to the classic shapes, exactly as it started.
    expect(applyShapeTheme(none, CLASSIC_THEME).nodes.n).toEqual(basic)
    expect(applyShapeTheme(few, CLASSIC_THEME).nodes.n).toEqual(basic)
  })
})

describe('the tile made at run time', () => {
  it('is artwork text in the format of the parser, or null when none can be made', () => {
    for (const concept of WITH_GLYPH) {
      const made = fallbackTile(concept)
      if (made === null) continue
      const { artwork, problems } = parseArtwork(made)
      expect(artwork, concept.id).not.toBeNull()
      expect(problems, concept.id).toEqual([])
    }
  })
})
