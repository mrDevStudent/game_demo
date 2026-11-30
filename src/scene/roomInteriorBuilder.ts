import * as THREE from 'three';
import { RoomId } from '../types';
import type { BoxCollider, CameraBox, RoomInterior } from './campusGeometry';

interface AreaVisualTheme {
  accentHex: number;
  label: string;
  tagline: string;
}

const AREA_THEMES: Record<RoomId, AreaVisualTheme> = {
  classroom: {
    accentHex: 0xd97706,
    label: 'AREA 1 · CONFIDENTIALITY',
    tagline: 'Privacy · Trust · Ethical Disclosure',
  },
  library: {
    accentHex: 0x0d9488,
    label: 'AREA 2 · ACADEMIC & CAREER',
    tagline: 'Autonomy · Planning · Student Support',
  },
  canteen: {
    accentHex: 0x2563eb,
    label: 'AREA 3 · BOUNDARIES & SAFETY',
    tagline: 'Professional Care · Risk Screening',
  },
  principal: {
    accentHex: 0x7c3aed,
    label: 'AREA 4 · EQUITY & INCLUSION',
    tagline: 'Dignity · Respect · Anti-Bias Action',
  },
};

function fitCanvasFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  weight: number,
  startSize: number,
  minSize: number
): number {
  let size = startSize;
  while (size > minSize) {
    ctx.font = `${weight} ${size}px "Plus Jakarta Sans", system-ui, sans-serif`;
    if (ctx.measureText(text).width <= maxWidth) {
      return size;
    }
    size -= 2;
  }
  ctx.font = `${weight} ${minSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  return minSize;
}

function createSignCanvas(
  text: string,
  bgColor: string,
  borderColor: string
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const height = 144;
  const baseFontSize = 42;
  const horizontalPad = 112;

  const measureCtx = canvas.getContext('2d')!;
  measureCtx.font = `700 ${baseFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  const textWidth = measureCtx.measureText(text).width;

  canvas.width = Math.max(680, Math.min(1680, Math.ceil(textWidth + horizontalPad)));
  canvas.height = height;

  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 5;
  ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);

  const fittedSize = fitCanvasFontSize(ctx, text, canvas.width - 72, 700, baseFontSize, 22);
  ctx.fillStyle = '#f8fafc';
  ctx.font = `700 ${fittedSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1, canvas.width - 64);
  return canvas;
}

function createWoodPlankFloorTexture(
  maxAnisotropy: number,
  registry: THREE.Texture[]
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#d7be9d';
  ctx.fillRect(0, 0, 512, 512);

  const plankH = 64;
  const plankW = 256;
  const tones = ['#d9c09f', '#cfb28e', '#dfc8aa', '#c9aa85', '#d5b995'];

  for (let row = 0; row < 8; row += 1) {
    const y = row * plankH;
    const shift = (row % 2) * 128;
    for (let col = -1; col < 3; col += 1) {
      const x = col * plankW + shift;
      const tone = tones[(row * 3 + Math.abs(col) * 2) % tones.length];
      ctx.fillStyle = tone;
      ctx.fillRect(x + 1, y + 1, plankW - 2, plankH - 2);

      // Subtle wood grain streaks
      for (let g = 0; g < 14; g += 1) {
        const gy = y + 4 + ((g * 19 + row * 7) % (plankH - 8));
        ctx.fillStyle = g % 2 === 0 ? 'rgba(120, 82, 44, 0.08)' : 'rgba(255, 245, 228, 0.1)';
        ctx.fillRect(x + 3, gy, plankW - 6, 2);
      }

      // Plank bevel seam
      ctx.strokeStyle = 'rgba(107, 74, 42, 0.26)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, plankW, plankH);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 4);
  tex.anisotropy = maxAnisotropy;
  registry.push(tex);
  return tex;
}

function createWallPlasterTexture(
  maxAnisotropy: number,
  registry: THREE.Texture[]
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f5f1e8';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 1600; i += 1) {
    const x = (i * 79) % 256;
    const y = (i * 151) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(130,118,98,0.05)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  tex.anisotropy = maxAnisotropy;
  registry.push(tex);
  return tex;
}

function createWalnutTexture(
  maxAnisotropy: number,
  registry: THREE.Texture[]
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#7b4f2e';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 3) {
    const alpha = 0.04 + ((y * 13) % 5) * 0.025;
    ctx.fillStyle = y % 6 === 0 ? `rgba(44, 24, 12, ${alpha})` : `rgba(176, 124, 78, ${alpha})`;
    ctx.fillRect(0, y, 256, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  registry.push(tex);
  return tex;
}

function createAreaRugTexture(
  maxAnisotropy: number,
  registry: THREE.Texture[]
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#dce2e8';
  ctx.fillRect(0, 0, 512, 512);

  // Outer woven border
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 24;
  ctx.strokeRect(20, 20, 472, 472);

  ctx.strokeStyle = '#b49464';
  ctx.lineWidth = 5;
  ctx.strokeRect(42, 42, 428, 428);

  // Subtle weave pattern
  for (let y = 52; y < 460; y += 8) {
    ctx.fillStyle = y % 16 === 0 ? 'rgba(100,116,139,0.06)' : 'rgba(255,255,255,0.16)';
    ctx.fillRect(52, y, 408, 3);
  }
  for (let x = 52; x < 460; x += 12) {
    ctx.fillStyle = 'rgba(71,85,105,0.04)';
    ctx.fillRect(x, 52, 2, 408);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  registry.push(tex);
  return tex;
}

function createRunnerTexture(
  maxAnisotropy: number,
  registry: THREE.Texture[]
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, 256, 512);

  ctx.fillStyle = '#475569';
  ctx.fillRect(10, 0, 14, 512);
  ctx.fillRect(232, 0, 14, 512);

  ctx.fillStyle = '#d4a359';
  ctx.fillRect(28, 0, 4, 512);
  ctx.fillRect(224, 0, 4, 512);

  for (let y = 0; y < 512; y += 8) {
    ctx.fillStyle = y % 16 === 0 ? 'rgba(51,65,85,0.05)' : 'rgba(255,255,255,0.12)';
    ctx.fillRect(36, y, 184, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  registry.push(tex);
  return tex;
}

function createClipboardSheetTexture(
  maxAnisotropy: number,
  registry: THREE.Texture[]
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 340;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#fbfcfd';
  ctx.fillRect(0, 0, 256, 340);

  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(18, 22, 220, 26);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText('ETHOS INTAKE NOTES', 28, 40);

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  for (let y = 74; y <= 298; y += 28) {
    ctx.beginPath();
    ctx.moveTo(22, y);
    ctx.lineTo(234, y);
    ctx.stroke();

    ctx.strokeRect(22, y - 16, 10, 10);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  registry.push(tex);
  return tex;
}

function createCorkBoardTexture(
  maxAnisotropy: number,
  registry: THREE.Texture[]
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#b9895b';
  ctx.fillRect(0, 0, 512, 320);

  for (let i = 0; i < 2400; i += 1) {
    const x = (i * 97) % 512;
    const y = (i * 193) % 320;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(92,58,28,0.18)' : 'rgba(232,196,154,0.18)';
    ctx.fillRect(x, y, 3, 2);
  }

  const drawNote = (
    x: number,
    y: number,
    w: number,
    h: number,
    bg: string,
    headerBg: string,
    title: string,
    pinColor: string
  ) => {
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(x + 4, y + 5, w, h);
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = headerBg;
    ctx.fillRect(x, y, w, 24);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText(title, x + 8, y + 16);

    ctx.fillStyle = '#64748b';
    for (let ly = y + 38; ly < y + h - 14; ly += 14) {
      ctx.fillRect(x + 10, ly, w - 24, 4);
    }

    ctx.beginPath();
    ctx.arc(x + w / 2, y + 6, 5, 0, Math.PI * 2);
    ctx.fillStyle = pinColor;
    ctx.fill();
  };

  drawNote(26, 28, 136, 174, '#f8fafc', '#1d4ed8', 'PRIVACY CHARTER', '#ef4444');
  drawNote(184, 24, 146, 128, '#fef9c3', '#d97706', 'OFFICE HOURS', '#2563eb');
  drawNote(350, 34, 134, 166, '#ecfdf5', '#059669', 'CAREER FAIR', '#f59e0b');
  drawNote(188, 172, 138, 118, '#eff6ff', '#0284c7', 'SUPPORT LINE', '#10b981');
  drawNote(36, 218, 118, 76, '#fce7f3', '#db2777', 'SAFE SPACE', '#3b82f6');
  drawNote(352, 216, 124, 78, '#fef3c7', '#b45309', 'PEER CHECK-IN', '#ef4444');

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  registry.push(tex);
  return tex;
}

function createWallPosterTexture(
  title: string,
  subtitle: string,
  accent: string,
  bgTop: string,
  bgBottom: string,
  maxAnisotropy: number,
  registry: THREE.Texture[]
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 360;
  canvas.height = 480;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 480);
  grad.addColorStop(0, bgTop);
  grad.addColorStop(1, bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 360, 480);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(22, 22, 316, 436);

  // Geometric soothing emblem
  ctx.beginPath();
  ctx.arc(180, 175, 76, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.16;
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.beginPath();
  ctx.arc(180, 175, 52, 0, Math.PI * 2);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(180, 175, 18, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();

  ctx.fillStyle = '#0f172a';
  ctx.font = '800 28px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 180, 315);

  ctx.fillStyle = '#475569';
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillText(subtitle, 180, 355);

  ctx.fillStyle = accent;
  ctx.fillRect(110, 386, 140, 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  registry.push(tex);
  return tex;
}

function createCredentialTexture(
  heading: string,
  subheading: string,
  maxAnisotropy: number,
  registry: THREE.Texture[]
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 288;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#faf6ed';
  ctx.fillRect(0, 0, 384, 288);

  ctx.strokeStyle = '#b48a46';
  ctx.lineWidth = 5;
  ctx.strokeRect(16, 16, 352, 256);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(24, 24, 336, 240);

  ctx.fillStyle = '#1e293b';
  ctx.font = '700 22px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(heading, 192, 82);

  ctx.fillStyle = '#475569';
  ctx.font = '500 15px system-ui, sans-serif';
  ctx.fillText(subheading, 192, 116);

  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(68, 148, 248, 5);
  ctx.fillRect(88, 168, 208, 5);
  ctx.fillRect(108, 188, 168, 5);

  // Gold seal
  ctx.beginPath();
  ctx.arc(298, 218, 22, 0, Math.PI * 2);
  ctx.fillStyle = '#d97706';
  ctx.fill();
  ctx.strokeStyle = '#fef3c7';
  ctx.lineWidth = 2;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  registry.push(tex);
  return tex;
}

function createClockFaceTexture(
  maxAnisotropy: number,
  registry: THREE.Texture[]
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(128, 128, 124, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 12; i += 1) {
    const ang = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const x1 = 128 + Math.cos(ang) * 94;
    const y1 = 128 + Math.sin(ang) * 94;
    const x2 = 128 + Math.cos(ang) * 110;
    const y2 = 128 + Math.sin(ang) * 110;
    ctx.strokeStyle = i % 3 === 0 ? '#0f172a' : '#64748b';
    ctx.lineWidth = i % 3 === 0 ? 5 : 2.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  // Hour & Minute hands (~10:10)
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.lineTo(84, 92);
  ctx.stroke();

  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.lineTo(182, 76);
  ctx.stroke();

  ctx.fillStyle = '#b45309';
  ctx.beginPath();
  ctx.arc(128, 128, 7, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  registry.push(tex);
  return tex;
}

function createExitSignTexture(
  maxAnisotropy: number,
  registry: THREE.Texture[]
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#059669';
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = '#ecfdf5';
  ctx.lineWidth = 4;
  ctx.strokeRect(5, 5, 246, 86);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 44px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('EXIT', 128, 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  registry.push(tex);
  return tex;
}

function createAreaBannerTexture(label: string, tagline: string, accentHex: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const hex = `#${accentHex.toString(16).padStart(6, '0')}`;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 1024, 256);

  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, 28, 256);
  ctx.fillRect(996, 0, 28, 256);

  ctx.strokeStyle = hex;
  ctx.lineWidth = 6;
  ctx.strokeRect(16, 16, 992, 224);

  const labelSize = fitCanvasFontSize(ctx, label, 900, 800, 52, 32);
  ctx.fillStyle = '#f8fafc';
  ctx.font = `800 ${labelSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(label, 512, 108, 900);

  const taglineSize = fitCanvasFontSize(ctx, tagline, 900, 600, 34, 22);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = `600 ${taglineSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillText(tagline, 512, 182, 900);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildDetailedWindow(
  x: number,
  z: number,
  rotY: number,
  walnutMat: THREE.Material,
  metalMat: THREE.Material,
  brassMat: THREE.Material,
  drapeMat: THREE.Material
): THREE.Group {
  const win = new THREE.Group();
  win.position.set(x, 0, z);
  win.rotation.y = rotY;

  // Sunlit outdoor sky/foliage backing plate inside frame depth
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0xbae6fd,
    emissiveIntensity: 0.48,
    roughness: 0.14,
    metalness: 0.12,
  });

  const outerFrame = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.1, 0.18), metalMat);
  outerFrame.position.y = 2.62;
  const pane = new THREE.Mesh(new THREE.BoxGeometry(4.36, 1.84, 0.2), glassMat);
  pane.position.y = 2.62;
  win.add(outerFrame, pane);

  // Mullions (2 vertical, 1 horizontal transom bar)
  [-1.45, 0, 1.45].forEach((mx) => {
    const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.9, 0.22), metalMat);
    vBar.position.set(mx, 2.62, 0);
    win.add(vBar);
  });
  const hBar = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.06, 0.22), metalMat);
  hBar.position.set(0, 3.05, 0);
  win.add(hBar);

  // Oak window sill
  const sill = new THREE.Mesh(new THREE.BoxGeometry(4.92, 0.1, 0.34), walnutMat);
  sill.position.set(0, 1.54, 0.1);
  sill.castShadow = true;
  win.add(sill);

  // Brass curtain rod + finials
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 5.2, 10), brassMat);
  rod.rotation.z = Math.PI / 2;
  rod.position.set(0, 3.82, 0.18);
  win.add(rod);

  [-2.62, 2.62].forEach((fx) => {
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), brassMat);
    finial.position.set(fx, 3.82, 0.18);
    win.add(finial);
  });

  // Side pleated curtains
  [-2.22, 2.22].forEach((cx) => {
    for (let fold = -1; fold <= 1; fold += 1) {
      const drape = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.55, 10), drapeMat);
      drape.position.set(cx + fold * 0.11, 2.52, 0.18);
      drape.castShadow = true;
      win.add(drape);
    }
  });

  return win;
}

