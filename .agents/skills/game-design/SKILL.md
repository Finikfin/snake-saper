---
name: game-design
description: >-
  Game design rules for «Змейка-сапёр». Use this skill when designing or changing
  a mechanic, an event, a level, onboarding or the tutorial, feedback or juice,
  or when judging whether something is intuitive.
---

# Game design — «Змейка-сапёр»

The current plan lives in `design/PLAN.md`; read only the section you need.

## Core principles

1. **Show, don't tell.** A mechanic must explain itself through how it looks and reacts. The only
   text allowed is the goal line under the field and bubbles of at most 4 words. If a mechanic
   needs a sentence, redesign the visual.
2. **One language.** Red/coral and sharp means danger, so leave. Turquoise and round means safe or
   help. Gold means goal or reward. Never break this mapping.
3. **Telegraph, then act.** Every threat shows its exact zone about 2 s before it hits. Whatever
   gets hit was inside the shown zone, so death always feels fair.
4. **Teach in the moment.** Teach the first time a mechanic matters, not up front:
   - slow the game for 1–2 s;
   - highlight the object;
   - let the player act;
   - never repeat the lesson.
   No separate lessons, no walls of rules.
5. **Introduce, develop, twist** (kishōtenketsu). Each level introduces ONE new thing, shows it
   safely, then combines it with what the player already knows. Never introduce two new things at
   once.
6. **Feedback for every action within 100 ms**: sound, squash, particles, a number popping. Big
   wins (defuse, combo) get a bigger moment: a punch zoom, slow motion, rewards flying to the HUD.
7. **Readability over beauty.** On a 360 px phone, the numbers, the head and the danger zones must
   read in under half a second. Decoration never competes with them.
8. **Fair randomness.** Seeds must be solvable without guessing, which the generator already
   checks. Events add pressure, not coin flips.
9. **Rewards worth chasing.** Starter, earned and legendary tiers must look clearly different.
   Legendary gets a signature effect.
10. **Don't overengineer.** Choose the smallest change that makes the thing obvious. If unsure,
    make one prototype, screenshot it and ask.

## Checklist for any new mechanic or event

- What does the player see 2 s before it happens?
- Which colour and shape language does it use?
- What is the first-time moment (slow motion plus highlight), and how does it look later?
- What feedback marks success and failure?
- Does it fit in the existing layout without covering the field?

## Token economy

- Read files narrowly: grep first, then read only the relevant range.
- Take at most 2–3 screenshot iterations per task, then report.
- Record approvals and rejections in `design/STYLE.md` so nobody re-explores dead ends.
