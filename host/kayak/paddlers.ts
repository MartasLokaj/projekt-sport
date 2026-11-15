import * as THREE from 'three';
import type { PlayerInfo } from '../../shared/protocol.ts';
import { TUNING } from '../../shared/tuning.ts';
import { Character, lookOf, type CharacterLook } from '../game/character.ts';

// Kayak: a paddler in the boat (KAYAK.md, phase K9). Our chibi character sitting in the cockpit (legs forward
// under the deck) in a life jacket, holding the paddle shaft with both hands: the arms follow the shaft as it
// rolls and twists, so the character paddles the way the player does.

const NOBODY: CharacterLook = { shirt: '#8aa4b8', skin: '#f3c79a', handedness: 'right' };

export class Paddler {
  /** Put this into the boat (the boat points towards -z; the paddler faces that way). */
  readonly group = new THREE.Group();
  private readonly character = new Character(NOBODY, { putter: false });
  private cheering = false;
  private cheerClock = 0;

  /** z = where along the boat this paddler sits. */
  constructor(z: number) {
    const cfg = TUNING.kayak.paddler;
    this.character.setOutfit({ top: 'tee', bottoms: 'shorts', feet: 'bare' });
    this.character.legPose = { left: cfg.legsForward, right: cfg.legsForward };
    this.character.place(new THREE.Vector3(0, 0, 0), Math.PI);

    // The life jacket: a bright padded vest over the shirt, with a dark belt.
    const vest = new THREE.Mesh(new THREE.CylinderGeometry(0.138, 0.13, 0.17, 18), new THREE.MeshStandardMaterial({ color: cfg.vest, roughness: 0.85 }));
    vest.position.y = 0.325;
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.141, 0.141, 0.028, 18), new THREE.MeshStandardMaterial({ color: '#2b3a4a', roughness: 0.8 }));
    belt.position.y = 0.29;
    this.character.root.add(vest, belt);

    this.group.add(this.character.root);
    this.group.scale.setScalar(cfg.scale);
    this.group.position.set(0, cfg.seatY, z);
  }

  /** Where the middle of the paddle shaft belongs, in the boat's coordinates (between the two hands). */
  get paddleSpot(): THREE.Vector3 {
    const cfg = TUNING.kayak.paddler;
    const arm = 0.17 * cfg.scale;
    return new THREE.Vector3(
      0,
      cfg.seatY + 0.44 * cfg.scale - arm * Math.cos(cfg.armsForward),
      this.group.position.z - arm * Math.sin(cfg.armsForward) - 0.02,
    );
  }

  setPlayer(player: PlayerInfo | null): void {
    this.character.setLook(player ? lookOf(player) : NOBODY);
  }

  /** A paddler who is not a player (a computer boat's crew). */
  setLook(look: CharacterLook): void {
    this.character.setLook(look);
  }

  /** Arms up and cheering (at the finish), or back on the paddle. */
  setCheering(on: boolean): void {
    if (on === this.cheering) return;
    this.cheering = on;
    this.cheerClock = 0;
    if (on) this.character.armPose = this.character.freeArmPose = null;
  }

  /**
   * Every frame. The paddle's turn in radians: yaw (around the vertical axis) and roll (around the boat's length),
   * as set on the paddle's own group. The hands follow the two ends of the grip.
   */
  update(dt: number, yaw: number, roll: number): void {
    const cfg = TUNING.kayak.paddler;
    if (this.cheering) {
      this.cheerClock -= dt;
      if (this.cheerClock <= 0) {
        this.character.play('cheer');
        this.cheerClock = 1;
      }
    } else {
      // Each hand sits this far from the middle of the shaft. Its end goes up/down with the roll and
      // forward/back with the yaw; the arm swings from the shoulder to follow (one joint, so only roughly).
      const reach = 0.17;
      const grip = 0.14;
      const lift = (grip * Math.sin(roll)) / reach; // + = the right hand up, the left down
      const push = (grip * Math.sin(yaw)) / reach; // + = the right hand forward, the left back
      const swing = (side: 1 | -1): number => Math.max(-2.2, Math.min(-0.3, -cfg.armsForward - side * (lift * 0.9 + push * 0.6)));
      this.character.armPose = { x: swing(1), z: -cfg.armsOut };
      this.character.freeArmPose = { x: swing(-1), z: cfg.armsOut };
    }
    this.character.update(dt);
  }
}
