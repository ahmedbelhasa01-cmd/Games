# DECISIONS

Running log. Newest decisions are appended to each section; superseded ones are struck through rather than removed.

## Art direction (written before any modelling)

A drained sea-bed abbey at the last minute of dusk: a pale, low, sulphur-white sun hangs directly behind the belfry, so everything between you and it is silhouette, wet slate and cold ash-blue shadow.
Fog is the subject, not an effect: it is thick, layered and lit from behind, every space is composed as dark foreground / mid-tone arch / bright distance, and the belfry always sits at the end of that recession.
The world is almost monochrome (slate, bone, verdigris, tarred wood); ember-vermilion is reserved for things that can kill you: the crack in the boss's bell, wind-ups, phase-two fire and the danger states of the UI.

## Setting

- **KNELL / 弔鐘.** Saltreach Abbey was built on a seabed held dry by the ringing of a dusk bell. The ringer stopped tolling for the dead and began keeping them. No bell was ever rung for the player, "the Unrung", so they cannot stay dead: that is the respawn.
- Boss: **Ormund, the Bell-Worn** - about 4.6 m, head sealed in a cracked bronze bell, a yoke beam of smaller bells across the shoulders, and the bell's clapper used as a maul. The toll of the bell is both his voice and his tell.
- Foes: **Drowned** (shambling parishioners), **Mourner** (veiled swordsman), **Pallbearer** (slow, armoured, two-handed).
- Currency **Obols**, checkpoint **Vigil** (lamp), flask **Chrism**. Death reads **UNMOURNED**, victory **THE KNELL IS RUNG**.

## Technology

- three.js (WebGL2), Vite, TypeScript, Rapier3D-compat (trimesh level, kinematic character controller, shape casts), Playwright.
- Everything is kinematic, so the simulation runs on a clamped variable step in play and on a fixed 1/60 s step in test mode. Rendering is decoupled, so bots can run faster than real time.
- **Animation is not `AnimationMixer`.** Cross-fading rotations is what makes web games look like web games. Clips are baked to int16 quaternions; transitions are inertialised (the previous motion's offset and velocity decay out, so nothing pops); strafing is done by orientation-warping the hips; attacks are played through a hand-made game-time to clip-time curve, so anticipation, contact and recovery are tuned without touching the clip; planted feet are pinned in world space and take real steps when the body outruns them.

## Assets

- Only hosts reachable from the build machine could be used. quaternius.com, itch.io, polyhaven.com, ambientcg.com, freesound.org, opengameart.org and kenney.nl are all blocked by its network policy; git hosts, npm and PyPI are not.
- Quaternius **Universal Animation Library 1 & 2** clips and the **Modular Character Outfits - Fantasy** come from the CC0 art folders of the Mesh2Motion repositories. Same skeleton, verified: all non-leaf bone names match, bind pose differs by at most 6.5 cm / 12.7 degrees, local rotations transfer directly.
- **KayKit** Adventurers / Skeletons / Dungeon Remastered: cloned and checked (CC0). Characters rejected: chibi proportions and a different 41-joint rig. Mixing them in would break the style rule.
- Recorded audio: VSCO 2 Community Edition (CC0 orchestral samples).
- Voice: VOICEVOX Engine 0.26.2 running locally.
- Extra recordings (Versilian Community Sample Library, Simone Piervergili, supercontinent, Karoryfer instruments, Kajahdus impulse responses, Still North Media weapon sample): public GitHub repositories, each with its own CC0 file, listed in CREDITS.md.

## Combat

- **The third weapon is a pike**: the sword owns tempo and the greatsword owns arcs and poise, so the pike owns distance. Its thrusts are derived from staff and mining clips, turned so that the point lands dead ahead.
- Weapons are swept as capsules between sub-frame positions, only in active frames, against per-limb hurtboxes. One hit per target per swing.
- Attacks close the gap to a target but stop at its surface; without that, running and heavy attacks passed through a target at close range and missed.
- Horizontal boss swings are pulled down by IK so that a 4.6 m boss hits a 1.8 m player with the visible weapon, not with an invisible volume below it.
- **One roll answers one thing.** Shock rings start at the edge of the burst that causes them, and the fire slam's ring comes half a second after the slam. Before that, blast and ring overlapped at 4 to 5 m and no single roll was safe.
- Ormund's kick became a stomp: a shin at his size passes over a man's head, so the visible kick could never have hit.
- Boss health was cut from 1500 to 1280 after the 250 ms bot needed about 200 s of perfect play.
- Ormund can be locked on from 40 m (others 22 m): he waits 27 m from the fog gate, and a player walking in could not lock on.
- Camera 4.55 m back; 6.5 m and wider on Ormund, so that the raised clapper, which is the tell, stays in frame.
- Foes near the Long Stair face away from it. The walk back to the boss is about 20 s and nobody has to be fought on it.

## Flow

- Dying to the boss skips the intro on the next attempt; the fog is walked through again, the fight starts at once. The death screen can be cut short after 1.9 s.
- The opening ends on the exact frame the player starts from: the get-up clip's root motion is played backwards into the lying position instead of teleporting afterwards.
