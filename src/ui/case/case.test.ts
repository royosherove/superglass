import { beforeEach, describe, expect, it } from 'vitest'
import { example, MADE, NORTHWIND, ranOf } from '../../factory/case/testkit'
import { summarize } from '../../factory/engine/measures'
import { factoryOf, hasLoad, scenariosOf } from '../../model/factory'
import { madeToSayNothing } from '../../model/testing/madeToSayNothing'
import { TODAY_LIMITS, TODAY_NUMBERS } from '../../model/today'
import type { TodayNumber } from '../../model/today'
import type { RunSummary } from '../../model/types'
import { random } from '../../persistence/testing/documents'
import { FACTORY_ONLY } from '../../commands/interface'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { fileOf, importsOf } from '../../testing/imports'
import { CASE_OPEN, CASE_SAVE, caseCommands } from './commands'
import { caseOf, ranFor, scenariosFor, withToday } from './make'
import { caseFileName } from './save'
import { todayTyped, typedOf } from './typed'
import { KEPT_LINE, KEPT_NONE, keptChoices, KEYWORDS, MARKED_SAYS, mostSays, NO_UNIT, NOT_WHOLE, TWO_WAYS } from './words'

const SOFTWARE = 'ai-software-factory'

describe('the two commands of the business case', () => {
  beforeEach(() => useUI.getState().openDialog(null))

  it('are the dialog and the one press, with no chord', () => {
    expect(caseCommands().map(({ id, title, group, keys }) => [id, title, group, keys])).toEqual([
      [CASE_OPEN, 'Business case…', 'File', undefined],
      [CASE_SAVE, 'Save the business case as a PDF', 'File', undefined],
    ])
  })

  it('are AI factory\'s alone: in Basic, which has no run, each is greyed and says whose it is', () => {
    useUI.getState().setAppMode('basic')
    for (const command of caseCommands()) {
      expect(command.enabled?.()).toBe(false)
      expect(typeof command.meta?.unavailable === 'function' ? command.meta.unavailable() : command.meta?.unavailable).toBe(FACTORY_ONLY)
    }
    useUI.getState().setAppMode('factory')
    for (const command of caseCommands()) expect(command.enabled?.() ?? true).toBe(true)
  })

  it('say in a hint what will happen', () => {
    for (const { meta } of caseCommands()) expect(meta?.hint).toMatch(/^[A-Z].{40,}/)
  })

  it('are found by the words a person would type: budget, before and after, one-pager, ROI', () => {
    for (const words of ['business case', 'budget', 'before and after', 'one-pager', 'roi']) expect(KEYWORDS).toContain(words)
  })

  it('opens the dialog', () => {
    caseCommands().find((command) => command.id === CASE_OPEN)?.run()
    expect(useUI.getState().dialog).toBe('case')
  })

  it('the page is saved under the drawing\'s name, with what it is', () => {
    expect(caseFileName('AI software factory')).toBe('AI software factory - business case.pdf')
    expect(caseFileName('A/B: plan?')).not.toMatch(/[/:?]/)
  })

  it('save.ts asks for the PDF maker by `import()` alone: it comes with the first save, not with the app', () => {
    const save = 'src/ui/case/save.ts'
    expect(importsOf(save).filter(({ from }) => fileOf(from, save) === 'src/export/case/pdf.ts').map(({ takes }) => takes)).toEqual([''])
  })
})

