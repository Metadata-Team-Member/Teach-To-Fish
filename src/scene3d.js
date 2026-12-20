// Three.js 3D waterfront diorama & articulated character renderer for "Teach a Person to Fish".
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clamp, lerp } from "./timeline.js";

export function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch {
    return false;
  }
}

function makeMat(color, roughness = 0.72, metalness = 0.05, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

// Build a sculpted low-poly fish (body + forked tail + dorsal fin + eye dots + highlight)
function createFish(bodyColor = 0xbae6fd, finColor = 0x7dd3fc, scale = 1) {
  const g = new THREE.Group();
  const bodyGeo = new THREE.SphereGeometry(0.16, 12, 10);
  bodyGeo.scale(1.9, 0.72, 0.52);
  const bodyMat = makeMat(bodyColor, 0.18, 0.45, { emissive: 0x0c4a6e, emissiveIntensity: 0.15 });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.castShadow = true;
  g.add(body);

  // Soft highlight stripe so the silhouette reads even in low light / colour-blind modes
  const highlight = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xf0f9ff, transparent: true, opacity: 0.35 })
  );
  highlight.scale.set(1.6, 0.35, 0.4);
  highlight.position.set(0.02, 0.06, 0);
  g.add(highlight);

  const tailGeo = new THREE.ConeGeometry(0.14, 0.24, 4);
  tailGeo.rotateZ(-Math.PI * 0.5);
  tailGeo.scale(1, 1.1, 0.35);
  const tail = new THREE.Mesh(tailGeo, makeMat(finColor, 0.3, 0.25));
  tail.position.x = -0.32;
  g.add(tail);

  const finGeo = new THREE.ConeGeometry(0.07, 0.14, 4);
  finGeo.rotateZ(0.35);
  finGeo.scale(1.3, 1, 0.3);
  const fin = new THREE.Mesh(finGeo, makeMat(finColor, 0.3, 0.25));
  fin.position.set(0.0, 0.13, 0);
  g.add(fin);

  const eyeMat = makeMat(0x0b1320, 0.2, 0.1);
  const eyeGeo = new THREE.SphereGeometry(0.022, 6, 6);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(0.19, 0.03, side * 0.065);
    g.add(eye);
  }
  g.scale.setScalar(scale);
  return g;
}

// Build a woven basket with up to 4 tucked fish meshes inside
function createBasket() {
  const g = new THREE.Group();
  const mat = makeMat(0xb88952, 0.85, 0.02);
  const rimMat = makeMat(0x8e6334, 0.82, 0.02);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.21, 0.34, 14, 1, false), mat);
  body.position.y = 0.17;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.032, 8, 18), rimMat);
  rim.rotation.x = Math.PI * 0.5;
  rim.position.y = 0.34;
  g.add(rim);

  const storedFish = [];
  const offsets = [
    [-0.08, 0.33, 0.05, 0.4, 0.35],
    [0.09, 0.35, -0.04, -0.5, -0.3],
    [0.0, 0.38, 0.07, 0.9, 0.25],
    [-0.05, 0.41, -0.06, -0.8, 0.4],
  ];
  for (const [x, y, z, ry, rz] of offsets) {
    const f = createFish(0x93c5fd, 0x38bdf8, 0.68);
    f.position.set(x, y, z);
    f.rotation.set(0, ry, rz);
    f.visible = false;
    g.add(f);
    storedFish.push(f);
  }
  g.userData.storedFish = storedFish;
  return g;
}

