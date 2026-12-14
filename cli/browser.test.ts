import type { spawn } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { openInBrowser, openerIsOff } from './browser'

const MARKER = 'placeholder-marker-not-a-key-0011'

/** What the opener was started with, and a child that does nothing: no case opens a browser. */
function started(): { calls: Array<{ command: string; args: readonly string[]; env: NodeJS.ProcessEnv | undefined }>; start: typeof spawn } {
  const calls: Array<{ command: string; args: readonly string[]; env: NodeJS.ProcessEnv | undefined }> = []
  const start = ((command: string, args: readonly string[], options: { env?: NodeJS.ProcessEnv }) => {
    calls.push({ command, args, env: options.env })
    return { on: () => undefined, unref: () => undefined }
  }) as unknown as typeof spawn
  return { calls, start }
}

describe("the system's opener of the browser", () => {
  it('is handed the environment without the keys in it: a browser needs none, and would keep what it was handed', () => {
    const { calls, start } = started()
    const env = { PATH: '/bin', DISPLAY: ':0', ANTHROPIC_API_KEY: MARKER, GITHUB_TOKEN: MARKER, CLIENT_SECRET: MARKER, KIRO_API_KEY: MARKER, AWS_SESSION_TOKEN: 'part-of-a-role' }
    expect(openInBrowser('http://127.0.0.1:4317/', env, start)).toBe(true)
    expect(calls).toHaveLength(1)
    expect(calls[0].env).toEqual({ PATH: '/bin', DISPLAY: ':0', AWS_SESSION_TOKEN: 'part-of-a-role' })
  })

  it('is not started for what is no web address, and not where the variable that switches it off is set', () => {
    const { calls, start } = started()
    expect(openInBrowser('file:///etc/passwd', {}, start)).toBe(false)
    expect(openInBrowser('http://127.0.0.1:4317/', { SUPERGLASS_NO_BROWSER: '1' }, start)).toBe(false)
    expect(calls).toEqual([])
  })

  it('on Windows is not started for an address with a mark that cmd reads as its own', () => {
    const { calls, start } = started()
    for (const address of ['http://127.0.0.1:4317/a|b/?doc=x', 'http://127.0.0.1:4317/%USERNAME%/?doc=x', 'http://127.0.0.1:4317/a<b>c', 'http://127.0.0.1:4317/a^b', 'http://127.0.0.1:4317/a"b', 'http://127.0.0.1:4317/?doc=100%']) {
      expect(openInBrowser(address, {}, start, 'win32'), address).toBe(false)
    }
    expect(calls).toEqual([])
  })

  it('on Windows hands cmd an address that the app makes, its & marked for cmd', () => {
    const { calls, start } = started()
    expect(openInBrowser('http://127.0.0.1:4317/?doc=my%20flow&view=story', {}, start, 'win32')).toBe(true)
    expect(calls.map(({ command, args }) => [command, ...args])).toEqual([['cmd', '/c', 'start', '""', 'http://127.0.0.1:4317/?doc=my%20flow^&view=story']])
  })

  it('on macOS and Linux hands the opener any web address as its one argument', () => {
    const { calls, start } = started()
    expect(openInBrowser('http://127.0.0.1:4317/a|b/?doc=x', {}, start, 'darwin')).toBe(true)
    expect(openInBrowser('http://127.0.0.1:4317/%USERNAME%/?doc=x', {}, start, 'linux')).toBe(true)
    expect(calls.map(({ command, args }) => [command, ...args])).toEqual([
      ['open', 'http://127.0.0.1:4317/a|b/?doc=x'],
      ['xdg-open', 'http://127.0.0.1:4317/%USERNAME%/?doc=x'],
    ])
  })

  it('is off where its variable is set to anything but 0, and on where it is not set', () => {
    expect(openerIsOff({ SUPERGLASS_NO_BROWSER: '1' })).toBe(true)
    expect(openerIsOff({ SUPERGLASS_NO_BROWSER: 'yes' })).toBe(true)
    expect(openerIsOff({ SUPERGLASS_NO_BROWSER: '0' })).toBe(false)
    expect(openerIsOff({ SUPERGLASS_NO_BROWSER: '' })).toBe(false)
    expect(openerIsOff({})).toBe(false)
  })
})
