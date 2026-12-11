import { describeComponents } from './inside.testkit'

describeComponents({
  key: 'c_riders_app',
  name: "Components of the rider's app",
  openedBy: "Rider's app",
  boxes: [
    ['Wallet', '[Component: widget]', "Shows the card that a rider pays with and each receipt, and opens the payment provider's card form for a new card."],
    ['Map screen', '[Component: widget]', 'Shows the docks near a rider on the street map and how many bikes each has, looks up a street and shows the walk to a dock.'],
    ['Ride screen', '[Component: widget]', 'Asks for a bike, shows the code that frees it and the time and price of the ride, and reports a broken bike.'],
    ['Gateway client', '[Component: Dart class]', 'Sends every request of the app to the gateway.'],
  ],
  lines: [
    ['Map screen', 'Ride screen', 'Opens one dock'],
    ['Ride screen', 'Gateway client', 'Asks for a bike'],
    ['Map screen', 'Gateway client', 'Asks for docks'],
    ['Wallet', 'Gateway client', 'Asks for receipts'],
  ],
  starts: ['Wallet', 'Map screen'],
  ends: ['Gateway client'],
})
