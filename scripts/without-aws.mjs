#!/usr/bin/env node
// Runs a short list of the unit tests in a copy of the app that does not hold the folder builtin/aws: what the app
// shows and says where that pack is not there. The list is ./without-aws.table.json; each of its rows says why its
// files are in it. It is started by hand, by no hook and by no workflow.
//
//   npm run test:without-aws                 lays the copy under the folder of temporary files
//   npm run test:without-aws -- <folder>     lays it in that folder, which must be there
//
// The copy is a new folder: the files that git tracks and the new ones that it does not ignore, as they are now,
// and a copy of node_modules, about 500 MB for a minute. When the tests have ended the copy is removed, and nothing else.
// Ends with 0 when every test passed, else with 1.
import { spawnSync } from 'node:child_process'
import { constants, cpSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const LEFT_OUT = 'builtin/aws/'

/** The files of the checkout that a copy is made of, as paths from its root. */
function filesOfCheckout() {
  const listed = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 2 ** 28 })
  if (listed.status !== 0) throw new Error(`The files of the checkout could not be listed: ${listed.error?.message ?? listed.stderr.trim()}`)
  // A file that git tracks and that was removed here is still listed.
  return listed.stdout.split('\0').filter((file) => file !== '' && existsSync(join(ROOT, file)))
}

function layCopy(copy) {
  for (const file of filesOfCheckout()) if (!file.startsWith(LEFT_OUT)) cpSync(join(ROOT, file), join(copy, file))
  // No link to it: Vite reads no file outside the folder it runs in. Its caches (.vite and the like) stay behind.
  const packages = realpathSync(join(ROOT, 'node_modules'))
  const isCache = (from) => /^\.(?!bin$|package-lock\.json$)/.test(relative(packages, from))
  cpSync(packages, join(copy, 'node_modules'), { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE, filter: (from) => !isCache(from) })
}

function runTests(copy) {
  const files = JSON.parse(readFileSync(join(copy, 'scripts/without-aws.table.json'), 'utf8')).flatMap((row) => row.files)
  // Vitest passes by a file that is not there, and runs every test when it is handed none.
  const gone = files.filter((file) => !existsSync(join(copy, file)))
  if (files.length === 0 || gone.length > 0) throw new Error(gone.length > 0 ? `Named in scripts/without-aws.table.json and not there: ${gone.join(', ')}` : 'scripts/without-aws.table.json names no file.')
  console.log(`${files.length} files of unit tests, in a copy without ${LEFT_OUT}`)
  return spawnSync(process.execPath, [join(copy, 'node_modules/vitest/vitest.mjs'), 'run', ...files], { cwd: copy, stdio: 'inherit' }).status ?? 1
}

const [folder = tmpdir()] = process.argv.slice(2)
if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory()) {
  console.error(`There is no folder ${folder}. Give one that is there, or none.`)
  process.exit(1)
}
// Ctrl+C ends the tests; the copy is still removed.
process.on('SIGINT', () => {})
const copy = mkdtempSync(join(realpathSync(resolve(folder)), 'without-aws-'))
try {
  layCopy(copy)
  process.exitCode = runTests(copy) === 0 ? 0 : 1
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  rmSync(copy, { recursive: true, force: true })
}
