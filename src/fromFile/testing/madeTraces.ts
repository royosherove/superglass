/**
 * For tests alone: MADE-UP traces of OpenTelemetry as JSON, in the ways a file of one is written. Every
 * service, span, name and value is invented for these tests and is nobody's.
 */

/** An attribute as a trace writes one: its name as a text, and its value under one typed word. */
export interface MadeAttribute {
  key: string
  value: Record<string, string | number | boolean>
}

/** An attribute whose value is a text. */
export const says = (key: string, text: string): MadeAttribute => ({ key, value: { stringValue: text } })

/** One batch of a made-up parcel depot: one span that bears the attributes. */
const batch = (attributes: readonly MadeAttribute[], span: string): unknown => ({
  resourceSpans: [
    {
      resource: { attributes: [says('service.name', 'parcel-sorter')] },
      scopeSpans: [
        {
          scope: { name: 'made.up.tracer' },
          spans: [{ traceId: 'a1'.repeat(16), spanId: 'b2'.repeat(8), name: span, kind: 1, startTimeUnixNano: '1795269720000000000', endTimeUnixNano: '1795269721000000000', attributes }],
        },
      ],
    },
  ],
})

/** The ways a trace is written: on ONE line as the language writes it, with a blank after each comma and colon as another writer does, one batch a line, and over lines as a pretty printer writes it. */
export const WRITINGS = ['one line', 'blanks after the marks', 'a batch a line', 'over lines'] as const

export type Writing = (typeof WRITINGS)[number]

/** A trace of one span with these attributes, in one of the writings. `span`: the name of the span. */
export function madeTrace(attributes: readonly MadeAttribute[], writing: Writing, span = 'sort parcels'): string {
  if (writing === 'over lines') return JSON.stringify(batch(attributes, span), null, 2)
  const whole = JSON.stringify(batch(attributes, span))
  if (writing === 'blanks after the marks') return whole.replaceAll('":', '": ').replaceAll(',"', ', "')
  if (writing === 'a batch a line') return `${JSON.stringify(batch([says('parcel.lane', 'north')], 'weigh parcels'))}\n${whole}\n`
  return whole
}

/** The line of a text, counted from 1, on which a word stands first. */
export const lineOf = (text: string, word: string): number => text.split('\n').findIndex((line) => line.includes(word)) + 1
