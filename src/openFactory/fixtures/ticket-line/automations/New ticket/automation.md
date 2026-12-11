---
displayName: New ticket
triggers:
  - provider: github
    event: issue_labeled
    filter:
      repos: [example-org/helpdesk-app]
      labels:
        in: [ticket]
  - provider: webhook
    event: received
---
Take the new ticket and guide it through the blueprint.
