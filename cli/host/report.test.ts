import { describe, expect, it } from 'vitest'
import { EXIT } from '../errors'
import type { Report } from './checks'
import { reportText } from './report'

const REPORT: Report = {
  url: 'http://127.0.0.1:4317',
  running: true,
  here: true,
  checks: [
    { id: 'server', status: 'ok', says: 'The server answers at http://127.0.0.1:4317' },
    { id: 'page', status: 'no', says: 'The page is not built.' },
    { id: 'tools', status: '?', says: 'The tools cannot be seen from here' },
  ],
  reach: 'Reached from: this computer only.',
  exit: EXIT.failed,
}

describe('doctor’s report as lines', () => {
  it('prints one line a thing, each beginning ok, no or ?, the says of all at one column', () => {
    expect(reportText(REPORT).split('\n').slice(0, 3)).toEqual(['ok   The server answers at http://127.0.0.1:4317', 'no   The page is not built.', '?    The tools cannot be seen from here'])
  })

  it('says in one line what only a server tells, where none answers, and keeps every other line', () => {
    const ids = ['command', 'server', 'page', 'workspace', 'writable', 'tools', 'agent', 'trial', 'pictures']
    const none: Report = { ...REPORT, running: false, here: false, checks: ids.map((id) => ({ id, status: '?', says: `the line of ${id}` })) }
    expect(reportText(none).split('\n').slice(0, -2)).toEqual([
      '?    the line of command',
      '?    the line of server',
      '?    The page, the workspace, the tools and the agent: not known until a server answers',
      '?    the line of trial',
      '?    the line of pictures',
    ])
  })

  it('ends, after an empty line, with who can reach the app', () => {
    expect(reportText(REPORT).split('\n').slice(-2)).toEqual(['', 'Reached from: this computer only.'])
    expect(reportText({ ...REPORT, checks: [] })).toBe('\nReached from: this computer only.')
  })
})
