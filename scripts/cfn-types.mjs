#!/usr/bin/env node
// Keeps the app's list of AWS CloudFormation's resource types: reads AWS's documentation pages as a person saved
// them and writes the two tables the app reads.
//
//   node scripts/cfn-types.mjs                         what the tables hold: the day the list was read, how many
//                                                      services and resource types, the services with no picture
//   node scripts/cfn-types.mjs --missing               the same, and every service the app has no concept of its
//                                                      own for, with the picture its types wear
//   node scripts/cfn-types.mjs <saved pages>           what AWS added or took away since the tables were laid;
//                                                      writes nothing
//   node scripts/cfn-types.mjs <saved pages> --write   lays src/model/cfnServices.ts and src/model/cfnTypes.ts again
//   node scripts/cfn-types.mjs --write                 lays them again from the list they hold, after a change of
//                                                      the table beside this script
//   --out <folder>                                     the tables stand in that folder, not in src/model
//
// <saved pages> is a folder that holds AWS's page "AWS resource and property types reference" under its own name,
// aws-template-resource-type-ref.html (SOURCE below is its address), and under services/ every service page it
// links (AWS_S3.html ...), each as AWS served it. THIS SCRIPT ASKS THE NETWORK FOR NOTHING: a person saves the
// pages. The day the list was read is the day the main page was saved (its file's time, UTC).
//
// The pages are read as text and nothing else is done with them: no HTML library, nothing evaluated, no shell, no
// program started. Two kinds of text leave a page. The file name of a service page (letters, digits, one
// underscore, ".html") is only ever opened inside <saved pages>/services. The name of a resource type (three words
// of letters and digits with "::" between, 80 letters at the most) is the one text of a page that reaches a file,
// and only under a namespace the table has a row for. Anything else of a page that is said at all is said quoted
// and cut.
//
// The table beside this script (cfn-types.table.json) is written by hand: for every namespace the short word its
// types are labelled with and the app's AWS concept the service belongs to, and for a resource type or a whole
// namespace the resource icon AWS drew for it, where there is one. The icons' ids are read from the app's own table
// (the list "parts" of builtin/aws/service-rows.json).
//
// It STOPS, writes nothing and says what it met at anything it does not know: a namespace with no row in the
// table, a link whose words look like a type's name and are none, a page that is missing, too large or lists no
// type, a type listed twice, a picture the app has no resource icon for. The same bytes on every run.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const TABLE = path.join(ROOT, 'scripts', 'cfn-types.table.json')
const TABLES = path.join(ROOT, 'src', 'model')
const RESOURCE_ICONS = path.join(ROOT, 'builtin', 'aws', 'service-rows.json')
const SERVICES_FILE = 'cfnServices.ts'
const TYPES_FILE = 'cfnTypes.ts'
const MAIN_PAGE = 'aws-template-resource-type-ref.html'
const SOURCE = `https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/${MAIN_PAGE}`
const USAGE = 'Usage: node scripts/cfn-types.mjs [<saved pages>] [--write] [--missing] [--out <folder>]'

/** The plain patterns a text must fit to reach a table: of a page (a namespace, a type's last word) or of the hand table. */
const NAMESPACE = '[A-Za-z0-9]+::[A-Za-z0-9]+'
const LAST = '[A-Za-z0-9]+'
const SHORT = '[A-Za-z0-9][A-Za-z0-9 .&()/+-]{0,59}'
const CONCEPT = '[a-z0-9]+(?:-[a-z0-9]+)*'
const DAY = '\\d{4}-\\d{2}-\\d{2}'
const LONGEST_TYPE = 80

const whole = (pattern) => new RegExp(`^(?:${pattern})$`)
const IS = { namespace: whole(NAMESPACE), type: whole(`${NAMESPACE}::${LAST}`), short: whole(SHORT), concept: whole(CONCEPT), page: whole('[A-Za-z0-9]+_[A-Za-z0-9]+\\.html') }
/** What a picture is of: a namespace, or one resource type. */
const PICTURED = `${NAMESPACE}(?:::${LAST})?`
const fits = (pattern, text) => typeof text === 'string' && pattern.test(text)

