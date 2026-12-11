---
name: Reply quality
description: Judges whether the answer to a ticket is clear, kind and true to what was done.
stages:
  - reply
labels:
  - value: good
    score: 1.0
    description: Clear, kind and true.
  - value: unclear
    score: 0.5
    description: True, but hard to follow.
  - value: wrong
    score: 0.0
    description: Says something that was not done.
passingScore: 0.8
samplingRate: 50
---
# Rubric

Read the answer as the customer would.

1. Does it say what happened and what was done?
2. Is every claim backed by the work of the stages before it?
3. Return `good`, `unclear` or `wrong`.
