import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Forest } from '../game/vegetation.ts';
import { TUNING } from '../../shared/tuning.ts';

// The little worlds on the cube's sides. Each is built flat (+y up, about 5 x 5 units) and the hub
// stands it on its side of the cube. Minigolf looks like our real course: tiny islands in a cute
// sea; the games that don't exist yet are cosy "coming soon" building sites.

export type FaceKit = { windmill: GLTF; flag: GLTF; forest: Forest };

type Vec = readonly [number, number, number];

/** Whether a game can be played: finished, a playable prototype, or not built yet. */
export type FaceStatus = 'ready' | 'prototype' | 'soon';

/** A way to play a game. `players` = how many phones it needs (the mode that matches the phones joined is shown as active). */
/** levels: the mode is against the computer, so its card row offers Easy / Normal / Pro. */
export type GameMode = { label: string; detail: string; players: readonly [number, number]; levels?: boolean };

export type FaceInfo = {
  id: string;
  title: string;
  description: string;
  status: FaceStatus;
  /** The game's own colour in the menu (its card, its dot, the glow on its side of the cube). */
  accent: string;
  icon: 'golf' | 'shuttle' | 'stone' | 'ski' | 'kayak' | 'mystery';
  minPlayers: number;
  maxPlayers: number;
  /** One line on how you play with the phone. */
  controls: string;
  modes: readonly GameMode[];
  /** The card offers a match length (Quick / Normal / Long); "{length}" in a mode's detail shows the chosen one. */
  matchLengths?: boolean;
  /** The card offers a course (3 random holes / all holes); "{course}" in a mode's detail shows the chosen one. */
  courses?: boolean;
  normal: Vec;
  forward: Vec;
};

const MYSTERY = {
  title: 'Mystery game',
  description: 'Something fun is being built on this side. Come back soon!',
  status: 'soon',
  accent: '#a597ff',
  icon: 'mystery',
  minPlayers: 0,
  maxPlayers: 0,
  controls: '',
  modes: [],
} as const;

/**
 * The games on the cube's six sides. normal: which way the side faces on the cube; forward: the
 * direction on that side that points towards the camera once the side has turned up.
 */
export const FACES: readonly FaceInfo[] = [
  {
    id: 'minigolf',
    title: 'Minigolf',
    description: 'Putt across tiny islands in the sea. Fewest strokes wins.',
    status: 'ready',
    accent: '#3ddc84',
    icon: 'golf',
    minPlayers: 1,
    maxPlayers: 4,
    controls: 'Swing like a putter',
    modes: [{ label: 'Course', detail: '{course} · take turns, lowest total wins', players: [1, 4] }],
    courses: true,
    normal: [0, 0, 1],
    forward: [0, -1, 0],
  },
  {
    id: 'badminton',
    title: 'Badminton',
    description: 'Rally on the beach. Swing when the shuttle reaches you.',
    status: 'prototype',
    accent: '#ff7a59',
    icon: 'shuttle',
    minPlayers: 1,
    maxPlayers: 4,
    controls: 'Swing like a racket',
    modes: [
      { label: 'Versus CPU', detail: 'One phone · {length}', players: [0, 1], levels: true },
      { label: '1 v 1', detail: 'Two phones · split screen · {length}', players: [2, 2] },
      { label: '2 v 2', detail: 'Three or four phones · CPU fills in · {length}', players: [3, 4], levels: true },
    ],
    matchLengths: true,
    normal: [1, 0, 0],
    forward: [0, 0, 1],
  },
  {
    id: 'curling',
    title: 'Curling',
    description: 'Slide stones across a frozen pond. Closest to the middle scores.',
    status: 'prototype',
    accent: '#5cc8ff',
    icon: 'stone',
    minPlayers: 1,
    maxPlayers: 4,
    controls: 'Swing like a putter to throw',
    modes: [{ label: 'Practice', detail: 'Any phone throws the next stone', players: [0, 4] }],
    normal: [0, 1, 0],
    forward: [0, 0, 1],
  },
  {
    id: 'ski',
    title: 'Skiing',
    description: 'Race down a snowy mountain. Dodge trees, ride the gates, jump the kickers.',
    status: 'prototype',
    accent: '#7fb4ff',
    icon: 'ski',
    minPlayers: 1,
    maxPlayers: 4,
    controls: 'Hold the phone sideways like a steering wheel',
    modes: [{ label: 'Race', detail: 'One to four phones · CPU fills to 4', players: [0, 4], levels: true }],
    normal: [-1, 0, 0],
    forward: [0, 0, 1],
  },
  {
    id: 'kayak',
    title: 'Kayak',
    description: 'Paddle a wild canyon river together. Race the other boats, dodge the kraken and the monkeys.',
    status: 'prototype',
    accent: '#ff9d3c',
    icon: 'kayak',
    minPlayers: 1,
    maxPlayers: 2,
    controls: 'Hold the phone like the middle of a paddle',
    modes: [{ label: 'River race', detail: 'Two phones paddle one boat · up to 3 computer boats', players: [0, 2], levels: true }],
    normal: [0, 0, -1],
    forward: [0, 1, 0],
  },
  { id: 'mystery-4', ...MYSTERY, normal: [0, -1, 0], forward: [0, 0, -1] },
];

/** Every frame the hub calls this on each side, so its little world can move (time in seconds). */
export type Tick = (time: number, dt: number) => void;

/** Builds a side's little world; animated worlds keep their per-frame update in `userData.tick`. */
export function buildFace(face: FaceInfo, kit: FaceKit, size: number): THREE.Group {
  if (face.id === 'minigolf') return minigolfWorld(kit, size);
  if (face.id === 'badminton') return badmintonWorld(kit, size);
  if (face.id === 'curling') return curlingWorld(size);
  if (face.id === 'ski') return skiWorld(size);
  if (face.id === 'kayak') return kayakWorld(size);
  return constructionWorld(FACES.indexOf(face), size);
}

