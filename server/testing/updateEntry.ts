import { cpSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { request } from 'node:http'
import { processIo } from '../../cli/io'
import { run } from '../../cli/run'
import { FIRST_MS } from '../../cli/update/daily'
import { layAs, npmError, standInNpm } from '../../cli/update/npmStandIn'
import type { Instead } from '../../cli/update/npmStandIn'

/**
 * The command line with a registry and an npm of the test's own, for the browser test of Update and restart
 * (e2e/update-press.spec.ts). The variable UPDATE_ENTRY names a file that says how both answer; it is read at each
 * run of the stand-in npm. The first question of a server comes a second after it stands, not a minute. No npm is
 * started and no network is asked, and a process that is left behind ends by itself.
 */
interface Says {
  /** The address of the stand-in registry, on this computer. */
  registry: string
  /** The folder of the copy that npm lays. */
  lays: string
  /** npm fails as where it does not find the version. */
  fails?: boolean
  /** npm waits for as long as this file is there. */
  waits: string
}

const ENDS_AFTER_MS = 5 * 60_000
const said = (): Says => JSON.parse(readFileSync(process.env.UPDATE_ENTRY!, 'utf8')) as Says

const npm: Instead = async (asked) => {
  const { lays, fails, waits } = said()
  while (existsSync(waits) && asked.gone?.aborted !== true) await new Promise((done) => setTimeout(done, 50))
  if (asked.gone?.aborted === true) return { by: 'called-off', code: null, out: '', tail: '' }
  if (fails) return npmError('E404')
  // The made-up copy with the link of its command, and the test's own copy in its place.
  const folder = layAs(asked)
  rmSync(folder, { recursive: true, force: true })
  cpSync(lays, folder, { recursive: true })
  return { by: 'itself', code: 0, out: '', tail: '' }
}

/** The wait for the first question, the first timer of its length, is a second, on the clock too. */
const [timer, clock] = [globalThis.setTimeout, Date.now]
let [ahead, waits] = [0, false]
Date.now = () => clock() + ahead
globalThis.setTimeout = ((heard: () => void, ms?: number) =>
  // A moment may go by between the two readings of the clock that this wait is reckoned from.
  ms !== undefined && ms <= FIRST_MS && ms > FIRST_MS - 1000 && !waits && (waits = true)
    ? timer(() => {
        ahead += FIRST_MS
        heard()
      }, 1000)
    : timer(heard, ms)) as typeof setTimeout

timer(() => process.exit(1), ENDS_AFTER_MS).unref()
const parts = process.env.UPDATE_ENTRY === undefined ? {} : { registry: { address: said().registry, dial: request }, installer: standInNpm({ first: npm, second: npm }).run }
run(process.argv.slice(2), { ...processIo(), ...parts }).then(
  (code) => process.stdout.write('', () => process.exit(code)),
  (error: unknown) => {
    console.error(error)
    process.exit(1)
  },
)
