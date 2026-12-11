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
- **Virus mob A** (APPROVED 2026-12-04; design/gen/mob-a.png → public/sprites/e0/mob-a-0..3.png): a round wine-red capsid with coral knob spikes, faceless, in the snake style (flat fill, thick soft outline, light rim). The client preferred it over B (hexagon) and C (horns).
- **Risk walls, painted style A** (APPROVED 2026-12-03; public/sprites/e0/wall-a.png, wall-r4-a.png). All code-drawn walls are rejected (see Rejected).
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
- Mob variants A/B/C and amoeba eating v1/v2 from design/lab/mob-variants.ts (2026-12-02): the client rejected all of them as crooked and badly drawn (these are the old code-drawn versions; the later generated sprite of mob A was APPROVED on 2026-12-04, see Approved). Wobbly outlines, muddy small details, uneven proportions, and an effect that covers the cell do not pass. Bar: clean confident shapes, even line weight, a readable silhouette at 30 px, a polished look at 4x zoom, and quality equal to or above the snakes in the game.
- Risk clouds A/B/C from design/lab/risk-cloud.ts (2026-12-03): the client rejected all of them hard. A red gradient laid over the same tiles plus an eye in a crack reads as cheap and amateur. Procedural Canvas art keeps failing the quality bar; do not offer more variants of it without a new approach.
- Risk sprites (2026-12-03): the client approved painted style A only (public/sprites/e0/wall-a.png, wall-r4-a.png: watercolour/gouache glassy tissue, the virus peeking from a torn slit). Everything else was rejected: style B, and the contagion clouds of both styles, which read as fire or explosions, are too heavy and cover the numbers. Next contagion must be painted in style A and must not look like fire or smoke.
- Code mine variant B «bulb with fuse» (design/lab/mine-code.ts, 2026-12-03): the client said it reads as a watermelon, though "turned out not bad". Avoid striped round shapes for mines. The clean code finish is acceptable; the next try keeps that finish with a different silhouette.
- All mine variants of 2026-12-03 rejected as garbage: code A/B (design/lab/mine-code.ts) and painted v1 blob, v2 urchin, v3 bubble cluster (design/gen/mine-v1..3.png). The urchin does not fit the amoeba world. Do not iterate further without a reference from the client.
- Code walls of the patch (2026-12-03), rejected hard ("never show such bad design again"): merged closed cells with a noise-grain texture, the red boiling noise texture over risky cells, and before that the red bulge "pimples". All of them are off (mergeWalls/riskPulse = false); the old tile look is back. Do not bring back noise textures or bulges in code.
- Gemini mines v4 parasite cell, v5 phage, v6 sporangium (design/gen, 2026-12-03): rejected like all the earlier ones ("as bad as a drawing can be"). Ten mine variants in a row have missed (code A/B, painted v1–v6, snake-style blob and virus). Without a reference image from the client, no new mine variants.
- Snake-style code mines (src/alt/mine-blob.ts: the blob cell and the spiked virus, 2026-12-03): rejected ("even worse", "disgusting"). Not wired into the game.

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

- Rendering is Canvas 2D. Characters, creatures, tiles, walls and effects are GENERATED IMAGES: transparent PNG sprites in `public/sprites/<epoch>/<name>.png` (cells of at least 256 px), placed with `drawImage`. Code only places, scales, tweens, adds simple particles and draws UI chrome. The designer skill follows this same rule.
- Cache heavy drawing as sprites; keep 60 fps on a phone.
- Respect «Уменьшить анимации».

## Отклонено клиентом (2026-12-10)
- UI T-324 целиком: скетчевая мультяшная змея на главном экране и иконка змеи на экране режимов — «уебищно». Нужна графика как у амёб в игре, не «графика скетчей». UI T-324 не принят.
- «Дизайн лучше, но всё ещё нейрослоп»: плоская тёмно-синяя заливка фона и шаблонные значки (кружки-эпохи, монетка-звезда, полоска из блоков) отклонены. Фон и значки брать из мира уровня.
- Плоский бледный силуэт `evo-0.png` на главном экране (оценка лида, не заказчика; сверено с CLIENT_DISLIKES.md): нужен игровой рендер существа из уровня.

- 2026-12-11: статичный узор из плиток за меню отклонён. Нужен живой анимированный мир игры за меню, текст только на плотных подложках; объёмные значки-спрайты и крупные шаблонные заголовки — «нейронные».
