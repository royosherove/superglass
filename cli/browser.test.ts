import type { spawn } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { openInBrowser } from './browser'

const MARKER = 'placeholder-marker-not-a-key-0011'

/** What the opener was started with, and a child that does nothing: no case opens a browser. */
function started(): { calls: Array<{ command: string; env: NodeJS.ProcessEnv | undefined }>; start: typeof spawn } {
  const calls: Array<{ command: string; env: NodeJS.ProcessEnv | undefined }> = []
  const start = ((command: string, _args: readonly string[], options: { env?: NodeJS.ProcessEnv }) => {
    calls.push({ command, env: options.env })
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
})
