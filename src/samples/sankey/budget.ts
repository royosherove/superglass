import type { ArchDocument } from '../../model/types'
import { startDiagram } from '../builder'
import { explain } from '../explain'
import type { Explained } from '../explain'
import { background, layerTint } from '../palette'
import { withSankeyOf } from './kit'

/**
 * "A household budget for a month": a Sankey of where the money of a household comes from and where it goes.
 * Two incomes come together, the budget parts them into needs, wants and savings, and each of the three parts
 * once more. Every bar passes on what it takes in, so each column adds up to the same month.
 */

/** The month in rows of from, to and amount: a table made up for this example. */
export const BUDGET_TABLE = `From, To, Amount
Salary, Income, $3400
Freelance, Income, $600
Income, Needs, $2400
Income, Wants, $900
Income, Savings, $700
Needs, Rent, $1300
Needs, Food, $700
Needs, Transport, $400
Wants, Restaurants, $350
Wants, Holidays, $550
Savings, Reserve, $300
Savings, Pension, $400`

/** Four columns in this length: the drawing opens large enough for the amount beside each bar. */
const ALONG = 700

const EXPLAINED: readonly Explained[] = [
  {
    shapes: ['income'],
    says: [
      'Everything that comes in during the month. A band is as wide as its amount, so the band of the salary is far wider than the band of the freelance work.',
      'A bar is as tall as what flows through it. This one passes on all that it takes in, so its two sides are as tall, and so it is with every bar of this budget.',
    ],
  },
  { shapes: ['needs', 'wants', 'savings'], as: 'uses', says: ['The three uses of the month. Each parts once more, into what the money is spent on or where it is kept.'] },
]

/** A month of a household's money, from two incomes to what it is spent on. */
export function householdBudget(theme?: string): ArchDocument {
  const d = startDiagram('A household budget for a month', { background: background('blueprint'), shapeTheme: theme })
  d.layer('month', { name: 'The month', color: layerTint('blue') })
  return explain(withSankeyOf(d.build(), { table: BUDGET_TABLE, layer: 'month', middle: [0, 0], along: ALONG }), EXPLAINED)
}
