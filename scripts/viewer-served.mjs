#!/usr/bin/env node
/**
 * Says in one line whether the viewer of embedded diagrams that a site serves is the build of this checkout:
 *
 *   node scripts/viewer-served.mjs <folder | address | --public> [--built <file>]
 *
 * The site is a folder laid as the Pages workflow lays it (the line at its root, index.html, and the viewer
 * under its path), the address of such a site, or --public: the site that serves the viewer, by the one file
 * that types its address. The script reads the line at the root (it names the ref and the commit that the
 * viewer was built at) and the sha256 of the viewer, and holds them against the commit at HEAD of this checkout
 * and against the viewer that was built here, dist/v1/viewer.min.js, or the file that --built names. A built
 * file is held as it stands, whatever commit built it.
 *
 * It only reads: it writes no file, builds nothing and starts nothing but git, which is handed a list of
 * arguments and, of what the site says, a commit of 40 small hexadecimal letters alone. git is started without
 * the GIT_DIR and GIT_WORK_TREE of the shell, so that it reads this checkout, and each of its calls has a bound
 * of time. What the site says is read to a bound, and printed only through a sieve of letters, digits, dot,
 * dash, underscore and slash.
 *
 * An address is asked over https, or over plain http where it is 127.0.0.1 or localhost; one with a name and a
 * password, a query or a fragment is refused. Each file is asked once, by its name, with a bound of time. The
 * check of the certificate is set in the asking itself, and no variable of the environment is read. No
 * redirect is followed: one is NOT THERE. A file is asked unpacked (accept-encoding: identity), so the bytes
 * that are counted and hashed as they come are the bytes of the file; an answer that comes packed all the
 * same is NOT THERE, and nothing is unpacked.
 *
 * It says one line and ends with the code of its answer. Each of the four answers ends with the commit of
 * this checkout that the site was held against, by its first twelve letters:
 *   0  THE SAME      the served viewer has the bytes of the built file, or, where no built file stands, the
 *                    line names the commit of this checkout: the word of the site about its own commit, with
 *                    no bytes compared
 *   1  OLDER         the commit named is an ancestor of the commit of this checkout: by so many commits
 *   2  NOT THE SAME  the bytes differ, or no built file stands, and the commits cannot be counted
 *   3  NOT THERE     the line at the root or the viewer does not answer with 200 within its bounds, is no plain
 *                    file of the folder, or the line is not the line that the workflow writes
 *   4  it was used wrongly, the address is refused, this folder is no checkout, or git does not answer in time
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, realpathSync, statSync } from 'node:fs'
import { request as askPlain } from 'node:http'
import { request as askSecure } from 'node:https'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { BLOCK_CONTRACT, VIEWER_BASE, VIEWER_FILE } from '../src/embed/block/blockAddress.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const ROOT_LINE_FILE = 'index.html'
const VIEWER_PATH = `${BLOCK_CONTRACT}/${VIEWER_FILE}`

/** The most bytes that are read of the line at the root. The workflow writes a few hundred. */
export const ROOT_LINE_BOUND = 4096
/** The most bytes that are read of a viewer, served or built: over the budget of the written file, under twice it. */
export const VIEWER_BOUND = 16_000_000
/** The most letters that are printed of a text that the site sent. */
const SHOWN_BOUND = 255
/** The most seconds that the asking of a file may take, from its first byte sent to its last byte read. */
const SECONDS = { [ROOT_LINE_FILE]: 20, [VIEWER_PATH]: 120 }
/** The most seconds that one call of git may take. */
const GIT_SECONDS = 20
/** The variables by which a shell hands git another repository than the folder it is started in. */
const GIT_ELSEWHERE = ['GIT_DIR', 'GIT_WORK_TREE']
/** The word that stands for the site that serves the viewer. */
const PUBLIC = '--public'

export const CODES = { same: 0, older: 1, notTheSame: 2, notThere: 3, usedWrongly: 4 }
const HEADS = { same: 'THE SAME', older: 'OLDER', notTheSame: 'NOT THE SAME', notThere: 'NOT THERE' }

