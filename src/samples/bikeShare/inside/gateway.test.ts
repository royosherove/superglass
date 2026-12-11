import { describeComponentsInside } from './components.testkit'

describeComponentsInside({
  key: 'c_gateway',
  name: 'Components of the gateway',
  openedBy: 'Gateway',
  stands: 'column',
  components: [
    ['Authentication', 'middleware'],
    ['Rate limiter', 'middleware'],
    ['Router', 'proxy'],
    ['Report writer', 'publisher'],
  ],
  lines: [
    ['Authentication', 'Rate limiter', 'Passes known callers'],
    ['Rate limiter', 'Router', 'Passes each request'],
    ['Router', 'Report writer', 'Hands over reports'],
  ],
  says: [
    'Checks who is asking: a rider, a mechanic or a dock with its key.',
    'Turns away a caller that asks too often.',
    'Sends each request on to the rentals service and each report of a dock to the report writer.',
    'Puts each report of a dock on the queue.',
  ],
  starts: ['Authentication'],
  ends: ['Report writer'],
})
