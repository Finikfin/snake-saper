---
name: ui-no-slop
description: Rules for designing game UI that does not look AI-generated or templated and matches the amoeba-world art of «Змейка-сапёр». Use for any screen, HUD, panel, button, icon, card, popup, tab, or text layout.
---

# UI without neural slop — «Змейка-сапёр»

Sources distilled: Anthropic `frontend-design` skill (anthropics/skills), samber `frontend-design-deslop`. Adapted for a mobile game, not a website.

## Match the game first
- The UI is a part of the amoeba world: painted gouache look of `public/sprites/e0/wall-a.png` and the approved characters (`design/STYLE.md`), clean confident shapes, even line weight, readable at small size. Not hyperrealism, not glossy plastic, not flat SaaS.
- Read `design/STYLE.md` (approved/rejected) and `design/refs/` before drawing. Never repeat anything rejected there.
- Palette comes from the world (water, turquoise `#7FE0E0`, coral `#FF6B5E`, gold `#FFC978`), not from a default theme. 4–6 named hex values, written down in the task report.

## The slop tells to avoid (they signal "generated")
- One border-radius and one soft grey shadow on every card; screens chopped into identical rounded boxes.
- Purple/indigo gradients, gradient washes as decoration, glassmorphism with no reason.
- Tracked-out ALL-CAPS eyebrow labels above everything; meta strings joined with middle dots; `→` on every button; numbered markers (01/02/03) where nothing is a sequence.
- Accenting one word of a headline; stock "emoji as icons"; Inter/Roboto/system as the only look.
- Fade-and-slide-up on everything, hover effects on every element. Motion only to answer a tap or to mark ONE important moment.
- Decoration that carries no information. Borders, dividers, badges and labels must encode something.

## Do instead
- Decide the single memorable element per screen (the thing the eye hits first) and keep all else quiet. Remove one accessory before finishing.
- Hierarchy by size, weight and colour, not by boxes. Thumb zone: key actions low on a 360×640 screen, targets ≥44 px.
- Shapes and icons come from the world: bubbles, membranes, organic curves with consistent weight, not generic rounded rectangles from a UI kit.
- Type: pick a face with character that reads on a phone; one or two families; a real scale (not everything 14/16 px). Cyrillic must render properly.
- Text is design too: plain verbs, sentence case, one job per label, same name for the same action everywhere. Every visible word is checked for spelling and truncation (the judge reads every text at 2x).
- Empty and failure states say what happened and what to do.

## Process
1. Write a short plan: palette (named hex), type roles, layout sketch (ASCII), the memorable element. Compare it against the generic default you would draw for any game; if it matches, change it, and say what you changed.
2. Build. Screenshot at 360×640 and 390×844, look at them yourself, fix, repeat.
3. Before/after screenshots into `design/shots/`. Everything goes to the judge before the client sees it. Headless browser only, no visible windows.
