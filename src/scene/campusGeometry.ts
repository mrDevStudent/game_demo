import * as THREE from 'three';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { CAMPUS_ROOMS } from '../data/questionnaires';
import { RoomId } from '../types';
import {
  buildBroadleafTree,
  buildDetailedBuilding,
  buildGatePillar,
  buildLampPost,
  buildParkBench,
  buildPlanterHedge,
  createCampusDetailTextures,
} from './campusDetails';
import { buildRoomInteriorGroup } from './roomInteriorBuilder';

export interface BoxCollider {
  x: number;
  z: number;
  hw: number;
  hd: number;
}

export interface CameraBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface BuildingEntrance {
  roomId: RoomId;
  name: string;
  x: number;
  z: number;
  exitX: number;
  exitZ: number;
  ring: THREE.Mesh;
  beacon: THREE.Mesh;
  labelSprite: THREE.Sprite;
  updateStatusLabel: (completedCount: number, totalCount: number, completed: boolean) => void;
}

export interface RoomInterior {
  group: THREE.Group;
  chairPos: THREE.Vector3;
  deskPos: THREE.Vector3;
  eyePos: THREE.Vector3;
  lookAtTarget: THREE.Vector3;
  patientSpot: THREE.Vector3;
  patientExitSpot: THREE.Vector3;
  queueSpots: THREE.Vector3[];
  guideArrow: THREE.Group;
  deskCollider: BoxCollider;
  roomColliders: BoxCollider[];
  roomCameraBounds: CameraBox;
  roomHeaderSprite: THREE.Sprite;
  setRoomSign: (title: string, accentHex: number, roomId?: RoomId) => void;
}

export interface CampusWorld {
  campusGroup: THREE.Group;
  roomGroup: THREE.Group;
  outdoorColliders: BoxCollider[];
  outdoorCameraObstacles: CameraBox[];
  entrances: BuildingEntrance[];
  roomInterior: RoomInterior;
  dispose: () => void;
}

function createSignCanvas(
  text: string,
  bgColor: string,
  borderColor: string
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 104;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

  let fontSize = 34;
  const maxWidth = canvas.width - 48;
  while (fontSize > 20) {
    ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    if (ctx.measureText(text).width <= maxWidth) break;
    fontSize -= 2;
  }

  ctx.fillStyle = '#f8fafc';
  ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1, maxWidth);
  return canvas;
}

function createSignTexture(text: string, bgColor: string, borderColor: string): THREE.CanvasTexture {
  const canvas = createSignCanvas(text, bgColor, borderColor);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createLabelSprite(
  text: string,
  x: number,
  y: number,
  z: number,
  scale: number,
  bg = 'rgba(15, 23, 42, 0.82)',
  border = 'rgba(255, 255, 255, 0.28)'
): THREE.Sprite {
  const tex = createSignTexture(text, bg, border);
  const material = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(5.4 * scale, 1.12 * scale, 1);
  sprite.position.set(x, y, z);
  return sprite;
}

function createPavingTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#d6cfc2';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(110, 102, 88, 0.22)';
  ctx.lineWidth = 2;
  const step = 64;
  for (let y = 0; y < 256; y += step) {
    for (let x = 0; x < 256; x += step) {
      const offset = (y / step) % 2 === 0 ? 0 : step / 2;
      ctx.strokeRect((x + offset) % 256, y, step, step);
    }
  }

  for (let i = 0; i < 600; i += 1) {
    const gx = Math.random() * 256;
    const gy = Math.random() * 256;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(90,82,70,0.06)';
    ctx.fillRect(gx, gy, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createMeadowTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#74ad66';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 1200; i += 1) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(96, 152, 82, 0.32)' : 'rgba(140, 195, 118, 0.24)';
    ctx.fillRect(x, y, 3, 5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(220, 220);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function buildCompositeTree(x: number, z: number, scale: number, tintVariant: number): THREE.Group {
  const tree = new THREE.Group();
  tree.position.set(x, 0, z);
  tree.scale.setScalar(scale);

  const barkMat = new THREE.MeshStandardMaterial({ color: 0x6f4e37, roughness: 0.92, metalness: 0.02 });
  const rootFlare = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 0.55, 7), barkMat);
  rootFlare.position.y = 0.275;
  rootFlare.castShadow = true;
  tree.add(rootFlare);

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 1.7, 7), barkMat);
  trunk.position.y = 1.25;
  trunk.castShadow = true;
  tree.add(trunk);

  const leafColors = [0x3b8747, 0x459452, 0x32753f];
  const leafMat = new THREE.MeshStandardMaterial({
    color: leafColors[tintVariant % leafColors.length],
    roughness: 0.78,
    metalness: 0.02,
  });

  const tier1 = new THREE.Mesh(new THREE.ConeGeometry(1.55, 2.1, 8), leafMat);
  tier1.position.y = 2.6;
  tier1.castShadow = true;
  tier1.receiveShadow = true;

  const tier2 = new THREE.Mesh(new THREE.ConeGeometry(1.2, 1.85, 8), leafMat);
  tier2.position.y = 3.7;
  tier2.castShadow = true;

  const tier3 = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.35, 8), leafMat);
  tier3.position.y = 4.65;
  tier3.castShadow = true;

  tree.add(tier1, tier2, tier3);
  return tree;
}

