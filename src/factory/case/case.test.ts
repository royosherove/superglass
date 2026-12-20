import { describe, expect, it } from 'vitest'
import { idsOf, idWritten } from '../../api/document/testkit'
import { scorecard } from '../simulate'
import { readRun, summarize } from '../engine'
import { coverOf } from '../../model/cover'
import { factoryOf } from '../../model/factory'
import { marksLeftIn, withMarksThatGo } from '../../model/testing/unseenMarks'
import { parseDocument, serializeDocument } from '../../model/validate'
import { QUIET_LINE } from '../picture'
import type { ArchDocument, DiagramContent } from '../../model/types'
import { after } from './after'
import { before } from './before'
import { changeWords } from './change'
import { caseMissing, casePage, NO_TODAY, partsText } from './page'
import type { CasePage, CaseRow } from './page'
import { caseText } from './text'
import { example, MADE, NORTHWIND, pageOf, ranOf } from './testkit'

const SOFTWARE = 'ai-software-factory'
const KEPT_ALIVE = 'The kept run stopped at its limit of 125,000 pieces of work and calls under way at once.'
const REVIEW = 'review-bottleneck'
const row = (page: CasePage, id: CaseRow['id']): CaseRow | undefined => page.rows.find((one) => one.id === id)

/** Sets a field of the run on every shape a person works at in the run. */
function onPeople(doc: ArchDocument, set: Record<string, number>): void {
  const { graph } = ranOf(doc)
  for (const station of graph.stations.values()) {
    if (station.by !== 'person' || station.role === 'none') continue
    const content: DiagramContent | undefined = station.diagram === null ? doc : doc.diagrams?.[station.diagram]
    const node = content?.nodes[station.nodeId]
    if (node) node.factory = { ...node.factory, ...set }
  }
}

describe('today: the one reader (before.ts, rule 1)', () => {
  it('typed numbers are today, each said as typed', () => {
    const today = before(example(SOFTWARE))
    expect(today.numbers.leadTime).toEqual({ value: 9 * 86_400, source: { by: 'typed' } })
    expect(today.numbers.perDay?.value).toBe(3)
    expect(today.from).toBe(NORTHWIND.from)
  })

  it('a kept run gives lead time, cost and people\'s time; changes a day stay the typed number', () => {
    const doc = example(SOFTWARE)
    const kept = summarize(ranOf(doc).run, 'Today as drawn', '2026-11-20T10:00:00.000Z')
    doc.factory = { ...factoryOf(doc), kept: [kept], today: { ...NORTHWIND, kept: kept.id } }
    const today = before(doc)
    const source = { by: 'kept', name: 'Today as drawn', keptAt: '2026-11-20T10:00:00.000Z' }
    expect(today.numbers.leadTime).toEqual({ value: kept.totals.leadTime?.typical, source })
    expect(today.numbers.costPerDone).toEqual({ value: kept.totals.costPerDone, source })
    expect(today.numbers.peopleTime).toEqual({ value: kept.totals.time.withPeople, source })
    expect(today.numbers.perDay).toEqual({ value: 3, source: { by: 'typed' } })
  })

  it('a kept run that ended too big gives no number: the typed numbers stand, and line 1 says how the kept run ended', () => {
    const doc = example(SOFTWARE, NORTHWIND)
    const kept = { ...summarize(ranOf(doc).run, 'Stopped early', '2026-11-20T10:00:00.000Z'), outgrew: 'alive' as const }
    doc.factory = { ...factoryOf(doc), kept: [kept], today: { ...NORTHWIND, kept: kept.id } }
    expect(before(doc)).toEqual({ ...before(example(SOFTWARE, NORTHWIND)), keptCut: 'alive' })
    const page = pageOf(doc)
    expect(page.lines[0]).toBe(`${pageOf(example(SOFTWARE, NORTHWIND)).lines[0]} ${KEPT_ALIVE}`)
    expect(page.rows).toEqual(pageOf(example(SOFTWARE, NORTHWIND)).rows)
  })

  it('a kept run that ended too big, with no number typed: no page, as where no kept run is chosen, and why', () => {
    const doc = example(SOFTWARE, NORTHWIND)
    const kept = { ...summarize(ranOf(doc).run, 'Stopped early', '2026-11-20T10:00:00.000Z'), outgrew: 'alive' as const }
    doc.factory = { ...factoryOf(doc), kept: [kept], today: { kept: kept.id } }
    expect(caseMissing(doc)).toBe(`${NO_TODAY} ${KEPT_ALIVE}`)
  })

  it('a kept run that is no longer kept leaves the typed numbers', () => {
    const doc = example(SOFTWARE, { ...NORTHWIND, kept: 'gone' })
    expect(before(doc).numbers.leadTime?.source).toEqual({ by: 'typed' })
  })
})