describe('the form as text (typed.ts)', () => {
  it('opens people\'s time of a day and more in hours, as the page says it; a lead time stays in days of 24 hours', () => {
    expect(typedOf({ leadTime: 36 * 3600, peopleTime: 36 * 3600 })).toMatchObject({ leadTime: '1.5 days', peopleTime: '36 h' })
  })

  it('reads a time as Build\'s "Takes" is typed and money as "Costs" is: 9 days, 36 h, 410, $1,250', () => {
    const typed = { ...typedOf({}), leadTime: '9 days', peopleTime: '36 h', costPerDone: '410', personHour: '$1,250', perDay: '3', workingDays: '220' }
    expect(todayTyped(typed, {})).toEqual({ today: { leadTime: 9 * 86_400, peopleTime: 36 * 3600, costPerDone: 410, personHour: 1250, perDay: 3, workingDays: 220 }, wrong: new Map() })
  })

  it('opens on what the file holds, each number as the app says it, and reads it back the same', () => {
    const typed = typedOf(NORTHWIND)
    expect(typed).toMatchObject({ leadTime: '9 days', perDay: '3', costPerDone: '$410', peopleTime: '6 h', personHour: '', kept: '' })
    expect(todayTyped(typed, {}).today).toEqual(NORTHWIND)
  })

  it('an empty field gives nothing and is not wrong; words that are no number are named', () => {
    expect(todayTyped(typedOf({}), {})).toEqual({ today: {}, wrong: new Map() })
    expect([...todayTyped({ ...typedOf({}), leadTime: 'soon', perDay: '-3', costPerDone: 'a lot' }, {}).wrong.keys()]).toEqual(['leadTime', 'perDay', 'costPerDone'])
  })

  /** One field typed alone: its number, or the sentence the field says in its place. */
  const only = (field: TodayNumber, words: string): number | string | undefined => {
    const { today, wrong } = todayTyped({ ...typedOf({}), [field]: words }, {})
    return wrong.get(field) ?? today[field]
  }
  const TIMES = ['leadTime', 'peopleTime'] as const

  it.each(['perDay', 'costPerDone', 'personHour'] as const)('ONE reader of a number: in "%s" a comma or a point is the decimal, a comma before three digits a thousand, and "1.000,5" is asked about', (field) => {
    expect(['2,5', '2.5', '1,000', '1.000,5'].map((words) => only(field, words))).toEqual([2.5, 2.5, 1000, TWO_WAYS])
  })

  it.each(TIMES)('the same reader in "%s", where the number goes with its unit', (field) => {
    expect(['2,5 h', '2.5 h', '1,000 h', '1.000,5 h'].map((words) => only(field, words))).toEqual([9000, 9000, 3_600_000, TWO_WAYS])
  })

  it('working days are whole: a decimal is refused in a sentence, never rounded', () => {
    expect(['2,5', '2.5', '1,000', '1.000,5', '220'].map((words) => only('workingDays', words))).toEqual([NOT_WHOLE, NOT_WHOLE, mostSays('366'), TWO_WAYS, 220])
  })

  it.each(TODAY_NUMBERS)('a point before three digits in "%s" could be a thousand or a decimal: the field asks, and reads neither', (field) => {
    expect(only(field, '1.000')).toBe(TWO_WAYS)
    expect(only(field, '12.500 h')).toBe(TWO_WAYS)
  })

  it.each(TIMES)('a number alone in "%s" is asked for its unit, never read as seconds', (field) => {
    expect(only(field, '9')).toBe(NO_UNIT)
    expect(only(field, '9 h')).toBe(9 * 3600)
  })

  it.each([
    ['leadTime', ['400 days', '18 months', '2 years'], '366 days', ['366 days', '1 year']],
    ['peopleTime', ['99999999999 h', '8785 h'], '8,784 h', ['8784 h']],
    ['costPerDone', ['999999999999999999999', '1,000,000,001'], '$1,000,000,000', ['1,000,000,000']],
    ['personHour', ['$1,000,000,000.01'], '$1,000,000,000', ['$1,000,000,000']],
    ['perDay', ['1,000,001'], '1,000,000', ['1000000']],
    ['workingDays', ['367'], '366', ['366']],
  ] as const)('over its bound "%s" is refused in a sentence that says the bound, never cut to it; the bound itself is taken', (field, over, most, at) => {
    for (const words of over) expect(only(field, words)).toBe(mostSays(most))
    for (const words of at) expect(only(field, words)).toBe(TODAY_LIMITS[field])
  })

  it('a number of the file opens as text that the form reads back to the same number', () => {
    for (const perDay of [2.5, 2.125, 1250, 0.125]) expect(todayTyped(typedOf({ perDay }), {}).today).toEqual({ perDay })
  })

  it('a kept figure opens as itself, never as the page rounds it: 40 h is "40 h", not "1.7 days", and a sum keeps its cents', () => {
    expect(typedOf({ leadTime: 40 * 3600, perDay: 1250.5, costPerDone: 1250.75, peopleTime: 100 * 60, personHour: 1000.5 })).toMatchObject({ leadTime: '40 h', perDay: '1,250.5', costPerDone: '$1,250.75', peopleTime: '100 min', personHour: '$1,000.50' })
    expect(typedOf({ leadTime: 86_400, peopleTime: 3661 })).toMatchObject({ leadTime: '1 day', peopleTime: '3,661 s' })
  })

  it.each([
    ['leadTime', 3],
    ['perDay', 6],
    ['costPerDone', 6],
    ['peopleTime', 3],
    ['personHour', 6],
    ['workingDays', 0],
  ] as const)('"%s": a thousand figures by lot within its bound, with %i decimals at the most, each open as a text that the form reads back to exactly that figure', (field, places) => {
    const lot = random(204 + TODAY_NUMBERS.indexOf(field))
    const changed: string[] = []
    for (let i = 0; i < 1000; i++) {
      const scale = 10 ** lot.int(places + 1)
      const figure = Math.max(1, Math.round((TODAY_LIMITS[field] * scale) ** lot.next())) / scale
      const text = typedOf({ [field]: figure })[field]
      const { today, wrong } = todayTyped({ ...typedOf({}), [field]: text }, {})
      if (today[field] !== figure) changed.push(`${figure} opens as "${text}", read as ${wrong.get(field) ?? today[field]}`)
    }
    expect(changed).toEqual([])
  })

  it('a field that still says the file\'s figure is that figure, also one finer than the form reads: a form nobody typed in changes nothing', () => {
    const inFile = { leadTime: 0.0004, costPerDone: 0.12345678 }
    expect(todayTyped(typedOf(inFile), inFile)).toEqual({ today: inFile, wrong: new Map() })
    expect(todayTyped(typedOf(inFile), {}).today).not.toEqual(inFile)
  })
})

