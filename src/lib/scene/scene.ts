import type { CameraView, OrbitView } from "@/lib/types";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const FULL_ORBIT_EPSILON = 0.001;
const ORBIT_VIEWS = Object.freeze({
  back: new THREE.Vector3(0, 0, -1),
  bottom: new THREE.Vector3(0, -1, 0),
  front: new THREE.Vector3(0, 0, 1),
  iso: new THREE.Vector3(1, 1, 1).normalize(),
  left: new THREE.Vector3(-1, 0, 0),
  right: new THREE.Vector3(1, 0, 0),
  top: new THREE.Vector3(0, 1, 0),
});

// Preset positions are offsets from their focus target, so rebuilt devices stay centred.
const CAMERA_VIEWS = Object.freeze({
  ergonomic: {
    position: [1, 5, 3],
    target: [0, 0, 0],
  },
  top: {
    position: [0.001, 9, 0.001],
    target: [0, 0, 0],
  },
  side: {
    position: [8.5, 1.8, 0.001],
    target: [0, 0.55, 0],
  },
});

export function createScene(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    // Screenshots are read from the canvas after rendering; retain its pixels for toDataURL().
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#e8ebef");

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
  camera.position.fromArray(CAMERA_VIEWS.ergonomic.position);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 3;
  controls.maxDistance = 20;
  // Avoid exact poles, where azimuth becomes undefined and orbiting can feel stuck.
  controls.minPolarAngle = FULL_ORBIT_EPSILON;
  controls.maxPolarAngle = Math.PI - FULL_ORBIT_EPSILON;
  controls.target.fromArray(CAMERA_VIEWS.ergonomic.target);

  addLighting(scene);

  const root = new THREE.Group();
  scene.add(root);
  let cameraAnimationFrame = 0;

  function cancelCameraAnimation() {
    if (cameraAnimationFrame) {
      window.cancelAnimationFrame(cameraAnimationFrame);
      cameraAnimationFrame = 0;
    }
  }

  // Manual OrbitControls input takes over from any still-running preset transition.
  controls.addEventListener("start", cancelCameraAnimation);

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    const width = Math.max(1, bounds.width);
    const height = Math.max(1, bounds.height);

    // false leaves CSS sizing to the React container; only the drawing buffer is resized here.
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Keep the keyboard framed on narrow canvases without enlarging it on wide ones.
    camera.zoom = Math.min(1, camera.aspect / 1.25);
    camera.updateProjectionMatrix();
  }

  function render() {
    // Avoid double-updating OrbitControls while a camera preset animation is already updating it.
    if (!cameraAnimationFrame) {
      controls.update();
    }
    renderer.render(scene, camera);
  }

  function setView(name: CameraView, target?: THREE.Vector3) {
    cancelCameraAnimation();
    // Unknown view names fall back to the initial camera composition.
    const view = CAMERA_VIEWS[name] || CAMERA_VIEWS.ergonomic;
    animateCamera(camera, controls, view, target ?? controls.target, function storeAnimationFrame(frame) {
      cameraAnimationFrame = frame;
    });
  }

  function setTarget(target: THREE.Vector3) {
    cancelCameraAnimation();
    // Translate the camera with the target so recentering preserves the current view direction.
    const delta = target.clone().sub(controls.target);
    camera.position.add(delta);
    controls.target.add(delta);
    controls.update();
  }

  function orbitTo(name: OrbitView) {
    const direction = ORBIT_VIEWS[name];
    if (direction) {
      orbitToDirection(direction);
    }
  }

  function orbitToDirection(direction: THREE.Vector3) {
    cancelCameraAnimation();
    const target = controls.target.clone();
    const nextDirection = direction.clone().normalize();
    // Preset orbit changes direction while retaining the user's current zoom distance.
    const distance = Math.max(camera.position.distanceTo(target), controls.minDistance);
    const nextPosition = target.clone().add(nextDirection.multiplyScalar(distance));

    animateCameraTo(
      camera,
      controls,
      nextPosition,
      target,
      undefined,
      undefined,
      function storeAnimationFrame(frame) {
        cameraAnimationFrame = frame;
      },
    );
  }

  function nudgeOrbit(deltaAzimuth: number, deltaPolar: number) {
    cancelCameraAnimation();
    const offset = camera.position.clone().sub(controls.target);
    if (offset.lengthSq() === 0) {
      return;
    }

    const spherical = new THREE.Spherical().setFromVector3(offset);
    spherical.theta += deltaAzimuth;
    spherical.phi = THREE.MathUtils.clamp(
      spherical.phi + deltaPolar,
      controls.minPolarAngle,
      controls.maxPolarAngle,
    );

    const nextOffset = new THREE.Vector3().setFromSpherical(spherical);
    camera.position.copy(controls.target).add(nextOffset);
    controls.update();
  }

  function getOrbitView() {
    const direction = getOrbitDirection();
    let activeName = "iso";
    let bestScore = -Infinity;

    // The gizmo presents the closest cardinal/iso preset while the camera itself remains free-orbit.
    Object.keys(ORBIT_VIEWS).forEach(function(name) {
      const score = direction.dot(ORBIT_VIEWS[name as OrbitView]);
      if (score > bestScore) {
        bestScore = score;
        activeName = name;
      }
    });

    return activeName;
  }

  function getOrbitDirection() {
    const offset = camera.position.clone().sub(controls.target);
    // A camera exactly at its target has no direction; keep the gizmo in its default isometric state.
    return offset.lengthSq() === 0 ? ORBIT_VIEWS.iso.clone() : offset.normalize();
  }

  function dispose() {
    cancelCameraAnimation();
    controls.removeEventListener("start", cancelCameraAnimation);
    controls.dispose();
    // Dispose renderer-owned GPU resources; avoid forceContextLoss so Strict Mode can reinitialise.
    renderer.dispose();
  }

  return {
    camera,
    controls,
    dispose,
    getOrbitDirection,
    getOrbitView,
    nudgeOrbit,
    orbitTo,
    orbitToDirection,
    render,
    renderer,
    resize,
    root,
    scene,
    setTarget,
    setView,
  };
}