/** A row of each table as this script lays it, to read the tables back. */
const READ_ROW = new RegExp(`^export const CFN_READ = '(${DAY})'$`, 'm')
const SERVICE_ROW = new RegExp(`^  \\['(${NAMESPACE})', '(${SHORT})', '((?:${CONCEPT})?)'\\],$`, 'gm')
const TYPE_CONCEPT_ROW = new RegExp(`^  \\['(${NAMESPACE}::${LAST})', '(${CONCEPT})'\\],$`, 'gm')
const PICTURE_ROW = new RegExp(`^  \\['(${PICTURED})', '(${CONCEPT})'\\],$`, 'gm')
const TYPES_ROW = new RegExp(`^  \\['(${NAMESPACE})', '(${LAST}(?: ${LAST})*)'\\],$`, 'gm')

/** No saved page is near this: the largest of 5 December 2026 is the main page, 33,369 bytes. */
const MAX_PAGE = 2_000_000
/** A link's words are read this far: a type's name is 80 letters at the most, with a tag or two around it. */
const LINK_READ = 400
/** How many names of a difference are said before "and N more". */
const NAMED = 60

/** What the pages or the tables hold that this script does not know: nothing is written. */
class Stop extends Error {}
/** A call it does not understand. */
class Misuse extends Error {}

const quoted = (text) => JSON.stringify(String(text).slice(0, 80))
const rel = (file) => (path.relative(ROOT, file).startsWith('..') ? file : path.relative(ROOT, file))
const count = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`
const namespaceOf = (type) => type.slice(0, type.lastIndexOf('::'))
const typesOfRow = ([namespace, lasts]) => lasts.split(' ').map((last) => `${namespace}::${last}`)

function callOf(argv) {
  const call = { pages: null, write: false, missing: false, out: TABLES }
  for (let at = 0; at < argv.length; at++) {
    const arg = argv[at]
    const next = argv[at + 1]
    if (arg === '--write') call.write = true
    else if (arg === '--missing') call.missing = true
    else if (arg === '--out' && next !== undefined && !next.startsWith('--')) call.out = path.resolve(argv[++at])
    else if (!arg.startsWith('--') && call.pages === null) call.pages = path.resolve(arg)
    else throw new Misuse(`not understood: ${quoted(arg)}`)
  }
  return call
}

/** The ids of the app's resource icons: the first cell of each row of "parts" in the app's table of AWS's rows. */
function resourceIcons() {
  const { parts } = JSON.parse(fs.readFileSync(RESOURCE_ICONS, 'utf8'))
  if (!Array.isArray(parts)) throw new Stop(`${rel(RESOURCE_ICONS)}: "parts" is not a list of rows`)
  return parts.map(([id]) => id)
}

/** The hand table: each namespace's short word and concept (and whether the concept IS the service), the types that are a concept themselves, and the pictures AWS drew for a resource itself. */
function readTable() {
  const table = JSON.parse(fs.readFileSync(TABLE, 'utf8'))
  const services = new Map()
  for (const [namespace, row] of Object.entries(table.services)) {
    const { short, is, of } = row ?? {}
    const concept = is ?? of ?? ''
    const known = fits(IS.namespace, namespace) && fits(IS.short, short) && (concept === '' || fits(IS.concept, concept)) && (is === undefined || of === undefined)
    if (!known) throw new Stop(`${rel(TABLE)}: the row of ${quoted(namespace)} is not a short word with one of "is" and "of" at the most`)
    services.set(namespace, { short, concept, own: is !== undefined })
  }
  const types = new Map()
  for (const [type, concept] of Object.entries(table.types)) {
    if (!fits(IS.type, type) || !fits(IS.concept, concept)) throw new Stop(`${rel(TABLE)}: ${quoted(type)} is not a resource type with a concept`)
    types.set(type, concept)
  }
  const icons = new Set(resourceIcons())
  const pictures = new Map()
  for (const [of, picture] of Object.entries(table.pictures)) {
    if (!fits(whole(PICTURED), of) || !fits(IS.concept, picture)) throw new Stop(`${rel(TABLE)}: ${quoted(of)} is not a resource type or a namespace with a picture`)
    if (!icons.has(picture)) throw new Stop(`${rel(TABLE)}: the picture of ${quoted(of)}, ${quoted(picture)}, is no resource icon of ${rel(RESOURCE_ICONS)}`)
    pictures.set(of, picture)
  }
  return { services, types, pictures }
}

/** The body of a saved page, as text. */
function bodyOf(file) {
  if (!fs.existsSync(file)) throw new Stop(`${file} is not saved`)
  if (fs.statSync(file).size > MAX_PAGE) throw new Stop(`${file} is larger than ${count(MAX_PAGE, 'byte')}: no page of AWS's is`)
  const text = fs.readFileSync(file, 'utf8')
  const start = text.indexOf('<div id="main-col-body">')
  if (start < 0) throw new Stop(`${file} has no "main-col-body": it is not a page of AWS's documentation as this script knows one`)
  return text.slice(start)
}

