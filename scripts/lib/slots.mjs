// Machine-wide limits for the heavy tools of this project, so that many engineers (people or agents) working in
// one checkout cannot run the machine out of memory: a type check takes about 1.5 GB, a test run a few hundred
// megabytes a worker, an app with its browser about a gigabyte. Each tool takes a SLOT before it starts and gives
// it back when it ends; when every slot is taken it waits its turn.
//
//   import { takeSlot } from './lib/slots.mjs'
//   const release = await takeSlot('typecheck')   // waits while two type checks are already running
//   try { … } finally { release() }
//
// A slot is a folder, tmp/.slots/<kind>/<n>, made with mkdir (which either makes it or fails, never both for two
// processes at once) and holding the pid of its owner. A slot whose owner is no longer alive is taken back. The
// limits apply only while a wave shares the machine (the file tmp/.wave exists; see `sharedMachine` in
// vite.config.ts): with no such file `takeSlot` answers at once.
//
// It never waits for ever: after `waitMs` it goes ahead without a slot and says so in tmp/.slots/log, so a
// mistake here can slow work down but cannot stop it.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { NAME } from '../../src/name.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const DIR = path.join(ROOT, 'tmp', '.slots')

/**
 * The limits were found on a laptop of eighteen cores (2 type checks, 8 test runs, 6 browsers, 1 run of the browser
 * tests). A larger machine takes more in proportion to its cores, and never less than the laptop did.
 */
const CORES = os.availableParallelism()
const turns = (onTheLaptop, coresEach) => Math.max(onTheLaptop, Math.floor(CORES / coresEach))

/**
 * How many of each kind may run at once while the machine is shared, how long one waits for its turn before it
 * goes ahead without one (`waitMs`), and how long a turn may be kept before it is taken back from an owner that
 * is still alive (`holdMs`: a script that hangs must not keep a turn for ever).
 *
 * A browser waits half an hour, not five minutes: on a machine with no graphics card a headless browser draws
 * WebGL in software on about three cores, and once seventy-six engineers who each went ahead after
 * five minutes had forty browsers running on forty-eight cores, with every type check and test run three times
 * slower for it. The browser is the scarce thing there, so its limit holds.
 */
export const LIMITS = {
  typecheck: { max: turns(2, 8), waitMs: 240_000, holdMs: 600_000 },
  tests: { max: turns(8, 4), waitMs: 300_000, holdMs: 1_800_000 },
  browser: { max: turns(6, 4), waitMs: 1_800_000, holdMs: 1_200_000 },
  e2e: { max: turns(1, 24), waitMs: 1_800_000, holdMs: 2_400_000 },
}

/** Workers of one test run, or of one run of the browser tests, while the machine is shared: two on the laptop. */
export const SHARED_WORKERS = Math.max(2, Math.floor(CORES / 12))

/**
 * Fewer turns when memory is short: tmp/.slots/limits.json, `{ "typecheck": 1, "tests": 1, "browser": 2 }`, is read
 * at every look, so whoever watches the machine's memory can tighten the limits without stopping anybody.
 */
function maxNow(kind) {
  const usual = LIMITS[kind].max
  try {
    const wanted = JSON.parse(fs.readFileSync(path.join(DIR, 'limits.json'), 'utf8'))[kind]
    return Number.isInteger(wanted) && wanted >= 1 ? Math.min(usual, wanted) : usual
  } catch {
    return usual
  }
}

export function machineIsShared() {
  return fs.existsSync(path.join(ROOT, 'tmp', '.wave'))
}

function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    // EPERM: it exists and is somebody else's. ESRCH: it is gone.
    return error.code === 'EPERM'
  }
}

function log(line) {
  try {
    fs.mkdirSync(DIR, { recursive: true })
    fs.appendFileSync(path.join(DIR, 'log'), `${new Date().toTimeString().slice(0, 8)} ${line}\n`)
  } catch {
    // The log is a courtesy.
  }
}

/** Takes back a slot whose owner died without giving it back, or has kept it longer than a turn may last. */
function clearIfStale(dir, holdMs = Infinity) {
  try {
    const pid = Number(fs.readFileSync(path.join(dir, 'pid'), 'utf8'))
    if (Number.isInteger(pid) && pid > 0 && alive(pid)) {
      if (Date.now() - fs.statSync(dir).mtimeMs < holdMs) return
      log(`${path.basename(path.dirname(dir))}: turn ${path.basename(dir)} taken back from ${pid}, which kept it over ${Math.round(holdMs / 60000)} min`)
    }
  } catch {
    // No pid yet: the owner is between mkdir and writing it. Give it ten seconds before calling it stale.
    try {
      if (Date.now() - fs.statSync(dir).mtimeMs < 10_000) return
    } catch {
      return
    }
  }
  fs.rmSync(dir, { recursive: true, force: true })
}

