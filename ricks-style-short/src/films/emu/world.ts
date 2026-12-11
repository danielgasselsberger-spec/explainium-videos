// The Emu War's sets, all in one outback world: a golden wheat field on red earth, a dirt track, a wire fence, a
// farmhouse with a windmill, a dam (a round water hole with an earth bank), the army camp (a tent, ammunition crates)
// and two movable props, the machine gun and the truck. Built once; shots move the camera between the places.
// Units are metres, y is up, the camera mostly looks towards -z.
import * as THREE from 'three';
import { boxUVs, canvasTexture, paint, planeUVs } from '../../engine/paint';
import { rng } from '../../engine/util';

const R = rng(1932);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- the places the shots aim at
/** the field's edge where the farmer stands, wheat behind him */
export const FIELD = V(0, 0, 0);
/** the farmhouse's front step */
export const FARM = V(-16, 0, -18);
/** the army camp: the tent's door */
export const CAMP = V(20, 0, -4);
/** the dam: the water's centre */
export const DAM = V(6, 0, -42);
export const DAM_R = 7;
/** where the gun is set up by the dam, looking at the water */
export const GUN_SPOT = V(6, 0, -30);
/** the track the truck chases along (x runs from -40 to 40 at this z) */
export const TRACK_Z = 9;
export const SUN_DIR = V(-0.45, 0.62, 0.64).normalize();
export const DUSK_DIR = V(-0.75, 0.18, -0.64).normalize();
export const MOON_SKY = V(0.3, 0.4, -0.86).normalize();

function mesh(g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], parent: THREE.Object3D, x = 0, y = 0, z = 0, shadow = true) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = shadow;
  o.receiveShadow = true;
  parent.add(o);
  return o;
}
function box(w: number, h: number, d: number, m: THREE.Material | THREE.Material[], parent: THREE.Object3D, x: number, y: number, z: number) {
  const g = new THREE.BoxGeometry(w, h, d);
  boxUVs(g, w, h, d, R);
  return mesh(g, m, parent, x, y, z);
}
const flat = (color: string, rough = 0.85, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });

/** red outback earth: warm noise, pebbles and cracks, in metres (one tile = 4 m) */
function earthTex() {
  const r = rng(7);
  return canvasTexture(512, 512, (c) => {
    c.fillStyle = '#b8643a';
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 3000; i++) {
      const v = r();
      c.fillStyle = v < 0.5 ? `rgba(120,52,28,${0.15 + r() * 0.2})` : `rgba(226,150,96,${0.12 + r() * 0.2})`;
      const s = 2 + r() * 10;
      c.fillRect(r() * 512, r() * 512, s, s * 0.7);
    }
    c.strokeStyle = 'rgba(90,38,20,0.35)';
    c.lineWidth = 2;
    for (let i = 0; i < 24; i++) {
      let x = r() * 512;
      let y = r() * 512;
      c.beginPath();
      c.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        x += (r() - 0.5) * 50;
        y += (r() - 0.5) * 50;
        c.lineTo(x, y);
      }
      c.stroke();
    }
  }, [1, 1]);
}
/** the wheat from above: gold rows with darker furrows (the far field; near the camera real stalks stand on it) */
function wheatTex() {
  const r = rng(9);
  return canvasTexture(512, 512, (c) => {
    c.fillStyle = '#d9a646';
    c.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 16) {
      c.fillStyle = 'rgba(150,96,30,0.45)';
      c.fillRect(0, y, 512, 5);
    }
    for (let i = 0; i < 2600; i++) {
      c.fillStyle = r() < 0.5 ? `rgba(250,214,120,${0.3 + r() * 0.3})` : `rgba(170,110,40,${0.2 + r() * 0.3})`;
      c.fillRect(r() * 512, r() * 512, 2 + r() * 3, 6 + r() * 8);
    }
  }, [1, 1]);
}

export interface World {
  gun: THREE.Group; // the Lewis gun on its tripod; shots move it (its muzzle points along +z of the group)
  gunFlash: THREE.Mesh; // the muzzle flash: scale it up on a shot
  truck: THREE.Group; // the 1930s truck with the gun bolted on the tray; faces +x
  truckWheels: THREE.Object3D[];
  wheat: THREE.InstancedMesh; // eaten wheat is hidden by shots that need bare stalks (not used yet)
  crates: THREE.Group; // the ammunition crates at the camp
  tally: THREE.Mesh; // the tally board at the camp: its texture says the count
  tallyTex: THREE.CanvasTexture;
  windmill: THREE.Object3D; // the windmill's wheel (spins)
  houseGlass: THREE.MeshStandardMaterial;
  reward: THREE.Mesh; // the bounty poster on the farmhouse wall
}

