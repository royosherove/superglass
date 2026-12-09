import { spawn } from 'node:child_process'
import { withoutKeys } from '../server/agent/harnesses'
import { variableValue } from '../src/api/variables.mjs'

/**
 * Opens an address in the person's default browser. Best effort: on a machine with no desktop nothing
 * happens, which is why every caller also prints the address.
 *
 * The system's opener is handed the environment without the keys in it (`withoutKeys`): where no browser
 * runs yet, the browser it starts would keep whatever it was handed, and a browser needs no agent's key.
 *
 * `SUPERGLASS_NO_BROWSER=1` turns it off everywhere (tests, CI, remote sessions). `start` is what starts the
 * opener: a case hands its own, so that no case opens a browser.
 */
export function openInBrowser(url: string, env: NodeJS.ProcessEnv = process.env, start: typeof spawn = spawn): boolean {
  const switchedOff = variableValue(env, 'NO_BROWSER')
  if (switchedOff && switchedOff !== '0') return false
  // Only web addresses are ever handed to the system's opener.
  if (!/^https?:\/\//i.test(url)) return false
  const [command, args] =
    process.platform === 'darwin'
      ? ['open', [url]]
      : process.platform === 'win32'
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
