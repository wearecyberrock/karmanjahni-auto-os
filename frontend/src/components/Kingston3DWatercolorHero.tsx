import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { ArrowRight, Compass, MapPin, Pause, Play, ShieldCheck } from 'lucide-react';

interface Props {
  onExploreShowroom: (initialQuery?: string) => void;
  onOpenLiveMap: () => void;
}

const MILESTONES = [
  { threshold: 0.0, label: 'Global Sourcing', sub: 'Japan · Thailand · US · Canada' },
  { threshold: 0.28, label: 'Ocean Transit', sub: 'Live AIS sea-lane tracking' },
  { threshold: 0.62, label: 'Port of Kingston', sub: 'Duty & customs verified' },
  { threshold: 0.85, label: 'Kingston 10 Lot', sub: '1 Perth Ave & 8 Woodglen Ave' },
];

function makeToonGradient(): THREE.DataTexture {
  // 4-step soft watercolor cel shading ramp
  const colors = new Uint8Array([155, 195, 230, 255]);
  const tex = new THREE.DataTexture(colors, 4, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

function makeSkyTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#FBF7EF');
  grad.addColorStop(0.38, '#F6EFE1');
  grad.addColorStop(0.68, '#F8E6C8');
  grad.addColorStop(0.88, '#E6ECEB');
  grad.addColorStop(1.0, '#D4E4E2');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Soft watercolor golden-hour sun wash on the upper-right sky
  const sunGrad = ctx.createRadialGradient(380, 235, 12, 380, 235, 175);
  sunGrad.addColorStop(0, 'rgba(255, 241, 198, 0.88)');
  sunGrad.addColorStop(0.45, 'rgba(247, 212, 146, 0.34)');
  sunGrad.addColorStop(1, 'rgba(250, 246, 238, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle watercolor paper clouds
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = 'rgba(255, 253, 248, 0.35)';
    ctx.beginPath();
    ctx.ellipse(
      (i * 67) % 512,
      85 + (i % 4) * 32,
      46 + (i % 3) * 28,
      11 + (i % 2) * 7,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRoadTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  // Warm watercolor slate-asphalt base
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, '#5B6473');
  grad.addColorStop(0.5, '#4A5362');
  grad.addColorStop(1, '#5B6473');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 512);

  // Subtle non-periodic watercolor paper grain speckles
  for (let i = 0; i < 1600; i++) {
    const h1 = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
    const h2 = Math.sin(i * 93.9898 + 67.345) * 24634.6345;
    const rx = (h1 - Math.floor(h1)) * 220 + 18;
    const ry = (h2 - Math.floor(h2)) * 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(15,30,61,0.06)' : 'rgba(255,253,248,0.05)';
    ctx.fillRect(rx, ry, 2, 4);
  }

  // Warm limestone watercolor curbs along both edges
  ctx.fillStyle = '#EFE7D6';
  ctx.fillRect(0, 0, 14, 512);
  ctx.fillRect(242, 0, 14, 512);

  // Fine ink curb edge lines
  ctx.fillStyle = '#2B364B';
  ctx.fillRect(14, 0, 3, 512);
  ctx.fillRect(239, 0, 3, 512);

  // Crisp cream shoulder stripes
  ctx.fillStyle = '#FFFDF8';
  ctx.fillRect(24, 0, 6, 512);
  ctx.fillRect(226, 0, 6, 512);

  // Vivid Karmanjahni gold dashed center highway lines
  ctx.fillStyle = '#F0B33A';
  for (let y = 12; y < 512; y += 64) {
    ctx.fillRect(123, y, 10, 36);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 14);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWatercolorWaterTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, '#2B8E9B');
  grad.addColorStop(0.45, '#46A9B3');
  grad.addColorStop(0.8, '#2D8593');
  grad.addColorStop(1, '#1E6C7A');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Soft painterly Caribbean wave ripples
  for (let i = 0; i < 75; i++) {
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,253,248,0.22)' : 'rgba(15,30,61,0.08)';
    ctx.beginPath();
    ctx.ellipse(
      (i * 73) % 256,
      (i * 41) % 256,
      16 + (i % 5) * 8,
      2.2 + (i % 3) * 1.4,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 7);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLandTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, '#E9DFC5');
  grad.addColorStop(0.28, '#D7D2A5');
  grad.addColorStop(0.7, '#BCC48E');
  grad.addColorStop(1, '#9EB27D');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 120; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(92,126,76,0.09)' : 'rgba(255,250,238,0.12)';
    ctx.beginPath();
    ctx.ellipse((i * 89) % 256, (i * 47) % 256, 22, 9, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds an upward-facing (+Y) 3D ribbon following `curve` at a lateral offset and elevation.
 */
function buildRoadRibbon(
  curve: THREE.CatmullRomCurve3,
  width: number,
  segments: number,
  yElevation = 0.08,
  lateralOffset = 0
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const pt = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const side = new THREE.Vector3().crossVectors(tangent, up).normalize();
    const center = pt.clone().addScaledVector(side, lateralOffset);
    const left = center.clone().addScaledVector(side, -width / 2);
    const right = center.clone().addScaledVector(side, width / 2);

    positions.push(left.x, left.y + yElevation, left.z);
    positions.push(right.x, right.y + yElevation, right.z);
    uvs.push(0, t);
    uvs.push(1, t);

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      // Upward-facing (+Y) CCW winding
      indices.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function addInkOutline(mesh: THREE.Mesh, inkMat: THREE.LineBasicMaterial, thresholdAngle = 22) {
  const edges = new THREE.EdgesGeometry(mesh.geometry, thresholdAngle);
  const line = new THREE.LineSegments(edges, inkMat);
  mesh.add(line);
}

function createKarmanjahniSuv(toonGrad: THREE.DataTexture): { group: THREE.Group; wheels: THREE.Object3D[] } {
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];

  const bodyMat = new THREE.MeshToonMaterial({ color: 0xe3a22e, gradientMap: toonGrad });
  const bodyAccentMat = new THREE.MeshToonMaterial({ color: 0xc9881b, gradientMap: toonGrad });
  const trimMat = new THREE.MeshToonMaterial({ color: 0x16243d, gradientMap: toonGrad });
  const glassMat = new THREE.MeshToonMaterial({ color: 0xdff1f5, gradientMap: toonGrad });
  const chromeMat = new THREE.MeshToonMaterial({ color: 0xf7f2e7, gradientMap: toonGrad });
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfff8d6 });
  const taillightMat = new THREE.MeshBasicMaterial({ color: 0xd64535 });
  const plateMat = new THREE.MeshBasicMaterial({ color: 0xfffdf8 });
  const inkMat = new THREE.LineBasicMaterial({ color: 0x101c33, transparent: true, opacity: 0.72 });

  // Ground contact shadow hugging the road surface
  const shadowGeo = new THREE.CircleGeometry(1.75, 28);
  shadowGeo.scale(0.68, 1.32, 1);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x0b162b,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  group.add(shadow);

  // Chassis sub-group (gentle suspension bob independent of wheels)
  const chassis = new THREE.Group();
  chassis.name = 'chassis';

  // Lower dark cladding & bumpers
  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.24, 3.55), trimMat);
  lower.position.set(0, 0.44, 0);
  addInkOutline(lower, inkMat);
  chassis.add(lower);

  // Main sculpted golden SUV lower body
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.56, 3.52), bodyMat);
  mainBody.position.set(0, 0.78, 0);
  addInkOutline(mainBody, inkMat);
  chassis.add(mainBody);

  // Subtle side door beltline strip
  const beltline = new THREE.Mesh(new THREE.BoxGeometry(1.69, 0.09, 2.35), bodyAccentMat);
  beltline.position.set(0, 0.72, -0.02);
  chassis.add(beltline);

  // Sloped sculpted front hood
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.22, 1.12), bodyMat);
  hood.position.set(0, 1.03, 1.08);
  hood.rotation.x = 0.14;
  addInkOutline(hood, inkMat);
  chassis.add(hood);

  // Greenhouse / cabin
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.56, 1.98), bodyMat);
  cabin.position.set(0, 1.31, -0.24);
  addInkOutline(cabin, inkMat);
  chassis.add(cabin);

  // Roof cap + roof rack rails
  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.07, 1.76), bodyAccentMat);
  roofCap.position.set(0, 1.61, -0.24);
  chassis.add(roofCap);

  for (const sx of [-0.56, 0.56]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 1.58), trimMat);
    rail.position.set(sx, 1.66, -0.24);
    chassis.add(rail);
  }

  // Windshield & rear tailgate glass
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.46, 0.14), glassMat);
  windshield.position.set(0, 1.30, 0.74);
  windshield.rotation.x = -0.34;
  addInkOutline(windshield, inkMat);
  chassis.add(windshield);

  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.42, 0.12), glassMat);
  rearGlass.position.set(0, 1.32, -1.22);
  rearGlass.rotation.x = 0.22;
  addInkOutline(rearGlass, inkMat);
  chassis.add(rearGlass);

  // Side windows + ink pillars
  const sideWin = new THREE.Mesh(new THREE.BoxGeometry(1.51, 0.37, 1.62), glassMat);
  sideWin.position.set(0, 1.32, -0.24);
  addInkOutline(sideWin, inkMat);
  chassis.add(sideWin);

  for (const pz of [0.16, -0.42]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.53, 0.40, 0.10), trimMat);
    pillar.position.set(0, 1.32, pz);
    chassis.add(pillar);
  }

  // Front grille, silver skid plate, rear license plate & lights
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.28, 0.09), trimMat);
  grille.position.set(0, 0.74, 1.76);
  chassis.add(grille);

  const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.06), plateMat);
  rearPlate.position.set(0, 0.74, -1.77);
  addInkOutline(rearPlate, inkMat);
  chassis.add(rearPlate);

  const rearSkid = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.14, 0.08), chromeMat);
  rearSkid.position.set(0, 0.42, -1.78);
  chassis.add(rearSkid);

  // Fender wheel arch flares
  for (const sx of [-0.84, 0.84]) {
    for (const sz of [1.08, -1.08]) {
      const flare = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.26, 0.86), trimMat);
      flare.position.set(sx, 0.56, sz);
      chassis.add(flare);
    }
  }

  for (const sx of [-0.58, 0.58]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.14, 0.09), headlightMat);
    hl.position.set(sx, 0.88, 1.76);
    chassis.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.09), taillightMat);
    tl.position.set(sx, 0.90, -1.76);
    addInkOutline(tl, inkMat);
    chassis.add(tl);

    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.14), bodyMat);
    mirror.position.set(sx * 1.48, 1.15, 0.52);
    addInkOutline(mirror, inkMat);
    chassis.add(mirror);
  }

  group.add(chassis);

  // 4 Rotating 3D Wheels resting flush on the road (radius 0.38 -> center at y = 0.38)
  const wheelPositions: [number, number, number][] = [
    [-0.84, 0.38, 1.08],
    [0.84, 0.38, 1.08],
    [-0.84, 0.38, -1.08],
    [0.84, 0.38, -1.08],
  ];
  const tireGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.26, 20);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.28, 16);
  rimGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.29, 0.36, 0.055);

  for (const [wx, wy, wz] of wheelPositions) {
    const wGroup = new THREE.Group();
    wGroup.position.set(wx, wy, wz);
    wGroup.add(new THREE.Mesh(tireGeo, trimMat));
    wGroup.add(new THREE.Mesh(rimGeo, chromeMat));
    const sp1 = new THREE.Mesh(spokeGeo, trimMat);
    const sp2 = new THREE.Mesh(spokeGeo, trimMat);
    sp2.rotation.x = Math.PI / 2;
    wGroup.add(sp1, sp2);
    group.add(wGroup);
    wheels.push(wGroup);
  }

  return { group, wheels };
}

function createArchedFrondGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(0.58, 2.35, 2, 7);
  // Shift pivot to base of frond (y = 0 -> y = 2.35)
  geo.translate(0, 1.175, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = y / 2.35; // 0 at crown, 1 at tip
    // Taper leaf width smoothly to a pointed tip
    const widthScale = Math.sin(Math.min(1, t * 0.92 + 0.08) * Math.PI);
    const newX = x * (0.25 + widthScale * 0.95);
    // Arch gracefully outward (+Z) and droop downward (-Y at tip)
    const archOut = t * 2.15;
    const archY = Math.sin(t * Math.PI * 0.74) * 1.12 - t * t * 0.62;
    pos.setXYZ(i, newX, archY, archOut);
  }
  geo.computeVertexNormals();
  return geo;
}

function createPalmTree(toonGrad: THREE.DataTexture, frondGeo: THREE.BufferGeometry, scale = 1): THREE.Group {
  const palm = new THREE.Group();
  const trunkMat = new THREE.MeshToonMaterial({ color: 0x8b6a48, gradientMap: toonGrad });
  const leafDark = new THREE.MeshToonMaterial({ color: 0x357452, side: THREE.DoubleSide, gradientMap: toonGrad });
  const leafLight = new THREE.MeshToonMaterial({ color: 0x4c9166, side: THREE.DoubleSide, gradientMap: toonGrad });

  // Gently curving segmented tropical trunk
  const segCount = 5;
  let curX = 0;
  let curY = 0;
  for (let s = 0; s < segCount; s++) {
    const rBot = 0.20 - s * 0.022;
    const rTop = 0.175 - s * 0.022;
    const h = 0.82;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, 7), trunkMat);
    const lean = s * 0.045;
    seg.position.set(curX + Math.sin(lean) * h * 0.5, curY + h * 0.48, 0);
    seg.rotation.z = -lean;
    palm.add(seg);
    curX += Math.sin(lean) * h * 0.92;
    curY += Math.cos(lean) * h * 0.92;
  }

  // Graceful arched crown of 8 curved palm fronds
  const crown = new THREE.Group();
  crown.position.set(curX, curY + 0.05, 0);
  for (let i = 0; i < 8; i++) {
    const frond = new THREE.Mesh(frondGeo, i % 2 === 0 ? leafDark : leafLight);
    frond.rotation.y = (i / 8) * Math.PI * 2 + (i % 2) * 0.15;
    frond.rotation.x = i % 2 === 0 ? -0.14 : 0.08;
    crown.add(frond);
  }
  palm.add(crown);
  palm.scale.setScalar(scale);
  return palm;
}

