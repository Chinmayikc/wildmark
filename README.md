# Wildmark

Open **index.html** in a WebGL 2 browser to play. The file contains the entire 3D game, including the fonts, models, and synthesized audio. It works offline without installing any dependencies.

## Play on a phone

If your phone opens HTML files in a preview instead of a browser, you can serve the game from a computer with Node.js on the same trusted Wi-Fi network.

1. Open a terminal in this folder and run `npm run phone`. On Windows PowerShell you can use `npm.cmd run phone`.
2. Open the Wi-Fi address printed by the command in the phone's browser. Leave the terminal running while you play.
3. Press Ctrl+C to stop sharing. While running, the command serves only the standalone game to devices that can reach the computer's port 4173.

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Walk | W A S D | Left joystick |
| Sprint | Hold Shift while moving | Push the joystick to the edge |
| Chase or stop | C or Chase | Chase button |
| Look | Drag or use arrow keys | Drag on the scene |
| Aim and shoot | Move the mouse and click the animal | Tap the animal |
| Fire at the crosshair | Space or fire button | Orange fire button |
| Zoom | Q or right-click | Crosshair button |
| Reload | R | Circular arrows |
| Switch weapons | 1, 2, 3 | Tap a weapon |
| Pause or resume | Esc or P | Pause button, then Resume |
| Toggle sound | M | Speaker button |

The opening sight is on a stag. A gold crosshair indicates an animal under the sight. Move the pointer to aim, or drag to turn the hunter. The scope centers on the selected animal and displays the species and distance.

Choose **Chase** to run after the animal under your sight. If you have no target, the hunter searches for a nearby animal that counts toward the objective. The hunter steers around obstacles and tracks the animal as it moves. Press Space or tap the fire button to shoot. Dragging the view, steering manually, or choosing **Stop chase** returns control to you.

Complete the deer, boar, hare, and stag hunts in order. A gold diamond on the compass points toward the next target. Moving too close or firing a gun will startle nearby animals.

## Competition

Open **VS · Compete** during a hunt to choose a rival. The offline agent works without a network connection; choose Scout, Ranger, or Tracker difficulty. Both hunts use the same first objective, and the result compares the score earned after each side completes three target kills.

For same Wi-Fi matchmaking, run `npm run phone` and open its LAN address on both devices. For internet matchmaking, build with `npm run build`, deploy the Node service with `npm run online`, set `PORT` to the port supplied by your host, and share the hosted URL. The root `server.ts` entry point lets Vercel run the Node server and matchmaking API alongside the game page. Players who open the same Wildmark URL enter the same anonymous queue. The online round lasts two minutes, or until both players finish the objective, and reports score, kills, and the winner in real time.

The matchmaking queue and active rooms are held in server memory. Restarting the Node process clears them, and horizontally scaled server instances do not share a queue. Use a shared database or Redis store before scaling online play beyond a single server instance. The static `index.html` and offline bot remain playable without the server; online matchmaking needs the Node server (also available in Vite dev and preview mode).

The rifle has 3× zoom and a five-round magazine. The shotgun fires twice before reloading and has a wider hit area within 24 m. The quieter recurve bow automatically nocks each arrow. All weapons refill at the start of each hunt.

## Scoring

| Animal | Rifle or shotgun | Bow |
| --- | ---: | ---: |
| Doe | 100 | 150 |
| Wild boar | 125 | 175 |
| Red stag | 150 | 200 |
| Hare | 175 | 225 |

One successful shot kills an animal and awards points once. A fallen animal stays down until the next hunt. All kills count toward the score, and the objective bar advances when you kill the requested species.

## Performance

Open **Pause → Graphics** to change the setting during a hunt.

- **Auto** starts at a resolution suited to the display. It lowers the 3D resolution and grass density when frames consistently take too long, then restores detail gradually.
- **Smooth** keeps the lighter settings throughout the hunt. Try it first on a phone or laptop that stutters.
- **High** keeps the sharpest available 3D resolution and fullest nearby grass.

The controls and crosshair keep their screen positions across settings. Shot detection, movement speed, and points use the same rules in all three modes. The browser saves the graphics setting, best score, and sound preference locally when storage is available. Refreshing resets the current hunt.

## Development

- Use Node.js 22.12 or newer and run `npm ci` to install the dependencies.
- Run `npm run dev` to start Vite with React Fast Refresh.
- Edit `frontend/main.jsx` for the React interface, `frontend/index.html` for the page shell and SVG icons, and `style.css` for responsive layouts. `game.js` connects the controls, game state, and Three.js renderer.
- Run `npm run build` to regenerate the standalone `index.html` and `dist/index.html` using Vite.
- Run `npm start` for a computer-only preview at http://127.0.0.1:4173.
- Run `npm test` to check the built game in desktop and mobile browser profiles. The test uses installed Chrome on Windows, or Playwright Chromium (`npx playwright install chromium`). Set `BROWSER_CHANNEL` to select another installed browser channel.
- Run `npm run benchmark` to measure the built game during stationary aiming and pursuit. Use `node benchmark.mjs index.html high` for a fixed-quality comparison. The [Wildmark performance skill](skills/wildmark-performance/SKILL.md) explains how to compare results and investigate slow frames.

The generated file includes licenses for React, React DOM, Scheduler, Three.js, Barlow, and Barlow Condensed.