const USAGE = [
  'Usage: node scripts/viewer-served.mjs <folder | address | --public> [--built <file>]',
  'Says in one line whether the viewer that a site serves is the build of this checkout: THE SAME (code 0), OLDER by so many commits (1), NOT THE SAME (2) or NOT THERE (3).',
  'The site is a folder laid as the Pages workflow lays it (index.html and the viewer under its path), the address of such a site, or --public: the site that serves the viewer.',
  `The site is held against the commit at HEAD and against dist/${VIEWER_PATH}, or the file that --built names. A built file is held as it stands, whatever commit built it.`,
  'Where no built file stands, THE SAME and OLDER are what the line of the site says of its own commit: no bytes are compared.',
  'It only reads.',
].join(' ')

const COMMIT = /^[0-9a-f]{40}$/
const SIEVED = `[A-Za-z0-9._/-]{1,${SHOWN_BOUND}}`
const ROOT_LINE = new RegExp(
  `^<!doctype html><meta charset="utf-8"><title>(${SIEVED})</title><p>The viewer of the embedded diagrams of \\1 is served here as (${SIEVED}), built at (${SIEVED}) from the commit ([0-9a-f]{40})\\.</p>\\n$`,
)

/** Why a site does not serve the viewer: what is so of one of its files, said after the name of the file and NOT THERE. */
class NotThere extends Error {}

/** A call of git that did not end within its seconds. */
class GitLate extends Error {}

/** A text that a site sent, as it may be printed: to a bound of length, every mark that is no letter, digit, dot, dash, underscore or slash as a question mark. */
export function shown(text) {
  return text.slice(0, SHOWN_BOUND).replace(/[^A-Za-z0-9._/-]/g, '?')
}

/** The ref and the commit that the line at the root of a site names, or null where the text is not the line that the Pages workflow writes for the viewer. */
export function rootLine(text) {
  const [, , path, ref, commit] = ROOT_LINE.exec(text) ?? []
  return path === VIEWER_PATH ? { ref, commit } : null
}

/** Hands each chunk on as it comes and counts its bytes; the reading ends past the bound. */
async function readWithin(chunks, bound, take) {
  let bytes = 0
  for await (const chunk of chunks) {
    bytes += chunk.length
    if (bytes > bound) throw new NotThere(`is longer than ${bound} bytes`)
    take(chunk)
  }
  return bytes
}

/** Reads a file of a site by its path to a bound, and says the path with whatever stops the reading. */
async function readFileOf(open, path, bound, take) {
  try {
    return await readWithin(await open(path), bound, take)
  } catch (error) {
    throw new NotThere(`${path} ${error instanceof NotThere ? error.message : `cannot be read (${shown(String(error?.code))})`}`)
  }
}

/**
 * What a site serves: the ref and the commit that the line at its root names, and the bytes and the sha256 of
 * its viewer. `open` gives the chunks of a file of the site by its path.
 */
async function readSite(open) {
  const parts = []
  await readFileOf(open, ROOT_LINE_FILE, ROOT_LINE_BOUND, (chunk) => parts.push(chunk))
  const line = rootLine(Buffer.concat(parts).toString('latin1'))
  if (!line) throw new NotThere(`${ROOT_LINE_FILE} is not the line that the Pages workflow writes`)
  const hash = createHash('sha256')
  try {
    const bytes = await readFileOf(open, VIEWER_PATH, VIEWER_BOUND, (chunk) => hash.update(chunk))
    return { ...line, bytes, sha256: hash.digest('hex') }
  } catch (error) {
    if (!(error instanceof NotThere)) throw error
    throw new NotThere(`${error.message}. The line at the root names ${shown(line.ref)} and the commit ${line.commit}`)
  }
}

/** A file that may be opened: a plain file, whatever link leads to it. A pipe, a device or a folder is not there, since the opening of one may wait without end. */
function plainFile(file) {
  if (!statSync(file).isFile()) throw new NotThere('is no plain file')
  return file
}

/** Whether a file stands outside a folder, once every link on the way to each of the two is followed. */
function leaves(folder, file) {
  const way = relative(realpathSync(folder), realpathSync(file))
  return way === '..' || way.startsWith(`..${sep}`) || isAbsolute(way)
}

/** The files of a folder that is laid as the workflow lays the site: plain files that stand inside it. */
const laidFolder = (folder) => async (path) => {
  const file = plainFile(resolve(folder, path))
  if (leaves(folder, file)) throw new NotThere('is reached by a link that leaves the folder')
  return createReadStream(file)
}

