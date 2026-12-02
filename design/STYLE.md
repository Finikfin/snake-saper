# Art bible — «Змейка-сапёр»

This is the single source of truth for the visual style. Keep it short. Update it after every approval or rejection by the client.

## Identity

- The **scene** is in the spirit of Alto's Odyssey: flat silhouette layers, depth through haze, mood from sky and light.
- The **characters** are cartoon, in the spirit of slither.io: round, simple, expressive.
- Overall: **funny but not babyish**. Characters have attitude (grumpy, sly, smug), not cuteness.

## Approved (copy these)

- **Ocean background.** Light from the surface with shafts, 4–6 layers of rocks and kelp in haze, a giant ancient fish far away, a dark reef framing the field. Code: `oceanFx()` in `src/ui/app.ts`.
- **Fugu.** Calm: a dark sleepy fish. Danger: inflated, with coral spines. Plus spike tips in the sand. Code: `drawFugu` in `src/render/oceanfx.ts`.
- **Catfish skins.** Code: `src/render/creatures.ts`.
  - «Сом-тупица» is the reference character, best when happy: big chunky head, heavy droopy lids, buck tooth, spots, handlebar whiskers.
  - The other approved skins: slick, noodle, axolotl, bramble.
- **«Бездный неон»**: an abyss eel with a biolume wave running along the body. It is approved as a regular pool skin.
- **Legendary epoch reward = «Рентген-червь»**: a translucent glowing worm with its skeleton visible inside, x-ray style. The face is friendly or sly and alive, NOT robotic or skull-like, in the catfish-family cartoon style.
- **«Рентген-червь» (xray)** is liked but reads as an eel. A clearer skeleton variant (`xray2`) was requested for comparison.
- **The field has no frames or borders.** Open edges show that the snake can pass through them (torus).
- **Layout at 360×640** (`shots/layout-360x640.png`) is liked.
- **Layout.** The scene and score on top, the field low for the thumb, the die and event under the field (`refs/medieval-game-mock.png`).

## Rejected (never repeat)

- Realistic anatomy: gill plates, scutes, serrations, fin rays.
- Cute or baby looks: big googly eyes as the main feature, blush, smiles, chibi proportions.
- Hollow Knight or Sea of Thieves direction.
- A glossy plastic tube body, a uniform tube with a stepped head, a spear or arrow head, a translucent tail smear.
- The «Пузырь-угорь» (rascal) skin.
- Turquoise circles (rings) on safe sand cells in help mode: they look cheap and clutter the field.
- Too bright and pastel (the 2026-11-25 brightening): it lost the deep-abyss vibe. Aim between the two: deep, but readable.
- A fugu that stays visible after a hint: it must blink and then disappear.
- Any darkness overlay on the ocean field (light mechanic): OCEAN_PALETTE darkness stays 0, and the field is always fully lit.
- Fugu visible before the player has been shown them. Fugu stay hidden in the sand; they appear only during a teaching moment or after a hit.
- A fugu hint shown as a blinking spiky silhouette: it does not read as a hint. Teaching pauses that just freeze the game do not read as a hint either.
- Pearls as a defuse reward: a defused fugu just gives points (+N), with no pearl concept.
- Violet x-ray worms; a skull head on the x-ray worm (2026-11-25: use green or translucent white instead, with a living cartoon head)
- A robotic or skull face on a legendary skin (the old «Костяной реликт» face).
- Карта/лестница эпох на главном экране Эволюции.
- Mob from a mine (alt mode, 2026-12-02): a mob built on the flat geometric mine sprite with a cartoon face and burrow added on top. It reads as "digital" first and cartoon later. A mob must be one style from the first frame to the burst.
- Teeth or jaws on an amoeba bite (2026-12-02): an amoeba has no teeth. Every snake form eats in its own way.

## Colour language (gameplay)

| Meaning | Colour | Shapes |
|---|---|---|
| Danger, bad, get away | red / coral `#FF6B5E` | sharp |
| Safe or helpful | turquoise `#7FE0E0` or blue `#8FC9FF` | round |
| Goal or reward | gold `#FFC978` | sparks, outline |

These three are reserved: never use them for decoration or as a main skin colour. The scene uses its own palette per epoch (ocean: deep blues, teal haze, sand `#4E4636`).

## Characters

- The silhouette must read at a 40 px cell.
- The body is made of round segments or a smooth tube, with one simple pattern.
- Emotions show through eyes, lids and mouth: normal, happy (the best state), scared, hurt (X eyes).
- Legendary skins get one cheap signature animated effect.

## Tech

- Canvas 2D only, no image files.
- Cache heavy drawing as sprites; keep 60 fps on a phone.
- Respect «Уменьшить анимации».
