// Props the story can drop into any set. Each returns a group standing on y = 0 at its own origin.
import * as THREE from 'three';
import type { PropSpec } from '../types';
import { block, house, M, tree } from './sets';
import { canvasTex, col, rng, shade, strHash, textPlane } from './util';

function shiny(c: string) {
  return new THREE.MeshStandardMaterial({ color: col(c), metalness: 0.75, roughness: 0.25, emissive: col(c), emissiveIntensity: 0.12 });
}

function coin(s = 1) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.35 * s, 0.35 * s, 0.1 * s, 24), shiny('#ffc928'));
  m.rotation.x = Math.PI / 2;
  m.castShadow = true;
  const g = new THREE.Group();
  g.add(m);
  return g;
}

function heart(c = '#ff2d55') {
  const s = new THREE.Shape();
  s.moveTo(0, -0.5);
  s.bezierCurveTo(-0.9, 0.1, -0.5, 0.75, 0, 0.35);
  s.bezierCurveTo(0.5, 0.75, 0.9, 0.1, 0, -0.5);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.25, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 });
  geo.center();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, emissive: c, emissiveIntensity: 0.2 }));
  m.castShadow = true;
  return m;
}

/** A small painted picture: 'sun' (a sunny meadow) or any text. */
function canvasPic(kind: string) {
  const tex = canvasTex(`pic|${kind}`, 256, 200, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#4fa8ff');
    gr.addColorStop(1, '#bfe4ff');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#5cc35a';
    g.fillRect(0, H * 0.7, W, H * 0.3);
    if (kind === 'sun') {
      g.fillStyle = '#ffd43b';
      g.beginPath();
      g.arc(W * 0.7, H * 0.32, 34, 0, 7);
      g.fill();
      g.strokeStyle = '#ffd43b';
      g.lineWidth = 6;
      for (let a = 0; a < 12; a++) {
        g.beginPath();
        g.moveTo(W * 0.7 + Math.cos(a / 1.91) * 44, H * 0.32 + Math.sin(a / 1.91) * 44);
        g.lineTo(W * 0.7 + Math.cos(a / 1.91) * 60, H * 0.32 + Math.sin(a / 1.91) * 60);
        g.stroke();
      }
    } else {
      g.fillStyle = '#111';
      g.font = '900 40px Inter';
      g.textAlign = 'center';
      g.fillText(kind, W / 2, H / 2);
    }
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.0), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
}