function buildWallSconce(
  x: number,
  y: number,
  z: number,
  rotY: number,
  brassMat: THREE.Material
): THREE.Group {
  const sconce = new THREE.Group();
  sconce.position.set(x, y, z);
  sconce.rotation.y = rotY;

  const backplate = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 14), brassMat);
  backplate.rotation.x = Math.PI / 2;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.16), brassMat);
  arm.position.set(0, -0.02, 0.08);
  const shade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.105, 0.24, 14),
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xfde68a,
      emissiveIntensity: 0.9,
      roughness: 0.35,
    })
  );
  shade.position.set(0, 0.09, 0.15);
  sconce.add(backplate, arm, shade);
  return sconce;
}

function buildFramedArt(
  x: number,
  y: number,
  z: number,
  rotY: number,
  w: number,
  h: number,
  tex: THREE.Texture,
  frameMat: THREE.Material
): THREE.Group {
  const frame = new THREE.Group();
  frame.position.set(x, y, z);
  frame.rotation.y = rotY;

  const border = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, h + 0.12, 0.05), frameMat);
  border.castShadow = true;
  const matBoard = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.02, h + 0.02, 0.058),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.88 })
  );
  const art = new THREE.Mesh(
    new THREE.PlaneGeometry(w - 0.08, h - 0.08),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.02 })
  );
  art.position.z = 0.032;

  frame.add(border, matBoard, art);
  return frame;
}