// Build a stylised, expressive, inclusive character with articulated limbs & distinct headwear
function createCharacter(cfg) {
  const root = new THREE.Group();

  const skinMat = makeMat(cfg.skin, 0.62, 0.02);
  const coatMat = makeMat(cfg.coat, 0.72, 0.04);
  const pantsMat = makeMat(cfg.pants, 0.8, 0.02);
  const accentMat = makeMat(cfg.accent, 0.65, 0.05);
  const shoeMat = makeMat(0x28303d, 0.8, 0.05);

  // Legs
  const leftLeg = new THREE.Group();
  leftLeg.position.set(0, 0.48, -0.11);
  const legGeo = new THREE.CapsuleGeometry(0.08, 0.28, 6, 10);
  const lMesh = new THREE.Mesh(legGeo, pantsMat);
  lMesh.position.y = -0.2;
  lMesh.castShadow = true;
  leftLeg.add(lMesh);
  const shoeGeo = new THREE.BoxGeometry(0.22, 0.09, 0.14);
  const lShoe = new THREE.Mesh(shoeGeo, shoeMat);
  lShoe.position.set(0.04, -0.42, 0);
  leftLeg.add(lShoe);
  root.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0, 0.48, 0.11);
  const rMesh = new THREE.Mesh(legGeo, pantsMat);
  rMesh.position.y = -0.2;
  rMesh.castShadow = true;
  rightLeg.add(rMesh);
  const rShoe = new THREE.Mesh(shoeGeo, shoeMat);
  rShoe.position.set(0.04, -0.42, 0);
  rightLeg.add(rShoe);
  root.add(rightLeg);

  // Torso
  const torso = new THREE.Group();
  torso.position.y = 0.52;
  const bodyMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.34, 8, 14), coatMat);
  bodyMesh.position.y = 0.32;
  bodyMesh.scale.set(0.88, 1, 1.05);
  bodyMesh.castShadow = true;
  torso.add(bodyMesh);

  // Distinct collar / scarf / vest accent
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.048, 8, 16), accentMat);
  collar.rotation.x = Math.PI * 0.5;
  collar.position.y = 0.59;
  torso.add(collar);

  // Head
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.78;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 14), skinMat);
  head.castShadow = true;
  headGroup.add(head);

  // Eyes (facing +X in local character space)
  const eyeMat = makeMat(0x111827, 0.2, 0.1);
  const eyeGeo = new THREE.SphereGeometry(0.024, 8, 8);
  for (const side of [-1, 1]) {
    const e = new THREE.Mesh(eyeGeo, eyeMat);
    e.position.set(0.165, 0.02, side * 0.068);
    headGroup.add(e);
  }

  // Friendly mouth (simple curved line approximation with a thin torus segment)
  const mouthMat = makeMat(0x1e293b, 0.4, 0.05);
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 6, 10, Math.PI * 0.7), mouthMat);
  mouth.position.set(0.155, -0.055, 0);
  mouth.rotation.x = Math.PI * 0.5;
  mouth.rotation.z = Math.PI * 0.15;
  headGroup.add(mouth);

  // Simple eyebrows (two short capsules)
  const browMat = makeMat(0x1e293b, 0.5, 0.05);
  const browGeo = new THREE.CapsuleGeometry(0.012, 0.045, 4, 6);
  const leftBrow = new THREE.Mesh(browGeo, browMat);
  leftBrow.position.set(0.155, 0.055, -0.055);
  leftBrow.rotation.z = 0.3;
  headGroup.add(leftBrow);
  const rightBrow = new THREE.Mesh(browGeo, browMat);
  rightBrow.position.set(0.155, 0.055, 0.055);
  rightBrow.rotation.z = -0.3;
  headGroup.add(rightBrow);

  // Distinct headwear / hair by style (for colour-blind silhouette clarity)
  if (cfg.hat === "beanie") {
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.205, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
      accentMat
    );
    cap.position.y = 0.02;
    headGroup.add(cap);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.192, 0.036, 8, 16), accentMat);
    cuff.rotation.x = Math.PI * 0.5;
    cuff.position.y = 0.04;
    headGroup.add(cuff);
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), accentMat);
    pom.position.set(-0.04, 0.24, 0);
    headGroup.add(pom);
  } else if (cfg.hat === "sunhat") {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.035, 18), accentMat);
    brim.position.y = 0.11;
    brim.castShadow = true;
    headGroup.add(brim);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.14, 16), accentMat);
    crown.position.y = 0.18;
    headGroup.add(crown);
  } else if (cfg.hat === "bob") {
    const hairMat = makeMat(0x27202a, 0.78, 0.03);
    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.215, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.68),
      hairMat
    );
    hair.position.set(-0.02, 0.02, 0);
    headGroup.add(hair);
  } else if (cfg.hat === "cap") {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.202, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      accentMat
    );
    dome.position.y = 0.03;
    headGroup.add(dome);
    const peak = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.026, 0.22), accentMat);
    peak.position.set(0.16, 0.06, 0);
    headGroup.add(peak);
  }
  torso.add(headGroup);

  // Arms (left = -Z, right = +Z)
  const armGeo = new THREE.CapsuleGeometry(0.062, 0.28, 6, 8);
  const handGeo = new THREE.SphereGeometry(0.062, 8, 8);

  const leftArm = new THREE.Group();
  leftArm.position.set(0.02, 0.53, -0.25);
  const lArmMesh = new THREE.Mesh(armGeo, coatMat);
  lArmMesh.position.y = -0.17;
  lArmMesh.castShadow = true;
  leftArm.add(lArmMesh);
  const lHand = new THREE.Mesh(handGeo, skinMat);
  lHand.position.y = -0.34;
  leftArm.add(lHand);
  torso.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.02, 0.53, 0.25);
  const rArmMesh = new THREE.Mesh(armGeo, coatMat);
  rArmMesh.position.y = -0.17;
  rArmMesh.castShadow = true;
  rightArm.add(rArmMesh);
  const rHand = new THREE.Mesh(handGeo, skinMat);
  rHand.position.y = -0.34;
  rightArm.add(rHand);

  // Attach a fishing rod pivot to the right hand
  const rodGroup = new THREE.Group();
  rodGroup.position.set(0.04, -0.34, 0.0);
  const rodMat = makeMat(0xd4a373, 0.55, 0.08);
  const gripMat = makeMat(0x3b2f2f, 0.85, 0.05);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.34, 8), gripMat);
  grip.rotation.z = -Math.PI * 0.5;
  grip.position.x = 0.08;
  rodGroup.add(grip);

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.022, 1.95, 8), rodMat);
  shaft.rotation.z = -Math.PI * 0.5;
  shaft.position.x = 1.15;
  shaft.castShadow = true;
  rodGroup.add(shaft);

  const rodTip = new THREE.Object3D();
  rodTip.position.set(2.12, 0, 0);
  rodGroup.add(rodTip);
  rodGroup.visible = false;
  rightArm.add(rodGroup);

  torso.add(rightArm);
  root.add(torso);

  root.userData = { leftLeg, rightLeg, torso, headGroup, leftArm, rightArm, rodGroup, rodTip, mouth, leftBrow, rightBrow };
  return root;
}

