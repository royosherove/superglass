import { describeComponents } from './inside.testkit'

describeComponents({
  key: 'c_riders_app',
  name: "Components of the rider's app",
  openedBy: "Rider's app",
  boxes: [
    ['Map screen', '[Component: widget]', 'Shows the docks near a rider on the street map and how many bikes each has.'],
    ['Ride screen', '[Component: widget]', 'Asks for a bike, shows the code that frees it and the time and price of the ride, and reports a broken bike.'],
    ['Gateway client', '[Component: Dart class]', 'Sends every request of the app to the gateway.'],
    ['Wallet', '[Component: widget]', 'Shows the card that a rider pays with and each receipt.'],
  ],
  lines: [
    ['Map screen', 'Ride screen', 'Opens one dock'],
    ['Ride screen', 'Gateway client', 'Asks for a bike'],
    ['Wallet', 'Gateway client', 'Asks for receipts'],
    ['Map screen', 'Gateway client', 'Asks for docks'],
  ],
  starts: ['Map screen', 'Wallet'],
  ends: ['Gateway client'],
})