function buildIndoorPlant(x: number, z: number, scale = 1): THREE.Group {
  const plant = new THREE.Group();
  plant.position.set(x, 0, z);
  plant.scale.setScalar(scale);

  const standMat = new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.72, metalness: 0.05 });
  const potMat = new THREE.MeshStandardMaterial({ color: 0xf1ece1, roughness: 0.58, metalness: 0.04 });
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.95 });
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x5c4028, roughness: 0.9 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f7d4d, roughness: 0.65, metalness: 0.04 });

  // Wooden 4-leg plant stand
  for (let i = 0; i < 4; i += 1) {
    const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.018, 0.3, 8), standMat);
    leg.position.set(Math.cos(ang) * 0.22, 0.15, Math.sin(ang) * 0.22);
    plant.add(leg);
  }

  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.46, 16), potMat);
  pot.position.y = 0.41;
  pot.castShadow = true;
  pot.receiveShadow = true;

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.275, 0.025, 8, 20), potMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.64;

  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.04, 14), soilMat);
  soil.position.y = 0.62;

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.72, 8), stemMat);
  trunk.position.y = 0.96;
  trunk.castShadow = true;

  plant.add(pot, rim, soil, trunk);

  const leafCoords: [number, number, number, number, number][] = [
    [0, 1.38, 0, 0.28, 0],
    [0.19, 1.24, 0.1, 0.24, 0.4],
    [-0.18, 1.18, 0.14, 0.23, -0.5],
    [0.12, 1.06, -0.18, 0.22, 0.6],
    [-0.14, 0.96, -0.14, 0.21, -0.4],
    [0.05, 1.48, -0.06, 0.2, 0.2],
  ];
  leafCoords.forEach(([lx, ly, lz, rad, tilt]) => {
    const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 1), leafMat);
    leaf.position.set(lx, ly, lz);
    leaf.scale.set(1.15, 0.72, 1.15);
    leaf.rotation.z = tilt;
    leaf.castShadow = true;
    plant.add(leaf);
  });

  return plant;
}

function buildDetailedBookshelf(
  x: number,
  z: number,
  rotY: number,
  woodMat: THREE.Material,
  brassMat: THREE.Material
): THREE.Group {
  const shelf = new THREE.Group();
  shelf.position.set(x, 0, z);
  shelf.rotation.y = rotY;

  const back = new THREE.Mesh(new THREE.BoxGeometry(2.24, 2.56, 0.08), woodMat);
  back.position.set(0, 1.28, -0.2);
  back.castShadow = true;

  const left = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.56, 0.46), woodMat);
  left.position.set(-1.07, 1.28, 0);
  const right = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.56, 0.46), woodMat);
  right.position.set(1.07, 1.28, 0);
  const crown = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.12, 0.52), woodMat);
  crown.position.set(0, 2.58, 0.02);
  crown.castShadow = true;
  shelf.add(back, left, right, crown);

  [0.12, 0.74, 1.36, 1.98, 2.5].forEach((sy) => {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.07, 0.44), woodMat);
    plank.position.set(0, sy, 0);
    plank.castShadow = true;
    shelf.add(plank);
  });

  // Woven storage baskets on lowest shelf
  const basketMat = new THREE.MeshStandardMaterial({ color: 0xc2a886, roughness: 0.9 });
  [-0.56, 0.56].forEach((bx) => {
    const basket = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.36, 0.36), basketMat);
    basket.position.set(bx, 0.33, 0.02);
    basket.castShadow = true;
    const tag = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.02), brassMat);
    tag.position.set(bx, 0.35, 0.21);
    shelf.add(basket, tag);
  });

  // Books & vertical file binders across middle shelves
  const bookColors = [0x1d4ed8, 0xb45309, 0x047857, 0xbe123c, 0x334155, 0x6d28d9];
  [0.78, 1.4].forEach((by, rowIdx) => {
    for (let b = 0; b < 7; b += 1) {
      const h = 0.34 + ((b * 7 + rowIdx * 3) % 4) * 0.04;
      const w = 0.13 + (b % 2) * 0.03;
      const book = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, 0.26),
        new THREE.MeshStandardMaterial({
          color: bookColors[(b + rowIdx * 2) % bookColors.length],
          roughness: 0.62,
        })
      );
      book.position.set(-0.82 + b * 0.23, by + h / 2, 0.02);
      if (b === 6 && rowIdx === 0) {
        book.rotation.z = 0.18;
        book.position.x -= 0.05;
      }
      book.castShadow = true;
      shelf.add(book);
    }
  });

  // Top open shelf: decorative ceramic vase + globe + stacked manuals
  const vase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.12, 0.3, 12),
    new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.35, metalness: 0.08 })
  );
  vase.position.set(-0.62, 2.17, 0.02);
  const stack1 = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.08, 0.28),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65 })
  );
  stack1.position.set(0.48, 2.05, 0.02);
  const stack2 = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.07, 0.24),
    new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.65 })
  );
  stack2.position.set(0.46, 2.13, 0.02);
  shelf.add(vase, stack1, stack2);

  return shelf;
}

function buildLateralFilingCabinet(
  x: number,
  z: number,
  woodMat: THREE.Material,
  metalMat: THREE.Material,
  brassMat: THREE.Material
): THREE.Group {
  const cab = new THREE.Group();
  cab.position.set(x, 0, z);

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.96, 0.56), woodMat);
  body.position.y = 0.48;
  body.castShadow = true;
  body.receiveShadow = true;
  cab.add(body);

  [0.26, 0.68].forEach((dy) => {
    const drawerFace = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.34, 0.04), metalMat);
    drawerFace.position.set(0, dy, 0.28);
    const pull = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.05), brassMat);
    pull.position.set(0, dy + 0.04, 0.31);
    cab.add(drawerFace, pull);
  });

  // Top inbox tray & small desk fern
  const tray = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.08, 0.28),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 })
  );
  tray.position.set(-0.34, 1.0, 0);
  const paper = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, 0.03, 0.22),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9 })
  );
  paper.position.set(-0.34, 1.045, 0);

  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.08, 0.16, 10),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 })
  );
  pot.position.set(0.35, 1.04, 0.02);
  const plant = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.14, 1),
    new THREE.MeshStandardMaterial({ color: 0x2f855a, roughness: 0.75 })
  );
  plant.position.set(0.35, 1.18, 0.02);

  cab.add(tray, paper, pot, plant);
  return cab;
}

