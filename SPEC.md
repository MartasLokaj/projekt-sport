# Projekt-sport — Game Spec

"Projekt-sport" is only the working name of the project folder. The final English in-game title will be chosen later; until then use a neutral placeholder title in the game (e.g. "Minigolf Party").

## 1. Vision
A cosy party minigolf game for 2–4 players in the same room, inspired by the feel of Nintendo Switch Sports.
The game runs in a web browser on a computer (the "host", a Mac, optionally shown on a TV).
Each player uses their own phone as the controller. No app install: players scan a QR code, the phone opens a web page, and they swing the phone like a putter.

Style: cute chibi characters (big head, small body), bright colours, soft lighting and lots of "juice" (satisfying feedback).
The art, characters and names must be original. We take inspiration from the feel only. Do not copy Nintendo characters, Miis or any other existing IP.

## 2. Hard requirements
- Language: English everywhere in the game (menus, buttons, messages).
- Players: 1–4, local, on the same Wi-Fi. Turn-based.
- Host: desktop browser (Chrome or Safari) on a MacBook Air with Apple Silicon. Target 60 fps.
- Controllers: Safari on iPhone and Chrome on Android. No native app.
- The server runs locally on the host Mac. No cloud, no accounts. No internet needed while playing.
- Only free, openly licensed assets (CC0 preferred). Course pieces: Kenney "Minigolf Kit" (kenney.nl, CC0).

## 3. Architecture
One project with three parts:
- `server/`: Node.js. Serves the host page and the controller page over HTTPS on the local network (bind to 0.0.0.0). Runs a WebSocket hub and owns the lobby, turn and score state.
- `host/`: the Three.js game shown on the big screen (course, ball, characters, camera, UI).
- `controller/`: the lightweight mobile web page used as the controller.

Suggested stack (propose alternatives only with a clear reason): TypeScript, Vite, Three.js, Rapier (`@dimforge/rapier3d-compat`) for ball physics, `ws` for WebSockets.

- Ball physics runs on the host, which is the single source of truth for the ball. The server is authoritative for lobby, turns and scores; the host reports "ball at rest", "hole in" and "out of bounds".
- JSON messages over WebSocket, at minimum: `join {name, colour}`, `lobby_state`, `start_game`, `your_turn`, `aim {angle}` (throttled to about 20 per second), `stroke {power, angle}`, `ball_resting`, `hole_in`, `hole_end {scores}`, `game_end`, `vibrate {pattern}`.
- Every game has a short room code, so an old phone tab cannot join the wrong game.
- Reconnect: a phone that drops (screen lock, Wi-Fi blip) automatically rejoins its seat using an ID stored in the phone's localStorage.

## 4. Networking and HTTPS (critical)
- Mobile browsers only give access to motion sensors on secure (HTTPS) pages, so the controller page must be served over HTTPS.
- Create a local certificate for the Mac's LAN address (for example with mkcert, or a self-signed certificate generated on first run). Write down the one-time steps for players (accept the warning on the phone, or install the local root certificate).
- The server prints, and the host screen shows, the LAN URL and a QR code encoding `https://<lan-ip>:<port>/play?room=<code>`.
- If phones cannot reach the host, show a friendly explanation: same Wi-Fi needed, guest networks may block devices from seeing each other, and macOS may ask to allow incoming connections (tell the user to click "Allow").
- Keep the phone screen awake during play (Screen Wake Lock API, with a fallback).

## 5. Phone controls
- Join screen: name (max 12 characters), shirt colour picker, big "Join" button.
- iPhone: ask for motion permission (`DeviceMotionEvent.requestPermission()`) from a button tap. If it is denied, explain how to fix it and offer the fallback controls.
- Waiting screen when it is not your turn (shows whose turn it is).
- Your turn:
  - Aim: drag a finger left/right to rotate the aim. The host shows an aim arrow / dotted line in real time.
  - Swing: hold a big "HOLD & SWING" button, swing the phone like a putter (back, then forward), release.
  - Power = peak forward angular velocity from the gyroscope (`rotationRate`), optionally combined with acceleration. Map it to 0–100 % with a soft curve, clamp it, and ignore tiny movements (deadzone). Exactly one stroke per swing.
  - Show a power meter on the phone during the swing and on the host after the hit.
  - Fallback mode (setting, and automatic when no motion sensor is available): pull back with the finger and release, like a slingshot.
- Haptics: `navigator.vibrate` on the hit and on hole-in where supported. iPhone Safari does not support it, so degrade gracefully.
- Big, thumb-friendly UI, portrait orientation, usable with one hand.
- Handedness (left / right) and per-player swing sensitivity: planned, added only after the swing works well (see Phase 2b). Until then, keep the swing axis, direction and sensitivity in the tuning config so they can later become per-player settings without a rewrite.

