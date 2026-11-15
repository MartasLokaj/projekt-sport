import * as THREE from 'three';
import { TUNING } from '../../shared/tuning.ts';
import { rightOf, type River } from './river.ts';

// Kayak: the look of the river (KAYAK.md, phase K9).
// - The water: one shader on a fine grid. It really goes up and down in waves (small on calm water, big in the
//   rapids; `waveHeight` gives the same height to the game, so the boat rides them), it mirrors the sky, glitters,
//   carries light streaks downstream, foams along the banks and in the rapids, and shows the boat's foamy V wake.
// - The canyon: sandstone walls in steps on both sides (striped rock layers), waterfalls running down them, rope
//   bridges across, pines and bushes on the ledges and the rim, boulders, stones and reeds at the water.
// All built in code and cheap: a handful of draw calls.

/** A repeatable random number generator (the same scenery every time). */
function seeded(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

/** A smooth wobble between -1 and 1 along s; p picks which one. */
function wob(s: number, p: number): number {
  return Math.sin(s * 0.31 + p) * 0.5 + Math.sin(s * 0.83 + p * 1.7) * 0.3 + Math.sin(s * 1.9 + p * 2.9) * 0.2;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// ---------- Water ----------

/** The waves' shape; the same sums are in WAVE_GLSL below. Keep the two alike. */
function waveShape(s: number, d: number, time: number): number {
  return (
    0.55 * Math.sin(0.9 * s - 1.1 * time + 0.5 * d) +
    0.3 * Math.sin(1.7 * s + 0.8 * time - 0.9 * d + 1) +
    0.15 * Math.sin(2.3 * s - 2.3 * time + 1.4 * d + 4)
  );
}

/** How high the water is at a spot on the river (s along it, d to the right of the middle) at this time. */
export function waveHeight(river: River, s: number, d: number, time: number): number {
  const look = TUNING.kayak.look;
  const edge = 1 - smoothstep(0.88, 1, river.shoreAt(s, d));
  return waveShape(s, d, time) * (look.waveCalm + look.waveRapids * river.rapidAt(s, d)) * edge;
}

const WAVE_GLSL = `
  uniform float time; uniform float calmAmp; uniform float rapidAmp;
  // x = height, y = slope along the river, z = slope across it (before the size is applied).
  vec3 wave(float s, float d) {
    float a = 0.9 * s - 1.1 * time + 0.5 * d;
    float b = 1.7 * s + 0.8 * time - 0.9 * d + 1.0;
    float c = 2.3 * s - 2.3 * time + 1.4 * d + 4.0;
    return vec3(
      0.55 * sin(a) + 0.3 * sin(b) + 0.15 * sin(c),
      0.495 * cos(a) + 0.51 * cos(b) + 0.345 * cos(c),
      0.275 * cos(a) - 0.27 * cos(b) + 0.21 * cos(c));
  }
  // How close to a shore: 0 = open water .. 1 = at a bank or at an island's edge (isle = its middle and half width).
  float shore(float across, float side, vec2 isle) {
    float a = abs(across);
    if (isle.y > 0.05) a = max(a, 1.0 - max(0.0, abs(side - isle.x) - isle.y) / 7.0);
    return a;
  }
  float waveSize(float a, float rapid) {
    return (calmAmp + rapidAmp * rapid) * (1.0 - smoothstep(0.88, 1.0, a));
  }`;

export type Water = {
  mesh: THREE.Mesh;
  /** Every frame: the time, and where the boat is, which way it points (unit vector) and how fast it goes. */
  update: (time: number, boat: { x: number; z: number; fx: number; fz: number; speed: number }) => void;
};

/** The water: a fine grid along the river that reaches a little under the sandy edge. */
export function makeWater(river: River): Water {
  const look = TUNING.kayak.look;
  const ACROSS = 28;
  const STEP = 0.5;
  const positions: number[] = [];
  const sides: number[] = [];
  const across: number[] = [];
  const along: number[] = [];
  const rapid: number[] = [];
  const dirs: number[] = [];
  const isles: number[] = [];
  const indices: number[] = [];
  const lastS = river.points[river.points.length - 1].s;
  let row = 0;
  for (let s = river.firstS; s <= lastS + 1e-6; s += STEP, row++) {
    const p = river.at(s);
    const r = rightOf(p.dir);
    const reach = p.half + 1;
    const island = river.islandAt(s);
    for (let j = 0; j <= ACROSS; j++) {
      const d = reach * ((j / ACROSS) * 2 - 1);
      positions.push(p.x + r.x * d, 0, p.z + r.z * d);
      sides.push(d);
      across.push(d / p.half);
      along.push(s);
      rapid.push(river.rapidAt(s, d));
      dirs.push(Math.sin(p.dir), -Math.cos(p.dir));
      isles.push(island?.c ?? 0, island?.w ?? 0);
    }
    if (row === 0) continue;
    for (let j = 0; j < ACROSS; j++) {
      const a = (row - 1) * (ACROSS + 1) + j;
      const b = row * (ACROSS + 1) + j;
      indices.push(a, a + 1, b, a + 1, b + 1, b); // counter-clockwise seen from above
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('side', new THREE.Float32BufferAttribute(sides, 1));
  geometry.setAttribute('across', new THREE.Float32BufferAttribute(across, 1));
  geometry.setAttribute('along', new THREE.Float32BufferAttribute(along, 1));
  geometry.setAttribute('rapid', new THREE.Float32BufferAttribute(rapid, 1));
  geometry.setAttribute('flowDir', new THREE.Float32BufferAttribute(dirs, 2));
  geometry.setAttribute('isle', new THREE.Float32BufferAttribute(isles, 2));
  geometry.setIndex(indices);

  const material = new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        time: { value: 0 },
        calmAmp: { value: look.waveCalm },
        rapidAmp: { value: look.waveRapids },
        deep: { value: new THREE.Color(look.waterDeep) },
        shallow: { value: new THREE.Color(look.waterShallow) },
        streak: { value: new THREE.Color(look.waterStreak) },
        foam: { value: new THREE.Color(look.foam) },
        skyTint: { value: new THREE.Color(look.skyTint) },
        wallTint: { value: new THREE.Color(look.wallTint) },
        flow: { value: look.flowSpeed },
        rapidFlow: { value: look.rapidFlowSpeed },
        sunDir: { value: new THREE.Vector3(60, 90, 40).normalize() },
        boat: { value: new THREE.Vector4(0, 0, 0, -1) },
        boatSpeed: { value: 0 },
      },
    ]),
    vertexShader: `
      attribute float side; attribute float across; attribute float along; attribute float rapid; attribute vec2 flowDir; attribute vec2 isle;
      varying float vSide; varying float vAcross; varying float vAlong; varying float vRapid; varying vec2 vDir; varying vec3 vWorld; varying vec2 vIsle;
      ${WAVE_GLSL}
      #include <fog_pars_vertex>
      void main() {
        vSide = side; vAcross = across; vAlong = along; vRapid = rapid; vDir = flowDir; vIsle = isle;
        vec3 p = position;
        p.y += wave(along, side).x * waveSize(shore(across, side, isle), rapid);
        vWorld = p;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform vec3 deep; uniform vec3 shallow; uniform vec3 streak; uniform vec3 foam; uniform vec3 skyTint; uniform vec3 wallTint;
      uniform float flow; uniform float rapidFlow; uniform vec3 sunDir; uniform vec4 boat; uniform float boatSpeed;
      varying float vSide; varying float vAcross; varying float vAlong; varying float vRapid; varying vec2 vDir; varying vec3 vWorld; varying vec2 vIsle;
      ${WAVE_GLSL}
      #include <fog_pars_fragment>
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        float a = shore(vAcross, vSide, vIsle);
        float size = waveSize(a, vRapid);
        vec3 w = wave(vAlong, vSide);
        // Everything drifts downstream, almost as fast by the banks as in the middle.
        float drift = vAlong - time * flow * (1.0 - 0.1 * a * a);

        // Which way the surface faces here: the big waves plus small ripples riding on them.
        vec2 f = normalize(vDir);
        vec2 r = vec2(-f.y, f.x);
        vec2 rp = vec2(vSide * 1.9, drift * 1.6);
        vec2 fine = (vec2(noise(rp), noise(rp + 31.7)) - 0.5) * (0.2 + 0.45 * vRapid);
        vec2 big = (w.y * f + w.z * r) * size;
        vec2 g = big + fine.x * f + fine.y * r;
        vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
        vec3 view = normalize(cameraPosition - vWorld);

        // The same colour right across; only a narrow strip by each bank is clear and pale.
        vec3 colour = mix(deep, shallow, smoothstep(0.8, 1.0, a));
        // Light and shade on the waves: slopes facing the sun are brighter, crests lighter than troughs.
        vec3 steep = normalize(vec3(-big.x * 3.0, 1.0, -big.y * 3.0));
        colour *= 1.0 + 0.7 * (dot(steep, sunDir) - sunDir.y) + clamp(w.x * size * 1.1, -0.18, 0.22);
        // Long light streaks along the current.
        float lines = noise(vec2(vSide * 1.5, drift * 0.2)) * 0.6 + noise(vec2(vSide * 3.1 + 7.0, drift * 0.42)) * 0.4;
        colour = mix(colour, streak, smoothstep(0.62, 0.8, lines) * 0.2);
        // The water mirrors the sky (and the rock walls near the banks), most where we look along it.
        float mirror = pow(1.0 - max(dot(n, view), 0.0), 3.0);
        colour = mix(colour, mix(skyTint, wallTint, smoothstep(0.45, 1.0, a) * 0.6), mirror * 0.3);
        // Glitter: little flashes of light on the ripples ahead.
        vec3 glint = normalize(vec3(view.x * -0.6, 0.75, view.z * -0.9));
        float flash = pow(max(dot(n, normalize(glint + view)), 0.0), 140.0);
        colour += vec3(1.0, 0.98, 0.92) * flash * 0.8;
        float ripple = noise(vec2(vSide * 2.6 + time * 0.25, drift * 2.4));
        colour += vec3(0.04, 0.06, 0.06) * smoothstep(0.66, 0.9, ripple);

        // Lacy foam where the water meets the bank.
        float edge = a + 0.07 * noise(vec2(vAlong * 0.7 - time * 0.4, vSide * 0.5));
        float lace = 0.55 + 0.45 * noise(vec2(vSide * 4.0, drift * 1.4));
        colour = mix(colour, foam, smoothstep(0.88, 0.99, edge) * lace * 0.9);
        // Rapids: white water that churns and races past, whitest on the crests.
        vec2 q = vec2(vSide * 0.9, (vAlong - time * rapidFlow) * 0.34);
        float churn = noise(q) * 0.55 + noise(q * 2.3 + 3.1) * 0.3 + noise(q * 5.1 + 1.7) * 0.15 + w.x * 0.14;
        colour = mix(colour, foam, vRapid * (0.16 + 0.76 * smoothstep(0.42, 0.64, churn)));

        // The boat's wake: a foamy V from the bow and churned water behind the stern.
        vec2 rel = vWorld.xz - boat.xy;
        float behind = -dot(rel, boat.zw);
        float beside = abs(dot(rel, vec2(-boat.w, boat.z)));
        if (behind > -2.6 && behind < 18.0) {
          float from = behind + 2.4;
          float arm = smoothstep(0.14 + from * 0.035, 0.0, abs(beside - (0.22 + from * 0.3)));
          arm *= smoothstep(18.0, 1.0, behind) * smoothstep(-2.6, -2.1, behind);
          float trail = smoothstep(0.4 + behind * 0.035, 0.0, beside) * smoothstep(11.0, 2.4, behind) * smoothstep(1.9, 2.5, behind);
          float broken = 0.4 + 0.6 * noise(vWorld.xz * 2.6 + vec2(0.0, time * 0.6));
          colour = mix(colour, foam, clamp((arm * 0.75 + trail * 0.6) * broken * boatSpeed, 0.0, 1.0));
        }

        gl_FragColor = vec4(colour, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  return {
    mesh: new THREE.Mesh(geometry, material),
    update: (time, boat) => {
      material.uniforms.time.value = time;
      material.uniforms.boat.value.set(boat.x, boat.z, boat.fx, boat.fz);
      material.uniforms.boatSpeed.value = Math.max(0, Math.min(1, boat.speed / look.wakeFullSpeed));
    },
  };
}

// ---------- Canyon ----------

type Spot = { x: number; y: number; z: number; o: number };

/** The walls are sampled every GRID metres along the river; ROWS steps from the sand up to the plateau. */
const GRID = 2;
const ROWS = 7;
/** Rock layers are painted over this many metres of height. */
const STRATA_SPAN = 26;

/** The cross-section of one wall at s: from the sandy edge up over two ledges to the rim and the plateau. */
function wallProfile(river: River, s: number, side: 1 | -1): Spot[] {
  const look = TUNING.kayak.look;
  const p = river.at(s);
  const r = rightOf(p.dir);
  const ph = side * 11.3;
  const top = look.wallHeight + look.wallHeightVary * wob(s * 0.22, ph + 5);
  const ledge = 9 + 0.9 * wob(s * 0.5, ph + 6);
  // [metres out from the waterline, height]
  const steps: [number, number][] = [
    [2.2, 0.22],
    [2.9 + 0.3 * wob(s, ph + 1), 2.5 + 0.5 * wob(s * 0.7, ph + 2)],
    [4.9 + 0.4 * wob(s * 0.8, ph + 3), 3.1 + 0.4 * wob(s * 0.6, ph + 2)],
    [5.8 + 0.4 * wob(s * 1.1, ph + 4), ledge - 0.7],
    [8.8 + 0.5 * wob(s * 0.9, ph + 7), ledge],
    [10 + 0.6 * wob(s * 1.2, ph + 8), top],
    [48, top + 1.5],
  ];
  // On the inside of a bend the wall cannot stand far out (it would fold over itself): it gets steeper instead.
  const curve = (river.at(s + 2).dir - river.at(s - 2).dir) / 4;
  const limit = side * curve > 1e-4 ? Math.max(2.3, 0.8 / Math.abs(curve) - p.half) : Infinity;
  return steps.map(([o, y]) => {
    const out = o > limit ? limit + (o - limit) * 0.03 : o;
    const d = side * (p.half + out);
    return { x: p.x + r.x * d, y, z: p.z + r.z * d, o: out };
  });
}

/** The rock's layers as a tall striped picture (bottom of the picture = the water). */
function strataTexture(): THREE.CanvasTexture {
  const look = TUNING.kayak.look;
  const random = seeded(77);
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 512;
  const c = canvas.getContext('2d')!;
  let last = -1;
  for (let y = 0; y < canvas.height; ) {
    const thick = 8 + Math.floor(random() * 34);
    let pick = Math.floor(random() * look.strata.length);
    if (pick === last) pick = (pick + 1) % look.strata.length;
    last = pick;
    c.fillStyle = look.strata[pick];
    c.fillRect(0, y, canvas.width, thick);
    if (random() < 0.45) {
      c.fillStyle = 'rgba(90, 40, 20, 0.28)';
      c.fillRect(0, y, canvas.width, 2);
    }
    y += thick;
  }
  // Speckles, so a layer is not one flat colour.
  for (let i = 0; i < 500; i++) {
    c.fillStyle = random() < 0.5 ? 'rgba(255, 240, 210, 0.14)' : 'rgba(80, 35, 20, 0.12)';
    c.fillRect(random() * canvas.width, random() * canvas.height, 3 + random() * 7, 1 + random() * 2);
  }
  // The wet, dark foot of the wall (the canvas's bottom is height 0).
  const foot = Math.round((0.7 / STRATA_SPAN) * canvas.height);
  c.fillStyle = look.wet;
  c.globalAlpha = 0.75;
  c.fillRect(0, canvas.height - foot, canvas.width, foot);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
}

export type Canyon = {
  group: THREE.Group;
  update: (time: number) => void;
  /** A spot on a wall: side -1 left / 1 right, s metres along the river, between step `row` and the next (t = 0..1); width = how wide that step is there. */
  onWall: (side: number, s: number, row: number, t: number) => { x: number; y: number; z: number; width: number };
  /** The rope bridges: deck(t) = a point on the planks from one end (0) to the other (1); length in metres. */
  bridges: { deck: (t: number) => THREE.Vector3; length: number }[];
};

/** The canyon round the river: walls, waterfalls, bridges, greenery, stones, reeds and the foam round each rock. */
export function makeCanyon(river: River): Canyon {
  const look = TUNING.kayak.look;
  const group = new THREE.Group();
  const random = seeded(23);
  const dummy = new THREE.Object3D();
  const lastS = river.points[river.points.length - 1].s;
  const columns = Math.floor((lastS - river.firstS) / GRID) + 1;
  const plan = TUNING.kayak.courses[river.course];
  /** The counts in the tuning are for the short course: a longer one gets more, as thickly. */
  const many = (count: number): number => Math.round((count * (lastS - river.firstS)) / 371);
  const flat = (colour: string): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color: colour, roughness: 1, flatShading: true });

  // The walls. grid[side][column][row].
  const grid = new Map<number, Spot[][]>();
  const rock = new THREE.MeshStandardMaterial({ map: strataTexture(), roughness: 1, flatShading: true });
  for (const side of [1, -1] as const) {
    const wall: Spot[][] = [];
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i < columns; i++) {
      const s = river.firstS + i * GRID;
      const profile = wallProfile(river, s, side);
      wall.push(profile);
      profile.forEach((spot, j) => {
        positions.push(spot.x, spot.y, spot.z);
        uvs.push(s / 7 + j * 0.37, (spot.y + 0.5 * wob(s * 0.4, j)) / STRATA_SPAN);
      });
      if (i === 0) continue;
      for (let j = 0; j < ROWS - 1; j++) {
        const a = (i - 1) * ROWS + j;
        const b = i * ROWS + j;
        // The side that faces the river and the sky is the one that is drawn.
        if (side > 0) indices.push(a, a + 1, b, a + 1, b + 1, b);
        else indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    group.add(new THREE.Mesh(geometry, rock));
    grid.set(side, wall);
  }

  /** A spot on a wall: at s, between row and the next one (t = 0..1). Also how wide that step is there. */
  const onWall = (side: number, s: number, row: number, t: number): Spot & { width: number } => {
    const wall = grid.get(side)!;
    const at = Math.max(0, Math.min(columns - 1.001, (s - river.firstS) / GRID));
    const i = Math.floor(at);
    const u = at - i;
    const mix = (a: Spot, b: Spot, k: number): Spot => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, o: a.o + (b.o - a.o) * k });
    const inner = mix(wall[i][row], wall[i + 1][row], u);
    const outer = mix(wall[i][row + 1], wall[i + 1][row + 1], u);
    return { ...mix(inner, outer, t), width: outer.o - inner.o };
  };
  const span = lastS - river.firstS;
  const anySide = (): 1 | -1 => (random() < 0.5 ? -1 : 1);

  // Pines: on the rim, on the upper ledge, and small ones on the lower ledge. Each crown on a trunk.
  const trunk = new THREE.CylinderGeometry(0.2, 0.3, 1.5, 6);
  trunk.translate(0, 0.7, 0);
  const crown = new THREE.ConeGeometry(1.4, 3.2, 7);
  crown.translate(0, 2.8, 0);
  const crownTop = new THREE.ConeGeometry(1, 2.4, 7);
  crownTop.translate(0, 4.4, 0);
  const rimPines = many(look.rimPines);
  const ledgePines = many(look.ledgePines);
  const pines = rimPines + ledgePines + many(look.lowPines);
  const crowns = new THREE.InstancedMesh(crown, flat(look.fir), pines);
  const tops = new THREE.InstancedMesh(crownTop, flat(look.fir), pines);
  const trunks = new THREE.InstancedMesh(trunk, flat(look.trunk), pines);
  for (let i = 0; i < pines; i++) {
    const s = river.firstS + random() * span;
    const kind = i < rimPines ? 0 : i < rimPines + ledgePines ? 1 : 2;
    const at = kind === 0 ? onWall(anySide(), s, 5, 0.03 + random() * 0.3) : kind === 1 ? onWall(anySide(), s, 3, 0.3 + random() * 0.5) : onWall(anySide(), s, 1, 0.35 + random() * 0.4);
    const fits = kind === 0 || at.width > (kind === 1 ? 1.6 : 1.2);
    dummy.position.set(at.x, at.y - 0.1, at.z);
    dummy.rotation.set(0, random() * 6.28, 0);
    dummy.scale.setScalar(fits ? (kind === 0 ? 0.8 + random() * 0.9 : kind === 1 ? 0.55 + random() * 0.5 : 0.3 + random() * 0.25) : 0);
    dummy.updateMatrix();
    for (const mesh of [crowns, tops, trunks]) mesh.setMatrixAt(i, dummy.matrix);
  }
  group.add(crowns, tops, trunks);

  const scatter = (mesh: THREE.InstancedMesh, place: (i: number) => void): void => {
    for (let i = 0; i < mesh.count; i++) {
      place(i);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    group.add(mesh);
  };
  /** A spot at a random place along the river, `from`..`to` metres outside the waterline, on either side. */
  const spot = (from: number, to: number): { x: number; z: number } => {
    const p = river.at(river.firstS + random() * span);
    const r = rightOf(p.dir);
    const d = anySide() * (p.half + from + random() * (to - from));
    return { x: p.x + r.x * d, z: p.z + r.z * d };
  };

  // Bushes: on the two ledges and along the rim.
  scatter(new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.6, 1), flat(look.bush), many(look.bushes)), (i) => {
    const row = [1, 3, 5][i % 3];
    const at = onWall(anySide(), river.firstS + random() * span, row, row === 5 ? random() * 0.08 : 0.2 + random() * 0.6);
    const size = at.width > 1 ? 0.5 + random() * 0.8 : 0;
    dummy.position.set(at.x, at.y + size * 0.15, at.z);
    dummy.rotation.set(0, random() * 6.28, 0);
    dummy.scale.set(size * (1 + random() * 0.5), size * 0.75, size);
  });

  // Boulders fallen to the foot of the walls.
  scatter(new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), flat(look.boulder), many(look.boulders)), () => {
    const at = spot(1.5, 2.5);
    const size = 0.5 + random() * 0.9;
    dummy.position.set(at.x, 0.25 + size * 0.25, at.z);
    dummy.rotation.set(random() * 3, random() * 6.28, random() * 3);
    dummy.scale.set(size, size * 0.75, size);
  });

  // Stones on the sandy edge.
  scatter(new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.32, 0), flat(look.stone), many(look.stones)), () => {
    const at = spot(0.3, 2);
    const size = 0.5 + random() * 1.3;
    dummy.position.set(at.x, 0.24, at.z);
    dummy.rotation.set(random() * 3, random() * 6.28, random() * 3);
    dummy.scale.set(size, size * 0.6, size);
  });

  // Reeds standing in the shallows, in clumps.
  const blade = new THREE.ConeGeometry(0.05, 1, 4);
  blade.translate(0, 0.5, 0);
  let clump = { x: 0, z: 0 };
  scatter(new THREE.InstancedMesh(blade, flat(look.reed), many(look.reeds)), (i) => {
    if (i % 7 === 0) clump = spot(-0.5, 0.4);
    dummy.position.set(clump.x + (random() - 0.5) * 0.9, 0, clump.z + (random() - 0.5) * 0.9);
    dummy.rotation.set((random() - 0.5) * 0.3, random() * 6.28, (random() - 0.5) * 0.3);
    dummy.scale.set(1, 0.9 + random() * 1.1, 1);
  });

  // The island of each fork: a low rock mesa with rounded tips, a few small pines and bushes on top.
  const islandRock = rock.clone();
  islandRock.side = THREE.DoubleSide;
  const onIsland = river.forks.length * 9;
  const isleCrowns = new THREE.InstancedMesh(crown, flat(look.fir), onIsland);
  const isleTops = new THREE.InstancedMesh(crownTop, flat(look.fir), onIsland);
  const isleTrunks = new THREE.InstancedMesh(trunk, flat(look.trunk), onIsland);
  const isleBushes = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.6, 1), flat(look.bush), onIsland);
  let planted = 0;
  for (const fork of river.forks) {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const cuts: number[] = [fork.from + 0.02, fork.from + 0.3];
    for (let s = fork.from + 1; s < fork.to - 0.5; s++) cuts.push(s);
    cuts.push(fork.to - 0.3, fork.to - 0.02);
    /** How high the island's top is at s (lower at the tips). */
    const topAt = (s: number, w: number): number => (2.6 + 0.5 * wob(s * 0.6, 3)) * Math.min(1, w / 1.6);
    cuts.forEach((s, i) => {
      const island = river.islandAt(s)!;
      const p = river.at(s);
      const r = rightOf(p.dir);
      const top = topAt(s, island.w);
      // Across the island: foot under water, shoulder, top, top, shoulder, foot.
      const section: [number, number][] = [
        [-1, -0.3],
        [-0.82 + 0.06 * wob(s, 1), top * 0.72],
        [-0.55 + 0.08 * wob(s * 0.8, 2), top],
        [0.55 + 0.08 * wob(s * 0.8, 4), top],
        [0.82 + 0.06 * wob(s, 5), top * 0.72],
        [1, -0.3],
      ];
      section.forEach(([share, y], j) => {
        const d = island.c + share * island.w;
        positions.push(p.x + r.x * d, y, p.z + r.z * d);
        uvs.push(s / 7 + j * 0.37, y / STRATA_SPAN);
      });
      if (i === 0) return;
      for (let j = 0; j < 5; j++) {
        const a = (i - 1) * 6 + j;
        const b = i * 6 + j;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    group.add(new THREE.Mesh(geometry, islandRock));
    for (let k = 0; k < 9; k++, planted++) {
      const s = fork.from + 12 + random() * (fork.to - fork.from - 24);
      const island = river.islandAt(s)!;
      const p = river.at(s);
      const r = rightOf(p.dir);
      const d = island.c + (random() - 0.5) * island.w * 0.7;
      dummy.position.set(p.x + r.x * d, topAt(s, island.w) - 0.08, p.z + r.z * d);
      dummy.rotation.set(0, random() * 6.28, 0);
      dummy.scale.setScalar(0.3 + random() * 0.25);
      dummy.updateMatrix();
      for (const mesh of [isleCrowns, isleTops, isleTrunks]) mesh.setMatrixAt(planted, dummy.matrix);
      const e = island.c + (random() - 0.5) * island.w * 0.8;
      dummy.position.set(p.x + r.x * e + (random() - 0.5) * 3, topAt(s, island.w) + 0.1, p.z + r.z * e + (random() - 0.5) * 3);
      dummy.scale.set(0.9 + random() * 0.6, 0.6, 0.8 + random() * 0.5);
      dummy.updateMatrix();
      isleBushes.setMatrixAt(planted, dummy.matrix);
    }
  }
  if (onIsland > 0) group.add(isleCrowns, isleTops, isleTrunks, isleBushes);

  // A white collar of foam where the water breaks on each rock.
  const foam = new THREE.MeshBasicMaterial({ color: look.foam, transparent: true, opacity: 0.75, depthWrite: false });
  for (const rockInWater of river.rocks) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(rockInWater.r * 0.86, rockInWater.r * 1.16, 26), foam);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(rockInWater.x, 0.07, rockInWater.z);
    group.add(ring);
  }

  // Waterfalls: a sheet of falling water lying just over the wall, from the rim down both ledges into the river.
  const fall = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { time: { value: 0 }, speed: { value: look.waterfallSpeed }, tint: { value: new THREE.Color(look.waterShallow) } }]),
    vertexShader: `
      varying vec2 vUv;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float time; uniform float speed; uniform vec3 tint;
      varying vec2 vUv;
      #include <fog_pars_fragment>
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        // vUv.x = across the fall (0..1), vUv.y = metres down from the top. The pattern runs down.
        float run = vUv.y - time * speed;
        float strands = noise(vec2(vUv.x * 9.0, run * 0.35)) * 0.6 + noise(vec2(vUv.x * 21.0 + 3.0, run * 0.8)) * 0.4;
        vec3 colour = mix(tint, vec3(1.0), smoothstep(0.3, 0.7, strands));
        float sides = smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x);
        gl_FragColor = vec4(colour, sides * (0.72 + 0.28 * strands));
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const mist = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5, depthWrite: false });
  const puffs: { mesh: THREE.Mesh; base: number; phase: number }[] = [];
  for (const { s, side } of plan.waterfalls) {
    const wall = grid.get(side)!;
    const i = Math.max(0, Math.min(columns - 2, Math.round((s - river.firstS) / GRID)));
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    // The same squares as the wall under it, lifted a little towards the river; one more row down into the water.
    const foot: Spot[] = [];
    for (let c = 0; c < 2; c++) {
      const p = river.at(river.firstS + (i + c) * GRID);
      const r = rightOf(p.dir);
      const out = { x: -r.x * side, z: -r.z * side }; // towards the river
      const d = side * (p.half - 0.6);
      foot.push({ x: p.x + r.x * d, y: 0.1, z: p.z + r.z * d, o: 0 });
      let down = 0;
      for (let j = 5; j >= -1; j--) {
        const here = j >= 0 ? wall[i + c][j] : foot[c];
        const above = j < 5 ? wall[i + c][j + 1] : here;
        down += Math.hypot(here.x - above.x, here.y - above.y, here.z - above.z);
        const lift = j >= 0 ? 0.16 : 0;
        positions.push(here.x + out.x * lift, here.y + (j >= 0 ? 0.1 : 0), here.z + out.z * lift);
        uvs.push(c, down);
      }
    }
    for (let k = 0; k < 6; k++) {
      const a = k;
      const b = 7 + k;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    const sheet = new THREE.Mesh(geometry, fall);
    sheet.renderOrder = 2;
    group.add(sheet);

    // Foam on the river where it lands, and a few puffs of mist that breathe.
    const x = (foot[0].x + foot[1].x) / 2;
    const z = (foot[0].z + foot[1].z) / 2;
    const pool = new THREE.Mesh(new THREE.CircleGeometry(2, 20), foam);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(x, 0.08, z);
    group.add(pool);
    for (let k = 0; k < 4; k++) {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55 + random() * 0.4, 1), mist);
      puff.position.set(x + (random() - 0.5) * 2, 0.4, z + (random() - 0.5) * 2);
      puffs.push({ mesh: puff, base: 0.3 + random() * 0.4, phase: random() * 6.28 });
      group.add(puff);
    }
  }

  // Rope bridges from one upper ledge to the other: planks on a sagging line, two hand ropes on posts.
  const plankMaterial = flat(look.plank);
  const ropeMaterial = new THREE.MeshStandardMaterial({ color: look.rope, roughness: 1 });
  const bridges: Canyon['bridges'] = [];
  for (const s of plan.bridges) {
    const from = onWall(-1, s, 4, 0.3);
    const to = onWall(1, s, 4, 0.3);
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    const along = new THREE.Vector3(to.x - from.x, 0, to.z - from.z).normalize();
    const across = new THREE.Vector3(-along.z, 0, along.x);
    const deck = (t: number): THREE.Vector3 =>
      new THREE.Vector3(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t + 0.15 - look.bridgeSag * 4 * t * (1 - t), from.z + (to.z - from.z) * t);
    bridges.push({ deck, length });
    const count = Math.round(length / 0.5);
    const planks = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.08, 0.38), plankMaterial, count);
    const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.03, 0.95, 5), ropeMaterial, Math.ceil(count / 3) * 2);
    let post = 0;
    for (let k = 0; k < count; k++) {
      const here = deck((k + 0.5) / count);
      dummy.position.copy(here);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.lookAt(deck((k + 1.5) / count));
      dummy.updateMatrix();
      planks.setMatrixAt(k, dummy.matrix);
      if (k % 3 !== 0) continue;
      for (const edge of [-1, 1]) {
        dummy.position.copy(here).addScaledVector(across, edge * 0.72);
        dummy.position.y += 0.47;
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        posts.setMatrixAt(post++, dummy.matrix);
      }
    }
    group.add(planks, posts);
    for (const edge of [-1, 1]) {
      const line = new THREE.CatmullRomCurve3(
        Array.from({ length: 13 }, (_, k) => deck(k / 12).addScaledVector(across, edge * 0.72).add(new THREE.Vector3(0, 0.95, 0))),
      );
      group.add(new THREE.Mesh(new THREE.TubeGeometry(line, 36, 0.035, 5), ropeMaterial));
    }
  }

  return {
    group,
    onWall,
    bridges,
    update: (time) => {
      fall.uniforms.time.value = time;
      for (const puff of puffs) {
        const breath = 0.5 + 0.5 * Math.sin(time * 1.7 + puff.phase);
        puff.mesh.position.y = puff.base + breath * 0.5;
        puff.mesh.scale.setScalar(0.8 + breath * 0.5);
      }
    },
  };
}