/** Every link of a body to a page beside it: where it leads, and its words with the tags within taken out. Each letter of the body is read once. */
function linksOf(body) {
  const links = []
  for (const piece of body.split('</a>').slice(0, -1)) {
    const link = piece.slice(Math.max(0, piece.lastIndexOf('<a ')))
    const opened = /^<a href="\.\/([^"]+)"[^>]*>/.exec(link)
    if (!opened) continue
    const inner = link.slice(opened[0].length, opened[0].length + LINK_READ)
    links.push({ href: opened[1], words: inner.replace(/<[^<>]*>/g, '').replace(/\s+/g, ' ').trim() })
  }
  return links
}

/** The resource types a service's page lists. */
function typesOn(page, body) {
  const types = []
  for (const { words } of linksOf(body)) {
    if (fits(IS.type, words) && words.length <= LONGEST_TYPE) types.push(words)
    else if (words.includes('::')) throw new Stop(`${page}: a link whose words look like a resource type's name and are none: ${quoted(words)}`)
  }
  if (types.length === 0) throw new Stop(`${page}: no resource type is listed`)
  return types
}

/** The list as saved pages give it: the day they were saved and the name of every resource type. */
function readPages(folder) {
  const main = path.join(folder, MAIN_PAGE)
  const pages = [...new Set(linksOf(bodyOf(main)).map((link) => link.href).filter((href) => fits(IS.page, href)))]
  if (pages.length === 0) throw new Stop(`${main} links no service page`)
  const types = pages.flatMap((page) => typesOn(page, bodyOf(path.join(folder, 'services', page))))
  const once = new Set()
  for (const type of types) {
    if (once.has(type)) throw new Stop(`${type} is listed twice`)
    once.add(type)
  }
  return { day: new Date(fs.statSync(main).mtimeMs).toISOString().slice(0, 10), types }
}

/** The rows of the two tables for a list of types; it stops at a namespace the hand table has no row for. */
function rowsOf(list, table) {
  const lasts = new Map()
  for (const type of list.types) {
    const namespace = namespaceOf(type)
    if (!lasts.has(namespace)) lasts.set(namespace, [])
    lasts.get(namespace).push(type.slice(namespace.length + 2))
  }
  const namespaces = [...lasts.keys()].sort()
  const rowless = namespaces.filter((namespace) => !table.services.has(namespace))
  if (rowless.length > 0) throw new Stop(`${rowless.join(', ')}: no row in ${rel(TABLE)}. Give each a short word and, where the app has one, the concept it belongs to`)
  const listed = new Set(list.types)
  return {
    day: list.day,
    services: namespaces.map((namespace) => [namespace, table.services.get(namespace).short, table.services.get(namespace).concept]),
    typeConcepts: [...table.types.keys()].filter((type) => listed.has(type)).sort().map((type) => [type, table.types.get(type)]),
    pictures: [...table.pictures.keys()].filter((of) => listed.has(of) || lasts.has(of)).sort().map((of) => [of, table.pictures.get(of)]),
    types: namespaces.map((namespace) => [namespace, lasts.get(namespace).sort().join(' ')]),
  }
}

const rowText = (fields) => `  [${fields.map((field) => `'${field}'`).join(', ')}],`