export function buildCampusWorld(scene: THREE.Scene, maxAnisotropy: number): CampusWorld {
  const campusGroup = new THREE.Group();
  scene.add(campusGroup);

  const meadowTex = createMeadowTexture(maxAnisotropy);
  const pavingTex = createPavingTexture(maxAnisotropy);
  const detailTextures = createCampusDetailTextures(maxAnisotropy);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1400, 1400),
    new THREE.MeshStandardMaterial({ map: meadowTex, roughness: 0.94, metalness: 0.02 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  campusGroup.add(ground);

  const pathMat = new THREE.MeshStandardMaterial({ map: pavingTex, roughness: 0.85, metalness: 0.04 });
  const spurPathMat = new THREE.MeshStandardMaterial({
    map: detailTextures.cobblePaver,
    roughness: 0.84,
    metalness: 0.04,
  });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.88, metalness: 0.05 });

  // Main Cross Avenues
  [
    [48, 5.2],
    [5.2, 48],
  ].forEach(([w, d]) => {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.04, d + 0.4), curbMat);
    curb.position.y = 0.02;
    curb.receiveShadow = true;
    campusGroup.add(curb);

    const path = new THREE.Mesh(new THREE.PlaneGeometry(w, d), pathMat);
    path.rotation.x = -Math.PI / 2;
    path.position.y = 0.045;
    path.receiveShadow = true;
    campusGroup.add(path);
  });

  // Paved Spur Walkways connecting E-W Avenue directly to each Building's Portico Steps
  CAMPUS_ROOMS.forEach((room) => {
    const spurCenterZ = room.facingSign > 0 ? -5.6 : 5.6;
    const spurLen = 6.2;
    const spurWidth = 2.9;

    const spurCurb = new THREE.Mesh(new THREE.BoxGeometry(spurWidth + 0.36, 0.038, spurLen), curbMat);
    spurCurb.position.set(room.doorX, 0.019, spurCenterZ);
    spurCurb.receiveShadow = true;
    campusGroup.add(spurCurb);

    const spurPath = new THREE.Mesh(new THREE.PlaneGeometry(spurWidth, spurLen), spurPathMat);
    spurPath.rotation.x = -Math.PI / 2;
    spurPath.position.set(room.doorX, 0.048, spurCenterZ);
    spurPath.receiveShadow = true;
    campusGroup.add(spurPath);
  });

  // Central Quad Plaza with Compass Medallion Inlay
  const plazaPad = new THREE.Mesh(
    new THREE.CylinderGeometry(4.65, 4.75, 0.05, 40),
    new THREE.MeshStandardMaterial({
      map: detailTextures.plazaMedallion,
      roughness: 0.82,
      metalness: 0.05,
    })
  );
  plazaPad.position.y = 0.035;
  plazaPad.receiveShadow = true;
  campusGroup.add(plazaPad);

  const plazaTrim = new THREE.Mesh(new THREE.TorusGeometry(4.7, 0.13, 10, 48), curbMat);
  plazaTrim.rotation.x = Math.PI / 2;
  plazaTrim.position.y = 0.065;
  campusGroup.add(plazaTrim);

  // 4 Detailed Buildings + Entrances
  const outdoorColliders: BoxCollider[] = [];
  const outdoorCameraObstacles: CameraBox[] = [];
  const entrances: BuildingEntrance[] = [];

  CAMPUS_ROOMS.forEach((room) => {
    const built = buildDetailedBuilding(room, detailTextures);
    const signSprite = createLabelSprite(room.name, 0, 10.35, 0, 1.15);
    built.group.add(signSprite);

    campusGroup.add(built.group);
    outdoorColliders.push(built.collider, ...built.accentColliders);
    outdoorCameraObstacles.push({
      minX: room.x - 5.65,
      maxX: room.x + 5.65,
      minY: 0,
      maxY: 8.6,
      minZ: room.z - 4.65,
      maxZ: room.z + 4.65,
    });

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.45, 0.1, 10, 40),
      new THREE.MeshStandardMaterial({
        color: 0x2563eb,
        emissive: 0x2563eb,
        emissiveIntensity: 0.55,
        roughness: 0.3,
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(room.doorX, 0.08, room.doorZ);
    campusGroup.add(ring);

    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 1.2, 2.8, 24, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0x3b82f6,
        emissive: 0x2563eb,
        emissiveIntensity: 0.4,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beacon.position.set(room.doorX, 1.45, room.doorZ);
    campusGroup.add(beacon);

    const labelSprite = createLabelSprite(
      `Enter · 0/${room.questions.length}`,
      room.doorX,
      2.35,
      room.doorZ,
      0.66,
      'rgba(30, 64, 175, 0.86)',
      'rgba(147, 197, 253, 0.5)'
    );
    campusGroup.add(labelSprite);

    const updateStatusLabel = (completedCount: number, totalCount: number, completed: boolean) => {
      const mat = labelSprite.material as THREE.SpriteMaterial;
      if (mat.map) mat.map.dispose();
      const ringMat = ring.material as THREE.MeshStandardMaterial;
      const beaconMat = beacon.material as THREE.MeshStandardMaterial;

      if (completed) {
        ringMat.color.setHex(0x10b981);
        ringMat.emissive.setHex(0x10b981);
        beaconMat.color.setHex(0x10b981);
        beaconMat.opacity = 0.08;
        mat.map = createSignTexture(
          `Done · ${completedCount}/${totalCount}`,
          'rgba(6, 95, 70, 0.9)',
          'rgba(110, 231, 183, 0.6)'
        );
      } else {
        ringMat.color.setHex(0x2563eb);
        ringMat.emissive.setHex(0x2563eb);
        beaconMat.color.setHex(0x3b82f6);
        beaconMat.opacity = 0.14;
        mat.map = createSignTexture(
          `Enter · ${completedCount}/${totalCount}`,
          'rgba(30, 64, 175, 0.86)',
          'rgba(147, 197, 253, 0.5)'
        );
      }
      mat.needsUpdate = true;
    };

    entrances.push({
      roomId: room.id,
      name: room.name,
      x: room.doorX,
      z: room.doorZ,
      exitX: room.doorX,
      exitZ: room.doorZ + room.facingSign * 2.4,
      ring,
      beacon,
      labelSprite,
      updateStatusLabel,
    });
  });

  // Warm Street Lamp Posts (plaza corners + main avenues)
  const lampCoords: [number, number][] = [
    [-3.75, -3.75],
    [3.75, -3.75],
    [-3.75, 3.75],
    [3.75, 3.75],
    [-3.2, -11.2],
    [3.2, -11.2],
    [-3.2, 11.2],
    [3.2, 11.2],
    [-10.6, -3.2],
    [10.6, -3.2],
    [-10.6, 3.2],
    [10.6, 3.2],
    [-19.2, -3.2],
    [19.2, -3.2],
    [-19.2, 3.2],
    [19.2, 3.2],
  ];
  lampCoords.forEach(([lx, lz]) => {
    const built = buildLampPost(lx, lz);
    campusGroup.add(built.group);
    outdoorColliders.push(built.collider);
  });

  // Park Benches along Avenues & Inner Quad
  const benchSpecs: [number, number, number][] = [
    [-6.6, -3.55, 0],
    [6.6, -3.55, 0],
    [-6.6, 3.55, Math.PI],
    [6.6, 3.55, Math.PI],
    [-3.6, -15.5, -Math.PI / 2],
    [3.6, -15.5, Math.PI / 2],
    [-3.6, 15.5, -Math.PI / 2],
    [3.6, 15.5, Math.PI / 2],
  ];
  benchSpecs.forEach(([bx, bz, rotY]) => {
    const built = buildParkBench(bx, bz, rotY);
    campusGroup.add(built.group);
    outdoorColliders.push(built.collider);
  });

  // Manicured Boxwood Hedges framing Building Forecourts & Walkways (positioned clear of lamp posts, benches, and non-blocking for player)
  const planterSpecs: [number, number, number, number][] = [
    [-8.9, -3.35, 1.7, 0.72],
    [-17.2, -3.35, 2.0, 0.72],
    [8.9, -3.35, 1.7, 0.72],
    [17.2, -3.35, 2.0, 0.72],
    [-8.9, 3.35, 1.7, 0.72],
    [-17.2, 3.35, 2.0, 0.72],
    [8.9, 3.35, 1.7, 0.72],
    [17.2, 3.35, 2.0, 0.72],
    [-5.8, -7.2, 0.78, 2.6],
    [5.8, -7.2, 0.78, 2.6],
    [-5.8, 7.2, 0.78, 2.6],
    [5.8, 7.2, 0.78, 2.6],
  ];
  planterSpecs.forEach(([px, pz, pw, pd]) => {
    const built = buildPlanterHedge(px, pz, pw, pd, detailTextures);
    campusGroup.add(built.group);
  });

  // Perimeter Stone-and-Wood Fence with Open Avenue Gateways & Lantern Piers
  const postMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85, metalness: 0.1 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x785b42, roughness: 0.88, metalness: 0.04 });

  [-25.5, 25.5].forEach((edge) => {
    // Posts along segmented fence (leave [-3..3] open for avenue gate)
    [-25.5, -20, -14.5, -9, -3.2, 3.2, 9, 14.5, 20, 25.5].forEach((p) => {
      if (Math.abs(p) > 3.5) {
        const postX = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.1, 0.34), postMat);
        postX.position.set(p, 0.55, edge);
        postX.castShadow = true;
        campusGroup.add(postX);

        const postZ = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.1, 0.34), postMat);
        postZ.position.set(edge, 0.55, p);
        postZ.castShadow = true;
        campusGroup.add(postZ);
      }
    });

    // Two fence wings per side leaving the 6.4m central avenue gateway open
    [-14.35, 14.35].forEach((mid) => {
      const wingLen = 22.3;
      const railHTop = new THREE.Mesh(new THREE.BoxGeometry(wingLen, 0.11, 0.11), railMat);
      railHTop.position.set(mid, 0.82, edge);
      const railHLow = new THREE.Mesh(new THREE.BoxGeometry(wingLen, 0.09, 0.09), railMat);
      railHLow.position.set(mid, 0.44, edge);

      const railVTop = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, wingLen), railMat);
      railVTop.position.set(edge, 0.82, mid);
      const railVLow = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, wingLen), railMat);
      railVLow.position.set(edge, 0.44, mid);
      campusGroup.add(railHTop, railHLow, railVTop, railVLow);
    });

    // Cardinal Stone Gate Piers flanking the Avenue Entrance
    [-3.1, 3.1].forEach((gp) => {
      const pierNS = buildGatePillar(gp, edge);
      const pierEW = buildGatePillar(edge, gp);
      campusGroup.add(pierNS.group, pierEW.group);
      outdoorColliders.push(pierNS.collider, pierEW.collider);
    });
  });

  // Accent Quad Trees + Lush Surrounding Valley Woodland (Mix of Pine & Broadleaf)
  const quadTrees: [number, number, number][] = [
    [-6.5, -19.5, 0.96],
    [6.5, -19.5, 1.02],
    [-6.5, 19.5, 1.0],
    [6.5, 19.5, 0.94],
    [-22.2, -9.2, 0.95],
    [22.2, -9.2, 1.04],
    [-22.2, 9.2, 1.0],
    [22.2, 9.2, 0.95],
  ];
  quadTrees.forEach(([tx, tz, scale], idx) => {
    const tree =
      idx % 2 === 0
        ? buildBroadleafTree(tx, tz, scale, idx)
        : buildCompositeTree(tx, tz, scale, idx);
    campusGroup.add(tree);
    outdoorColliders.push({ x: tx, z: tz, hw: 0.45 * scale, hd: 0.45 * scale });
  });

  for (let i = 0; i < 46; i += 1) {
    const angle = i * 2.39996;
    const radius = 29 + (i % 7) * 4.2;
    const tx = Math.cos(angle) * radius;
    const tz = Math.sin(angle) * radius;
    // Keep cardinal avenue sightlines open toward the distant mountains
    if (Math.abs(tx) < 5.6 || Math.abs(tz) < 5.6) continue;
    const scale = 0.95 + ((i * 37) % 35) / 100;
    const tree =
      i % 3 === 0
        ? buildBroadleafTree(tx, tz, scale, i)
        : buildCompositeTree(tx, tz, scale, i);
    campusGroup.add(tree);
  }

  // Room Interior Group (hidden initially until entering a building)
  const roomInterior = buildRoomInteriorGroup(maxAnisotropy);
  roomInterior.group.visible = false;
  scene.add(roomInterior.group);

  return {
    campusGroup,
    roomGroup: roomInterior.group,
    outdoorColliders,
    outdoorCameraObstacles,
    entrances,
    roomInterior,
    dispose: () => {
      meadowTex.dispose();
      pavingTex.dispose();
      detailTextures.dispose();
      (roomInterior.group.userData.disposeTextures as (() => void) | undefined)?.();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material.dispose();
          }
        }
      });
    },
  };
}

