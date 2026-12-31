import { SHIPPED_PACKS } from '../../model/defaults'
import { builtInFolderConcepts } from '../check'
import { drawableConcepts } from '../grammar'

/**
 * How many pictures an icon set has and how many files its folder holds, counted from the code, so that no
 * test types a number that changes with a new shape. For tests alone; it reads no picture file.
 *
 * What a new shape still asks for by hand: the kept lists, written anew by the command their tests name
 * (src/model/kept.test.ts, ../kept.test.ts); a row in the table of signs (../signs.json); a line in the list
 * of ../wears.test.ts where it wears another shape's picture; and a name in `DRAWN_BESIDES` where Icon tiles
 * has drawn such a shape all the same. A shape of the pack "Abstract bindings" asks for neither of the last
 * two: ../../model/abstract.test.ts has its row.
 */

const drawable = drawableConcepts()
const folder = builtInFolderConcepts()

/** The pictures a set can draw: one for each concept of `drawableConcepts()`. */
export const DRAWABLE = drawable.length

/** The files of a built-in folder that are kept and never shown: the concepts of `builtInFolderConcepts()` that no set can draw. */
export const KEPT: readonly string[] = folder.filter((concept) => !drawable.includes(concept)).map((concept) => concept.id)

/** The part of `MORE_IN_ICON_TILES` that is listed by hand, from A to Z: it gains a name when Icon tiles draws such a shape. */
const DRAWN_BESIDES: readonly string[] = [
  'azure-data-explorer', 'business-apps-accounting-app', 'business-apps-ads-account', 'business-apps-airtable', 'business-apps-crm', 'business-apps-data-connector', 'business-apps-dynamics-365', 'business-apps-erp', 'business-apps-google-ads',
  'business-apps-google-analytics', 'business-apps-google-sheets', 'business-apps-help-desk', 'business-apps-hr-system', 'business-apps-hubspot', 'business-apps-intercom', 'business-apps-marketing-app', 'business-apps-marketo',
  'business-apps-netsuite', 'business-apps-pipedrive', 'business-apps-quickbooks', 'business-apps-salesforce', 'business-apps-sap', 'business-apps-servicenow', 'business-apps-shopify', 'business-apps-spreadsheet',
  'business-apps-stripe', 'business-apps-web-analytics', 'business-apps-web-shop', 'business-apps-workday', 'business-apps-zendesk', 'business-apps-zoho-crm',
  'clickhouse', 'counter', 'dashboard', 'data-catalog', 'data-parts-change-stream', 'data-parts-column', 'data-parts-expiry', 'data-parts-index', 'data-parts-key', 'data-parts-ledger', 'data-parts-pointer', 'data-parts-query', 'data-parts-record', 'data-parts-schema', 'data-warehouse',
  'databricks', 'databricks-foreign-catalog', 'dataset', 'delta-table', 'e2b', 'edelbyte', 'gauge', 'grok-bot', 'iceberg-table', 'identity-parts-group', 'identity-parts-permission', 'identity-parts-role', 'identity-parts-token', 'ingestion-job', 'jira', 'kiro-acp', 'kiro-crew', 'kiro-headless', 'kiro-mobile',
  'kiro-vscode', 'linear', 'mdf-recording', 'meta-muse', 'metric', 'net-access-point', 'net-firewall', 'net-internet', 'net-load-balancer',
  'net-modem', 'net-router', 'net-server', 'net-switch', 'notebook', 'notion', 'open-factory-automation', 'open-factory-benchmark', 'open-factory-configuration',
  'open-factory-end', 'open-factory-foreman', 'open-factory-gate', 'open-factory-runner', 'open-factory-scorer',
  'open-factory-stage', 'open-factory-start', 'open-factory-webhook', 'open-factory-worker', 'parquet-files',
  'programs-cli-tool', 'programs-config-file', 'programs-data-file', 'programs-environment-variable',
  'programs-log-file', 'programs-process', 'programs-script', 'programs-system-service', 'programs-terminal-session', 'programs-timer', 'query-engine', 'rate', 'signal-catalog', 'snowflake', 'strands-decider',
  'strands-evals', 'strands-factory', 'strands-harness', 'strands-harness-sdk', 'strands-labs', 'strands-shell',
  'strands-stash', 'threshold', 'topic',
]

/**
 * The files Icon tiles holds on top of a built-in folder's, from A to Z: shapes that it has drawn and that wear
 * another shape's picture in a set that has not drawn them, and shapes of a product whose file here every set
 * shows. Every shape of the pack "Abstract bindings" is one: they are read from the pack.
 */
export const MORE_IN_ICON_TILES: readonly string[] = [
  ...SHIPPED_PACKS.filter((pack) => pack.id === 'abstract').flatMap((pack) => pack.shapes.map((shape) => shape.id)),
  ...DRAWN_BESIDES,
].sort()

/** How many files the folder of a set holds: one for each concept of `builtInFolderConcepts()`, and in Icon tiles those it holds more. */
export const filesHeldBy = (set: string): number => folder.length + (set === 'tiles' ? MORE_IN_ICON_TILES.length : 0)

/** How many pictures a set shows: its files but for the kept. */
export const picturesShownBy = (set: string): number => filesHeldBy(set) - KEPT.length

/** How many pictures the named sets show together. */
export const picturesShownByAll = (sets: readonly string[]): number => sets.reduce((sum, set) => sum + picturesShownBy(set), 0)
