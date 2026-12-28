import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const ASSET_VER = "3";
const ROUTER_GLB_URL = `./assets/mikrotik_hap_ax2_v2.glb?v=${ASSET_VER}`;
const PC_GLB_URL = `./assets/desktop_pc.glb?v=${ASSET_VER}`;
const NAS_GLB_URL = `./assets/lan_nas.glb?v=${ASSET_VER}`;
const ISP_GLB_URL = `./assets/internet_node.glb?v=${ASSET_VER}`;
const PLUG_GLB_URL = `./assets/rj45_plug.glb?v=${ASSET_VER}`;
const ANCHORS_URL = `./anchors.json?v=${ASSET_VER}`;
const SCENARIOS_URL = `./scenarios.json?v=${ASSET_VER}`;

const ANIM_START = 1 / 24;
const ANIM_END = 40 / 24;
const FULL_SVG_VIEWBOX = [0, 0, 760, 400];

const URL_PARAMS = new URLSearchParams(window.location.search);
const DEBUG_ANCHORS = URL_PARAMS.get("debug") === "anchors";

// Diorama device placement around vertical Tower Case MikroTik hAP ax² (origin)
const DEVICE_LAYOUT = {
  internet_node: {
    url: ISP_GLB_URL,
    pos: [-0.28, 0, 0.10],
    rotY: -0.18,
    label: "Internet / ISP",
    ip: "1.1.1.1",
    color: "#f97316",
    labelHeight: 0.205,
  },
  lan_nas: {
    url: NAS_GLB_URL,
    pos: [0.17, 0, 0.28],
    rotY: -0.32,
    label: "LAN NAS (ether3)",
    ip: "192.168.88.20",
    color: "#10b981",
    labelHeight: 0.165,
  },
  desktop_pc: {
    url: PC_GLB_URL,
    pos: [0.35, 0, 0.08],
    rotY: 0.62,
    label: "Desktop PC (ether2)",
    ip: "192.168.88.10",
    color: "#3b82f6",
    labelHeight: 0.268,
  },
};

const CABLE_SPECS = [
  {
    id: "wan_cable",
    fromAnchor: "ether1",
    toAnchor: "internet_node_rj45",
    color: 0xf97316,
    sag: 0.036,
    midBias: [-0.04, 0.0, 0.06],
  },
  {
    id: "pc_cable",
    fromAnchor: "ether2",
    toAnchor: "desktop_pc_rj45",
    color: 0x3b82f6,
    sag: 0.032,
    midBias: [0.06, -0.005, 0.08],
  },
  {
    id: "nas_cable",
    fromAnchor: "ether3",
    toAnchor: "lan_nas_rj45",
    color: 0x10b981,
    sag: 0.028,
    midBias: [0.015, -0.008, 0.02],
  },
];

// Camera presets for Auto-Focus
const CAMERA_PRESETS = {
  overview: { pos: [0.14, 0.34, 0.72], target: [0.03, 0.085, 0.08] },
  pcb: { pos: [0.18, 0.14, 0.22], target: [-0.005, 0.072, 0.01] },
  soc: { pos: [0.135, 0.095, 0.095], target: [-0.004, 0.068, -0.004] },
  io: { pos: [0.08, 0.11, 0.25], target: [0.0, 0.072, 0.045] },
};

// DOM references
const appEl = document.getElementById("app");
const viewportWrap = document.getElementById("viewport-wrap");
const canvas = document.getElementById("scene-canvas");
const labelsLayer = document.getElementById("labels-layer");
const packetBadgeEl = document.getElementById("packet-badge");
const debugLabelsLayer = document.getElementById("debug-labels-layer");
const debugBadge = document.getElementById("debug-badge");
const loadingOverlay = document.getElementById("loading-overlay");
const progressFill = document.getElementById("progress-fill");
const progressText = document.getElementById("progress-text");

const explodeSlider = document.getElementById("explode-slider");
const explodeValue = document.getElementById("explode-value");
const btnAssembled = document.getElementById("btn-assembled");
const btnExploded = document.getElementById("btn-exploded");
const btnAutoFocus = document.getElementById("btn-autofocus");
const btnResetView = document.getElementById("btn-reset-view");
const btnPanelCollapse = document.getElementById("btn-panel-collapse");

const scenarioTabsEl = document.getElementById("scenario-tabs");
const scenarioSubtitleEl = document.getElementById("scenario-subtitle");
const btnHwOffload = document.getElementById("btn-hw-offload");
const hwOffloadLabel = document.getElementById("hw-offload-label");

const btnPlay = document.getElementById("btn-play");
const btnPrev = document.getElementById("btn-prev");
const btnNext = document.getElementById("btn-next");
const stepCounterEl = document.getElementById("step-counter");
const speedButtons = Array.from(document.querySelectorAll(".btn-speed"));

const flowSvg = document.getElementById("flow-svg");
const btnSvgFit = document.getElementById("btn-svg-fit");
const svgNodeEls = new Map();
document.querySelectorAll("[data-svg-node]").forEach((el) => {
  svgNodeEls.set(el.dataset.svgNode, el);
});

const hudStepBadge = document.getElementById("hud-step-badge");
const hudPathPill = document.getElementById("hud-path-pill");
const hudTitle = document.getElementById("hud-title");
const hudDesc = document.getElementById("hud-desc");
const hudSrc = document.getElementById("hud-src");
const hudDst = document.getElementById("hud-dst");
const hudIfaces = document.getElementById("hud-ifaces");
const hudConntrack = document.getElementById("hud-conntrack");
const hudHwPath = document.getElementById("hud-hwpath");
const hudNote = document.getElementById("hud-note");
const hudCli = document.getElementById("hud-cli");
const btnCopyCli = document.getElementById("btn-copy-cli");

if (DEBUG_ANCHORS) {
  debugBadge.classList.remove("hidden");
  debugLabelsLayer.classList.remove("hidden");
}