/** The minigolf side: tiny islands in a cute sea, flags, a windmill and trees. */
function minigolfWorld(kit: FaceKit, size: number): THREE.Group {
  const g = new THREE.Group();
  const basin = new THREE.Mesh(new RoundedBoxGeometry(size - 0.5, 0.26, size - 0.5, 4, 0.12), mat('#1d6fb8', 0.6));
  basin.position.y = -0.16;
  basin.receiveShadow = true;
  g.add(basin);
  const sea = new Sea(size - 0.62);
  g.add(sea.mesh);
  const swaying: THREE.Object3D[] = [];
  let ball: { mesh: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3 } | null = null;
  const islands: [number, number, number][] = [
    [-1.0, 0.7, 1.25],
    [1.35, -1.1, 0.95],
    [1.25, 1.35, 0.7],
  ];
  islands.forEach(([x, z, r], i) => {
    const sand = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 16), mat('#e9cf93', 0.9));
    sand.scale.y = 0.22;
    sand.position.set(x, 0.08, z);
    const grass = new THREE.Mesh(new THREE.SphereGeometry(r * 0.86, 32, 16), mat('#7ccf4a', 0.9));
    grass.scale.y = 0.24;
    grass.position.set(x, 0.14, z);
    const lane = new THREE.Mesh(new THREE.CapsuleGeometry(r * 0.16, r * 0.8, 6, 16), mat('#9be84a', 0.8));
    lane.rotation.set(Math.PI / 2, 0, 0.6 + i);
    lane.scale.z = 0.25;
    lane.position.set(x, 0.33, z);
    const rim = new THREE.Mesh(new THREE.CapsuleGeometry(r * 0.22, r * 0.8, 6, 16), mat('#2f8a3a', 0.95));
    rim.rotation.copy(lane.rotation);
    rim.scale.z = 0.3;
    rim.position.set(x, 0.3, z);
    for (const m of [sand, grass, lane, rim]) {
      m.castShadow = m !== sand;
      m.receiveShadow = true;
      g.add(m);
    }
    // The lane runs along this direction (the capsule's long axis after its rotation).
    const along = new THREE.Vector3(-Math.sin(0.6 + i), 0, Math.cos(0.6 + i));
    const cup = new THREE.Vector3(x, 0.36, z).addScaledVector(along, r * 0.42);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.055, 16), mat('#16331f', 1));
    hole.rotation.x = -Math.PI / 2;
    hole.position.copy(cup).setY(0.385);
    g.add(hole);
    const flag = kit.flag.scene.clone(true);
    flag.scale.setScalar(0.35);
    flag.position.copy(cup).setY(0.33);
    flag.traverse((o) => (o.castShadow = true));
    g.add(flag);
    swaying.push(...plantRing(g, kit.forest, x, z, r, 5 + i * 2));
    if (i === 1) {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), mat('#ffffff', 0.3));
      mesh.castShadow = true;
      g.add(mesh);
      ball = { mesh, from: new THREE.Vector3(x, 0.43, z).addScaledVector(along, -r * 0.42), to: cup.clone().setY(0.43) };
    }
  });
  const windmill = kit.windmill.scene.clone(true);
  windmill.scale.setScalar(0.5);
  windmill.position.set(-1.0, 0.3, 0.7);
  windmill.rotation.y = 0.5;
  windmill.traverse((o) => (o.castShadow = true));
  g.add(windmill);
  const blades = windmill.getObjectByName('blades');

  // Things that spill over the edges: trees leaning out over three sides, and a waterfall pouring
  // off the front edge of the sea, down past the cube and away into space.
  swaying.push(
    overhang(g, kit.forest, 'Tree_4_A', -2.5, -2.5, 0.17),
    overhang(g, kit.forest, 'Tree_1_A', 2.6, 0.2, 0.15),
    overhang(g, kit.forest, 'Tree_2_A', -2.6, 1.7, 0.14),
  );
  const waterfall = new Waterfall(size);
  g.add(waterfall.root);

  const phases = swaying.map((_, k) => k * 1.7);
  const tick: Tick = (time, dt) => {
    sea.update(time);
    waterfall.update(time);
    if (blades) blades.rotation.z -= dt * 1.4;
    sway(swaying, time, phases);
    if (ball) {
      // A putt every few seconds: roll, slow down, drop into the cup, pop back on the tee.
      const t = (time % 4.5) / 3;
      const roll = 1 - (1 - Math.min(1, t)) ** 2;
      ball.mesh.position.lerpVectors(ball.from, ball.to, roll);
      ball.mesh.position.y -= t > 1 ? Math.min(0.12, (t - 1) * 0.6) : 0;
      ball.mesh.scale.setScalar(t > 1.35 ? 0.001 : 1);
    }
  };
  g.userData.tick = tick;
  return g;
}

/** A small sea with soft rolling waves (a bumpy sheet moved every frame, cheap at this size). */
class Sea {
  readonly mesh: THREE.Mesh;
  private readonly base: Float32Array;

  constructor(width: number) {
    const geometry = new THREE.PlaneGeometry(width, width, 36, 36);
    geometry.rotateX(-Math.PI / 2);
    this.base = (geometry.attributes.position.array as Float32Array).slice();
    this.mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ color: '#2fa6ec', roughness: 0.18, metalness: 0.05, emissive: '#0d4f8a', emissiveIntensity: 0.3 }),
    );
    this.mesh.position.y = 0.06;
    this.mesh.receiveShadow = true;
  }

  update(time: number): void {
    const position = this.mesh.geometry.attributes.position;
    const array = position.array as Float32Array;
    for (let k = 0; k < array.length; k += 3) {
      const x = this.base[k];
      const z = this.base[k + 2];
      array[k + 1] = Math.sin(x * 3.1 + time * 1.6) * 0.018 + Math.sin(z * 2.3 - time * 1.2) * 0.016 + Math.sin((x + z) * 5 + time * 2.4) * 0.006;
    }
    position.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}

/** A soft breeze: every plant leans a little, each at its own moment. */
function sway(plants: readonly THREE.Object3D[], time: number, phases: readonly number[]): void {
  plants.forEach((plant, k) => {
    const phase = phases[k] ?? k * 1.7;
    plant.rotation.z = Math.sin(time * 1.3 + phase) * 0.05;
    plant.rotation.x = Math.sin(time * 0.9 + phase * 1.3) * 0.03;
  });
}

/**
 * A tree standing on a grassy knoll at the very edge of a side, leaning out so its crown hangs over
 * the edge into space. Returns the tree, so it can sway.
 */