// Create a dynamic fishing line + red-and-white bobber
function createFishingLine(scene) {
  const pts = [];
  for (let i = 0; i < 14; i++) pts.push(new THREE.Vector3());
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.85 });
  const line = new THREE.Line(geo, mat);
  line.visible = false;
  scene.add(line);

  const bobber = new THREE.Group();
  const top = new THREE.Mesh(
    new THREE.SphereGeometry(0.075, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
    makeMat(0xf97316, 0.35, 0.05)
  );
  const bot = new THREE.Mesh(
    new THREE.SphereGeometry(0.075, 10, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
    makeMat(0xf8fafc, 0.35, 0.05)
  );
  bobber.add(top, bot);
  bobber.visible = false;
  scene.add(bobber);

  return { line, bobber, pts };
}

export function createThreeScene(canvas, overlayEl) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  const bgColor = new THREE.Color(0x13263d);
  scene.background = bgColor;
  scene.fog = new THREE.FogExp2(0x13263d, 0.022);

  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 120);
  camera.position.set(-1.8, 5.4, 9.6);

  // Subtle interactive user orbit offset (pointer drag + wheel)
  const orbit = { yaw: 0, pitch: 0, zoom: 1, targetYaw: 0, targetPitch: 0, targetZoom: 1, dragging: false, lastX: 0, lastY: 0 };
  canvas.addEventListener("pointerdown", (e) => {
    orbit.dragging = true;
    orbit.lastX = e.clientX;
    orbit.lastY = e.clientY;
    canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!orbit.dragging) return;
    const dx = e.clientX - orbit.lastX;
    const dy = e.clientY - orbit.lastY;
    orbit.lastX = e.clientX;
    orbit.lastY = e.clientY;
    orbit.targetYaw = clamp(orbit.targetYaw - dx * 0.0045, -0.55, 0.55);
    orbit.targetPitch = clamp(orbit.targetPitch + dy * 0.003, -0.18, 0.25);
  });
  const endDrag = () => { orbit.dragging = false; };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("wheel", (e) => {
    // Only zoom when Ctrl/⌘ is held, or after the stage has been focused by a click
    if (!(e.ctrlKey || e.metaKey) && canvas.dataset.focused !== "1") return;
    if (Math.abs(e.deltaY) < 1) return;
    orbit.targetZoom = clamp(orbit.targetZoom + e.deltaY * 0.0005, 0.82, 1.24);
  }, { passive: true });
  canvas.addEventListener("pointerdown", () => {
    canvas.dataset.focused = "1";
  });

  // Lighting
  const hemi = new THREE.HemisphereLight(0xbbe6ff, 0x1e334a, 0.88);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff1d6, 1.85);
  sun.position.set(7, 11, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 32;
  sun.shadow.camera.left = -10;
  sun.shadow.camera.right = 10;
  sun.shadow.camera.top = 9;
  sun.shadow.camera.bottom = -9;
  sun.shadow.bias = -0.0006;
  scene.add(sun);

  const rim = new THREE.DirectionalLight(0x67e8f9, 0.45);
  rim.position.set(-8, 5, -7);
  scene.add(rim);

  // Water plane with animated vertex waves
  const waterGeo = new THREE.PlaneGeometry(46, 36, 48, 36);
  waterGeo.rotateX(-Math.PI * 0.5);
  const waterBaseY = new Float32Array(waterGeo.attributes.position.count);
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x0e6b87,
    roughness: 0.26,
    metalness: 0.18,
    transparent: true,
    opacity: 0.86,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.set(3.5, 0, 0);
  water.receiveShadow = true;
  scene.add(water);

  // Seabed below clear water so subsurface fish read cleanly
  const seabed = new THREE.Mesh(
    new THREE.PlaneGeometry(46, 36),
    makeMat(0x0b3a4d, 0.95, 0.0)
  );
  seabed.rotation.x = -Math.PI * 0.5;
  seabed.position.set(3.5, -0.85, 0);
  scene.add(seabed);

  // Shoreline bank (left side x < -2.0)
  const shoreGroup = new THREE.Group();
  const sandBank = new THREE.Mesh(new THREE.BoxGeometry(10, 1.35, 16), makeMat(0xc8a97e, 0.92, 0.0));
  sandBank.position.set(-6.9, 0.15, 0);
  sandBank.receiveShadow = true;
  shoreGroup.add(sandBank);

  const grassTop = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.36, 15.6), makeMat(0x4b7f52, 0.9, 0.0));
  grassTop.position.set(-7.1, 0.86, 0);
  grassTop.receiveShadow = true;
  shoreGroup.add(grassTop);

  // Gentle coastal hills in the distance for depth
  const hillMat = makeMat(0x234459, 0.92, 0.0);
  const hillSpecs = [
    [13, -0.2, -13, 8.5, 3.2, 5.2],
    [4, -0.2, -15, 10.5, 4.1, 5.8],
    [-8, 0.2, -12, 7.5, 3.8, 5.0],
  ];
  for (const [x, y, z, sx, sy, sz] of hillSpecs) {
    const h = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), hillMat);
    h.scale.set(sx, sy, sz);
    h.position.set(x, y, z);
    shoreGroup.add(h);
  }

  // Smooth shoreline boulders & reeds
  const rockMat = makeMat(0x64748b, 0.88, 0.04);
  for (const [x, y, z, s] of [
    [-2.4, 0.42, -2.5, 0.55],
    [-2.2, 0.3, 2.7, 0.48],
    [-2.8, 0.58, 3.2, 0.68],
  ]) {
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 1), rockMat);
    r.position.set(x, y, z);
    r.scale.set(1.2, 0.72, 1.0);
    r.castShadow = true;
    r.receiveShadow = true;
    shoreGroup.add(r);
  }

  const reedMat = makeMat(0x528a56, 0.85, 0.0);
  const reeds = [];
  for (const [x, z] of [
    [-2.1, -2.1], [-2.2, -2.35], [-1.95, -2.65],
    [-2.05, 2.2], [-2.25, 2.45], [-1.9, 2.8],
  ]) {
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 1.15, 6), reedMat);
    stalk.position.set(x, 0.55, z);
    shoreGroup.add(stalk);
    reeds.push(stalk);
  }
  scene.add(shoreGroup);

  // Timber Jetty / Pier (x from -2.4 to +3.4, deck surface y = 0.85)
  const pierGroup = new THREE.Group();
  const woodDark = makeMat(0x6b4b32, 0.86, 0.02);
  const woodPlank = makeMat(0x9a6d47, 0.82, 0.02);
  const woodAlt = makeMat(0x8d613e, 0.84, 0.02);

  // Support pilings
  for (const px of [-2.0, -0.3, 1.4, 3.1]) {
    for (const pz of [-1.42, 1.42]) {
      const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 2.15, 10), woodDark);
      piling.position.set(px, 0.25, pz);
      piling.castShadow = true;
      piling.receiveShadow = true;
      pierGroup.add(piling);
    }
  }
  // Longitudinal beams
  for (const bz of [-1.25, 0, 1.25]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.16, 0.16), woodDark);
    beam.position.set(0.5, 0.68, bz);
    pierGroup.add(beam);
  }
  // Individual timber planks
  for (let i = 0; i < 18; i++) {
    const px = -2.35 + i * 0.335;
    const plank = new THREE.Mesh(
      new THREE.BoxGeometry(0.29, 0.09, 3.15),
      i % 2 === 0 ? woodPlank : woodAlt
    );
    plank.position.set(px, 0.805, 0);
    plank.castShadow = true;
    plank.receiveShadow = true;
    pierGroup.add(plank);
  }

  // Harbour lantern post on pier corner
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 2.35, 8), woodDark);
  post.position.set(3.1, 1.98, -1.42);
  post.castShadow = true;
  pierGroup.add(post);

  const armPost = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.07, 0.07), woodDark);
  armPost.position.set(2.92, 3.05, -1.42);
  pierGroup.add(armPost);

  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.4,
    roughness: 0.2,
  });
  const lanternBulb = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 1), lanternMat);
  lanternBulb.position.set(2.74, 2.86, -1.42);
  pierGroup.add(lanternBulb);

  const lanternLight = new THREE.PointLight(0xffb74d, 0.6, 11, 1.6);
  lanternLight.position.set(2.74, 2.82, -1.42);
  pierGroup.add(lanternLight);
  scene.add(pierGroup);

  // Community Tool Shed / Workshop Bench on shore (x = -4.2, z = -2.2)
  const shedGroup = new THREE.Group();
  shedGroup.position.set(-4.35, 1.04, -2.35);
  const shedFloor = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.12, 1.6), woodDark);
  shedFloor.receiveShadow = true;
  shedGroup.add(shedFloor);

  for (const [cx, cz] of [[-1.0, -0.68], [1.0, -0.68], [-1.0, 0.68], [1.0, 0.68]]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.85, 0.11), woodDark);
    col.position.set(cx, 0.96, cz);
    col.castShadow = true;
    shedGroup.add(col);
  }
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(2.15, 1.75, 0.08), makeMat(0x334e68, 0.85, 0.05));
  backWall.position.set(0, 0.92, -0.68);
  backWall.castShadow = true;
  shedGroup.add(backWall);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 2.0), makeMat(0x2a6f8f, 0.72, 0.1));
  roof.position.set(0, 1.94, 0);
  roof.rotation.x = 0.12;
  roof.castShadow = true;
  shedGroup.add(roof);

  // Workbench & spare rods + tackle box
  const bench = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.1, 0.58), woodPlank);
  bench.position.set(0, 0.72, -0.25);
  shedGroup.add(bench);
  const tackleBox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.28), makeMat(0x0d9488, 0.55, 0.12));
  tackleBox.position.set(-0.45, 0.88, -0.25);
  tackleBox.castShadow = true;
  shedGroup.add(tackleBox);
  for (let i = 0; i < 3; i++) {
    const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.022, 1.65, 6), makeMat(0xd4a373, 0.6, 0.05));
    spare.position.set(0.45 + i * 0.16, 0.88, -0.52);
    spare.rotation.z = -0.14;
    shedGroup.add(spare);
  }
  scene.add(shedGroup);

  // Pier dining table & ceramic plate (for Day 1-3 handout)
  const tableGroup = new THREE.Group();
  tableGroup.position.set(-0.35, 0.85, 0.2);
  const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 16), woodPlank);
  tableTop.position.y = 0.52;
  tableTop.castShadow = true;
  tableTop.receiveShadow = true;
  tableGroup.add(tableTop);
  const tableLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.52, 10), woodDark);
  tableLeg.position.y = 0.26;
  tableGroup.add(tableLeg);

  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.19, 0.035, 16), makeMat(0xe2e8f0, 0.3, 0.05));
  plate.position.y = 0.57;
  tableGroup.add(plate);

  const plateFish = createFish(0x93c5fd, 0x38bdf8, 0.72);
  plateFish.position.set(0, 0.65, 0);
  plateFish.rotation.y = 0.4;
  plateFish.visible = false;
  tableGroup.add(plateFish);
  scene.add(tableGroup);

  // Delivery parcel (Chapter 1)
  const parcelGroup = new THREE.Group();
  const parcelBox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.36), makeMat(0xd99b52, 0.8, 0.02));
  parcelBox.castShadow = true;
  parcelGroup.add(parcelBox);
  const ribbonMat = makeMat(0xf43f5e, 0.5, 0.05);
  const rib1 = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.31, 0.07), ribbonMat);
  const rib2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.31, 0.38), ribbonMat);
  parcelGroup.add(rib1, rib2);
  const parcelLid = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 0.39), makeMat(0xe5ad68, 0.78, 0.02));
  parcelLid.position.y = 0.17;
  parcelGroup.add(parcelLid);
  parcelGroup.visible = false;
  scene.add(parcelGroup);

  // Woven baskets for Sam, Mia, and Noah
  const samBasket = createBasket();
  samBasket.position.set(1.55, 0.85, 0.95);
  scene.add(samBasket);

  const miaBasket = createBasket();
  miaBasket.position.set(0.45, 0.85, -1.18);
  miaBasket.visible = false;
  scene.add(miaBasket);

  const noahBasket = createBasket();
  noahBasket.position.set(1.55, 0.85, 1.2);
  noahBasket.visible = false;
  scene.add(noahBasket);

  // High-contrast striped barrier gate (Mode B: blocked access) at x = -1.9
  const gateGroup = new THREE.Group();
  gateGroup.position.set(-1.95, 0.85, 0);
  const gatePostMat = makeMat(0x1e293b, 0.6, 0.3);
  for (const gz of [-1.45, 1.45]) {
    const gp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.35, 0.16), gatePostMat);
    gp.position.set(0, 0.68, gz);
    gp.castShadow = true;
    gateGroup.add(gp);
  }
  const gateBar = new THREE.Group();
  gateBar.position.set(0, 0.98, -1.42);
  for (let i = 0; i < 8; i++) {
    const seg = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.18, 0.36),
      makeMat(i % 2 === 0 ? 0xfacc15 : 0x1e293b, 0.5, 0.1)
    );
    seg.position.set(0, 0, 0.18 + i * 0.36);
    seg.castShadow = true;
    gateBar.add(seg);
  }
  gateGroup.add(gateBar);
  gateGroup.visible = false;
  scene.add(gateGroup);

  // Subsurface swimming fish (8 fish, brighter and slightly larger so "opportunity swims below the surface" reads clearly)
  const swimFish = [];
  for (let i = 0; i < 8; i++) {
    const bodyCol = i % 2 === 0 ? 0xbae6fd : 0xe0f2fe;
    const finCol = 0x7dd3fc;
    const f = createFish(bodyCol, finCol, 0.85 + (i % 3) * 0.18);
    f.userData = {
      cx: 4.2 + (i % 4) * 1.2,
      cz: -2.0 + (i % 3) * 2.0,
      rx: 1.1 + (i % 3) * 0.4,
      rz: 0.75 + (i % 2) * 0.45,
      speed: 0.38 + (i % 4) * 0.12,
      phase: i * 1.05,
      depth: -0.22 - (i % 3) * 0.07,
    };
    scene.add(f);
    swimFish.push(f);
  }

  // Pool of arcing catch fish (up to 3 simultaneous)
  const catchPool = [0, 1, 2].map(() => {
    const f = createFish(0xbae6fd, 0x38bdf8, 0.92);
    f.visible = false;
    scene.add(f);
    return f;
  });

  // Pool of expanding water ripple rings (up to 6)
  const ripplePool = [0, 1, 2, 3, 4, 5].map(() => {
    const r = new THREE.Mesh(
      new THREE.RingGeometry(0.14, 0.21, 28),
      new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.8, side: THREE.DoubleSide })
    );
    r.rotation.x = -Math.PI * 0.5;
    r.position.y = 0.04;
    r.visible = false;
    scene.add(r);
    return r;
  });

  // Golden know-how sparks (mentor -> learner arc)
  const sparkPool = [];
  for (let i = 0; i < 8; i++) {
    const s = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0 })
    );
    s.visible = false;
    scene.add(s);
    sparkPool.push(s);
  }

  // Inclusive stylised characters
  const chars = {
    sam: createCharacter({ skin: 0xc6865c, coat: 0xe06d53, pants: 0x263548, accent: 0xfde68a, hat: "beanie" }),
    alex: createCharacter({ skin: 0x8d5524, coat: 0xf59e0b, pants: 0x2c3e50, accent: 0xfef3c7, hat: "sunhat" }),
    mia: createCharacter({ skin: 0xe8b896, coat: 0x0d9488, pants: 0x1e293b, accent: 0x99f6e4, hat: "bob" }),
    noah: createCharacter({ skin: 0x6f4329, coat: 0x3b82f6, pants: 0x1f2937, accent: 0xfacc15, hat: "cap" }),
  };
  Object.values(chars).forEach((c) => scene.add(c));

  // Matte-clay Blender character models (assets/models/*.glb). The procedural characters
  // above stay as the fallback: each model only replaces its procedural twin once loaded.
  // The .glb rig uses the same node names, pivots and +X forward axis as createCharacter,
  // so the existing pose code drives the loaded models unchanged.
  let lastState = null;
  const MODEL_VERSION = "?v=4";
  function adoptModel(key, gltfScene) {
    const root = chars[key];
    const u = root.userData;
    const model = gltfScene.getObjectByName("character") || gltfScene;
    const parts = {};
    for (const name of ["leftLeg", "rightLeg", "torso", "headGroup", "leftArm", "rightArm"]) {
      const node = model.getObjectByName(name);
      if (!node) return false;
      parts[name] = node;
    }
    // Move the procedural rod (kept for the fishing line) onto the model's right hand.
    parts.rightArm.add(u.rodGroup);
    // Hide the procedural meshes, keeping the rod.
    const keep = new Set();
    u.rodGroup.traverse((o) => keep.add(o));
    root.traverse((o) => {
      if (o.isMesh && !keep.has(o)) o.visible = false;
    });
    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    root.add(model);
    Object.assign(u, parts, { mouth: null, leftBrow: null, rightBrow: null, modelLoaded: true });
    return true;
  }
  if (typeof fetch === "function") {
    const loader = new GLTFLoader();
    Promise.allSettled(
      Object.keys(chars).map(
        (key) =>
          new Promise((resolve, reject) => {
            loader.load(`assets/models/${key}.glb${MODEL_VERSION}`, (gltf) => resolve([key, gltf]), undefined, reject);
          })
      )
    ).then((results) => {
      let any = false;
      for (const r of results) {
        if (r.status !== "fulfilled") continue;
        const [key, gltf] = r.value;
        try {
          if (adoptModel(key, gltf.scene)) any = true;
        } catch {
          /* keep the procedural fallback for this character */
        }
      }
      // Redraw even when paused (shared ?pause=1 links, reduced motion) so models appear.
      if (any && lastState) render(lastState);
    });
  }

  const lines = {
    sam: createFishingLine(scene),
    alex: createFishingLine(scene),
    mia: createFishingLine(scene),
    noah: createFishingLine(scene),
  };

  // Floating 3D-projected HTML tags in overlayEl
  const tagEls = {};
  function ensureTag(key, cls = "tag") {
    if (!tagEls[key]) {
      const el = document.createElement("div");
      el.className = cls;
      overlayEl.appendChild(el);
      tagEls[key] = el;
    }
    return tagEls[key];
  }

  const tmpVec = new THREE.Vector3();
  const tipWorld = new THREE.Vector3();
  const pendingTags = [];

  function projectTag(key, worldPos, text, visible, cls = "tag") {
    const el = ensureTag(key, cls);
    if (!visible) {
      el.style.opacity = "0";
      return;
    }
    tmpVec.set(worldPos[0], worldPos[1], worldPos[2]);
    tmpVec.project(camera);
    if (tmpVec.z > 1) {
      el.style.opacity = "0";
      return;
    }
    const w = overlayEl.clientWidth || 1;
    const h = overlayEl.clientHeight || 1;
    const sx = (tmpVec.x * 0.5 + 0.5) * w;
    const sy = (-tmpVec.y * 0.5 + 0.5) * h;
    if (sx < 68 || sx > w - 68 || sy < 60 || sy > h - 16) {
      el.style.opacity = "0";
      return;
    }
    if (el.textContent !== text) el.textContent = text;
    pendingTags.push({ el, sx, sy, key });
  }

  function resolveLabelCollisions() {
    // Separate overlapping labels using their real sizes, keeping each close to its character.
    // Labels are anchored bottom-centre. The on-stage HUD pills count as obstacles.
    // Preference order: stay put, shift up, shift down, then slide sideways.
    const placed = [];
    const oRect = overlayEl.getBoundingClientRect();
    const oW = overlayEl.clientWidth || 1;
    const oH = overlayEl.clientHeight || 1;
    const gap = 5;
    const hud = overlayEl.parentElement && overlayEl.parentElement.querySelector(".hud");
    if (hud) {
      for (const pill of hud.querySelectorAll(".pill")) {
        const r = pill.getBoundingClientRect();
        if (r.width > 0) placed.push({ left: r.left - oRect.left, right: r.right - oRect.left, top: r.top - oRect.top, bottom: r.bottom - oRect.top });
      }
    }
    const hits = (left, right, top, bottom) =>
      placed.some((p) => left < p.right + gap && p.left < right + gap && top < p.bottom + gap && p.top < bottom + gap);
    for (const tag of pendingTags) {
      const w = tag.el.offsetWidth || 90;
      const h = tag.el.offsetHeight || 24;
      const fits = (sx, sy) => {
        const left = sx - w / 2;
        const right = sx + w / 2;
        if (left < 4 || right > oW - 4 || sy - h < 4 || sy > oH - 4) return false;
        return !hits(left, right, sy - h, sy);
      };
      let sx = tag.sx;
      let sy = tag.sy;
      if (!fits(sx, sy)) {
        let found = false;
        // Vertical nudges first (keeps the label centred over its character)
        for (let step = 1; step <= 12 && !found; step++) {
          const up = tag.sy - step * (h * 0.5 + gap);
          if (fits(sx, up)) { sy = up; found = true; break; }
          const down = tag.sy + step * (h * 0.5 + gap);
          if (fits(sx, down)) { sy = down; found = true; break; }
        }
        // Then sideways slides, slightly above or below the original spot
        for (let step = 1; step <= 16 && !found; step++) {
          for (const dx of [step * 14, -step * 14]) {
            for (const dy of [0, -(h + gap), h + gap]) {
              if (fits(tag.sx + dx, tag.sy + dy)) { sx = tag.sx + dx; sy = tag.sy + dy; found = true; break; }
            }
            if (found) break;
          }
        }
        if (!found) {
          // Fallback: stack upward as far as the stage allows
          sy = Math.max(h + 4, tag.sy - (h + gap));
        }
      }
      tag.el.style.opacity = "1";
      tag.el.style.transform = `translate(${Math.round(sx)}px, ${Math.round(sy)}px) translate(-50%, -100%)`;
      placed.push({ left: sx - w / 2, right: sx + w / 2, top: sy - h, bottom: sy });
    }
    pendingTags.length = 0;
  }

  function resize() {
    const parent = canvas.parentElement;
    if (!parent) return;
    const w = Math.max(1, parent.clientWidth);
    const h = Math.max(1, parent.clientHeight);
    renderer.setSize(w, h, false);
    const aspect = w / h;
    camera.aspect = aspect;
    // Widen FOV on narrow/portrait so the shed and left-side characters stay in frame
    if (aspect < 0.9) camera.fov = 54;
    else if (aspect < 1.25) camera.fov = 48;
    else camera.fov = 40;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener("resize", resize);

  function updateCharacter(key, data, sec) {
    const mesh = chars[key];
    const lineObj = lines[key];
    mesh.visible = data.visible;
    if (!data.visible) {
      lineObj.line.visible = false;
      lineObj.bobber.visible = false;
      return;
    }
    // Ground height: pier deck is y = 0.85 for x >= -2.35, shore is y = 1.04 for x < -2.35
    const groundY = data.x < -2.4 ? 1.04 : 0.85;
    const stride = data.walk > 0 ? Math.sin(sec * 8.5) * 0.42 : 0;
    const bob = data.walk > 0 ? Math.abs(Math.sin(sec * 8.5)) * 0.05 : Math.sin(sec * 2.2 + data.x) * 0.015;
    const sitDrop = data.pose === "sit" ? 0.32 : 0;

    mesh.position.set(data.x, groundY + bob - sitDrop, data.z);
    mesh.rotation.y = data.rotY;

    const u = mesh.userData;
    if (data.pose === "sit") {
      u.leftLeg.rotation.z = 1.15;
      u.rightLeg.rotation.z = 1.15;
      u.leftLeg.position.y = 0.22;
      u.rightLeg.position.y = 0.22;
    } else {
      u.leftLeg.rotation.z = stride;
      u.rightLeg.rotation.z = -stride;
      u.leftLeg.position.y = 0.48;
      u.rightLeg.position.y = 0.48;
    }
    u.rodGroup.visible = !!data.hasRod;

    // Arm, head poses & simple expressions
    let headZ = 0;
    let mouthScale = 1;
    let browLift = 0;
    if (data.pose === "carry") {
      u.leftArm.rotation.z = 0.85;
      u.rightArm.rotation.z = 0.85;
      headZ = 0.05;
    } else if (data.pose === "eat") {
      u.leftArm.rotation.z = 0.45;
      u.rightArm.rotation.z = 0.7 + Math.sin(sec * 4.5) * 0.18;
      headZ = -0.18;
      mouthScale = 1.25;
    } else if (data.pose === "lookWater") {
      u.leftArm.rotation.z = 0.15;
      u.rightArm.rotation.z = 0.15;
      headZ = -0.32;
      browLift = 0.04;
    } else if (data.pose === "sit") {
      u.leftArm.rotation.z = 0.25;
      u.rightArm.rotation.z = 0.25;
      headZ = 0.04;
    } else if (data.pose === "cast" || data.pose === "teach") {
      const flex = data.rodFlex || 0;
      u.leftArm.rotation.z = 0.28;
      u.rightArm.rotation.z = 0.72 + Math.sin(sec * 2.0) * 0.05 + flex * 0.42;
      u.rodGroup.rotation.z = -0.18 + data.rodCast * 0.32 - flex * 0.35;
      headZ = -0.06;
    } else if (data.pose === "celebrate") {
      u.leftArm.rotation.z = 1.65 + Math.sin(sec * 5.0) * 0.25;
      u.rightArm.rotation.z = 1.65 - Math.sin(sec * 5.0) * 0.25;
      headZ = 0.12;
      mouthScale = 1.4;
      browLift = 0.06;
    } else if (data.pose === "blocked") {
      u.leftArm.rotation.z = 0.55 + Math.sin(sec * 2.5) * 0.12;
      u.rightArm.rotation.z = 0.55 - Math.sin(sec * 2.5) * 0.12;
      headZ = -0.15;
      browLift = -0.03;
    } else if (data.pose === "learn") {
      u.leftArm.rotation.z = 0.2;
      u.rightArm.rotation.z = 0.2;
      headZ = 0.08;
      browLift = 0.03;
    } else {
      u.leftArm.rotation.z = -stride * 0.6;
      u.rightArm.rotation.z = stride * 0.6;
      headZ = 0;
    }

    // Slight head turn toward camera at key beats
    if (data.pose === "lookWater" || data.pose === "celebrate" || data.pose === "sit") {
      headZ += Math.sin(sec * 0.8) * 0.04;
    }
    u.headGroup.rotation.z = headZ;

    // Simple expression updates
    if (u.mouth) u.mouth.scale.setScalar(mouthScale);
    if (u.leftBrow) u.leftBrow.position.y = 0.055 + browLift;
    if (u.rightBrow) u.rightBrow.position.y = 0.055 + browLift;

    // Fishing line & bobber when casting
    if (data.hasRod && data.rodCast > 0.15) {
      mesh.updateMatrixWorld(true);
      u.rodTip.getWorldPosition(tipWorld);
      const bx = data.x + 2.75 * data.rodCast;
      const bz = data.z + (key === "mia" ? -0.08 : key === "noah" ? 0.1 : 0.02);
      const by = 0.02 + Math.sin(sec * 3.4 + data.z * 2) * 0.035 - (data.rodFlex || 0) * 0.08;

      lineObj.bobber.visible = true;
      lineObj.bobber.position.set(bx, by, bz);

      const posAttr = lineObj.line.geometry.attributes.position;
      const midX = (tipWorld.x + bx) * 0.5;
      const midZ = (tipWorld.z + bz) * 0.5;
      const sag = 0.35 * (1 - (data.rodFlex || 0) * 0.8);
      const midY = (tipWorld.y + by) * 0.5 - sag;
      for (let i = 0; i < 14; i++) {
        const t = i / 13;
        const inv = 1 - t;
        const lx = inv * inv * tipWorld.x + 2 * inv * t * midX + t * t * bx;
        const ly = inv * inv * tipWorld.y + 2 * inv * t * midY + t * t * by;
        const lz = inv * inv * tipWorld.z + 2 * inv * t * midZ + t * t * bz;
        posAttr.setXYZ(i, lx, ly, lz);
      }
      posAttr.needsUpdate = true;
      lineObj.line.visible = true;
    } else {
      lineObj.line.visible = false;
      lineObj.bobber.visible = false;
    }
  }

  function render(state) {
    lastState = state;
    const sec = state.ms / 1000;

    // Sky, fog, sunlight & harbour lantern mood
    const coolBg = new THREE.Color(0x0f1f33);
    const warmBg = new THREE.Color(0x1b3754);
    bgColor.copy(coolBg).lerp(warmBg, state.warmth);
    scene.background.copy(bgColor);
    scene.fog.color.copy(bgColor);

    const sunCool = new THREE.Color(0xb8d4f2);
    const sunWarm = new THREE.Color(0xffdfa8);
    sun.color.copy(sunCool).lerp(sunWarm, state.warmth);
    sun.intensity = lerp(1.05, 2.05, state.warmth);
    sun.position.set(lerp(3, 9, state.warmth), lerp(6, 13, state.sunElevation), 6);

    lanternMat.emissiveIntensity = 0.25 + state.lanternGlow * 1.4;
    lanternLight.intensity = state.lanternGlow * 1.8;

    // Animate water waves
    const wPos = waterGeo.attributes.position;
    for (let i = 0; i < wPos.count; i++) {
      const wx = wPos.getX(i);
      const wz = wPos.getZ(i);
      const y = Math.sin(wx * 0.65 + sec * 1.8) * 0.045 + Math.cos(wz * 0.75 + sec * 1.4) * 0.035;
      wPos.setY(i, waterBaseY[i] + y);
    }
    wPos.needsUpdate = true;
    waterGeo.computeVertexNormals();

    // Gentle reed sway
    for (let i = 0; i < reeds.length; i++) {
      reeds[i].rotation.z = Math.sin(sec * 1.5 + i) * 0.09;
    }

    // Subsurface fish swimming smoothly
    for (const f of swimFish) {
      const d = f.userData;
      const a = sec * d.speed + d.phase;
      const nx = d.cx + Math.cos(a) * d.rx;
      const nz = d.cz + Math.sin(a) * d.rz;
      const vx = -Math.sin(a) * d.rx;
      const vz = Math.cos(a) * d.rz;
      f.position.set(nx, d.depth + Math.sin(sec * 2 + d.phase) * 0.03, nz);
      f.rotation.y = Math.atan2(-vz, vx);
    }

    // Delivery parcel & plate fish
    parcelGroup.visible = state.parcelVisible;
    if (state.parcelVisible) {
      parcelGroup.position.set(state.parcelPos[0], state.parcelPos[1], state.parcelPos[2]);
      parcelLid.position.y = 0.17 + state.parcelOpen * 0.26;
      parcelLid.rotation.z = -state.parcelOpen * 0.55;
    }
    plateFish.visible = state.plateFishVisible;

    // Baskets
    const updateBasket = (b, count, show) => {
      b.visible = show;
      const list = b.userData.storedFish;
      for (let i = 0; i < list.length; i++) list[i].visible = i < count;
    };
    updateBasket(samBasket, state.baskets.sam, state.ms >= 28000 && !state.blocked);
    updateBasket(miaBasket, state.baskets.mia, state.characters.mia.visible && !state.blocked);
    updateBasket(noahBasket, state.baskets.noah, state.characters.noah.visible && !state.blocked);

    // Barrier gate (Mode B)
    gateGroup.visible = state.gateClosed > 0.01;
    gateBar.rotation.x = lerp(-Math.PI * 0.46, 0, state.gateClosed);

    // Characters
    updateCharacter("sam", state.characters.sam, sec);
    updateCharacter("alex", state.characters.alex, sec);
    updateCharacter("mia", state.characters.mia, sec);
    updateCharacter("noah", state.characters.noah, sec);

    // Leaping catch fish
    for (let i = 0; i < catchPool.length; i++) {
      const f = catchPool[i];
      const c = state.catches[i];
      if (!c) {
        f.visible = false;
        continue;
      }
      f.visible = true;
      const t = c.progress;
      const x = lerp(c.from[0], c.to[0], t);
      const z = lerp(c.from[2], c.to[2], t);
      const arc = Math.sin(t * Math.PI) * 2.15;
      const y = lerp(c.from[1], c.to[1], t) + arc;
      f.position.set(x, y, z);
      f.rotation.y = Math.PI;
      f.rotation.z = (0.5 - t) * 1.4;
    }

    // Expanding water ripples
    for (let i = 0; i < ripplePool.length; i++) {
      const r = ripplePool[i];
      const rp = state.ripples[i];
      if (!rp) {
        r.visible = false;
        continue;
      }
      r.visible = true;
      r.position.set(rp.x, 0.045, rp.z);
      const sc = 0.6 + rp.phase * 4.2;
      r.scale.setScalar(sc);
      r.material.opacity = (1 - rp.phase) * 0.72 * rp.strength;
    }

    // Golden know-how sparks
    for (let i = 0; i < sparkPool.length; i++) {
      const s = sparkPool[i];
      if (state.knowHowFlow <= 0.02) {
        s.visible = false;
        continue;
      }
      s.visible = true;
      const t = ((sec * 0.55 + i / sparkPool.length) % 1);
      const x = lerp(state.knowHowFrom[0], state.knowHowTo[0], t);
      const z = lerp(state.knowHowFrom[2], state.knowHowTo[2], t);
      // Gentle chest-height arc between mentor and learner so the sparks pass below the name badges
      const y = lerp(state.knowHowFrom[1], state.knowHowTo[1], t) + Math.sin(t * Math.PI) * 0.22;
      s.position.set(x, y, z);
      s.material.opacity = Math.sin(t * Math.PI) * state.knowHowFlow * 0.95;
    }

    // Smooth camera framing + interactive orbit offset
    orbit.yaw = lerp(orbit.yaw, orbit.targetYaw, 0.12);
    orbit.pitch = lerp(orbit.pitch, orbit.targetPitch, 0.12);
    orbit.zoom = lerp(orbit.zoom, orbit.targetZoom, 0.12);

    const look = state.camera.look;
    const baseDx = state.camera.pos[0] - look[0];
    const baseDy = state.camera.pos[1] - look[1];
    const baseDz = state.camera.pos[2] - look[2];
    const cosY = Math.cos(orbit.yaw);
    const sinY = Math.sin(orbit.yaw);
    const rx = (baseDx * cosY - baseDz * sinY) * orbit.zoom;
    const rz = (baseDx * sinY + baseDz * cosY) * orbit.zoom;
    const ry = clamp(baseDy * orbit.zoom + orbit.pitch * 5.0, 2.2, 11.5);

    camera.position.set(look[0] + rx, look[1] + ry, look[2] + rz);
    camera.lookAt(look[0], look[1], look[2]);

    renderer.render(scene, camera);

    // Project clean 3D tags onto overlay
    const cSam = state.characters.sam;
    projectTag("sam", [cSam.x, 2.48, cSam.z], `Sam · ${cSam.role}`, cSam.visible);
    const cAlex = state.characters.alex;
    projectTag("alex", [cAlex.x, 2.52, cAlex.z], `Alex · ${cAlex.role}`, cAlex.visible && cAlex.x > -4.5);
    const cMia = state.characters.mia;
    projectTag("mia", [cMia.x, 2.48, cMia.z], "Mia · Neighbour", cMia.visible && cMia.x > -4.8);
    const cNoah = state.characters.noah;
    projectTag("noah", [cNoah.x, 2.48, cNoah.z], "Noah · Neighbour", cNoah.visible && cNoah.x > -4.8);
    projectTag("gate", [-1.75, 2.9, 0.55], "Pier closed — no access", state.gateClosed > 0.5, "tag warn");
    projectTag("shed", [-4.35, 3.25, -2.35], "Shared tools", state.ms >= 28000 && !state.blocked, "tag place");
    resolveLabelCollisions();
  }

  function resetView() {
    orbit.targetYaw = 0;
    orbit.targetPitch = 0;
    orbit.targetZoom = 1;
  }

  function hasOrbitOffset() {
    return Math.abs(orbit.yaw) > 0.02 || Math.abs(orbit.pitch) > 0.02 || Math.abs(orbit.zoom - 1) > 0.02;
  }

  return { kind: "webgl", render, resize, resetView, hasOrbitOffset };
}