/**
 * Asks an address once and gives the chunks of its answer as they come, for an answer of 200 that is not
 * packed. Any other answer is ended and is not there: a redirect too, which is never followed, and an answer
 * that does not come whole within its seconds.
 */
function askOnce(address, seconds) {
  return new Promise((chunks, refuse) => {
    const end = (answer, why) => {
      answer.destroy()
      refuse(new NotThere(why))
    }
    const request = (address.startsWith('https:') ? askSecure : askPlain)(address, { agent: false, rejectUnauthorized: true, headers: { 'accept-encoding': 'identity' } }, (answer) => {
      const { statusCode: status, headers } = answer
      late.answer = answer
      answer.once('close', () => clearTimeout(late.timer))
      if (status >= 300 && status < 400) end(answer, `answers with a redirect (${status}), which is not followed`)
      else if (status !== 200) end(answer, `answers ${status}`)
      else if ((headers['content-encoding'] ?? 'identity') !== 'identity') end(answer, 'comes packed though it was asked unpacked')
      else chunks(answer)
    })
    // An answer that is let go without a word (a 101) leaves nothing to end, so the wait itself is refused too: every asking ends.
    const tooLate = () => {
      const why = new NotThere(`does not answer whole within ${seconds} seconds`)
      late.answer.destroy(why)
      refuse(why)
    }
    const late = { answer: request, timer: setTimeout(tooLate, seconds * 1000) }
    request.on('error', (error) => {
      clearTimeout(late.timer)
      refuse(error)
    })
    request.end()
  })
}

/** The files of a site by its address, each asked by the function that is handed. */
const servedAt = (base, ask) => (path) => ask(`${base}/${path}`, SECONDS[path])