function buildDisplayCabinet(
  x: number,
  z: number,
  woodMat: THREE.Material,
  brassMat: THREE.Material
): THREE.Group {
  const cab = new THREE.Group();
  cab.position.set(x, 0, z);

  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.84, 0.54), woodMat);
  lower.position.y = 0.42;
  lower.castShadow = true;
  cab.add(lower);

  const upperBack = new THREE.Mesh(new THREE.BoxGeometry(1.26, 1.48, 0.06), woodMat);
  upperBack.position.set(0, 1.58, -0.22);
  const upperLeft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.48, 0.48), woodMat);
  upperLeft.position.set(-0.59, 1.58, 0);
  const upperRight = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.48, 0.48), woodMat);
  upperRight.position.set(0.59, 1.58, 0);
  const upperTop = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.1, 0.52), woodMat);
  upperTop.position.set(0, 2.34, 0);
  const midShelf = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.05, 0.44), woodMat);
  midShelf.position.set(0, 1.58, 0);
  cab.add(upperBack, upperLeft, upperRight, upperTop, midShelf);

  // Subtle glass doors
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    transparent: true,
    opacity: 0.24,
    roughness: 0.1,
    metalness: 0.2,
    depthWrite: false,
  });
  const glassFront = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.4, 0.02), glassMat);
  glassFront.position.set(0, 1.58, 0.22);
  cab.add(glassFront);

  // Award plaque + folders inside
  const plaqueBase = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.14), woodMat);
  plaqueBase.position.set(-0.26, 1.63, 0);
  const plaqueTop = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.28, 0.04), brassMat);
  plaqueTop.position.set(-0.26, 1.79, 0);
  cab.add(plaqueBase, plaqueTop);

  [0x0f766e, 0x1d4ed8, 0xd97706].forEach((col, i) => {
    const binder = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.34, 0.26),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.6 })
    );
    binder.position.set(0.18 + i * 0.12, 1.03, 0);
    cab.add(binder);
  });

  return cab;
}

function buildWaitingSofa(
  x: number,
  z: number,
  rotY: number,
  woodMat: THREE.Material
): { group: THREE.Group; pillowMat: THREE.MeshStandardMaterial } {
  const sofa = new THREE.Group();
  sofa.position.set(x, 0, z);
  sofa.rotation.y = rotY;

  const fabricMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85, metalness: 0.02 });
  const pillowMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.82, metalness: 0.02 });

  // Base wooden frame & legs
  const frame = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.14, 0.86), woodMat);
  frame.position.y = 0.24;
  frame.castShadow = true;
  sofa.add(frame);

  [
    [-1.1, -0.34],
    [1.1, -0.34],
    [-1.1, 0.34],
    [1.1, 0.34],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.025, 0.18, 8), woodMat);
    leg.position.set(lx, 0.09, lz);
    sofa.add(leg);
  });

  // 3 seat cushions & 3 backrest cushions
  [-0.76, 0, 0.76].forEach((cx) => {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.73, 0.16, 0.74), fabricMat);
    seat.position.set(cx, 0.39, 0.04);
    seat.castShadow = true;
    seat.receiveShadow = true;

    const back = new THREE.Mesh(new THREE.BoxGeometry(0.73, 0.46, 0.18), fabricMat);
    back.position.set(cx, 0.66, -0.31);
    back.rotation.x = -0.1;
    back.castShadow = true;
    sofa.add(seat, back);
  });

  // Wooden armrests
  [-1.18, 1.18].forEach((ax) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 0.82), woodMat);
    arm.position.set(ax, 0.48, 0);
    arm.castShadow = true;
    sofa.add(arm);
  });

  // Accent throw pillows
  [-0.9, 0.9].forEach((px, i) => {
    const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.12), pillowMat);
    pillow.position.set(px, 0.56, -0.14);
    pillow.rotation.z = i === 0 ? 0.22 : -0.22;
    pillow.rotation.y = i === 0 ? 0.25 : -0.25;
    pillow.castShadow = true;
    sofa.add(pillow);
  });

  return { group: sofa, pillowMat };
}

function buildWaterDispenser(x: number, z: number): THREE.Group {
  const unit = new THREE.Group();
  unit.position.set(x, 0, z);
  unit.rotation.y = -Math.PI / 2;

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.42, metalness: 0.08 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.25 });
  const jugMat = new THREE.MeshPhysicalMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.65,
    roughness: 0.12,
    metalness: 0.05,
  });

  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.98, 0.42), bodyMat);
  cabinet.position.y = 0.49;
  cabinet.castShadow = true;
  cabinet.receiveShadow = true;

  const recess = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.08), darkMat);
  recess.position.set(0, 0.78, 0.19);
  const hotTap = new THREE.Mesh(
    new THREE.BoxGeometry(0.03, 0.05, 0.05),
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 })
  );
  hotTap.position.set(-0.06, 0.83, 0.23);
  const coldTap = new THREE.Mesh(
    new THREE.BoxGeometry(0.03, 0.05, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.4 })
  );
  coldTap.position.set(0.06, 0.83, 0.23);

  const jug = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.46, 16), jugMat);
  jug.position.y = 1.24;
  const jugCap = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.16, 0.08, 16), jugMat);
  jugCap.position.y = 1.0;

  const cupTube = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.34, 12), darkMat);
  cupTube.position.set(0.24, 0.82, 0);

  unit.add(cabinet, recess, hotTap, coldTap, jug, jugCap, cupTube);
  return unit;
}

function buildBrochureCredenza(
  x: number,
  z: number,
  woodMat: THREE.Material
): THREE.Group {
  const cred = new THREE.Group();
  cred.position.set(x, 0, z);
  cred.rotation.y = Math.PI / 2;

  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.86, 0.56), woodMat);
  cabinet.position.y = 0.43;
  cabinet.castShadow = true;
  cabinet.receiveShadow = true;
  cred.add(cabinet);

  // Brochure rack on top
  const rackMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.4 });
  const rackBack = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.38, 0.04), rackMat);
  rackBack.position.set(-0.35, 1.05, -0.08);
  rackBack.rotation.x = -0.18;
  cred.add(rackBack);

  const leafletCols = [0x3b82f6, 0x10b981, 0xf59e0b, 0x8b5cf6];
  leafletCols.forEach((col, i) => {
    const leaflet = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.26, 0.03),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.7 })
    );
    leaflet.position.set(-0.68 + i * 0.22, 1.04, -0.04);
    leaflet.rotation.x = -0.18;
    cred.add(leaflet);
  });

  // Stack of resource booklets on the other side
  [0xe2e8f0, 0xbae6fd, 0xfef3c7].forEach((col, i) => {
    const booklet = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.04, 0.24),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.75 })
    );
    booklet.position.set(0.55, 0.88 + i * 0.042, 0.04);
    booklet.rotation.y = (i - 1) * 0.08;
    cred.add(booklet);
  });

  return cred;
}