// Three.js Renderer & Scene
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();

const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = envTex;
scene.environmentIntensity = 0.72;
pmrem.dispose();

const camera = new THREE.PerspectiveCamera(38, 1, 0.004, 25);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 0.055;
controls.maxDistance = 1.9;
controls.maxPolarAngle = Math.PI * 0.49;

function resizeViewport() {
  const w = Math.max(1, viewportWrap.clientWidth);
  const h = Math.max(1, viewportWrap.clientHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}

function getResponsiveCam(preset) {
  const aspect = Math.max(0.4, viewportWrap.clientWidth / Math.max(1, viewportWrap.clientHeight));
  const scale = aspect < 0.95 ? 1.56 : (aspect < 1.15 ? 1.22 : 1.0);
  const tgt = new THREE.Vector3(...preset.target);
  const pos = new THREE.Vector3(...preset.pos);
  const adj = tgt.clone().add(pos.sub(tgt).multiplyScalar(scale));
  return { pos: adj, target: tgt };
}

resizeViewport();
const initCam = getResponsiveCam(CAMERA_PRESETS.overview);
camera.position.copy(initCam.pos);
controls.target.copy(initCam.target);
controls.update();

// Lighting
scene.add(new THREE.HemisphereLight(0xd6e6ff, 0x1b2230, 0.68));

const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.2);
keyLight.position.set(0.55, 0.85, 0.65);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 0.05;
keyLight.shadow.camera.far = 3.0;
const s = 0.62;
keyLight.shadow.camera.left = -s;
keyLight.shadow.camera.right = s;
keyLight.shadow.camera.top = s;
keyLight.shadow.camera.bottom = -s;
keyLight.shadow.bias = -0.0005;
keyLight.shadow.normalBias = 0.002;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.35);
rimLight.position.set(-0.55, 0.42, -0.48);
scene.add(rimLight);

const fillLight = new THREE.DirectionalLight(0xe0f2fe, 0.75);
fillLight.position.set(-0.35, 0.25, 0.55);
scene.add(fillLight);

// Diorama Studio Floor
const floorGeo = new THREE.CircleGeometry(0.92, 72);
floorGeo.rotateX(-Math.PI / 2);
const floorMesh = new THREE.Mesh(floorGeo, new THREE.ShadowMaterial({ opacity: 0.4 }));
floorMesh.position.y = -0.001;
floorMesh.receiveShadow = true;
scene.add(floorMesh);

const gridHelper = new THREE.PolarGridHelper(0.74, 12, 6, 72, 0x2a3950, 0x172030);
gridHelper.position.y = -0.0015;
gridHelper.material.transparent = true;
gridHelper.material.opacity = 0.44;
scene.add(gridHelper);

// 3D Glowing Packet Orb + Halo + Trail Mesh
const packetGroup = new THREE.Group();
packetGroup.visible = false;
const packetCoreMat = new THREE.MeshStandardMaterial({
  color: 0x60a5fa,
  emissive: 0x3b82f6,
  emissiveIntensity: 3.2,
  roughness: 0.15,
});
const packetCoreMesh = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 20, 16), packetCoreMat);
const packetHaloMat = new THREE.MeshBasicMaterial({
  color: 0x60a5fa,
  transparent: true,
  opacity: 0.34,
  depthWrite: false,
});
const packetHaloMesh = new THREE.Mesh(new THREE.SphereGeometry(0.0115, 20, 16), packetHaloMat);
const packetLight = new THREE.PointLight(0x60a5fa, 0.6, 0.12);
packetGroup.add(packetCoreMesh, packetHaloMesh, packetLight);
scene.add(packetGroup);

const trailMat = new THREE.MeshBasicMaterial({
  color: 0x38bdf8,
  transparent: true,
  opacity: 0.72,
  depthWrite: false,
});
const trailMesh = new THREE.Mesh(new THREE.BufferGeometry(), trailMat);
trailMesh.visible = false;
trailMesh.renderOrder = 10;
scene.add(trailMesh);

// Die Glow Highlights (attached directly onto SoC anchors!)
const dieGlows = {
  cpu: null,
  ppe: null,
  phy: null,
};

// State
let routerRoot = null;
let mixer = null;
let animActions = [];
let explodeProgress = 0.0;
let targetExplode = 0.0;
let isScrubbingSlider = false;
let userLockedExplode = false;
let autoFocusEnabled = true;

// Dirty-flag rebuild guards (max 1x per rAF when |Δexplode| > 0.002)
let lastCableExplode = -999;
let cablesDirty = true;
let packetPathDirty = true;

// Scenario & Playback State (driven strictly by scenarios.json)
let scenariosData = null;
let activeScenarioId = null;
let hwOffloadEnabled = true;
let activeStepIdx = 0;
let isPlaying = true;
let playbackSpeed = 1.0;
let stepProgress = 0.0; // 0..1 within current step
let activePacketCurve = null;
let svgFullView = false;

// SVG Smooth ViewBox Pan/Zoom state
let svgCurVB = [...FULL_SVG_VIEWBOX];
let svgTargetVB = [...FULL_SVG_VIEWBOX];

// Camera Tween
let camTween = null;

const anchorObjects = new Map();
const cableRuntime = new Map();
const debugItems = [];
const deviceTags = [];
const gltfLoader = new GLTFLoader();

