import { describe, expect, it } from 'vitest'
import { EXPORT_WHATS } from '../../server/render'
import { formatList, WHAT_ORDER } from '../export/dialog/formats'
import { AGENT_WAYS, agentWayOf } from './agentWays'

/**
 * The commands that open a window which saves a file at one key or one press. No action opens such a window on
 * the page of a person: each row names the tool that takes an agent to the same end, or says that no door makes
 * what the window makes. The two commands of the flags stand here too: the page alone keeps the flags.
 */
const BY_THE_EXPORT_TOOL = ['file.export', 'story.export', 'deliver.document'] as const

const OF_THE_PAGE = ['flags.next', 'flags.clear'] as const

describe('the table of ways: a window that saves a file', () => {
  it.each(BY_THE_EXPORT_TOOL)('%s answers the tool that exports, which the chat of the app does not have, and is not owed', (id) => {
    expect(agentWayOf(id)).toEqual({ tool: 'export_diagram', chat: false })
    expect(Object.keys(AGENT_WAYS.owed)).not.toContain(id)
  })

  it.each(WHAT_ORDER)('the tool makes every format that the Export window lists for the entry %s', (what) => {
    const listed = formatList(what).map((format) => format.id)
    expect(listed).not.toEqual([])
    expect(listed.filter((format) => !EXPORT_WHATS[what].formats.includes(format))).toEqual([])
  })

  it('the tool makes the design document as text alone, and the Export window has no entry for it', () => {
    expect(EXPORT_WHATS.document.formats).toEqual(['md'])
    expect(WHAT_ORDER).not.toContain('document')
  })

  it('no entry of the export is the business case, and its command is owed under a word of its own', () => {
    expect(Object.keys(EXPORT_WHATS).filter((what) => what.toLowerCase().includes('case'))).toEqual([])
    expect(agentWayOf('deliver.case')).toEqual({ owed: 'noDoor' })
  })
})

describe('the table of ways: the flags on what somebody else changed', () => {
  it.each(OF_THE_PAGE)('%s stays with the person, whose page alone keeps the flags, and is not owed', (id) => {
    expect(agentWayOf(id)).toEqual({ person: 'hand' })
    expect(Object.keys(AGENT_WAYS.owed)).not.toContain(id)
  })
})
