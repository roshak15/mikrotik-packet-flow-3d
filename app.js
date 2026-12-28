import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const ASSET_VER = "1";
const ROUTER_GLB_URL = `./assets/mikrotik_hap_ax2_v2.glb?v=${ASSET_VER}`;
const ANCHORS_URL = `./anchors.json?v=${ASSET_VER}`;

const ANIM_START = 1 / 24;
const ANIM_END = 40 / 24;

const URL_PARAMS = new URLSearchParams(window.location.search);
const DEBUG_ANCHORS = URL_PARAMS.get("debug") === "anchors";

// Diorama device layout around the vertical Tower Case MikroTik hAP ax² (at 0,0,0)
const DEVICE_LAYOUT = {
  internet_node: {
    pos: [-0.30, 0, 0.08],
    rotY: 0.42,
    label: "Internet / ISP",
    ip: "1.1.1.1",
    color: "#f97316",
    size: [0.14, 0.18, 0.14],
    localAnchor: [0.072, 0.045, 0.0],
    localNormal: [1, 0, 0],
  },
  lan_nas: {
    pos: [0.26, 0, 0.20],
    rotY: -0.58,
    label: "LAN NAS (ether3)",
    ip: "192.168.88.20",
    color: "#10b981",
    size: [0.10, 0.14, 0.15],
    localAnchor: [-0.052, 0.042, -0.02],
    localNormal: [-1, 0, 0],
  },
  desktop_pc: {
    pos: [0.34, 0, -0.05],
    rotY: -0.32,
    label: "Desktop PC (ether2)",
    ip: "192.168.88.10",
    color: "#3b82f6",
    size: [0.11, 0.24, 0.22],
    localAnchor: [-0.058, 0.055, 0.07],
    localNormal: [-1, 0, 0],
  },
};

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
const DEFAULT_CAM = { pos: [0.16, 0.34, 0.68], target: [0.02, 0.085, 0.05] };

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 0.07;
controls.maxDistance = 1.8;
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
  const scale = aspect < 1.05 ? 1.25 : 1.0;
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
scene.add(new THREE.HemisphereLight(0xd6e6ff, 0x1b2230, 0.65));

const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.2);
keyLight.position.set(0.55, 0.85, 0.65);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 0.05;
keyLight.shadow.camera.far = 3.0;
const s = 0.58;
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

const fillLight = new THREE.DirectionalLight(0xe0f2fe, 0.72);
fillLight.position.set(-0.35, 0.25, 0.55);
scene.add(fillLight);

// Diorama Studio Floor
const floorGeo = new THREE.CircleGeometry(0.85, 72);
floorGeo.rotateX(-Math.PI / 2);
const floorMesh = new THREE.Mesh(floorGeo, new THREE.ShadowMaterial({ opacity: 0.4 }));
floorMesh.position.y = -0.001;
floorMesh.receiveShadow = true;
scene.add(floorMesh);

const gridHelper = new THREE.PolarGridHelper(0.68, 12, 6, 72, 0x2a3950, 0x172030);
gridHelper.position.y = -0.0015;
gridHelper.material.transparent = true;
gridHelper.material.opacity = 0.45;
scene.add(gridHelper);

// State
let routerRoot = null;
let mixer = null;
let animActions = [];
let explodeProgress = 0.0;
let targetExplode = 0.0;
let isScrubbingSlider = false;
let autoFocusEnabled = true;

const anchorObjects = new Map(); // name -> { obj: Object3D, normal: Vector3, label, color }
const debugItems = [];           // { obj, el }
const deviceTags = [];           // { obj, el }

// Create temporary procedural placeholders for Milestone A (replaced by Colab GLBs in Milestone B)
function buildProceduralPlaceholders() {
  Object.entries(DEVICE_LAYOUT).forEach(([key, cfg]) => {
    const group = new THREE.Group();
    group.name = `Placeholder_${key}`;
    group.position.set(...cfg.pos);
    group.rotation.y = cfg.rotY;

    const [sx, sy, sz] = cfg.size;
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(sx, sy, sz),
      new THREE.MeshStandardMaterial({
        color: 0x1e2533,
        roughness: 0.45,
        metalness: 0.25,
      })
    );
    body.position.y = sy * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const accentStrip = new THREE.Mesh(
      new THREE.BoxGeometry(sx + 0.002, 0.006, sz + 0.002),
      new THREE.MeshStandardMaterial({
        color: cfg.color,
        emissive: cfg.color,
        emissiveIntensity: 0.85,
        roughness: 0.2,
      })
    );
    accentStrip.position.y = sy - 0.012;
    group.add(accentStrip);

    // Anchor_RJ45 child
    const rjAnchor = new THREE.Object3D();
    rjAnchor.name = `${key}_rj45`;
    rjAnchor.position.set(...cfg.localAnchor);
    group.add(rjAnchor);
    anchorObjects.set(`${key}_rj45`, {
      obj: rjAnchor,
      normal: new THREE.Vector3(...cfg.localNormal).normalize(),
      label: `${key} RJ45`,
      color: cfg.color,
    });

    // Label top anchor
    const labelAnchor = new THREE.Object3D();
    labelAnchor.position.set(0, sy + 0.025, 0);
    group.add(labelAnchor);

    const tagEl = document.createElement("div");
    tagEl.className = "device-tag";
    tagEl.innerHTML = `<span>${cfg.label}</span><span class="ip">${cfg.ip}</span>`;
    labelsLayer.appendChild(tagEl);
    deviceTags.push({ obj: labelAnchor, el: tagEl });

    scene.add(group);
  });
}

