import { afterEach, describe, expect, it, vi } from 'vitest'
import { conceptById, createNode } from '../model/defaults'
import type { NodeItem } from '../model/types'
import { AZURE_FILE_NAMES, GOOGLE_FILE_NAMES } from './fileIconNames'
import { arrow, cell, drawn, geometry, holdsOfEveryFixture, opened } from './testing/file'

/** The style of an icon that a file draws as the picture at a path, as draw.io writes one. */
const pictured = (path: string): string => `image;aspect=fixed;html=1;points=[];align=center;fontSize=12;image=${path};`

/** The style of an icon that its set names, and of one in the frame that says the name of the icon alone. */
const inSet = (name: string): string => `sketch=0;html=1;shape=mxgraph.${name};fillColor=#2e7d8c;`
const inFrame = (name: string): string => `sketch=0;html=1;shape=mxgraph.gcp2.hexIcon;prIcon=${name};fillColor=#2e7d8c;`

/** A shape of a style, 60 by 60, each further along the row than the one before. */
const icon = (at: number, style: string, label = `Quay ${at}`, parent = '1'): string =>
  cell(`id="s${at}" value="${label}" style="${style}" vertex="1" parent="${parent}"`, geometry(200 * at, 40, 60, 60))

/** An icon in each form that a file names one in, and the shape that it opens as. */
const FORMS: ReadonlyArray<readonly [style: string, shape: string]> = [
  [pictured('img/lib/azure2/security/Key_Vault.svg'), 'azure-key-vault'],
  ['aspect=fixed;html=1;shape=image;image=img/lib/mscae/Service_Bus.svg;', 'azure-service-bus'],
  [pictured('img/lib/gcp/compute/Cloud_Run.svg'), 'gcp-cloud-run'],
  [pictured('img/lib/gcp2/BigQuery.png'), 'gcp-bigquery'],
  [inSet('mscae.sql_database'), 'azure-sql-database'],
  [inSet('mscae.cloud.event_hubs'), 'azure-event-hubs'],
  [inSet('gcp.databases.cloud_spanner'), 'gcp-spanner'],
  [inFrame('cloud_tasks'), 'gcp-cloud-tasks'],
]

/** Where a shape stands and how large it is. */
const placed = ({ position, size }: NodeItem): number[] => [position.x, position.z, size.width, size.depth]

/** The names that the libraries of Azure and of Google Cloud write for services that the catalogue names otherwise, each with the shape of the service. */
const AZURE_NAMES: ReadonlyArray<readonly [name: string, shape: string]> = [
  ['Virtual_Machine', 'azure-virtual-machines'],
  ['VM_Scale_Sets', 'azure-virtual-machine-scale-sets'],
  ['App_Services', 'azure-app-service'],
  ['Function_Apps', 'azure-functions'],
  ['Static_Apps', 'azure-static-web-apps'],
  ['Kubernetes_Services', 'azure-kubernetes-service'],
  ['Container_Apps_Environments', 'azure-container-apps'],
  ['Worker_Container_App', 'azure-container-apps'],
  ['Container_Registries', 'azure-container-registry'],
  ['Batch_Accounts', 'azure-batch'],
  ['Storage_Accounts', 'azure-blob-storage'],
  ['Blob_Block', 'azure-blob-storage'],
  ['Blob_Page', 'azure-blob-storage'],
  ['Storage_Container', 'azure-blob-storage'],
  ['Disks', 'azure-disk-storage'],
  ['Storage_Azure_Files', 'azure-files'],
  ['Azure_Fileshares', 'azure-files'],
  ['Azure_Database_PostgreSQL_Server', 'azure-database-for-postgresql'],
  ['Azure_Database_MySQL_Server', 'azure-database-for-mysql'],
  ['Cache_Redis', 'azure-managed-redis'],
  ['Event_Grid_Topics', 'azure-event-grid'],
  ['Event_Grid_Domains', 'azure-event-grid'],
  ['Event_Grid_Subscriptions', 'azure-event-grid'],
  ['API_Management_Services', 'azure-api-management'],
  ['Virtual_Networks', 'azure-virtual-network'],
  ['Load_Balancers', 'azure-load-balancer'],
  ['Application_Gateways', 'azure-application-gateway'],
  ['Front_Door_and_CDN_Profiles', 'azure-front-door'],
  ['Front_Doors', 'azure-front-door'],
  ['DNS_Zones', 'azure-dns'],
  ['Firewalls', 'azure-firewall'],
  ['Virtual_Network_Gateways', 'azure-vpn-gateway'],
  ['ExpressRoute_Circuits', 'azure-expressroute'],
  ['Key_Vaults', 'azure-key-vault'],
  ['Log_Analytics_Workspaces', 'azure-log-analytics'],
  ['AI_Foundry', 'azure-foundry'],
  ['AI_Studio', 'azure-foundry'],
  ['Entra_Managed_Identities', 'azure-managed-identities'],
  ['Azure_Active_Directory', 'azure-entra-id'],
  ['Azure_Data_Explorer_Clusters', 'azure-data-explorer'],
  ['Data_Factories', 'azure-data-factory'],
  ['Azure_Databricks', 'databricks'],
]
const GOOGLE_NAMES: ReadonlyArray<readonly [name: string, shape: string]> = [
  ['cloud_functions', 'gcp-cloud-run-functions'],
  ['key_management_service', 'gcp-cloud-kms'],
  ['datastore', 'gcp-firestore'],
  ['apigee_api_platform', 'gcp-apigee'],
]