function loadGLBAsync(url) {
  return new Promise((resolve, reject) => {
    gltfLoader.load(url, resolve, undefined, reject);
  });
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function tweenCameraToPreset(presetKey, durationMs = 700) {
  const raw = CAMERA_PRESETS[presetKey] || CAMERA_PRESETS.overview;
  const resp = getResponsiveCam(raw);
  camTween = {
    startPos: camera.position.clone(),
    endPos: resp.pos.clone(),
    startTarget: controls.target.clone(),
    endTarget: resp.target.clone(),
    startTime: performance.now(),
    duration: durationMs,
  };
}

const _tmpQuat = new THREE.Quaternion();
function getAnchorWorldPose(anchorName, outPos = new THREE.Vector3(), outNormal = new THREE.Vector3()) {
  const info = anchorObjects.get(anchorName);
  if (!info) return null;
  info.obj.updateWorldMatrix(true, false);
  info.obj.getWorldPosition(outPos);
  info.obj.getWorldQuaternion(_tmpQuat);
  outNormal.copy(info.localNormal).applyQuaternion(_tmpQuat).normalize();
  return { pos: outPos, normal: outNormal };
}

// Deterministic explode scrubbing + dirty flag for cables & internal packet curves
function applyExplode(value01, syncSlider = true) {
  explodeProgress = THREE.MathUtils.clamp(value01, 0, 1);
  if (mixer && animActions.length > 0) {
    const t = THREE.MathUtils.lerp(ANIM_START, ANIM_END, explodeProgress);
    for (const action of animActions) {
      const clipDuration = action.getClip().duration;
      action.enabled = true;
      action.paused = true;
      action.time = THREE.MathUtils.clamp(t, 0, Math.max(0, clipDuration - 1e-4));
    }
    mixer.update(0);
    if (routerRoot) routerRoot.updateMatrixWorld(true);
  }
  const floorY = THREE.MathUtils.lerp(-0.001, -0.032, explodeProgress);
  floorMesh.position.y = floorY;
  gridHelper.position.y = floorY - 0.0005;

  if (Math.abs(explodeProgress - lastCableExplode) > 0.002) {
    cablesDirty = true;
    packetPathDirty = true;
  }

  const pct = Math.round(explodeProgress * 100);
  if (syncSlider && !isScrubbingSlider) {
    explodeSlider.value = String(pct);
  }
  explodeValue.textContent = `${pct} %`;
}

// Transparent polycarbonate runtime override for Stand_Base & LED LightPipe
function patchRouterMaterials(root) {
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    let isClearStand = false;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach((m) => {
      if (!m) return;
      if (m.map) m.map.anisotropy = renderer.capabilities.getMaxAnisotropy();
      if (m.name === "Mat_Clear_Polycarbonate" || (m.transmission && m.transmission > 0.7)) {
        isClearStand = true;
        m.transmission = 0;
        m.transparent = true;
        m.opacity = 0.28;
        m.color.setHex(0xd6e4f2);
        m.roughness = 0.12;
        m.metalness = 0.08;
        m.ior = 1.58;
        m.clearcoat = 1.0;
        m.clearcoatRoughness = 0.06;
        m.envMapIntensity = 1.65;
        m.depthWrite = false;
        m.polygonOffset = true;
        m.polygonOffsetFactor = 1;
        m.polygonOffsetUnits = 1;
        m.needsUpdate = true;
      } else if (m.name === "Mat_LED_LightPipe" || (m.transmission && m.transmission > 0)) {
        m.transmission = 0;
        m.transparent = true;
        m.opacity = 0.55;
        m.roughness = 0.16;
        m.clearcoat = 0.8;
        m.needsUpdate = true;
      }
    });
    obj.castShadow = !isClearStand;
    obj.receiveShadow = !isClearStand;
    if (isClearStand) obj.renderOrder = 2;
  });
}

function prepareDeviceShadows(root) {
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    let isTranslucent = false;
    mats.forEach((m) => {
      if (!m) return;
      if (m.transparent || (m.opacity !== undefined && m.opacity < 0.95)) {
        isTranslucent = true;
        m.depthWrite = false;
      }
    });
    obj.castShadow = !isTranslucent;
    obj.receiveShadow = !isTranslucent;
    if (isTranslucent) obj.renderOrder = 3;
  });
}

function attachRouterAnchors(root, anchorsData) {
  Object.entries(anchorsData.anchors || {}).forEach(([name, spec]) => {
    const parentNode = root.getObjectByName(spec.parent) || root;
    const anchorObj = new THREE.Object3D();
    anchorObj.name = `Anchor_${name}`;
    anchorObj.position.set(...spec.position);
    if (Array.isArray(spec.quaternion) && spec.quaternion.length === 4) {
      anchorObj.quaternion.set(...spec.quaternion);
    }
    parentNode.add(anchorObj);

    const desiredParentNormal = new THREE.Vector3(...(spec.normal || [0, 0, 1])).normalize();
    const invQ = anchorObj.quaternion.clone().invert();
    const localNormal = desiredParentNormal.clone().applyQuaternion(invQ).normalize();

    anchorObjects.set(name, {
      obj: anchorObj,
      localNormal,
      label: spec.label || name,
      color: spec.color || "#38bdf8",
    });
  });

  // Attach glowing die highlight pads directly to SoC & PHY anchors so they ride with explode!
  const makeDieGlow = (anchorKey, sx, sy, colorHex) => {
    const info = anchorObjects.get(anchorKey);
    if (!info) return null;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(sx, sy), mat);
    mesh.position.set(0, 0, 0.0005); // anchor local +Z points along +X chip surface!
    mesh.renderOrder = 12;
    info.obj.add(mesh);
    return { mesh, mat, baseColor: colorHex };
  };

  dieGlows.cpu = makeDieGlow("ipq6010_cpu_cores", 0.011, 0.011, 0xa855f7);
  dieGlows.ppe = makeDieGlow("ipq6010_switch_ppe", 0.0075, 0.0075, 0x22c55e);
  dieGlows.phy = makeDieGlow("qca8075_phy", 0.0115, 0.0115, 0x06b6d4);

  const routerTagAnchor = new THREE.Object3D();
  routerTagAnchor.position.set(0, 0.152, 0);
  root.add(routerTagAnchor);
  const rTag = document.createElement("div");
  rTag.className = "device-tag";
  rTag.innerHTML = `<span>MikroTik hAP ax²</span><span class="ip">192.168.88.1</span>`;
  labelsLayer.appendChild(rTag);
  deviceTags.push({ obj: routerTagAnchor, el: rTag });
}