export function buildWorld(scene: THREE.Scene): World {
  const root = new THREE.Group();
  scene.add(root);

  // ---------------- the ground: red earth everywhere, the wheat paddocks laid on it
  const earth = new THREE.MeshStandardMaterial({ map: earthTex(), roughness: 0.95 });
  earth.map!.repeat.set(1 / 4, 1 / 4);
  const g0 = new THREE.PlaneGeometry(600, 600);
  planeUVs(g0, 600, 600);
  g0.rotateX(-Math.PI / 2);
  mesh(g0, earth, root, 0, 0, 0, false);
  const wheatM = new THREE.MeshStandardMaterial({ map: wheatTex(), roughness: 0.9 });
  wheatM.map!.repeat.set(1 / 6, 1 / 6);
  // paddocks: big gold rectangles with the track and the camp left as bare earth
  for (const [x, z, w, d] of [[-30, -18, 56, 40], [28, -32, 34, 30], [-60, 40, 80, 50], [40, 40, 60, 50], [0, -110, 160, 80]] as number[][]) {
    const g = new THREE.PlaneGeometry(w, d);
    planeUVs(g, w, d);
    g.rotateX(-Math.PI / 2);
    mesh(g, wheatM, root, x, 0.01, z, false);
  }
  // near the field's edge, real stalks: thin gold blades with a head, in an instanced mesh (cheap, thousands)
  const stalkG = new THREE.ConeGeometry(0.035, 1.0, 4, 1);
  stalkG.translate(0, 0.5, 0);
  const stalkM = flat('#e0ae4e', 0.8);
  const N = 5200;
  const wheat = new THREE.InstancedMesh(stalkG, stalkM, N);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  let k = 0;
  for (let i = 0; i < N; i++) {
    // two bands: behind the farmer's spot (x -10..10, z -1..-14) and along the house paddock
    const band = i < 3400;
    const x = band ? -12 + R() * 24 : -30 + R() * 22;
    const z = band ? -0.8 - R() * 14 : -8 - R() * 8;
    e.set((R() - 0.5) * 0.25, R() * 6, (R() - 0.5) * 0.25);
    q.setFromEuler(e);
    const h = 0.85 + R() * 0.35;
    m4.compose(V(x, 0, z), q, V(1, h, 1));
    wheat.setMatrixAt(k, m4);
    wheat.setColorAt(k, new THREE.Color().setHSL(0.11 + R() * 0.02, 0.65, 0.5 + R() * 0.12));
    k++;
  }
  wheat.castShadow = true;
  wheat.receiveShadow = true;
  root.add(wheat);

  // ---------------- the track: a pale strip of packed dirt with two ruts, along x
  const trackM = flat('#c98656', 0.95);
  const tg = new THREE.PlaneGeometry(200, 5);
  tg.rotateX(-Math.PI / 2);
  mesh(tg, trackM, root, 0, 0.015, TRACK_Z, false);
  for (const dz of [-1, 1]) {
    const rg = new THREE.PlaneGeometry(200, 0.35);
    rg.rotateX(-Math.PI / 2);
    mesh(rg, flat('#9a5634'), root, 0, 0.02, TRACK_Z + dz, false);
  }
  // bumps on the track (the truck bounces over them)
  for (let i = 0; i < 26; i++) {
    const b = mesh(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), earth, root, -40 + i * 3.1 + R(), 0, TRACK_Z + (R() - 0.5) * 3, false);
    b.scale.set(0.8 + R() * 0.6, 0.18 + R() * 0.12, 0.6 + R() * 0.4);
  }

  // ---------------- a wire fence along the field's front: posts and three wires
  const post = flat('#6a4a30');
  const wire = flat('#3a3434', 0.5, 0.6);
  for (let x = -30; x <= 30; x += 3) {
    const p = box(0.12, 1.2, 0.12, post, root, x, 0.6, 2.2);
    p.rotation.z = (R() - 0.5) * 0.08;
  }
  for (const y of [0.45, 0.75, 1.05]) box(60, 0.02, 0.02, wire, root, 0, y, 2.2);

  // ---------------- the farmhouse: weatherboard walls, a corrugated iron roof, a verandah, a water tank
  const house = new THREE.Group();
  house.position.copy(FARM);
  root.add(house);
  const boards = paint('wood', { base: '#e8dcc4', seed: 3, grime: 0.25, rotate: true });
  const iron = canvasTexture(256, 256, (c) => {
    c.fillStyle = '#a8b0b4';
    c.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 16) {
      const g = c.createLinearGradient(x, 0, x + 16, 0);
      g.addColorStop(0, '#7e868c');
      g.addColorStop(0.5, '#d4dade');
      g.addColorStop(1, '#7e868c');
      c.fillStyle = g;
      c.fillRect(x, 0, 16, 256);
    }
    c.fillStyle = 'rgba(150,70,30,0.25)';
    for (let i = 0; i < 30; i++) c.fillRect(Math.random() * 256, Math.random() * 256, 20, 6);
  }, [3, 2]);
  const roofM = new THREE.MeshStandardMaterial({ map: iron, roughness: 0.5, metalness: 0.3 });
  box(9, 3, 6, boards, house, 0, 1.5, -3);
  const roof1 = box(10, 0.1, 4, roofM, house, 0, 3.6, -1.6);
  roof1.rotation.x = 0.35;
  const roof2 = box(10, 0.1, 4, roofM, house, 0, 3.6, -4.4);
  roof2.rotation.x = -0.35;
  const verandah = box(10, 0.08, 2.4, roofM, house, 0, 2.7, 1.1);
  verandah.rotation.x = -0.12;
  for (const x of [-4.6, -1.5, 1.5, 4.6]) box(0.14, 2.7, 0.14, post, house, x, 1.35, 2.2);
  box(10, 0.25, 2.6, paint('wood', { base: '#8a6040', seed: 5 }), house, 0, 0.12, 1.0);
  box(1.1, 2.1, 0.1, flat('#3a6a6a'), house, -1.6, 1.05, 0.02); // the door, petrol green
  const houseGlass = new THREE.MeshStandardMaterial({ color: '#4a5a64', emissive: '#ffb860', emissiveIntensity: 0, roughness: 0.2 });
  for (const x of [1.4, 3.2]) {
    mesh(new THREE.PlaneGeometry(1.1, 1.0), houseGlass, house, x, 1.7, 0.02, false);
    box(1.3, 0.1, 0.12, flat('#3a6a6a'), house, x, 1.15, 0.06);
  }
  // the bounty poster by the door: the ending's reward
  const rewardTex = canvasTexture(256, 340, (c) => {
    c.fillStyle = '#f0e2bc';
    c.fillRect(0, 0, 256, 340);
    c.strokeStyle = '#3a2a1a';
    c.lineWidth = 8;
    c.strokeRect(10, 10, 236, 320);
    c.fillStyle = '#2a1e14';
    c.textAlign = 'center';
    c.font = '900 52px Inter';
    c.fillText('REWARD', 128, 78);
    c.font = '800 30px Inter';
    c.fillText('PER EMU', 128, 120);
    c.font = '900 76px Inter';
    c.fillStyle = '#a8322a';
    c.fillText('£', 128, 205);
    // a red stamp across the bottom: the checked figure (57,034 bounties paid in six months, 1934; PILES.md),
    // since the sum per emu is not checked (v1 showed a lone £ that read as a missing number)
    c.save();
    c.translate(128, 252);
    c.rotate(-0.12);
    c.strokeStyle = '#a8322a';
    c.lineWidth = 4;
    c.strokeRect(-92, -24, 184, 44);
    c.font = '900 26px Inter';
    c.fillText('57,034 PAID', 0, 8);
    c.restore();
    c.font = '700 22px Inter';
    c.fillStyle = '#2a1e14';
    c.fillText('W.A. 1934', 128, 300);
  });
  const reward = mesh(new THREE.PlaneGeometry(0.62, 0.82), new THREE.MeshStandardMaterial({ map: rewardTex, roughness: 0.9 }), house, -0.4, 1.6, 0.04, false);
  // the water tank: a corrugated cylinder on a stand
  const tank = new THREE.Group();
  tank.position.set(6.5, 0, -1);
  house.add(tank);
  for (const [x, z] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) box(0.14, 2, 0.14, post, tank, x, 1, z);
  mesh(new THREE.CylinderGeometry(1.3, 1.3, 2, 24), roofM, tank, 0, 3, 0);
  // the windmill: a lattice tower and a fan of blades
  const mill = new THREE.Group();
  mill.position.set(FARM.x + 12, 0, FARM.z - 6);
  root.add(mill);
  const steel = flat('#5a5a5e', 0.5, 0.5);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const leg = box(0.1, 9.2, 0.1, steel, mill, x * 0.6, 4.5, z * 0.6);
    leg.rotation.set(z * 0.07, 0, -x * 0.07);
  }
  const hub = new THREE.Group();
  hub.position.set(0, 9.3, 0.6);
  mill.add(hub);
  for (let i = 0; i < 14; i++) {
    const b = box(0.32, 1.6, 0.04, flat('#c8ccd0', 0.4, 0.4), hub, 0, 0.95, 0);
    b.parent!.remove(b);
    const arm = new THREE.Group();
    arm.rotation.z = (i / 14) * Math.PI * 2;
    arm.add(b);
    b.rotation.y = 0.4;
    hub.add(arm);
  }
  mesh(new THREE.SphereGeometry(0.22, 12, 8), steel, hub, 0, 0, 0);
  const tail = box(0.05, 1.0, 1.6, flat('#c8ccd0', 0.4, 0.4), mill, 0, 9.3, -1.2);
  tail.rotation.x = 0.1;

  // ---------------- the dam: a round hole of water with a raised earth bank and a few trees
  const water = mesh(new THREE.CircleGeometry(DAM_R, 48), new THREE.MeshStandardMaterial({ color: '#3f8a92', roughness: 0.15, metalness: 0.1 }), root, DAM.x, 0.08, DAM.z, false);
  water.rotation.x = -Math.PI / 2;
  const bank = mesh(new THREE.TorusGeometry(DAM_R + 1.2, 1.3, 8, 48), earth, root, DAM.x, -0.6, DAM.z, false);
  bank.rotation.x = -Math.PI / 2;
  bank.scale.z = 0.7;
  // set round: the dam's trees become gum trees (built with the others at the end); R() is still drawn as before, so
  // every random placement after this stays where it was
  const leafM = flat('#6f8a54', 0.9);
  for (let j = 0; j < 4 * (1 + 4 * 3); j++) R();
  const treeSpecs: [number, number, number][] = [];
  for (const [x, z, s] of [[-6, -6, 1.2], [9, -3, 1], [-9, 5, 0.9], [-1, -10, 1.3]]) treeSpecs.push([DAM.x + x, DAM.z + z, s * 1.15]);

  // ---------------- the army camp: a khaki tent, a flag pole, ammunition crates, the tally board
  const camp = new THREE.Group();
  camp.position.copy(CAMP);
  root.add(camp);
  const canvasM = paint('burlap', { base: '#9a9466', seed: 4 });
  const tentG = new THREE.ConeGeometry(2.6, 3.2, 4, 1);
  tentG.rotateY(Math.PI / 4);
  mesh(tentG, canvasM, camp, 0, 1.6, -2.2);
  box(0.9, 1.6, 0.05, flat('#3a3420'), camp, 0, 0.8, -0.38); // the door flap's dark opening
  box(0.06, 6, 0.06, steel, camp, 3.4, 3, -1.5);
  const flagTex = canvasTexture(256, 128, (c) => {
    c.fillStyle = '#1f2f6a';
    c.fillRect(0, 0, 256, 128);
    c.fillStyle = '#ffffff';
    for (const [x, y, r] of [[190, 40, 9], [210, 80, 8], [170, 95, 7], [225, 50, 6], [64, 96, 14]]) {
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = '#c8202a';
    c.fillRect(0, 26, 128, 12);
    c.fillRect(58, 0, 12, 64);
    c.fillStyle = '#ffffff';
    c.fillRect(0, 22, 128, 4);
    c.fillRect(0, 38, 128, 4);
  });
  mesh(new THREE.PlaneGeometry(1.6, 0.8), new THREE.MeshStandardMaterial({ map: flagTex, side: THREE.DoubleSide, roughness: 0.8 }), camp, 4.2, 5.4, -1.5, false);
  const crates = new THREE.Group();
  crates.position.set(-2.6, 0, -0.4);
  camp.add(crates);
  const crateWood = paint('wood', { base: '#7a7a4a', seed: 12 });
  const stencil = canvasTexture(256, 128, (c) => {
    c.fillStyle = '#7a7a4a';
    c.fillRect(0, 0, 256, 128);
    c.fillStyle = '#1e1e14';
    c.font = '900 34px Inter';
    c.textAlign = 'center';
    c.fillText('.303 AMMO', 128, 58);
    c.font = '700 26px Inter';
    c.fillText('1,000 RDS', 128, 98);
  });
  const stencilM = new THREE.MeshStandardMaterial({ map: stencil, roughness: 0.9 });
  let ci = 0;
  for (let row = 0; row < 3; row++)
    for (let col = 0; col < 4 - row; col++) {
      const cx = col * 0.95 + row * 0.47 - 1.4;
      const cy = 0.25 + row * 0.5;
      box(0.9, 0.5, 0.6, crateWood, crates, cx, cy, 0);
      mesh(new THREE.PlaneGeometry(0.8, 0.4), stencilM, crates, cx, cy, 0.305, false);
      ci++;
    }
  const tallyTex = canvasTexture(512, 384, () => {});
  const tally = mesh(new THREE.PlaneGeometry(1.6, 1.2), new THREE.MeshStandardMaterial({ map: tallyTex, roughness: 0.9 }), camp, 2.2, 1.55, 0.3, false);
  box(0.1, 1.6, 0.1, post, camp, 1.5, 0.8, 0.22);
  box(0.1, 1.6, 0.1, post, camp, 2.9, 0.8, 0.22);
  box(1.75, 1.35, 0.05, paint('wood', { base: '#5a4030', seed: 6 }), camp, 2.2, 1.55, 0.26);

  // ---------------- the gun: a Lewis gun (a fat cooling jacket, a flat drum on top) on a tripod, with a muzzle flash
  const gun = new THREE.Group();
  root.add(gun);
  const gunM = flat('#2e3034', 0.45, 0.6);
  const legL = 1.0;
  for (const a of [0, 2.1, 4.2]) {
    const l = mesh(new THREE.CylinderGeometry(0.025, 0.03, legL, 6), gunM, gun, Math.sin(a) * 0.3, 0.42, Math.cos(a) * 0.3 - 0.1);
    l.rotation.set(Math.cos(a) * 0.55, 0, -Math.sin(a) * 0.55);
  }
  const body = new THREE.Group();
  body.position.set(0, 0.88, 0);
  gun.add(body);
  const jacket = mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.9, 14), gunM, body, 0, 0, 0.35);
  jacket.rotation.x = Math.PI / 2;
  for (let i = 0; i < 8; i++) {
    const fin = mesh(new THREE.TorusGeometry(0.078, 0.008, 4, 16), gunM, body, 0, 0, 0.0 + i * 0.1);
    fin.rotation.x = 0;
  }
  const barrel = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 8), gunM, body, 0, 0, 0.92);
  barrel.rotation.x = Math.PI / 2;
  mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 20), gunM, body, 0, 0.1, -0.12); // the drum
  box(0.06, 0.08, 0.5, gunM, body, 0, -0.02, -0.35);
  const stock = box(0.07, 0.16, 0.35, flat('#5a3a22'), body, 0, -0.07, -0.7);
  stock.rotation.x = -0.15;
  const gunFlash = mesh(new THREE.ConeGeometry(0.16, 0.5, 8), new THREE.MeshBasicMaterial({ color: '#fff0a0' }), body, 0, 0, 1.3, false);
  gunFlash.rotation.x = Math.PI / 2;
  gunFlash.scale.setScalar(0.001);
  gun.position.set(0, -50, 0);

  // ---------------- the truck: a 1930s flatbed (round fenders, a square cab, spoked wheels), the gun on the tray
  const truck = new THREE.Group();
  root.add(truck);
  const paintM = flat('#4a5a3a', 0.6, 0.2);
  const blackM = flat('#1e1e20', 0.6);
  // round 6: v4 read as a green box on a flatbed: the windows were narrower than the cab, so from the side they sat
  // inside it and never showed. Now a rounded bonnet, a lower cab with real side windows and a curved roof.
  box(1.6, 0.45, 1.0, paintM, truck, 1.15, 1.1, 0); // the bonnet's lower half
  const bonnetTop = mesh(new THREE.CylinderGeometry(0.46, 0.46, 1.6, 16), paintM, truck, 1.15, 1.3, 0);
  bonnetTop.rotation.z = Math.PI / 2; // a tube along x on the lower half: the round 1930s bonnet
  box(1.3, 0.75, 1.5, paintM, truck, -0.3, 1.3, 0); // the cab's lower half (the doors)
  const glassM = flat('#22323c', 0.15, 0.3);
  box(1.0, 0.55, 1.54, glassM, truck, -0.3, 1.95, 0); // side windows: wider than the cab, so they show from the side
  box(0.06, 0.55, 1.3, glassM, truck, 0.37, 1.95, 0); // the windscreen
  for (const x of [-0.92, 0.32]) box(0.1, 0.6, 1.56, paintM, truck, x, 1.95, 0); // the pillars, front and back
  box(0.1, 0.6, 1.56, paintM, truck, -0.3, 1.95, 0); // the door pillar
  box(1.5, 0.08, 1.66, paintM, truck, -0.3, 2.27, 0); // the roof, overhanging a little
  box(0.5, 0.06, 0.04, flat('#c8b080'), truck, -0.3, 1.45, 0.77); // a door handle line catching the light
  box(4.4, 0.06, 0.3, blackM, truck, -0.9, 0.75, 0.95); // the running boards
  box(4.4, 0.06, 0.3, blackM, truck, -0.9, 0.75, -0.95);
  for (const z of [-0.55, 0.55]) mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 12), flat('#f4e8c0', 0.3, 0.4), truck, 1.98, 1.45, z).rotation.z = Math.PI / 2; // headlamps
  box(3.2, 0.2, 2.0, paint('wood', { base: '#7a5a3a', seed: 2 }), truck, -2.6, 0.95, 0); // the tray
  for (const z of [-0.95, 0.95]) box(3.2, 0.4, 0.08, paint('wood', { base: '#7a5a3a', seed: 2 }), truck, -2.6, 1.25, z);
  box(0.12, 0.8, 0.9, flat('#b8b8b0', 0.3, 0.7), truck, 1.98, 1.2, 0); // the grille, as wide as the bonnet
  const truckWheels: THREE.Object3D[] = [];
  for (const [x, z] of [[1.3, -0.95], [1.3, 0.95], [-2.4, -0.95], [-2.4, 0.95]]) {
    const w = new THREE.Group();
    w.position.set(x, 0.48, z);
    truck.add(w);
    const tyre = mesh(new THREE.TorusGeometry(0.36, 0.13, 8, 20), blackM, w, 0, 0, 0);
    tyre.rotation.y = 0;
    for (let i = 0; i < 6; i++) {
      const s = box(0.04, 0.62, 0.04, flat('#c8b080'), w, 0, 0, 0);
      s.rotation.z = (i / 6) * Math.PI;
    }
    truckWheels.push(w);
    // a mudguard arching over the wheel: half a tube, its axis along the axle
    const fender = mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.34, 16, 1, true, -Math.PI / 2, Math.PI), blackM, truck, x, 0.5, z * 1.0);
    fender.rotation.x = Math.PI / 2;
  }
  // a copy of the gun's silhouette on the tray (the real gun group is used for close shots)
  const trayGun = gun.clone(true);
  // round 6: on a pedestal, high enough to clear the tray's sides (v4: hidden behind them)
  box(0.18, 0.55, 0.18, blackM, truck, -2.8, 1.35, 0);
  trayGun.position.set(-2.8, 1.55, 0);
  trayGun.rotation.y = Math.PI / 2;
  trayGun.scale.setScalar(1.15);
  truck.add(trayGun);
  truck.position.set(0, -50, 0);

  // ---------------- set round: the land around the places (the user: "the background looks cheap, not real").
  // Their sets are full from front to back; ours was a bare plane, five domes and faceted green blobs. Everything here
  // uses its own random stream (R2), and repeats through instancing: thousands of things in a handful of draws.
  const R2 = rng(4242);
  const places: [number, number, number][] = [
    [FIELD.x, FIELD.z, 15], [FARM.x, FARM.z, 13], [CAMP.x, CAMP.z, 11], [DAM.x, DAM.z, DAM_R + 4], [GUN_SPOT.x, GUN_SPOT.z, 5],
  ];
  const paddocks = [[-30, -18, 56, 40], [28, -32, 34, 30], [-60, 40, 80, 50], [40, 40, 60, 50], [0, -110, 160, 80]];
  /** somewhere free: off the track, the paddocks and the places the shots stand in */
  const free = (x: number, z: number, pad = 0) => {
    if (Math.abs(z - TRACK_Z) < 3.5 + pad) return false;
    for (const [px, pz, r] of places) if (Math.hypot(x - px, z - pz) < r + pad) return false;
    for (const [px, pz, w, d] of paddocks) if (Math.abs(x - px) < w / 2 + pad && Math.abs(z - pz) < d / 2 + pad) return false;
    return true;
  };
  // gum trees: a pale trunk, two or three limbs, a canopy of soft lumpy clumps (smooth, not faceted), lighter on top
  for (let i = 0; i < 70; i++) {
    const a = R2() * Math.PI * 2;
    const d = 22 + Math.pow(R2(), 0.8) * 110;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d - 10;
    if (free(x, z, 2)) treeSpecs.push([x, z, 0.9 + R2() * 0.7]);
  }
  for (const [x, z, s] of [[-24, -8, 1.3], [-8, -24, 1.1], [-28, -26, 1.4], [30, 4, 1.2], [12, -14, 1.0], [26, -14, 1.3], [-6, 18, 1.2], [16, 20, 1.1], [-38, 4, 1.5], [44, -6, 1.4]] as number[][])
    if (free(x, z)) treeSpecs.push([x, z, s]);
  const clumpG = new THREE.SphereGeometry(1, 16, 12);
  {
    const pos = clumpG.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const v = V(pos.getX(i), pos.getY(i), pos.getZ(i));
      const n = 1 + 0.13 * Math.sin(v.x * 5.1 + v.y * 3.3) * Math.cos(v.z * 4.7 - v.y * 2.1) + 0.06 * Math.sin(v.x * 11 + v.z * 9);
      v.multiplyScalar(n);
      pos.setXYZ(i, v.x, v.y * 0.78, v.z);
    }
    clumpG.computeVertexNormals();
  }
  const trunkG = new THREE.CylinderGeometry(0.55, 1, 1, 10);
  trunkG.translate(0, 0.5, 0);
  const nClumps = treeSpecs.length * 9;
  const clumps = new THREE.InstancedMesh(clumpG, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 }), nClumps);
  const limbs = new THREE.InstancedMesh(trunkG, flat('#e2d8ca', 0.8), treeSpecs.length * 4);
  const tm = new THREE.Matrix4();
  const tq = new THREE.Quaternion();
  let ci2 = 0;
  let li = 0;
  const leafTones = ['#3e5a2e', '#4d6c36', '#5e7e3e', '#6e8e46']; // deep gum greens; the sun lifts the tops
  for (const [x, z, s] of treeSpecs) {
    const h = (3.2 + R2() * 1.4) * s;
    const lean = (R2() - 0.5) * 0.15;
    tq.setFromEuler(new THREE.Euler(lean * 0.5, 0, lean));
    tm.compose(V(x, 0, z), tq, V(0.2 * s, h, 0.2 * s));
    limbs.setMatrixAt(li++, tm);
    for (let b = 0; b < 3; b++) {
      const ang = R2() * Math.PI * 2;
      tq.setFromEuler(new THREE.Euler(Math.sin(ang) * 0.7, 0, Math.cos(ang) * 0.7));
      tm.compose(V(x, h * (0.55 + R2() * 0.15), z), tq, V(0.09 * s, h * 0.45, 0.09 * s));
      limbs.setMatrixAt(li++, tm);
    }
    for (let c = 0; c < 9; c++) {
      const ang = R2() * Math.PI * 2;
      const rr = (c === 0 ? 0 : 0.8 + R2() * 1.1) * s;
      const y = h + (c === 0 ? 0.5 * s : (R2() - 0.3) * 1.0 * s);
      const rad = (0.85 + R2() * 0.55) * s;
      tq.setFromEuler(new THREE.Euler(0, R2() * 6, 0));
      tm.compose(V(x + Math.cos(ang) * rr, y, z + Math.sin(ang) * rr), tq, V(rad, rad, rad));
      clumps.setMatrixAt(ci2, tm);
      // the top clumps catch the sun: lighter; the low ones darker
      const tone = leafTones[Math.min(3, Math.max(0, Math.round((y - h) / s + 1.5 + (R2() - 0.5))))];
      clumps.setColorAt(ci2++, new THREE.Color(tone));
    }
  }
  clumps.count = ci2;
  limbs.count = li;
  for (const m of [clumps, limbs]) {
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
  }

  // saltbush and spinifex: low grey-green domes scattered over the bare earth; grass tufts; red rocks
  const bushG = new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const bushes = new THREE.InstancedMesh(bushG, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 }), 900);
  let bi = 0;
  const bushTones = ['#8a9a6a', '#a0a070', '#7c8c62', '#b0a46a'];
  for (let i = 0; i < 4000 && bi < 900; i++) {
    const x = (R2() - 0.5) * 240;
    const z = (R2() - 0.5) * 240 - 10;
    if (!free(x, z)) continue;
    const r = 0.25 + Math.pow(R2(), 2) * 0.7;
    tq.setFromEuler(new THREE.Euler(0, R2() * 6, 0));
    tm.compose(V(x, -0.04, z), tq, V(r * (1 + R2() * 0.4), r * (0.55 + R2() * 0.3), r));
    bushes.setMatrixAt(bi, tm);
    bushes.setColorAt(bi++, new THREE.Color(bushTones[Math.floor(R2() * 4)]));
  }
  bushes.count = bi;
  const tuftG = new THREE.ConeGeometry(0.03, 0.3, 3, 1);
  tuftG.translate(0, 0.15, 0);
  const tufts = new THREE.InstancedMesh(tuftG, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 }), 30000);
  let ti = 0;
  for (let i = 0; i < 9000 && ti < 30000 - 5; i++) {
    const x = (R2() - 0.5) * 140;
    const z = (R2() - 0.5) * 140 - 8;
    if (!free(x, z, -2)) continue;
    const col = new THREE.Color().setHSL(0.12 + R2() * 0.06, 0.4, 0.3 + R2() * 0.1);
    for (let b = 0; b < 5; b++) {
      tq.setFromEuler(new THREE.Euler((R2() - 0.5) * 0.9, R2() * 6, (R2() - 0.5) * 0.9));
      tm.compose(V(x + (R2() - 0.5) * 0.2, 0, z + (R2() - 0.5) * 0.2), tq, V(1, 0.6 + R2() * 0.8, 1));
      tufts.setMatrixAt(ti, tm);
      tufts.setColorAt(ti++, col);
    }
  }
  tufts.count = ti;
  const rockG = new THREE.DodecahedronGeometry(1, 1);
  const rocks = new THREE.InstancedMesh(rockG, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }), 260);
  let ri = 0;
  for (let i = 0; i < 1500 && ri < 260; i++) {
    const x = (R2() - 0.5) * 160;
    const z = (R2() - 0.5) * 160 - 8;
    if (!free(x, z)) continue;
    const r = 0.12 + Math.pow(R2(), 3) * 0.6;
    tq.setFromEuler(new THREE.Euler(R2() * 6, R2() * 6, R2() * 6));
    tm.compose(V(x, r * 0.15, z), tq, V(r * 1.3, r * 0.6, r));
    rocks.setMatrixAt(ri, tm);
    rocks.setColorAt(ri++, new THREE.Color().setHSL(0.04 + R2() * 0.03, 0.35, 0.36 + R2() * 0.14));
  }
  rocks.count = ri;
  for (const m of [bushes, tufts, rocks]) {
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
  }

  // the horizon: three rings of low ridges and mesas, nearer ones redder, the haze turning the far ones lilac
  const ridgeG = new THREE.SphereGeometry(1, 40, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  const ridges = new THREE.InstancedMesh(ridgeG, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }), 60);
  let gi = 0;
  for (const [dist, n, hmin, hmax, tone] of [[150, 16, 6, 12, '#b8704a'], [220, 18, 10, 22, '#a8786a'], [300, 18, 16, 34, '#9a8090']] as [number, number, number, number, string][]) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + R2() * 0.3;
      const d = dist + (R2() - 0.5) * 40;
      const w = 30 + R2() * 50;
      const hh = hmin + R2() * (hmax - hmin);
      tq.setFromEuler(new THREE.Euler(0, -a, 0));
      tm.compose(V(Math.cos(a) * d, -0.5, Math.sin(a) * d - 10), tq, V(w * 0.45, hh, w));
      ridges.setMatrixAt(gi, tm);
      ridges.setColorAt(gi++, new THREE.Color(tone).offsetHSL(0, 0, (R2() - 0.5) * 0.06));
    }
  }
  ridges.count = gi;
  root.add(ridges);
  void leafM;

  return { gun, gunFlash, truck, truckWheels, wheat, crates, tally, tallyTex, windmill: hub, houseGlass, reward };
}

/** Draw the tally board: a chalk count of bullets and birds. */
export function drawTally(tex: THREE.CanvasTexture, bullets: number, birds: number) {
  const cv = tex.image as HTMLCanvasElement;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#2a3a2e';
  c.fillRect(0, 0, 512, 384);
  c.fillStyle = '#f4f0e0';
  c.font = '800 44px Inter';
  c.textAlign = 'left';
  c.fillText('BULLETS', 34, 90);
  c.fillText('EMUS', 34, 250);
  c.font = '900 84px Inter';
  c.textAlign = 'right';
  c.fillText(Math.round(bullets).toLocaleString('en-US'), 480, 160);
  c.fillStyle = '#ffd36a';
  c.fillText(String(Math.round(birds)), 480, 320);
  tex.needsUpdate = true;
}