/** The words that an object has of itself. */
const OWN_WORDS = ['constructor', '__proto__', 'toString', 'hasOwnProperty']

const EIGHTY = `Key_Vault${'_'.repeat(71)}`

/** Pictures that stay pictures, by what their path is. */
const PICTURES: ReadonlyArray<readonly [what: string, path: string]> = [
  ['a name that no shape has', 'img/lib/azure2/general/Paper_Lanterns.svg'],
  ['a library that is not read', 'img/lib/lanterns/security/Key_Vault.svg'],
  ['an address', 'https://pictures.example/img/lib/azure2/security/Key_Vault.svg'],
  ['a path from the root', '/img/lib/azure2/security/Key_Vault.svg'],
  ['bytes in the style', 'data:image/svg+xml,PHN2Zy8+'],
  ['two points as a part', 'img/lib/azure2/../azure2/Key_Vault.svg'],
  ['an empty part', 'img/lib/azure2//Key_Vault.svg'],
  ['a backslash', 'img/lib/azure2/security\\Key_Vault.svg'],
  ['a percent sign', 'img/lib/azure2/security%2F/Key_Vault.svg'],
  ['a name of 81 letters', `img/lib/azure2/security/${EIGHTY}_.svg`],
  ['a path of 201 letters', `img/lib/azure2/${'a'.repeat(172)}/Key_Vault.svg`],
  ['seven parts after the folder of the libraries', 'img/lib/azure2/a/b/c/d/e/Key_Vault.svg'],
  ['an empty name', 'img/lib/azure2/security/.svg'],
  ['no name', 'img/lib/azure2'],
  ['another ending', 'img/lib/azure2/security/Key_Vault.gif'],
  ['no ending', 'img/lib/azure2/security/Key_Vault'],
  ['a name that is a zone of ours', 'img/lib/azure2/networking/Network.svg'],
  ['a name that is a zone of ours, of the other cloud', 'img/lib/gcp2/networking/VPC.svg'],
]

const KEY_VAULT = 'img/lib/azure2/security/Key_Vault.svg'

afterEach(() => vi.unstubAllGlobals())

