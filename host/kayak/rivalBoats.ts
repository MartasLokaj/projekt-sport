import * as THREE from 'three';
import { TUNING } from '../../shared/tuning.ts';
import { Paddler } from './paddlers.ts';
import type { Rival } from './rivals.ts';

// Kayak: how a computer boat looks (KAYAK.md). The same kayak as the players', in the rival's colour, with two
// chibi paddlers whose paddles dip whenever that paddler strokes.

const SKINS = ['#f3c79a', '#d9a066', '#8d5a3b', '#ffd9b3', '#c68642', '#e8b88a'];
const RAD = Math.PI / 180;

export class RivalBoat {
  readonly group = new THREE.Group();
  private readonly paddlers: Paddler[] = [];
  private readonly paddles: THREE.Group[] = [];
  /** Whether each blade was in the water last frame (to tell the game when it goes in). */
  private wet = [false, false];

  constructor(
    readonly rival: Rival,
    index: number,
  ) {
    const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 10), new THREE.MeshStandardMaterial({ color: rival.colour, roughness: 0.5 }));
    hull.scale.set(0.46, 0.3, 2.4);
    hull.position.y = 0.12;
    const dark = new THREE.MeshStandardMaterial({ color: '#2b3a4a', roughness: 0.8 });
    const deck = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), dark);
    deck.scale.set(0.3, 0.1, 1.5);
    deck.position.y = 0.36;
    this.group.add(hull, deck);
    const blade = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 });
    [-0.75, 0.75].forEach((z, seat) => {
      const paddler = new Paddler(z);
      paddler.setLook({ shirt: rival.colour, skin: SKINS[(index * 2 + seat) % SKINS.length], handedness: 'right' });
      this.paddlers.push(paddler);
      const paddle = new THREE.Group();
      paddle.position.copy(paddler.paddleSpot);
      paddle.rotation.order = 'YZX';
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.3, 6), dark);
      shaft.rotation.z = Math.PI / 2;
      paddle.add(shaft);
      for (const end of [-1, 1]) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.03), end === (seat === 0 ? -1 : 1) ? blade : dark);
        mesh.position.x = end * 1.3;
        paddle.add(mesh);
      }
      this.paddles.push(paddle);
      this.group.add(paddler.group, paddle);
    });
    this.group.rotation.order = 'YXZ';
  }

  /**
   * Every frame: follows its boat, on the water (height of the waves there). Returns where a blade has just
   * gone into the water (for a splash), if one has.
   */
  update(dt: number, raceTime: number, waterY: number, visible: boolean): THREE.Vector3 | null {
    const boat = this.rival.boat;
    this.group.visible = visible;
    if (!visible) return null;
    this.group.position.set(boat.x, waterY, boat.z);
    this.group.rotation.y = -boat.heading;
    const lab = TUNING.kayak.lab;
    let splash: THREE.Vector3 | null = null;
    this.paddles.forEach((paddle, seat) => {
      const side = seat === 0 ? -1 : 1;
      const p = ((raceTime - this.rival.strokeAt[seat]) * 1000) / lab.keyStrokeMs;
      const stroking = p >= 0 && p < 1 && this.rival.finishedAt === null;
      const dip = stroking ? lab.keyDipDeg * Math.sin(Math.PI * p) : 0;
      const reach = stroking ? lab.keyTwistDeg * Math.cos(Math.PI * p) : 0;
      const blend = 1 - Math.exp(-lab.paddleFollow * dt);
      paddle.rotation.z += (-dip * side * RAD - paddle.rotation.z) * blend;
      paddle.rotation.y += (reach * side * RAD - paddle.rotation.y) * blend;
      this.paddlers[seat].setCheering(this.rival.finishedAt !== null);
      this.paddlers[seat].update(dt, paddle.rotation.y, paddle.rotation.z);
      const wet = Math.abs(paddle.rotation.z) > TUNING.kayak.effects.bladeInDeg * RAD;
      if (wet && !this.wet[seat]) {
        this.group.updateMatrixWorld(true);
        splash = paddle.localToWorld(new THREE.Vector3(side * 1.3, 0, 0));
      }
      this.wet[seat] = wet;
    });
    return splash;
  }
}
