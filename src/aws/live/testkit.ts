import type { Seen } from '../seen'

/** For this folder's tests: one thing an account said, as far as a test says it. */
export function seen(said: Partial<Seen> = {}): Seen {
  return { source: 'span', at: [], calls: [], tool: '', type: '', name: 'a span', start: null, seconds: null, failed: false, why: '', trace: 't1', span: 's1', parent: 'p1', ...said }
}
