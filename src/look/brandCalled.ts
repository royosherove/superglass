import { withoutUnseen } from '../api/unseen'
import { oneLine } from '../model/line'

/**
 * What a brand is called where the page says it: on one line and without the marks that nobody sees, some of which
 * turn the order of all that follows them. A name of such marks alone is said by the id of the brand.
 */
export const brandCalled = (name: string, id = 'with no name'): string => oneLine(withoutUnseen(name)) || id
