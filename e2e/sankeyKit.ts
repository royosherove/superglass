import type { Page } from '@playwright/test'

/**
 * For the browser tests of a Sankey: the budget, a table as the text that a person copies, and a text pasted by
 * the key of the page. The budget laid into the store of the page is in ./sankeyLayKit.ts.
 */

const TAB = String.fromCodePoint(0x09)
/** Where the amount stands in a row: after the two bars. */
const AMOUNT = 2

/** The budget of the unit rows (src/model/testing/sankeys.ts:8), typed again here: a browser test cannot follow the imports of that file. 80 and 20 come in, six amounts go out. */
export const BUDGET: ReadonlyArray<readonly [string, string, number]> = [
  ['Salary', 'Budget', 80],
  ['Other', 'Budget', 20],
  ['Budget', 'Rent', 30],
  ['Budget', 'Food', 10],
  ['Budget', 'Travel', 15],
  ['Budget', 'Savings', 25],
  ['Budget', 'Fun', 15],
  ['Budget', 'Spending', 5],
]

/** The rows as the text of a table: a tab between the cells, a row a line, and `sign` before each amount. */
export const tableOf = (rows: ReadonlyArray<ReadonlyArray<string | number>>, sign = ''): string =>
  rows.map((row) => row.map((cell, nth) => (nth === AMOUNT ? `${sign}${cell}` : cell)).join(TAB)).join('\n')

/** A text put on the clipboard of the browser, with the tagged flavour beside it where one is given, and pasted by its key. */
export async function paste(page: Page, text: string, tagged: string | null = null): Promise<void> {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.evaluate(
    ([plain, html]) =>
      html === null
        ? navigator.clipboard.writeText(plain)
        : navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([plain], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]),
    [text, tagged] as const,
  )
  await page.keyboard.press('ControlOrMeta+v')
}
