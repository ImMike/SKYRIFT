<a href="https://immike.github.io/SKYRIFT/"><img src="media/skyrift.jpg" width="100%" alt="SKYRIFT — a third-person roguelike shooter. Flare watches the sun set over the floating islands."></a>

<p align="center">
  <a href="https://immike.github.io/SKYRIFT/"><img src="media/play.svg" width="285" alt="Play SKYRIFT in your browser"></a>
  <br><br>
  <b>Free to play &nbsp;·&nbsp; Single-player &nbsp;·&nbsp; Keyboard &amp; mouse &nbsp;·&nbsp; No install</b>
  <br>
  <a href="#screenshots">Screenshots</a> &nbsp; / &nbsp;
  <a href="#choose-your-survivor">Survivors</a> &nbsp; / &nbsp;
  <a href="#first-run">Controls</a> &nbsp; / &nbsp;
  <a href="#run-locally">Run locally</a>
</p>

# SKYRIFT

**SKYRIFT is a free 3D third-person roguelike shooter that runs in your browser.** Charging a sky gate takes 90 seconds inside the ring. Step out and the charge stops. The boss doesn't.

Every detour buys you another chance at better loot, but the enemies get stronger while you shop. After five gates, take your build back to the beginning for a harder loop or bring it to the citadel. There's one catch: **the final boss can steal everything you're carrying.**

## Screenshots

<p align="center">
  <a href="media/saffron-reach.jpg"><img width="49%" src="media/saffron-reach.jpg" alt="Flare fires a piercing shot at the Veil of Tides beneath the aqueducts of Saffron Reach"></a>
  <a href="media/vesper-hollow.jpg"><img width="49%" src="media/vesper-hollow.jpg" alt="Rig's two turrets chain lightning between enemies in the glowing mushroom forest of Vesper Hollow"></a>
  <a href="media/sunweald.jpg"><img width="49%" src="media/sunweald.jpg" alt="Kite aims Cloudburst above the grasslands and stone arches of Sunweald"></a>
  <a href="media/opal-fault.jpg"><img width="49%" src="media/opal-fault.jpg" alt="Kite searches for loot among floating crystals in the lunar landscape of Opal Fault"></a>
  <a href="media/cinnabar-court.jpg"><img width="49%" src="media/cinnabar-court.jpg" alt="The red sky gate at 60 percent charge during a guardian fight in Cinnabar Court"></a>
  <a href="media/crown-of-day.jpg"><img width="49%" src="media/crown-of-day.jpg" alt="The Orrery of Ash unleashes rotating shockwaves in the Crown of Day citadel"></a>
  <br>
  <sub>Staged in-engine screenshots from all six environments. Select an image for the full 1600 × 900 capture.</sub>
</p>

## Choose your survivor

<p align="center">
  <img width="32%" src="media/flare.jpg" alt="Flare, the orange-scarfed gunslinger">
  <img width="32%" src="media/kite.jpg" alt="Kite, the sky archer with a turquoise energy bow">
  <img width="32%" src="media/rig.jpg" alt="Rig, the armored machinist">
</p>

**Flare · Gunslinger** — Alternate twin sidearms at six shots a second. Line up a pack and fire Rail Flash straight through cover. Every enemy the shot passes through adds another 120% base damage. Roll through the counterattack, then stun the survivors with Overdrive.

**Kite · Sky archer** — Keep sprinting while your arrows home in. Throw a Prism Disc that hits up to six times, blink straight up, then hover and aim a storm of slowing arrows. A good first pick if you'd rather watch the battlefield than the crosshair.

**Rig · Machinist** — Charge eight bouncing plasma grenades, set proximity mines and raise a shield your allies can shoot through. Deploy two Watchtowers. Both inherit your inventory, including gear picked up *after* placement, and trigger their own item effects.

## Build a chain reaction

Find **28 passive items and four pieces of active equipment** across five rarities. Gear appears on your character and turrets. Open caches, repair drones, gamble at shrines, or scrap unwanted items to feed a printer.

