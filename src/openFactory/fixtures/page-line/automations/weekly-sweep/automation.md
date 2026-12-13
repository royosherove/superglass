---
enabled: true
stage: plan
triggers:
  - provider: schedule
    event: cron_fired
    schedule:
      name: every Monday morning
      cron: "0 7 * * 1"
---
Look for pages whose examples were last tried more than a year ago and plan a fresh try of each.