/** The two tables' texts: what is written, to the byte. */
function render(rows) {
  const services = `/**
 * AWS CloudFormation's services, one row a namespace: the short word its resource types are labelled with ("S3"
 * gives "S3 Bucket") and the app's AWS concept the service belongs to ('' where the app has none).
 *
 * WRITTEN BY scripts/cfn-types.mjs, NEVER BY HAND. The namespaces are the ones AWS's CloudFormation Template
 * Reference listed on the day CFN_READ says, at the address CFN_SOURCE says and on the service pages it links.
 * The short words, the concepts and the pictures are the rows of scripts/cfn-types.table.json, which IS written by
 * hand. The names of the namespaces and of the resource types are AWS's own; nothing else of AWS's pages is kept.
 */
export const CFN_READ = '${rows.day}'
export const CFN_SOURCE = '${SOURCE}'

// prettier-ignore
export const CFN_SERVICES: ReadonlyArray<readonly [namespace: string, short: string, concept: string]> = [
${rows.services.map(rowText).join('\n')}
]

/** The resource types the app has a concept for that IS the type: such a type wears and runs as that concept. */
export const CFN_TYPE_CONCEPTS: ReadonlyArray<readonly [type: string, concept: string]> = [
${rows.typeConcepts.map(rowText).join('\n')}
]

/**
 * The pictures AWS drew for a resource itself: a resource type, or a namespace for every type of it, with the
 * resource icon (an id of awsResources.ts) its shapes wear in place of the service's picture. A type's own row is
 * read before its namespace's.
 */
export const CFN_PICTURES: ReadonlyArray<readonly [of: string, picture: string]> = [
${rows.pictures.map(rowText).join('\n')}
]
`
  const types = `/**
 * AWS CloudFormation's resource types, one row a namespace: the last word of each of its types' names, in the
 * order of their letters' codes, a space between ('AWS::S3' with 'Bucket BucketPolicy' is AWS::S3::Bucket and
 * AWS::S3::BucketPolicy).
 *
 * WRITTEN BY scripts/cfn-types.mjs, NEVER BY HAND, from AWS's CloudFormation Template Reference as it was read on
 * the day and at the address that cfnServices.ts says. The names are AWS's own.
 */
// prettier-ignore
export const CFN_TYPES: ReadonlyArray<readonly [namespace: string, lasts: string]> = [
${rows.types.map(rowText).join('\n')}
]
`
  return { [SERVICES_FILE]: services, [TYPES_FILE]: types }
}

/** One table of a text this script laid, from its name to the bracket that closes it: two tables have rows of one form. */
function tableText(text, name) {
  const from = text.indexOf(`export const ${name}:`)
  return from < 0 ? '' : text.slice(from, text.indexOf('\n]\n', from))
}

/** The rows the tables of a folder hold, and whether the tables are as this script lays them: null where none is laid. */
function standingIn(folder) {
  const [services, types] = [SERVICES_FILE, TYPES_FILE].map((name) => (fs.existsSync(path.join(folder, name)) ? fs.readFileSync(path.join(folder, name), 'utf8') : null))
  if (services === null && types === null) return null
  const rows = {
    day: READ_ROW.exec(services ?? '')?.[1] ?? '',
    services: [...tableText(services ?? '', 'CFN_SERVICES').matchAll(SERVICE_ROW)].map(([, ...row]) => row),
    typeConcepts: [...tableText(services ?? '', 'CFN_TYPE_CONCEPTS').matchAll(TYPE_CONCEPT_ROW)].map(([, ...row]) => row),
    pictures: [...tableText(services ?? '', 'CFN_PICTURES').matchAll(PICTURE_ROW)].map(([, ...row]) => row),
    types: [...(types ?? '').matchAll(TYPES_ROW)].map(([, ...row]) => row),
  }
  const laid = render(rows)
  return { rows, sound: laid[SERVICES_FILE] === services && laid[TYPES_FILE] === types }
}

/** At most NAMED names, then how many more. */
function named(names) {
  return names.length <= NAMED ? names.join(', ') : `${names.slice(0, NAMED).join(', ')} and ${count(names.length - NAMED, 'more name')}`
}

/** What the list in hand adds to the tables that stand, and takes away. */
function differenceSaid(standing, rows, folder) {
  if (standing === null) return [`No tables stand in ${rel(folder)} yet.`]
  if (!standing.sound) return [`The tables in ${rel(folder)} are not as this script lays them: not compared.`]
  const sides = [['added', rows, standing.rows], ['took away', standing.rows, rows]].map(([did, has, lacks]) => {
    const lacking = { types: new Set(lacks.types.flatMap(typesOfRow)), namespaces: new Set(lacks.services.map(([namespace]) => namespace)) }
    const types = has.types.flatMap(typesOfRow).filter((type) => !lacking.types.has(type))
    const services = has.services.filter(([namespace]) => !lacking.namespaces.has(namespace))
    return types.length === 0 ? null : `  AWS ${did} ${count(services.length, 'service')} and ${count(types.length, 'resource type')}: ${named(types)}`
  })
  const against = `Against the tables in ${rel(folder)}, read on ${standing.rows.day}`
  return sides.every((side) => side === null) ? [`${against}: nothing added, nothing taken away.`] : [`${against}:`, ...sides.filter((side) => side !== null)]
}