describe('the page of the dialog and of the one press (make.ts)', () => {
  it('with no number of today it says what is missing, and runs nothing', () => {
    const doc = example(SOFTWARE, null)
    expect(caseOf(doc, { refused: 'never asked' }, MADE)).toEqual({ missing: 'Type what a change takes today, or choose a kept run.' })
  })

  it('a drawing in which nothing says how work runs tells a person what to draw, never an operation, a button or a command that turns nothing', () => {
    const doc = madeToSayNothing(example(SOFTWARE))
    expect(caseOf(doc, { refused: 'never asked' }, MADE)).toEqual({ missing: MARKED_SAYS })
    expect(MARKED_SAYS).toContain('add a shape that takes part in work')
    expect(MARKED_SAYS).not.toMatch(/[{}]|setFactory|\bpress\b|\bcard\b|\bSimulate\b|\bpicture\b|list of commands|marked/)
  })

  it('the key `factory.picture` of an older file changes nothing: the drawing has the page it had', () => {
    const doc = example(SOFTWARE)
    const withKey = { ...doc, factory: { ...factoryOf(doc), picture: true } } as typeof doc
    expect(caseOf(withKey, { refused: 'never asked' }, MADE)).toEqual(caseOf(doc, { refused: 'never asked' }, MADE))
  })

  it('a scenario that cannot be run says the engine\'s own sentence', () => {
    expect(caseOf(example(SOFTWARE), { refused: 'Nothing starts work.' }, MADE)).toEqual({ missing: 'Nothing starts work.' })
  })

  it('with nothing on the stage the scenario is run as the design document runs it, and the page stands', () => {
    const doc = example(SOFTWARE)
    const answer = caseOf(doc, ranFor(doc, scenariosOf(doc)[0]), MADE)
    expect('page' in answer && answer.page.title).toBe('Business case: AI software factory')
  })

  it('the form\'s numbers are laid over the drawing for the live page: nothing of the file is changed', () => {
    const doc = example(SOFTWARE, null)
    const shown = withToday(doc, { perDay: 3, from: '  ' })
    expect(factoryOf(shown).today).toEqual({ perDay: 3 })
    expect('today' in factoryOf(doc)).toBe(false)
    expect('today' in factoryOf(withToday(example(SOFTWARE), {}))).toBe(false)
  })

  it('the scenarios whose work comes in numbers lead the list', () => {
    const list = scenariosFor(example(SOFTWARE))
    expect(list.map(hasLoad)).toEqual([...list.map(hasLoad)].sort((a, b) => Number(b) - Number(a)))
    expect(list).toHaveLength(scenariosOf(example(SOFTWARE)).length)
  })

  it('a scenario of the drawing that bears the name of the built-in one is offered alone, and the built-in one beside it while that is in hand', () => {
    const doc = example(SOFTWARE)
    const built = scenariosOf(doc).at(-1)!
    doc.factory!.scenarios.push({ ...structuredClone(built), id: 's_copy' })
    const sameName = () => scenariosFor(doc).filter((scenario) => scenario.name === built.name).map((scenario) => scenario.id)
    // The scenario in hand is the store's: the drawing stands there for this row, and what stood before it after.
    const before = useDoc.getState().doc
    useDoc.getState().setDocument(doc)
    useUI.setState({ scenarioId: 's_copy' })
    expect(sameName()).toEqual(['s_copy'])
    useUI.setState({ scenarioId: built.id })
    expect(sameName()).toEqual(['s_copy', built.id])
    useUI.setState({ scenarioId: null })
    useDoc.getState().setDocument(before)
  })
})

describe('the chooser of a kept run as today (words.ts)', () => {
  const keptRun = (name: string): RunSummary => summarize(ranOf(example('ai-software-factory')).run, name, '2026-03-04T10:00:00.000Z')

  it('names how a kept run ended after its name where it ended too big, and a whole run by its name alone', () => {
    const rows = keptChoices([keptRun('Spring'), { ...keptRun('Rush'), outgrew: 'alive' }])
    expect(rows.map((row) => row.label)).toEqual([KEPT_NONE, 'Spring', 'Rush: stopped at its limit of 125,000 pieces of work and calls under way at once'])
    expect(rows.map((row) => row.description)).toEqual([undefined, 'kept on 4 March 2026', 'kept on 4 March 2026'])
  })

  it('promises the figures of a run that was worked out whole, not of every kept run', () => {
    expect(KEPT_LINE).toContain("A run that was worked out whole gives lead time, cost and people's time")
  })
})
