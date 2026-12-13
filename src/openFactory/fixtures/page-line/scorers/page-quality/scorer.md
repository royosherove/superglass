---
name: page-quality
description: Judges whether a published page can be followed by someone who has never done the task.
scopeMode: task
labels:
  - value: clear
    score: 1.0
    description: Every step can be followed, and every example runs.
  - value: thin
    score: 0.5
    description: True, but a step or an example is missing.
  - value: wrong
    score: 0.0
    description: A step or an example does not do what the page says.
passingScore: 0.8
samplingRate: 25
---
# Rubric

Read the page as someone who has never done the task.

1. Does the page say at its head what the reader can do at its end?
2. Can each step be done with what the steps before it gave?
3. Return `clear`, `thin` or `wrong`.
