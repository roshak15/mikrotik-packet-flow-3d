import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const ASSET_VER = "2";
const ROUTER_GLB_URL = `./assets/mikrotik_hap_ax2_v2.glb?v=${ASSET_VER}`;
const PC_GLB_URL = `./assets/desktop_pc.glb?v=${ASSET_VER}`;
const NAS_GLB_URL = `./assets/lan_nas.glb?v=${ASSET_VER}`;
const ISP_GLB_URL = `./assets/internet_node.glb?v=${ASSET_VER}`;
const PLUG_GLB_URL = `./assets/rj45_plug.glb?v=${ASSET_VER}`;
const ANCHORS_URL = `./anchors.json?v=${ASSET_VER}`;

const ANIM_START = 1 / 24;
const ANIM_END = 40 / 24;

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

// DOM references
const appEl = document.getElementById("app");
const viewportWrap = document.getElementById("viewport-wrap");
const canvas = document.getElementById("scene-canvas");
const labelsLayer = document.getElementById("labels-layer");
const debugLabelsLayer = document.getElementById("debug-labels-layer");
const debugBadge = document.getElementById("debug-badge");
const loadingOverlay = document.getElementById("loading-overlay");
const progressFill = document.getElementById("progress-fill");
const progressText = document.getElementById("progress-text");
const panelStatus = document.getElementById("panel-status");

const explodeSlider = document.getElementById("explode-slider");
const explodeValue = document.getElementById("explode-value");
const btnAssembled = document.getElementById("btn-assembled");
const btnExploded = document.getElementById("btn-exploded");
const btnAutoFocus = document.getElementById("btn-autofocus");
const btnResetView = document.getElementById("btn-reset-view");
const btnPanelCollapse = document.getElementById("btn-panel-collapse");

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
const DEFAULT_CAM = { pos: [0.14, 0.34, 0.72], target: [0.03, 0.085, 0.08] };

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 0.06;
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
  const scale = aspect < 1.05 ? 1.28 : 1.0;
  const tgt = new THREE.Vector3(...preset.target);
  const pos = new THREE.Vector3(...preset.pos);
  const adj = tgt.clone().add(pos.sub(tgt).multiplyScalar(scale));
  return { pos: adj, target: tgt };
}

resizeViewport();
const initCam = getResponsiveCam(DEFAULT_CAM);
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

// State
let routerRoot = null;
let mixer = null;
let animActions = [];
let explodeProgress = 0.0;
let targetExplode = 0.0;
let isScrubbingSlider = false;
let autoFocusEnabled = true;

// Dirty-flag cable rebuild state (max 1x per rAF when |Δexplode| > 0.002)
let lastCableExplode = -999;
let cablesDirty = true;

const anchorObjects = new Map(); // name -> { obj: Object3D, localNormal: Vector3, label, color }
const cableRuntime = new Map();  // cableId -> { spec, plugA, plugB, endA, endB, mesh, curve }
const debugItems = [];
const deviceTags = [];
const gltfLoader = new GLTFLoader();

function loadGLBAsync(url) {
  return new Promise((resolve, reject) => {
    gltfLoader.load(url, resolve, undefined, reject);
  });
}

// Compute world position & outward unit normal for any registered anchor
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

// Deterministic explode scrubbing + dirty flag for dynamic cables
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
  }

  const pct = Math.round(explodeProgress * 100);
  if (syncSlider && !isScrubbingSlider) {
    explodeSlider.value = String(pct);
  }
  explodeValue.textContent = `${pct} %`;
}

// Runtime material override for transparent polycarbonate Stand_Base & LED LightPipe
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

// Instantiate router anchors from anchors.json onto moving router nodes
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

    // Since anchorObj.quaternion already aligns local +Z with spec.normal (or identity for +Z ports),
    // compute local normal so world normal = localNormal rotated by anchorObj world quaternion.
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

  const routerTagAnchor = new THREE.Object3D();
  routerTagAnchor.position.set(0, 0.152, 0);
  root.add(routerTagAnchor);
  const rTag = document.createElement("div");
  rTag.className = "device-tag";
  rTag.innerHTML = `<span>MikroTik hAP ax²</span><span class="ip">192.168.88.1</span>`;
  labelsLayer.appendChild(rTag);
  deviceTags.push({ obj: routerTagAnchor, el: rTag });
}

