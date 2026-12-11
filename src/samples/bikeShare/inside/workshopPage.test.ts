import { describeComponents } from './inside.testkit'

describeComponents({
  key: 'c_workshop_page',
  name: 'Components of the workshop page',
  openedBy: 'Workshop page',
  boxes: [
    ['Repair list', '[Component: React page]', 'Lists the bikes that riders report as broken.'],
    ['Bike history', '[Component: React page]', 'Shows every ride and every repair of one bike.'],
    ['Repair form', '[Component: React page]', 'Takes what the mechanic did to a bike and marks it as repaired.'],
    ['Gateway client', '[Component: module]', 'Sends every request of the page to the gateway.'],
  ],
  lines: [
    ['Repair list', 'Bike history', 'Opens one bike'],
    ['Bike history', 'Repair form', 'Starts a repair'],
    ['Repair form', 'Gateway client', 'Sends each repair'],
    ['Repair list', 'Gateway client', 'Gets broken bikes'],
  ],
  starts: ['Repair list'],
  ends: ['Gateway client'],
})