describe('a change in the page\'s own words (change.ts, rule 4)', () => {
  it('a typed "9 days" against 1 h is "about 9 days sooner", never "8.96 days"', () => {
    expect(changeWords('leadTime', 9 * 86_400, 3600)).toMatchObject({ say: 'about 9 days sooner', better: true })
  })

  it('says the plain word of each measure, and which side is better', () => {
    expect(changeWords('leadTime', 3600, 7200)).toMatchObject({ say: '1 h later', better: false })
    expect(changeWords('perDay', 3, 21.6)).toMatchObject({ say: 'about 19 more a day', better: true })
    expect(changeWords('perDay', 30, 22)).toMatchObject({ say: '8 fewer a day', better: false })
    expect(changeWords('cost', 410, 8.19)).toMatchObject({ say: 'about $402 less', better: true })
    expect(changeWords('peopleTime', 6 * 3600, 5 * 60)).toMatchObject({ say: 'about 6 h less', better: true })
  })

  it('a difference that rounds to nothing in the unit of today is "about the same", with no better side', () => {
    expect(changeWords('leadTime', 9 * 86_400, 9 * 86_400 - 3600)).toMatchObject({ say: 'about the same', better: null })
  })
})

describe('with the factory (after.ts, split.ts, rule 2)', () => {
  it('reads one run for one change, to the letter what Simulate\'s card says of it', () => {
    const doc = example(SOFTWARE)
    const { run, graph } = ranOf(doc)
    const card = scorecard({ run, graph, scenario: run.scenario, whatIf: null, compared: null, problems: graph.problems, reader: readRun(run, graph), doc })
    const page = pageOf(doc)
    const value = (id: string): string => card.rows.find((one) => one.id === id)?.value ?? ''
    expect(value('leadTime')).toContain(`${row(page, 'leadTime')?.factory[0].text} typical`)
    expect(`${value('done')} sent`).toBe(partsText(row(page, 'perDay')?.factory ?? []))
    expect(value('cost')).toContain(`${row(page, 'cost')?.factory[0].text} each`)
  })

  it('nothing done: no page, and the run\'s own sentence in its place', () => {
    const doc = example(REVIEW)
    const { run: whole, graph } = ranOf(doc)
    const run = { ...whole, totals: { ...whole.totals, done: 0, leadTime: null, costPerDone: null } }
    expect(after(run, graph)).toBeNull()
    const answer = casePage(doc, run, graph, { made: MADE })
    expect('missing' in answer && answer.missing).toMatch(/^[A-Z].*\.$/)
  })

  it('the money spent on work that was not finished is said, as it is in the cost of a change', () => {
    expect(pageOf(example(SOFTWARE)).lines).toContain('Cost of a change holds the $2.67 spent on work that was not finished.')
  })
})

describe('changes done a day (rate.ts, rule 3)', () => {
  it('a run that keeps up prints what was sent, no difference and no "more a day"', () => {
    const page = pageOf(example(SOFTWARE))
    expect(row(page, 'perDay')).toMatchObject({ today: '3', change: 'it kept up with what was sent', better: null })
    expect(partsText(row(page, 'perDay')?.factory ?? [])).toBe('11 of 13 sent')
    expect(page.lines).toContain('Assumed: 13 changes are sent a working day. The factory kept up; it was not asked for more.')
  })

  it('a run that falls behind says what the factory can do a day, what was sent, and the difference from today', () => {
    const page = pageOf(example(REVIEW))
    expect(partsText(row(page, 'perDay')?.factory ?? [])).toBe('22 a day (108 of 704 sent)')
    expect(row(page, 'perDay')).toMatchObject({ change: 'about 19 more a day', better: true })
    expect(page.lines).toContain('Assumed: 141 changes are sent a working day. More was sent than it finished: this is what the factory can do.')
  })

  it('a scenario that sends one piece of work has no rate: the row is left out and a line says why', () => {
    const page = pageOf(example(REVIEW), 'A routine change, three reviewer agents')
    expect(row(page, 'perDay')).toBeUndefined()
    expect(page.lines).toContain('No row of changes done a day: this scenario sends one piece of work, not work that keeps arriving, so it has no rate.')
  })
})