// Position an RJ45 plug clone so its internal Anchor_RJ45 lands flush on target anchor with +Z along outward normal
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
      if (cm.name === "RJ45_Accent_Collar") {
        cm.color.setHex(accentColorHex);
      }
      if (cm.transparent || cm.opacity < 0.95) {
        cm.depthWrite = false;
      }
      return cm;
    });
    obj.material = Array.isArray(obj.material) ? newMats : newMats[0];
    obj.castShadow = true;
    obj.receiveShadow = true;
  });

  // Offset clone inside wrapper so Anchor_RJ45 sits at wrapper local origin (0,0,0)
  const aRj45 = clone.getObjectByName("Anchor_RJ45");
  if (aRj45) {
    clone.position.copy(aRj45.position).negate();
  }
  wrapper.add(clone);
  const aCableEnd = clone.getObjectByName("Anchor_Cable_End");
  return { wrapper, cableEndObj: aCableEnd || wrapper };
}

function alignPlugToAnchor(plugObj, worldPos, worldNormal) {
  plugObj.position.copy(worldPos);
  plugObj.quaternion.setFromUnitVectors(_zAxis, worldNormal);
  plugObj.updateMatrixWorld(true);
}

// Build / rebuild all 3 dynamic cables (max 1x per rAF when cablesDirty is true)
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
}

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

// Initialize scene and load all 5 GLB assets + anchors.json
async function init() {
  let loadedSteps = 0;
  const totalSteps = 6;
  function bumpProgress(msg) {
    loadedSteps += 1;
    const pct = Math.round((loadedSteps / totalSteps) * 100);
    progressFill.style.width = `${pct}%`;
    progressText.textContent = `${pct} % — ${msg}`;
  }

  try {
    const anchorsData = await fetch(ANCHORS_URL).then((r) => r.json());
    bumpProgress("anchors.json");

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

    // Load 3 diorama device GLBs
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
        // Empty's local +Z in glTF points outward from the port!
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

    // Load RJ45 plug template and instantiate dynamic cables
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
    const initialExplode = DEBUG_ANCHORS ? 0.75 : 0.0;
    targetExplode = initialExplode;
    applyExplode(initialExplode, true);
    cablesDirty = true;
    rebuildDynamicCables();

    if (panelStatus) {
      panelStatus.textContent = "Milník B: 4 dioramové GLB modely a dynamické kabely aktivní";
    }
    loadingOverlay.classList.add("done");
  } catch (err) {
    console.error("Chyba inicializace 3D scény:", err);
    progressText.textContent = "Chyba při načítání 3D modelů.";
  }
}

// Slider & UI Controls
function handleSliderScrub() {
  const v = THREE.MathUtils.clamp(Number(explodeSlider.value) / 100, 0, 1);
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

btnAssembled.addEventListener("click", () => { isScrubbingSlider = false; targetExplode = 0.0; });
btnExploded.addEventListener("click", () => { isScrubbingSlider = false; targetExplode = 1.0; });

btnAutoFocus.addEventListener("click", () => {
  autoFocusEnabled = !autoFocusEnabled;
  btnAutoFocus.classList.toggle("active", autoFocusEnabled);
  btnAutoFocus.setAttribute("aria-pressed", String(autoFocusEnabled));
});

btnResetView.addEventListener("click", () => {
  const cam = getResponsiveCam(DEFAULT_CAM);
  camera.position.copy(cam.pos);
  controls.target.copy(cam.target);
  controls.update();
});

btnPanelCollapse.addEventListener("click", () => {
  const collapsed = appEl.classList.toggle("panel-collapsed");
  btnPanelCollapse.textContent = collapsed ? "▴" : "▾";
  setTimeout(resizeViewport, 260);
});

window.addEventListener("resize", resizeViewport);

// Project 3D tags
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

function animate() {
  requestAnimationFrame(animate);
  if (!isScrubbingSlider) {
    const diff = targetExplode - explodeProgress;
    if (Math.abs(diff) > 0.0015) {
      applyExplode(THREE.MathUtils.lerp(explodeProgress, targetExplode, 0.16), true);
    } else if (diff !== 0) {
      applyExplode(targetExplode, true);
    }
  }
  if (cablesDirty) {
    rebuildDynamicCables();
  }
  controls.update();
  renderer.render(scene, camera);
  projectElements(deviceTags);
  if (DEBUG_ANCHORS) projectElements(debugItems);
}

init();
requestAnimationFrame(animate);
