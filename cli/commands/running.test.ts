import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { variableNames } from '../../src/api/variables.mjs'
import { EXIT } from '../errors'
import { homeOf } from '../host/testing'
import type { Io } from '../io'
import { run } from '../run'
import { versionLine } from './version'

/** `superglass serve` in the foreground, run in this process: how it ends. */

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-running-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** The signals a server in the foreground closes at. */
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const

/**
 * `superglass serve` started in this process, on the folder that these words of the command line name (one of
 * the case's own unless it hands others) and with these variables beside the helper's own: how its run ends,
 * a promise that is kept once it says that it is up, what it printed, and what it said on standard error.
 */
function serving(folder: string[] = ['--dir', path.join(root, 'diagrams')], env: NodeJS.ProcessEnv = {}): { served: ReturnType<typeof run>; up: Promise<void>; printed: string[]; errors: string[] } {
  const printed: string[] = []
  const errors: string[] = []
  let said: () => void = () => undefined
  const up = new Promise<void>((resolve) => {
    said = resolve
  })
  const io: Io = {
    out: (text) => {
      printed.push(text)
      if (text.startsWith('Superglass is running at ')) said()
    },
    err: (text) => {
      errors.push(text)
    },
    outBytes: () => undefined,
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1', ...env },
    cwd: root,
    home: homeOf(root),
  }
  return { served: run(['serve', '--port', '0', ...folder], io), up, printed, errors }
}

describe('a server in the foreground', () => {
  it('closes at the hang-up a closed terminal window sends, as it does at Ctrl+C', async () => {
    const { served, up } = serving()
    await up
    process.emit('SIGHUP', 'SIGHUP')
    const ended = await Promise.race([served, new Promise((resolve) => setTimeout(() => resolve('still serving after three seconds'), 3000))])
    // A server that did not hear it is ended the way it does hear, so that nothing of this case is left running.
    process.emit('SIGINT', 'SIGINT')
    await served
    expect(ended).toBe(EXIT.ok)
  })

  it('serves the folder that the variable names where no --dir is given, under today’s name before the earlier one', async () => {
    const [todays, earlier] = variableNames('DIR')
    /** The workspace that a server says it serves, started with these variables and no --dir, and ended as Ctrl+C ends one. */
    const workspaceSaid = async (env: NodeJS.ProcessEnv): Promise<string | undefined> => {
      const { served, up, printed } = serving([], env)
      await up
      process.emit('SIGINT', 'SIGINT')
      await served
      return /^ {2}Workspace {2}(.*)$/m.exec(printed.join('\n'))?.[1]
    }
    // The earlier name is set in each start, so that neither serves a folder of the machine.
    expect(await workspaceSaid({ [earlier]: path.join(root, 'of-before') })).toBe(path.join(root, 'of-before'))
    expect(await workspaceSaid({ [todays]: path.join(root, 'of-today'), [earlier]: path.join(root, 'of-before') })).toBe(path.join(root, 'of-today'))
  })

  it('says one line on standard error before its version, where a variable is set under both names to different values: both names, the one that is not used and no value; and its version alone where the earlier name alone is set, or where both names say the same', async () => {
    const [todays, earlier] = variableNames('DIR')
    const [first, other] = [path.join(root, 'said-first'), path.join(root, 'said-other')]
    /** What a server has said on standard error by the time it says that it is up, started with these variables and no --dir, and ended as Ctrl+C ends one. */
    const saidBeforeUp = async (env: NodeJS.ProcessEnv): Promise<string[]> => {
      const { served, up, errors } = serving([], env)
      await up
      const said = [...errors]
      process.emit('SIGINT', 'SIGINT')
      await served
      return said
    }
    // The earlier name is set in each start, so that none serves a folder of the machine.
    expect(await saidBeforeUp({ [todays]: first, [earlier]: other })).toEqual([`Note: ${todays} and ${earlier} are set to different values. ${earlier} is not used: take it out, or set it to the same value.`, versionLine()])
    expect(await saidBeforeUp({ [earlier]: other })).toEqual([versionLine()])
    expect(await saidBeforeUp({ [todays]: other, [earlier]: other })).toEqual([versionLine()])
  })

  it('hears a signal every time: one that comes while the server closes finds its listener, and does not end the process in the middle of the close', async () => {
    const { served, up } = serving()
    await up
    const heard = SIGNALS.map((signal) => process.listenerCount(signal))
    process.emit('SIGHUP', 'SIGHUP')
    // A closing terminal sends its hang-up twice, and a person presses Ctrl+C again: a signal nobody listens for ends a process at once.
    expect(SIGNALS.map((signal) => process.listenerCount(signal))).toEqual(heard)
    process.emit('SIGHUP', 'SIGHUP')
    expect(await served).toBe(EXIT.ok)
  })
})