// Deterministic explode scrubbing (copied from hardened mikrotik-hap-ax2-3d)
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

// Instantiate anchors.json as Object3D children of moving router nodes + optional ?debug=anchors visuals
function attachRouterAnchors(root, anchorsData) {
  const entries = Object.entries(anchorsData.anchors || {});
  entries.forEach(([name, spec]) => {
    const parentNode = root.getObjectByName(spec.parent) || root;
    const anchorObj = new THREE.Object3D();
    anchorObj.name = `Anchor_${name}`;
    anchorObj.position.set(...spec.position);
    if (Array.isArray(spec.quaternion) && spec.quaternion.length === 4) {
      anchorObj.quaternion.set(...spec.quaternion);
    }
    parentNode.add(anchorObj);

    const normalVec = new THREE.Vector3(...(spec.normal || [0, 0, 1])).normalize();
    anchorObjects.set(name, {
      obj: anchorObj,
      normal: normalVec,
      label: spec.label || name,
      color: spec.color || "#38bdf8",
    });
  });

  // Router label tag
  const routerTagAnchor = new THREE.Object3D();
  routerTagAnchor.position.set(0, 0.148, 0);
  root.add(routerTagAnchor);
  const rTag = document.createElement("div");
  rTag.className = "device-tag";
  rTag.innerHTML = `<span>MikroTik hAP ax²</span><span class="ip">192.168.88.1</span>`;
  labelsLayer.appendChild(rTag);
  deviceTags.push({ obj: routerTagAnchor, el: rTag });
}

function buildDebugAnchorHelpers() {
  if (!DEBUG_ANCHORS) return;
  const sphereGeo = new THREE.SphereGeometry(0.0032, 16, 12);

  anchorObjects.forEach((info, name) => {
    const col = new THREE.Color(info.color);
    const sphere = new THREE.Mesh(
      sphereGeo,
      new THREE.MeshBasicMaterial({ color: col, depthTest: false })
    );
    sphere.renderOrder = 999;
    info.obj.add(sphere);

    const arrow = new THREE.ArrowHelper(
      info.normal.clone().normalize(),
      new THREE.Vector3(0, 0, 0),
      0.024,
      col.getHex(),
      0.006,
      0.004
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

// Load router GLB + anchors.json
async function init() {
  buildProceduralPlaceholders();

  const anchorsResp = await fetch(ANCHORS_URL);
  const anchorsData = await anchorsResp.json();

  const loader = new GLTFLoader();
  loader.load(
    ROUTER_GLB_URL,
    (gltf) => {
      routerRoot = gltf.scene;
      scene.add(routerRoot);
      patchRouterMaterials(routerRoot);
      attachRouterAnchors(routerRoot, anchorsData);

      if (gltf.animations && gltf.animations.length > 0) {
        mixer = new THREE.AnimationMixer(routerRoot);
        animActions = gltf.animations.map((clip) => {
          const action = mixer.clipAction(clip);
          action.setLoop(THREE.LoopRepeat, Infinity);
          action.enabled = true;
          action.paused = true;
          action.play();
          return action;
        });
      }

      buildDebugAnchorHelpers();
      applyExplode(DEBUG_ANCHORS ? 0.75 : 0.0, true);
      targetExplode = DEBUG_ANCHORS ? 0.75 : 0.0;
      loadingOverlay.classList.add("done");
    },
    (xhr) => {
      if (xhr.total > 0) {
        const pct = Math.min(100, Math.round((xhr.loaded / xhr.total) * 100));
        progressFill.style.width = `${pct}%`;
        progressText.textContent = `${pct} %`;
      }
    },
    (err) => {
      console.error("Chyba načítání GLB:", err);
      progressText.textContent = "Chyba načítání modelu routeru.";
    }
  );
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
  controls.update();
  renderer.render(scene, camera);
  projectElements(deviceTags);
  if (DEBUG_ANCHORS) projectElements(debugItems);
}

init();
requestAnimationFrame(animate);