const _zAxis = new THREE.Vector3(0, 0, 1);
function createAlignedPlug(plugTemplate, accentColorHex) {
  const wrapper = new THREE.Group();
  const clone = plugTemplate.clone(true);
  clone.traverse((obj) => {
    if (!obj.isMesh) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const newMats = mats.map((m) => {
      if (!m) return m;
      const cm = m.clone();
      if (cm.name === "RJ45_Accent_Collar") cm.color.setHex(accentColorHex);
      if (cm.transparent || cm.opacity < 0.95) cm.depthWrite = false;
      return cm;
    });
    obj.material = Array.isArray(obj.material) ? newMats : newMats[0];
    obj.castShadow = true;
    obj.receiveShadow = true;
  });

  const aRj45 = clone.getObjectByName("Anchor_RJ45");
  if (aRj45) clone.position.copy(aRj45.position).negate();
  wrapper.add(clone);
  const aCableEnd = clone.getObjectByName("Anchor_Cable_End");
  return { wrapper, cableEndObj: aCableEnd || wrapper };
}

function alignPlugToAnchor(plugObj, worldPos, worldNormal) {
  plugObj.position.copy(worldPos);
  plugObj.quaternion.setFromUnitVectors(_zAxis, worldNormal);
  plugObj.updateMatrixWorld(true);
}

const _pA = new THREE.Vector3();
const _nA = new THREE.Vector3();
const _pB = new THREE.Vector3();
const _nB = new THREE.Vector3();
const _eA = new THREE.Vector3();
const _eB = new THREE.Vector3();

function rebuildDynamicCables() {
  if (!cablesDirty || cableRuntime.size === 0) return;
  cablesDirty = false;
  lastCableExplode = explodeProgress;

  cableRuntime.forEach((entry) => {
    const poseA = getAnchorWorldPose(entry.spec.fromAnchor, _pA, _nA);
    const poseB = getAnchorWorldPose(entry.spec.toAnchor, _pB, _nB);
    if (!poseA || !poseB) return;

    alignPlugToAnchor(entry.plugA.wrapper, poseA.pos, poseA.normal);
    alignPlugToAnchor(entry.plugB.wrapper, poseB.pos, poseB.normal);

    entry.plugA.cableEndObj.getWorldPosition(_eA);
    entry.plugB.cableEndObj.getWorldPosition(_eB);

    const dist = _eA.distanceTo(_eB);
    const lead = Math.min(0.055, Math.max(0.025, dist * 0.22));

    const ctrl1 = _eA.clone().addScaledVector(poseA.normal, lead);
    const ctrl2 = _eB.clone().addScaledVector(poseB.normal, lead);
    const mid = ctrl1.clone().lerp(ctrl2, 0.5);
    mid.y = Math.max(0.008, Math.min(ctrl1.y, ctrl2.y) - entry.spec.sag);
    if (entry.spec.midBias) {
      mid.x += entry.spec.midBias[0];
      mid.y = Math.max(0.008, mid.y + entry.spec.midBias[1]);
      mid.z += entry.spec.midBias[2];
    }

    const curve = new THREE.CatmullRomCurve3([_eA.clone(), ctrl1, mid, ctrl2, _eB.clone()]);
    const newGeo = new THREE.TubeGeometry(curve, 28, 0.0022, 8, false);
    const oldGeo = entry.mesh.geometry;
    entry.mesh.geometry = newGeo;
    if (oldGeo) oldGeo.dispose();
    entry.curve = curve;
  });

  packetPathDirty = true;
}

// Scenario helpers (Single source of truth from scenarios.json)
function getActiveScenario() {
  if (!scenariosData) return null;
  return scenariosData.scenarios.find((sc) => sc.id === activeScenarioId) || scenariosData.scenarios[0];
}

function getActiveSteps() {
  const sc = getActiveScenario();
  if (!sc) return [];
  if (sc.hasHwOffloadToggle) {
    return hwOffloadEnabled ? sc.hwOffloadOnSteps : sc.hwOffloadOffSteps;
  }
  return sc.steps || [];
}

function getCurrentStep() {
  const steps = getActiveSteps();
  if (steps.length === 0) return null;
  return steps[Math.min(activeStepIdx, steps.length - 1)];
}

// Build 3D curve & pulsing trail for active step
function rebuildActivePacketCurve() {
  packetPathDirty = false;
  const step = getCurrentStep();
  if (!step) {
    activePacketCurve = null;
    packetGroup.visible = false;
    trailMesh.visible = false;
    return;
  }

  const col = new THREE.Color(step.packetColor || "#38bdf8");
  packetCoreMat.color.copy(col);
  packetCoreMat.emissive.copy(col);
  packetHaloMat.color.copy(col);
  packetLight.color.copy(col);
  trailMat.color.copy(col);

  // External hop directly along dynamic cable curve
  if (step.cableId && cableRuntime.has(step.cableId)) {
    const cableEntry = cableRuntime.get(step.cableId);
    if (cableEntry.curve) {
      const pts = cableEntry.curve.getPoints(24);
      if (step.cableReverse) pts.reverse();
      activePacketCurve = new THREE.CatmullRomCurve3(pts);
    }
  } else {
    // Internal hop across router anchors (ether -> magnetics -> qca8075_phy -> switch_ppe / cpu_cores)
    const names = [step.anchorFrom, ...(step.viaAnchors || []), step.anchorTo];
    const pts = [];
    for (const nm of names) {
      const pose = getAnchorWorldPose(nm, new THREE.Vector3(), new THREE.Vector3());
      if (pose) pts.push(pose.pos);
    }

    if (pts.length >= 2) {
      const first = pts[0];
      const last = pts[pts.length - 1];
      if (first.distanceTo(last) < 0.0015 && pts.length === 2) {
        // Stationary processing hover (e.g. Routing Decision / Firewall on ARM CPU cores)
        const hover = first.clone().add(new THREE.Vector3(0.0025, 0, 0));
        activePacketCurve = new THREE.CatmullRomCurve3([first.clone(), hover, first.clone()]);
      } else {
        // Lift internal PCB waypoints gently by +2 mm along +X so trace glows cleanly above IC packages
        const lifted = pts.map((p, i) => {
          const v = p.clone();
          if (i > 0 && i < pts.length - 1) v.x += 0.0025;
          return v;
        });
        activePacketCurve = new THREE.CatmullRomCurve3(lifted);
      }
    } else if (pts.length === 1) {
      activePacketCurve = new THREE.CatmullRomCurve3([pts[0], pts[0].clone().add(new THREE.Vector3(0.002, 0, 0))]);
    } else {
      activePacketCurve = null;
    }
  }

  if (activePacketCurve) {
    const oldGeo = trailMesh.geometry;
    trailMesh.geometry = new THREE.TubeGeometry(activePacketCurve, 28, 0.0014, 6, false);
    if (oldGeo) oldGeo.dispose();
    trailMesh.visible = true;
    packetGroup.visible = true;
  } else {
    trailMesh.visible = false;
    packetGroup.visible = false;
  }
}

