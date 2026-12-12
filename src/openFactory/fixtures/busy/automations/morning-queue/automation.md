---
enabled: true
stage: press
runner: shop-linux
triggers:
  - provider: schedule
    event: cron_fired
    cron: "0 6 * * 1-5"
---
Print what waited overnight.