## 6. Gameplay rules
- Lobby: the host screen shows the QR code and the joined players with their characters. "Start" from the host (keyboard/mouse) or from the first player's phone.
- Prototype course: 3 short, fun holes (par 2–4) with growing difficulty: (1) a simple bend, (2) a ramp or bridge, (3) a windmill or other moving obstacle.
- Players take one stroke each in a fixed order. Players who have holed out are skipped.
- Maximum 6 strokes per hole; after that the ball is picked up and the player scores 7.
- Out of bounds or water: the ball returns to its last position, +1 stroke.
- Score = strokes per hole. Scoreboard after every hole. Final podium with a winner celebration. Hole-in-one gets a special celebration.

## 7. Camera and presentation
- Hole intro: a short fly-over of the hole with the hole number and par.
- Aiming: camera behind the active ball, aim line visible.
- After the hit: the camera follows the ball smoothly and settles when it stops.
- HUD: active player (name, colour, character face), stroke count, hole and par, compact scoreboard. Readable from a sofa.

## 8. Characters
- Style: chibi. Head about 45–50 % of total height, small rounded body, stubby arms and legs, simple friendly face (eyes, mouth). Built from primitives in code (spheres, capsules, rounded boxes) with soft shading. Original design.
- Prototype customisation: shirt colour and skin tone.
- Procedural animations (no rigging needed): idle breathing/bob, looking at the ball, putting swing synced to the real stroke, happy jump with arms up (hole-in), small cheer (good shot), slump or head-scratch (miss), hop to the ball.
- On their turn, the player's character stands next to their ball. Other characters wait at the side.
- Left-handed players' characters stand and swing mirrored (after Phase 2b).

## 9. Art direction
- Bright, cheerful and soft: sky gradient with soft clouds, warm sunlight with soft shadows, gentle bloom on highlights, stylised grass on the course, decorative props around the holes (trees, flowers, rocks, water).
- Course pieces from the Kenney Minigolf Kit (GLB/GLTF), re-coloured and re-lit to match our palette.
- Juice: confetti burst on hole-in, ball trail, impact particles, small camera nudge on the hit, satisfying sound effects (CC0, e.g. Kenney audio packs), optional light background music.
- UI: rounded, chunky, playful open-licence font (e.g. from Google Fonts), high contrast.

## 10. Phases and definition of done
Work in this order. Each phase ends with the user testing on real phones and approving it.

**Phase 0 – Setup**
- Check prerequisites on the Mac (Node.js LTS, git). Install what is missing after asking.
- Scaffold the project, initialise git, write a short README and fill in the Commands section of CLAUDE.md.
- Evaluate the open-source skill pack https://github.com/majidmanzarpour/threejs-game-skills: read it, summarise what it installs and runs, recommend yes or no, and wait for the user's decision.
- Done when: one command starts everything and prints the URLs.

**Phase 1 – Phone ↔ host connection (highest risk, do it first)**
- HTTPS server on the LAN, room code, QR code on the host page, controller page that joins.
- The host shows every connected phone with a live readout: aim angle from the finger drag, and the measured power after a swing.
- Done when: an iPhone (and an Android phone if available) joins by scanning the QR code; one swing reliably produces exactly one stroke with sensible power (a soft and a hard swing are clearly different); it feels instant; reconnecting after the screen locks works.

**Phase 2 – Graybox gameplay**
- One hole made of simple grey blocks, Rapier ball physics, aim line, stroke from the phone, turn order for 2–4 players, stroke counting, hole-in detection, out-of-bounds reset.
- Done when: a full hole is playable and fun with two phones and the user approves the feel.

