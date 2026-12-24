#!/usr/bin/env node
// Makes a release of Superglass: ONE file that runs on a machine with Node and nothing else, with no
// "npm install" and no build (`npm run release`; docs/running.md, "A release").
//
//   node scripts/pack-release.mjs [--app <dist>] [--server <dist-server>] [--out <folder>] [--maps]
//   node scripts/pack-release.mjs --check <the folder of an unpacked release>
//
// It never builds: it is handed the two built folders (default: dist/ and dist-server/ of this repository,
// which "npm run build" makes) and copies what cli/release/plan.ts names: the built page and Node side, the
// command line's launcher, the skill, the pages, and from node_modules exactly the packages the Node side
// loads with everything they need. It writes superglass-<version>.tgz and its .sha256 into --out (default:
// release/). Before the archive is written the release is proved to stand alone; --check proves it of a
// release that is already unpacked. Source maps are left out unless --maps.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { NAME } from '../src/name.mjs'

const USAGE = `Usage:
  node scripts/pack-release.mjs [--app <dist>] [--server <dist-server>] [--out <folder>] [--maps]
  node scripts/pack-release.mjs --check <the folder of an unpacked release>`

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** A release that is not made, or that does not stand alone: said in sentences, with exit code 1, after what was staged is taken away. */
class Stop extends Error {}

function stop(sentence) {
  throw new Stop(sentence)
}

/** The plan is TypeScript, read as it is: a Node that cannot do that is told so in a sentence, not in a stack trace. */
async function thePlan() {
  try {
    return await import('../cli/release/plan.ts')
  } catch (error) {
    if (error?.code !== 'ERR_UNKNOWN_FILE_EXTENSION') throw error
    console.error(`pack-release: Node ${process.versions.node} cannot read a TypeScript file as it is, and the plan of a release is one. Use a newer Node, or run: node --experimental-strip-types scripts/pack-release.mjs`)
    return process.exit(1)
  }
}