- **Forked Current + Comet Pod:** A shot can arc between enemies. Each arc gets a reduced chance to launch a homing missile. Add Nova Seed for explosive hits.
- **Ratchet Coil + Pinpoint Lens + Ruby Iris:** Fire faster, land more critical hits and heal on each crit. Flare's Overdrive gains extra shots as well as speed.
- **Glass Eclipse + Second Wind:** Double your damage at the cost of half your maximum health. Spend the extra midair jump staying out of reach.

Fight through fire, ice and electric elites. Defeat the Cragwalker, the Veil of Tides and Cinder Maw. The fifth gate lets you **loop indefinitely** or ascend to face the **Orrery of Ash**.

<details>
<summary><b>Citadel field notes · final boss spoilers</b></summary>

Watch for the line that telegraphs the first dash. In phase two, jump the rotating shockwaves while clearing the reinforcements. In phase three your inventory disappears. The Orrery can use your own effects against you, so keep landing hits to win your gear back.

When the core collapses, you have **60 seconds** to reach the rescue ship. Press **E** to board.

</details>

## First run

[Launch SKYRIFT](https://immike.github.io/SKYRIFT/) in a desktop browser with hardware acceleration enabled. Select **Play → survivor → Launch run**. Grab the supply cache near spawn, then follow the red embers to a sky gate. Defeat its guardian **and** fill the charge meter to leave.

- <kbd>WASD</kbd> move · <kbd>Shift</kbd> sprint · <kbd>Space</kbd> jump
- **Mouse** aim · **Left click** primary · **Right click** secondary
- <kbd>Q</kbd> utility · <kbd>R</kbd> special · <kbd>F</kbd> equipment
- <kbd>E</kbd> interact · <kbd>Tab</kbd> inspect inventory · <kbd>Esc</kbd> pause

Use the **Field Guide** on the [title screen](media/title.jpg) for every item and stacking formula. On slower GPUs, lower **Render scale** under Settings or [launch the WebGL2 version](https://immike.github.io/SKYRIFT/?webgl).

## How it works

SKYRIFT uses **JavaScript, Three.js, WebGPU and WebGL2**. The game generates its models, animations, landscapes, item icons, effects and music in code. No external model packs, textures, samples or music files load during play.

- [Actor workshop](actors.js) — layered armor, articulated limbs, animated scarf ribbons and equipment miniatures.
- [World generator](world.js) — seeded terrain, landmarks, jump pads and caves, batched into a few meshes per stage.
- [Combat](combat.js) and [director](director.js) — chained effects, enemy budgets, elite modifiers and a shared navigation grid. A missile can trigger lightning, but the same chain can't keep triggering itself.
- [Renderer](render.js) — Three.js Shading Language, height-dependent haze, instanced particles and terrain-following shockwaves.
- [Soundtrack](audio.js) — seven adaptive arrangements and 35 synthesized effects built with the Web Audio API.

## Run locally

Use Node.js 22.12+ and npm. No account, API key or backend required.

```sh
git clone https://github.com/ImMike/SKYRIFT.git
cd SKYRIFT
npm ci
npm run dev
```

Open [127.0.0.1:5198](http://127.0.0.1:5198/). Run `npm test` for the gameplay regression suite, or `npm run build` followed by `npm run preview` to try the production bundle.

<details>
<summary><b>Browser tests, benchmarks and screenshot tools</b></summary>

Leave the dev server on port 5198 and run these commands in a second terminal with Google Chrome installed:

- `npm run test:browser` — exercise the three survivors, inventory and pause menu.
- `npm run test:encounters` — stage a crowded holdout, visit all six environments and check the final fight, equipment recovery and escape on both renderers.
- `npm run screenshots` — regenerate the gallery, character cards and social preview from the game renderer.

Append `?fps` to the game URL for a frame counter or `?webgl&fps` to test the fallback. Performance depends on hardware, render scale and browser.

The static build uses relative paths so it can be served under `/SKYRIFT/`. GitHub Pages serves the build from the `gh-pages` branch. [Three.js license notice](public/third-party-notices.txt).

</details>

---

**What was your strongest build?** [Share a run or report a bug](https://github.com/ImMike/SKYRIFT/issues/new). If you enjoyed the game, star **SKYRIFT** to help other players find it.