function addLighting(scene: THREE.Scene) {
  // The hemisphere keeps shaded surfaces readable; the key light casts shadows and the fills shape edges.
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb7bfcb, 0.55));

  const keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(4.5, 8, 3.5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 30;

  const shadowSize = 8;
  keyLight.shadow.camera.left = -shadowSize;
  keyLight.shadow.camera.right = shadowSize;
  keyLight.shadow.camera.top = shadowSize;
  keyLight.shadow.camera.bottom = -shadowSize;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.radius = 4;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xdce4ff, 0.7);
  rimLight.position.set(-5, 3, -4);
  scene.add(rimLight);

  const fillLight = new THREE.DirectionalLight(0xfff0e0, 0.35);
  fillLight.position.set(0, 2, 6);
  scene.add(fillLight);
}

function animateCamera(
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  view: { position: number[]; target: number[] },
  target: THREE.Vector3,
  setAnimationFrame: (frame: number) => void,
) {
  const fromPosition = camera.position.clone();
  const fromTarget = controls.target.clone();
  // setView passes the current focus target, applying each preset as an offset around the device.
  const toTarget = target ? target.clone() : new THREE.Vector3().fromArray(view.target);
  const toPosition = new THREE.Vector3().fromArray(view.position).add(toTarget);

  animateCameraTo(
    camera,
    controls,
    toPosition,
    toTarget,
    fromPosition,
    fromTarget,
    setAnimationFrame,
  );
}

function animateCameraTo(
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  toPosition: THREE.Vector3,
  toTarget: THREE.Vector3,
  fromPosition: THREE.Vector3 | undefined,
  fromTarget: THREE.Vector3 | undefined,
  setAnimationFrame: (frame: number) => void,
) {
  const startPosition = fromPosition || camera.position.clone();
  const startTarget = fromTarget || controls.target.clone();
  const startOffset = startPosition.clone().sub(startTarget);
  const endOffset = toPosition.clone().sub(toTarget);
  const startSpherical = new THREE.Spherical().setFromVector3(startOffset);
  const endSpherical = new THREE.Spherical().setFromVector3(endOffset);

  // Clamp polar angle to OrbitControls limits and keep azimuth steady when targeting exact poles.
  endSpherical.phi = THREE.MathUtils.clamp(endSpherical.phi, controls.minPolarAngle, controls.maxPolarAngle);
  if (Math.hypot(endOffset.x, endOffset.z) < 1e-4) {
    endSpherical.theta = startSpherical.theta;
  }

  const twoPi = Math.PI * 2;
  const deltaTheta = ((((endSpherical.theta - startSpherical.theta + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
  const currentTarget = new THREE.Vector3();
  const currentOffset = new THREE.Vector3();
  const currentSpherical = new THREE.Spherical();
  const duration = 600;
  const start = performance.now();

  function tick(now: number) {
    // Advance both target and spherical orbit together so opposite views arc around the model.
    const progress = Math.min(1, (now - start) / duration);
    // Quadratic easing avoids abrupt camera motion at either end of a preset change.
    const eased = progress < 0.5
      ? 2 * progress * progress
      : 1 - Math.pow(-2 * progress + 2, 2) / 2;

    currentTarget.lerpVectors(startTarget, toTarget, eased);
    currentSpherical.set(
      THREE.MathUtils.lerp(startSpherical.radius, endSpherical.radius, eased),
      THREE.MathUtils.clamp(
        THREE.MathUtils.lerp(startSpherical.phi, endSpherical.phi, eased),
        controls.minPolarAngle,
        controls.maxPolarAngle,
      ),
      startSpherical.theta + deltaTheta * eased,
    );
    currentOffset.setFromSpherical(currentSpherical);

    camera.position.copy(currentTarget).add(currentOffset);
    controls.target.copy(currentTarget);
    controls.update();

    if (progress < 1) {
      setAnimationFrame(window.requestAnimationFrame(tick));
    } else {
      setAnimationFrame(0);
    }
  }

  tick(performance.now());
}
