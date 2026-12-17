import { describe, expect, it } from 'vitest'
import { endsIn } from './endsIn'

describe('whether a path ends in one of the endings of a door', () => {
  const ENDINGS = ['.chart', '.cht']

  it('ends so in any case, in any folder, with blanks around it, where the name of the file is longer than the ending', () => {
    for (const path of ['a.chart', 'A.CHT', ' plans/a.chart ', '/srv/plans/a.b.chart', 'plans\\a.cht', 'c:a.cht', '/srv/.plans/a.chart', '.a.chart', '/srv/plans/a\n.chart']) {
      expect(endsIn(path, ENDINGS), path).toBe(true)
    }
  })

  it('does not end so where the whole name of the file is the ending: after a slash, a backslash or a colon, or alone', () => {
    for (const path of ['.chart', ' .CHT ', '/srv/plans/.chart', 'plans\\.cht', 'c:.chart', '/srv/a.chart/.cht', '/srv/plans/a\n/.chart']) {
      expect(endsIn(path, ENDINGS), path).toBe(false)
    }
  })

  it('does not end so under another ending, under none, or where something follows the ending', () => {
    for (const path of ['a.txt', 'chart', 'a.chart.txt', 'a.chart/', 'a.chart/.', 'a.chart.', '', '/']) expect(endsIn(path, ENDINGS), path).toBe(false)
    expect(endsIn('a.chart', [])).toBe(false)
  })
})
