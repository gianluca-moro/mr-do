# Burrow Blitz

An original digging-maze arcade game in plain HTML5 Canvas and vanilla JavaScript. It has no libraries and no build step, and all sound is synthesized live with the Web Audio API.

Play as **Pip the mole**. Dig tunnels, collect gems, and stay away from the beetles.

## AI Disclaimer
This project was 100% vibe coded with the help of GitHub Copilot.

## Run
Open `index.html` in a modern browser. It also works from `file://`, or you can serve the folder with `python3 -m http.server`.

## How to play
- Clear a level by collecting **every gem** or defeating **every beetle**.
- Dig under a **boulder**. When you step away it wobbles, then falls and crushes any beetles below it. A boulder breaks if it falls two or more rows. You can push boulders sideways.
- Throw your **spark**. It bounces through the tunnels. Catch it to recharge it instantly.
- Once all beetles have hatched, a **glowcap** mushroom appears on the nest. Eat it to start a frenzy, during which you can eat beetles.
- Beetles that can't reach you get frustrated and turn into **drillers**, which dig through dirt.
- You get an extra life every 20,000 points. The hi-score is saved locally.

## Controls
| Action | Keyboard | Touch |
|---|---|---|
| Move | Arrows / WASD | On-screen arrow buttons |
| Throw spark | Space / Z / X | ✦ button |
| Start | Enter | Tap |
| Pause | P / Esc | ❚❚ button |
| Mute | M | 🔊 button |

## Files
- `index.html`: page structure
- `favicon.svg`, `favicon.ico`, `apple-touch-icon.png`: site icons
- `css/style.css`: responsive layout (portrait and landscape, desktop and touch)
- `js/levels.js`: maps and palettes
- `js/audio.js`: synthesized sound effects and music
- `js/input.js`: keyboard and touch buttons
- `js/render.js`: canvas drawing
- `js/game.js`: game logic
- `js/main.js`: bootstrap, HUD, and main loop
