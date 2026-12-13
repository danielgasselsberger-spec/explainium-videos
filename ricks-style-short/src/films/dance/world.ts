// The Dance film's sets (Strasbourg, summer 1518), on the Noon film's market town: the square becomes the grain
// market, with a wooden stage, a drum, sacks of grain, the council's notice, three wagons with a yarn horse each,
// and a little chapel of Saint Vitus on a hill. Cameras stay inside the square looking away from the railway line
// (it runs along z = 0, behind them).
import * as THREE from 'three';
import { canvasTexture, paint } from '../../engine/paint';
import { woolTex } from '../../engine/yarn';
import { box, flat, mesh, PLASTER, roof, ROOF, WOOD } from '../rail/world';
import { buildNoon, TOWN_A, World as NoonWorld } from '../noon/world';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const SQ = TOWN_A; // the square's centre
export const STAGE = SQ.clone().add(V(6, 0, -4)); // the stage's front centre
export const STAGE_Y = 0.8;
export const NOTICE = SQ.clone().add(V(-6, 0, 1)); // the council's notice board
export const SHRINE = V(-60, 0, -150); // the chapel's foot, on its hill
export const SHRINE_Y = 5.2;

export interface Wagon {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  legs: THREE.Object3D[];
}
function makeWagon(root: THREE.Object3D): Wagon {
  const g = new THREE.Group();
  root.add(g);
  box(3.0, 0.15, 1.6, WOOD, g, 0, 0.9, 0);
  for (const s of [-1, 1]) box(3.0, 0.45, 0.08, WOOD, g, 0, 1.18, s * 0.78);
  box(0.08, 0.45, 1.6, WOOD, g, -1.5, 1.18, 0);
  const wheels: THREE.Object3D[] = [];
  for (const x of [-1.0, 1.0])
    for (const s of [-1, 1]) {
      const w = mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.08, 16).rotateX(Math.PI / 2), paint('wood', { base: '#5a3a24', seed: 9 }), g, x, 0.5, s * 0.86);
      box(0.9, 0.06, 0.1, flat('#3a2a1a'), w, 0, 0, s * 0.02);
      wheels.push(w);
    }
  for (const s of [-1, 1]) {
    const shaft = box(2.0, 0.07, 0.07, WOOD, g, 2.3, 0.95, s * 0.45);
    shaft.rotation.z = -0.08;
  }
  // the horse: a wool body, neck, head, four legs, a tail
  const hm = new THREE.MeshStandardMaterial({ map: woolTex('#8a5a3a', 17), roughness: 1 });
  const dark = new THREE.MeshStandardMaterial({ map: woolTex('#3a2a22', 18), roughness: 1 });
  const horse = new THREE.Group();
  horse.position.set(3.6, 0, 0);
  g.add(horse);
  mesh(new THREE.SphereGeometry(1, 18, 12).scale(0.95, 0.5, 0.42), hm, horse, 0, 1.45, 0);
  const neck = mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.9, 10), hm, horse, 0.85, 1.85, 0);
  neck.rotation.z = -0.7;
  mesh(new THREE.SphereGeometry(1, 14, 10).scale(0.42, 0.22, 0.2), hm, horse, 1.35, 2.15, 0).rotation.z = -0.5;
  for (const s of [-1, 1]) {
    mesh(new THREE.SphereGeometry(0.05, 8, 6), flat('#1a1418', 0.3), horse, 1.42, 2.25, s * 0.14);
    mesh(new THREE.ConeGeometry(0.06, 0.18, 6), dark, horse, 1.15, 2.42, s * 0.1);
  }
  mesh(new THREE.BoxGeometry(0.7, 0.18, 0.08), dark, horse, 0.7, 2.0, 0).rotation.z = -0.7; // the mane
  const legs: THREE.Object3D[] = [];
  for (const x of [-0.6, 0.6])
    for (const s of [-1, 1]) {
      const p = new THREE.Group();
      p.position.set(x, 1.2, s * 0.22);
      horse.add(p);
      mesh(new THREE.CylinderGeometry(0.08, 0.07, 1.2, 8).translate(0, -0.6, 0), hm, p, 0, 0, 0);
      mesh(new THREE.SphereGeometry(0.1, 8, 6), dark, p, 0, -1.18, 0);
      legs.push(p);
    }
  const tail = mesh(new THREE.CylinderGeometry(0.03, 0.09, 0.6, 8), dark, horse, -0.95, 1.35, 0);
  tail.rotation.z = 0.5;
  g.position.set(0, -60, 0);
  return { group: g, wheels, legs };
}

function noticeTex() {
  return canvasTexture(400, 520, (c) => {
    c.fillStyle = '#ece0c0';
    c.fillRect(0, 0, 400, 520);
    c.fillStyle = '#2a1e1a';
    c.textAlign = 'center';
    c.font = 'bold 40px serif';
    c.fillText('BY ORDER OF', 200, 70);
    c.fillText('THE COUNCIL', 200, 115);
    c.fillRect(40, 140, 320, 4);
    c.font = 'bold 66px serif';
    c.fillStyle = '#8a2a22';
    c.fillText('NO', 200, 230);
    c.fillText('MUSIC', 200, 300);
    c.fillText('NO', 200, 380);
    c.fillText('DANCING', 200, 450);
    c.fillStyle = '#2a1e1a';
    c.font = '26px serif';
    c.fillText('Strasbourg, 1518', 200, 500);
  });
}

