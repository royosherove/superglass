import { describe, expect, it } from 'vitest'
import { pathsRefused } from './paths'

const refused = (...paths: string[]): string | null => pathsRefused(paths.map((path) => ({ path })))

describe('the check of a list of paths', () => {
  it('lets a list through whose every path stays in the folder', () => {
    expect(refused('README.md', 'agents/coding-agent/README.md', '.superglass-starter.json', 'docs/drawing.superglass.json')).toBeNull()
  })

  it.each([
    ['/etc/passwd', 'has an empty part'],
    ['agents//README.md', 'has an empty part'],
    ['agents/', 'has an empty part'],
    ['', 'has an empty part'],
    ['../x.md', 'has a part "." or ".."'],
    ['agents/../../x.md', 'has a part "." or ".."'],
    ['./x.md', 'has a part "." or ".."'],
    ['agents\\x.md', 'holds a backslash, a colon or a control character'],
    ['C:x.md', 'holds a backslash, a colon or a control character'],
    ['a\nb.md', 'holds a backslash, a colon or a control character'],
    [`${'a'.repeat(198)}.md`, 'is longer than 200 characters'],
  ])('refuses %j: it %s', (path, why) => {
    expect(refused('README.md', path)).toContain(why)
  })

  it('refuses two paths that are one file where capitals do not count', () => {
    expect(refused('agents/a.md', 'Agents/A.md')).toBe('The paths "agents/a.md" and "Agents/A.md" are one file where capitals do not count.')
  })
})
