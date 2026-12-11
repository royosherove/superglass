import { mkdtemp, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { startedIn } from './io'

/**
 * The command line asks where the process stands while it loads. Where the system cannot name that folder, the
 * command ends in one line and no trace.
 */

/** What is written on standard error and how the process is ended while the folder is asked for. */
function asked(): { said: string[]; exits: unknown[] } {
  const said: string[] = []
  const exits: unknown[] = []
  vi.spyOn(process.stderr, 'write').mockImplementation((text) => {
    said.push(String(text))
    return true
  })
  vi.spyOn(process, 'exit').mockImplementation((code) => {
    exits.push(code)
    throw new Error('the process ended')
  })
  expect(() => startedIn()).toThrow('the process ended')
  return { said, exits }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the folder that the command was started in', () => {
  it('is the folder that the process stands in', () => {
    expect(startedIn()).toBe(process.cwd())
  })

  it.each([
    ['ERANGE', 'superglass: The folder that the command runs in cannot be named: its path is longer than the system gives. Run the command from another folder.\n'],
    ['ENAMETOOLONG', 'superglass: The folder that the command runs in cannot be named: its path is longer than the system gives. Run the command from another folder.\n'],
    ['ENOENT', 'superglass: The folder that the command runs in cannot be named: it is no longer there. Run the command from another folder.\n'],
    ['EIO', 'superglass: The folder that the command runs in cannot be named. Run the command from another folder.\n'],
  ])('ends the command in one line and exit 1 where the system does not name the folder (%s)', (code, line) => {
    vi.spyOn(process, 'cwd').mockImplementation(() => {
      throw Object.assign(new Error(`${code}: process.cwd failed`), { code })
    })
    expect(asked()).toEqual({ said: [line], exits: [1] })
  })

  it('ends so where the folder that the process stands in is gone', async () => {
    const stands = await mkdtemp(path.join(tmpdir(), 'started-in-'))
    const started = process.cwd()
    process.chdir(stands)
    try {
      await rmdir(stands)
      expect(asked()).toEqual({ said: ['superglass: The folder that the command runs in cannot be named: it is no longer there. Run the command from another folder.\n'], exits: [1] })
    } finally {
      process.chdir(started)
    }
  })
})