function overhang(g: THREE.Group, forest: Forest, name: string, x: number, z: number, scale: number): THREE.Mesh {
  const out = new THREE.Vector3(x, 0, z).normalize();
  const knoll = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 12), mat('#6fc244', 0.9));
  knoll.scale.y = 0.45;
  knoll.position.set(x, 0.12, z);
  knoll.castShadow = true;
  knoll.receiveShadow = true;
  g.add(knoll);
  const tree = new THREE.Mesh(forest.geometries.get(name)!, forest.material);
  tree.scale.setScalar(scale);
  tree.rotation.y = x * 3 + z;
  tree.castShadow = true;
  const pivot = new THREE.Group();
  pivot.position.set(x, 0.24, z);
  // Lean the top outwards: turn around the line along the edge.
  pivot.quaternion.setFromAxisAngle(new THREE.Vector3(out.z, 0, -out.x), TUNING.hub.overhangLean);
  pivot.add(tree);
  g.add(pivot);
  return tree;
}

/**
 * Water spilling over the front edge of the minigolf sea: a ribbon that runs over the rim, then arcs
 * out and down past the cube, streaming and fading into space. A little spray where it tips over.
 */
class Waterfall {
  readonly root = new THREE.Group();
  private readonly material: THREE.ShaderMaterial;
  private readonly spray: { sprite: THREE.Sprite; phase: number; x: number }[] = [];
  /** Where the water tips over the rim (distance from the side's middle). */
  private readonly lip: number;

