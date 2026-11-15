import * as THREE from 'three';
import { TUNING } from '../../shared/tuning.ts';
import { rightOf, type River } from './river.ts';

// Kayak: the look of the river (KAYAK.md, phase K9). Flowing water drawn by one shader (light streaks drifting
// with the current, lacy foam along the banks, white churning water in the rapids), and the banks' decoration:
// reeds at the waterline, stones on the sand, bushes and two kinds of trees on the grass, a foam collar round
// every rock. All built in code and cheap: a handful of draw calls.

/** A repeatable random number generator (the same scenery every time). */
function seeded(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

/** The water: a ribbon along the river that reaches a little under the sandy edge. */
export function makeWater(river: River): { mesh: THREE.Mesh; update: (time: number) => void } {
  const look = TUNING.kayak.look;
  const positions: number[] = [];
  const sides: number[] = [];
  const across: number[] = [];
  const along: number[] = [];
  const rapid: number[] = [];
  const indices: number[] = [];
  river.points.forEach((p, i) => {
    const r = rightOf(p.dir);
    const reach = p.half + 1;
    for (const side of [-1, 1]) {
      positions.push(p.x + r.x * reach * side, 0, p.z + r.z * reach * side);
      sides.push(reach * side);
      across.push((reach * side) / p.half);
      along.push(p.s);
      rapid.push(river.rapidAt(p.s));
    }
    if (i === 0) return;
    const k = i * 2;
    indices.push(k - 2, k - 1, k, k - 1, k + 1, k); // counter-clockwise seen from above
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('side', new THREE.Float32BufferAttribute(sides, 1));
  geometry.setAttribute('across', new THREE.Float32BufferAttribute(across, 1));
  geometry.setAttribute('along', new THREE.Float32BufferAttribute(along, 1));
  geometry.setAttribute('rapid', new THREE.Float32BufferAttribute(rapid, 1));
  geometry.setIndex(indices);

  const material = new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        time: { value: 0 },
        deep: { value: new THREE.Color(look.waterDeep) },
        shallow: { value: new THREE.Color(look.waterShallow) },
        streak: { value: new THREE.Color(look.waterStreak) },
        foam: { value: new THREE.Color(look.foam) },
        flow: { value: look.flowSpeed },
        rapidFlow: { value: look.rapidFlowSpeed },
      },
    ]),
    vertexShader: `
      attribute float side; attribute float across; attribute float along; attribute float rapid;
      varying float vSide; varying float vAcross; varying float vAlong; varying float vRapid;
      #include <fog_pars_vertex>
      void main() {
        vSide = side; vAcross = across; vAlong = along; vRapid = rapid;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float time; uniform vec3 deep; uniform vec3 shallow; uniform vec3 streak; uniform vec3 foam;
      uniform float flow; uniform float rapidFlow;
      varying float vSide; varying float vAcross; varying float vAlong; varying float vRapid;
      #include <fog_pars_fragment>
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        float a = abs(vAcross);
        // Deep in the middle, clear and pale over the shallows by the banks.
        vec3 colour = mix(deep, shallow, smoothstep(0.3, 1.0, a));
        // Everything drifts downstream (the middle a little faster than the edges).
        float drift = vAlong - time * flow * (1.0 - 0.35 * a * a);
        // Long light streaks along the current.
        float lines = noise(vec2(vSide * 1.5, drift * 0.2)) * 0.6 + noise(vec2(vSide * 3.1 + 7.0, drift * 0.42)) * 0.4;
        colour = mix(colour, streak, smoothstep(0.6, 0.78, lines) * 0.4);
        // Small ripples that glitter.
        float ripple = noise(vec2(vSide * 2.6 + time * 0.25, drift * 2.4));
        colour += vec3(0.05, 0.07, 0.07) * smoothstep(0.62, 0.9, ripple);
        // Lacy foam where the water meets the bank.
        float edge = a + 0.07 * noise(vec2(vAlong * 0.7 - time * 0.4, vSide * 0.5));
        float lace = 0.55 + 0.45 * noise(vec2(vSide * 4.0, drift * 1.4));
        colour = mix(colour, foam, smoothstep(0.88, 0.99, edge) * lace * 0.9);
        // Rapids: white water that churns and races past.
        vec2 r = vec2(vSide * 0.9, (vAlong - time * rapidFlow) * 0.34);
        float churn = noise(r) * 0.55 + noise(r * 2.3 + 3.1) * 0.3 + noise(r * 5.1 + 1.7) * 0.15;
        colour = mix(colour, foam, vRapid * (0.22 + 0.72 * smoothstep(0.4, 0.62, churn)));
        gl_FragColor = vec4(colour, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  return {
    mesh: new THREE.Mesh(geometry, material),
    update: (time) => {
      material.uniforms.time.value = time;
    },
  };
}

/** Everything that stands on the banks, and the foam collar round each rock in the water. */
export function makeBanks(river: River): THREE.Group {
  const look = TUNING.kayak.look;
  const group = new THREE.Group();
  const random = seeded(23);
  const dummy = new THREE.Object3D();
  const span = river.length + TUNING.kayak.river.endPad - river.firstS;
  /** A spot at a random place along the river, `from`..`to` metres outside the waterline, on either side. */
  const spot = (from: number, to: number, skew = 1): { x: number; z: number; dir: number } => {
    const p = river.at(river.firstS + random() * span);
    const r = rightOf(p.dir);
    const d = (random() < 0.5 ? -1 : 1) * (p.half + from + Math.pow(random(), skew) * (to - from));
    return { x: p.x + r.x * d, z: p.z + r.z * d, dir: p.dir };
  };
  const scatter = (mesh: THREE.InstancedMesh, place: (i: number) => void): void => {
    for (let i = 0; i < mesh.count; i++) {
      place(i);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    group.add(mesh);
  };
  const flat = (colour: string): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color: colour, roughness: 1, flatShading: true });

  // Trees: pointed firs and round leafy ones, each crown on a trunk.
  const trunk = new THREE.CylinderGeometry(0.26, 0.34, 1.5, 6);
  trunk.translate(0, 0.9, 0);
  const fir = new THREE.ConeGeometry(1.5, 4.2, 7);
  fir.translate(0, 3.5, 0);
  const round = new THREE.IcosahedronGeometry(1.7, 1);
  round.scale(1, 0.92, 1);
  round.translate(0, 2.9, 0);
  for (const [crown, colour, count] of [[fir, look.fir, look.firs], [round, look.leafy, look.leafyTrees]] as const) {
    const crowns = new THREE.InstancedMesh(crown, flat(colour), count);
    const trunks = new THREE.InstancedMesh(trunk, flat(look.trunk), count);
    for (let i = 0; i < count; i++) {
      const at = spot(3.6, 38, 2);
      dummy.position.set(at.x, 0.3, at.z);
      dummy.rotation.set(0, random() * 6.28, 0);
      dummy.scale.setScalar(0.7 + random() * 0.8);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
      trunks.setMatrixAt(i, dummy.matrix);
    }
    group.add(crowns, trunks);
  }

  // Bushes on the grass near the water.
  scatter(new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.7, 1), flat(look.bush), look.bushes), () => {
    const at = spot(2.6, 9);
    const size = 0.6 + random() * 0.9;
    dummy.position.set(at.x, 0.34 + size * 0.2, at.z);
    dummy.rotation.set(0, random() * 6.28, 0);
    dummy.scale.set(size * (1 + random() * 0.5), size * 0.75, size);
  });

  // Stones on the sandy edge.
  scatter(new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.32, 0), flat(look.stone), look.stones), () => {
    const at = spot(0.3, 2.4);
    const size = 0.5 + random() * 1.3;
    dummy.position.set(at.x, 0.24, at.z);
    dummy.rotation.set(random() * 3, random() * 6.28, random() * 3);
    dummy.scale.set(size, size * 0.6, size);
  });

  // Reeds standing in the shallows, in clumps.
  const blade = new THREE.ConeGeometry(0.05, 1, 4);
  blade.translate(0, 0.5, 0);
  let clump = { x: 0, z: 0 };
  scatter(new THREE.InstancedMesh(blade, flat(look.reed), look.reeds), (i) => {
    if (i % 7 === 0) clump = spot(-0.7, 0.3);
    dummy.position.set(clump.x + (random() - 0.5) * 0.9, 0, clump.z + (random() - 0.5) * 0.9);
    dummy.rotation.set((random() - 0.5) * 0.3, random() * 6.28, (random() - 0.5) * 0.3);
    dummy.scale.set(1, 0.9 + random() * 1.1, 1);
  });

  // A white collar of foam where the water breaks on each rock.
  const foam = new THREE.MeshBasicMaterial({ color: look.foam, transparent: true, opacity: 0.75, depthWrite: false });
  for (const rock of river.rocks) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(rock.r * 0.86, rock.r * 1.16, 26), foam);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(rock.x, 0.02, rock.z);
    group.add(ring);
  }
  return group;
}