// Update SVG Diagram (active node, clickable scenario nodes, edges, auto-pan/zoom viewBox)
function updateSvgDiagram() {
  const steps = getActiveSteps();
  const curStep = getCurrentStep();
  const scenarioNodeIds = new Set(steps.map((st) => st.svgNodeId));
  const visitedNodeIds = new Set(steps.slice(0, activeStepIdx).map((st) => st.svgNodeId));

  svgNodeEls.forEach((el, nodeId) => {
    const inSc = scenarioNodeIds.has(nodeId);
    const isAct = curStep && curStep.svgNodeId === nodeId;
    const isVis = visitedNodeIds.has(nodeId);
    el.classList.toggle("in-scenario", inSc);
    el.classList.toggle("active", Boolean(isAct));
    el.classList.toggle("visited", isVis && !isAct);
  });

  // Highlight relevant SVG edges for current scenario
  const sc = getActiveScenario();
  const edgeMap = {
    "edge-phyin-bridge": scenarioNodeIds.has("svg-phy-in") && scenarioNodeIds.has("svg-bridge-dec"),
    "edge-bridge-hwoff": scenarioNodeIds.has("svg-hw-offload"),
    "edge-hwoff-phyout": scenarioNodeIds.has("svg-hw-offload"),
    "edge-bridge-pre": scenarioNodeIds.has("svg-bridge-dec") && scenarioNodeIds.has("svg-prerouting"),
    "edge-phyin-pre": sc && sc.id === "dstnat_portfwd",
    "edge-pre-route": scenarioNodeIds.has("svg-prerouting") && scenarioNodeIds.has("svg-routing-dec"),
    "edge-route-input": scenarioNodeIds.has("svg-input"),
    "edge-input-local": scenarioNodeIds.has("svg-input") && scenarioNodeIds.has("svg-local"),
    "edge-local-route": sc && sc.id === "output_dns",
    "edge-local-output": scenarioNodeIds.has("svg-output"),
    "edge-output-post": scenarioNodeIds.has("svg-output") && scenarioNodeIds.has("svg-postrouting"),
    "edge-route-forward": scenarioNodeIds.has("svg-routing-dec") && scenarioNodeIds.has("svg-forward"),
    "edge-forward-post": scenarioNodeIds.has("svg-forward") && scenarioNodeIds.has("svg-postrouting"),
    "edge-post-phyout": scenarioNodeIds.has("svg-postrouting") && scenarioNodeIds.has("svg-phy-out"),
  };

  Object.entries(edgeMap).forEach(([edgeId, active]) => {
    const el = document.getElementById(edgeId);
    if (!el) return;
    const isHw = edgeId === "edge-bridge-hwoff" || edgeId === "edge-hwoff-phyout";
    el.classList.toggle("on-path", active && !isHw);
    el.classList.toggle("on-path-hw", active && isHw);
    el.setAttribute("marker-end", active ? (isHw ? "url(#arrow-green)" : "url(#arrow-active)") : "url(#arrow-muted)");
  });

  // Auto-pan / zoom viewBox on mobile (or whenever full view isn't locked)
  if (svgFullView || !curStep) {
    svgTargetVB = [...FULL_SVG_VIEWBOX];
  } else {
    const actEl = svgNodeEls.get(curStep.svgNodeId);
    if (actEl) {
      const cx = Number(actEl.dataset.cx || 380);
      const cy = Number(actEl.dataset.cy || 200);
      const isNarrow = window.innerWidth <= 960;
      const vw = isNarrow ? 450 : 580;
      const vh = isNarrow ? 250 : 308;
      const vx = THREE.MathUtils.clamp(cx - vw * 0.5, 0, FULL_SVG_VIEWBOX[2] - vw);
      const vy = THREE.MathUtils.clamp(cy - vh * 0.5, 0, FULL_SVG_VIEWBOX[3] - vh);
      svgTargetVB = [vx, vy, vw, vh];
    }
  }
}

