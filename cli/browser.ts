import { spawn } from 'node:child_process'
import { withoutKeys } from '../server/agent/harnesses'
import { variableValue } from '../src/api/variables.mjs'

/** A mark that `cmd` reads as its own: a pipe, a redirection, its escape, a quotation mark, or a `%` that begins no escape of an address. */
const MARK_OF_CMD = /[|<>^"]|%(?![0-9a-f]{2})/i

/** Whether the variable that turns the opener off is set: then nothing is opened, and whoever opens asks the server nothing either. */
export function openerIsOff(env: NodeJS.ProcessEnv): boolean {
  const switchedOff = variableValue(env, 'NO_BROWSER')
  return Boolean(switchedOff) && switchedOff !== '0'
}

/**
 * Opens an address in the person's default browser. Best effort: on a machine with no desktop nothing
 * happens, which is why every caller also prints the address.
 *
 * The system's opener is handed the environment without the keys in it (`withoutKeys`): where no browser
 * runs yet, the browser it starts would keep whatever it was handed, and a browser needs no agent's key.
 *
 * `SUPERGLASS_NO_BROWSER=1` turns it off everywhere (tests, CI, remote sessions). `start` is what starts the
 * opener: a case hands its own, so that no case opens a browser.
 *
 * On Windows the opener is `cmd`, which reads some marks as its own: an address that holds one is not opened.
 */
export function openInBrowser(url: string, env: NodeJS.ProcessEnv = process.env, start: typeof spawn = spawn, platform: NodeJS.Platform = process.platform): boolean {
  if (openerIsOff(env)) return false
  // Only web addresses are ever handed to the system's opener.
  if (!/^https?:\/\//i.test(url)) return false
  if (platform === 'win32' && MARK_OF_CMD.test(url)) return false
  const [command, args] =
    platform === 'darwin'
      ? ['open', [url]]
      : platform === 'win32'
        ? ['cmd', ['/c', 'start', '""', url.replace(/&/g, '^&')]]
        : ['xdg-open', [url]]
  try {
    const child = start(command, args, { stdio: 'ignore', detached: true, env: withoutKeys(env) })
    child.on('error', () => undefined)
    child.unref()
    return true
  } catch {
    return false
  }
}
