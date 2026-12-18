# Cube World

**Party sports on a tiny planet. Your phone is the controller.**

Cube World is a local party game for 1–4 players in the same room. The game runs in a web browser on a computer
(ideally connected to a TV), and every player uses their own phone as a motion controller: you swing the phone
like a putter or a racket, tilt it to steer your skis, or paddle with it like a kayak paddle.
There is nothing to install on the phones: players scan a QR code and the controller opens as a web page.

The lobby is a small 3D cube planet. Each side of the cube is a different sport, and the players' characters
walk around on it while everyone joins.

## Academic context

This project was created as part of studies in **Applied Informatics**. It is a practical exploration of:

- real-time networking between several devices on a local network (WebSockets),
- reading phone motion sensors (gyroscope, accelerometer) in the browser and turning raw sensor data into game
  input (swing, stroke and tilt detection),
- 3D graphics and simple physics in the browser (Three.js),
- game design, user interface design and playtesting on real devices.

## The games

| Game | Players | How you play with the phone |
|---|---|---|
| **Minigolf** | 1–4, taking turns | Drag a finger to aim, then hold the button and swing the phone like a putter. Island courses with ramps, tunnels, bridges and a windmill. |
| **Badminton** | 1–4 | Swing the phone like a racket. One phone plays against the computer, two phones play 1 v 1 on a split screen, three or four phones play 2 v 2 (the computer fills empty places). |
| **Curling** | 1–4 | Aim, then swing the phone to throw the stone across the ice. |
| **Skiing** | 1–4 | Tilt the phone to steer down the mountain. Buttons on the screen for tuck (go faster) and jump. A race of four: computer skiers fill empty places. |
| **Kayak** | 1–2 per boat | Hold the phone like the middle of a paddle and paddle for real. Two players share a boat: the front player paddles on the left, the back player on the right, and paddling in time gives a speed boost. Race computer boats down a river with rapids, slalom gates and a few surprises. |

Every player can also create their own character on the phone (face, hair, clothes, colours) before playing.

## What you need

- A computer with **Node.js 24 or newer** (developed and tested on a MacBook Air with Apple Silicon).
- A modern desktop browser on the computer: **Chrome or Safari**.
- Phones: **Safari on iPhone** or **Chrome on Android**.
- The computer and all phones must be on the **same Wi-Fi network**. No internet connection is needed while playing.

## How to start

In a terminal, in the project folder:

```bash
npm install
```

(only the first time — downloads the libraries the project needs), then:

```bash
npm run dev
```

The terminal prints two addresses:

- **Big screen:** open `https://localhost:8443/` in the browser on the computer.
- **Phones:** scan the QR code shown on the big screen, or open the printed address
  `https://<computer-address>:8443/play?room=<code>`.

To stop the game, press `Ctrl+C` in the terminal. Every start creates a new room code, so phones need to scan
the new QR code after a restart. If the computer moves to another Wi-Fi network, the address and QR code update
by themselves.

## How to play

1. On the big screen, press **Play**.
2. **Choose a game:** drag the cube with the mouse to spin it, then click a side (or use the ← → keys).
3. **Join with phones:** scan the QR code, type your name, choose your look and tap **Join**.
   Your character appears on the cube.
4. Press **Play** (or `Enter`), choose the game settings (course, computer level, number of rounds…) and start.
5. Play with your phone. `Esc` on the computer goes back to the cube.

The **How to Play** button on the title screen shows the same steps inside the game.

### Keyboard on the computer

The game can be tried without phones too, with the keyboard:

| Game | Keys |
|---|---|
| Cube lobby | Mouse drag = spin, scroll = zoom, ← → = choose a side, `Enter` = play, `Esc` = back, `M` = mute |
| Minigolf | ← → aim, hold `Space` to hit, hold `P` for a practice swing |
| Badminton | `Space` swings for player 1, hold ← → to aim, hold `Shift` for a short shot; ↑ swings for player 2 |
| Curling | ← → aim, hold `Space` and let go to throw, `A` / `S` / `D` curl |
| Skiing | ← → steer, ↓ tuck, hold `Space` and let go to jump |
| Kayak | `A` = front paddler stroke, `L` = back paddler stroke |

