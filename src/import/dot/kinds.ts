import type { Importer } from '../result'

/** The kinds of what a diagram does not carry of a DOT file that are DOT's own, in the words that a person reads. */
export const LEFT_OUT: NonNullable<Importer['leftOut']> = {
  tables: { one: '1 record or table, now a box with its words', several: (n) => `${n} records and tables, now boxes with their words` },
  hidden: { one: '1 invisible shape or connector', several: (n) => `${n} invisible shapes and connectors` },
  places: { one: 'the places of the file', several: () => 'the places of the file' },
}