describe('the icon of a service of Azure or Google Cloud, in each form that a draw.io file names one in', () => {
  it('opens as the shape of that service with the label, the place and the sides of the file, its connectors whole, and is counted under no kind', async () => {
    const lines = FORMS.slice(1).map((_, at) => arrow(`l${at}`, `s${at}`, `s${at + 1}`))
    const { nodes, edges, leftOut } = await opened(drawn(...FORMS.map(([style], at) => icon(at, style)), ...lines))
    expect(nodes.map((node) => [node.label, node.concept, placed(node)])).toEqual(FORMS.map(([, shape], at) => [`Quay ${at}`, shape, [200 * at + 30, 70, 60, 60]]))
    const at = new Map(nodes.map((node) => [node.id, node.label]))
    expect(edges.map(({ source, target }) => [at.get(source.nodeId ?? ''), at.get(target.nodeId ?? '')])).toEqual(lines.map((_, line) => [`Quay ${line}`, `Quay ${line + 1}`]))
    expect(leftOut).toEqual([])
  })

  it('looks as the catalogue makes a shape that is added by hand: the same kind, colours and picture', async () => {
    const { nodes } = await opened(drawn(...FORMS.map(([style], at) => icon(at, style))))
    for (const [at, [, shape]] of FORMS.entries()) {
      const { kind, style, art } = createNode({ concept: shape, layerId: 'l1' })
      expect(nodes[at], shape).toMatchObject({ kind, style, art })
    }
  })

  it('reads a name of eighty letters, and of a picture that is written twice the last', async () => {
    const twice = `${pictured('img/lib/azure2/general/Paper_Lanterns.svg')}image=${KEY_VAULT};`
    const { nodes } = await opened(drawn(icon(0, pictured(`img/lib/azure2/security/${EIGHTY}.svg`)), icon(1, twice)))
    expect(nodes.map(({ concept }) => concept)).toEqual(['azure-key-vault', 'azure-key-vault'])
  })

  it('stays a picture, a plain box that is counted, where the path is none of a service that has a shape', async () => {
    for (const [what, path] of PICTURES) {
      const { nodes, leftOut } = await opened(drawn(icon(0, pictured(path)), icon(1, 'fontSize=12;')))
      const [picture, plain] = nodes
      expect([picture.kind, picture.concept, picture.label, placed(picture)], what).toEqual(['box', undefined, 'Quay 0', [30, 70, 60, 60]])
      expect(picture.style, what).toEqual(plain.style)
      expect(leftOut, what).toEqual([{ kind: 'pictures', count: 1 }])
    }
  })

  it('stays the box or the card that wears a picture, in the colours of its file', async () => {
    const worn = ['rounded=1;whiteSpace=wrap;html=1;', 'shape=label;whiteSpace=wrap;html=1;', 'shape=rect;image;'].map((style) => `${style}fillColor=#dde8c9;strokeColor=#5b7f3a;image=${KEY_VAULT};`)
    const { nodes, leftOut } = await opened(drawn(...worn.map((style, at) => icon(at, style))))
    expect(nodes.map(({ kind, concept, style }) => [kind, concept, style.fill, style.stroke])).toEqual(worn.map(() => ['box', undefined, '#dde8c9', '#5b7f3a']))
    expect(leftOut).toEqual([{ kind: 'pictures', count: 3 }])
  })

  it('stays a picture where the style is longer than what is read of one', async () => {
    const { nodes, leftOut } = await opened(drawn(icon(0, `${pictured(KEY_VAULT)}points=[${'[0,0],'.repeat(1500)}];`)))
    expect(nodes.map(({ kind, concept }) => [kind, concept])).toEqual([['box', undefined]])
    expect(leftOut).toContainEqual({ kind: 'pictures', count: 1 })
  })

  it('stays an icon, a plain box that is counted, by a name that no shape has, by a bare name in another frame or under another key, and by a path in a frame', async () => {
    const icons = [
      inSet('mscae.cloud.paper_lanterns'),
      inSet('mscae.cloud.'),
      inSet('gcp.compute.paper_lanterns'),
      inFrame('paper_lanterns'),
      inFrame('compute.cloud_tasks'),
      'shape=mxgraph.gcp2.lanternIcon;prIcon=cloud_tasks;',
      'shape=mxgraph.azure.hexIcon;prIcon=key_vault;',
      'shape=mxgraph.gcp2.hexIcon;resIcon=cloud_tasks;',
      `shape=mxgraph.gcp2.hexIcon;prIcon=${KEY_VAULT};`,
    ]
    const { nodes, leftOut } = await opened(drawn(...icons.map((style, at) => icon(at, style))))
    expect(nodes.map(({ kind, concept }) => [kind, concept])).toEqual(icons.map(() => ['box', undefined]))
    expect(leftOut).toEqual([{ kind: 'icons', count: icons.length }])
  })

  it('opens as a zone, as before, where the word of its set is the name of one', async () => {
    const { nodes, leftOut } = await opened(drawn(icon(0, 'shape=mxgraph.azure.network;')))
    expect(nodes.map(({ kind, concept }) => [kind, concept])).toEqual([['zone', undefined]])
    expect(leftOut).toEqual([])
  })

  it('finds nothing by a word that an object has of itself, in any form', async () => {
    const styles = OWN_WORDS.flatMap((word) => [pictured(`img/lib/azure2/general/${word}.svg`), pictured(`img/lib/gcp2/${word}.svg`), inSet(`mscae.${word}`), inSet(`gcp.${word}`), inFrame(word)])
    const { nodes, count } = await opened(drawn(...styles.map((style, at) => icon(at, style))))
    expect(nodes.filter(({ concept }) => concept !== undefined)).toEqual([])
    expect([nodes.length, count('pictures'), count('icons')]).toEqual([20, 8, 12])
  })

  it('opens as a zone, counted, where another shape stands on the picture', async () => {
    const { nodes, leftOut } = await opened(drawn(icon(0, pictured(KEY_VAULT)), icon(1, '', 'On it', 's0')))
    expect(nodes.map(({ label, kind, concept }) => [label, kind, concept])).toEqual([
      ['Quay 0', 'zone', undefined],
      ['On it', 'box', undefined],
    ])
    expect(leftOut).toEqual([{ kind: 'nowZones', count: 1 }])
  })

  it('leaves a swimlane of stacked rows that each hold such a picture a swimlane on a page of a threat model, as with an icon that its set names', async () => {
    const side = 'shape=partialRectangle;top=0;left=0;right=0;bottom=0;fillColor=none;'
    const page = (held: string): string => {
      const rows = [0, 1].flatMap((at) => [
        cell(`id="r${at}" value="Row ${at}" style="${side}" vertex="1" parent="lane"`, geometry(0, 30 + 60 * at, 300, 60)),
        cell(`id="h${at}" value="K${at}" style="${held}" vertex="1" parent="r${at}"`, geometry(0, 0, 60, 60)),
      ])
      const store = cell('id="store" value="Parcels" style="shape=partialRectangle;whiteSpace=wrap;html=1;left=0;right=0;fillColor=none;" vertex="1" parent="1"', geometry(900, 0, 120, 30))
      return drawn(cell('id="lane" value="Vaults" style="swimlane;childLayout=stackLayout;startSize=30;" vertex="1" parent="1"', geometry(0, 0, 300, 150)), ...rows, store)
    }
    const told = async (held: string) => (await opened(page(held))).nodes.map((node) => [node.label, node.kind, node.concept, placed(node)])
    const byPath = await told(pictured(KEY_VAULT))
    expect(byPath).toEqual(await told('shape=mxgraph.azure.key_vault;'))
    expect(byPath.map(([label, , concept]) => [label, concept])).toEqual([
      ['Vaults', undefined],
      ['Row 0', undefined],
      ['K0', 'azure-key-vault'],
      ['Row 1', undefined],
      ['K1', 'azure-key-vault'],
      ['Parcels', 'threat-data-store'],
    ])
  })

  it('is found by its name alone: no address is asked while a drawing of every form opens', async () => {
    const asked = vi.fn()
    vi.stubGlobal('fetch', asked)
    const styles = [...FORMS.map(([style]) => style), ...PICTURES.map(([, path]) => pictured(path))]
    const { nodes } = await opened(drawn(...styles.map((style, at) => icon(at, style))))
    expect([nodes.length, asked.mock.calls.length]).toEqual([styles.length, 0])
  })

  it('makes the names of a cloud once for a thousand icons of one file', async () => {
    vi.resetModules()
    const { SHIPPED_PACKS } = await import('../model/defaults')
    const { readDrawio } = await import('./index')
    // The names of a cloud are made of the general shapes too, and the pack of those is looked for once a making.
    const made = vi.spyOn(SHIPPED_PACKS, 'find')
    const answer = await readDrawio(new TextEncoder().encode(drawn(...Array.from({ length: 1000 }, (_, at) => icon(at, pictured(KEY_VAULT))))), 'plan.drawio')
    const shapes = 'refused' in answer ? [] : Object.values(answer.pages[0].doc.nodes)
    expect(shapes.filter(({ concept }) => concept === 'azure-key-vault')).toHaveLength(1000)
    expect(made).toHaveBeenCalledTimes(1)
    made.mockRestore()
  })

  it('opens as the shape of its service by each of forty-six names that the libraries write otherwise than the catalogue', async () => {
    const written = [
      ...AZURE_NAMES.map(([name, shape]) => [pictured(`img/lib/azure2/other/${name}.svg`), shape]),
      ...GOOGLE_NAMES.map(([name, shape]) => [inSet(`gcp2.${name}`), shape]),
    ]
    const { nodes, leftOut } = await opened(drawn(...written.map(([style], at) => icon(at, style))))
    expect(written).toHaveLength(46)
    expect(nodes.map(({ concept }) => concept)).toEqual(written.map(([, shape]) => shape))
    expect(leftOut).toEqual([])
  })

  it('holds each of those names once, for a shape of the catalogue', () => {
    const table = [...AZURE_FILE_NAMES, ...GOOGLE_FILE_NAMES]
    expect(table.map(([, shape]) => conceptById(shape)?.id)).toEqual(table.map(([, shape]) => shape))
    const spelled = [...AZURE_NAMES, ...GOOGLE_NAMES].map(([name]) => name.toLowerCase().replaceAll('_', ' '))
    expect(new Set(spelled).size).toBe(46)
    expect(table.map(([name]) => name)).toEqual(spelled)
  })

  it('reads such a name in every form, whatever its case and the marks between its words', async () => {
    const styles = [inSet('azure.key-vaults'), inSet('mscae.cloud.Key_Vaults'), pictured('img/lib/mscae/KEY-VAULTS.png'), pictured('img/lib/gcp2/compute/Cloud-Functions.svg'), inSet('gcp.compute.cloud_functions'), inFrame('cloud_functions')]
    const { nodes } = await opened(drawn(...styles.map((style, at) => icon(at, style))))
    expect(nodes.map(({ concept }) => concept)).toEqual([...Array(3).fill('azure-key-vault'), ...Array(3).fill('gcp-cloud-run-functions')])
  })

  it('finds no shape by such a name with a word more, a word less, a figure or its words in another order, nor in the library of the other cloud', async () => {
    const names = ['azure2/Key_Vaults_Old', 'azure2/Active_Directory', 'azure2/Key_Vaults2', 'azure2/Vaults_Key', 'azure2/Cloud_Functions', 'gcp2/Key_Vaults', 'gcp2/Stackdriver', 'gcp2/Cloud_Ops', 'azure2/Resource_Groups', 'azure2/Subscriptions', 'azure2/Subnet']
    const { nodes, leftOut } = await opened(drawn(...names.map((name, at) => icon(at, pictured(`img/lib/${name}.svg`)))))
    expect(nodes.filter(({ concept }) => concept !== undefined)).toEqual([])
    expect(leftOut).toEqual([{ kind: 'pictures', count: names.length }])
  })

  it('keeps the shape that the catalogue names, where it names one', async () => {
    const { nodes } = await opened(drawn(icon(0, pictured('img/lib/azure2/databases/Azure_SQL.svg'))))
    expect(nodes.map(({ concept }) => concept)).toEqual(['database'])
  })

  holdsOfEveryFixture()
})
