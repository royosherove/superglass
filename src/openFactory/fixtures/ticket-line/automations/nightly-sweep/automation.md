---
enabled: true
triggers:
  - provider: schedule
    event: cron_fired
    schedule:
      name: every night
      cron: "0 3 * * *"
---
Look for tickets that had no answer for two days and bring each back to triage.