**Phase 2b – Handedness and swing sensitivity**
- Start only after the user confirms that the swing works well in Phase 2.
- Each player picks "Right-handed" or "Left-handed" on the phone (saved in the phone's localStorage together with the rest of the player profile).
- Swing detection mirrors the axis/direction for left-handed players, so the same natural putting motion works for both.
- Per-player swing sensitivity slider (for example 50–150 %), so players with a gentle or strong swing get comparable results.
- Done when: a left-handed and a right-handed player both get natural, comparable power from the same effort.

**Phase 3 – Characters v1**
- Chibi characters with shirt colour and skin tone and the procedural animations from section 8, standing at the ball on their turn.
- Done when: every player is easy to recognise on screen and the swing animation plays in sync with the real stroke.

**Phase 4 – Art and juice**
- Three holes built from the Kenney kit, lighting, sky, shadows, decorations, camera work, particles, sounds, phone vibration, hole intro, scoreboard and podium.
- Done when: it looks good enough to show friends and runs at 60 fps on the MacBook Air.

**Phase 5 – Character editor on the phone**
- **Full brief (2026-10-31): see AVATAR.md** (decisions, options, data model, phone and TV behaviour, steps). It supersedes the option list below.
- Options: hairstyle (5+), eyes (5+), mouth (4+), hat (4+ including none), shirt colour, skin tone, putter colour. Live 3D preview on the phone. Saved in the phone's localStorage and shown on the host after joining.
- Done when: players can create a character and keep it between sessions.

**Phase 6 – Polish**
- Title screen, how-to-play screen with an animated swing demo, settings (sound, music, swing sensitivity, fallback controls), "Play again" at the end.
- Playtest with friends and fix the top issues.

## 11. Out of scope for now
Online play over the internet, accounts, app stores, monetisation. Other sports only as specified in this file (Badminton is next; its spec will be added as its own section).
Keep the architecture open for adding badminton or tennis later: the lobby, phone controller and characters should be reusable.

## 12. Cube World hub (game-selection lobby)

The lobby becomes a big floating "planet" shaped like a **cube**: the hub of the whole game collection.
Each of the six faces is a small world for one game. For now only the **Minigolf** face is playable; the other faces are teasers.

**Look and feel**
- A chunky cube with soft rounded edges, floating in a dreamy sky (also try a starry space version and let the user pick), idling with a slow gentle rotation/bob.
- Each face is a little diorama. **Minigolf face:** the same look as our minigolf (tiny islands in a cute sea, flags, windmill, trees).
- Other faces: intentional, appealing "under construction" dioramas (scaffolding, cones, crates, a big glowing "?", soft fog). One of them hints at **Badminton** (the next game: a net and a shuttlecock under a tarp).
- Players' chibi characters appear on the cube as they join (name and colour), wave when they arrive and idle around.
- QR code and room code stay visible in a UI panel, as now.
- Same art style as the games: soft light, bloom, toon-ish materials, lots of juice (pop-in, sparkles, smooth easing).

**Interaction**
- Choose a game from the host (arrow keys + Enter, or click a face) or from the first player's phone (swipe left/right to rotate the cube, tap "Play").
- The cube rotates smoothly to the chosen face and shows its title (e.g. "Minigolf"), a one-line description and the player count. Locked faces show "Coming soon".
- Start: the camera dives into the face and transitions (zoom/fade) into the game. After a match, "Back to Cube" returns to the hub with the last game's face in front.
- Phones show the lobby state: which game is selected and who has joined.

**Architecture**
- Add a small **game registry**: each game is a module with id, title, face diorama builder, min/max players, phone controller mode, host scene and server match logic. Minigolf is the first entry.
- Make adding Badminton easy: the lobby, seats, phone connection, characters, handedness and sensitivity are shared by all games.
- The hub must stay light: 60 fps on the MacBook Air.

**Process**
- Do this after the open Phase 4b step (the user's feedback on the trees). It may come before 4c.
- Before building it fully, show the user 2–3 visual concept options (quick renders/screenshots in the browser) and let them choose. The user gives visual direction with reference images.
- Done when: players join on the cube, pick Minigolf from the cube, play a match and return to the cube; the locked faces look intentional and inviting.

## 13. Badminton (next game) — DRAFT, still being designed with the user

**Mechanics upgrade (requested 2026-10-31):** see BADMINTON_MECHANICS.md for the full brief (short shot, wobble shots, dive/fall, Super Smash, timing feedback, rally escalation, match options).
**Beach venue design (requested 2026-10-31):** see BADMINTON_BEACH.md (based on the user's reference photo: court, then players, shuttle, rackets).

Status: decisions so far are recorded here. Do not start building Badminton until the user says so (Cube World hub and the Minigolf phases come first). Open questions are marked **OPEN**.

**Decided**
- **Automatic movement:** characters run to the shuttle on their own (like classic motion-control tennis games). The player only swings the phone. There is no manual movement control.
- **Split screen:** the screen splits vertically into a left and a right half. Each side gets its own camera from behind its own character, so the shuttle flies towards the player. 1v1: one half per player. 2v2: one half per team (both teammates visible). 1 player vs CPU: full screen.
- Keep the badminton scene lighter than minigolf, because split screen renders the scene twice. Target 60 fps on the MacBook Air.
- Reuse everything shared: Cube World lobby, phone connection, seats, chibi characters, handedness and per-player swing sensitivity.
- **Setting: a beach.** Sand court with a net, palm trees, gentle waves rolling in, sunny sky — a cousin of the minigolf islands, same soft art style. This is the only venue for now.
- **Later (not now):** choose the venue in the game menu. Ideas the user liked: a court on a cloud high above the sea, a cosy gym with a wooden floor and a stand of cute spectators, a backyard with the net strung between two trees at sunset. Keep venue-specific code separate so more venues can be added later.

**Proposed (user agreed in principle, details to tune)**
- Modes: 1v1, 2v2 and 1 player vs CPU (CPU difficulty levels).
- ~~Shot type comes from the swing~~ (replaced, see Decided: shot type from court position). Power comes from the swing speed. ~~Hitting early/late sends the shuttle left/right~~ (replaced: the swing direction aims, see Decided).
- ~~Short party matches: rally scoring to 11 points.~~ Decided (user, 2026-10-31): rally scoring **to 4 points, win by 2** (4 : 4 → play on until someone leads by 2) by default; the lobby card offers Quick (to 4) / Normal (to 11, cap 15) / Long (to 21, cap 30), always win by 2. The computer's level (Easy / Normal / Pro) is chosen in the Versus CPU row.
- **Court (user, 2026-10-31):** 25 % bigger than a real singles court, so the characters run more; they also bounce on their toes while waiting.
- The shuttle is slow, so Wi-Fi delay matters less than in tennis. Badminton needs **instant** swing detection, unlike minigolf's "wait until still" flow. Use a generous, tunable hit window and compensate for network delay (timestamps).

- **Shot type comes from the court position, not from the phone (user, 2026-10-30, after Swing Lab test 2 showed the phone cannot tell overhead from underhand reliably):** a character at the back of the court plays overhead; a character at the front plays underhand. **A smash is only possible from the back of the court** (user, 2026-10-31: no smashes from mid-court; a hard overhead closer to the net is a clear). The phone only gives: a swing happened, its power and its exact time.
- **Aiming (user, 2026-10-30):** the direction of the swing aims: swinging more to the left sends the shuttle left, more to the right sends it right. Timing only decides whether the shuttle is hit and how well (a "Perfect" hit is faster and more precise); a swing too early or too late misses. (Measured on the phone as the turn around the vertical axis during the swing, so it works for any grip and either hand.)
- **Hit early, in the air (user, 2026-10-30, based on research of real contact heights):** a character meets the shuttle at the first point of its flight it can reach in time at a normal run and that is not higher than it can reach (real adults meet clears at ~2.3 m, smashes at ~2.2 m; scaled to our chibis). Contact height picks the stroke: high = overhead (clear, or a smash from the back court), chest height = flat drive, low = underhand lift.
- **Jump smash, cartoon height (user, 2026-10-30):** overhead shots are met much higher than in real life, like in party sports games: the character jumps (about its own height's worth) to meet a high shuttle at up to ~3 m.
- **A player's character only jumps with the player's swing (user, 2026-10-31):** never by itself, so the jump does not give away the moment to swing. It jumps as high as the shuttle is at the swing: swing early → a big jump (and maybe a miss), swing late → the shuttle is lower and the character stays on the ground. The stroke is picked from the shuttle's height at the swing. The racket gets ready as soon as the shuttle crosses into the player's half (not at a fixed time before the hit). The computer still jumps by itself.
- **Serve (user, 2026-10-30):** always diagonally into the receiver's service court (right court on an even score, left on odd), never straight.
- **Shuttle:** bright glowing red and drawn bigger than real, so it is easy to follow. It is drawn 2.4× bigger than real (user, 2026-10-31). It flies slower than a real one, at a steady, predictable pace, and never slows down near the player (user, 2026-10-30).
- **Later (user):** make the shot speeds easy to tell apart visually (e.g. a trail or effect that shows a fast smash vs a slow clear) — design phase (B5).
- **No texts over the game (user, 2026-10-31):** while playing, only the score and the small rally counter show; feedback comes from visuals (glows, trails, flashes, animations) and the phone. The winner message shows at the end of a match.
- **Super Smash (user, 2026-10-31):** allowed from anywhere on the court (only on a wobble, high, strong and well timed); the normal smash stays back-court only.
- **Falling (user, 2026-10-31):** a player's character falls into the sand only when the swing is really late, or when a Super Smash attempt is badly timed. Too early = swing again; slightly off = a wobble, no fall.
- **Shot depth (user, 2026-10-30):** for now every shot flies to the back of the court. Later the phone gets a big button that means "play a short shot" (drop).

**OPEN**
- Exact swing-to-shot mapping, after testing on real phones.

**Phase plan (when the user starts Badminton)**
- B1: swing-type detection prototype on real phones (overhead vs underhand, swing speed, timing). Highest risk, do first.
- B2: graybox rally vs CPU with automatic movement and the hit window.
- B3: split screen 1v1, scoring to 11.
- B4: 2v2.
- B5: art and juice, plus the Badminton face on the Cube World hub.

## 14. Curling (next game) — DRAFT, still being designed with the user

Status: the user chose Curling as the next sport (2026-11-02), because it reuses the most from Minigolf (turns, a
stone that slides and curls like the ball, scores, characters). Open questions are marked **OPEN**.

**Decided (user, 2026-11-02)**
- **Setting: a frozen pond** on a snowy island, with little trees and snow around, in the same soft art style as the
  minigolf islands.
- **Sweeping by shaking the phone:** while the stone slides, the thrower shakes the phone back and forth; the faster
  the shaking, the harder the character sweeps in front of the stone, so it slides further and curls less.
- **Match length is a choice** on the lobby card: Quick / Normal / Long (like Badminton, `matchLengths`).

**Proposed (to confirm with the user)**
- **Throw = the Minigolf swing:** aim by tilting the phone, then swing forward like a putter; the swing speed is the
  stone's speed. Reuse the Minigolf phone screen and swing detection as they are for the first prototype.
- **Curl:** the twist of the swing decides which way the stone curls (left/right), like the ball's curve in Minigolf.
- **Teams:** two teams (red and yellow) take turns, one stone each. 1 phone = vs CPU, 2 phones = 1 v 1,
  3–4 phones = 2 v 2 (teammates alternate stones; the computer fills an empty seat).
- **Lengths:** Quick = 2 ends, Normal = 4 ends, Long = 6 ends; 4 stones per team per end (real curling: 8 stones,
  8–10 ends).
- **Scoring (real curling rules):** after each end, only the team with the stone closest to the centre of the target
  (the "house") scores: one point for each of its stones closer than the other team's best stone. Most points wins.
- **Ice sheet** shorter than a real one, so the stone reaches the house in a few seconds.
- **Camera:** behind the thrower during the throw, follows the stone, then looks down on the house when it stops.
- **No texts over the game** while playing (like Badminton): score and stones left only; feedback from visuals and
  the phone.

**OPEN**
- Exact feel of the throw and the sweeping, after testing on real phones.

**Phase plan**
- C1: graybox: one ice sheet with a house, one player throws stones with the phone; the stone slides, curls and
  knocks other stones away. Mac keys for testing.
- C2: sweeping by shaking the phone.
- C3: rules: ends, scoring, two teams, turns, vs CPU, 1 v 1, 2 v 2, match lengths, scoreboard and podium.
- C4: art and juice (the frozen pond, characters with brooms, sounds) and the Curling side of the cube.

## 15. Skiing — DRAFT, requested by the user 2026-11-10

Downhill ski race for 1–4 players: hold the phone sideways like a **steering wheel**, tilt left/right to steer.
Stylised snowy mountain look (warm sun, cool blue shadows, faceted rocks, snowy firs), all built in code, with snow
effects (ski tracks, spray, speed lines). One shared camera, no split screen. Full brief and phases S1–S5: **SKI.md**.
Start with S1 (tilt steering prototype on real phones) when the user asks for it; it lives in its own files and must
not change Minigolf, Badminton or Curling.

## 16. Kayak — DRAFT, requested by the user 2026-11-13

Co-op game for two: both sit in **one tandem kayak** and paddle down a river; each phone is held sideways like the
middle of a paddle shaft. **Paddling must be the real kayak movement** (user, 2026-11-13): reach forward, catch,
pull back with a body twist, exit, switch sides — not tilt-to-steer, not buttons. The phone recognises the parts of
each stroke (side, catch time, length, power, quality) and streams the shaft angle so the paddler on the TV copies
the player live. The point is **synchronisation**: catches on the same side at the same moment make the boat go
straight and fast. "In sync" is judged by when each catch happened on the phone (clock sync), never by when the
message arrived. Steering by real strokes (sweep, back stroke, rudder). Full brief and phases K1–K12: **KAYAK.md**.
Start with K1 (real forward stroke + fair timing on real phones); it lives in its own files and must not change
Minigolf, Badminton, Curling or Skiing. **One side each (user, 2026-11-13):** front paddles only left, back only
right; both together = straight, one alone = turn.

## Ideas for later (user, 2026-11-02)
- **Boxing, two phones against the CPU** (punch with the phone). Not now; after Curling.
