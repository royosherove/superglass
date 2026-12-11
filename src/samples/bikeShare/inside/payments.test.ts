import { describeComponentsInside } from './components.testkit'

describeComponentsInside({
  key: 'c_payments',
  name: 'Components of Payments',
  openedBy: 'Payments',
  stands: 'row',
  components: [
    ['Charges', 'controller'],
    ['Refunds', 'controller'],
    ['Provider client', 'client'],
    ['Receipts', 'service'],
  ],
  lines: [
    ['Charges', 'Provider client', 'Sends each charge'],
    ['Refunds', 'Provider client', 'Sends each refund'],
    ['Provider client', 'Receipts', 'Reports each answer'],
  ],
  says: [
    'Takes each request to charge a ride that has ended.',
    'Gives the money back for a ride that was charged by mistake.',
    'Speaks to the payment provider and takes what it reports back, at once or later by a callback.',
    'Hands the receipt of each charge back to the rentals service, which keeps it with the ride.',
  ],
  starts: ['Charges', 'Refunds'],
  ends: ['Receipts'],
})