export interface World extends NoonWorld {
  wagons: Wagon[];
  notice: THREE.Mesh; // scale.y 0..1 (nailed up)
  drum: THREE.Group;
  stick: THREE.Mesh;
  stage: THREE.Group;
}

export function buildDance(scene: THREE.Scene): World {
  const base = buildNoon(scene);
  const root = new THREE.Group();
  scene.add(root);
  // the stage: planks on trestles, a rail at the back
  const stage = new THREE.Group();
  stage.position.copy(STAGE);
  root.add(stage);
  box(8, 0.14, 4.4, paint('wood', { base: '#8a6a44', seed: 12 }), stage, 0, STAGE_Y - 0.07, -2.2);
  for (const x of [-3.6, 0, 3.6]) for (const z of [-0.2, -4.2]) box(0.16, STAGE_Y - 0.14, 0.16, WOOD, stage, x, (STAGE_Y - 0.14) / 2, z);
  for (let i = 0; i < 3; i++) box(1.0, 0.18, 0.5, WOOD, stage, 4.6, 0.09 + i * 0.27, -0.6 - i * 0.5).position.y = (i + 1) * 0.27 - 0.09;
  // bunting along the back
  const cols = ['#c8423a', '#e8c86a', '#3a6ab0', '#4a8a4a'];
  for (let i = 0; i < 14; i++) {
    const f = mesh(new THREE.ConeGeometry(0.16, 0.34, 3), flat(cols[i % 4], 0.9), stage, -3.9 + i * 0.6, 2.9, -4.3, false);
    f.rotation.z = Math.PI;
  }
  for (const x of [-4, 4]) box(0.12, 3.1, 0.12, WOOD, stage, x, 1.55, -4.3);
  mesh(new THREE.CylinderGeometry(0.01, 0.01, 8, 4).rotateZ(Math.PI / 2), flat('#3a2a1a'), stage, 0, 3.05, -4.3, false);
  // a drum and its stick (the musicians' props; the film moves them)
  const drum = new THREE.Group();
  root.add(drum);
  mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.36, 18), paint('wood', { base: '#a8342a', seed: 14 }), drum, 0, 0, 0);
  for (const s of [-1, 1]) mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.03, 18), flat('#efe2c2', 0.8), drum, 0, s * 0.18, 0);
  const stick = mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.42, 6).translate(0, 0.21, 0), WOOD, root, 0, -60, 0);
  drum.position.set(0, -60, 0);
  // sacks of grain round the square's edge
  const sackM = paint('burlap', { base: '#c8b48a' });
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    const x = SQ.x + Math.cos(a) * (12 + (i % 3)) ;
    const z = SQ.z + Math.sin(a) * 7.5;
    if (z > SQ.z + 5 || (Math.abs(x - STAGE.x) < 5 && z < SQ.z - 2)) continue;
    mesh(new THREE.SphereGeometry(0.32, 10, 8).scale(1, 0.8, 0.75), sackM, root, x, 0.26, z);
  }
  // the council's notice on a post
  box(0.14, 2.4, 0.14, WOOD, root, NOTICE.x, 1.2, NOTICE.z - 0.1);
  const notice = mesh(new THREE.PlaneGeometry(0.8, 1.04).translate(0, -0.52, 0), new THREE.MeshStandardMaterial({ map: noticeTex(), roughness: 0.9, side: THREE.DoubleSide }), root, NOTICE.x, 2.35, NOTICE.z + 0.0, false);
  // the hill and Saint Vitus' chapel
  mesh(new THREE.SphereGeometry(1, 30, 16), paint('grass', { base: '#6a8a48', seed: 7 }), root, SHRINE.x, -2, SHRINE.z, false).scale.set(34, 7.2, 30);
  {
    const c = SHRINE.clone().add(V(0, SHRINE_Y - 0.2, 0));
    box(5, 3.6, 8, PLASTER[0], root, c.x, c.y + 1.8, c.z);
    roof(8, 5, 2.4, ROOF, root, c.x, c.y + 3.6, c.z, Math.PI / 2);
    box(1.6, 3.4, 1.6, PLASTER[0], root, c.x, c.y + 5.0, c.z + 3.2);
    mesh(new THREE.ConeGeometry(1.2, 2.4, 4).rotateY(Math.PI / 4), ROOF, root, c.x, c.y + 7.9, c.z + 3.2);
    box(0.06, 1.0, 0.06, flat('#d8b04a', 0.3, 0.6), root, c.x, c.y + 9.5, c.z + 3.2);
    box(0.5, 0.06, 0.06, flat('#d8b04a', 0.3, 0.6), root, c.x, c.y + 9.7, c.z + 3.2);
    box(1.2, 2.0, 0.08, flat('#3a2a1a'), root, c.x, c.y + 1.0, c.z + 4.02);
  }
  const wagons = [0, 1, 2].map(() => makeWagon(root));
  return { ...base, wagons, notice, drum, stick, stage };
}