export async function loadMountainBackground(
  campusGroup: THREE.Group,
  isCancelled?: () => boolean
): Promise<THREE.Group | null> {
  const base = import.meta.env.BASE_URL || '/';
  const candidates = Array.from(
    new Set([`${base}assets/mountain-background.obj`, '/assets/mountain-background.obj'])
  );

  let objText: string | null = null;
  for (const url of candidates) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const text = await res.text();
      if (text.trimStart().startsWith('<!') || !text.includes('v ')) continue;
      objText = text;
      break;
    } catch {
      // try next candidate
    }
  }

  if (!objText || isCancelled?.()) return null;

  const loader = new OBJLoader();
  const mountainGroup = loader.parse(objText);
  if (isCancelled?.()) return null;

  const rockyMat = new THREE.MeshStandardMaterial({
    color: 0x676e78,
    roughness: 0.94,
    metalness: 0.04,
  });
  const snowyMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.78,
    metalness: 0.02,
  });
  const grassyMat = new THREE.MeshStandardMaterial({
    color: 0x558349,
    roughness: 0.91,
    metalness: 0.02,
  });

  mountainGroup.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = false;
    mesh.receiveShadow = true;

    const name = `${mesh.name} ${Array.isArray(mesh.material) ? mesh.material.map((m) => m.name).join(' ') : (mesh.material?.name ?? '')}`;
    if (/Snowy/i.test(name)) {
      mesh.material = snowyMat;
    } else if (/Grassy/i.test(name)) {
      mesh.material = grassyMat;
    } else {
      mesh.material = rockyMat;
    }
  });

  // Center the OBJ's open valley (-50, 100) at campus origin (0, 0) and embed base skirt cleanly below y = 0
  const scale = 0.52;
  mountainGroup.scale.setScalar(scale);
  mountainGroup.position.set(50 * scale, -7.5, -100 * scale);
  campusGroup.add(mountainGroup);

  return mountainGroup;
}

