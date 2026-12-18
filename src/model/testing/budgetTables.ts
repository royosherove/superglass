/**
 * One small table of from, to and amount, the money of a small restaurant in a month, in three of the forms in which an answer
 * of an agent writes a table. The rows of a test hold every other form against the same twelve rows. No
 * import: a browser case reads this file too.
 */

/** The twelve rows that every form of the table says: from, to and amount. */
export const BUDGET_ROWS = [
  { from: 'Retail', to: 'Income', value: 4300 },
  { from: 'Wholesale', to: 'Income', value: 1700 },
  { from: 'Income', to: 'Payroll', value: 2500 },
  { from: 'Income', to: 'Rent', value: 800 },
  { from: 'Income', to: 'Marketing', value: 400 },
  { from: 'Income', to: 'Tax', value: 500 },
  { from: 'Income', to: 'Stock', value: 700 },
  { from: 'Income', to: 'Reserve', value: 1100 },
  { from: 'Payroll', to: 'Chef', value: 1900 },
  { from: 'Payroll', to: 'Assistant', value: 600 },
  { from: 'Reserve', to: 'Repairs', value: 700 },
  { from: 'Reserve', to: 'Rainy day fund', value: 400 },
]

/** A row a line, its cells between commas. */
export const BUDGET_BETWEEN_COMMAS = [
  'Retail,Income,4300',
  'Wholesale,Income,1700',
  'Income,Payroll,2500',
  'Income,Rent,800',
  'Income,Marketing,400',
  'Income,Tax,500',
  'Income,Stock,700',
  'Income,Reserve,1100',
  'Payroll,Chef,1900',
  'Payroll,Assistant,600',
  'Reserve,Repairs,700',
  'Reserve,Rainy day fund,400',
].join('\n')

/** Drawn with plus and minus signs, under a heading row. */
export const BUDGET_IN_SIGNS = [
  '+-----------+----------------+--------+',
  '| From      | To             | Amount |',
  '+-----------+----------------+--------+',
  '| Retail    | Income         |   4300 |',
  '| Wholesale | Income         |   1700 |',
  '| Income    | Payroll        |   2500 |',
  '| Income    | Rent           |    800 |',
  '| Income    | Marketing      |    400 |',
  '| Income    | Tax            |    500 |',
  '| Income    | Stock          |    700 |',
  '| Income    | Reserve        |   1100 |',
  '| Payroll   | Chef           |   1900 |',
  '| Payroll   | Assistant      |    600 |',
  '| Reserve   | Repairs        |    700 |',
  '| Reserve   | Rainy day fund |    400 |',
  '+-----------+----------------+--------+',
].join('\n')

/** Drawn with box lines, a rule between every two rows. */
export const BUDGET_IN_BOX_LINES = [
  '┌───────────┬────────────────┬────────┐',
  '│   From    │       To       │ Amount │',
  '├───────────┼────────────────┼────────┤',
  '│ Retail    │ Income         │ 4300   │',
  '├───────────┼────────────────┼────────┤',
  '│ Wholesale │ Income         │ 1700   │',
  '├───────────┼────────────────┼────────┤',
  '│ Income    │ Payroll        │ 2500   │',
  '├───────────┼────────────────┼────────┤',
  '│ Income    │ Rent           │ 800    │',
  '├───────────┼────────────────┼────────┤',
  '│ Income    │ Marketing      │ 400    │',
  '├───────────┼────────────────┼────────┤',
  '│ Income    │ Tax            │ 500    │',
  '├───────────┼────────────────┼────────┤',
  '│ Income    │ Stock          │ 700    │',
  '├───────────┼────────────────┼────────┤',
  '│ Income    │ Reserve        │ 1100   │',
  '├───────────┼────────────────┼────────┤',
  '│ Payroll   │ Chef           │ 1900   │',
  '├───────────┼────────────────┼────────┤',
  '│ Payroll   │ Assistant      │ 600    │',
  '├───────────┼────────────────┼────────┤',
  '│ Reserve   │ Repairs        │ 700    │',
  '├───────────┼────────────────┼────────┤',
  '│ Reserve   │ Rainy day fund │ 400    │',
  '└───────────┴────────────────┴────────┘',
].join('\n')
