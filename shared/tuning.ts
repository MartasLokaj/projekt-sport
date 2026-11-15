// All tuning values live in this one file so they are easy to tweak.
// Distances are in metres-ish game units (the ball is 0.2 wide), times in seconds unless the name says otherwise.

export const TUNING = {
  network: {
    /** How long a page waits before trying to reconnect (milliseconds). */
    reconnectDelayMs: 1500,
    /**
     * How often the server checks that each phone is still there (milliseconds).
     * A phone that misses one check is marked as disconnected.
     */
    heartbeatIntervalMs: 3000,
    /** How often the server looks whether the Mac moved to another network (e.g. a phone's hotspot), ms. */
    addressCheckMs: 4000,
    /** The server ignores a second stroke from the same phone within this time (milliseconds). */
    minStrokeIntervalMs: 800,
  },

  /** The character editor on the phone (phase 5) and how the big screen shows the edits. */
  avatarEditor: {
    /** Minimum time between live look updates sent while editing (milliseconds). 100 = 10 per second. */
    sendIntervalMs: 100,
    /** The phone's 3D preview: sharpness (pixel ratio cap) and frames per second (lower = less battery). */
    previewPixelRatio: 2,
    previewFps: 30,
    /** How fast a finger drag turns the preview character (radians per pixel). */
    dragTurn: 0.012,
    /** Big screen: a small sparkle on each change, at most once per this many seconds; how many pieces. */
    sparkleEvery: 0.35,
    sparklePieces: 10,
  },

  aim: {
    /** How far the aim turns per pixel of finger drag (degrees). */
    degreesPerPixel: 0.35,
    /** Minimum time between aim updates sent by the phone (milliseconds). 50 = 20 per second. */
    sendIntervalMs: 50,
  },

  // How a swing of the phone turns into power. Angles in degrees, speeds in degrees per second.
  // The big screen shows the measured numbers after every swing, which helps to pick these values.
  // Later sensitivity becomes a per-player setting (Phase 2b). Left and right hands already work the same.
  swing: {
    /** After the tap, the phone must be this still (turning slower than this)... */
    stillRate: 20,
    /** ...for this long before the start point locks (milliseconds). */
    stillMs: 150,
    /** A tapped swing is cancelled if nothing happens for this long (milliseconds). */
    armTimeoutMs: 8000,
    /** The phone must turn this far from the start point before it counts as a swing (ignores hand shake). */
    startAngle: 5,
    /**
     * While the phone is held at the ball and turns slower than this (degrees per second) for `stillMs`, the start
     * point is locked again right there. The gyroscope slowly drifts; without this the drift adds up to a "swing".
     */
    driftRate: 8,
    /** Turning back towards the start point faster than this starts the forward swing. */
    reverseSpeed: 30,
    /** Backswings shorter than this give no power (the deadzone of the power curve). */
    minBackswing: 3,
    /** A stroke needs at least this much backswing (degrees)... */
    minHitBackswing: 8,
    /** ...and must pass the start point at least this fast (degrees per second). Smaller twitches are ignored. */
    minHitSpeed: 40,
    /** Backswing that gives the full backswing share of the power. */
    maxBackswing: 60,
    /** Speed at the start point that gives the full speed share of the power. */
    maxSpeed: 500,
    /** How much of the power comes from the backswing length (0..1). The rest comes from the speed. */
    backswingWeight: 0.6,
    /** Shape of the power curve. Above 1 = small swings get finer control for short putts. */
    curveExponent: 1.6,
    /** Multiplies the final power. 1 = normal, 1.2 = 20 % stronger. */
    sensitivity: 1,
    /** The swing arc must be at least this wide (radius in metres): a wrist flick is about 0.1, an arm swing 0.5 or more. */
    minArmRadius: 0.25,
    /** Only check the arc for swings faster than this; very soft taps are too gentle to measure. */
    armCheckMinSpeed: 100,
    /** How often the phone reports the live swing to the big screen (milliseconds). */
    progressIntervalMs: 50,
    /** How long to wait for the first motion sensor reading before using touch controls (milliseconds). */
    sensorProbeMs: 1000,
  },

  rules: {
    /** After this many strokes without holing out, the ball is picked up... */
    maxStrokes: 6,
    /** ...and the player scores this. */
    pickedUpScore: 7,
    /** How long the hole-in celebration shows before the next turn (milliseconds). */
    holedPauseMs: 2500,
    /**
     * Courses to choose in the lobby card: `holes` holes picked at random from all of them (played in course
     * order), or all of them. The first one is chosen at the start.
     */
    courses: {
      short: { label: '3 holes', holes: 3, detail: '3 random holes' },
      full: { label: '9 holes', holes: 9, detail: 'All 9 holes' },
    },
  },

  ball: {
    radius: 0.1,
    /** Ball speed for a 0 % and a 100 % hit (units per second). */
    minShotSpeed: 0,
    maxShotSpeed: 9,
    /** Shape of power -> speed. 0.5 makes the rolling distance grow evenly with power. */
    shotCurveExponent: 0.5,
    /** How strongly the grass slows the ball (units per second, every second). Bigger = shorter rolls. */
    rollingResistance: 2.2,
    /** On slopes the grass slows the ball less (so it rolls back down a ramp instead of sticking): from this steepness (degrees)... */
    slopeFrom: 2,
    /** ...to this steepness, where the slow-down is only this part of rollingResistance. */
    slopeFull: 5,
    slopeResistance: 0.25,
    /** Extra slow-down that grows with speed, a bit like air. */
    linearDamping: 0.1,
    angularDamping: 0.3,
    /** How bouncy the ball is (combined with the wall bounce). */
    bounce: 0.4,
    /** Curve: how strongly a phone turned at impact bends the ball's path (per degree of turn). */
    curvePerDegree: 0.005,
    /** Turns smaller than this (degrees) do not curve the ball. */
    curveDeadzone: 3,
    /** Turns bigger than this (degrees) curve no more than this. */
    curveMaxDegrees: 30,
    /** Set to -1 if the ball curves the wrong way. */
    curveSign: 1,
    /** The ball counts as stopped below this speed... */
    restSpeed: 0.06,
    /** ...for this long (milliseconds). */
    restTimeMs: 400,
  },

  course: {
    /** Size of one Kenney kit tile in game units (3.33 makes the kit's ball the same size as ours). */
    tileSize: 0.1 / 0.03,
    floorFriction: 0.6,
    wallFriction: 0.1,
    /** How bouncy the walls are (0 = dead, 1 = perfect bounce). */
    wallBounce: 0.65,
    /** Depth of the pit under the cup. */
    cupDepth: 0.3,
    /** A slow ball whose centre comes this close to the cup's centre just rolls in (no annoying near-misses). */
    tapInRadius: 0.32,
    /** ...if it is slower than this (units per second). */
    tapInSpeed: 1,
    /** The windmill's blades are made this much longer than in the kit, so they reach the lane. */
    bladeScale: 1.5,
    /** The blades' hitbox compared with the drawn blade: length and width (1 = exactly as drawn, smaller = easier). */
    bladeHitboxLength: 0.9,
    bladeHitboxWidth: 0.7,
    /** How fast the windmill turns (degrees per second). */
    windmillDegreesPerSecond: 50,
    /** Half-width of the lane is set per hole; this is the cup's radius. */
    cupRadius: 0.22,
    /** The tee is this far along the lane from its round back end. */
    teeDistance: 0.7,
    /** How finely the lane curve is sampled and the lane surface divided (smaller = smoother, slower to build). */
    laneSpacing: 0.08,
    floorCell: 0.1,
    /** All lanes are made this much wider than drawn in HOLES (1 = as drawn). */
    laneWidthScale: 1.2,
    /** The wooden border: thickness and height above the floor, how far its outer side reaches down into the ground, bevel on the top edges. */
    bumperWidth: 0.2,
    bumperHeight: 0.26,
    bumperDepth: 0.4,
    woodBevel: 0.035,
    /** Wood colour, and how long one plank is (a dark joint between planks). */
    woodColour: '#9a5f33',
    woodPlankLength: 1.6,
    /** One repeat of the grass bump texture on the lane (units), and how bumpy it looks. */
    turfTextureSize: 2.2,
    turfBumpiness: 0.45,
    /** The mowed checker pattern: its two greens, how long one square is along the lane, and how many squares across. */
    turfLight: '#7fd34b',
    turfDark: '#5cb83a',
    checkerLength: 0.55,
    checkerColumns: 4,
    /** The white rim around the cup. */
    cupRimWidth: 0.045,
    /** Pipes over the lane: paint colour, wall thickness, how flat the arch is (1 = half circle), length of the white rims at the ends. */
    tubeColour: '#2f9bff',
    tubeThickness: 0.07,
    tubeFlatten: 0.72,
    tubeRimLength: 0.2,
    /** The castle gate is this much wider than the lane with its borders (it stands over them). */
    castleOverhang: 0.3,
    /** Bridges: how long one repeat of 4 deck planks is, how deep the edge beams are, post size, spacing and how far posts stick up above the deck. */
    bridgePlankRepeat: 0.9,
    bridgeBeamHeight: 0.16,
    bridgePostRadius: 0.06,
    bridgePostSpacing: 1.3,
    bridgePostAbove: 0.12,
    /** Thickness of the wooden boards under the edges of a gap (jump). */
    gapBoardThickness: 0.1,
  },

  physics: {
    gravity: 9.81,
    /** Physics steps per second. More = more accurate, a little slower. */
    stepsPerSecond: 120,
    /** A ball below this height has left the course (out of bounds). */
    outOfBoundsY: -1,
  },

  camera: {
    /** While aiming: distance behind the ball and height above it. */
    aimDistance: 2.7,
    aimHeight: 1.3,
    /** While aiming the camera looks at a point this far ahead of the ball. */
    aimLookAhead: 3,
    /** While aiming the camera looks a little towards the golfer's side, so the character is in view. */
    aimSideShift: 0.25,
    /** While the ball rolls: distance and height. */
    followDistance: 3.0,
    followHeight: 2.0,
    /** How quickly the camera catches up (bigger = snappier). */
    smoothing: 3,
  },

  // The world around the course and the overall look: sea, islands, sky.
  scenery: {
    /** Change this number for a different (but always repeatable) island shape and rocks. */
    seed: 42,
    skyTop: '#3d9be9',
    skyHorizon: '#d8f0ff',
    sunColour: '#fff3d1',
    /** Where the sun disk shows in the sky (degrees): height above the horizon and direction (0 = +z). */
    sunElevation: 14,
    sunAzimuth: 25,
    /** How high the sunlight that lights and shades everything comes from (degrees). */
    lightElevation: 50,
    sand: '#e3c88c',
    wetSand: '#c4a46a',
    seaDeep: '#1f7fc4',
    seaShallow: '#4fe0d6',
    /** Height of the sea surface (the course floor is at 0). */
    seaLevel: -0.55,
    /** Height of the waves. Small = calm and cute. */
    waveHeight: 0.16,
    /** How fast the waves roll (1 = normal). */
    waveSpeed: 1.35,
    /** Size of the sea and how finely it is divided (more = smoother waves, a little slower). */
    seaSize: 420,
    seaDetail: 220,
    /** Island tops lie this far below the course floor (the thickness of the course tiles). */
    groundDepth: 0.21,
    /** Island ground around the course (units) and its grass colour boost. */
    islandMargin: 3.2,
    islandGrassTint: [0.78, 1.3, 0.5],
    /** Grass covers the island up to this part of its size (1 = the edge of the flat top); beyond is beach. */
    grassReach: 0.86,
    /** How finely the island ground is divided, and how big one repeat of its grass and sand textures is. */
    islandCell: 0.25,
    /** The pond under a jump: how far it reaches out from the lane's edge, how steep its banks are (units), how deep below the sea surface. */
    pondWidth: 3.2,
    /** How much wider (along the lane) the pond gets away from the lane. */
    pondSpread: 1.1,
    pondSlope: 0.45,
    pondDepth: 0.5,
    /** The water under a bridge reaches this far back from where the bridge meets land. */
    bridgeShore: 0.35,
    islandTextureSize: 2.5,
    rocksPerIsland: 9,
    /** Meadow patches on the island grass: how big one patch is (units), and the colour boost of the darkest and lightest grass. */
    meadowPatchSize: 3.5,
    meadowDark: [0.72, 0.82, 0.68],
    meadowLight: [1.38, 1.3, 1.0],
    /** Grassy hills on each island: how many, how wide (from..to), how high (from..to), and how far from the lane they must stay. */
    hillsPerIsland: 5,
    hillSize: [1.6, 3.2],
    hillHeight: [0.5, 1.2],
    hillClearance: 2.5,
    /** Grey boulders in the grass: groups per island, size of the big stone (from..to), distance from the border. */
    boulderGroups: 5,
    boulderSize: [0.3, 0.6],
    boulderClearance: 1.2,
    clouds: 22,
    /** Haze in the distance: starts at fogNear, fully hazy at fogFar. */
    fogNear: 55,
    fogFar: 170,
    /** Overall brightness, and the soft glow on bright things (strength, spread, from which brightness). */
    exposure: 0.95,
    bloomStrength: 0.22,
    bloomRadius: 0.5,
    bloomThreshold: 0.96,
    /** Sharpness on retina screens. Lower = faster. */
    maxPixelRatio: 1.75,
  },

  // Trees, bushes and grass tufts on the islands (KayKit Forest Nature Pack models).
  vegetation: {
    /** How many trees in groves and alone, and how many bushes, go on one island (fewer = faster). */
    treesPerIsland: 24,
    loneTrees: 6,
    bushesPerIsland: 34,
    /** Trees grow in little groves spread evenly around the island: this many groves per island. */
    grovesPerIsland: 8,
    /** Smallest distance between two tree trunks. */
    treeSpacing: 1.2,
    /** Grass tufts cover the whole grassy island, one in every square of this size (smaller = denser, slower). */
    grassSpacing: 0.5,
    /** Size of the models compared with the original pack (smallest, biggest). Trees grow bigger further from the lane. */
    treeScale: [0.38, 0.62],
    bushScale: [0.3, 0.5],
    grassScale: [0.35, 0.55],
    /** Gap kept between the foot of the bumpers' slope and a tree trunk / a bush. */
    treeGap: 1.1,
    bushGap: 0.25,
    /** No trees or bushes within this distance of the camera's spot behind the tee. */
    teeClearance: 3,
    /** Trees and bushes stay on the grass, up to this part of the island's size (grass ends at grassReach). */
    maxReach: 0.8,
    /** Colour boost on the pack's colours (1 = as made). */
    tint: [1.15, 1.22, 1.05],
    /**
     * Trees and bushes between the camera and the ball (or the aim line) turn see-through: this much of them
     * disappears (0..1, 1 = invisible)...
     */
    fadeAmount: 0.75,
    /** ...when the view line passes closer than this part of the plant's size (1 = its whole round outline)... */
    fadeReach: 0.8,
    /** ...and this fast (bigger = quicker fade in and out). */
    fadeSpeed: 8,
  },

  character: {
    /** Height of a character (the ball is 0.2 wide). */
    height: 0.9,
    /** The character's putter never swings further back or through than this (degrees). */
    maxBackswing: 70,
    /** Arms hang out from the shoulders at this angle while standing (radians, 0 = straight down). */
    armRest: 0.35,
    /** Further away than this, a character hops to its spot instead of shuffling. */
    hopDistance: 0.35,
    /** Hopping speed (units per second), hops per second and hop height. */
    hopSpeed: 2.2,
    hopsPerSecond: 3,
    hopHeight: 0.12,
    /**
     * Waiting players stand this far to the side of the ball (on the side away from the golfer) and this far behind
     * it, in a row going back and a little further out (`spectatorSpacing` back, `spectatorSideStep` out per player).
     * Closer to the camera they would fill the side of the picture.
     */
    spectatorSide: 1.5,
    spectatorBehind: 0,
    spectatorSpacing: 0.5,
    spectatorSideStep: 0.3,
    /** They keep at least this far from the view line (camera → ball → aim), stepping further out if needed. */
    spectatorClearance: 0.7,
    /** They move along when the aim turns more than this (degrees) from where they lined up. */
    spectatorFollowAim: 25,
    /** A shot that stops this close to the cup gets a little cheer. */
    goodShotDistance: 1.0,
  },

  gauge: {
    /** Power at the three marks of the swing gauge (percent). */
    marks: [33, 66, 100],
  },

  aimLine: {
    /** The white aim line in front of the ball. It follows the ground, so slopes show. */
    length: 2.5,
    width: 0.05,
    /** How many pieces the line is made of (more = smoother over bumps and ramps). */
    segments: 48,
    /** Pieces that hide the ball from the camera (the windmill) fade to this see-through level. */
    occluderOpacity: 0.25,
    /** The distance marker ("about this far") simulates this many seconds of rolling at most. */
    previewSeconds: 6,
    /** Arrow keys on the Mac turn the aim this fast (degrees per second). */
    keyboardDegreesPerSecond: 70,
    /** Holding Space (hit) or P (practice) on the Mac charges from 0 to 100 % in this time (seconds). */
    keyboardChargeTime: 1.5,
  },

  slingshot: {
    /** Pulls shorter than this are ignored (pixels). */
    minPullPx: 20,
    /** Pull length that gives 100 % power (pixels). */
    maxPullPx: 260,
    curveExponent: 0.8,
  },

  // The Cube World hub (the lobby): a floating cube in starry space, one little world per side.
  hub: {
    /** Size of the cube and how round its edges are. */
    cubeSize: 6,
    cubeRounding: 0.7,
    cubeColour: '#b9a6ff',
    glowColour: '#7ff3ff',
    skyTop: '#0b0f2e',
    skyBottom: '#3a1f5c',
    stars: 2200,
    /** How much each star layer (near, middle, far) turns along with the cube: the depth effect. */
    starParallax: [0.06, 0.03, 0.008],
    /** Glowing specks floating round the cube, and how strong the coloured clouds far behind are. */
    dust: 140,
    nebulaOpacity: 0.28,
    /** How much the colour clouds and the planets turn along with the cube (depth: planets are nearer than the clouds). */
    nebulaParallax: 0.004,
    planetParallax: 0.08,
    /** A shooting star every so many seconds (from..to), and how long one takes to cross. */
    shootingStarEvery: [5, 11],
    shootingStarSeconds: 0.9,
    /** The light outline round the cube: how much bigger than the cube it is, and how bright. */
    outlineScale: 1.035,
    outlineStrength: 1.6,
    /** The glowing frame round the chosen side (0..1), and how much the cube pops when a game is chosen. */
    frameOpacity: 0.85,
    /** The soft glow lying on the chosen side (share of the frame's brightness). */
    sideGlow: 0.55,
    /** While a game is chosen, the other sides are drawn this bright (1 = not dimmed). */
    dimOthers: 0.45,
    /** The name sign at the back of the chosen side: how far in from the edge, and how long it takes to spring up (s). */
    signInset: 0.45,
    signPopSeconds: 0.6,
    /** Trees at the edges lean out over the edge by this much (radians). */
    overhangLean: 0.4,
    /** The minigolf waterfall: where along the front edge it pours (sideways, -3..3) and how wide it is. */
    waterfallX: 0.15,
    waterfallWidth: 0.55,
    /** Things orbiting the cube: radius, seconds per round, tilt of the orbit (degrees), size. */
    orbiters: [
      { kind: 'golfball', radius: 6.6, seconds: 24, tilt: 18, size: 0.32 },
      { kind: 'shuttle', radius: 7.6, seconds: 33, tilt: -22, size: 1.6 },
      { kind: 'cube', radius: 8.4, seconds: 41, tilt: 52, size: 0.45 },
    ],
    choosePop: 0.025,
    /** How high the cube hops (bouncing) when a game is chosen. */
    switchHop: 0.45,
    /** A newly joined player jumps down onto the cube: from how high, how long the fall takes (s). */
    dropHeight: 4,
    dropSeconds: 0.55,
    /** Confetti when they land: pieces per burst, how fast they shoot up, how wide they spread, how long they live (s). */
    confettiPieces: 70,
    confettiSpeed: 6,
    confettiSpread: 3.5,
    confettiSeconds: 1.8,
    /** Camera: distance from the cube, height and field of view (degrees). Closer = bigger cube. */
    cameraDistance: 16.5,
    cameraHeight: 3.5,
    cameraFov: 40,
    /** On screens narrower than this (width / height) the camera steps back so the cube still fits. */
    fitAspect: 1.3,
    /** On upright screens, how far up the cube sits (share of the screen height), above the game card. */
    portraitLift: 0.08,
    /** Zooming with the mouse wheel or a trackpad pinch: nearest and farthest camera distance, and how fast. */
    zoomMin: 9,
    zoomMax: 32,
    zoomSpeed: 0.0015,
    /** Dragging with the mouse: how far the cube turns per pixel, and how long it keeps spinning after letting go. */
    dragSpeed: 0.008,
    spinFriction: 3,
    /** While nobody touches it, the cube turns slowly by itself (radians per second). */
    idleSpin: 0.12,
    /** ...and a little faster behind the title menu (radians per second). */
    titleSpin: 0.35,
    /** The cube's starting pose (degrees): tipped towards us and turned, so three sides show. */
    startTiltDegrees: 22,
    startTurnDegrees: -32,
    /** A chosen game's side turns up, then tips this far towards us so its little world is easy to see (degrees). */
    chosenTiltDegrees: 36,
    /** How quickly the cube turns to the chosen side (bigger = snappier). */
    turnSpeed: 5,
    /** The gentle idle float: up-down distance and speed. */
    bobHeight: 0.15,
    bobSpeed: 0.8,
    /** Characters on the chosen side: their size, the spacing between them, and how far forward they stand. */
    characterScale: 1.35,
    characterSpacing: 1.3,
    characterForward: 1.5,
    /** How long a character takes to pop in, and the pause between one character and the next (seconds). */
    popInSeconds: 0.5,
    popInStagger: 0.15,
    exposure: 1.05,
    bloomStrength: 0.55,
  },


  // Badminton swing detection (Swing Lab, phase B1). The phone is held like a racket handle,
  // with the top of the phone where the racket head would be. No button: a fast enough turn is a swing.
  // Overhead or underhand is not read from the phone (test 2 showed it is unreliable): the game picks it
  // from where the character stands (back of the court = overhead, front = underhand unless a smash is possible).
  // Speeds in degrees per second, times in milliseconds. Every swing is saved to logs/badminton-swings.jsonl.
  /** Sounds and music on the big screen (host/audio/sound.ts). Levels 0..1; M mutes everything. */
  audio: {
    master: 0.9,
    /** All short sounds together, and all music together. */
    effects: 0.9,
    music: 0.45,
    /** Each music track's own level, and how long one track fades over to the next (ms). */
    musicLevels: { lobby: 0.8, minigolf: 0.9, badminton: 0.8 },
    musicFadeMs: 900,
    /** The same short sound plays at most once in this time (ms), e.g. a ball rattling along a border. */
    repeatGapMs: 60,
    /** Each short sound's own level (above 1 = louder than recorded, for quiet recordings; at most 4). */
    levels: {
      'ui-click': 0.6,
      'ui-select': 0.7,
      'ui-play': 0.8,
      'ui-back': 0.6,
      'ui-join': 1.6,
      'ui-leave': 0.7,
      sparkle: 0.5,
      'golf-putt': 2,
      'golf-wall': 2.5,
      'golf-cup': 1.6,
      'golf-splash': 0.9,
      'shuttle-hit': 0.9,
      'shuttle-smash': 1,
      'shuttle-sand': 0.6,
      'shuttle-net': 0.7,
      'jingle-hole-in': 0.8,
      'jingle-hole-in-one': 0.9,
      'jingle-point': 0.6,
      'jingle-win': 0.8,
      'jingle-super-smash': 0.8,
    },
    /** Minigolf: a ball hitting a border faster than wallSpeed (m/s) clicks, louder when faster (full at wallLoud). */
    wallSpeed: 0.6,
    wallLoud: 6,
    /** Beach: a wave rolls in every everyMs (random between the two), at this level and speed (pitch) range. */
    waves: { everyMs: [3500, 7000], level: 0.35, rate: [0.85, 1.05] },
    /** Kayak: the river's steady rush, made in code (no file). Level and brightness (Hz) on calm water and in rapids. */
    river: { calm: 0.05, rapids: 0.3, calmHz: 650, rapidsHz: 2400 },
  },

  /** Minigolf juice (host/game/Game.ts): hole intro, confetti, ball trail, camera nudge, wind. */
  minigolfFx: {
    /**
     * Hole intro: the camera starts high above the cup and flies over the hole to its spot behind the tee (seconds),
     * curving up to `arcHeight` above the hole; the "Hole 2/3 · Par 3" banner shows meanwhile. Any aim or swing
     * ends it at once.
     */
    introSeconds: 2.6,
    introStartHeight: 5,
    introStartBack: 3.5,
    introArcHeight: 8,
    bannerMs: 2600,
    /** Confetti when a ball drops in: pieces per burst, size of a piece (m), speed up (m/s), spread, life (s). */
    confettiPieces: 70,
    confettiSize: 0.1,
    confettiSpeed: 3.2,
    confettiSpread: 1.6,
    confettiSeconds: 1.6,
    /** A hole in one: this many bursts, one every holeInOneEveryMs, round the cup. */
    holeInOneBursts: 6,
    holeInOneEveryMs: 280,
    /** A faint white streak behind a ball rolling faster than trailSpeed (m/s): width (m), length (ms). */
    trailSpeed: 1.2,
    trailWidth: 0.07,
    trailMs: 320,
    trailColour: '#ffffff',
    /** The camera gives a little shake on the hit: strength (m) for a soft and a full-power shot, how long (ms). */
    nudgeSoft: 0.01,
    nudgeHard: 0.05,
    nudgeMs: 180,
    /** Wind in the trees, bushes and grass: how far the tops sway (share of the height) and how fast. */
    windSway: 0.035,
    windSpeed: 1.6,
  },

  /** The podium after a match (host/results/Podium.ts): steps, characters, camera and the celebration. */
  podium: {
    /** Characters are drawn this much bigger than in the games. */
    characterScale: 2,
    /** Height of the 1st, 2nd and 3rd step, and how wide one step is (m). */
    stepHeights: [1.5, 1.0, 0.6],
    stepWidth: 2.2,
    stepDepth: 1.8,
    stepColours: ['#ffd84d', '#d9e2f2', '#f0a868'],
    /** Camera: where it ends (height, distance), where it looks (height), how long it swoops in (s), how much it sways. */
    cameraHeight: 3.2,
    cameraDistance: 9.5,
    lookHeight: 2.1,
    cameraFov: 40,
    swoopSeconds: 1.6,
    sway: 0.6,
    /** Confetti over the winners every few seconds (random between the two), pieces per burst. */
    confettiEvery: [1.2, 2.4],
    confettiPieces: 60,
    /** The winners jump or cheer, the others clap, every few seconds. */
    cheerEvery: [1.6, 2.6],
    /** How long after the last point of a badminton match the podium comes (ms), so the reactions can play. */
    badmintonDelayMs: 1800,
    /** Background colours (top, bottom) and the ground's colour per game (the ground fades into the sky far away). */
    sky: { minigolf: ['#7ec8ff', '#d9f3ff'], badminton: ['#ffb36b', '#ffe3b0'], ski: ['#8cc6ff', '#eaf5ff'] },
    ground: { minigolf: '#8fd16a', badminton: '#f1dcae', ski: '#f4f8fc' },
  },

  /** The way from the cube into a game and back (host/hub/Hub.ts diveIn/pullOut, host/ui/transition.ts). */
  transition: {
    /** Play: the camera flies into the chosen side (seconds) and ends this far from the side's middle. */
    diveSeconds: 1.2,
    diveEndDistance: 1.5,
    /** The soft flash that hides the switch: colour, fading in and fading out (milliseconds). */
    flashColour: '#ffffff',
    flashInMs: 250,
    flashOutMs: 500,
    /** In the game the camera starts this high above and this far behind its spot, and glides down (seconds). */
    swoopSeconds: 1.6,
    swoopHeight: 9,
    swoopBack: 6,
    /**
     * Back to the cube: the camera starts this share of the way towards the side (0 = the normal view of the whole
     * cube, 1 = right at the side) and settles back to the normal view (seconds).
     */
    pullOutFrom: 0.15,
    pullOutSeconds: 1.1,
  },

  /** The setup screen between the cube and a game (host/hub/setupUi.ts). */
  setup: {
    /** The camera moves this share of its distance closer to the cube (0 = not at all, 0.3 = 30 % closer). */
    zoomIn: 0.22,
    /** How blurred the cube is behind the setup panels (pixels). */
    blurPx: 10,
  },

  badmintonSwing: {
    /** Turns faster than this are looked at (and logged); slower ones are just moving around. */
    triggerSpeed: 350,
    /**
     * A swing must be faster than this to be a hit. Slower turns are reaching for the shuttle or getting
     * ready (shown as "ignored"). In test 2 reaching peaked at 380–730, real swings at 780–2100.
     */
    minHitSpeed: 750,
    /** Swings faster than this are sent at once; slower ones wait `confirmMs` first. */
    instantSpeed: 1100,
    /** The swing is sent as soon as the turn slows below this share of its fastest moment (0..1). */
    releaseRatio: 0.75,
    /** ...or at the latest this long after it started. */
    maxSwingMs: 250,
    /**
     * After a slower swing, wait this long in case a faster one follows (reaching back with the
     * racket comes just before the real swing). Adds to the delay, but the hit time is still exact.
     */
    confirmMs: 280,
    /** After a swing, ignore motion for this long (the arm coming back is not a new swing). */
    cooldownMs: 450,
    /** Speed for 0 % and 100 % power, and the curve between them (1 = straight). The iPhone gyro tops out near 2000. */
    minSpeed: 750,
    maxSpeed: 1800,
    curveExponent: 1,
    /** Power bands shown in the lab: soft below the first, hard from the second (percent). */
    softBelow: 35,
    hardFrom: 70,
    /**
     * Aim: the share of the swing's turn around the vertical axis, times `aimGain` (then clamped to -1..1).
     * Measured over this many milliseconds around the fastest moment. Below `aimDeadzone` counts as straight.
     * aimSign: -1 swaps left and right, in case a phone reports it the other way round.
     */
    aimGain: 1.0,
    /**
     * Most people's natural swing goes a little to one side. The phone keeps learning a player's usual
     * direction and counts it as straight: each swing moves the learned "straight" this much (0 = off).
     */
    aimAutoCenter: 0.15,
    aimWindowMs: 120,
    aimDeadzone: 0.15,
    aimSign: 1,
    /** The SHORT button counts if it was held this close to the hit (milliseconds), in case it was let go a little early. */
    shortGraceMs: 150,
    /** Graph and log: how much motion before the fastest moment is kept (milliseconds). */
    traceBeforeMs: 600,
    /** Clock sync with the server: how often the phone asks the time (milliseconds). */
    clockSyncIntervalMs: 4000,
  },

  // Badminton prototype (phase B2): one player against the computer on a plain court.
  // Distances in metres (net at z = 0, the player's half at +z), times in milliseconds unless the name says otherwise.
  badminton: {
    /**
     * Court: half of the width and half of the length (25 % bigger than a real singles court, so the
     * characters run more), net height, and the short service line's distance from the net.
     */
    courtHalfWidth: 3.25,
    courtHalfLength: 8.4,
    netHeight: 1.55,
    shortServiceLine: 2.5,
    /** Characters are the minigolf chibis scaled up this much (1 = 0.9 m tall). */
    characterScale: 1.8,
    /** Where a character waits between shots (distance from the net). */
    homeDepth: 4.0,
    /** The server stands this far from the net. */
    serveDepth: 3.25,
    /** Running: normal top speed, and the speed allowed when it is the only way to get there in time (m/s). */
    runSpeed: 6,
    maxRunSpeed: 10.5,
    /** While waiting for the other side's shot, characters bounce on their toes (height in m, bounces per second). */
    readyBounce: 0.05,
    readyBouncesPerSecond: 2.2,
    /**
     * Where the racket meets the shuttle. Like real players, a character takes the shuttle as early as it can:
     * the first point of the flight in its half that it can reach in time (at runSpeed, or maxRunSpeed if it
     * must, after reactionMs) and that is no higher than reachHeight. Real adults (about 1.75 m) meet clears at
     * about 2.3 m and smashes at about 2.2 m; we go much higher, like a cartoon sports game: above standingReach
     * the character jumps to meet the shuttle (a jump smash), up to reachHeight.
     */
    reachHeight: 3.0,
    /** How high the racket reaches with the arm up, standing (our chibis are small: about 1.8 m). */
    standingReach: 1.8,
    /**
     * A shuttle out of running reach by at most diveReach (m) can still be caught with a stretch, as a wobble.
     * A swing up to earlyWobbleMs earlier than the hit window still catches it, as a wobble; earlier than that
     * is "Too early!" and the player may swing again. Only a swing more than veryLateMs after the right moment
     * makes the character dive into the sand (diveMs) and lie there for recoveryMs (counted from the landing).
     */
    diveReach: 1.6,
    earlyWobbleMs: 150,
    veryLateMs: 400,
    diveMs: 350,
    recoveryMs: 900,
    /** A jump takes this long to go up (and the same to come down, milliseconds). */
    jumpRiseMs: 320,
    /**
     * A player's character only jumps with the player's swing; that jump is quicker (milliseconds to the top),
     * and the racket meets the shuttle at the top.
     */
    swingJumpRiseMs: 180,
    lowestContact: 0.3,
    /** Nobody can hit the shuttle closer to the net than this (m), e.g. a drop that has just crossed it. */
    minContactDepth: 0.6,
    reactionMs: 150,
    /**
     * Running help: characters run this much faster than runSpeed / maxRunSpeed (0.2 = 20 %), so they reach the
     * shuttle more often. Stretches still exist for really far shots.
     */
    reachAssist: 0.2,
    /**
     * Footwork, like real badminton players.
     * - Base: after a shot the hitter goes back to a waiting spot. When the other side has to play from near the
     *   net or low (a lift is coming, usually deep), the spot is deeper (baseDepthVsNet) so the character is
     *   already running back; otherwise homeDepth. baseFollowX moves the spot towards the side of the court the
     *   other player hits from (0 = always the middle).
     * - Split step: as the other side hits, the receiver does a small hop (as long as its reaction time) and
     *   then runs.
     * - Running look: legs stride (strideAngle radians at runSpeed), the body leans into the run (forward
     *   leanForward, backwards leanBack, sideways leanSide, radians); little sand puffs at each step from
     *   stepPuffSpeed (m/s).
     * - Lunge (výpad): a shuttle taken below overhead height closer than lungeDepth to the net, or a stretch
     *   (dive reach): the last step becomes a deep lunge, racket leg forward, body low and leaning towards the shuttle. It starts within lungeStartDistance
     *   (m) of the spot and lungeLeadMs before the contact, and is held lungeHoldMs after the hit.
     * - Pace: running to the shuttle, the character goes just fast enough to get there after arriveShare of the time
     *   left, but at least calmRunSpeed (m/s) — no sprinting when there is time.
     */
    footwork: {
      calmRunSpeed: 3.5,
      arriveShare: 0.85,
      baseDepthVsNet: 6.2,
      frontContactDepth: 3.5,
      baseFollowX: 0.3,
      splitHop: 0.08,
      strideAngle: 0.9,
      leanForward: 0.22,
      leanBack: 0.12,
      leanSide: 0.18,
      stepPuffSpeed: 4.5,
      lungeDepth: 4.5,
      lungeStartDistance: 1.6,
      lungeLeadMs: 450,
      lungeHoldMs: 350,
      lungeDrop: 0.06,
      lungeLean: 0.55,
      lungeStep: 0.18,
      lungeFrontLeg: -1.15,
      lungeBackLeg: 0.95,
    },
    /**
     * The coach (host/badminton/coach.ts) learns each player's swings and adapts the game to them, after
     * minSwings swings, from the last `memory` ones.
     * - Timing: the right moment moves by timingShare of the player's median offset (early/late), at most
     *   maxTimingShift ms.
     * - Power: scaled so the player's strong swing (their 80th percentile) gives strongPower, within powerScale
     *   (never weaker than the phone says).
     * - Aim: scaled so their wide swing (80th percentile of |aim|) gives wideAim, within aimScale.
     * - Wi-Fi: when 1 in 10 swings arrives later than normalDelayMs, the game waits that much longer before
     *   calling a miss (at most maxExtraGraceMs). Measured on real phones: median ~50 ms, 1 in 10 over ~300 ms.
     */
    coach: {
      enabled: true,
      minSwings: 5,
      memory: 15,
      timingShare: 0.6,
      maxTimingShift: 120,
      strongPower: 85,
      powerScale: [1, 1.5],
      wideAim: 0.75,
      aimScale: [1, 1.6],
      normalDelayMs: 150,
      maxExtraGraceMs: 250,
    },
    /** Contact height decides the stroke: from overheadFrom up = overhead, from driveFrom up = flat drive, lower = lift (m). */
    overheadFrom: 1.7,
    driveFrom: 1.0,
    /** How far beside the shuttle the character stands for each stroke, so the racket meets it (m). */
    reach: { overhead: 0.35, drive: 0.8, lift: 0.6 },
    /**
     * How far short of the shuttle the character stops, on its own side (m): it keeps a little distance and
     * reaches out with the racket (and a lunge near the net) instead of running right under it.
     */
    reachBack: { overhead: 0.15, drive: 0.5, lift: 0.8 },
    /**
     * A smash is only possible from the back of the court: an overhead hit hard (power >= smashPower) at least
     * this far from the net (m). Closer to the net a hard overhead is a clear.
     */
    smashFromDepth: 4.6,
    /** The server holds the shuttle at this height. */
    serveHeight: 0.9,

    // Hitting (timing only decides hit or miss and how good the hit is; the swing direction aims).
    /** A swing this close to the right moment hits: this much too early, or this much too late (milliseconds). */
    hitWindowEarlyMs: 350,
    hitWindowMs: 250,
    /** This close is "Perfect": the shot is as fast and as precise as it gets. */
    perfectMs: 100,
    /** After the right moment, wait this much longer for the phone's message before calling it a miss (Wi-Fi delay). */
    lateGraceMs: 300,
    /** Power at or above this (percent) makes an overhead shot from the back court a smash. */
    smashPower: 70,
    /** Aim -1..1 moves the target this far sideways, as a share of the half width (1 = to the sideline). */
    aimReach: 0.9,
    /** A shot that was not Perfect lands up to this far from where it was aimed (m). */
    scatter: 1.0,
    /** Mac keyboard (testing without a phone): Space swings with this power, arrows held = aim. */
    keyPower: 60,
    /**
     * Texts over the game while playing (timing text above the head, tips, "Smash chance!", "SUPER SMASH!",
     * "Point to …", the serve prompt, the Mac keys line). Off on the user's request (2026-10-31: they hide the
     * game); the score, the rally counter and the result at the end of a match always show.
     */
    screenTexts: false,
    /** Timing text above the player's character: how long it shows (ms); Perfect makes the racket glow (ms). */
    popMs: 900,
    perfectGlowMs: 350,
    /** After a miss, a tip ("Wait for it!" / "Swing sooner!") shows at most once every this many rallies. */
    hintEveryRallies: 3,
    /** Mac keyboard: Space with W held swings this weakly (a wobble). */
    keyWeakPower: 15,

    // Shots. depth = landing distance from the net (min at 0 % power, max at 100 %), apex = extra height of the arc (m),
    // seconds = flight time (slow at 0 % power, fast at 100 %), drag = how much the shuttle slows down in flight
    // (a real shuttle slows down a lot; the user wants it slow, steady and easy to predict, so drag is kept low).
    /** The serve always goes diagonally into the receiver's service court (between the centre line and the sideline). */
    serve: { depth: [7.4, 8.15], apex: 3.8, seconds: [2.35, 1.95], drag: 1.0 },
    clear: { depth: [7.5, 8.15], apex: 4.0, seconds: [2.35, 1.85], drag: 1.1 },
    lift: { depth: [7.3, 8.15], apex: 4.2, seconds: [2.45, 1.95], drag: 1.0 },
    drive: { depth: [6.8, 8.0], apex: 0.4, seconds: [1.45, 1.1], drag: 0.6 },
    smash: { depth: [3.25, 5.25], apex: 0, seconds: [1.15, 0.8], drag: 0.3 },
    /** Drop shot (SHORT button held): soft, just over the net, lands close behind it. Slower swing = shorter. */
    drop: { depth: [0.8, 2.4], apex: 0.8, seconds: [1.8, 1.5], drag: 1.2 },
    /** Short serve (SHORT held while serving): low, lands just past the short service line (depth from the net). */
    shortServe: { depth: [2.7, 3.8], apex: 0.4, seconds: [1.6, 1.35], drag: 0.8 },
    /**
     * How high a drop and a short serve pass over the net (m). A drop still lands close to the net, so it
     * can never be smashed (a smash needs smashFromDepth from the net).
     */
    dropNetClearance: 0.4,
    shortServeNetClearance: 0.12,
    /**
     * A drop from the back of the court (at least smashFromDepth from the net) lands up to this far from
     * where it was aimed (m) and has this chance to end in the net. From mid-court or the front it is precise.
     */
    shortShotScatterBack: 1.2,
    shortShotNetChanceBack: 0.15,
    shortShotScatterMid: 0.35,
    /**
     * Wobble shot: what a bad hit becomes (too weak, timing outside the Good part, or a dive). Slow, high and
     * wobbly with a wavy trail, so the other side sees its chance coming. It mostly ignores the aim.
     */
    wobble: { depth: [4.0, 6.5], apex: 3.6, seconds: [2.9, 2.6], drag: 0.8 },
    /** A swing weaker than this (percent) gives a wobble shot (not for drops). */
    wobblePower: 25,
    /** The Good part of the hit window: further than this early or late (but still a hit) gives a wobble (ms). */
    goodEarlyMs: 220,
    goodLateMs: 170,
    /** How much of the aim a wobble keeps (0..1), how far it sways sideways (m) and how many sways per flight. */
    wobbleAimShare: 0.3,
    wobbleSway: 0.35,
    wobbleSwaysPerFlight: 5,
    /**
     * Trails behind the shuttle, one style per shot (colour, how long the trail is in ms). Chosen to be easy to
     * tell apart, also in split screen. In a fiery rally (rallyThresholds.fire) every shot except a wobble or a
     * Super Smash gets the fire trail.
     */
    trails: {
      serve: { colour: '#ffffff', ms: 450 },
      clear: { colour: '#ffffff', ms: 450 },
      lift: { colour: '#ffffff', ms: 450 },
      drive: { colour: '#3fe0e0', ms: 380 },
      drop: { colour: '#5be36b', ms: 380 },
      shortServe: { colour: '#5be36b', ms: 380 },
      smash: { colour: '#ff5a36', ms: 520 },
      superSmash: { colour: '#ffb400', ms: 700 },
      wobble: { colour: '#c45cff', ms: 600 },
    },
    fireTrail: { colour: '#ff7a1a', ms: 650 },
    /**
     * Long rallies (hits in one rally, the serve counts): the counter shows from `show`, the seagulls circle from
     * `birds`, a fire trail from `fire`, and a rally of at least `celebrate` gets a "Rally ×N!" when it ends.
     */
    rallyThresholds: { show: 3, birds: 5, fire: 10, celebrate: 5 },
    birds: 7,
    /**
     * Super Smash: a strong (>= superSmashPower) overhead hit on a wobble shot, met at least superSmashMinHeight
     * high (with the swing's jump) and timed in the Good part of the window. Allowed from anywhere on the court
     * (user, 2026-10-31). The fastest shot; each further Super Smash in the same rally is superSmashChainBoost
     * faster, up to superSmashMaxSpeed times the first one. A strong swing at a wobble that is badly timed
     * makes the character fall (a weak wobble back, or a miss).
     */
    superSmash: { depth: [2.5, 5.5], apex: 0, seconds: [0.75, 0.55], drag: 0.2 },
    superSmashPower: 75,
    superSmashMinHeight: 2.4,
    superSmashChainBoost: 0.12,
    superSmashMaxSpeed: 1.8,
    /** Returning a Super Smash: a tighter hit window (ms, too early / too late). */
    superSmashDefenseWindowMs: { early: 180, late: 130 },
    /** Juice: the shuttle stops at the racket for a moment, camera shake and a sand burst on landing (trail: see trails). */
    superSmashHitStopMs: 300,
    shakeStrength: 0.25,
    shakeMs: 450,
    sandBurst: 34,
    /** Every shot clears the net by at least this much (m). */
    netClearance: 0.35,
    /** A Perfect hit flies this much faster. */
    perfectSpeedup: 0.9,

    /** The computer: chance to return a normal shot and a smash, its power range (percent), and serve delay (ms). */
    cpu: { serveDelayMs: 1300, shortServeChance: 0.25 },
    /**
     * Computer difficulty (keys 1 / 2 / 3 during a match against it). reactionMs = how fast it starts running;
     * hitChance / smashReturnChance / superSmashReturnChance = how often it returns a normal shot / a smash /
     * a Super Smash; smashChance, dropChance, wobbleChance, superSmashChance = how often it plays those;
     * aimRange = how close to the lines it aims (1 = the sidelines); power and quality = how hard and clean it hits.
     */
    cpuLevels: {
      easy: { reactionMs: 230, hitChance: 0.7, smashReturnChance: 0.35, superSmashReturnChance: 0.15, smashChance: 0.15, dropChance: 0.08, wobbleChance: 0.22, superSmashChance: 0.25, aimRange: 0.5, power: [25, 70], quality: [0.3, 0.8] },
      normal: { reactionMs: 150, hitChance: 0.85, smashReturnChance: 0.55, superSmashReturnChance: 0.3, smashChance: 0.35, dropChance: 0.15, wobbleChance: 0.12, superSmashChance: 0.5, aimRange: 1, power: [30, 85], quality: [0.5, 1] },
      pro: { reactionMs: 100, hitChance: 0.95, smashReturnChance: 0.75, superSmashReturnChance: 0.5, smashChance: 0.5, dropChance: 0.25, wobbleChance: 0.05, superSmashChance: 0.8, aimRange: 1.1, power: [45, 95], quality: [0.7, 1] },
    },
    cpuLevel: 'normal' as 'easy' | 'normal' | 'pro',

    /**
     * Match lengths (chosen in the lobby card), rally scoring: first to `to`, you must lead by `winBy`, but the
     * one who reaches `cap` wins anyway (null = no cap). Pause after a point (ms).
     */
    matchLengths: {
      quick: { label: 'Quick', to: 4, winBy: 2, cap: null },
      normal: { label: 'Normal', to: 11, winBy: 2, cap: 15 },
      long: { label: 'Long', to: 21, winBy: 2, cap: 30 },
    },
    matchLength: 'quick' as 'quick' | 'normal' | 'long',
    pointPauseMs: 1600,

    /**
     * Camera behind the player, framed like a console sports game: it rides along behind the player (sideways
     * cameraFollowX, forwards / backwards cameraFollowZ, 1 = fully), cameraBehind metres behind and cameraHeight
     * high, looking cameraLookAhead metres in front of the player at cameraLookY high. So the player stays in the
     * same spot in the lower middle of the picture wherever they run, with the court in front of them.
     */
    cameraHeight: 4.2,
    cameraBehind: 5.5,
    cameraLookAhead: 6,
    cameraLookY: 0.5,
    cameraFollowX: 0.8,
    cameraFollowZ: 0.9,
    /** How quickly the camera catches up with the player (higher = tighter). */
    cameraFollowSpeed: 5,
    /** When the shuttle flies higher than cameraTiltFrom (m), the camera looks up this share of the extra height, at this speed. */
    cameraTiltFrom: 3.0,
    cameraTiltFollow: 0.4,
    cameraTiltSpeed: 3,
    cameraFov: 50,
    /**
     * Keeping things in the picture: the player (feet and head), a teammate and the shuttle must stay inside, with
     * this margin (share of half the picture). If one would leave, the view widens (up to cameraFovMax), quickly
     * (cameraWidenSpeed), and narrows back slowly (cameraNarrowSpeed).
     */
    cameraFrameMargin: 0.12,
    cameraFovMax: 72,
    cameraWidenSpeed: 8,
    cameraNarrowSpeed: 1.5,
    /** Split screen (two players): each half is narrow, so the camera sees wider and sits a little further back. */
    splitCameraFov: 60,
    splitCameraBehind: 5.2,
    /** The shuttle is drawn this much bigger than real, so it is easy to follow from the sofa. */
    shuttleScale: 2.4,
    /**
     * Shuttle look: 'classic' (white feathers, coral cork, thin dark outline, soft glow) or 'red' (the glowing red
     * one, refined). glow = how much the cork/feathers shine by themselves; halo = the soft glow around it.
     */
    shuttleStyle: 'classic' as 'classic' | 'red',
    shuttleLooks: {
      classic: { cork: '#ff6b57', feathers: '#ffffff', ribs: '#c9ced6', band: '#1e3a8a', glow: 0.25, outline: '#1b1f2a', halo: 0.35, haloColour: '#fff4d6' },
      red: { cork: '#ff1a1a', feathers: '#ff2a2a', ribs: '#b30000', band: '#ffd23d', glow: 0.7, outline: null, halo: 0.45, haloColour: '#ff5a3a' },
    },
    /** Rackets: size (1 = sized for our chibis, a little bigger than real), and the swoosh behind the head on each swing. */
    racketScale: 1,
    /**
     * 2 v 2 (B4): teammates wait side by side, laneOffset (m) either side of the middle; the receiving team's and
     * the server's partner stand partnerBack (m) further back at the serve. The teammate who goes for the shuttle
     * gets a ring in their colour on the sand (ringOpacity) and their phone buzzes. Teammates keep at least
     * minGap (m) apart.
     */
    doubles: { laneOffset: 1.5, partnerBack: 1.2, ringOpacity: 0.75, minGap: 0.9 },
    /** How long the reactions after a point last (milliseconds): the winner's jump and spin, the loser's slump. */
    pointReactionMs: { won: 1300, lost: 1300 },
    swoosh: { ms: 220, opacity: 0.55, colour: '#ffffff', perfectColour: '#ffd23d' },
    /**
     * Beach outfit for everyone (the avatar menu may later let players choose): top tank/tee, shorts/pants, feet
     * bare/shoes, a headband in headbandColour (null = none). Shorts are the player's colour darkened by
     * shortsShade (0 = same colour, 1 = shortsBase).
     */
    outfit: { top: 'tank', bottoms: 'shorts', feet: 'bare', headbandColour: '#ffffff' as string | null, shortsBase: '#1f2a44', shortsShade: 0.55 },
    /** Colour of the sand kicked up by the players (the beach itself is in `beach` below). */
    sandColour: '#ecd3a0',

    // The beach venue (host/badminton/venue/). The court runs along z; west (-x) is the deck and the sea,
    // north (-z) the open beach and the sea, east (+x) palms, the palapa and rocks, south (+z) a palm grove and hills.
    beach: {
      /** Change this number for a different (but always repeatable) placement of palms and rocks. */
      seed: 21,
      skyTop: '#2f8fe6',
      skyHorizon: '#cdeeff',
      clouds: 26,
      /** Sea: height of its surface, colours from the shore outwards, and how far out the surf breaks on the reef (metres). */
      seaLevel: -0.6,
      seaShallow: '#5fe3d6',
      seaMid: '#1fb5c9',
      seaDeep: '#1867b8',
      reefDistance: 34,
      /** The north shore's waterline (z), and over how many metres the beach slopes down to it. */
      northShoreZ: -24,
      beachSlope: 9,
      /** Sand: dry and wet colour, size of one texture repeat (metres), bumpiness, ground detail (metres per cell) and area [x0, z0, x1, z1]. */
      sandDry: '#fff6e2',
      sandWet: '#d9bb8a',
      sandTextureSize: 3,
      sandBumpiness: 1.5,
      groundCell: 1,
      groundArea: [-16, -42, 72, 78],
      /** The deck on the west: its sand-side edge (x), width, length (z from..to), height above the sand, umbrella spacing. */
      wallX: -9.6,
      deckWidth: 2.6,
      deckFromZ: -14,
      deckToZ: 40,
      deckHeight: 0.5,
      umbrellaEvery: 4.5,
      /** The court lines (rope thickness) and the net: sag in the middle and mesh size (metres). */
      ropeRadius: 0.028,
      netSag: 0.06,
      netCell: 0.07,
      /** Palms leaning over the east edge of the court: how far out (x) and where along it (z). */
      courtPalmsX: 7.2,
      courtPalmsZ: [-4.5, 4],
      /** Palm groves: [x, z, how many, radius]. */
      groves: [
        [13, -18, 5, 3.5],
        [-3, 22, 6, 4],
        [12, 17, 5, 4],
        [22, 2, 7, 6],
        [6, 30, 6, 6],
        [40, 20, 8, 9],
        [-4, 44, 7, 7],
      ],
      /** The palapa (x, z), volcanic rocks [x, z, size], and far green hills [x, z, width, height, depth]. */
      palapa: [11.5, -3.5],
      rocks: [
        [15, -9, 0.9],
        [16.5, -7.5, 0.6],
        [17, 6, 1.1],
        [15.5, 8, 0.5],
        [8, 14, 0.8],
        [-6, 15, 0.7],
        [-7, 16.5, 0.45],
        [9, -12.5, 0.6],
      ],
      hills: [
        [-10, 64, 26, 9, 14],
        [22, 70, 30, 12, 16],
        [58, 30, 14, 10, 30],
        [60, -10, 12, 7, 22],
      ],
      /** Feather flags [x, z, which way the banner faces (radians)]: by the net and at two corners. */
      flags: [
        [-5.2, 0.6, 0.4],
        [5.0, -0.6, Math.PI - 0.4],
        [-5.0, -11.6, -0.6],
        [5.2, 11.6, Math.PI + 0.6],
      ],
      flagHeight: 3.3,
      /** Wind: overall strength, and how far palms, flags and the net's band move. */
      windStrength: 1,
      palmSway: 0.35,
      flagSway: 0.22,
      netSway: 0.05,
    },
  },

  // Curling prototype (phase C1, SPEC §14): one ice sheet, stones thrown with the phone's minigolf swing.
  // Distances in metres: the thrower stands at z = 0 and throws towards -z; times in seconds.
  curling: {
    /** The ice: half of its width, how far the house's centre (the target) is, and how far the ice goes. */
    sheetHalfWidth: 2.3,
    houseDistance: 26,
    sheetLength: 30,
    /** The house rings (outer to inner) and the far hog line's distance in front of the house's centre. */
    ringRadii: [1.83, 1.22, 0.61, 0.15],
    hogLineBeforeHouse: 6.4,
    /** Stone radius (drawn a bit bigger than a real 0.145 m, so it is easy to see) and how many per end (both teams). */
    stoneRadius: 0.17,
    stonesPerEnd: 8,
    /** The stone slows down this much every second (m/s²); lower = slides further. */
    friction: 1.45,
    /** Throw speed for 0 % and 100 % swing power (m/s). About 66 % stops in the middle of the house. */
    minSpeed: 4,
    maxSpeed: 11,
    /** Phone aim (degrees) times this = the throw's direction (degrees), clamped to ±maxAimDegrees. */
    aimScale: 0.2,
    maxAimDegrees: 6,
    /** Mac keyboard: ← → turn the aim this fast (degrees per second); holding Space fills the power in this many seconds. */
    keyAimSpeed: 3,
    keyChargeSeconds: 1.6,
    /**
     * Curl: a twisted swing makes the stone drift sideways, more as it slows down (like a real stone):
     * sideways pull = curl / (speed + curlSoftening), at most curlMax (m/s²).
     */
    curl: 0.9,
    curlSoftening: 0.8,
    curlMax: 0.6,
    /** How bouncy a stone hitting another stone is (1 = no energy lost). */
    restitution: 0.88,
    /** All stones thrown and still: wait this long, then the next end starts with an empty sheet. */
    nextEndDelay: 3,
    /**
     * Camera: behind the thrower (height, distance back), following the stone, and above the house when everything
     * stopped (for houseSeconds, then back behind the thrower for the next stone). smoothing: higher = snappier.
     */
    camera: { height: 2.2, back: 4.2, followHeight: 3, followBack: 5, houseHeight: 9, houseBack: 3.5, houseSeconds: 2.5, smoothing: 3 },
    /** Team colours of the stones' handles (red team, yellow team). */
    teamColours: ['#e84a4a', '#f5c518'],
  },

  // Skiing (SKI.md, phase S1): the phone is held sideways like a steering wheel; tilting it steers the skier.
  ski: {
    steer: {
      /** Tilts smaller than this (degrees from the neutral position) do nothing, so shaky hands go straight. */
      deadZoneDeg: 3,
      /** This much tilt (degrees) is a full turn at 100 % sensitivity; a higher sensitivity needs less tilt. */
      maxRollDeg: 40,
      /** Response curve: 1 = straight line, higher = gentler near the middle and sharper at the end. */
      curveExponent: 1.5,
      /** How quickly the measured tilt follows the phone (milliseconds); higher = calmer but later. */
      smoothingMs: 70,
      /** The phone sends its steering this often (milliseconds; 33 = 30 times a second). */
      sendIntervalMs: 33,
      /** Lying flatter than this (share of gravity left in the screen's plane) the tilt cannot be read. */
      minUpright: 0.35,
      /** The server saves a steering sample to logs/ski-steer.jsonl this often per phone (milliseconds). */
      logEveryMs: 100,
      /**
       * The phone's ski screen always stays sideways. lockLandscape: on Android, Ready also goes full screen and
       * locks the page sideways. sideSure: the content is only flipped to the other side when that edge of the
       * phone clearly points up (share of gravity, 0..1) — a steering tilt never reaches it.
       */
      lockLandscape: true,
      sideSure: 0.75,
    },
    /** Steering on the big screen: how fast it follows the phone, and how fast the skis follow the steering. */
    steerFollow: 18,
    headingResponse: 7,
    /** Full steering points the skis this far off the run's direction (degrees). */
    maxHeadingDeg: 50,
    /**
     * Where "straight" points: 0 = straight down the mountain, 1 = along the run's bends. In between, a bend needs a
     * little steering but less than its full angle.
     */
    alignToCourse: 0.5,
    /** The skier leans into a turn by up to this much (degrees). */
    leanDeg: 22,

    /** The run (phase S2a). All lengths in metres along the run; the same run every time for the same seed. */
    course: {
      seed: 7,
      /** From the start gate to the finish line, then a flat run-out to stop in. */
      length: 1350,
      runOut: 90,
      /** The first metres are straight and gentle, so the start is easy. */
      startStraight: 40,
      /** Half of the run's width, and how much it widens/narrows along the way. */
      halfWidth: 9,
      widthChange: 3,
      /** Bends: two waves side to side (amplitude m, wavelength-ish m). */
      bendSize: 42,
      bendLength: 55,
      wiggleSize: 10,
      wiggleLength: 26,
      /** Steepness (degrees): the average, how much it changes, and the run-out after the finish (negative = uphill). */
      slopeDeg: 23,
      slopeChange: 6,
      runOutSlopeDeg: -3,
      /** Outside the run the ground rises into valley walls: this high over this distance (then keeps rising). */
      wallHeight: 12,
      wallWidth: 9,
      /** The skier cannot get further than this past the run's edge. */
      edgeLimit: 5,
      /** Rollers (bumps across the run): sections of this length, every rollerEvery metres, this high and long. */
      rollerEvery: 330,
      rollerSection: 90,
      rollerHeight: 0.3,
      rollerLength: 16,
      /** Kickers (jumps): every kickerEvery metres; height, run-up length and width. */
      kickerEvery: 300,
      kickerFirst: 300,
      kickerHeight: 1.6,
      kickerLength: 10,
      kickerWidth: 7,
      /** Gates (pairs of flags): every gateEvery metres, gateWidth wide, this far off the middle (share of half width). */
      gateEvery: 32,
      gateFirst: 80,
      gateWidth: 5,
      gateOffset: 0.5,
      /** Forest along the edges: tree spacing, how deep the forest goes, how many places get a tree. */
      treeSpacing: 4.2,
      forestDepth: 26,
      forestDensity: 0.9,
      /** Tree islands inside the run (every islandEvery m, 2–4 trees) and lone rocks (every rockEvery m). */
      islandEvery: 55,
      rockEvery: 20,
      /**
       * Roads across the run: where (shares of the run's length; each goes to the nearest place clear of gates,
       * kickers, rollers and forks), how wide (m, the distance to jump), how far before it the warning signs stand (m), colours.
       */
      roads: { at: [0.2, 0.47, 0.76], width: 4.5, signBefore: 32, colour: '#4b5059', line: '#f2c94c' },
      /**
       * Gravel patches in the run: wanted at `first` m and then every `every` m, each put at the nearest place clear
       * of forks, kickers, rollers, roads and other gravel (or left out); `length` m down the run and
       * widthShare of the run's half width across; colours and how many loose stones lie on each.
       */
      gravel: { first: 150, every: 140, length: 12, widthShare: 0.4, colour: '#8c8174', pebbleColour: '#6f665c', pebbles: 16 },
      /**
       * Forks: the run splits into two ways and joins again. One way is short, straight and narrow with rocks and a
       * kicker (fast but risky), the other is wider and winding with gates (safe). A forested ridge between them hides
       * one from the other. at = where each fork starts (share of the run), length and ramp (how long the split takes) in
       * m, separation = how far each way moves off the middle (m), the two ways' half widths, the safe way's winding (m),
       * a rock in the risky way every riskyRockEvery m.
       */
      forks: { at: [0.27, 0.62], length: 190, ramp: 50, separation: 15, riskyHalfWidth: 4.5, safeHalfWidth: 7, safeWiggle: 6, riskyRockEvery: 16 },
      /** Only the part of the run this close to the skier is drawn (m). */
      drawAhead: 300,
      drawBehind: 60,
    },

    /** Speed physics. Speeds in m/s; 18 m/s is about 65 km/h. */
    physics: {
      gravity: 9.8,
      /** Snow friction (share of gravity) and air drag (per m/s squared); tucked the drag is multiplied by tuckDrag. */
      friction: 0.03,
      drag: 0.0032,
      tuckDrag: 0.6,
      /** Tucked the skis turn this much less. */
      tuckTurn: 0.6,
      /** Turning hard brakes: at 60°/s of turning the skier loses this share of the speed per second. */
      carveBrake: 0.12,
      /** The skier never stands still on the run (pushing with the poles), except after the finish. */
      minSpeed: 5,
      /** In the air the skis turn this much slower. */
      airTurn: 0.3,
      /** Jump: holding JUMP crouches (full after crouchSeconds); letting go pops up at jumpSpeed (60–100 % by crouch). */
      jumpSpeed: 4.2,
      crouchSeconds: 0.5,
      /** Landing keeps this share of the speed; flights longer than bigAirSeconds count as a big landing. */
      landKeep: 0.97,
      bigAirSeconds: 0.7,
      /** Hitting a tree or rock faster than crashSpeed is a crash: tumble for crashSeconds, then on at getUpSpeed. */
      crashSpeed: 8,
      crashSeconds: 1.5,
      getUpSpeed: 10,
      /** After getting up the skier passes through trees and rocks this long (no crash right after a crash). */
      ghostSeconds: 1,
      /** How wide the skier is for hitting things (m). */
      skierRadius: 0.45,
      /** Riding between a gate's flags adds this speed. */
      gateBoost: 3.5,
      /**
       * Slow-downs. Road: riding onto it keeps only `keep` of the speed, then it brakes by `brake` m/s² while on it,
       * never below minSpeed. Gravel: brakes by `brake` m/s² while on it, never below minSpeed. In the air neither
       * does anything, so jumping over them costs nothing.
       */
      road: { keep: 0.6, brake: 6, minSpeed: 6 },
      gravel: { brake: 9, minSpeed: 8 },
      /** After the finish line the skier brakes this hard (m/s²). */
      finishBrake: 6,
    },

    /** A start countdown of this many seconds (3, 2, 1, GO). */
    countdownSeconds: 3,
    /** Racers in a race (phones first, the computer fills the rest), and how far apart they start (m). */
    racers: 4,
    startSpacing: 3,
    /** After the last player crosses the line the results come this much later (s). */
    resultsDelay: 3,
    /**
     * Keeping everyone together (one shared camera): a racer more than catchUpFrom m behind the leading player gets an
     * extra push, full (catchUpPush m/s²) at catchUpFull m. Further back than respawnGap m (with one shared view
     * also: out of sight for respawnSeconds) the rescue helicopter drops it just behind the leader. Computer racers more than cpuLeadMax m ahead of the
     * leading player are held back a little (cpuHoldBack m/s² at most).
     */
    catchUpFrom: 15,
    catchUpFull: 60,
    catchUpPush: 3,
    respawnGap: 140,
    respawnBehind: 12,
    respawnSeconds: 3,
    cpuLeadMax: 30,
    cpuHoldBack: 2.5,
    /**
     * The rescue helicopter. It comes for a racer more than offRunMargin m outside the run for offRunSeconds
     * (stuck in the trees at the edge), and for one really far behind (respawnGap above). A crash into a tree or
     * rock on the run is NOT a rescue. A stuck racer is dropped in the middle of the nearest way `ahead` m further
     * on, at `speed` m/s, and passes through obstacles for ghostSeconds after landing.
     * The flight, in seconds: `arrive` (swoop in), `hook` (rope down, lift), `carry` (over to the drop point),
     * then the skier falls and skis on while the helicopter takes `leave` to fly off. The skier is out of the race
     * for arrive + hook + carry, plus the short fall.
     * hover = helicopter above the skier's feet (m), lift = how high the skier is carried (m), hookHeight = where
     * the hook holds the skier above their feet (m). approach = where it swoops in from (m: to the side, up, behind).
     */
    rescue: {
      offRunMargin: 1.5,
      offRunSeconds: 4,
      ahead: 6,
      speed: 10,
      ghostSeconds: 1.5,
      arrive: 0.5,
      hook: 0.4,
      carry: 1.0,
      leave: 0.7,
      hover: 4.0,
      lift: 1.6,
      hookHeight: 2.1,
      approach: { side: 8, up: 12, back: 20 },
      /**
       * The camera while the skier hangs on the hook: camBack m further back, moved towards the middle of the run
       * (camCentre 0..1, so it is not inside the trees at the edge), looking at a point camLookUp m above the
       * skier's feet; camFollow = how quickly it goes there and back.
       */
      camBack: 4,
      camCentre: 0.8,
      camLookUp: 2.6,
      camFollow: 6,
      /** The helicopter itself: size (1 = about 2 m long), colours, how fast the rotor spins (radians a second). */
      heli: { size: 1.5, colour: '#e03131', trim: '#ffffff', glass: '#22405f', rope: '#3a3a3a', hook: '#f2c94c', rotorSpin: 38 },
    },
    /** Racers bump each other apart (no crash) when closer than this (m). */
    bumpDistance: 0.9,
    /**
     * Computer racers per level: how far ahead they look (seconds of travel), how often they rethink (ms), how wobbly
     * their steering is, how likely they tuck on a straight, take the risky way at a fork, care about gates, jump
     * kickers, jump a road (`road`), and an extra push (m/s², + faster / − slower).
     */
    cpu: {
      easy: { look: 0.6, reactionMs: 260, wobble: 0.25, tuck: 0.25, risky: 0.2, gates: 0.1, jump: 0.3, road: 0.5, push: -0.8 },
      normal: { look: 0.9, reactionMs: 160, wobble: 0.12, tuck: 0.55, risky: 0.4, gates: 0.3, jump: 0.7, road: 0.8, push: 0 },
      pro: { look: 1.1, reactionMs: 90, wobble: 0.05, tuck: 0.85, risky: 0.7, gates: 0.4, jump: 1, road: 0.97, push: 0.5 },
    },
    /** Shirt and skin colours for computer racers (only colours no player wears are used). */
    cpuSkins: ['#f3c79a', '#dba571', '#ffe0c7', '#b67b4c'],

    /**
     * The trail behind each skier (host/ski/tracks.ts): how many points it keeps and how far apart (m) — together its
     * length; the groove of one ski (width m, see-through 0..1), how far apart the skis are, how much hard carving
     * widens the grooves (×), the bright/dark lips beside each groove (width, soft outer edge, strength, how far their
     * light is tipped towards the groove), the wide soft wake around both (width m, strength), and how high above the
     * snow it is drawn (m).
     */
    tracks: {
      samples: 260, spacing: 0.5, grooveWidth: 0.2, grooveAlpha: 0.85, skiApart: 0.38, carveWiden: 1.3,
      lipWidth: 0.07, lipFade: 0.16, lipAlpha: 0.9, lipTilt: 1.1, wakeWidth: 1.7, wakeAlpha: 0.3, lift: 0.035,
    },

    /**
     * Ski clothes: jacket in the player's colour, trousers = that colour mixed this much (0..1) towards trousersBase,
     * gloves, boots, helmet with goggles; poles this long (m, at the character's own 0.9 size) and this colour.
     */
    outfit: { trousersBase: '#1c2238', trousersShade: 0.62, gloves: '#2a2f3d', boots: '#39424f', poleLength: 0.42, poleColour: '#e8e8ee' },

    /**
     * The look (phase S3): which lighting preset is used (L on the Mac cycles them live) and the presets.
     * Warm sun against cool shadows: the sun lights the snow and rocks warmly, everything in shadow only gets the
     * sky light (hemiSky), which is a saturated blue. sunElevation = how high the sun stands (degrees), sunAzimuth =
     * where it comes from (0 = straight ahead down the mountain, 90 = from the right, 180 = from behind).
     * Colours: sky (top, horizon), fog/haze, snow, rocks, fir needles, trunks, far mountains.
     */
    look: {
      preset: 'sunset' as 'golden' | 'crisp' | 'sunset',
      edgeLines: false,
      presets: {
        golden: {
          label: 'A · Golden morning', skyTop: '#4f9be3', skyHorizon: '#cfe7f6', fog: '#c6ddef', fogNear: 120, fogFar: 520,
          sun: '#ffe3c2', sunIntensity: 4.2, sunElevation: 28, sunAzimuth: 60, hemiSky: '#4d8dff', hemiGround: '#dfe9ff', hemiIntensity: 1.7,
          exposure: 0.85, snow: '#fff6ea', rock: '#d4823f', foliage: '#2e6a47', trunk: '#6b4a32', mountain: '#8fa9c9', mountainSnow: '#f4f1ec',
        },
        crisp: {
          label: 'B · Crisp midday', skyTop: '#2f86e0', skyHorizon: '#dbefff', fog: '#d6e9fa', fogNear: 140, fogFar: 600,
          sun: '#fff1dc', sunIntensity: 2.4, sunElevation: 48, sunAzimuth: 35, hemiSky: '#6aa6ff', hemiGround: '#eef4ff', hemiIntensity: 2.4,
          exposure: 1.0, snow: '#ffffff', rock: '#c58a58', foliage: '#2f7550', trunk: '#6b4a32', mountain: '#7f9cc4', mountainSnow: '#ffffff',
        },
        sunset: {
          label: 'C · Late sun', skyTop: '#6f86d8', skyHorizon: '#ffcf9f', fog: '#f0c9b4', fogNear: 110, fogFar: 480,
          sun: '#ffc890', sunIntensity: 4.2, sunElevation: 14, sunAzimuth: 40, hemiSky: '#5578f0', hemiGround: '#e9d9f2', hemiIntensity: 1.95,
          exposure: 0.85, snow: '#fff2e6', rock: '#e0743c', foliage: '#2b5e48', trunk: '#5e3b2a', mountain: '#b9a8dc', mountainSnow: '#ffe9d8',
        },
      },
      /** Far mountains: how many, how far (m), how high (m). Big rocks (cliffs) on the valley walls: every cliffEvery m. */
      mountains: 30,
      mountainDistance: [600, 820],
      mountainHeight: [70, 170],
      cliffEvery: 18,
    },
    /** The phone buzzes on a carve at most this often (ms), when the skis turn faster than carveCueRate (°/s). */
    carveCueMs: 600,
    carveCueRate: 70,
    /** Mac keyboard: ← → reach full steering in this many seconds. */
    keySeconds: 0.25,
    /** A phone that sent nothing for this long (milliseconds) lets another phone take over the steering. */
    silentMs: 1000,
    /**
     * Chase camera: distance behind and height above the skier (more at speed: per m/s), how far ahead it looks,
     * how snappy it turns, how wide it sees (wider at speed), and how much it follows the skis vs the run (0..1).
     */
    camera: { back: 6, backPerSpeed: 0.08, height: 2.6, lookAhead: 10, follow: 4, fov: 60, fovPerSpeed: 0.5, followSkis: 0.5 },
    /**
     * Split screen: with 2+ players on phones every player gets their own view (2 = left/right halves,
     * 3 = three columns, 4 = four quarters). `on: false` goes back to one shared camera on the leader.
     * Views taller than wide (three columns) see this many degrees wider. `divider` = line between views (px).
     * `shadows: false` skips the sun's shadows in split screen if the Mac gets slow.
     */
    split: { on: true, narrowFovBoost: 14, divider: 4, shadows: true },
  },

  // Kayak (KAYAK.md). Phase K1: recognising real paddle strokes on the phone and judging whether two paddlers are in sync.
  kayak: {
    /**
     * Stroke recognition on the phone (controller/kayak/stroke.ts). The phone is the middle of the paddle shaft:
     * held sideways in both hands, screen towards the player. Angles in degrees, speeds in degrees per second,
     * times in milliseconds. "Dip" = how far an end of the shaft is below level; "twist" = the shaft's turn around
     * the vertical axis (reach forward, pull back).
     */
    stroke: {
      /** Before the practice strokes: the usual stroke is taken to be this long (twist) and this deep (dip). */
      defaultLengthDeg: 45,
      defaultDipDeg: 24,
      /** After Ready the first this many real strokes teach the phone the player's own stroke size. */
      practiceStrokes: 4,
      /** What is learned from them is kept within these limits. */
      ownLengthMinDeg: 22,
      ownLengthMaxDeg: 110,
      ownDipMinDeg: 12,
      ownDipMaxDeg: 60,
      /**
       * Catch: the blade counts as in the water once that end is this share of the player's usual dip below
       * level (kept between the two limits). Exit: when it comes back under `exitShare` of that.
       */
      catchShare: 0.4,
      catchMinDeg: 12,
      catchMaxDeg: 25,
      exitShare: 0.5,
      /**
       * Only big strokes count (user, 2026-11-13: "only with big strokes"). The end must go at least this deep
       * (degrees below level) and the blade stay in the water at least this long; anything smaller is ignored
       * completely (not even a splash).
       */
      bigDipDeg: 30,
      minStrokeMs: 200,
      /** A blade held in the water longer than this ends the stroke anyway. */
      maxStrokeMs: 2500,
      /** The reach forward is looked for this long before the catch too (people start pulling as the blade goes in). */
      reachLookbackMs: 160,
      /** A big dip pulled back less than this (twist, degrees) is a splash, not a stroke. */
      minLengthDeg: 30,
      /** Quality 100 = at least this share of the player's usual length and usual dip. Below `splashBelowQuality` = splash. */
      fullLengthShare: 0.8,
      fullDipShare: 0.7,
      splashBelowQuality: 30,
      /**
       * Power: the pull's speed (twist per second) for 0 % and 100 %, the push on the phone (metres per second
       * squared) for 0 % and 100 %, how much the push counts (0..1), and the curve (1 = straight).
       */
      minPullSpeed: 35,
      maxPullSpeed: 220,
      minAccel: 1.5,
      maxAccel: 11,
      accelWeight: 0.3,
      curveExponent: 1,
      /**
       * The roll angle comes from the gyroscope (quick) and is pulled towards what gravity says (steady) over this
       * long. Shorter when the phone has the combined orientation sensor (it stays right during quick moves).
       */
      gravityBlendMs: 350,
      gravityBlendFusedMs: 90,
      /**
       * The twist creeps back to the middle over this long (the gyroscope drifts). Measuring has no limit; the paddle
       * on the big screen shows at most `twistMaxDeg` (a cap here once hid the pull of hard strokes).
       */
      twistCentreMs: 4000,
      twistMaxDeg: 100,
      /** Lying flatter than this (share of "up" along the phone's short edge) the stroke side cannot be read. */
      minUpright: 0.3,
      /** Ready accepts at most this much tilt as the neutral position (more = "hold the paddle level"). */
      maxNeutralDeg: 25,
      /** 1 or -1: swaps left and right / forward and back, in case a phone reports its turning the other way round. */
      sideSign: 1,
      twistSign: 1,
      /** Log: how much motion before the catch is kept, and at most how many samples per stroke. */
      traceBeforeMs: 400,
      traceMaxSamples: 150,
      /** The phone sends the shaft's angles to the big screen this often (33 = 30 times a second). */
      paddleSendMs: 33,
      /** Clock sync with the server: how often the phone asks the time. */
      clockSyncIntervalMs: 3000,
      /** On Android, Ready also goes full screen and locks the page sideways; sideSure as in skiing. */
      lockLandscape: true,
      sideSure: 0.75,
    },
    /** Judging two paddlers' catches against each other (host/kayak/sync.ts). All in milliseconds. */
    sync: {
      /** Same side and catches at most this far apart (by the phones' own times) = in sync. */
      windowMs: 120,
      /** Catches further apart than this are not a pair at all (each counts alone). */
      pairWindowMs: 350,
      /**
       * How long the host waits for the partner's stroke before deciding "alone". A stroke is only sent when its
       * blade comes out of the water, so this covers a long pull plus the Wi-Fi delay.
       */
      syncWaitMs: 1600,
    },
    /**
     * The boat (host/kayak/boat.ts): simple 2D physics, metres and seconds. The front paddler's stroke (left side)
     * pushes the boat forward and turns it right, the back paddler's (right side) forward and left.
     */
    boat: {
      /** A full stroke (100 % length, 100 % power) adds this much speed (m/s) and turns the boat this much (degrees)… */
      strokeSpeed: 1.25,
      strokeTurnDeg: 13,
      /** …spread over this long (seconds), so the boat surges instead of jumping. */
      pushSeconds: 0.45,
      /** How a stroke's size is counted: length (percent of the player's usual) kept within these, and power 0 % still gives this share. */
      minLengthShare: 0.3,
      maxLengthShare: 1.3,
      powerFloor: 0.5,
      /** An in-sync pair: the two turns cancel out exactly and the boat gets this much extra speed (m/s) for full strokes. */
      syncBonusSpeed: 0.7,
      /** The water slows the boat: forwards gently, sideways strongly (per second). */
      drag: 0.55,
      sideDrag: 3.5,
      /** The boat is this big for bumping into things (a circle, metres). */
      radius: 0.75,
      /** Hitting a bank or a rock: how bouncy it is (0..1), the share of speed kept, and how much a bank straightens the boat (0..1). */
      bounce: 0.3,
      bumpKeepSpeed: 0.55,
      bankStraighten: 0.3,
      /** A bump counts again only after this long (seconds), so scraping along a bank is one bump. */
      bumpCooldown: 0.8,
    },
    /** The river (host/kayak/river.ts), made from the seed: the same river every time for the same seed. Metres. */
    river: {
      seed: 11,
      /** From the START line to the FINISH line. */
      length: 300,
      /** Calm water before the start line (the boat starts this far back) and after the finish. */
      startPad: 14,
      endPad: 45,
      /** Half of the river's width: between these, changing slowly. */
      halfWidthMin: 6,
      halfWidthMax: 8.5,
      /** Straight for this long after the start, then bends: each turns this many degrees over this many metres, with straights between. */
      firstStraight: 30,
      bendDegMin: 18,
      bendDegMax: 50,
      bendLengthMin: 24,
      bendLengthMax: 42,
      straightMin: 10,
      straightMax: 28,
      /** The river never points more than this far from its first direction (degrees). */
      maxDirDeg: 65,
      /** Rocks: none before `rocksFrom`, then about one every `rockEvery` metres, this big (radius), this far from the banks at least. */
      rocksFrom: 55,
      rockEvery: 34,
      rockRadiusMin: 0.7,
      rockRadiusMax: 1.25,
      rockBankGap: 1.6,
      /** Rocks keep at least this far (along the river) from a gate, so a gate is never blocked. */
      rockGateClear: 8,
      /** A rock within `rockGateNear` metres (along the river) of a gate sits at least `rockGateAside` metres to the side of the gate's middle. */
      rockGateNear: 24,
      rockGateAside: 3.6,
      /** The current carries the boat this fast between start and finish (m/s). */
      flowSpeed: 0.7,
      /**
       * Slalom gates (green: go through downstream between the two poles): the first at `gatesFrom`, then about
       * one every `gateEvery` metres; the poles are `gateGap` apart and at least `gateBankGap` from a bank; from one
       * gate to the next the gap moves sideways by at most `gateShift` metres. A missed gate costs `missSeconds`.
       */
      gatesFrom: 34,
      gateEvery: 38,
      gateGap: 3.6,
      gateBankGap: 1.2,
      gateShift: 5.5,
      missSeconds: 5,
      /**
       * Rapids: this many stretches, each this long. The current is `rapidFlowTimes` faster there and the boat is
       * shaken: turned by up to `rapidTurnDeg` degrees per second and pushed sideways by up to `rapidSide` m/s².
       */
      rapids: 2,
      rapidLength: 28,
      rapidFlowTimes: 2.8,
      rapidTurnDeg: 16,
      rapidSide: 1.6,
      /**
       * Eddy: the calm spot behind each rock, a circle of this radius whose middle is this far behind the rock's
       * edge. In it the current is gone (`eddyBackflow` > 1 = it even runs backwards in the middle), the boat is
       * slowed (extra drag per second) and turned (degrees per second).
       */
      eddyRadius: 2.3,
      eddyBehind: 1.7,
      eddyBackflow: 1.3,
      eddyDrag: 0.9,
      eddyTurnDeg: 30,
      /**
       * Forks (a course lists where): the river grows wider by `forkExtra` metres on each side and a rock island
       * (`islandHalf` = half its width, rounded tips `islandTip` metres long) splits it in two. The FAST way is
       * `fastWidth` metres wide, white water with a few small rocks (`fastRocks`, radius `fastRockRadius`); the
       * SAFE way is wide and calm, but its current is only `safeFlowTimes` of the usual.
       */
      forkExtra: 5,
      islandHalf: 3,
      islandTip: 9,
      fastWidth: 5.6,
      fastRocks: 2,
      fastRockRadius: 0.6,
      safeFlowTimes: 0.35,
    },
    /**
     * The kraken: when the boat passes one of the course's `krakens` marks, a "!" blinks on the water `ahead`
     * metres in front of the boat (up to `aside` metres to either side of its line) for `warnSeconds`; then a
     * tentacle comes up there in `riseSeconds`, stays `upSeconds` and sinks. It is `radius` thick and `height`
     * tall and sways by `sway` metres at its tip. A boat that hits it is thrown back at `knockSpeed` m/s and
     * spun by `spinDeg` degrees; no penalty seconds.
     */
    kraken: {
      ahead: 17,
      aside: 1.2,
      /** It never comes up closer than this to a gate (metres along the river). */
      gateClear: 8,
      warnSeconds: 2,
      riseSeconds: 0.45,
      upSeconds: 4,
      radius: 0.7,
      height: 5.6,
      sway: 0.9,
      knockSpeed: 3.2,
      spinDeg: 75,
      blinkPerSecond: 4,
      colour: '#8e3fa8',
      belly: '#f3a6c8',
      warnVolume: 0.9,
      splashVolume: 1,
      hitVolume: 1,
    },
    /**
     * The computer's boats to race against (up to 3). They start beside the player (`lanes` = metres to the
     * right of the middle, `backs` = metres behind the player's boat) and go when the player's first stroke
     * lands. Every `strokeEvery` seconds both paddlers stroke (`size` of a full stroke; `together` = how often the
     * pair is in sync and gets the bonus); when the boat points more than `steerDeg` off its line, only one
     * paddles, to turn it. They aim `lookAhead` metres ahead: through the gates, round rocks and the kraken, and
     * into the FAST or SAFE way (`fastShare` = how often FAST). A boat more than `leadRest` metres ahead of the
     * player eases off (`restTimes` slower strokes), one more than `behindRush` behind hurries (`rushTimes`).
     * Boats bump each other when their middles are closer than 2 × `radius`.
     */
    rivals: {
      names: ['Red', 'Green', 'Purple'],
      colours: ['#e03131', '#37b24d', '#7048e8'],
      lanes: [-4, 4, 0],
      backs: [0, 0, 6],
      levels: {
        easy: { strokeEvery: 1.6, size: 0.72, together: 0.5, fastShare: 0.2 },
        normal: { strokeEvery: 1.3, size: 0.85, together: 0.75, fastShare: 0.5 },
        pro: { strokeEvery: 1.05, size: 0.95, together: 0.95, fastShare: 0.85 },
      },
      steerDeg: 9,
      lookAhead: 8,
      leadRest: 28,
      restTimes: 1.5,
      behindRush: 28,
      rushTimes: 0.8,
      radius: 0.85,
      /** Drawn only this close to the player's boat (metres). */
      showWithin: 120,
    },
    /**
     * Monkeys round the river: `perBridge` hang under each rope bridge and go hand over hand along it
     * (`hangSpeed` m/s); `walkersPer100m` walk to and fro on the rock ledges (`walkSpeed` m/s, a stretch of
     * `walkStretch` metres). They are `size` times a 1 m monkey and are only drawn within `showWithin` metres.
     * Bananas: about every `throwEvery` seconds a monkey ahead of the boat, `throwNear`..`throwFar` metres away,
     * throws one. It flies `flySeconds` (arc `flyHeight` metres high) to where the boat will be, give or take
     * `aimError` metres; a boat within `hitRadius` of where it lands gets a banana over the screen for
     * `screenSeconds`. Each monkey throws once a run.
     */
    monkeys: {
      perBridge: 2,
      walkersPer100m: 3.2,
      size: 1.5,
      hangSpeed: 0.9,
      walkSpeed: 1.1,
      walkStretch: 14,
      showWithin: 95,
      throwEvery: 13,
      throwNear: 7,
      throwFar: 26,
      flySeconds: 1.25,
      flyHeight: 2.6,
      aimError: 1.1,
      hitRadius: 1.7,
      screenSeconds: 2,
      fur: '#8a5a3c',
      face: '#f2cfa5',
      banana: '#ffd43b',
      throwVolume: 0.7,
      hitVolume: 1,
    },
    /**
     * The courses (← → before the start picks one). `river` = what differs from the settings above; `forks`: at =
     * where the island starts (metres), length, fast = which side the FAST way is on (-1 left, 1 right);
     * waterfalls (side: -1 left wall, 1 right wall) and rope bridges at these metres; krakens: the kraken wakes
     * when the boat passes these metres (see `kraken` below); medals: the total time
     * (run + penalties) in seconds must be at most this.
     */
    courses: {
      short: {
        label: 'SHORT',
        river: {},
        forks: [] as { at: number; length: number; fast: number }[],
        waterfalls: [
          { s: 20, side: 1 },
          { s: 66, side: -1 },
          { s: 124, side: 1 },
          { s: 184, side: -1 },
          { s: 248, side: 1 },
        ],
        bridges: [44, 150, 276],
        krakens: [] as number[],
        goldSeconds: 95,
        silverSeconds: 115,
        bronzeSeconds: 140,
      },
      medium: {
        label: 'MEDIUM',
        river: { seed: 29, length: 560, gateEvery: 27, rockEvery: 23, rapids: 4 },
        forks: [
          { at: 150, length: 75, fast: 1 },
          { at: 385, length: 80, fast: -1 },
        ],
        waterfalls: [
          { s: 24, side: -1 },
          { s: 92, side: 1 },
          { s: 138, side: -1 },
          { s: 250, side: 1 },
          { s: 318, side: -1 },
          { s: 372, side: 1 },
          { s: 486, side: -1 },
          { s: 530, side: 1 },
        ],
        bridges: [60, 128, 270, 350, 500],
        krakens: [96, 276, 512],
        goldSeconds: 170,
        silverSeconds: 205,
        bronzeSeconds: 250,
      },
    },
    /** The river screen (host/kayak/Kayak.ts). */
    run: {
      /** Camera: this far behind and above the boat, looking this far ahead of it; how quickly it follows (per second). */
      cameraBack: 8.5,
      cameraHeight: 5,
      cameraAhead: 5,
      cameraFollow: 3,
      /** The camera turns with the boat only this much (0 = always looks down the river, 1 = always behind the boat). */
      cameraTurnShare: 0.55,
      /** "IN SYNC!" and the other flashes stay this long (milliseconds). */
      flashMs: 900,
    },
    /** Feeling the partner on the phone (K4): vibrations in milliseconds (a list = buzz, pause, buzz…). Android only. */
    feel: {
      /** The partner's blade went into the water: a short tick. */
      partner: [15],
      /** An in-sync pair. */
      sync: [50],
      /** A bump into a rock or a bank: rough. */
      bump: [90, 50, 90],
      /** The boost starting. */
      boost: [40, 30, 40, 30, 160],
      /** The phone's screen also flashes for this long (milliseconds), for phones that cannot vibrate. */
      flashMs: 180,
    },
    /** The sync meter and the boost (K5). */
    boost: {
      /** This many in-sync pairs in a row fill the meter. */
      pairsToFill: 6,
      /** An out-of-sync pair takes this many pairs' worth back. A stroke alone (steering) changes nothing. */
      apartCost: 2,
      /** The boost: this long (seconds), this much extra push forward (m/s every second). */
      seconds: 4,
      accel: 1.3,
      /** The camera's view widens by this many degrees during the boost. */
      fovAdd: 9,
    },
    /** The river's look (host/kayak/scenery.ts): colours, how fast the water's pattern drifts, how much stands on the banks. */
    look: {
      waterDeep: '#1f9fd0',
      waterShallow: '#5fd8e6',
      waterStreak: '#c9f4ff',
      foam: '#ffffff',
      /** The pattern on the water drifts downstream this fast (m/s); in the rapids the white water races this fast. */
      flowSpeed: 1.8,
      rapidFlowSpeed: 6,
      /**
       * Waves: the water really goes up and down (the boat rides them). Height of the biggest wave in metres on
       * calm water and what the rapids add; the boat's nose follows them `pitchTimes` stronger than real, and the
       * boat leans into a turn by `leanPerTurn` radians per radian-a-second of turning.
       */
      waveCalm: 0.05,
      waveRapids: 0.3,
      pitchTimes: 1.4,
      leanPerTurn: 0.12,
      /** What the water mirrors at a flat angle: the sky in the middle, the canyon walls near the banks. */
      skyTint: '#bfe6fb',
      wallTint: '#e9a876',
      /** The foamy V behind the boat is at full strength from this speed (m/s). */
      wakeFullSpeed: 3,
      /**
       * The canyon: sandstone walls in steps (two ledges) on both sides. They are about `wallHeight` metres
       * high, give or take `wallHeightVary`; `strata` are the colours of the rock's layers, `wet` the dark band
       * at the water.
       */
      wallHeight: 15,
      wallHeightVary: 3.5,
      strata: ['#c8683e', '#e2915a', '#f1b77c', '#d77c48', '#b9583a', '#f4cb95', '#cf7446'],
      wet: '#8f4a34',
      waterfallSpeed: 7,
      bridgeSag: 1.3,
      plank: '#a9794d',
      rope: '#6b4a2e',
      fir: '#3f9b55',
      trunk: '#8a6242',
      bush: '#5fb357',
      stone: '#a7b0ba',
      boulder: '#c98a62',
      reed: '#9bbf4a',
      /** How many of each: pines on the rim, on the upper and on the lower ledge; bushes; boulders at the foot; stones; reeds. */
      rimPines: 150,
      ledgePines: 70,
      lowPines: 60,
      bushes: 170,
      boulders: 70,
      stones: 140,
      reeds: 420,
    },
    /** Splashes, drips and the wake (host/kayak/effects.ts, Kayak.ts). */
    effects: {
      maxDrops: 260,
      maxRings: 90,
      /** A blade deeper than this (degrees of dip) is in the water: going in splashes, coming out drips. */
      bladeInDeg: 16,
      /** A full splash throws this many drops up at this speed (m/s); they fall with this gravity. */
      splashDrops: 12,
      splashSpeed: 2.4,
      gravity: 9,
      /** A lifted blade drips for this long (seconds). */
      dripSeconds: 0.5,
      /** In a boost the bow throws this many drops a second. */
      boostDropsPerSecond: 70,
    },
    /** The two characters in the boat (host/kayak/paddlers.ts). */
    paddler: {
      /** How much bigger than the minigolf character, and how high the seat is in the boat (metres). */
      scale: 1.55,
      seatY: 0.17,
      /** Legs forward under the deck, arms forward to the paddle and a little out (radians). */
      legsForward: -1.45,
      armsForward: 1.1,
      armsOut: 0.12,
      vest: '#ffd43b',
    },
    /** How loud the river run's sounds are (on top of each sound's own level in TUNING.audio.levels). */
    sounds: {
      stroke: 0.35,
      bump: 0.9,
      gate: 0.8,
      miss: 0.9,
      boost: 0.8,
      finish: 1,
    },
    /** The K1 test screen on the big screen (host/kayak/StrokeLab.ts). */
    lab: {
      /** How many seconds of strokes the timeline shows. */
      timelineSeconds: 8,
      /** The big verdict ("IN SYNC!") stays this long (milliseconds). */
      verdictMs: 1100,
      /** How quickly the paddle on the screen follows the phone (higher = snappier). */
      paddleFollow: 22,
      /** The water line under each paddle is this many degrees of dip below level. */
      waterDeg: 9,
      /** A stroke from the Mac keys (A D / J L): how long its blade is in the water, its dip, twist, length, power, quality. */
      keyStrokeMs: 380,
      keyDipDeg: 26,
      keyTwistDeg: 35,
      keyLength: 100,
      keyPower: 60,
      keyQuality: 90,
      /** The averages on the cards look at this many last pairs. */
      statsPairs: 20,
    },
  },

  // Swing Lab on the big screen: a shuttle drops to the hit line, the player swings when it gets there.
  badmintonLab: {
    /** Time from the shuttle appearing to reaching the hit line, and the pause before the next one (milliseconds). */
    fallMs: 1600,
    pauseMs: 1400,
    /** Within this many milliseconds of the right moment it is "Perfect", within the second "Good". */
    perfectMs: 70,
    goodMs: 160,
    /** Swings further than this from any shuttle are not judged (milliseconds). */
    judgeWindowMs: 700,
    /** The TV may show the picture a bit late; add its delay here so the timing feels fair (milliseconds). */
    displayLatencyMs: 0,
  },

} as const;
