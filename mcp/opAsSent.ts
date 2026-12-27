import { z } from 'zod'
import { OP_NAMES } from '../src/api'

/** What an operation of `ops` must be, as the list of the tools states it: a record that names an operation, with whatever fields beside. */
const opStated = z.looseObject({
  op: z.enum([...OP_NAMES] as [string, ...string[]]).describe('Which operation; the other fields depend on it (get_catalogue with "operation" gives them).'),
})

const { $schema: _dialect, ...OP_SCHEME } = z.toJSONSchema(opStated)

/**
 * An operation of `ops`: held to `opStated`, in its sentences, and handed on as it was sent, with every key of its
 * own. The library's reading of a record leaves a key called `__proto__` out of what it hands on, so that the
 * server, which refuses a field that no operation has, would not be shown it.
 */
export const opSchema = z
  .unknown()
  .superRefine((sent, held) => {
    for (const issue of opStated.safeParse(sent).error?.issues ?? []) held.addIssue({ ...issue })
  })
  .meta(OP_SCHEME)