const { bareImports, BUILT, foundInside, importedPackages, ON_DEMAND, packageOf, RELEASE_FACTS, releasePlan, ReleaseError, resolvesInside, standsAlone } = await thePlan()

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))
const megabytes = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`

/** The files under a folder, each with its whole path. */
function filesUnder(folder) {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
}

/** The bare imports of the built Node side in `folder` as they are written, each once, by the folder of the file that imports. */
function importsUnder(folder) {
  const byFolder = {}
  for (const file of filesUnder(folder).filter((name) => name.endsWith('.js')))
    byFolder[path.dirname(file)] = [...new Set([...(byFolder[path.dirname(file)] ?? []), ...bareImports(readFileSync(file, 'utf8'))])].sort()
  return byFolder
}

/** What the built Node side in `folder` imports, each package once. */
function importedBy(folder) {
  const code = filesUnder(folder).filter((file) => file.endsWith('.js'))
  return [...new Set(code.flatMap((file) => importedPackages(readFileSync(file, 'utf8'))))].sort()
}

/**
 * The file each of `imports` resolves to for code in `folder`, as its path from `release` written with `/`
 * (null: it resolves to nothing). Node answers for the module that asks, so a Node started in that folder is asked.
 */
function resolvedFrom(folder, imports, release) {
  const ask = 'console.log(JSON.stringify(process.argv.slice(1).map((name) => { try { return import.meta.resolve(name) } catch { return null } })))'
  const said = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', ask, ...imports], { cwd: folder, encoding: 'utf8' }))
  const fromRelease = (url) => path.relative(release, fileURLToPath(url)).split(path.sep).join('/')
  return Object.fromEntries(imports.map((name, at) => [name, said[at] === null ? null : fromRelease(said[at])]))
}

/** The folders of the packages inside a release's node_modules, each as its path from the release. */
function packagesIn(release, folder = 'node_modules') {
  const names = existsSync(path.join(release, folder)) ? readdirSync(path.join(release, folder)).filter((name) => !name.startsWith('.')) : []
  return names.flatMap((name) => {
    const inside = `${folder}/${name}`
    return name.startsWith('@') ? packagesIn(release, inside) : [inside, ...packagesIn(release, `${inside}/node_modules`)]
  })
}

/** Proves that an unpacked release stands alone, or stops with a sentence for each package it lacks. */
function check(asked) {
  if (!existsSync(path.join(asked, RELEASE_FACTS)) || !existsSync(path.join(asked, BUILT.server))) stop(`${asked} is not an unpacked release of ${NAME.display}: it has no ${RELEASE_FACTS} or no ${BUILT.server}/.`)
  // Node resolves an import to the file as the disk has it, so the release is held by that name too.
  const release = realpathSync(asked)
  const server = path.join(release, BUILT.server)
  const has = (folder) => existsSync(path.join(release, folder, 'package.json'))
  const needs = Object.fromEntries(packagesIn(release).map((folder) => [folder, Object.keys(readJson(path.join(release, folder, 'package.json')).dependencies ?? {})]))
  // A package that is not inside at all is named once, by the first proof: the second is of the packages that are.
  const carried = (name) => !(packageOf(name) in ON_DEMAND) && foundInside(BUILT.server, packageOf(name), has) !== null
  const resolved = Object.entries(importsUnder(server)).map(([folder, imports]) => resolvedFrom(folder, imports.filter(carried), release))
  const lacks = [...standsAlone({ [BUILT.server]: importedBy(server) }, needs, has), ...resolvesInside(Object.assign({}, ...resolved), (file) => existsSync(path.join(release, file)))]
  if (lacks.length > 0) stop([...lacks, `${asked} does not stand alone.`].join('\npack-release: '))
  console.log(`${asked} stands alone: every import of its code resolves to a file inside it, and every package those packages need is inside it.`)
}

/** Copies the built Node side: its source maps stay behind unless they are asked for, and the build's own .gitignore always. */
function copyServer(from, to, maps) {
  cpSync(from, to, { recursive: true, filter: (file) => path.basename(file) !== '.gitignore' && (maps || !file.endsWith('.map')) })
}

/** Copies one package as the plan names it: the packages inside its own node_modules are the plan's other rows. */
function copyPackage(folder, to) {
  const from = path.join(root, folder)
  if (!existsSync(path.join(from, 'package.json'))) stop(`${folder} is in package-lock.json and not on this disk. Run "npm install", then make the release again.`)
  mkdirSync(path.dirname(to), { recursive: true })
  cpSync(from, to, { recursive: true, filter: (file) => file === from || path.basename(file) !== 'node_modules' })
}

/** `tar` writes whose files they were unless it is told otherwise, and a release names nobody. GNU's tar and BSD's take different words for it. */
function noOwner() {
  const flavour = execFileSync('tar', ['--version'], { encoding: 'utf8' })
  return flavour.includes('GNU') ? ['--owner=0', '--group=0', '--numeric-owner', '--sort=name'] : ['--uid', '0', '--gid', '0', '--uname', '', '--gname', '']
}

/** Lays the release out as a folder: what the plan names and nothing else. */
function stage(release, plan, { app, server, maps }) {
  cpSync(app, path.join(release, BUILT.app), { recursive: true })
  copyServer(server, path.join(release, BUILT.server), maps)
  for (const file of plan.copies) {
    mkdirSync(path.dirname(path.join(release, file)), { recursive: true })
    cpSync(path.join(root, file), path.join(release, file), { recursive: true })
  }
  for (const folder of Object.keys(plan.packages)) copyPackage(folder, path.join(release, folder))
  writeFileSync(path.join(release, 'package.json'), `${JSON.stringify(plan.manifest, null, 2)}\n`)
  for (const [name, text] of Object.entries(plan.launchers)) {
    writeFileSync(path.join(release, name), text)
    chmodSync(path.join(release, name), 0o755)
  }
  // What this release is, for a person and for a program. Nothing of the machine that made it: no path, no name.
  const facts = { name: plan.manifest.name, version: plan.manifest.version, node: plan.manifest.engines?.node, made: new Date().toISOString(), maps, packages: plan.packages, leftOut: plan.leftOut }
  writeFileSync(path.join(release, RELEASE_FACTS), `${JSON.stringify(facts, null, 2)}\n`)
}

function make({ app, server, out, maps }) {
  for (const [what, flag, folder, file] of [['page', '--app', app, 'index.html'], ['Node side', '--server', server, 'cli.js'], ['Node side', '--server', server, 'startInFolder.js'], ['Node side', '--server', server, 'modelReader.js']])
    if (!existsSync(path.join(folder, file))) stop(`The built ${what} is not at ${folder} (no ${file} there). Build first with "npm run build", or name the folder: ${flag} <folder>`)

  const plan = releasePlan(readJson(path.join(root, 'package.json')), readJson(path.join(root, 'package-lock.json')), importedBy(server))
  // Staged beside where the archive goes (one file system, nothing left in the machine's temp folder), then taken away.
  const staging = path.join(out, `.making-${process.pid}`)
  const release = path.join(staging, plan.folder)
  mkdirSync(release, { recursive: true })
  try {
    stage(release, plan, { app, server, maps })
    check(release)

    const archive = path.join(out, `${plan.folder}.tgz`)
    execFileSync('tar', ['-czf', archive, ...noOwner(), '-C', staging, plan.folder], { stdio: 'inherit', env: { ...process.env, COPYFILE_DISABLE: '1' } })
    writeFileSync(`${archive}.sha256`, `${createHash('sha256').update(readFileSync(archive)).digest('hex')}  ${path.basename(archive)}\n`)

    const unpacked = filesUnder(release).reduce((sum, file) => sum + statSync(file).size, 0)
    console.log(`Made ${archive} (${megabytes(statSync(archive).size)}; ${megabytes(unpacked)} unpacked) and its .sha256.`)
    console.log(`It holds the page, the server, the command line and ${Object.keys(plan.packages).length} packages${maps ? ', with source maps' : ''}. It runs on a machine that has Node ${(plan.manifest.engines?.node ?? '').replace(/^>=\s*/, '')} or newer and nothing else: no install, no build.`)
    for (const [name, why] of Object.entries(plan.leftOut)) console.log(`Not in it: ${name}. ${why}`)
    console.log(`To run it: copy the file into an empty folder, then\n  tar -xzf ${plan.folder}.tgz\n  cd ${plan.folder}\n  ${NAME.launcher} start        (on Windows: ${NAME.launcherCmd} start)`)
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
}

function asked() {
  try {
    return parseArgs({ options: { app: { type: 'string' }, server: { type: 'string' }, out: { type: 'string' }, maps: { type: 'boolean', default: false }, check: { type: 'string' } } }).values
  } catch (error) {
    return stop(`${error.message}\n${USAGE}`)
  }
}

try {
  const values = asked()
  if (values.check !== undefined) check(path.resolve(values.check))
  else make({ app: path.resolve(values.app ?? path.join(root, BUILT.app)), server: path.resolve(values.server ?? path.join(root, BUILT.server)), out: path.resolve(values.out ?? path.join(root, 'release')), maps: values.maps })
} catch (error) {
  // The plan's own refusals (a package nobody named, a lock file that lacks one) are sentences too.
  if (!(error instanceof Stop) && !(error instanceof ReleaseError)) throw error
  console.error(`pack-release: ${error.message}`)
  process.exitCode = 1
}