// Update HUD Card & floating packet badge from active step
function updateHud() {
  const steps = getActiveSteps();
  const step = getCurrentStep();
  const sc = getActiveScenario();
  if (!step || !sc) return;

  stepCounterEl.textContent = `${activeStepIdx + 1} / ${steps.length}`;
  hudStepBadge.textContent = `Krok ${activeStepIdx + 1} z ${steps.length}`;

  const isHwStep = step.glowZone === "ppe";
  hudPathPill.textContent = isHwStep ? "HW Switch PPE (~0 % CPU)" : (step.glowZone === "cpu" ? "ARM CPU (RouterOS v7)" : "L1 / L2 Rozhraní");
  hudPathPill.classList.toggle("hw-pill", isHwStep);

  hudTitle.textContent = step.title;
  hudDesc.textContent = step.desc;

  const h = step.header || {};
  hudSrc.textContent = h.src || "—";
  hudDst.textContent = h.dst || "—";
  hudSrc.classList.toggle("nat-changed", Boolean(step.natFlash && String(h.src).includes("přepsáno")));
  hudDst.classList.toggle("nat-changed", Boolean(step.natFlash && String(h.dst).includes("přepsáno")));
  hudIfaces.textContent = `${h.inIface || "—"} → ${h.outIface || "—"}`;
  hudConntrack.textContent = h.conntrack || "—";
  hudHwPath.textContent = `${h.path || "—"} • CPU: ${h.cpuLoad || "—"}`;
  hudNote.textContent = h.note || sc.summary;
  hudCli.textContent = step.rosCli || "";

  if (step.badgeText) {
    packetBadgeEl.textContent = step.badgeText;
    packetBadgeEl.classList.toggle("nat-flash", Boolean(step.natFlash));
    packetBadgeEl.classList.remove("hidden");
  } else {
    packetBadgeEl.classList.add("hidden");
  }
}

// Apply active step (syncs 3D packet, auto-explode, Auto-Focus camera, SVG diagram, and HUD!)
function applyStep(idx, resetProgress = true) {
  const steps = getActiveSteps();
  if (steps.length === 0) return;
  activeStepIdx = ((idx % steps.length) + steps.length) % steps.length;
  if (resetProgress) stepProgress = 0.0;

  const step = getCurrentStep();
  if (!userLockedExplode && typeof step.autoExplodeTarget === "number") {
    targetExplode = step.autoExplodeTarget;
  }
  if (autoFocusEnabled && step.cameraPreset) {
    tweenCameraToPreset(step.cameraPreset, 720);
  }

  packetPathDirty = true;
  updateSvgDiagram();
  updateHud();
}

function selectScenario(scenarioId) {
  activeScenarioId = scenarioId;
  userLockedExplode = false;
  const sc = getActiveScenario();
  if (!sc) return;

  scenarioSubtitleEl.textContent = sc.subtitle;
  scenarioTabsEl.querySelectorAll(".scenario-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.scenarioId === sc.id);
    btn.setAttribute("aria-selected", String(btn.dataset.scenarioId === sc.id));
  });

  btnHwOffload.classList.toggle("hidden", !sc.hasHwOffloadToggle);
  updateHwOffloadButton();
  applyStep(0, true);
}

function updateHwOffloadButton() {
  hwOffloadLabel.textContent = hwOffloadEnabled ? "HW Offload: ON" : "HW Offload: OFF";
  btnHwOffload.classList.toggle("off", !hwOffloadEnabled);
  btnHwOffload.setAttribute("aria-pressed", String(hwOffloadEnabled));
}

function buildScenarioTabs() {
  scenarioTabsEl.innerHTML = "";
  scenariosData.scenarios.forEach((sc) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.role = "tab";
    btn.className = "scenario-tab";
    btn.dataset.scenarioId = sc.id;
    btn.textContent = sc.shortTitle;
    btn.addEventListener("click", () => selectScenario(sc.id));
    scenarioTabsEl.appendChild(btn);
  });
}

// Clickable SVG nodes -> instant jump to matching step in current scenario!
svgNodeEls.forEach((el, nodeId) => {
  el.addEventListener("click", () => {
    const steps = getActiveSteps();
    const targetIdx = steps.findIndex((st) => st.svgNodeId === nodeId);
    if (targetIdx >= 0) {
      applyStep(targetIdx, true);
    }
  });
});

function buildDebugAnchorHelpers() {
  if (!DEBUG_ANCHORS) return;
  const sphereGeo = new THREE.SphereGeometry(0.0034, 16, 12);

  anchorObjects.forEach((info, name) => {
    const col = new THREE.Color(info.color);
    const sphere = new THREE.Mesh(
      sphereGeo,
      new THREE.MeshBasicMaterial({ color: col, depthTest: false })
    );
    sphere.renderOrder = 999;
    info.obj.add(sphere);

    const arrow = new THREE.ArrowHelper(
      info.localNormal.clone().normalize(),
      new THREE.Vector3(0, 0, 0),
      0.028,
      col.getHex(),
      0.007,
      0.0045
    );
    arrow.renderOrder = 999;
    info.obj.add(arrow);

    const tag = document.createElement("div");
    tag.className = "debug-tag";
    tag.style.borderColor = info.color;
    tag.textContent = name;
    debugLabelsLayer.appendChild(tag);
    debugItems.push({ obj: info.obj, el: tag });
  });
}