describe('like against like, or no difference (rule 4)', () => {
  it('people priced on no shape: machines\' money and people\'s time side by side, and NO difference in money', () => {
    const page = pageOf(example(SOFTWARE))
    expect(partsText(row(page, 'cost')?.factory ?? [])).toBe('$1.52 of machines and 4.6 min of people')
    expect(row(page, 'cost')).toMatchObject({ change: null, better: null })
    expect(page.lines).toContain("People's time is counted in hours, not in money: no price an hour is set for them.")
  })

  it('"An hour of a person costs" prices people\'s time on the page: one sum, its difference, of which people', () => {
    const page = pageOf(example(SOFTWARE, { ...NORTHWIND, personHour: 80 }))
    expect(partsText(row(page, 'cost')?.factory ?? [])).toMatch(/^\$\d+\.\d\d of which people \$\d+\.\d\d$/)
    expect(row(page, 'cost')?.change).toMatch(/^about \$40\d less$/)
    expect(page.lines).toContain("People's time is priced at $80 an hour, as given by the delivery lead of Northwind, 26 November.")
  })

  it('the price typed in the form moves no figure of the run: the people\'s row and the lead time stand', () => {
    const plain = pageOf(example(SOFTWARE))
    const priced = pageOf(example(SOFTWARE, { ...NORTHWIND, personHour: 80 }))
    expect(row(priced, 'peopleTime')).toEqual(row(plain, 'peopleTime'))
    expect(row(priced, 'leadTime')).toEqual(row(plain, 'leadTime'))
  })

  it('people priced on every shape they work at: one sum again, with no price typed in the form', () => {
    const doc = example(SOFTWARE)
    onPeople(doc, { costPerHour: 80 })
    const page = pageOf(doc)
    expect(partsText(row(page, 'cost')?.factory ?? [])).toMatch(/^\$\d+(\.\d\d)? of which people \$\d+(\.\d\d)?$/)
    expect(row(page, 'cost')?.change).toMatch(/ less$/)
    expect(page.lines).toContain("People's time is priced on the shapes where people work.")
  })

  it('people priced on some shapes and not on others: the money said holds the priced, the time said is of the rest, and no difference in money', () => {
    const doc = example(SOFTWARE)
    onPeople(doc, { costPerHour: 80 })
    const { run, graph } = ranOf(doc)
    // One more shape is read as a person's, with no price: a shape that worked in this run.
    const other = [...graph.stations.values()].find((station) => station.by !== 'person' && station.role !== 'none' && run.stations[station.id]?.worked > 0)
    if (!other) throw new Error('no shape worked')
    const answer = casePage(doc, run, { ...graph, stations: new Map(graph.stations).set(other.id, { ...other, by: 'person', costPerHour: 0 }) }, { made: MADE })
    const page = 'page' in answer ? answer.page : null
    expect(partsText(page?.rows.find((one) => one.id === 'cost')?.factory ?? [])).toMatch(/^\$\d+(\.\d\d)? in money and .+ of people who have no price$/)
    expect(page?.rows.find((one) => one.id === 'cost')).toMatchObject({ change: null, better: null })
    expect(page?.lines).toContain("Some people's time is counted in hours, not in money: no price an hour is set where they work.")
  })

  it('a run that says 0 s or $0 has no number set to say a gain from: none is printed', () => {
    const page = pageOf(example(SOFTWARE), 'A routine files its own task')
    expect(row(page, 'leadTime')).toMatchObject({ change: 'no gain is said: no time is set on the shapes this work passes', better: null })
    expect(row(page, 'cost')).toMatchObject({ change: 'no gain is said: no cost is set on the shapes this work passes', better: null })
  })

  it('people\'s time that the run says as 0 s prints no gain either, though today\'s is typed', () => {
    const page = pageOf(example(SOFTWARE, { ...NORTHWIND, peopleTime: 36 * 3600 }), 'A routine files its own task')
    expect(row(page, 'peopleTime')).toMatchObject({ today: '36 h', factory: [{ text: '0 s', figure: true }], change: "no gain is said: no time of people is set on the shapes this work passes", better: null })
  })
})

