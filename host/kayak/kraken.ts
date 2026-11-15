import * as THREE from 'three';
import { TUNING } from '../../shared/tuning.ts';

// Kayak: the kraken (KAYAK.md). A warning first: a red "!" blinks over the water ahead of the boat, with a dark
// shadow growing under it. Then one tentacle shoots up there, sways for a few seconds and sinks again. While it
// is up it is solid: Kayak.ts throws back a boat that touches it. One kraken at a time; it is reused.

export type KrakenEvent = 'emerge' | 'gone';

function warningTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d')!;
  c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(128, 22);
  c.lineTo(238, 222);
  c.lineTo(18, 222);
  c.closePath();
  c.fillStyle = '#e03131';
  c.strokeStyle = '#ffffff';
  c.lineWidth = 18;
  c.stroke();
  c.fill();
  c.fillStyle = '#ffffff';
  c.font = '900 150px ui-rounded, system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('!', 128, 146);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class Kraken {
  readonly group = new THREE.Group();
  /** Where it is (or will be) in the world. */
  x = 0;
  z = 0;
  private state: 'asleep' | 'warning' | 'rising' | 'up' | 'sinking' = 'asleep';
  private clock = 0;
  private readonly sign: THREE.Sprite;
  private readonly shadow: THREE.Mesh;
  private readonly foam: THREE.Mesh;
  private readonly arm: THREE.Mesh;
  /** The tentacle's points standing straight (it is bent from these every frame). */
  private readonly straight: Float32Array;

  constructor() {
    const cfg = TUNING.kayak.kraken;
    this.sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: warningTexture(), fog: false, depthTest: false }));
    this.sign.scale.setScalar(2.6);
    this.sign.position.y = 2.2;
    this.sign.renderOrder = 5;
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({ color: '#3b1747', transparent: true, opacity: 0.55, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.1;
    this.foam = new THREE.Mesh(new THREE.RingGeometry(cfg.radius * 0.9, cfg.radius * 1.7, 24), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, depthWrite: false }));
    this.foam.rotation.x = -Math.PI / 2;
    this.foam.position.y = 0.11;

    // The tentacle: thick at the water, thin at the tip; purple with a pink underside.
    const geometry = new THREE.CylinderGeometry(cfg.radius * 0.16, cfg.radius, cfg.height, 12, 18);
    geometry.translate(0, cfg.height / 2, 0);
    const position = geometry.getAttribute('position');
    const colours = new Float32Array(position.count * 3);
    const back = new THREE.Color(cfg.colour);
    const belly = new THREE.Color(cfg.belly);
    const mixed = new THREE.Color();
    for (let i = 0; i < position.count; i++) {
      // The underside faces +x (the way the tip curls); a row of darker bands hints at suckers.
      const facing = position.getX(i) / Math.max(0.01, Math.hypot(position.getX(i), position.getZ(i)));
      const band = Math.sin(position.getY(i) * 9) > 0.2 ? 1 : 0.82;
      mixed.copy(back).lerp(belly, Math.max(0, facing) ** 1.5 * band);
      colours.set([mixed.r, mixed.g, mixed.b], i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    this.straight = new Float32Array(position.array);
    this.arm = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 }));
    this.arm.frustumCulled = false;
    this.group.add(this.sign, this.shadow, this.foam, this.arm);
    this.reset();
  }

  get asleep(): boolean {
    return this.state === 'asleep';
  }

  /** Whether the tentacle is out of the water and in the way. */
  get solid(): boolean {
    return this.state === 'up' || (this.state === 'rising' && this.clock > TUNING.kayak.kraken.riseSeconds * 0.5);
  }

  reset(): void {
    this.state = 'asleep';
    this.group.visible = false;
  }

  /** Starts the warning at this spot. */
  wake(x: number, z: number): void {
    this.x = x;
    this.z = z;
    this.state = 'warning';
    this.clock = 0;
    this.group.position.set(x, 0, z);
    this.group.rotation.y = Math.random() * Math.PI * 2;
    this.group.visible = true;
    this.arm.visible = this.foam.visible = false;
    this.sign.visible = this.shadow.visible = true;
  }

  /** Every frame. Says when the tentacle breaks the water and when it is gone again. */
  update(dt: number, time: number): KrakenEvent | null {
    if (this.state === 'asleep') return null;
    const cfg = TUNING.kayak.kraken;
    this.clock += dt;
    let event: KrakenEvent | null = null;
    let out = 0; // how much of the tentacle is out of the water, 0..1
    if (this.state === 'warning') {
      const p = Math.min(1, this.clock / cfg.warnSeconds);
      // Blinks faster and faster; the shadow grows.
      this.sign.visible = Math.sin(this.clock * Math.PI * 2 * cfg.blinkPerSecond * (1 + p)) > -0.2;
      this.sign.position.y = 2.2 + Math.sin(time * 6) * 0.15;
      this.shadow.scale.setScalar(0.5 + 1.3 * p);
      if (p >= 1) {
        this.state = 'rising';
        this.clock = 0;
        this.sign.visible = false;
        this.arm.visible = this.foam.visible = true;
        event = 'emerge';
      }
    } else if (this.state === 'rising') {
      const p = Math.min(1, this.clock / cfg.riseSeconds);
      out = 1 - (1 - p) * (1 - p);
      if (p >= 1) {
        this.state = 'up';
        this.clock = 0;
      }
    } else if (this.state === 'up') {
      out = 1;
      if (this.clock >= cfg.upSeconds) {
        this.state = 'sinking';
        this.clock = 0;
      }
    } else {
      const p = Math.min(1, this.clock / 0.7);
      out = 1 - p * p;
      if (p >= 1) {
        this.reset();
        return 'gone';
      }
    }
    if (this.state === 'warning') return event;

    // Bend the tentacle: it leans and sways more the higher up, and its tip curls over.
    const position = this.arm.geometry.getAttribute('position') as THREE.BufferAttribute;
    const array = position.array as Float32Array;
    for (let i = 0; i < position.count; i++) {
      const x = this.straight[i * 3];
      const y = this.straight[i * 3 + 1];
      const z = this.straight[i * 3 + 2];
      const t = y / cfg.height;
      const curl = t * t * (1.1 + 0.5 * Math.sin(time * 2.3)); // radians the cross-section is tipped over towards +x
      const lean = cfg.sway * t * t * Math.sin(time * 1.7 + t * 2);
      const cos = Math.cos(curl);
      const sin = Math.sin(curl);
      // The spine goes up and curls towards +x; the ring of points round it is tipped the same way.
      const spineX = (cfg.height / 1.6) * (1 - Math.cos(t * 1.6)) * 0.55;
      const spineY = (cfg.height / 1.6) * Math.sin(t * 1.6) * 0.95;
      array[i * 3] = spineX + x * cos + lean * 0.4;
      array[i * 3 + 1] = spineY - x * sin;
      array[i * 3 + 2] = z + lean;
    }
    position.needsUpdate = true;
    this.arm.geometry.computeVertexNormals();
    this.arm.position.y = -(1 - out) * cfg.height * 1.05;
    this.foam.scale.setScalar(0.9 + 0.25 * Math.sin(time * 5));
    this.shadow.scale.setScalar(1.8);
    return event;
  }
}