/** The address of a site without the slashes at its end, or null where it is not one that is asked. */
function baseOf(address) {
  if (!URL.canParse(address) || /[?#]/.test(address)) return null
  const { protocol, hostname, username, password, origin, pathname } = new URL(address)
  const thisMachine = protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(hostname)
  if ((protocol !== 'https:' && !thisMachine) || username || password) return null
  return origin + pathname.replace(/\/+$/, '')
}

/** The files of the site that an argument names, or null where it is an address that is refused. */
function siteAt(where, ask) {
  if (where === PUBLIC) return servedAt(VIEWER_BASE, ask)
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(where)) return laidFolder(where)
  const base = baseOf(where)
  return base && servedAt(base, ask)
}

/** Asks git of a checkout, in the environment of the shell but for what would name another repository, within a bound of time. */
function git(checkout, args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !GIT_ELSEWHERE.includes(name)))
  const { status, stdout, error } = spawnSync('git', args, { cwd: checkout, env, timeout: GIT_SECONDS * 1000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  if (error?.code === 'ETIMEDOUT') throw new GitLate()
  return { ok: status === 0, out: (stdout ?? '').trim() }
}

/** The commit at HEAD of a checkout, or null where the folder is no checkout with a commit. */
function headOf(checkout) {
  const { ok, out } = git(checkout, ['rev-parse', '--verify', 'HEAD^{commit}'])
  return ok && COMMIT.test(out) ? out : null
}

/**
 * How many commits lie between the commit that a site names and the commit held against: nought for the commit
 * itself, a count where the first is an ancestor of the second, and otherwise the words that say why nothing
 * is counted.
 */
export function commitsBetween(checkout, named, head) {
  if (!COMMIT.test(named) || !COMMIT.test(head)) throw new TypeError('git is handed a commit of 40 small hexadecimal letters and nothing else.')
  if (named === head) return 0
  if (!git(checkout, ['cat-file', '-e', `${named}^{commit}`]).ok) return 'is not known in this checkout'
  if (!git(checkout, ['merge-base', '--is-ancestor', named, head]).ok) return 'is no ancestor of the commit of this checkout'
  return Number(git(checkout, ['rev-list', '--count', `${named}..${head}`]).out)
}

const commits = (count) => (count === 1 ? '1 commit' : `${count} commits`)

/** The end of each of the four answers: the commit of the checkout that the site was held against, by its first twelve letters. */
const heldAgainst = (head) => `Held against the commit ${head.slice(0, 12)} of this checkout.`

/**
 * The answer, from what the site serves, the sha256 of the built file (null where none stands), what
 * `commitsBetween` said of the commit that the site names, and the commit of the checkout.
 */
function answer(site, builtSha256, between, head) {
  const say = (kind, why) => ({
    line: `${HEADS[kind]}: ${why}. Served: ${VIEWER_PATH}, ${site.bytes} bytes, sha256 ${site.sha256}, built at ${shown(site.ref)} from the commit ${site.commit}. ${heldAgainst(head)}`,
    code: CODES[kind],
  })
  const uncounted = typeof between === 'string'
  if (builtSha256 === site.sha256) {
    if (uncounted) return say('same', `the built file here has the same bytes; the commit named ${between}, so no commits are counted`)
    if (between === 0) return say('same', 'the built file here has the same bytes, and the commit named is the commit of this checkout')
    return say('same', `the built file here has the same bytes: the ${commits(between)} since changed nothing of the viewer`)
  }
  if (builtSha256 === null) {
    if (uncounted) return say('notTheSame', `no built file stands here and the commit named ${between}: build the viewer here to hold its bytes against the site`)
    if (between === 0) return say('same', 'by the line of the site, which names the commit of this checkout; no built file stands here to compare')
    return say('older', `by ${commits(between)}, by the line of the site; no built file stands here to compare`)
  }
  if (uncounted) return say('notTheSame', `the built file here has other bytes and the commit named ${between}, so no commits are counted`)
  if (between === 0) return say('notTheSame', 'the commit named is the commit of this checkout, and the built file here has other bytes: it may be the build of another commit')
  return say('older', `by ${commits(between)}, and the built file here has other bytes`)
}

/** The place of the site and the built file that the arguments name, or null where they are not as the usage says. */
function asked(args) {
  const rest = [...args]
  const at = rest.indexOf('--built')
  const built = at < 0 ? [] : rest.splice(at, 2).slice(1)
  if (rest.length !== 1 || (rest[0].startsWith('--') && rest[0] !== PUBLIC) || (at >= 0 && built.length !== 1)) return null
  return { where: rest[0], built: built[0] }
}

/** The sha256 of the built file to hold against, read to the bound of a served viewer: of the named one, which must stand, or of the checkout's own, or null where that does not stand. */
async function builtSha256(checkout, named) {
  const file = named ?? resolve(checkout, 'dist', VIEWER_PATH)
  if (!named && !existsSync(file)) return null
  const hash = createHash('sha256')
  await readWithin(createReadStream(plainFile(file)), VIEWER_BOUND, (chunk) => hash.update(chunk))
  return hash.digest('hex')
}

const usedWrongly = (line) => ({ line, code: CODES.usedWrongly })

/** What `said` says, where every call of git ends within its seconds. */
async function saidWithGit(args, checkout, ask) {
  const names = asked(args)
  if (!names) return usedWrongly(USAGE)
  const open = siteAt(names.where, ask)
  if (!open) return usedWrongly('The address is refused: https alone, or http for 127.0.0.1 and localhost, with no name and password, no query and no fragment.')
  const head = headOf(checkout)
  if (!head) return usedWrongly('This folder is no checkout of a repository with a commit: nothing to hold the site against.')
  let built
  try {
    built = await builtSha256(checkout, names.built)
  } catch {
    return usedWrongly('The built file cannot be read as a viewer: it does not stand, it is no plain file, or it is longer than a served viewer may be.')
  }
  try {
    const site = await readSite(open)
    return answer(site, built, commitsBetween(checkout, site.commit, head), head)
  } catch (error) {
    if (!(error instanceof NotThere)) throw error
    return { line: `${HEADS.notThere}: ${error.message}. ${heldAgainst(head)}`, code: CODES.notThere }
  }
}

/**
 * The one line that the script says for its arguments, and the code that it ends with. The site is held against
 * the checkout that the script stands in, and an address is asked by `askOnce`, unless others are handed.
 */
export async function said(args, checkout = ROOT, ask = askOnce) {
  try {
    return await saidWithGit(args, checkout, ask)
  } catch (error) {
    if (!(error instanceof GitLate)) throw error
    return usedWrongly(`git does not answer within ${GIT_SECONDS} seconds: nothing is held against the site.`)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { line, code } = await said(process.argv.slice(2))
  console.log(line)
  process.exitCode = code
}