// Initialize scene, load 5 GLBs + anchors.json + scenarios.json
async function init() {
  let loadedSteps = 0;
  const totalSteps = 7;
  function bumpProgress(msg) {
    loadedSteps += 1;
    const pct = Math.round((loadedSteps / totalSteps) * 100);
    progressFill.style.width = `${pct}%`;
    progressText.textContent = `${pct} % — ${msg}`;
  }

  try {
    const [anchorsData, scData] = await Promise.all([
      fetch(ANCHORS_URL).then((r) => r.json()),
      fetch(SCENARIOS_URL).then((r) => r.json()),
    ]);
    scenariosData = scData;
    bumpProgress("anchors.json & scenarios.json");

    const routerGltf = await loadGLBAsync(ROUTER_GLB_URL);
    routerRoot = routerGltf.scene;
    scene.add(routerRoot);
    patchRouterMaterials(routerRoot);
    attachRouterAnchors(routerRoot, anchorsData);

    if (routerGltf.animations && routerGltf.animations.length > 0) {
      mixer = new THREE.AnimationMixer(routerRoot);
      animActions = routerGltf.animations.map((clip) => {
        const action = mixer.clipAction(clip);
        action.setLoop(THREE.LoopRepeat, Infinity);
        action.enabled = true;
        action.paused = true;
        action.play();
        return action;
      });
    }
    bumpProgress("MikroTik hAP ax²");

    for (const [key, cfg] of Object.entries(DEVICE_LAYOUT)) {
      const gltf = await loadGLBAsync(cfg.url);
      const devRoot = gltf.scene;
      devRoot.name = `Device_${key}`;
      devRoot.position.set(...cfg.pos);
      devRoot.rotation.y = cfg.rotY;
      prepareDeviceShadows(devRoot);
      scene.add(devRoot);
      devRoot.updateMatrixWorld(true);

      const rjAnchor = devRoot.getObjectByName("Anchor_RJ45");
      if (rjAnchor) {
        anchorObjects.set(`${key}_rj45`, {
          obj: rjAnchor,
          localNormal: new THREE.Vector3(0, 0, 1),
          label: `${cfg.label} RJ45`,
          color: cfg.color,
        });
      }

      const labelAnchor = new THREE.Object3D();
      labelAnchor.position.set(0, cfg.labelHeight, 0);
      devRoot.add(labelAnchor);
      const tagEl = document.createElement("div");
      tagEl.className = "device-tag";
      tagEl.innerHTML = `<span>${cfg.label}</span><span class="ip">${cfg.ip}</span>`;
      labelsLayer.appendChild(tagEl);
      deviceTags.push({ obj: labelAnchor, el: tagEl });

      bumpProgress(cfg.label);
    }

    const plugGltf = await loadGLBAsync(PLUG_GLB_URL);
    const plugTemplate = plugGltf.scene;
    for (const spec of CABLE_SPECS) {
      const plugA = createAlignedPlug(plugTemplate, spec.color);
      const plugB = createAlignedPlug(plugTemplate, spec.color);
      scene.add(plugA.wrapper);
      scene.add(plugB.wrapper);

      const cableMat = new THREE.MeshStandardMaterial({
        color: spec.color,
        roughness: 0.48,
        metalness: 0.08,
        emissive: spec.color,
        emissiveIntensity: 0.14,
      });
      const cableMesh = new THREE.Mesh(new THREE.BufferGeometry(), cableMat);
      cableMesh.name = `Cable_${spec.id}`;
      cableMesh.castShadow = true;
      cableMesh.receiveShadow = true;
      scene.add(cableMesh);

      cableRuntime.set(spec.id, { spec, plugA, plugB, mesh: cableMesh, curve: null });
    }
    bumpProgress("RJ45 kabely");

    buildDebugAnchorHelpers();
    buildScenarioTabs();

    if (DEBUG_ANCHORS) {
      userLockedExplode = true;
      targetExplode = 0.75;
      applyExplode(0.75, true);
    }

    cablesDirty = true;
    rebuildDynamicCables();
    selectScenario(scenariosData.scenarios[0].id);
    updatePlayButton();
    bumpProgress("Hotovo");

    loadingOverlay.classList.add("done");
  } catch (err) {
    console.error("Chyba inicializace 3D scény:", err);
    progressText.textContent = "Chyba při načítání 3D modelů nebo scénářů.";
  }
}

// UI Events
function handleSliderScrub() {
  const v = THREE.MathUtils.clamp(Number(explodeSlider.value) / 100, 0, 1);
  userLockedExplode = true;
  targetExplode = v;
  applyExplode(v, false);
}

explodeSlider.addEventListener("pointerdown", () => { isScrubbingSlider = true; });
explodeSlider.addEventListener("touchstart", () => { isScrubbingSlider = true; }, { passive: true });
function endScrub() { isScrubbingSlider = false; handleSliderScrub(); }
explodeSlider.addEventListener("pointerup", endScrub);
explodeSlider.addEventListener("pointercancel", endScrub);
explodeSlider.addEventListener("touchend", endScrub, { passive: true });
explodeSlider.addEventListener("input", handleSliderScrub);
explodeSlider.addEventListener("change", endScrub);

btnAssembled.addEventListener("click", () => {
  isScrubbingSlider = false;
  userLockedExplode = true;
  targetExplode = 0.0;
});
btnExploded.addEventListener("click", () => {
  isScrubbingSlider = false;
  userLockedExplode = true;
  targetExplode = 1.0;
});

// Free OrbitControls override when user touches canvas
canvas.addEventListener("pointerdown", () => { camTween = null; });

btnAutoFocus.addEventListener("click", () => {
  autoFocusEnabled = !autoFocusEnabled;
  btnAutoFocus.classList.toggle("active", autoFocusEnabled);
  btnAutoFocus.setAttribute("aria-pressed", String(autoFocusEnabled));
  if (autoFocusEnabled) {
    const step = getCurrentStep();
    if (step && step.cameraPreset) tweenCameraToPreset(step.cameraPreset);
  }
});

btnResetView.addEventListener("click", () => {
  userLockedExplode = false;
  tweenCameraToPreset("overview", 600);
  const step = getCurrentStep();
  if (step && typeof step.autoExplodeTarget === "number") {
    targetExplode = step.autoExplodeTarget;
  }
});

btnPanelCollapse.addEventListener("click", () => {
  const collapsed = appEl.classList.toggle("panel-collapsed");
  btnPanelCollapse.textContent = collapsed ? "▴" : "▾";
  setTimeout(resizeViewport, 260);
});

function updatePlayButton() {
  btnPlay.textContent = isPlaying ? "⏸ Pauza" : "▶ Přehrát";
}

btnPlay.addEventListener("click", () => {
  isPlaying = !isPlaying;
  updatePlayButton();
});

btnPrev.addEventListener("click", () => {
  isPlaying = false;
  updatePlayButton();
  applyStep(activeStepIdx - 1, true);
});

btnNext.addEventListener("click", () => {
  isPlaying = false;
  updatePlayButton();
  applyStep(activeStepIdx + 1, true);
});

speedButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    playbackSpeed = Number(btn.dataset.speed) || 1.0;
    speedButtons.forEach((b) => b.classList.toggle("active", b === btn));
  });
});

btnHwOffload.addEventListener("click", () => {
  hwOffloadEnabled = !hwOffloadEnabled;
  updateHwOffloadButton();
  applyStep(Math.min(activeStepIdx, getActiveSteps().length - 1), true);
});

btnSvgFit.addEventListener("click", () => {
  svgFullView = !svgFullView;
  btnSvgFit.classList.toggle("active", svgFullView);
  btnSvgFit.setAttribute("aria-pressed", String(svgFullView));
  btnSvgFit.textContent = svgFullView ? "Přiblížit blok" : "Celý diagram";
  updateSvgDiagram();
});

btnCopyCli.addEventListener("click", async () => {
  const text = hudCli.textContent || "";
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    btnCopyCli.textContent = "Zkopírováno ✓";
    setTimeout(() => { btnCopyCli.textContent = "Kopírovat"; }, 1400);
  } catch {
    btnCopyCli.textContent = "Nelze kopírovat";
    setTimeout(() => { btnCopyCli.textContent = "Kopírovat"; }, 1400);
  }
});

window.addEventListener("resize", () => {
  resizeViewport();
  updateSvgDiagram();
});

// Project 3D tags & floating packet badge
const projVec = new THREE.Vector3();
function projectElements(list) {
  const w = viewportWrap.clientWidth;
  const h = viewportWrap.clientHeight;
  for (const item of list) {
    item.obj.getWorldPosition(projVec);
    projVec.project(camera);
    if (projVec.z < -1 || projVec.z > 1) {
      item.el.style.display = "none";
      continue;
    }
    const x = (projVec.x * 0.5 + 0.5) * w;
    const y = (-projVec.y * 0.5 + 0.5) * h;
    item.el.style.display = "inline-flex";
    item.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
  }
}

function projectPacketBadge() {
  if (!packetGroup.visible || packetBadgeEl.classList.contains("hidden")) return;
  const w = viewportWrap.clientWidth;
  const h = viewportWrap.clientHeight;
  projVec.copy(packetGroup.position);
  projVec.y += 0.022;
  projVec.project(camera);
  if (projVec.z < -1 || projVec.z > 1) {
    packetBadgeEl.style.display = "none";
    return;
  }
  const x = THREE.MathUtils.clamp((projVec.x * 0.5 + 0.5) * w, 86, Math.max(86, w - 86));
  const y = THREE.MathUtils.clamp((-projVec.y * 0.5 + 0.5) * h, 64, Math.max(64, h - 68));
  packetBadgeEl.style.display = "block";
  packetBadgeEl.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
}

// Main Animation Loop
let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;

  // Smooth explode interpolation
  if (!isScrubbingSlider) {
    const diff = targetExplode - explodeProgress;
    if (Math.abs(diff) > 0.0015) {
      applyExplode(THREE.MathUtils.lerp(explodeProgress, targetExplode, 0.14), true);
    } else if (diff !== 0) {
      applyExplode(targetExplode, true);
    }
  }

  // Rebuild dynamic cables & active packet path at most 1x per rAF when dirty
  if (cablesDirty) {
    rebuildDynamicCables();
  }
  if (packetPathDirty) {
    rebuildActivePacketCurve();
  }

  // Advance packet along current step curve
  const step = getCurrentStep();
  if (step && activePacketCurve) {
    const stepDurationSec = 2.6;
    if (isPlaying) {
      stepProgress += (dt * playbackSpeed) / stepDurationSec;
      if (stepProgress >= 1.0) {
        applyStep(activeStepIdx + 1, true);
      }
    } else {
      // Gentle oscillation at mid-step when paused so packet remains clearly visible
      stepProgress = 0.55 + Math.sin(now * 0.003) * 0.06;
    }

    const u = THREE.MathUtils.clamp(stepProgress, 0, 1);
    activePacketCurve.getPointAt(u, packetGroup.position);

    const pulse = 1.0 + Math.sin(now * 0.01) * 0.18;
    packetHaloMesh.scale.setScalar(pulse);
    trailMat.opacity = 0.45 + Math.sin(now * 0.008) * 0.22;
  }

  // Pulse active SoC / Switch PPE / PHY die highlight (clearly distinguishes HW Offload PPE vs ARM CPU!)
  const activeZone = step ? step.glowZone : null;
  const glowPulse = 0.55 + Math.sin(now * 0.008) * 0.25;
  Object.entries(dieGlows).forEach(([zoneKey, entry]) => {
    if (!entry) return;
    const targetOp = zoneKey === activeZone ? glowPulse : 0.0;
    entry.mat.opacity = THREE.MathUtils.lerp(entry.mat.opacity, targetOp, 0.18);
  });

  // Smooth SVG viewBox auto-pan / auto-zoom
  let vbChanged = false;
  for (let i = 0; i < 4; i++) {
    const d = svgTargetVB[i] - svgCurVB[i];
    if (Math.abs(d) > 0.35) {
      svgCurVB[i] += d * 0.14;
      vbChanged = true;
    }
  }
  if (vbChanged) {
    flowSvg.setAttribute("viewBox", svgCurVB.map((v) => v.toFixed(1)).join(" "));
  }

  // Smooth Auto-Focus camera tween
  if (camTween) {
    const t = Math.min(1, (now - camTween.startTime) / camTween.duration);
    const k = easeOutCubic(t);
    camera.position.lerpVectors(camTween.startPos, camTween.endPos, k);
    controls.target.lerpVectors(camTween.startTarget, camTween.endTarget, k);
    if (t >= 1) camTween = null;
  }

  controls.update();
  renderer.render(scene, camera);
  projectElements(deviceTags);
  projectPacketBadge();
  if (DEBUG_ANCHORS) projectElements(debugItems);
}

init();
requestAnimationFrame(animate);
