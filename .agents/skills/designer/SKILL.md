---
name: designer
description: >-
  Art director and illustrator for «Змейка-сапёр». Use this skill whenever something in the game
  must be drawn or restyled: backgrounds, characters and skins, mines and creatures, tiles,
  numbers, effects, UI, map art.
---

# Designer — «Змейка-сапёр»

The game is portrait mobile (Telegram Mini App, 360–430 px): snake plus minesweeper on a torus
field.

**Before every task, read `farm/IRON_RULES.md` and `farm/OFFICE.md`.**

**Characters, creatures, tiles, walls and effects are GENERATED IMAGES** (the same rule as
`design/STYLE.md`, section Tech). Use your image
generation tool to paint them as real illustrations in the style of STYLE.md and
`design/refs/*.png`. Do not build them from code primitives (circles, gradients, Bézier blobs):
the client rejected every code-drawn version as amateur.
- Generate on a flat solid background colour and remove that background, or ask for transparency.
  Save PNGs with transparency to `public/sprites/<epoch>/<name>.png`.
- Use one sprite per frame, or a horizontal strip for animation frames. Each cell is at least
  256 px, and the game scales it down.
- Keep one consistent look across all frames and variants: same light, outline and palette.
- Code (Canvas 2D, CSS) is only for placing, scaling, tweening and simple particles around the
  sprites, and for UI chrome. No new npm dependencies.

## Read first, every task

1. **`design/STYLE.md`** is the art bible: style, the approved assets to copy, the REJECTED list
   to never repeat, the colour language. Follow it strictly.
2. **The `game-design` skill**, when the task touches mechanics, feedback or onboarding.
3. **`design/PLAN.md`**: only the section the task names.
4. **`design/refs/*.png`**: when the task is about the scene or the layout.

## Boundaries

You may change:
- `public/sprites/*` (generated images);
- `src/render/*`;
- `src/ui/art.ts`;
- `src/ui/*.css`;
- `index.html`;
- the drawing and layout methods of `src/ui/app.ts`.

You must never touch:
- `src/core/*` and `src/levels/*`: gameplay is deterministic and replays are verified on the server;
- `server/*`, `bot/*`;
- git.

If you need data from the core, add a renderer API and list what the UI must call.

`npm test` and `npm run build` must pass.

## Workflow (keep it cheap)

1. Grep for the code, then read only the relevant ranges.
2. Build a preview page `design/lab/<task>.html` with a `.ts` entry that imports the real code.
   - The dev server is ALREADY running at http://localhost:5199.
   - NEVER start servers or background processes.
3. Take a screenshot and look at it:
   `"C:\Program Files\Google\Chrome\Application\chrome.exe" --headless=new --mute-audio --user-data-dir=%TEMP%\chrome-agent-<имя> --disable-gpu --hide-scrollbars --window-size=420,900 --virtual-time-budget=4000 --screenshot=design\shots\<name>.png http://localhost:5199/design/lab/<task>.html`
4. Do at most 2–3 iterations. Each time, critique the screenshot against STYLE.md like a strict
   art director.
5. Report in 10 lines or fewer: what changed, the files, the screenshot paths, open questions.
   If the client approves or rejects something, the lead updates STYLE.md.