function buildResourceStand(x: number, z: number, woodMat: THREE.Material): THREE.Group {
  const stand = new THREE.Group();
  stand.position.set(x, 0, z);
  stand.rotation.y = Math.PI;

  const metalMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.5 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 0.36), metalMat);
  base.position.y = 0.03;
  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.54, 1.25, 0.05), woodMat);
  spine.position.set(0, 0.68, -0.06);
  spine.rotation.x = -0.14;
  spine.castShadow = true;
  stand.add(base, spine);

  const cardCols = [0x2563eb, 0x059669, 0xd97706];
  [0.52, 0.86, 1.18].forEach((py, r) => {
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.09), metalMat);
    pocket.position.set(0, py, -0.02 + r * 0.04);
    stand.add(pocket);

    for (let c = -1; c <= 1; c += 2) {
      const sheet = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.24, 0.02),
        new THREE.MeshStandardMaterial({ color: cardCols[(r + (c > 0 ? 1 : 0)) % cardCols.length], roughness: 0.75 })
      );
      sheet.position.set(c * 0.12, py + 0.11, -0.01 + r * 0.04);
      sheet.rotation.x = -0.14;
      stand.add(sheet);
    }
  });

  return stand;
}

function buildSanitizerPedestal(x: number, z: number): THREE.Group {
  const ped = new THREE.Group();
  ped.position.set(x, 0, z);

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.36, metalness: 0.6 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.04, 16), steelMat);
  base.position.y = 0.02;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.08, 12), steelMat);
  pole.position.y = 0.56;
  pole.castShadow = true;
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.2), steelMat);
  tray.position.y = 1.1;

  const bottle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.06, 0.19, 12),
    new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.25, metalness: 0.05 })
  );
  bottle.position.y = 1.21;
  const pump = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.015, 0.05, 8),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
  );
  pump.position.y = 1.33;

  ped.add(base, pole, tray, bottle, pump);
  return ped;
}

