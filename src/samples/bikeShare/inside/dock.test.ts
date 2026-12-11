import { describeComponents } from './inside.testkit'

describeComponents({
  key: 'c_dock',
  name: 'Components of the dock',
  openedBy: 'Dock',
  boxes: [
    ['Code check', '[Component: C module]', 'Checks the code that a rider types, with a key that only this dock and the rentals service have.'],
    ['Bike reader', '[Component: driver]', 'Reads the tag of a bike that is pushed into a slot.'],
    ['Lock control', '[Component: driver]', 'Opens and closes the lock of each slot.'],
    ['Offline store', '[Component: file store]', 'Keeps each report until it is sent, so that none is lost while the network is down.'],
    ['Report sender', '[Component: client]', 'Sends each report to the gateway, and again later when the network was down.'],
  ],
  lines: [
    ['Code check', 'Lock control', 'Frees the bike'],
    ['Bike reader', 'Lock control', 'Locks the bike'],
    ['Lock control', 'Offline store', 'Records each change'],
    ['Report sender', 'Offline store', 'Takes unsent reports'],
  ],
  starts: ['Code check', 'Bike reader', 'Report sender'],
  ends: ['Offline store'],
})