describe('what this rests on (rule 5)', () => {
  it('line 1, all typed and a name given', () => {
    const page = pageOf(example(SOFTWARE))
    expect(page.lines[0]).toBe("Today's numbers: given by the delivery lead of Northwind, 26 November.")
    expect(page.today.from).toBe('given')
  })

  it('line 1, typed and nobody named', () => {
    const page = pageOf(example(SOFTWARE, { ...NORTHWIND, from: undefined }))
    expect(page.lines[0]).toBe("Today's numbers were typed; nobody is named as their source.")
  })

  it('line 1, a kept run and typed numbers, number by number; the drawing was redrawn since, and NOTHING warns of it', () => {
    const doc = example(SOFTWARE)
    const kept = summarize(ranOf(doc).run, 'Today as drawn', '2026-11-20T10:00:00.000Z')
    doc.factory = { ...factoryOf(doc), kept: [kept], today: { perDay: 3, from: 'the delivery lead', kept: kept.id } }
    onPeople(doc, { takes: 60 })
    const page = pageOf(doc)
    expect(page.lines[0]).toBe("Lead time, cost and people's time: the run 'Today as drawn', kept on 20 November 2026, of the drawing as it was then. Changes a day: typed, as given by the delivery lead.")
    expect(page.today.from).toBe('given and a kept run')
    expect(caseText(page).join('\n')).not.toMatch(/changed since|stale|no longer/i)
  })

  it('says once which time is which: lead time in days of 24 hours, people\'s time in hours of work', () => {
    expect(pageOf(example(SOFTWARE)).lines).toContain("Lead time is in whole days of 24 hours, nights and weekends counted, on both sides; people's time is in hours of work.")
  })

  it('says under each head, in one word, where the column comes from', () => {
    const page = pageOf(example(SOFTWARE))
    expect([page.today, page.factory]).toEqual([{ head: 'Today', from: 'given' }, { head: 'With the factory', from: 'simulated' }])
  })

  it('the line of usual numbers says what they are, once, for a reader who never saw the app', () => {
    expect(pageOf(example(SOFTWARE), undefined, 'Northwind').lines).toContain('65 of 78 shapes run on usual numbers: numbers the app assumes for a shape of its kind, not numbers measured at Northwind.')
  })

  it('never more than nine lines: the line of a missing row and the line of the year never stand on one page', () => {
    const doc = example(SOFTWARE, { ...NORTHWIND, personHour: 80, workingDays: 220 })
    const pages = factoryOf(doc).scenarios.map((scenario) => pageOf(doc, scenario.name))
    expect(Math.max(...pages.map((page) => page.lines.length))).toBe(9)
    for (const page of pages) expect(page.lines.filter((line) => /^(No row|By the year)/.test(line))).toHaveLength(1)
  })
})

describe('a what-if on the stage (rule 2)', () => {
  it('a run that was worked out with a what-if is named on the page, as a change that is not in the drawing', () => {
    const doc = example(SOFTWARE)
    const { run, graph } = ranOf(doc)
    const answer = casePage(doc, { ...run, whatIf: { id: 'w', name: 'Six reviewers' } }, graph, { made: MADE })
    expect('page' in answer && answer.page.lines[1]).toBe('With the factory: simulated, run 1, with "Six reviewers" tried: a change that is not in the drawing. Different chances change this: run it again.')
  })
})

describe('a year, only when asked (rule 6)', () => {
  it('with working days typed the page gains one line, shown as the multiplication it is', () => {
    const page = pageOf(example(SOFTWARE, { ...NORTHWIND, workingDays: 220 }))
    expect(page.lines.at(-1)).toBe("By the year: 220 working days x 11 changes a day = 2,420 changes; 2,420 x 5.9 h of people's time less each = 14,278 h less.")
  })

  it('multiplies the figures as they are printed: every product of the line is the product of what stands before it', () => {
    for (const [peopleTime, workingDays] of [[36 * 3600, 220], [7200 * 3600, 300], [6 * 3600, 366]]) {
      const line = pageOf(example(SOFTWARE, { ...NORTHWIND, peopleTime, workingDays, personHour: 80 })).lines.at(-1) ?? ''
      const products = [...line.matchAll(/([\d,.]+) (?:working days )?x \$?([\d,.]+)[^=]*= \$?([\d,.]+\d)/g)].map((found) => found.slice(1, 4).map((figure) => Number(figure.replace(/,/g, ''))))
      expect(products, line).toHaveLength(3)
      for (const [a, b, product] of products) expect(product, line).toBe(Math.round(a * b))
    }
    expect(pageOf(example(SOFTWARE, { ...NORTHWIND, peopleTime: 36 * 3600, workingDays: 220 })).lines.at(-1)).toBe("By the year: 220 working days x 11 changes a day = 2,420 changes; 2,420 x 36 h of people's time less each = 87,120 h less.")
  })

  it('says money by the year only where the cost row says a difference in money (rule 4)', () => {
    const year = (today: typeof NORTHWIND): string => pageOf(example(SOFTWARE, { ...today, workingDays: 220 })).lines.at(-1) ?? ''
    expect(year(NORTHWIND)).not.toMatch(/\$/)
    const priced = pageOf(example(SOFTWARE, { ...NORTHWIND, personHour: 80, workingDays: 220 }))
    expect(row(priced, 'cost')?.change).toBe('about $402 less')
    expect(priced.lines.at(-1)).toMatch(/; 2,420 x \$402 of cost less each = \$972,840 less\.$/)
  })

  it('without them nothing is scaled', () => {
    expect(pageOf(example(SOFTWARE)).lines.join(' ')).not.toMatch(/year/)
  })
})

