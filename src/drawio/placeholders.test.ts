import { describe, expect, it, vi } from 'vitest'
import { holdsAPlaceholder, withValues } from './placeholders'
import type { Read } from './read'

/** Who answers for the names of a table, each value whole. */
const from =
  (values: Record<string, string>) =>
  (name: string): Read | null =>
    Object.hasOwn(values, name) ? { text: values[name], whole: true } : null

const MOST = 1_000

describe('a label written with placeholders', () => {
  it('shows the value of each name between two percent signs, and the words around it as they are', () => {
    const valueOf = from({ team: 'Payments', tier: 'Gold', empty: '' })
    expect(withValues('%team% api (%tier%)%empty%', valueOf, MOST)).toEqual({ text: 'Payments api (Gold)', whole: true })
    expect(withValues('%team%%tier%', valueOf, MOST).text).toBe('PaymentsGold')
    expect(withValues('no name here', valueOf, MOST)).toEqual({ text: 'no name here', whole: true })
  })

  it('walks a value no second time: one that holds a placeholder, and one that names itself, stand as written', () => {
    const valueOf = from({ team: '%tier% and %team%', tier: 'Gold', half: '%', rest: 'tier%' })
    expect(withValues('%team% / %tier%', valueOf, MOST)).toEqual({ text: '%tier% and %team% / Gold', whole: true })
    expect(withValues('%half%%rest%', valueOf, MOST).text).toBe('%tier%')
  })

  it('writes a name after two percent signs as the name between one pair, also where it has a value', () => {
    expect(withValues('%%team% of %team%', from({ team: 'Payments' }), MOST)).toEqual({ text: '%team% of Payments', whole: true })
  })

  it('keeps a placeholder that finds no value as it is written, and says that the label is not whole', () => {
    expect(withValues('%team% api (%tier%)', from({ team: 'Payments' }), MOST)).toEqual({ text: 'Payments api (%tier%)', whole: false })
  })

  it('leaves out a name that draw.io fills in by itself where no value has it, and says that the label is not whole', () => {
    const names = ['id', 'width', 'height:mm', 'length', 'date', 'time', 'timestamp', 'date{yyyy-mm-dd}', 'pagenumber', 'pagenumber+1', 'pagecount-1', 'page', 'filename', 'version', 'creatorName', 'lastModifiedBy', 'lastModifiedTime:isoDate']
    for (const name of names) expect([name, withValues(`Sheet %${name}% of ours`, from({}), MOST)]).toEqual([name, { text: 'Sheet  of ours', whole: false }])
    expect(withValues('%page% / %dateOfBirth% / %pages%', from({ page: 'Ledger' }), MOST)).toEqual({ text: 'Ledger / %dateOfBirth% / %pages%', whole: false })
  })

  it('says whether a label holds a placeholder, found or not', () => {
    expect(['%team% api', 'Sheet %page%', '50% full', '100 % and 20 %', ''].map(holdsAPlaceholder)).toEqual([true, true, false, false, false])
  })

  it('never replaces the two names that would say the label itself', () => {
    const valueOf = vi.fn(from({ label: 'Payments', tooltip: 'Payments' }))
    expect(withValues('%label% and %tooltip%', valueOf, MOST)).toEqual({ text: '%label% and %tooltip%', whole: true })
    expect(valueOf).not.toHaveBeenCalled()
  })

  it('reads no name with a blank, a quotation mark, an equals sign, a semicolon or a curly bracket in it', () => {
    const valueOf = vi.fn(from({}))
    for (const words of ['50% of 100%', 'width=50%;height=20%', '%a"b%', "%a'b%", '%{a}%', '%', '%%', '100%']) expect(withValues(words, valueOf, MOST)).toEqual({ text: words, whole: true })
    expect(valueOf).not.toHaveBeenCalled()
  })

  it('says that a label is not whole where a value was not', () => {
    expect(withValues('%team% api', () => ({ text: 'Pay', whole: false }), MOST)).toEqual({ text: 'Pay api', whole: false })
  })

  it('cuts the label to the most that it may be, and asks for no value after the cut', () => {
    const valueOf = vi.fn((): Read => ({ text: 'v'.repeat(400), whole: true }))
    const cut = withValues('%team%'.repeat(100), valueOf, MOST)
    expect([cut.text.length, cut.whole]).toEqual([MOST, false])
    expect(valueOf).toHaveBeenCalledTimes(3)
    expect(withValues(`%team%${'w'.repeat(700)}`, valueOf, MOST)).toEqual({ text: 'v'.repeat(400) + 'w'.repeat(600), whole: false })
  })
})
