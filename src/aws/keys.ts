import { fold } from './binding'
import type { Binding } from './binding'

/**
 * The names by which a source calls a thing (docs/live-aws.md, "The rule"). A key says what kind of name it is,
 * so that a tool called "orders" and a host whose first label is "orders" are two things:
 *
 *   arn:…        an ARN, whole            id:…       an id: an ARN's last part, a host's first label
 *   host:…       a host, whole            service:…  a service's name (`service.name`)
 *   logs:…       a log group's name       stack:… and tag:…  what a connection resolved
 *
 * A binding gives its keys (`keysOf`), a thing an account said gives its own (`seen.ts`), and a match is one
 * common key: the page knows no account. All folded.
 */

/** A host's keys: itself, its first label, and the part of that label before `-vpce-` (a private API called through an endpoint tied to it). */
export function hostKeys(host: string): string[] {
  const name = fold(host)
  if (name === '') return []
  const label = name.split('.', 1)[0]
  const tied = label.indexOf('-vpce-')
  return [`host:${name}`, `id:${label}`, ...(tied > 0 ? [`id:${label.slice(0, tied)}`] : [])]
}

/** An ARN's keys: itself, and its last part as an id. */
export function arnKeys(arn: string): string[] {
  const text = fold(arn)
  const last = text.slice(Math.max(text.lastIndexOf('/'), text.lastIndexOf(':')) + 1)
  return last === '' ? [text] : [text, `id:${last}`]
}

/** The log group an AgentCore runtime writes to, by its id. */
const runtimeLogs = (resource: string): string[] => (resource.startsWith('runtime/') ? [`logs:/aws/bedrock-agentcore/runtimes/${resource.slice('runtime/'.length)}-default`] : [])

/**
 * Every key a binding is matched by. None for an ARN that ends in `*` (it is held against a key's beginning), for
 * a tool (held against the beginning of a tool's name) and for the caller (read from a request's first span).
 */
export function keysOf(binding: Binding): string[] {
  switch (binding.form) {
    case 'arn':
      if (binding.open) return []
      if (binding.service === 'logs' && binding.resource.startsWith('log-group:')) return [binding.text, `logs:${binding.resource.slice('log-group:'.length)}`]
      return [...arnKeys(binding.text), ...(binding.service === 'bedrock-agentcore' ? runtimeLogs(binding.resource) : [])]
    case 'host':
      return hostKeys(binding.name)
    case 'stack':
    case 'tag':
    case 'service':
    case 'logs':
      return [binding.text]
    case 'tool':
    case 'client':
      return []
  }
}
