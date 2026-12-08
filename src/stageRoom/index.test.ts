import { expect, it } from 'vitest'
import * as room from './index'

it('hands the page and the table the function, the list and the numbers they hold a place against', () => {
  expect(Object.keys(room).sort()).toEqual(['CLEARANCE', 'MARGIN', 'MESSAGES_NEVER_UNDER', 'MOST_GIVEN', 'NOT_OF_THE_ROOM', 'PRESS_REACH', 'RANKS', 'READ_AS_FIXED', 'SAME', 'STAY_PX', 'TOOLS_BAND', 'placeKey', 'placeRoom', 'rankOf', 'waitsForRest'])
})