export function makeProp(p: PropSpec, key: string): THREE.Group {
  const g = new THREE.Group();
  const c = p.color;
  const r = rng(strHash(key));
  switch (p.kind) {
    case 'sign': {
      g.add(block(0.18, 2.2, 0.18, '#6d4c41', 0, 0, 0));
      const t = textPlane(p.text ?? 'SIGN', { w: 2.6, h: 1.2, bg: c ?? '#fff8e1', fg: '#222', border: '#6d4c41' });
      t.position.set(0, 2.6, 0.1);
      g.add(t);
      break;
    }
    case 'bigtext':
    case 'number': {
      const t = textPlane(p.text ?? '1', { w: 4, h: 1.6, bg: 'none', fg: c ?? '#ffffff', font: '900 {}px CapSans' });
      const back = textPlane(p.text ?? '1', { w: 4, h: 1.6, bg: 'none', fg: '#111111', font: '900 {}px CapSans' });
      back.position.set(0.06, -0.06, -0.02);
      g.add(back, t);
      g.position.y = 1.5;
      break;
    }
    case 'board': {
      const t = textPlane(p.text ?? '', { w: 4, h: 2.2, bg: '#2e5d3a', fg: '#ffffff', font: '700 {}px Inter' });
      t.position.y = 2.6;
      g.add(t);
      break;
    }
    case 'coin':
      g.add(coin(1.4));
      g.children[0].position.y = 1.0;
      break;
    case 'coins':
      for (let i = 0; i < 28; i++) {
        const k = coin();
        k.position.set((r() - 0.5) * 2, 0.06 + r() * 0.5, (r() - 0.5) * 1.4);
        k.rotation.set(Math.PI / 2 + (r() - 0.5) * 0.8, r() * 3, 0);
        g.add(k);
      }
      break;
    case 'money':
      for (let i = 0; i < 6; i++) {
        g.add(block(0.9, 0.35, 0.45, '#5fbf5f', (i % 3) * 0.95 - 0.95, Math.floor(i / 3) * 0.36, 0, 0.02));
        g.add(block(0.2, 0.36, 0.47, '#e8f5e9', (i % 3) * 0.95 - 0.95, Math.floor(i / 3) * 0.36, 0, 0));
      }
      break;
    case 'cash':
      g.add(block(0.7, 0.05, 0.35, '#5fbf5f', 0, 0, 0, 0.01));
      break;
    case 'phone':
      g.add(block(0.32, 0.6, 0.06, '#111', 0, 0, 0, 0.04));
      {
        const s = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.52), new THREE.MeshBasicMaterial({ color: '#5ec8ff', toneMapped: false }));
        s.position.set(0, 0.3, 0.035);
        g.add(s);
      }
      break;
    case 'trophy': {
      const m = shiny('#ffc928');
      g.add(block(0.8, 0.25, 0.8, '#5d4037', 0, 0, 0));
      g.add(block(0.18, 0.5, 0.18, m, 0, 0.25, 0, 0.02));
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.22, 0.7, 20), m);
      cup.position.y = 1.1;
      g.add(cup);
      break;
    }
    case 'heart':
      g.add(heart(c));
      g.children[0].position.y = 1.2;
      break;
    case 'crown': {
      const m = shiny('#ffc928');
      g.add(block(0.9, 0.3, 0.9, m, 0, 0, 0, 0.02));
      for (let i = 0; i < 4; i++) g.add(block(0.18, 0.3, 0.18, m, -0.33 + i * 0.22, 0.3, 0.38, 0.02));
      break;
    }
    case 'box': {
      const [w, h, d] = p.size ?? [1, 1, 1];
      g.add(block(w, h, d, c ?? '#ffb74d', 0, 0, 0, 0.05));
      break;
    }
    case 'gift':
      g.add(block(1, 0.9, 1, c ?? '#e53935', 0, 0, 0, 0.04), block(1.04, 0.92, 0.2, '#ffeb3b', 0, 0, 0, 0.02), block(0.2, 0.92, 1.04, '#ffeb3b', 0, 0, 0, 0.02));
      break;
    case 'cake':
      g.add(block(1.4, 0.6, 1.4, '#f8bbd0', 0, 0, 0, 0.1), block(1.0, 0.45, 1.0, '#ffffff', 0, 0.6, 0, 0.1));
      for (let i = 0; i < 3; i++) g.add(block(0.08, 0.35, 0.08, ['#42a5f5', '#ffeb3b', '#66bb6a'][i], -0.25 + i * 0.25, 1.05, 0, 0.01));
      break;
    case 'car': {
      const cr = new THREE.Group();
      cr.add(block(3.6, 0.9, 1.7, c ?? '#e53935', 0, 0.35, 0, 0.12), block(2.0, 0.75, 1.55, '#cfeaff', -0.2, 1.25, 0, 0.12));
      for (const [wx, wz] of [[-1.15, 0.8], [1.15, 0.8], [-1.15, -0.8], [1.15, -0.8]]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.3, 16), M('#1b1b1b', 0.9));
        w.rotation.x = Math.PI / 2;
        w.position.set(wx, 0.38, wz);
        cr.add(w);
      }
      g.add(cr);
      break;
    }
    case 'tree':
      g.add(tree(r, 0, 0, 1));
      break;
    case 'house':
      g.add(house(r, 0, 0, { color: c }));
      break;
    case 'bed':
      g.add(block(2.4, 0.7, 4.2, '#8d6e63', 0, 0, 0), block(2.3, 0.35, 4.0, '#fff', 0, 0.7, 0), block(2.3, 0.3, 2.6, c ?? '#42a5f5', 0, 0.9, 0.7));
      break;
    case 'table':
      g.add(block(2.4, 0.15, 1.4, c ?? '#a1887f', 0, 1.2, 0));
      for (const [x, z] of [[-1, 0.55], [1, 0.55], [-1, -0.55], [1, -0.55]]) g.add(block(0.14, 1.2, 0.14, '#6d4c41', x, 0, z));
      break;
    case 'chair':
      g.add(block(1, 0.12, 1, c ?? '#ffcc80', 0, 1.0, 0), block(1, 1.1, 0.12, c ?? '#ffcc80', 0, 1.1, -0.45));
      for (const [x, z] of [[-0.4, 0.4], [0.4, 0.4], [-0.4, -0.4], [0.4, -0.4]]) g.add(block(0.1, 1.0, 0.1, '#555', x, 0, z));
      break;
    case 'door':
      g.add(block(1.8, 3.4, 0.2, '#ffffff', 0, 0, 0), block(1.5, 3.2, 0.25, c ?? '#8b5a33', 0, 0, 0), block(0.15, 0.15, 0.1, '#ffd54f', 0.5, 1.6, 0.17));
      break;
    case 'arrow': {
      const m = M(c ?? '#ff1744', 0.4);
      g.add(block(0.4, 1.2, 0.2, m, 0, 0.8, 0, 0.03));
      const tri = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.8, 4), m);
      tri.rotation.z = Math.PI;
      tri.position.y = 0.4;
      g.add(tri);
      break;
    }
    case 'lamp':
      g.add(block(0.2, 2.6, 0.2, '#424242', 0, 0, 0), block(0.8, 0.6, 0.8, '#fff3c4', 0, 2.6, 0, 0.1));
      break;
    case 'rock':
      g.add(block(1.4, 0.9, 1.1, c ?? '#9e9e9e', 0, 0, 0, 0.2), block(0.8, 0.6, 0.7, shade(c ?? '#9e9e9e', 1.1), 0.2, 0.7, 0.1, 0.2));
      break;
    case 'ball': {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.45, 24, 16), M(c ?? '#ff7043', 0.4));
      m.position.y = 0.45;
      m.castShadow = true;
      g.add(m);
      break;
    }
    case 'clock': {
      const face = textPlane(p.text ?? '12:00', { w: 1.6, h: 0.7, bg: '#111', fg: '#ff3b30', font: '900 {}px Inter' });
      face.position.y = 1.4;
      g.add(block(1.8, 0.9, 0.2, '#424242', 0, 1.0, -0.12), face);
      break;
    }
    case 'tv':
      g.add(block(2.4, 1.4, 0.12, '#111', 0, 1.2, 0, 0.02));
      {
        const s = textPlane(p.text ?? 'NEWS', { w: 2.2, h: 1.2, bg: '#1565c0', fg: '#fff' });
        s.position.set(0, 1.9, 0.07);
        g.add(s);
      }
      break;
    case 'sofa':
      g.add(block(4, 0.9, 1.6, c ?? '#5c6bc0', 0, 0, 0), block(4, 1.3, 0.4, c ?? '#5c6bc0', 0, 0.6, -0.65));
      break;
    case 'cage': {
      const m = M('#9e9e9e', 0.3, 0.6);
      for (let i = 0; i < 8; i++) g.add(block(0.08, 3.2, 0.08, m, -1.4 + i * 0.4, 0, 1.4, 0));
      for (let i = 0; i < 8; i++) g.add(block(0.08, 3.2, 0.08, m, 1.4, 0, -1.4 + i * 0.4, 0));
      for (let i = 0; i < 8; i++) g.add(block(0.08, 3.2, 0.08, m, -1.4, 0, -1.4 + i * 0.4, 0));
      g.add(block(3, 0.15, 3, m, 0, 3.2, 0, 0));
      break;
    }
    case 'portal': {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.18, 12, 40), new THREE.MeshBasicMaterial({ color: c ?? '#b388ff', toneMapped: false }));
      ring.position.y = 1.6;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(1.35, 40), new THREE.MeshBasicMaterial({ color: shade(c ?? '#b388ff', 0.6), transparent: true, opacity: 0.8, toneMapped: false }));
      disc.position.y = 1.6;
      g.add(ring, disc);
      break;
    }
    case 'scale': {
      // a bathroom scale / weighing pad with a readout
      g.add(block(1.2, 0.15, 1.2, '#eceff1', 0, 0, 0, 0.05));
      const t = textPlane(p.text ?? '0', { w: 0.8, h: 0.3, bg: '#111', fg: '#80ff9e' });
      t.rotation.x = -Math.PI / 2;
      t.position.set(0, 0.16, 0.3);
      g.add(t);
      break;
    }
    case 'meter': {
      // a tall bar gauge whose fill is p.text as a percentage ("70")
      const pct = Math.max(0, Math.min(100, Number(p.text ?? 50))) / 100;
      g.add(block(0.9, 4.2, 0.3, '#263238', 0, 0, 0, 0.05));
      g.add(block(0.7, 4.0 * pct, 0.32, c ?? (pct > 0.6 ? '#00e676' : pct > 0.3 ? '#ffca28' : '#ff1744'), 0, 0.1, 0.02, 0.02));
      break;
    }
    case 'snowflake': {
      // a glowing six-armed flake standing on its point
      const m = new THREE.MeshBasicMaterial({ color: c ?? '#bff3ff', toneMapped: false });
      for (let k = 0; k < 3; k++) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.4, 0.08), m);
        arm.rotation.z = (k * Math.PI) / 3;
        g.add(arm);
        for (const sgn of [-1, 1]) {
          const tw = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.35, 0.06), m);
          tw.position.set(Math.sin((k * Math.PI) / 3) * -0.45 * sgn, Math.cos((k * Math.PI) / 3) * 0.45 * sgn, 0);
          tw.rotation.z = (k * Math.PI) / 3 + 0.8;
          g.add(tw);
        }
      }
      const light = new THREE.PointLight(c ?? '#9fe8ff', 10, 8, 1.5);
      g.add(light);
      g.children.forEach((o) => (o.position.y += 1.0));
      break;
    }
    case 'shovel':
      g.add(block(0.08, 1.4, 0.08, '#8d5a35', 0, 0.4, 0, 0.02), block(0.45, 0.5, 0.06, c ?? '#e53935', 0, 0, 0, 0.03), block(0.3, 0.08, 0.08, '#222', 0, 1.8, 0, 0.02));
      break;
    case 'shovels':
      // a rack of many shovels
      for (let i = 0; i < 14; i++) {
        const sh = new THREE.Group();
        const cc = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#fb8c00', '#8e24aa'][i % 6];
        sh.add(block(0.08, 1.4, 0.08, '#8d5a35', 0, 0.4, 0, 0.02), block(0.45, 0.5, 0.06, cc, 0, 0, 0, 0.03));
        sh.position.set(-2.6 + i * 0.4, 0, (i % 2) * 0.15);
        sh.rotation.z = (r() - 0.5) * 0.15;
        g.add(sh);
      }
      break;
    case 'boots':
      for (let i = 0; i < 2; i++) g.add(block(0.4, 0.7, 0.45, c ?? '#6d4c41', -0.25 + i * 0.5, 0, 0, 0.06), block(0.42, 0.2, 0.75, c ?? '#6d4c41', -0.25 + i * 0.5, 0, 0.15, 0.05));
      break;
    case 'photo': {
      const pic = canvasPic(p.text ?? 'sun');
      g.add(block(1.5, 1.2, 0.1, '#6d4c41', 0, 1.2, 0, 0.02));
      pic.position.set(0, 1.8, 0.06);
      g.add(pic);
      break;
    }
    default:
      g.add(block(1, 1, 1, c ?? '#ff00ff', 0, 0, 0));
  }
  return g;
}
