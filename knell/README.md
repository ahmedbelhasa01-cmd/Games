# KNELL 弔鐘

A small soulslike. One drowned abbey, four fights, one shortcut, one boss. 10 to 15 minutes the first time.

## Run

Needs Node 20.19+ (or 22.12+) and desktop Chrome with hardware acceleration on.

```bash
cd knell
npm install && npm run dev
```

Open the address it prints (http://localhost:5173). Everything is bundled; no network is used at run time.

`npm run build` writes a static build to `dist/`, `npm run preview` serves it.

## Controls

| | Keyboard and mouse | Gamepad |
|---|---|---|
| Move / look | WASD / mouse | left / right stick |
| Light attack | left button | RB |
| Heavy attack | right button | RT |
| Roll (standing still: step back) | Space | B |
| Sprint | hold Shift | hold B |
| Guard | hold F | hold LB |
| Lock on | Q or middle button | press right stick |
| Change target | mouse wheel | flick right stick |
| Drink Chrism | R | X |
| Change weapon | Tab or X | d-pad right |
| Interact | E | A or Y |
| Pause | Esc | Menu |
| Skip a cutscene | hold Space or Enter | hold A |

Attack while sprinting or straight out of a roll for a different swing. Attacks commit: a roll pressed during one waits for its recovery.

## Settings

Options on the title and pause screens: render quality (low, medium, high, ultra), volumes, camera sensitivity, inverted look, camera shake, subtitles. On a slower GPU start with medium.

## Debug keys

| Key | |
|---|---|
| F3 | draw hurtboxes, swept blade volumes and hazard radii |
| F4 | cannot be hurt, on / off |

## Tests

```bash
npx playwright install chromium
```

```bash
npm test
```

They drive the game through a scripted input path at a fixed 1/60 s step: roll timing and invulnerability, commitment and buffering, stamina, foot slide, a hit matrix for every weapon and boss attack, and the menus. `play.html` is the whole game under that test control (`window.T`), `yard.html` a grey room for single moves. `npm run bots` plays the game from the title to the victory screen, and fights the boss with a 250 ms reaction delay.

## Where things are

`src/anim` animation core, `src/combat` weapons, hit sweeps, `src/actors` player, foes, boss, `src/game` rules, flow, camera, `src/cutscene`, `src/world`, `src/render`, `src/vfx`, `src/audio`, `src/ui`. `tools/` holds the Blender and audio build scripts that made the assets. [DECISIONS.md](DECISIONS.md) says why, [CREDITS.md](CREDITS.md) says whose.