function tryTake(kind, max) {
  const base = path.join(DIR, kind)
  fs.mkdirSync(base, { recursive: true })
  for (let n = 0; n < max; n++) {
    const dir = path.join(base, String(n))
    try {
      fs.mkdirSync(dir)
    } catch {
      clearIfStale(dir, LIMITS[kind]?.holdMs)
      continue
    }
    fs.writeFileSync(path.join(dir, 'pid'), String(process.pid))
    return dir
  }
  return null
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** What a tool that waits says once, on stderr, so that whoever started it knows what to do meanwhile. */
function waitingNote(kind, limit) {
  const head = `[${NAME.command}] waiting for a turn (${kind}): many engineers share this machine and at most ${maxNow(kind)} of these run at a time. It starts by itself when a turn is free`
  if (kind === 'browser' || kind === 'e2e') {
    return `${head}, which can take several minutes (${Math.round(limit.waitMs / 60000)} at the very most): let the command run on (a long timeout, or in the background) and do other work meanwhile; never start it again. Browsers are the scarce thing on this machine (no graphics card: each draws in software on about three cores): do in ONE run of a script what you can (several checks on one page), measure instead of taking pictures where a number answers, and ask a unit test where a test can answer.\n`
  }
  return `${head}, within ${Math.round(limit.waitMs / 60000)} minutes at the latest; give the command a longer timeout rather than starting it again.\n`
}

/**
 * Waits for a slot of this kind and answers the function that gives it back (safe to call twice; also called
 * when the process exits). `who` goes into the log when the wait was long.
 */
export async function takeSlot(kind, who = '') {
  const noop = () => {}
  if (!machineIsShared()) return noop
  const limit = LIMITS[kind]
  if (!limit) return noop
  const began = Date.now()
  let told = false
  for (;;) {
    let dir = null
    try {
      dir = tryTake(kind, maxNow(kind))
    } catch (error) {
      log(`${kind}: could not look for a slot (${error.message}); going ahead without one ${who}`)
      return noop
    }
    if (dir) {
      const waited = Date.now() - began
      if (waited > 20_000) log(`${kind}: waited ${Math.round(waited / 1000)} s for a slot ${who}`)
      let given = false
      const release = () => {
        if (given) return
        given = true
        try {
          fs.rmSync(dir, { recursive: true, force: true })
        } catch {
          // Whoever looks next finds its owner gone and takes it back.
        }
      }
      process.once('exit', release)
      return release
    }
    if (Date.now() - began > limit.waitMs) {
      log(`${kind}: no slot after ${Math.round(limit.waitMs / 1000)} s; going ahead without one ${who}`)
      return noop
    }
    if (!told && Date.now() - began > 8000) {
      told = true
      process.stderr.write(waitingNote(kind, limit))
    }
    await sleep(400 + Math.floor(Math.random() * 400))
  }
}

/** The same for a script that cannot wait asynchronously (a wrapper that spawns a tool and exits with its code). */
export function takeSlotSync(kind, who = '') {
  const noop = () => {}
  if (!machineIsShared()) return noop
  const limit = LIMITS[kind]
  if (!limit) return noop
  const began = Date.now()
  let told = false
  const pause = new Int32Array(new SharedArrayBuffer(4))
  for (;;) {
    let dir = null
    try {
      dir = tryTake(kind, maxNow(kind))
    } catch {
      return noop
    }
    if (dir) {
      const waited = Date.now() - began
      if (waited > 20_000) log(`${kind}: waited ${Math.round(waited / 1000)} s for a slot ${who}`)
      let given = false
      const release = () => {
        if (given) return
        given = true
        try {
          fs.rmSync(dir, { recursive: true, force: true })
        } catch {
          // As above.
        }
      }
      process.once('exit', release)
      return release
    }
    if (Date.now() - began > limit.waitMs) {
      log(`${kind}: no slot after ${Math.round(limit.waitMs / 1000)} s; going ahead without one ${who}`)
      return noop
    }
    if (!told && Date.now() - began > 8000) {
      told = true
      process.stderr.write(waitingNote(kind, limit))
    }
    Atomics.wait(pause, 0, 0, 400 + Math.floor(Math.random() * 400))
  }
}