describe('no page (rule 7)', () => {
  it('no number of today: the one sentence that says what is missing', () => {
    const doc = example(SOFTWARE, null)
    expect(caseMissing(doc)).toBe('Type what a change takes today, or choose a kept run.')
    const { run, graph } = ranOf(doc)
    expect(casePage(doc, run, graph, { made: MADE })).toEqual({ missing: 'Type what a change takes today, or choose a kept run.' })
  })

  it('a drawing in which nothing says how work runs: the sentence of such a drawing, whatever key of an older file it stores', () => {
    expect(caseMissing(example('tiny'))).toBe(QUIET_LINE)
    const doc = example(SOFTWARE)
    doc.factory = { ...factoryOf(doc), picture: true }
    expect(caseMissing(doc)).not.toBe(QUIET_LINE)
  })
})

describe('the page as plain lines (text.ts, rule 8)', () => {
  it('writes the head, a line a row with where each side comes from, what it rests on and the foot', () => {
    const lines = caseText(pageOf(example(SOFTWARE), undefined, 'Northwind'))
    expect(lines.slice(0, 5)).toEqual([
      'Business case: AI software factory',
      'Northwind, 27 November 2026',
      'A chat message becomes a release: 13 changes sent in a working day',
      '',
      'Lead time of a change: today 9 days (given); with the factory 1 h (1.4 h when slow) (simulated): about 9 days sooner.',
    ])
    expect(lines).toContain('Cost of a change: today $410 (given); with the factory $1.52 of machines and 4.6 min of people (simulated).')
    expect(lines.at(-1)).toBe('Made from the drawing with Superglass')
  })

  it('a number of today that was not given is said so, and no change is printed of it', () => {
    const lines = caseText(pageOf(example(SOFTWARE, { leadTime: 9 * 86_400 })))
    expect(lines).toContain("People's time a change: today not given; with the factory 4.6 min (simulated).")
  })

  it('says of each row where today\'s own number comes from: a typed number beside a kept run reads "given"', () => {
    const doc = example(SOFTWARE)
    const kept = summarize(ranOf(doc).run, 'Today as drawn', '2026-11-20T10:00:00.000Z')
    doc.factory = { ...factoryOf(doc), kept: [kept], today: { perDay: 3, kept: kept.id } }
    const lines = caseText(pageOf(doc))
    expect(lines.find((line) => line.startsWith('Changes done a day'))).toMatch(/: today 3 \(given\); /)
    expect(lines.find((line) => line.startsWith('Lead time'))).toMatch(/: today 1 h \(a kept run\); /)
  })

  it('a person\'s "#" and "|" are words: they read as typed', () => {
    const lines = caseText(pageOf(example(SOFTWARE, { ...NORTHWIND, from: '# a | b' })))
    expect(lines).toContain("- Today's numbers: given by # a | b.")
  })

  it('no id of the drawing is in any text, for every example scenario', () => {
    for (const id of [SOFTWARE, REVIEW]) {
      const doc = example(id)
      const text = caseText(pageOf(doc)).join('\n')
      expect(idsOf(doc).filter((one) => idWritten(text, one))).toEqual([])
    }
  })
})

describe('who gave the numbers of today and who the page is for, brought by a file with marks that nobody sees', () => {
  /** Every text of a value, however deep. */
  const textsOf = (value: unknown): string[] => (typeof value === 'string' ? [value] : typeof value === 'object' && value !== null ? Object.values(value).flatMap(textsOf) : [])

  it('are said on the page and in its text with none of the marks', () => {
    const file = JSON.parse(serializeDocument(example(SOFTWARE, { ...NORTHWIND, from: withMarksThatGo('the delivery lead of North', 'wind') }))) as Record<string, unknown>
    file.cover = { for: withMarksThatGo('North', 'wind') }
    const { doc } = parseDocument(JSON.stringify(file))
    const page = pageOf(doc, undefined, coverOf(doc).for)
    const said = [...textsOf(page), ...caseText(page)].join('\n')
    expect(page.lines[0]).toBe("Today's numbers: given by the delivery lead of Northwind.")
    expect(said).toContain('Northwind, 27 November 2026')
    expect(marksLeftIn(said)).toEqual([])
  })
})