/** The list in a few lines: the day, the counts, and what the app has for each service. */
function listSaid(rows, table, missing) {
  const pictures = new Map(rows.pictures)
  const own = rows.types.flatMap(typesOfRow).filter((type) => pictures.has(type)).length
  const services = rows.services.map(([namespace, short, concept], at) => {
    const types = typesOfRow(rows.types[at])
    const pictured = pictures.has(namespace) ? types.length : types.filter((type) => pictures.has(type)).length
    return { namespace, short, concept, own: table.services.get(namespace).own, wears: concept || pictures.get(namespace), types: types.length, pictured, plain: concept === '' ? types.length - pictured : 0 }
  })
  const sum = (some) => some.reduce((all, service) => all + service.types, 0)
  const kinds = [
    { title: 'AWS concepts of the app', of: services.filter((service) => service.own), each: false },
    { title: 'Wearing the picture of the concept they belong to', of: services.filter((service) => !service.own && service.concept !== ''), each: missing },
    { title: 'With no concept of the app, wearing the sign AWS drew for them', of: services.filter((service) => service.concept === '' && service.plain === 0), each: missing },
    { title: 'With no picture', of: services.filter((service) => service.plain > 0).map((service) => ({ ...service, types: service.plain })), each: missing },
  ]
  const said = [`CloudFormation's list, read on ${rows.day} from ${SOURCE}`, `${count(services.length, 'service')}, ${count(sum(services), 'resource type')}.`]
  for (const { title, of, each } of kinds) {
    const head = `${title}: ${count(of.length, 'service')} (${count(sum(of), 'type')})`
    if (each) said.push(`${head}:`, ...of.map((service) => `  ${service.namespace} (${service.short}, ${count(service.types, 'type')})${service.wears ? `: ${service.wears}` : ''}`))
    else said.push(title === 'With no picture' && of.length > 0 ? `${head}: ${of.map((service) => service.namespace).join(', ')}` : head)
  }
  const pictured = services.reduce((all, service) => all + service.pictured, 0)
  said.push(`Wearing the picture AWS drew for the resource itself: ${count(pictured, 'type')} (${own} by a row of their own, ${pictured - own} by their namespace's).`)
  return said
}

function main(argv) {
  const call = callOf(argv)
  const table = readTable()
  const standing = standingIn(call.out)
  if (call.pages === null && !standing?.sound) throw new Stop(`the tables in ${rel(call.out)} are not there or not as this script lays them: lay them from saved pages with --write`)
  const list = call.pages === null ? { day: standing.rows.day, types: standing.rows.types.flatMap(typesOfRow) } : readPages(call.pages)
  const rows = rowsOf(list, table)
  const texts = render(rows)
  const said = call.pages === null ? [] : differenceSaid(standing, rows, call.out)
  if (call.write) {
    fs.mkdirSync(call.out, { recursive: true })
    for (const [name, text] of Object.entries(texts)) fs.writeFileSync(path.join(call.out, name), text)
    said.push(`Laid ${Object.entries(texts).map(([name, text]) => `${rel(path.join(call.out, name))} (${count(Buffer.byteLength(text), 'byte')})`).join(' and ')}.`)
  } else if (call.pages !== null) {
    said.push('Nothing written: --write lays the tables again.')
  } else if (Object.values(render(standing.rows)).join() !== Object.values(texts).join()) {
    throw new Stop(`${rel(TABLE)} has changed since the tables in ${rel(call.out)} were laid: lay them again with --write`)
  }
  console.log([...said, ...listSaid(rows, table, call.missing)].join('\n'))
}

try {
  main(process.argv.slice(2))
} catch (error) {
  if (!(error instanceof Stop) && !(error instanceof Misuse)) throw error
  console.error(error instanceof Stop ? `STOPPED, nothing written: ${error.message}` : `${error.message}\n${USAGE}`)
  process.exitCode = error instanceof Stop ? 1 : 2
}