export function buildRoomInteriorGroup(maxAnisotropy: number): RoomInterior {
  const group = new THREE.Group();
  const textures: THREE.Texture[] = [];

  const floorTex = createWoodPlankFloorTexture(maxAnisotropy, textures);
  const wallTex = createWallPlasterTexture(maxAnisotropy, textures);
  const walnutTex = createWalnutTexture(maxAnisotropy, textures);
  const rugTex = createAreaRugTexture(maxAnisotropy, textures);
  const runnerTex = createRunnerTexture(maxAnisotropy, textures);
  const clipboardTex = createClipboardSheetTexture(maxAnisotropy, textures);
  const corkTex = createCorkBoardTexture(maxAnisotropy, textures);
  const clockTex = createClockFaceTexture(maxAnisotropy, textures);
  const exitSignTex = createExitSignTexture(maxAnisotropy, textures);

  const diploma1Tex = createCredentialTexture(
    'ETHICAL COUNSELING',
    'Accredited Guidance Practicum',
    maxAnisotropy,
    textures
  );
  const diploma2Tex = createCredentialTexture(
    'CLIENT CARE CHARTER',
    'Dignity · Privacy · Respect',
    maxAnisotropy,
    textures
  );
  const posterSafeTex = createWallPosterTexture(
    'SAFE SPACE',
    'Listen Without Judgment',
    '#2563eb',
    '#eff6ff',
    '#dbeafe',
    maxAnisotropy,
    textures
  );
  const posterValuesTex = createWallPosterTexture(
    'ETHOS GUIDE',
    'Integrity · Care · Confidentiality',
    '#0d9488',
    '#f0fdfa',
    '#ccfbf1',
    maxAnisotropy,
    textures
  );
  const posterBotanicalTex = createWallPosterTexture(
    'MINDFUL PAUSE',
    'Clarity · Balance · Support',
    '#d97706',
    '#fffbeb',
    '#fef3c7',
    maxAnisotropy,
    textures
  );

  // Shared PBR Materials
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: wallTex,
    roughness: 0.88,
    metalness: 0.02,
  });
  const wainscotMat = new THREE.MeshStandardMaterial({
    color: 0xd6cfc2,
    roughness: 0.72,
    metalness: 0.04,
  });
  const walnutMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: walnutTex,
    roughness: 0.48,
    metalness: 0.06,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.44,
    metalness: 0.25,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd4a359,
    roughness: 0.28,
    metalness: 0.78,
  });
  const drapeMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.9,
    metalness: 0.02,
  });

  // 1. Floor (18m x 14m) + Baseboard Skirting
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 14),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.64, metalness: 0.06 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  // Area Rug under Consultation Zone (y = 0.016)
  const areaRug = new THREE.Mesh(
    new THREE.PlaneGeometry(5.8, 4.3),
    new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.92, metalness: 0.01 })
  );
  areaRug.rotation.x = -Math.PI / 2;
  areaRug.position.set(0, 0.016, -2.15);
  areaRug.receiveShadow = true;
  group.add(areaRug);

  // Aisle Queue Runner (y = 0.022, clearly above floor and rug)
  const queueRunner = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 7.2),
    new THREE.MeshStandardMaterial({ map: runnerTex, roughness: 0.88 })
  );
  queueRunner.rotation.x = -Math.PI / 2;
  queueRunner.position.set(0, 0.022, 3.6);
  queueRunner.receiveShadow = true;
  group.add(queueRunner);

  // Circular Client Spot Floor Mat (y = 0.026)
  const clientMatMesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.54, 28),
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.86 })
  );
  clientMatMesh.rotation.x = -Math.PI / 2;
  clientMatMesh.position.set(0, 0.026, -0.95);
  clientMatMesh.receiveShadow = true;
  group.add(clientMatMesh);

  // 2. Architectural Walls, Wainscot, Dado Rail & Crown Molding
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(18, 4.6, 0.3), wallMat);
  backWall.position.set(0, 2.3, -6.5);
  backWall.receiveShadow = true;
  const backWainscot = new THREE.Mesh(new THREE.BoxGeometry(17.8, 1.12, 0.34), wainscotMat);
  backWainscot.position.set(0, 0.56, -6.48);
  const backDado = new THREE.Mesh(new THREE.BoxGeometry(17.8, 0.08, 0.38), walnutMat);
  backDado.position.set(0, 1.14, -6.47);
  const backCrown = new THREE.Mesh(new THREE.BoxGeometry(17.8, 0.14, 0.38), wainscotMat);
  backCrown.position.set(0, 4.46, -6.47);
  group.add(backWall, backWainscot, backDado, backCrown);

  // Fluted Acoustic Wood Panel Backdrop behind Counselor Chair
  const slatBacking = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.15, 0.06), trimMat);
  slatBacking.position.set(0, 2.74, -6.34);
  group.add(slatBacking);
  for (let sx = -2.65; sx <= 2.65; sx += 0.22) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.11, 3.08, 0.08), walnutMat);
    slat.position.set(sx, 2.74, -6.3);
    slat.castShadow = true;
    group.add(slat);
  }

  // Area Theme Plaque mounted cleanly on the Fluted Panel below the floating Sprite
  const areaBannerMat = new THREE.MeshStandardMaterial({
    map: createAreaBannerTexture('AREA 1 · CONFIDENTIALITY', 'Privacy · Trust · Ethical Disclosure', 0xd97706),
    roughness: 0.4,
    metalness: 0.08,
  });
  const areaBannerFrame = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.72, 0.05), trimMat);
  areaBannerFrame.position.set(0, 2.48, -6.24);
  const areaBannerFace = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.62), areaBannerMat);
  areaBannerFace.position.set(0, 2.48, -6.21);
  group.add(areaBannerFrame, areaBannerFace);

  // Left & Right Side Walls + Detailed Windows
  [-9, 9].forEach((wx) => {
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4.6, 14), wallMat);
    sideWall.position.set(wx, 2.3, 0.5);
    sideWall.receiveShadow = true;
    const sideWainscot = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.12, 13.8), wainscotMat);
    sideWainscot.position.set(wx, 0.56, 0.5);
    const sideDado = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 13.8), walnutMat);
    sideDado.position.set(wx, 1.14, 0.5);
    const sideCrown = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 13.8), wainscotMat);
    sideCrown.position.set(wx, 4.46, 0.5);
    group.add(sideWall, sideWainscot, sideDado, sideCrown);

    const isLeft = wx < 0;
    const win = buildDetailedWindow(
      isLeft ? -8.84 : 8.84,
      0.2,
      isLeft ? Math.PI / 2 : -Math.PI / 2,
      walnutMat,
      trimMat,
      brassMat,
      drapeMat
    );
    group.add(win);
  });

  // Front Entrance Wall (+Z = 7.5) with Double Oak & Frosted-Glass Door + EXIT Sign
  [-5.25, 5.25].forEach((fx) => {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(7.5, 4.6, 0.3), wallMat);
    seg.position.set(fx, 2.3, 7.5);
    const segWainscot = new THREE.Mesh(new THREE.BoxGeometry(7.35, 1.12, 0.34), wainscotMat);
    segWainscot.position.set(fx, 0.56, 7.48);
    const segDado = new THREE.Mesh(new THREE.BoxGeometry(7.35, 0.08, 0.38), walnutMat);
    segDado.position.set(fx, 1.14, 7.47);
    group.add(seg, segWainscot, segDado);
  });

  const headerWall = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.38, 0.3), wallMat);
  headerWall.position.set(0, 3.91, 7.5);
  const doorOuterTrim = new THREE.Mesh(new THREE.BoxGeometry(3.22, 3.3, 0.36), walnutMat);
  doorOuterTrim.position.set(0, 1.65, 7.48);

  // Double Doors + Frosted Glass Panels + Brass Hardware
  const doorFrostedGlass = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    emissive: 0xbfdbfe,
    emissiveIntensity: 0.28,
    roughness: 0.25,
    metalness: 0.1,
  });
  [-0.72, 0.72].forEach((dx) => {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.36, 2.65, 0.24), walnutMat);
    leaf.position.set(dx, 1.34, 7.42);
    const glassPanel = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.55, 0.26), doorFrostedGlass);
    glassPanel.position.set(dx, 1.68, 7.41);
    const kickPlate = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.26, 0.26), brassMat);
    kickPlate.position.set(dx, 0.14, 7.41);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.1), brassMat);
    handle.position.set(dx > 0 ? dx - 0.52 : dx + 0.52, 1.15, 7.26);
    group.add(leaf, glassPanel, kickPlate, handle);
  });

  const transomGlass = new THREE.Mesh(new THREE.BoxGeometry(2.84, 0.42, 0.26), doorFrostedGlass);
  transomGlass.position.set(0, 2.98, 7.42);
  const doorCenterMullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.16, 0.28), trimMat);
  doorCenterMullion.position.set(0, 1.6, 7.41);

  // Illuminated Green EXIT Sign Box above Doorway
  const exitBox = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.24, 0.12), trimMat);
  exitBox.position.set(0, 3.52, 7.3);
  const exitFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.6, 0.2),
    new THREE.MeshStandardMaterial({
      map: exitSignTex,
      emissive: 0x10b981,
      emissiveIntensity: 0.65,
      roughness: 0.3,
    })
  );
  exitFace.rotation.y = Math.PI;
  exitFace.position.set(0, 3.52, 7.23);

  group.add(headerWall, doorOuterTrim, transomGlass, doorCenterMullion, exitBox, exitFace);

  // Ceiling Timber Beams + Subtle Recessed Linear Light Strips (y = 4.48, stays above camera bounds!)
  [-3.2, 0.8, 4.8].forEach((bz) => {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(17.8, 0.22, 0.28), walnutMat);
    beam.position.set(0, 4.48, bz);
    group.add(beam);

    const lightStrip = new THREE.Mesh(
      new THREE.BoxGeometry(10.5, 0.04, 0.12),
      new THREE.MeshStandardMaterial({
        color: 0xfffbeb,
        emissive: 0xfef3c7,
        emissiveIntensity: 0.9,
        roughness: 0.2,
      })
    );
    lightStrip.position.set(0, 4.36, bz);
    group.add(lightStrip);
  });

  // Soft Shadow-Free Indoor Warm Lighting
  const indoorCeilingFill = new THREE.PointLight(0xfff5e4, 0.75, 22, 1.4);
  indoorCeilingFill.position.set(0, 3.85, -0.5);
  group.add(indoorCeilingFill);

  const deskAccentLight = new THREE.PointLight(0xfde68a, 0.65, 6.5, 1.6);
  deskAccentLight.position.set(0.88, 1.55, -2.3);
  group.add(deskAccentLight);

  // 3. Executive Counselor Desk (at z = -2.4)
  const deskGroup = new THREE.Group();
  deskGroup.position.set(0, 0, -2.4);

  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(2.84, 0.09, 1.16), walnutMat);
  deskTop.position.y = 0.78;
  deskTop.castShadow = true;
  deskTop.receiveShadow = true;

  const modestyPanel = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.64, 0.08), walnutMat);
  modestyPanel.position.set(0, 0.42, 0.44);
  modestyPanel.castShadow = true;

  // Twin 3-Drawer Pedestals
  [-1.02, 1.02].forEach((px) => {
    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.72, 0.98), walnutMat);
    ped.position.set(px, 0.37, 0);
    ped.castShadow = true;
    ped.receiveShadow = true;
    deskGroup.add(ped);

    [0.16, 0.38, 0.6].forEach((dy) => {
      const face = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.03), trimMat);
      face.position.set(px, dy, -0.5);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.04), brassMat);
      handle.position.set(px, dy, -0.52);
      deskGroup.add(face, handle);
    });
  });

  // Leather Desk Blotter Pad (Center)
  const blotter = new THREE.Mesh(
    new THREE.BoxGeometry(1.06, 0.015, 0.56),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.05 })
  );
  blotter.position.set(0, 0.832, -0.08);
  deskGroup.add(deskTop, modestyPanel, blotter);

  // Desk Props (Left Side: Clipboard + Open Folder + Pen Cup + Mug)
  const clipBase = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.018, 0.44), walnutMat);
  clipBase.position.set(-0.56, 0.836, -0.14);
  clipBase.rotation.y = 0.14;
  const clipPaper = new THREE.Mesh(
    new THREE.PlaneGeometry(0.28, 0.37),
    new THREE.MeshStandardMaterial({ map: clipboardTex, roughness: 0.85 })
  );
  clipPaper.rotation.x = -Math.PI / 2;
  clipPaper.rotation.z = -0.14;
  clipPaper.position.set(-0.56, 0.848, -0.14);
  const clipClamp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.022, 0.04), brassMat);
  clipClamp.position.set(-0.59, 0.855, -0.32);
  clipClamp.rotation.y = 0.14;

  const penCup = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.044, 0.12, 12), trimMat);
  penCup.position.set(-0.96, 0.885, -0.22);
  [
    [-0.015, 0.01, 0.1, 0x2563eb],
    [0.015, -0.01, -0.12, 0x059669],
    [0, 0.015, 0.06, 0xd97706],
  ].forEach(([ox, oz, tilt, col]) => {
    const pen = new THREE.Mesh(
      new THREE.CylinderGeometry(0.006, 0.006, 0.16, 6),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 })
    );
    pen.position.set(-0.96 + ox, 0.96, -0.22 + oz);
    pen.rotation.z = tilt;
    deskGroup.add(pen);
  });

  const coaster = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.065, 0.012, 14),
    new THREE.MeshStandardMaterial({ color: 0xb9895b, roughness: 0.9 })
  );
  coaster.position.set(-1.08, 0.831, 0.12);
  const mug = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.044, 0.11, 14),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 })
  );
  mug.position.set(-1.08, 0.892, 0.12);
  const coffee = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 0.01, 12),
    new THREE.MeshStandardMaterial({ color: 0x4a2c18, roughness: 0.2 })
  );
  coffee.position.set(-1.08, 0.942, 0.12);
  deskGroup.add(clipBase, clipPaper, clipClamp, penCup, coaster, mug, coffee);

  // Desk Props (Right Side: Banker Lamp + Tissue Box + Stacked Books + Nameplate)
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.035, 16), brassMat);
  lampBase.position.set(1.06, 0.842, -0.18);
  const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.38, 10), brassMat);
  lampStem.position.set(1.06, 1.04, -0.18);
  const lampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.18, 8), brassMat);
  lampArm.rotation.z = 0.9;
  lampArm.position.set(0.99, 1.24, -0.16);
  const lampShadeMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.38,
    metalness: 0.15,
  });
  const lampShade = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.16, 16), lampShadeMat);
  lampShade.position.set(0.92, 1.24, -0.14);
  lampShade.rotation.z = 0.25;
  const lampBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.045, 10, 10),
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xfbbf24,
      emissiveIntensity: 1.2,
    })
  );
  lampBulb.position.set(0.92, 1.18, -0.14);

  // Tissue Box (counseling room essential!)
  const tissueBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.1, 0.13),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65 })
  );
  tissueBox.position.set(0.76, 0.875, 0.22);
  const tissueFold = new THREE.Mesh(
    new THREE.ConeGeometry(0.045, 0.07, 5),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 })
  );
  tissueFold.position.set(0.76, 0.945, 0.22);

  // Stacked Reference Manuals
  const book1 = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.045, 0.34),
    new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.6 })
  );
  book1.position.set(1.06, 0.848, 0.2);
  book1.rotation.y = -0.12;
  const book2 = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.04, 0.31),
    new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.6 })
  );
  book2.position.set(1.05, 0.89, 0.2);
  book2.rotation.y = -0.05;

  // Nameplate
  const nameplateBase = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.04, 0.1), walnutMat);
  nameplateBase.position.set(0.36, 0.845, 0.38);
  const nameplateFace = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.09, 0.04), brassMat);
  nameplateFace.position.set(0.36, 0.895, 0.38);
  nameplateFace.rotation.x = 0.2;

  deskGroup.add(
    lampBase,
    lampStem,
    lampArm,
    lampShade,
    lampBulb,
    tissueBox,
    tissueFold,
    book1,
    book2,
    nameplateBase,
    nameplateFace
  );
  group.add(deskGroup);

  // 4. Ergonomic Swivel Counselor Chair (at z = -3.65)
  const chairGroup = new THREE.Group();
  chairGroup.position.set(0, 0, -3.65);
  const cushionMat = new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.68, metalness: 0.05 });

  const basePole = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 0.4, 12), trimMat);
  basePole.position.y = 0.25;
  chairGroup.add(basePole);
  for (let i = 0; i < 5; i += 1) {
    const ang = (i / 5) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.035, 0.34), trimMat);
    spoke.position.set(Math.sin(ang) * 0.16, 0.07, Math.cos(ang) * 0.16);
    spoke.rotation.y = ang;
    const caster = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.03, 10), trimMat);
    caster.rotation.z = Math.PI / 2;
    caster.position.set(Math.sin(ang) * 0.31, 0.028, Math.cos(ang) * 0.31);
    chairGroup.add(spoke, caster);
  }

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.1, 0.6), cushionMat);
  seat.position.y = 0.48;
  seat.castShadow = true;
  const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.66, 0.09), cushionMat);
  backrest.position.set(0, 0.86, -0.25);
  backrest.castShadow = true;
  [-0.33, 0.33].forEach((ax) => {
    const armSupport = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.22, 0.05), trimMat);
    armSupport.position.set(ax, 0.58, 0);
    const armPad = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.04, 0.34), trimMat);
    armPad.position.set(ax, 0.69, 0.02);
    chairGroup.add(armSupport, armPad);
  });
  chairGroup.add(seat, backrest);
  group.add(chairGroup);

  // 5. Back Wall Furniture & Framed Credentials
  group.add(buildDetailedBookshelf(-6.65, -5.85, 0, walnutMat, brassMat));
  group.add(buildDetailedBookshelf(6.65, -5.85, 0, walnutMat, brassMat));
  group.add(buildLateralFilingCabinet(-4.25, -5.82, walnutMat, trimMat, brassMat));
  group.add(buildDisplayCabinet(4.25, -5.82, walnutMat, brassMat));

  group.add(buildWallSconce(-3.45, 2.55, -6.34, 0, brassMat));
  group.add(buildWallSconce(3.45, 2.55, -6.34, 0, brassMat));
  group.add(buildFramedArt(-4.45, 2.38, -6.32, 0, 1.05, 0.78, diploma1Tex, walnutMat));
  group.add(buildFramedArt(4.45, 2.38, -6.32, 0, 1.05, 0.78, diploma2Tex, walnutMat));

  // 6. Left Wall Details: Bulletin Board, Clock, Reference Credenza & Plants
  group.add(buildFramedArt(-8.82, 2.28, -4.1, Math.PI / 2, 1.95, 1.24, corkTex, walnutMat));

  const clockRim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 24), brassMat);
  clockRim.rotation.z = Math.PI / 2;
  clockRim.position.set(-8.82, 3.32, -2.15);
  const clockFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.28, 24),
    new THREE.MeshStandardMaterial({ map: clockTex, roughness: 0.4 })
  );
  clockFace.rotation.y = Math.PI / 2;
  clockFace.position.set(-8.785, 3.32, -2.15);
  group.add(clockRim, clockFace);

  group.add(buildBrochureCredenza(-8.2, 3.85, walnutMat));
  group.add(buildFramedArt(-8.82, 2.45, 3.85, Math.PI / 2, 0.92, 1.22, posterBotanicalTex, walnutMat));

  // 7. Right Wall Details: Sofa Lounge, Side Table, Water Dispenser & Art
  const { group: sofaGroup, pillowMat } = buildWaitingSofa(8.05, 0.2, -Math.PI / 2, walnutMat);
  group.add(sofaGroup);

  // Small Side Table beside Sofa (x = 8.1, z = 2.05)
  const sideTable = new THREE.Group();
  sideTable.position.set(8.1, 0, 2.05);
  const stTop = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.04, 18), walnutMat);
  stTop.position.y = 0.56;
  stTop.castShadow = true;
  const stPole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.54, 10), trimMat);
  stPole.position.y = 0.28;
  const stBase = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.04, 16), trimMat);
  stBase.position.y = 0.02;
  const stLampShade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.14, 0.18, 14),
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xfde68a,
      emissiveIntensity: 0.65,
      roughness: 0.45,
    })
  );
  stLampShade.position.y = 0.84;
  const stLampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.22, 10), brassMat);
  stLampStem.position.y = 0.68;
  sideTable.add(stTop, stPole, stBase, stLampShade, stLampStem);
  group.add(sideTable);

  group.add(buildWaterDispenser(8.2, -3.45));
  group.add(buildFramedArt(8.82, 2.4, -3.45, -Math.PI / 2, 0.92, 1.22, posterSafeTex, walnutMat));
  group.add(buildFramedArt(8.82, 2.4, 3.85, -Math.PI / 2, 0.92, 1.22, posterValuesTex, walnutMat));

  // 8. Front Wall Features (Directly visible in Seated 1st-Person View behind Client!)
  group.add(buildWallSconce(-2.15, 2.52, 7.34, Math.PI, brassMat));
  group.add(buildWallSconce(2.15, 2.52, 7.34, Math.PI, brassMat));
  group.add(buildFramedArt(-4.2, 2.38, 7.32, Math.PI, 1.0, 1.32, posterSafeTex, walnutMat));
  group.add(buildFramedArt(4.2, 2.38, 7.32, Math.PI, 1.0, 1.32, posterValuesTex, walnutMat));
  group.add(buildResourceStand(-4.2, 6.85, walnutMat));
  group.add(buildSanitizerPedestal(4.2, 6.85));

  // 9. Four Corner Indoor Fiddle-Leaf Plants
  group.add(buildIndoorPlant(-7.9, -5.5, 1.02));
  group.add(buildIndoorPlant(7.9, -5.5, 1.02));
  group.add(buildIndoorPlant(-7.9, 6.2, 0.96));
  group.add(buildIndoorPlant(7.9, 6.2, 0.96));

  // Room Header Sign on Back Wall
  const signCanvas = createSignCanvas('Consultation Room', 'rgba(15, 23, 42, 0.88)', '#3b82f6');
  const signTex = new THREE.CanvasTexture(signCanvas);
  signTex.colorSpace = THREE.SRGBColorSpace;
  const roomHeaderSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: signTex, depthTest: false, transparent: true })
  );
  const initialHeaderHeight = 0.88;
  roomHeaderSprite.scale.set(
    Math.min(9.4, (signCanvas.width / signCanvas.height) * initialHeaderHeight),
    initialHeaderHeight,
    1
  );
  roomHeaderSprite.position.set(0, 3.55, -6.08);
  group.add(roomHeaderSprite);

  // Animated Floating 3D Arrow above Chair
  const guideArrow = new THREE.Group();
  guideArrow.position.set(0, 2.25, -3.65);
  const arrowMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.55,
    roughness: 0.28,
    metalness: 0.15,
  });
  const arrowTip = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.52, 16), arrowMat);
  arrowTip.rotation.x = Math.PI;
  arrowTip.position.y = -0.18;
  const arrowShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.52, 14), arrowMat);
  arrowShaft.position.y = 0.28;
  guideArrow.add(arrowTip, arrowShaft);
  group.add(guideArrow);

  const setRoomSign = (title: string, accentHex: number, roomId?: RoomId) => {
    const mat = roomHeaderSprite.material as THREE.SpriteMaterial;
    if (mat.map) mat.map.dispose();
    const borderHex = `#${accentHex.toString(16).padStart(6, '0')}`;
    const nextCanvas = createSignCanvas(title, 'rgba(15, 23, 42, 0.88)', borderHex);
    const nextTex = new THREE.CanvasTexture(nextCanvas);
    nextTex.colorSpace = THREE.SRGBColorSpace;
    mat.map = nextTex;
    mat.needsUpdate = true;
    const headerHeight = 0.88;
    const headerWidth = Math.min(9.4, (nextCanvas.width / nextCanvas.height) * headerHeight);
    roomHeaderSprite.scale.set(headerWidth, headerHeight, 1);

    const theme = roomId ? AREA_THEMES[roomId] : undefined;
    const bannerAccent = theme?.accentHex ?? accentHex;
    const bannerLabel = theme?.label ?? title.toUpperCase();
    const bannerTagline = theme?.tagline ?? 'Ethical Practice · Student Support';

    if (areaBannerMat.map) areaBannerMat.map.dispose();
    areaBannerMat.map = createAreaBannerTexture(bannerLabel, bannerTagline, bannerAccent);
    areaBannerMat.needsUpdate = true;

    lampShadeMat.color.setHex(bannerAccent);
    pillowMat.color.setHex(bannerAccent);
  };

  const deskCollider: BoxCollider = { x: 0, z: -2.4, hw: 1.46, hd: 0.62 };
  const roomColliders: BoxCollider[] = [
    deskCollider,
    // Back wall bookcases & cabinets
    { x: -6.65, z: -5.85, hw: 1.18, hd: 0.34 },
    { x: 6.65, z: -5.85, hw: 1.18, hd: 0.34 },
    { x: -4.25, z: -5.82, hw: 0.68, hd: 0.34 },
    { x: 4.25, z: -5.82, hw: 0.68, hd: 0.34 },
    // Left wall credenza
    { x: -8.2, z: 3.85, hw: 0.4, hd: 1.12 },
    // Right wall waiting lounge, side table & water dispenser
    { x: 8.05, z: 0.2, hw: 0.5, hd: 1.32 },
    { x: 8.1, z: 2.05, hw: 0.36, hd: 0.36 },
    { x: 8.2, z: -3.45, hw: 0.34, hd: 0.34 },
    // Front wall pamphlet stand & sanitizer pedestal
    { x: -4.2, z: 6.85, hw: 0.38, hd: 0.26 },
    { x: 4.2, z: 6.85, hw: 0.28, hd: 0.28 },
    // Corner plants
    { x: -7.9, z: -5.5, hw: 0.42, hd: 0.42 },
    { x: 7.9, z: -5.5, hw: 0.42, hd: 0.42 },
    { x: -7.9, z: 6.2, hw: 0.42, hd: 0.42 },
    { x: 7.9, z: 6.2, hw: 0.42, hd: 0.42 },
  ];

  // Camera stays strictly inside room walls (x=±8.85, z=-6.35..7.35) and under beams (y=4.37)
  const roomCameraBounds: CameraBox = {
    minX: -8.35,
    maxX: 8.35,
    minY: 0.42,
    maxY: 3.95,
    minZ: -5.85,
    maxZ: 6.85,
  };

  group.userData.disposeTextures = () => {
    textures.forEach((t) => t.dispose());
    if (areaBannerMat.map) areaBannerMat.map.dispose();
    const sMat = roomHeaderSprite.material as THREE.SpriteMaterial;
    if (sMat.map) sMat.map.dispose();
  };

  return {
    group,
    chairPos: new THREE.Vector3(0, 0, -3.65),
    deskPos: new THREE.Vector3(0, 0, -2.4),
    eyePos: new THREE.Vector3(0, 1.48, -3.45),
    lookAtTarget: new THREE.Vector3(0, 1.36, -0.95),
    patientSpot: new THREE.Vector3(0, 0, -0.95),
    patientExitSpot: new THREE.Vector3(6.2, 0, 3.8),
    queueSpots: [
      new THREE.Vector3(-1.35, 0, 1.25),
      new THREE.Vector3(-1.35, 0, 2.35),
      new THREE.Vector3(-1.35, 0, 3.45),
      new THREE.Vector3(-1.35, 0, 4.55),
      new THREE.Vector3(-1.35, 0, 5.65),
    ],
    guideArrow,
    deskCollider,
    roomColliders,
    roomCameraBounds,
    roomHeaderSprite,
    setRoomSign,
  };
}