export const Kingston3DWatercolorHero: React.FC<Props> = ({ onExploreShowroom, onOpenLiveMap }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const progressRef = useRef(0.16);
  const autoDriveRef = useRef(true);

  const [progress, setProgress] = useState(0.16);
  const [autoDrive, setAutoDrive] = useState(true);
  const [webglFailed, setWebglFailed] = useState(false);
  const [searchText, setSearchText] = useState('');

  useEffect(() => {
    autoDriveRef.current = autoDrive;
  }, [autoDrive]);

  // Sync scroll position smoothly into road progress
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      if (y > 8) {
        autoDriveRef.current = false;
        setAutoDrive(false);
        const maxScroll = Math.max(360, window.innerHeight * 0.72);
        const t = Math.min(0.92, Math.max(0.06, 0.10 + (y / maxScroll) * 0.80));
        progressRef.current = t;
        setProgress(t);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Build real 3D Stylized Watercolor Kingston Coastal Highway
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const toonGrad = makeToonGradient();
    const scene = new THREE.Scene();
    scene.background = makeSkyTexture();
    scene.fog = new THREE.Fog('#F4ECDC', 42, 112);

    const camera = new THREE.PerspectiveCamera(40, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 180);
    camera.position.set(-1.5, 4.4, 18.5);
    camera.lookAt(2.4, 1.0, -10);

    // Golden-hour Caribbean watercolor lighting
    const hemi = new THREE.HemisphereLight(0xfff9ea, 0x3f7882, 1.45);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffe7b8, 1.55);
    sun.position.set(22, 28, 14);
    scene.add(sun);

    // 1. Curved Coastal Highway Spline (foreground right-of-center -> sweeps gracefully past Kingston Harbour)
    const roadCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.6, 0, 17),
      new THREE.Vector3(2.4, 0, 8),
      new THREE.Vector3(3.6, 0, -3),
      new THREE.Vector3(5.6, 0, -15),
      new THREE.Vector3(3.4, 0, -30),
      new THREE.Vector3(-2.6, 0, -48),
    ]);

    // Visible upward-facing slate-asphalt coastal highway with cream curbs & gold center dashes
    const roadGeo = buildRoadRibbon(roadCurve, 5.8, 100, 0.10, 0);
    const roadMat = new THREE.MeshToonMaterial({
      map: makeRoadTexture(),
      side: THREE.DoubleSide,
      gradientMap: toonGrad,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    scene.add(roadMesh);

    // Warm limestone coastal seawall / guardrail along the ocean-facing (left) road edge
    const seawallGeo = buildRoadRibbon(roadCurve, 0.42, 80, 0.28, -3.12);
    const seawallMat = new THREE.MeshToonMaterial({
      color: 0xf4ece0,
      side: THREE.DoubleSide,
      gradientMap: toonGrad,
    });
    scene.add(new THREE.Mesh(seawallGeo, seawallMat));

    // White watercolor surf foam along the shoreline just past the seawall
    const foamGeo = buildRoadRibbon(roadCurve, 1.35, 80, -0.14, -4.45);
    const foamMat = new THREE.MeshBasicMaterial({
      color: 0xfaf6ee,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
    });
    scene.add(new THREE.Mesh(foamGeo, foamMat));

    // 2. Turquoise Caribbean Sea (left) + Sunlit Jamaican Coastal Land (right)
    const waterTex = makeWatercolorWaterTexture();
    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(180, 150),
      new THREE.MeshToonMaterial({ map: waterTex, gradientMap: toonGrad })
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(-46, -0.22, -22);
    scene.add(sea);

    // Coastal sandy/grassy embankment hugging the right side of the highway
    const bermGeo = buildRoadRibbon(roadCurve, 16.0, 70, 0.02, 10.6);
    const bermMat = new THREE.MeshToonMaterial({
      map: makeLandTexture(),
      side: THREE.DoubleSide,
      gradientMap: toonGrad,
    });
    scene.add(new THREE.Mesh(bermGeo, bermMat));

    const land = new THREE.Mesh(
      new THREE.PlaneGeometry(120, 150),
      new THREE.MeshToonMaterial({ map: makeLandTexture(), gradientMap: toonGrad })
    );
    land.rotation.x = -Math.PI / 2;
    land.position.set(62, -0.06, -20);
    scene.add(land);

    // 3. Soft Layered Watercolor Blue Mountains in the background (broad sculpted ridges, not pointy cones)
    const mtnMatFront = new THREE.MeshToonMaterial({ color: 0x4f748d, gradientMap: toonGrad });
    const mtnMatMid = new THREE.MeshToonMaterial({ color: 0x6f90a8, gradientMap: toonGrad });
    const mtnMatBack = new THREE.MeshToonMaterial({ color: 0x99b3c4, gradientMap: toonGrad });
    const ridges: [number, number, number, number, number, number, THREE.Material][] = [
      [18, -60, 26, 13, 1.65, 0.82, mtnMatFront],
      [44, -56, 28, 16, 1.55, 0.85, mtnMatFront],
      [-4, -68, 30, 12, 1.80, 0.80, mtnMatMid],
      [26, -74, 34, 19, 1.60, 0.88, mtnMatMid],
      [-26, -78, 32, 11, 1.90, 0.78, mtnMatBack],
      [54, -76, 36, 20, 1.65, 0.86, mtnMatBack],
    ];
    for (const [mx, mz, r, h, sx, sz, mat] of ridges) {
      const geo = new THREE.ConeGeometry(r, h, 9);
      geo.scale(sx, 1, sz);
      const ridge = new THREE.Mesh(geo, mat);
      ridge.position.set(mx, h * 0.36 - 0.5, mz);
      scene.add(ridge);
    }

    // Kingston Harbour Ro-Ro Cargo Vessel sailing in the turquoise bay
    const shipGroup = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.15, 1.85), new THREE.MeshToonMaterial({ color: 0x102140, gradientMap: toonGrad }));
    const deck = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.95, 1.52), new THREE.MeshToonMaterial({ color: 0xfaf6ee, gradientMap: toonGrad }));
    deck.position.set(-0.2, 0.92, 0);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.85, 1.35), new THREE.MeshToonMaterial({ color: 0xd99b26, gradientMap: toonGrad }));
    bridge.position.set(1.5, 1.55, 0);
    shipGroup.add(hull, deck, bridge);
    shipGroup.position.set(-15, 0.32, -26);
    shipGroup.rotation.y = 0.36;
    scene.add(shipGroup);

    // Graceful Arched Coastal Palm Trees positioned cleanly along the right berm (never blocking camera or SUV)
    const frondGeo = createArchedFrondGeometry();
    const palms: THREE.Group[] = [];
    for (const [t, offset, sc] of [
      [0.30, 5.9, 1.05],
      [0.46, 6.4, 1.15],
      [0.62, 5.6, 0.96],
      [0.76, 6.8, 1.08],
      [0.88, 5.8, 0.92],
    ] as [number, number, number][]) {
      const p = roadCurve.getPointAt(t);
      const tan = roadCurve.getTangentAt(t).normalize();
      const side = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize();
      const tree = createPalmTree(toonGrad, frondGeo, sc);
      tree.position.copy(p).addScaledVector(side, offset);
      tree.position.y = 0.02;
      scene.add(tree);
      palms.push(tree);
    }

    // 4. Hand-Inked 3D Golden Karmanjahni SUV planted flush on the curved road!
    const { group: suv, wheels } = createKarmanjahniSuv(toonGrad);
    scene.add(suv);

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let lastTime = performance.now();
    let wheelAngle = 0;
    let lastT = progressRef.current;

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.fov = w < 640 ? 48 : 38;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);
    handleResize();

    const up = new THREE.Vector3(0, 1, 0);

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (autoDriveRef.current && !prefersReduced) {
        let nextT = progressRef.current + dt * 0.068;
        if (nextT > 0.90) nextT = 0.08;
        progressRef.current = nextT;
        if (Math.abs(nextT - lastT) > 0.015) {
          setProgress(nextT);
        }
      }

      const t = Math.min(0.94, Math.max(0.05, progressRef.current));
      const deltaT = t - lastT;
      lastT = t;

      // Exact 3D spline alignment in authentic Jamaica left-hand driving lane (-0.85)
      const pos = roadCurve.getPointAt(t);
      const tan = roadCurve.getTangentAt(t).normalize();
      const side = new THREE.Vector3().crossVectors(tan, up).normalize();
      const laneOffset = -0.85;
      const carPos = pos.clone().addScaledVector(side, laneOffset);

      const lookT = Math.min(0.995, t + 0.025);
      const lookBase = roadCurve.getPointAt(lookT);
      const lookTan = roadCurve.getTangentAt(lookT).normalize();
      const lookSide = new THREE.Vector3().crossVectors(lookTan, up).normalize();
      const lookPos = lookBase.clone().addScaledVector(lookSide, laneOffset);

      // Road top is at y = 0.10 -> SUV wheels bottom at y = 0.0 -> flush contact at y = 0.10!
      suv.position.set(carPos.x, carPos.y + 0.10, carPos.z);
      suv.lookAt(lookPos.x, lookPos.y + 0.10, lookPos.z);

      // Rotate all 4 3D wheels proportionally to road travel + gentle suspension bob
      wheelAngle += deltaT * 46 + (autoDriveRef.current ? dt * 3.4 : 0);
      wheels.forEach((w) => {
        w.rotation.x = wheelAngle;
      });
      const chassis = suv.getObjectByName('chassis');
      if (chassis && !prefersReduced) {
        chassis.position.y = Math.sin(now * 0.008) * 0.018;
      }

      // Responsive camera framing:
      // Desktop places the curved road & SUV prominently on the right-center, clear of left headline/CTAs!
      // Mobile centers the highway, SUV, turquoise bay, and Blue Mountains in the 3D viewport!
      const isMobile = container.clientWidth < 640;
      const targetCamX = isMobile ? pos.x - 0.6 : pos.x - 5.1;
      const targetCamY = isMobile ? 3.8 : 4.2;
      const targetCamZ = Math.max(8, pos.z + (isMobile ? 9.6 : 11.2));

      camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetCamX, 0.08);
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetCamY, 0.08);
      camera.position.z = THREE.MathUtils.lerp(camera.position.z, targetCamZ, 0.08);
      camera.lookAt(pos.x + (isMobile ? 0.2 : -1.9), 1.05, pos.z - 9.5);

      waterTex.offset.x += dt * 0.022;
      shipGroup.position.x = -15 + Math.sin(now * 0.0003) * 2.2;
      palms.forEach((p, idx) => {
        p.rotation.z = Math.sin(now * 0.0014 + idx) * 0.028;
      });

      renderer.render(scene, camera);
    };

    // Snap camera immediately on first frame so SSR/initial screenshot is already perfectly framed
    const initPos = roadCurve.getPointAt(progressRef.current);
    const initMobile = container.clientWidth < 640;
    camera.position.set(
      initMobile ? initPos.x - 0.6 : initPos.x - 5.1,
      initMobile ? 3.8 : 4.2,
      Math.max(8, initPos.z + (initMobile ? 9.6 : 11.2))
    );
    camera.lookAt(initPos.x + (initMobile ? 0.2 : -1.9), 1.05, initPos.z - 9.5);

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      renderer.dispose();
    };
  }, []);

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    onExploreShowroom(searchText.trim());
  };

  return (
    <section className="hero-scroll-section">
      <div className="container">
        <div className="hero-stage">
          <div className="hero-art-frame">
            <div className="hero-editorial-overlay">
              <h1 className="hero-title">We make owning a car possible in Kingston.</h1>
              <p className="hero-subtitle">
                Direct pre-owned imports from Japan, Thailand, the US &amp; Canada — with real Jamaica duty math, live ocean &amp; Kingston GPS tracking, and transparent JMD pricing.
              </p>

              <form
                onSubmit={handleQuickSearch}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 8,
                  maxWidth: 500,
                  marginBottom: 12,
                }}
              >
                <input
                  id="hero-quick-search"
                  className="input"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search Hilux, Tacoma, RAV4, Hybrid, Fit..."
                  style={{ flex: '1 1 190px', background: 'rgba(255,253,248,0.96)' }}
                />
                <button type="submit" className="btn btn-primary" id="hero-search-btn">
                  Find Cars <ArrowRight size={16} />
                </button>
              </form>

              <div className="hero-cta-row">
                <button
                  type="button"
                  className="btn btn-gold btn-sm"
                  id="hero-open-map-btn"
                  onClick={onOpenLiveMap}
                >
                  <Compass size={15} /> Live Import &amp; Interruption Map
                </button>
                <a
                  href="https://wa.me/18763566266?text=Hi%20Karmanjahni%2C%20I%27d%20like%20to%20inquire%20about%20available%20vehicles."
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-outline btn-sm"
                >
                  <MapPin size={15} /> WhatsApp (876) 356-6266
                </a>
              </div>
            </div>

            {/* Real 3D Stylized Watercolor Kingston Coastal Highway + 3D SUV */}
            <div className="hero-scenic-canvas">
              {webglFailed ? (
                <img
                  src="/art/kingston-backdrop.jpg"
                  alt="Kingston coastal watercolor"
                  className="hero-backdrop-img"
                />
              ) : (
                <div ref={mountRef} style={{ width: '100%', height: '100%' }} id="kingston-3d-canvas" />
              )}
              <div className="hero-sky-veil" />

              {/* Subtle 3D drive controls */}
              <div
                style={{
                  position: 'absolute',
                  right: 12,
                  bottom: 10,
                  zIndex: 6,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '5px 10px',
                  borderRadius: 999,
                  background: 'rgba(255,253,248,0.9)',
                  backdropFilter: 'blur(8px)',
                  border: '1px solid var(--border)',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                }}
              >
                <button
                  type="button"
                  onClick={() => setAutoDrive((v) => !v)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    color: 'var(--navy)',
                    fontWeight: 700,
                    fontSize: '0.74rem',
                    padding: 0,
                  }}
                >
                  {autoDrive ? <Pause size={13} /> : <Play size={13} />}
                  {autoDrive ? '3D Cruise' : 'Scroll Drive'}
                </button>
              </div>
            </div>
          </div>

          {/* Interactive Journey Ribbon synced to 3D road progress */}
          <div className="journey-ribbon">
            {MILESTONES.map((m) => {
              const reached = progress >= m.threshold;
              return (
                <div key={m.label} className={`journey-step ${reached ? 'reached' : ''}`}>
                  <span className="journey-dot" />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, lineHeight: 1.2 }}>{m.label}</div>
                    <div
                      style={{
                        fontSize: '0.72rem',
                        color: 'var(--ink-muted)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {m.sub}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            marginTop: 14,
            padding: '0 4px',
            fontSize: '0.84rem',
            color: 'var(--ink-muted)',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <ShieldCheck size={16} color="var(--sage)" />
            <strong>WE BUY · WE SELL · WE TRADE</strong> — Mon–Fri 9am–5pm
          </span>
          <span>1 Perth Ave &amp; 8 Woodglen Ave, Kingston 10 · @karmanjahni_ja</span>
        </div>
      </div>
    </section>
  );
};
