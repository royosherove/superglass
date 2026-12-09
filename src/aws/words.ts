/**
 * Every sentence of the binding and the rule, in one place (docs/live-aws.md quotes them; `words.test.ts` holds
 * the document to them). Plain text, 120 characters at the most where a sentence rides on a span.
 */
import { NAME } from '../name.mjs'

/** The longest sentence that is written on a span (`superglass.why`). */
export const WHY_LENGTH = 120

/** Several shapes claim one thing with bindings written out alike: it goes to none of them. */
export const clash = (shapes: number): string => `${shapes} shapes stand for it`

/** A thing with no shape of its own, shown on its whole: a gateway's tool that is not drawn. */
export const partOf = (whole: string): string => `a part of ${whole}`.slice(0, WHY_LENGTH)

/** The name of the one span that is ever added: AWS writes no span for a client. */
export const CLIENTS_CALL = "the client's call (read from the agent's first span)"

/** Why the client's call was added: what `superglass.why` says on it. */
export const CLIENT_NOT_TRACED = "AWS writes no span for a client: this call is read from the agent's first span"

/** A shape that cannot be bound: its map of facts is full. */
export const factsFull = (most: number): string => `This shape has ${most} facts already: take one off to say what it stands for.`

/** What is shown of an account, everywhere: its last four digits. With no account, the mark that stands for the rest. */
export const accountShown = (account: string): string => `…${account.slice(-4)}`

/** The forms a binding may take, as a person types them: the short forms' words, and the caller. */
const formsSaid = (forms: readonly string[]): string => `${forms.map((form) => `${form}:`).join(', ')}, client`

/** A text that is none of a binding's forms. */
export const notAForm = (forms: readonly string[]): string => `This is not an ARN or one of: ${formsSaid(forms)}`

/** A fact that is longer than a shape keeps. */
export const tooLong = (most: number): string => `This is longer than ${most} characters, the most a shape keeps here.`

/** What several shapes with one binding get: said on each of them, by the row and by the sign. */
export const clashMeans = (shapes: number): string => `${clash(shapes)}, so what AWS says of it goes to none of them.`

/** What a binding stands for, form by form, in words. */
export const SAYS = {
  arn: (kind: string, name: string, account: string, region: string, open: boolean): string =>
    [open ? `Every ${kind} whose name begins with ${name}` : `${kind} ${name}`, ...(account === '' ? [] : [`account ${accountShown(account)}`]), ...(region === '' ? [] : [region])].join(', '),
  stack: (name: string): string => `${name.slice(name.indexOf('/') + 1)} of the stack ${name.slice(0, name.indexOf('/'))}`,
  tag: (name: string): string => `Whatever is tagged ${name.replace('=', ' = ')}`,
  service: (name: string): string => `The program that calls itself ${name}`,
  host: (name: string): string => `Whatever answers at ${name}`,
  logs: (name: string): string => `The log group ${name}`,
  tool: (name: string): string => `A gateway's tools whose names begin with ${name}`,
  client: 'Whoever calls the shape this one is joined to',
} as const

/** The row "Stands for" of the Design tab, and the sign on a bound shape. */
export const ROW = {
  what: 'The thing in an AWS account this shape is. What AWS says of it lights this shape.',
  forms: (forms: readonly string[]): string => `Paste an ARN, or type one of: ${formsSaid(forms)}`,
  keys: 'Enter keeps it. Escape gives it back. Backspace in the empty field takes it off.',
  several: 'One shape at a time',
  sign: 'Stands for a thing in AWS',
  signWay: 'Press to change what it stands for.',
  command: 'Say what this shape stands for in AWS…',
  commandHint: 'Goes to its row "Stands for" in the Design tab',
  selectOne: 'Select one shape first',
} as const

/** Two bound shapes with no connector between them: the hop is said, never drawn. */
export const noConnector = (from: string, target: string): string => `No connector joins "${from}" and "${target}".`

/** How many shapes fit a thing that was found, where one was needed. */
export const severalFit = (shapes: number, what: string): string => `${shapes} shapes ${what}`

/** Several things that were found fit one shape. */
export const severalThings = (things: number): string => `${things} things fit this shape`

/** What the recorded request says of itself, at its head and in the document. */
export const MADE_UP = 'no real AWS account wrote it'

/** The made-up stack that the example on AWS, its pages and its recorded request stand for: named after the command, so it follows the product's name. */
export const DEMO_STACK = `${NAME.command}-demo-agent`

/** What AWS does not trace: said, never drawn as if seen. */
export const NOT_TRACED = {
  socket: "A WebSocket's messages are not traced by AWS: this is the call, not each message.",
  callerOnly: "Seen only from the caller: tracing is off on this API's stage.",
  gatewayOff: "This gateway's own tracing is off: its tools are not seen.",
  searchOff: 'Transaction Search is off in this region: spans are taken in and cannot be read.',
  noAgentSpans: 'The agent writes no spans of its own: its container does not start under opentelemetry-instrument.',
  endpointName: 'The call names the endpoint, not the API: set host:<that host> on the shape.',
} as const