## The security warning (one-time step)

Phones only allow a web page to read the motion sensors when the page is served over a secure (HTTPS) connection.
The game therefore creates its own local security certificate, which browsers do not know, so the first time they
show a warning:

- **iPhone, Safari:** tap "Show Details" → "visit this website" → "Visit Website".
- **Android, Chrome:** tap "Advanced" → "Proceed to … (unsafe)".
- **Mac, Chrome:** click "Advanced" → "Proceed to localhost (unsafe)".
- **Mac, Safari:** click "Show Details" → "visit this website" → confirm.
- **macOS firewall:** if the Mac asks whether "node" may accept incoming connections, click "Allow".

The connection stays inside your own Wi-Fi network. The certificate is stored in the `certs/` folder; delete the
folder to create a new one.

**A phone cannot connect?** Check that it is on the same Wi-Fi as the computer. Guest networks often block devices
from seeing each other; a phone hotspot works as an alternative.

## How it works

The project has three parts that talk to each other over WebSockets (a permanent two-way connection between the
browser and the server):

- **`server/`** – a small Node.js server running on the computer. It serves the pages over HTTPS, creates the
  certificate and the QR code, keeps the list of players (the "room") and passes messages between the big screen
  and the phones.
- **`host/`** – the game on the big screen, built with **Three.js** (3D graphics in the browser): the cube lobby,
  all five sports, characters, physics, camera, sound and the user interface.
- **`controller/`** – the page that runs on the phones. It reads the motion sensors, recognises swings, strokes
  and tilts, and sends the result to the game. It also vibrates the phone on hits where the phone supports it.
- **`shared/`** – code used by all parts: the message types (`protocol.ts`), the character options (`avatar.ts`)
  and **all tuning values** in one place (`tuning.ts`: swing strength, ball and shuttle physics, camera, look…).

Technologies: TypeScript, Three.js, Rapier (physics), Vite, Node.js, `ws` (WebSockets).

Further design documents: `SPEC.md` (the main specification) and one document per game or feature
(`BADMINTON_MECHANICS.md`, `SKI.md`, `KAYAK.md`, `AVATAR.md`).

## For developers

```bash
npm run check    # TypeScript type check
```

- Pages on the big screen and on the phones reload by themselves after a code change. Changes in `server/` need
  a restart (`Ctrl+C`, then `npm run dev`).
- `https://localhost:8443/avatars` shows every character option.
- `https://localhost:8443/?hole=4` starts Minigolf at hole 4.
- Swing, stroke and steering data from the phones is saved in `logs/` (not in git) to help tune the detection.

## Credits

All art and sound assets are free and openly licensed. The characters and the game itself are original.

- Windmill and flag: [Minigolf Kit](https://kenney.nl/assets/minigolf-kit) by Kenney (CC0), in `host/assets/minigolf/`.
- Grass texture: [Grass 004](https://ambientcg.com/view?id=Grass004) from ambientCG (CC0), in `host/assets/textures/`.
- Font: [Nunito Sans](https://github.com/Fonthausen/NunitoSans) by the Nunito Sans Project Authors (SIL Open Font
  License 1.1, `OFL.txt` included), in `host/assets/fonts/`.
- Trees, bushes and grass tufts: [KayKit Forest Nature Pack](https://kaylousberg.itch.io/kaykit-forest) by
  Kay Lousberg (CC0, www.kaylousberg.com), in `host/assets/forest/`.
- Sounds and music (all CC0): Kenney's Interface Sounds, Impact Sounds and Music Jingles; ocean waves by jasinski;
  music by Zane Little Music, AntumDeluge / Brandon Morris and Tarush Singhal (OpenGameArt).
  Details in `host/assets/audio/CREDITS.md`.