  constructor(size: number) {
    const width = TUNING.hub.waterfallWidth;
    const centre = TUNING.hub.waterfallX;
    const lip = size / 2 - 0.25;
    const segments = 48;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let k = 0; k <= segments; k++) {
      const v = k / segments;
      // The first bit runs flat over the rim, then it falls in a curve that clears the cube's rounded edge.
      let y: number;
      let z: number;
      if (v < 0.08) {
        z = lip - 0.5 + (v / 0.08) * 0.5;
        y = 0.075 + (v / 0.08) * 0.05;
      } else {
        const u = (v - 0.08) / 0.92;
        z = lip + 1.8 * u + 0.6 * u * u;
        y = 0.125 - 1.1 * u - 6.2 * u * u;
      }
      const spread = width * (1 + Math.max(0, v - 0.08) * 1.2); // it fans out a little as it falls
      positions.push(centre - spread / 2, y, z, centre + spread / 2, y, z);
      uvs.push(0, v, 1, v);
      if (k < segments) {
        const a = k * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { time: { value: 0 }, brightness: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform float time; uniform float brightness; varying vec2 vUv;
        float hash(float n){ return fract(sin(n) * 43758.5453); }
        void main(){
          // Streaks that run down the fall, faster lower down; white foam at the lip.
          float lane = floor(vUv.x * 14.0);
          float speed = 0.9 + hash(lane) * 0.6;
          float streak = fract(vUv.y * 5.0 - time * speed + hash(lane + 3.0));
          float bright = smoothstep(0.55, 1.0, streak) * 0.6;
          float foam = smoothstep(0.14, 0.06, vUv.y) * step(0.06, vUv.y);
          vec3 water = mix(vec3(0.33, 0.72, 0.98), vec3(1.0), clamp(bright + foam, 0.0, 1.0));
          float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
          float fade = 1.0 - smoothstep(0.35, 0.9, vUv.y);
          gl_FragColor = vec4(water * brightness, (0.5 + bright * 0.35) * edge * fade);
        }`,
    });
    const sheet = new THREE.Mesh(geometry, this.material);
    sheet.renderOrder = 3;
    this.root.add(sheet);
    const puff = new THREE.SpriteMaterial({ map: dustPuffTexture(), color: '#e8f6ff', transparent: true, depthWrite: false, opacity: 0 });
    for (let k = 0; k < 6; k++) {
      const sprite = new THREE.Sprite(puff.clone());
      this.root.add(sprite);
      this.spray.push({ sprite, phase: k / 6, x: centre + (k / 5 - 0.5) * width });
    }
    this.lip = lip;
  }

  update(time: number): void {
    this.material.uniforms.time.value = time;
    for (const s of this.spray) {
      const life = (time * 0.6 + s.phase) % 1;
      s.sprite.position.set(s.x, 0.15 - life * 0.6, this.lip + 0.15 + life * 0.25);
      s.sprite.scale.setScalar(0.35 + life * 0.5);
      s.sprite.material.opacity = Math.sin(life * Math.PI) * 0.5;
    }
  }
}

/** A few trees and bushes around an island's edge (returned, so they can sway in the wind). */
function plantRing(g: THREE.Group, forest: Forest, x: number, z: number, r: number, count: number): THREE.Mesh[] {
  const plants: THREE.Mesh[] = [];
  const names = ['Tree_1_A', 'Tree_3_A', 'Tree_4_A', 'Bush_1_B', 'Bush_2_A', 'Tree_2_A'];
  for (let k = 0; k < count; k++) {
    const a = (k / count) * Math.PI * 2 + 0.4;
    const name = names[k % names.length];
    const m = new THREE.Mesh(forest.geometries.get(name)!, forest.material);
    m.scale.setScalar(name.startsWith('Tree') ? 0.11 : 0.12);
    m.position.set(x + Math.cos(a) * r * 0.7, 0.28, z + Math.sin(a) * r * 0.7);
    m.rotation.y = a * 3;
    m.castShadow = true;
    // A pivot at the plant's foot, so swaying bends it from the ground.
    const pivot = new THREE.Group();
    pivot.position.copy(m.position);
    m.position.set(0, 0, 0);
    pivot.add(m);
    g.add(pivot);
    plants.push(m);
  }
  return plants;
}

/** "Coming soon": a cosy building site with cones, crates, scaffolding, soft fog and a glowing "?". */
function constructionWorld(seed: number, size: number): THREE.Group {
  const g = new THREE.Group();
  const ground = new THREE.Mesh(new RoundedBoxGeometry(size - 0.6, 0.2, size - 0.6, 4, 0.1), mat('#e2c58f', 0.95));
  ground.receiveShadow = true;
  g.add(ground);
  const random = seededRandom(seed);
  for (let k = 0; k < 6; k++) {
    const cone = new THREE.Group();
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.45, 16), mat('#ff8a2a', 0.6));
    body.position.y = 0.32;
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.125, 0.08, 16), mat('#ffffff', 0.5));
    stripe.position.y = 0.32;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.05, 0.38), mat('#ff8a2a', 0.6));
    foot.position.y = 0.12;
    cone.add(body, stripe, foot);
    const a = (k / 6) * Math.PI * 2 + seed;
    cone.position.set(Math.cos(a) * 1.9, 0, Math.sin(a) * 1.9);
    cone.traverse((o) => (o.castShadow = true));
    g.add(cone);
  }
  for (let k = 0; k < 4; k++) {
    const s = 0.35 + random() * 0.3;
    const crate = new THREE.Mesh(new RoundedBoxGeometry(s, s, s, 2, 0.04), mat('#b9783f', 0.85));
    crate.position.set(-1.5 + random() * 0.8, 0.1 + s / 2, 1.0 + random() * 0.6);
    crate.rotation.y = random() * 2;
    crate.castShadow = true;
    g.add(crate);
  }
  // Scaffolding: a little tower of yellow poles and wooden planks.
  const pole = mat('#f2c230', 0.6);
  for (const [px, pz] of [[0.9, -1.4], [1.7, -1.4], [0.9, -0.6], [1.7, -0.6]]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.6, 8), pole);
    p.position.set(px, 0.9, pz);
    p.castShadow = true;
    g.add(p);
  }
  for (const y of [0.5, 1.1, 1.65]) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.05, 0.95), mat('#c98e52', 0.85));
    plank.position.set(1.3, y, -1.0);
    plank.castShadow = true;
    g.add(plank);
  }
  const question = new THREE.Sprite(new THREE.SpriteMaterial({ map: textTexture('?', '#ffe36b'), transparent: true, depthWrite: false }));
  question.scale.setScalar(1.6);
  question.position.set(0, 1.25, 0);
  question.name = 'glow';
  g.add(question);
  // Building dust: soft sandy wisps that rise from the ground, swell and fade, one after another.
  const dustTexture = dustPuffTexture();
  const wisps: { sprite: THREE.Sprite; x: number; z: number; phase: number; size: number }[] = [];
  for (let k = 0; k < 12; k++) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustTexture, color: '#f3dfb8', transparent: true, depthWrite: false, opacity: 0 }));
    const x = -1.9 + random() * 3.8;
    const z = -1.9 + random() * 3.8;
    g.add(sprite);
    wisps.push({ sprite, x, z, phase: random(), size: 0.7 + random() * 0.6 });
  }
  const tick: Tick = (time) => {
    // The "?" floats and breathes.
    question.position.y = 1.25 + Math.sin(time * 1.6 + seed) * 0.12;
    question.scale.setScalar(1.6 + Math.sin(time * 2.2 + seed) * 0.06);
    for (const w of wisps) {
      const life = (time / 5 + w.phase) % 1; // each wisp lives 5 s
      w.sprite.position.set(w.x + Math.sin(time * 0.4 + w.phase * 9) * 0.15 + life * 0.3, 0.2 + life * 0.7, w.z);
      w.sprite.scale.setScalar(w.size * (0.5 + life * 0.8));
      w.sprite.material.opacity = Math.sin(life * Math.PI) * 0.45;
    }
  };
  g.userData.tick = tick;
  return g;
}

/** The next game, hinted: a badminton court with a net, and a big shuttlecock under a tarp. */
function badmintonWorld(kit: FaceKit, size: number): THREE.Group {
  const g = new THREE.Group();
  // Two trees at the back corners lean out over the edge.
  const swaying = [
    overhang(g, kit.forest, 'Tree_1_A', -2.55, -2.55, 0.17),
    overhang(g, kit.forest, 'Tree_3_A', 2.55, -2.5, 0.15),
  ];
  const court = new THREE.Mesh(
    new RoundedBoxGeometry(size - 0.6, 0.2, size - 0.6, 4, 0.1),
    new THREE.MeshStandardMaterial({ map: courtTexture(), roughness: 0.8 }),
  );
  court.receiveShadow = true;
  g.add(court);
  for (const z of [-1.9, 1.9]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 10), mat('#ffffff', 0.4));
    post.position.set(0, 0.65, z);
    post.castShadow = true;
    g.add(post);
  }
  const net = new THREE.Mesh(
    new THREE.PlaneGeometry(3.8, 0.5),
    new THREE.MeshStandardMaterial({ map: netTexture(), transparent: true, side: THREE.DoubleSide, roughness: 1 }),
  );
  net.rotation.y = Math.PI / 2;
  net.position.set(0, 0.95, 0);
  g.add(net);
  // A rally that never ends: the shuttle loops over the net from one side to the other.
  const shuttle = new THREE.Group();
  const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.24, 16, 1, true), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, side: THREE.DoubleSide }));
  skirt.position.y = 0.1;
  const cork = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), new THREE.MeshStandardMaterial({ color: '#ff5b3a', emissive: '#ff3a1a', emissiveIntensity: 0.8 }));
  cork.position.y = -0.04;
  shuttle.add(skirt, cork);
  shuttle.traverse((o) => (o.castShadow = true));
  g.add(shuttle);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.25, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.105;
  g.add(shadow);
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const next = new THREE.Vector3();
  const phases = [0, 2.1];
  const shot = (t: number, k: number, out: THREE.Vector3): THREE.Vector3 => {
    // Shot k goes from one baseline to the other, a little left or right each time.
    const dir = k % 2 === 0 ? 1 : -1;
    from.set(-1.7 * dir, 0.5, Math.sin(k * 2.1) * 1.1);
    to.set(1.7 * dir, 0.45, Math.sin((k + 1) * 2.1) * 1.1);
    return out.lerpVectors(from, to, t).setY(THREE.MathUtils.lerp(from.y, to.y, t) + Math.sin(t * Math.PI) * 1.5);
  };
  const flight = 1.5;
  const tick: Tick = (time) => {
    const k = Math.floor(time / flight);
    const t = (time % flight) / flight;
    shot(t, k, shuttle.position);
    shot(Math.min(1, t + 0.02), k, next);
    // Cork first, along the flight.
    shuttle.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), next.sub(shuttle.position).normalize());
    shadow.position.set(shuttle.position.x, 0.105, shuttle.position.z);
    sway(swaying, time, phases);
  };
  g.userData.tick = tick;
  return g;
}

/**
 * The skiing side: a snowy peak in the middle of the side, so it looks whole from every direction. Three runs wind
 * down from the summit with tiny skiers carving their tracks; a chairlift and a gondola carry people back up; firs,
 * orange rock faces in the evening sun, lift huts and a little chalet round the foot of the mountain.
 */
function skiWorld(size: number): THREE.Group {
  const g = new THREE.Group();
  const half = size / 2 - 0.4;
  const reach = half * 0.94; // the mountain's foot, from the middle
  const base = new THREE.Mesh(new RoundedBoxGeometry(size - 0.6, 0.2, size - 0.6, 4, 0.1), mat('#fff2e6', 0.95));
  base.receiveShadow = true;
  g.add(base);
  const random = seededRandom(21);

  /** Height of the ground: a pointed peak in the middle with ridges and gullies, flat snow round its foot. */
  const height = (x: number, z: number): number => {
    const r = Math.hypot(x, z);
    const a = Math.atan2(z, x);
    const ridge = 1 + 0.16 * Math.sin(a * 3 + 0.5) + 0.08 * Math.sin(a * 7 + 1.3);
    const t = Math.min(1, Math.max(0, 1 - r / (reach * ridge)));
    const crags = 0.5 * t * (1 - t) * Math.sin(x * 5.1 + 0.7) * Math.sin(z * 4.3 + 0.2);
    return 0.1 + 2.0 * t ** 1.12 + Math.max(-0.05, crags) * 0.6;
  };
  const on = (x: number, z: number, lift = 0): THREE.Vector3 => new THREE.Vector3(x, height(x, z) + lift, z);

  // The runs: from just under the summit down to the foot, each winding in S-bends round its own side.
  const runs = [0.5, 2.6, 4.6].map((angle, k) => (s: number): THREE.Vector3 => {
    const r = THREE.MathUtils.lerp(0.14, reach * 1.02, s);
    const a = angle + 0.5 * Math.sin(s * Math.PI * 2.3 + k * 1.7) * (0.35 + 0.65 * s) + s * 0.35;
    return on(Math.cos(a) * r, Math.sin(a) * r);
  });
  // The lifts go straight up between the runs: [angle, how high the cable hangs].
  const liftLine = (angle: number) => (s: number): THREE.Vector3 => {
    const r = THREE.MathUtils.lerp(reach * 1.05, 0.34, s);
    return on(Math.cos(angle) * r, Math.sin(angle) * r);
  };
  const chairLine = liftLine(1.55);
  const gondolaLine = liftLine(3.65);
  const taken: THREE.Vector3[] = [];
  for (const line of [...runs, chairLine, gondolaLine]) for (let i = 0; i <= 40; i++) taken.push(line(i / 40));
  const clear = (x: number, z: number, gap: number): boolean => taken.every((p) => Math.hypot(p.x - x, p.z - z) > gap);

  // The mountain: flat faces; steep ones are orange rock (not where a run goes), the rest snow.
  const plane = new THREE.PlaneGeometry(half * 2, half * 2, 34, 34).rotateX(-Math.PI / 2).toNonIndexed();
  const position = plane.getAttribute('position');
  for (let i = 0; i < position.count; i++) position.setY(i, height(position.getX(i), position.getZ(i)));
  plane.computeVertexNormals();
  const normal = plane.getAttribute('normal');
  const colours = new Float32Array(position.count * 3);
  const palette = [new THREE.Color('#fff4ea'), new THREE.Color('#e07a3c'), new THREE.Color('#b85a30'), new THREE.Color('#f1ead9')];
  for (let i = 0; i < position.count; i += 3) {
    const x = (position.getX(i) + position.getX(i + 1) + position.getX(i + 2)) / 3;
    const z = (position.getZ(i) + position.getZ(i + 1) + position.getZ(i + 2)) / 3;
    const steep = normal.getY(i) < 0.6 && position.getY(i) > 0.35 && clear(x, z, 0.2);
    const colour = steep ? palette[random() < 0.5 ? 1 : 2] : palette[random() < 0.85 ? 0 : 3];
    for (let k = 0; k < 3; k++) colours.set([colour.r, colour.g, colour.b], (i + k) * 3);
  }
  plane.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const mountain = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 }));
  mountain.castShadow = mountain.receiveShadow = true;
  g.add(mountain);

  // Snowy firs on the lower slopes and round the foot (three tiers each), away from the runs and lifts.
  const needles = mat('#2b5e48', 0.85);
  const white = mat('#ffffff', 0.9);
  const wood = mat('#6b4a32', 0.9);
  for (let k = 0; k < 70; k++) {
    const a = random() * Math.PI * 2;
    const r = reach * (0.42 + random() * 0.72);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (Math.abs(x) > half - 0.2 || Math.abs(z) > half - 0.2 || !clear(x, z, 0.24)) continue;
    const tree = new THREE.Group();
    const h = 0.3 + random() * 0.24;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.1, 6), wood);
    trunk.position.y = 0.04;
    tree.add(trunk);
    for (let tier = 0; tier < 3; tier++) {
      const radius = 0.16 * (1 - tier * 0.25);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(radius, h * 0.5, 7), needles);
      cone.position.y = 0.08 + h * (0.25 + tier * 0.27);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.62, h * 0.28, 7), white);
      cap.position.y = cone.position.y + h * 0.13;
      tree.add(cone, cap);
    }
    tree.position.copy(on(x, z, -0.03));
    tree.rotation.y = random() * 6.28;
    tree.traverse((o) => (o.castShadow = true));
    g.add(tree);
  }

  // A flag on the summit.
  const summit = new THREE.Group();
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.3, 5), mat('#f4f4f4', 0.5));
  mast.position.y = 0.15;
  const pennant = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.09), new THREE.MeshStandardMaterial({ color: '#e5484d', side: THREE.DoubleSide }));
  pennant.position.set(0.07, 0.25, 0);
  summit.add(mast, pennant);
  summit.position.copy(on(0, 0, -0.02));
  g.add(summit);

  /** A little hut with a snowy roof (lift stations, the chalet). */
  const hut = (at: THREE.Vector3, turn: number, w: number, h: number, colour: string, window = false): void => {
    const house = new THREE.Group();
    const walls = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * 0.8), mat(colour, 0.85));
    walls.position.y = h / 2;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.82, h * 0.6, 4), white);
    roof.position.y = h + h * 0.28;
    roof.rotation.y = Math.PI / 4;
    roof.scale.z = 0.85;
    house.add(walls, roof);
    if (window) {
      const glow = new THREE.MeshStandardMaterial({ color: '#ffd27a', emissive: '#ffb347', emissiveIntensity: 1.6 });
      for (const side of [-1, 1]) {
        const pane = new THREE.Mesh(new THREE.BoxGeometry(w * 0.2, h * 0.3, 0.01), glow);
        pane.position.set(side * w * 0.22, h * 0.55, w * 0.405);
        house.add(pane);
      }
    }
    house.position.copy(at);
    house.rotation.y = turn;
    house.traverse((o) => (o.castShadow = true));
    g.add(house);
  };
  const chaletAngle = 5.6;
  hut(on(Math.cos(chaletAngle) * reach * 1.02, Math.sin(chaletAngle) * reach * 1.02, -0.02), -chaletAngle + Math.PI / 2, 0.34, 0.2, '#8a5a3a', true);

  // The runs' tracks and their skiers.
  const trackMaterial = new THREE.MeshBasicMaterial({
    color: '#6d8fe6', transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const movers: { figure: THREE.Group; line: (s: number) => THREE.Vector3; period: number; offset: number }[] = [];
  runs.forEach((line, k) => {
    const points: number[] = [];
    const index: number[] = [];
    const steps = 80;
    for (let i = 0; i <= steps; i++) {
      const p = line(i / steps);
      const q = i < steps ? line((i + 1) / steps) : line((i - 1) / steps);
      const along = (i < steps ? q.clone().sub(p) : p.clone().sub(q)).setY(0).normalize();
      for (const o of [-0.045, -0.02, 0.02, 0.045]) {
        const x = p.x + along.z * o;
        const z = p.z - along.x * o;
        points.push(x, height(x, z) + 0.014, z);
      }
      if (i < steps) for (const j of [0, 2]) index.push(i * 4 + j, i * 4 + j + 1, i * 4 + j + 4, i * 4 + j + 1, i * 4 + j + 5, i * 4 + j + 4);
    }
    const ribbon = new THREE.BufferGeometry();
    ribbon.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    ribbon.setIndex(index);
    g.add(new THREE.Mesh(ribbon, trackMaterial));

    for (let n = 0; n < 2; n++) {
      const figure = new THREE.Group();
      const lean = new THREE.Group();
      const jacket = mat(['#e5484d', '#00a6ed', '#ffb400', '#3ec300', '#9b5cff', '#ff7ac6'][k * 2 + n], 0.7);
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.06, 4, 8), jacket);
      body.position.y = 0.11;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), mat('#f3c79a', 0.7));
      head.position.y = 0.21;
      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8, 0, Math.PI * 2, 0, 1.5), jacket);
      helmet.position.y = 0.215;
      lean.add(body, head, helmet);
      for (const side of [-1, 1]) {
        const ski = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.008, 0.2), mat('#2b3a55', 0.5));
        ski.position.set(side * 0.03, 0.012, 0);
        lean.add(ski);
      }
      lean.rotation.x = 0.25; // crouched forwards
      figure.add(lean);
      figure.traverse((o) => (o.castShadow = true));
      g.add(figure);
      movers.push({ figure, line, period: 6.5 + k * 0.8, offset: n * 0.5 + k * 0.17 });
    }
  });

  /**
   * A lift from the foot to near the summit: stations, pylons, two cables, and cars that ride up on one cable and
   * down on the other. Returns the per-frame update.
   */
  const lift = (line: (s: number) => THREE.Vector3, hang: number, pylons: number, cars: number, period: number, colour: string, car: (rider: boolean) => THREE.Group): Tick => {
    const steel = mat('#8b97a8', 0.5);
    const from = line(0);
    const to = line(1);
    const turn = Math.atan2(to.x - from.x, to.z - from.z);
    const tops: THREE.Vector3[] = [];
    for (let i = 0; i <= pylons + 1; i++) {
      const foot = line(i / (pylons + 1));
      tops.push(foot.clone().setY(foot.y + hang));
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, hang, 6), steel);
      post.position.copy(foot).setY(foot.y + hang / 2);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.014, 0.014), steel);
      arm.position.copy(tops[i]);
      arm.rotation.y = turn;
      post.castShadow = true;
      g.add(post, arm);
    }
    hut(from.clone().setY(from.y - 0.02), turn, 0.24, 0.16, colour);
    hut(to.clone().setY(to.y - 0.04), turn, 0.2, 0.13, colour);
    // Across the line (to the right when going up): the up cable is on the right, the down cable on the left.
    const across = new THREE.Vector3(Math.cos(turn), 0, -Math.sin(turn)).multiplyScalar(0.07);
    for (const side of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3(tops.map((p) => p.clone().addScaledVector(across, side)), false, 'catmullrom', 0);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.005, 4), mat('#3a4250', 0.4)));
    }
    const along = (s: number): THREE.Vector3 => {
      const f = Math.min(0.9999, Math.max(0, s)) * (tops.length - 1);
      const i = Math.floor(f);
      return tops[i].clone().lerp(tops[i + 1], f - i);
    };
    const riding = Array.from({ length: cars }, (_, i) => ({ group: car(i % 3 !== 2), phase: i / cars }));
    for (const r of riding) {
      r.group.rotation.y = turn;
      r.group.traverse((o) => (o.castShadow = true));
      g.add(r.group);
    }
    return (time) => {
      for (const r of riding) {
        const u = (time / period + r.phase) % 1;
        const up = u < 0.5;
        r.group.position.copy(along(up ? u * 2 : (1 - u) * 2)).addScaledVector(across, up ? 1 : -1);
        r.group.rotation.y = up ? turn : turn + Math.PI;
        r.group.userData.rider.visible = up && r.group.userData.hasRider;
        r.group.rotation.z = Math.sin(time * 2 + r.phase * 20) * 0.06; // a gentle swing
      }
    };
  };

  const chair = (rider: boolean): THREE.Group => {
    const c = new THREE.Group();
    const steel = mat('#3a4250', 0.4);
    const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.11, 4), steel);
    hanger.position.y = -0.055;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.012, 0.04), mat('#2f6fde', 0.6));
    seat.position.y = -0.115;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.01), mat('#2f6fde', 0.6));
    back.position.set(0, -0.09, -0.02);
    const person = new THREE.Group();
    for (const [x, colour] of [[-0.028, '#ffb400'], [0.028, '#ff7ac6']] as const) {
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.02, 3, 6), mat(colour, 0.7));
      body.position.set(x, -0.085, 0.005);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), mat('#f3c79a', 0.7));
      head.position.set(x, -0.045, 0.005);
      person.add(body, head);
    }
    c.add(hanger, seat, back, person);
    c.userData.rider = person;
    c.userData.hasRider = rider;
    return c;
  };
  const cabin = (): THREE.Group => {
    const c = new THREE.Group();
    const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 4), mat('#3a4250', 0.4));
    hanger.position.y = -0.035;
    const body = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.1, 0.09, 2, 0.02), mat('#e5484d', 0.5));
    body.position.y = -0.12;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.114, 0.04, 0.094), new THREE.MeshStandardMaterial({ color: '#bfe6ff', roughness: 0.15, metalness: 0.3 }));
    glass.position.y = -0.105;
    c.add(hanger, body, glass);
    c.userData.rider = new THREE.Group(); // (people are inside)
    c.userData.hasRider = false;
    return c;
  };
  const chairlift = lift(chairLine, 0.26, 3, 7, 16, '#2f6fde', chair);
  const gondola = lift(gondolaLine, 0.38, 2, 3, 20, '#e5484d', cabin);

  const tick: Tick = (time, dt) => {
    chairlift(time, dt);
    gondola(time, dt);
    for (const m of movers) {
      const lap = (time / m.period + m.offset) % 1;
      const s = Math.min(1, lap / 0.9); // down the run, then a short stop at the foot
      const here = m.line(s);
      const ahead = m.line(Math.min(1, s + 0.02));
      m.figure.position.copy(here);
      const dx = ahead.x - here.x;
      const dz = ahead.z - here.z;
      if (s < 1) {
        m.figure.rotation.y = Math.atan2(dx, dz);
        // Lean into the bend: by how much the direction changes just ahead.
        const next = m.line(Math.min(1, s + 0.04));
        const bend = Math.atan2(next.x - ahead.x, next.z - ahead.z) - m.figure.rotation.y;
        m.figure.rotation.z = THREE.MathUtils.clamp(-Math.atan2(Math.sin(bend), Math.cos(bend)) * 2.5, -0.5, 0.5);
      }
      // (Drawn bigger than life, so they can be seen from the lobby's distance; they pop in and out at the ends.)
      m.figure.scale.setScalar(1.5 * (lap > 0.96 ? Math.max(0.001, (1 - lap) / 0.04) : Math.min(1, lap / 0.03 + 0.001)));
    }
  };
  g.userData.tick = tick;
  return g;
}

/** The curling side: a snowy island with a frozen pond; a stone slides into the house again and again. */
/**
 * The kayak side: a little sandstone canyon with a river winding through it, a waterfall, a rope bridge, a
 * kayak paddling down again and again, and the kraken's tentacle waving from the water.
 */
function kayakWorld(size: number): THREE.Group {
  const g = new THREE.Group();
  const ground = new THREE.Mesh(new RoundedBoxGeometry(size - 0.6, 0.2, size - 0.6, 4, 0.1), mat('#e9b27a', 0.95));
  ground.receiveShadow = true;
  g.add(ground);
  const random = seededRandom(19);
  const reach = size / 2 - 0.55;
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.5, 0, -reach),
    new THREE.Vector3(0.7, 0, -reach * 0.55),
    new THREE.Vector3(-0.6, 0, -reach * 0.05),
    new THREE.Vector3(0.6, 0, reach * 0.45),
    new THREE.Vector3(-0.2, 0, reach),
  ]);
  // The river: a ribbon along the path, with a paler strip of foam down the middle.
  const ribbon = (half: number, y: number, colour: string, roughness: number): void => {
    const positions: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i <= 60; i++) {
      const p = path.getPoint(i / 60);
      const tangent = path.getTangent(i / 60);
      positions.push(p.x - tangent.z * half, y, p.z + tangent.x * half, p.x + tangent.z * half, y, p.z - tangent.x * half);
      if (i > 0) indices.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: colour, roughness, side: THREE.DoubleSide }));
    mesh.receiveShadow = true;
    g.add(mesh);
  };
  ribbon(0.52, 0.103, '#f1dcab', 0.9);
  ribbon(0.42, 0.108, '#2fa8dc', 0.2);
  ribbon(0.07, 0.111, '#bfeeff', 0.3);
  // Canyon walls: striped sandstone blocks along both banks.
  const layers = ['#c8683e', '#e2915a', '#f1b77c', '#d77c48'];
  for (let i = 0; i < 26; i++) {
    const t = (i + 0.5) / 26;
    const p = path.getPoint(t);
    const tangent = path.getTangent(t);
    const side = i % 2 === 0 ? 1 : -1;
    const out = 1.0 + random() * 0.55;
    const x = p.x + tangent.z * out * side;
    const z = p.z - tangent.x * out * side;
    if (Math.abs(x) > reach || Math.abs(z) > reach) continue;
    const w = 0.5 + random() * 0.35;
    const steps = 2 + Math.floor(random() * 3);
    for (let k = 0; k < steps; k++) {
      const block = new THREE.Mesh(new RoundedBoxGeometry(w * (1 - k * 0.14), 0.24, w * (1 - k * 0.14), 2, 0.05), mat(layers[(i + k) % layers.length], 0.95));
      block.position.set(x, 0.2 + k * 0.23, z);
      block.rotation.y = random() * 3;
      block.castShadow = true;
      block.receiveShadow = true;
      g.add(block);
    }
    if (random() < 0.45) {
      const pine = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.42, 8), mat('#3f9b55', 0.8));
      pine.position.set(x, 0.3 + steps * 0.23, z);
      pine.castShadow = true;
      g.add(pine);
    }
  }
  // A waterfall down a tall rock in a corner.
  const cliff = new THREE.Mesh(new RoundedBoxGeometry(0.9, 1.5, 0.8, 3, 0.08), mat('#d77c48', 0.95));
  cliff.position.set(reach - 0.45, 0.85, -reach + 0.5);
  cliff.castShadow = true;
  const fall = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 1.45), new THREE.MeshStandardMaterial({ color: '#d6f4ff', roughness: 0.2, transparent: true, opacity: 0.9 }));
  fall.position.set(reach - 0.45, 0.86, -reach + 0.92);
  g.add(cliff, fall);
  // A rope bridge over the river.
  const over = path.getPoint(0.62);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.04, 0.2), mat('#a9794d', 0.9));
  bridge.position.set(over.x, 0.95, over.z);
  bridge.castShadow = true;
  g.add(bridge);
  for (const end of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), mat('#6b4a2e', 0.9));
    post.position.set(over.x + end * 1.12, 0.55, over.z);
    g.add(post);
  }
  // The kayak with its two paddlers, and the kraken's tentacle.
  const kayak = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), mat('#ff8a1f', 0.5));
  hull.scale.set(0.085, 0.06, 0.34);
  kayak.add(hull);
  const blades: THREE.Mesh[] = [];
  [-0.1, 0.1].forEach((z, k) => {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), mat(k === 0 ? '#ffd43b' : '#4dabf7', 0.7));
    body.position.set(0, 0.07, z);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), mat('#f3c79a', 0.8));
    head.position.set(0, 0.15, z);
    const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.015, 0.035), mat('#2b3a4a', 0.6));
    paddle.position.set(0, 0.1, z - 0.04);
    blades.push(paddle);
    kayak.add(body, head, paddle);
  });
  kayak.traverse((o) => (o.castShadow = true));
  g.add(kayak);
  const tentacle = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.6, 10), mat('#8e3fa8', 0.5));
  const lair = path.getPoint(0.36);
  tentacle.position.set(lair.x + 0.12, 0.3, lair.z);
  tentacle.castShadow = true;
  g.add(tentacle);
  const tick: Tick = (time) => {
    const t = (time / 9) % 1;
    const p = path.getPoint(t);
    const tangent = path.getTangent(t);
    kayak.position.set(p.x - 0.12 * tangent.z, 0.15 + Math.sin(time * 5) * 0.012, p.z + 0.12 * tangent.x);
    kayak.rotation.y = Math.atan2(tangent.x, tangent.z);
    blades.forEach((blade, k) => (blade.rotation.z = Math.sin(time * 7 + k * 0.4) * 0.5));
    tentacle.rotation.z = Math.sin(time * 2.1) * 0.35;
    tentacle.rotation.x = Math.cos(time * 1.6) * 0.25;
    tentacle.position.y = 0.3 + Math.sin(time * 0.9) * 0.12;
    fall.material.opacity = 0.8 + Math.sin(time * 9) * 0.1;
  };
  g.userData.tick = tick;
  return g;
}

function curlingWorld(size: number): THREE.Group {
  const g = new THREE.Group();
  const snow = new THREE.Mesh(new RoundedBoxGeometry(size - 0.6, 0.2, size - 0.6, 4, 0.1), mat('#f4f8fc', 0.95));
  snow.receiveShadow = true;
  g.add(snow);
  const pond = new THREE.Mesh(new THREE.CircleGeometry(1.75, 48), new THREE.MeshStandardMaterial({ color: '#cdeaff', roughness: 0.15 }));
  pond.rotation.x = -Math.PI / 2;
  pond.scale.set(0.8, 1.15, 1);
  pond.position.y = 0.102;
  pond.receiveShadow = true;
  g.add(pond);
  const ring = (inner: number, outer: number, colour: string): void => {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 40), mat(colour, 0.4));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, 0.104, -1.1);
    g.add(mesh);
  };
  ring(0.32, 0.48, '#3d7fd9');
  ring(0.05, 0.16, '#e04848');
  // Little snowy pine trees round the pond.
  const random = seededRandom(7);
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2 + 0.3;
    const tree = new THREE.Group();
    const h = 0.5 + random() * 0.35;
    const pine = new THREE.Mesh(new THREE.ConeGeometry(0.22, h, 12), mat('#2f7a52', 0.8));
    pine.position.y = 0.1 + h / 2 + 0.08;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.12, h * 0.35, 12), mat('#ffffff', 0.9));
    cap.position.y = 0.1 + h * 0.85 + 0.08;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.12, 8), mat('#8a5a3a', 0.9));
    trunk.position.y = 0.16;
    tree.add(trunk, pine, cap);
    tree.position.set(Math.cos(a) * 2.05, 0, Math.sin(a) * 2.05);
    tree.traverse((o) => (o.castShadow = true));
    g.add(tree);
  }
  // A stone in each team colour waits by the house; the red one slides in from the near end, curling a little.
  const stone = (colour: string): THREE.Group => {
    const s = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.08, 20), mat('#8a9099', 0.55));
    body.position.y = 0.14;
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.12), mat(colour, 0.35));
    handle.position.y = 0.2;
    s.add(body, handle);
    s.traverse((o) => (o.castShadow = true));
    g.add(s);
    return s;
  };
  stone('#f5c518').position.set(0.32, 0, -1.25);
  const slider = stone('#e84a4a');
  const tick: Tick = (time) => {
    const t = Math.min(1, (time % 5) / 3.5);
    const glide = 1 - (1 - t) ** 2;
    slider.position.set(Math.sin(glide * Math.PI * 0.5) * 0.25 - 0.1, 0, THREE.MathUtils.lerp(1.6, -1.05, glide));
    slider.rotation.y = glide * 2.5;
    slider.scale.setScalar(time % 5 > 4.6 ? 0.001 : 1);
  };
  g.userData.tick = tick;
  return g;
}

// ---------- Helpers ----------

/** A soft, lumpy cloud of dust (a few overlapping round blurs), white so a material colour can tint it. */
function dustPuffTexture(): THREE.Texture {
  return canvasTexture(128, 128, (c) => {
    const random = seededRandom(5);
    for (let k = 0; k < 7; k++) {
      const x = 40 + random() * 48;
      const y = 44 + random() * 40;
      const r = 22 + random() * 22;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.55)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    }
  });
}

function mat(color: string, roughness: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness });
}

export function canvasTexture(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function textTexture(text: string, colour: string): THREE.Texture {
  return canvasTexture(512, 256, (c) => {
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '900 220px ui-rounded, system-ui, sans-serif';
    c.shadowColor = colour;
    c.shadowBlur = 30;
    c.lineWidth = 14;
    c.strokeStyle = 'rgba(30,40,70,0.55)';
    c.strokeText(text, 256, 135);
    c.fillStyle = colour;
    c.fillText(text, 256, 135);
  });
}

function courtTexture(): THREE.Texture {
  return canvasTexture(512, 512, (c) => {
    c.fillStyle = '#3fae6a';
    c.fillRect(0, 0, 512, 512);
    c.strokeStyle = '#ffffff';
    c.lineWidth = 8;
    c.strokeRect(60, 40, 392, 432);
    c.beginPath();
    c.moveTo(256, 40);
    c.lineTo(256, 472);
    c.moveTo(60, 256);
    c.lineTo(452, 256);
    c.stroke();
  });
}

function netTexture(): THREE.Texture {
  return canvasTexture(256, 64, (c) => {
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2;
    for (let x = 0; x <= 256; x += 10) {
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, 64);
      c.stroke();
    }
    for (let y = 0; y <= 64; y += 10) {
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(256, y);
      c.stroke();
    }
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 256, 6);
  });
}

export function seededRandom(seed: number): () => number {
  let a = seed * 1000 + 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
