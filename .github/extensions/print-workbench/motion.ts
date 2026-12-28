import * as THREE from 'three';
import type { TrackballControls } from 'three/addons/controls/TrackballControls.js';
import type { BodyMesh, JointSpec, Simulation } from 'workbench/physics';

type Pieces = THREE.Group & { children: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] };
type Options = {
  parts: BodyMesh[]; joints: JointSpec[]; pieces: Pieces; camera: THREE.Camera;
  canvas: HTMLCanvasElement; controls: TrackballControls;
  selected(): string; draw(): void;
};
type Drag = {
  plane: THREE.Plane; turn: ReturnType<Simulation['beginTurn']>;
  center: THREE.Vector3; normal: THREE.Vector3; start: THREE.Vector3; angle: number;
};

const ray = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const red = new THREE.Color(0xd92d2d);

/** Drag individual hinges, stopping at limits or before exact-mesh overlaps. */
export async function startMotion({ parts, joints, pieces, camera, canvas, controls, selected, draw }: Options) {
  const { Simulation } = await import('workbench/physics');
  const sim = await Simulation.create(parts, joints, { gravity: 0, contacts: false });
  let drag: Drag | undefined, pending: number | undefined, disposed = false;

  function sync() {
    for (const mesh of pieces.children) {
      const { position: p, rotation: q } = sim.pose(mesh.name);
      mesh.position.set(p.x, p.y, p.z);
      mesh.quaternion.set(q.x, q.y, q.z, q.w);
    }
  }

  function paint(overlaps = sim.interferences()) {
    const flagged = new Set(overlaps.flat());
    for (const mesh of pieces.children) {
      mesh.userData.clash = flagged.has(mesh.name);
      if (mesh.userData.clash) mesh.material.emissive.copy(red).multiplyScalar(.55);
      else mesh.material.emissive.setScalar(mesh.name === selected() ? .13 : 0);
    }
  }

  function cast(e: PointerEvent) {
    pointer.set(2 * e.offsetX / canvas.clientWidth - 1, 1 - 2 * e.offsetY / canvas.clientHeight);
    ray.setFromCamera(pointer, camera);
    return ray;
  }

  function down(e: PointerEvent) {
    if (e.button !== 0 || e.target !== canvas || drag) return;
    const hit = cast(e).intersectObjects(pieces.children.filter(mesh => mesh.visible), false)[0];
    if (!hit) return;
    const index = joints.findIndex(joint => joint.child === hit.object.name && joint.axis);
    if (index < 0) return;
    const facing = camera.getWorldDirection(new THREE.Vector3());
    const { anchor, axis } = sim.hinge(index);
    const center = pieces.localToWorld(new THREE.Vector3(...anchor));
    const normal = new THREE.Vector3(...axis);
    // An edge-on hinge plane can't follow the pointer, so drag across the screen and project instead.
    const plane = Math.abs(normal.dot(facing)) > .2
      ? new THREE.Plane().setFromNormalAndCoplanarPoint(normal, hit.point)
      : new THREE.Plane().setFromNormalAndCoplanarPoint(facing, hit.point);
    const start = hit.point.clone().sub(center).projectOnPlane(normal);
    drag = { turn: sim.beginTurn(index), plane, center, normal, start, angle: sim.angles()[index] };
    // Stop the camera controls from starting a rotation on the same press.
    e.stopImmediatePropagation();
    controls.enabled = false;
    canvas.setPointerCapture(e.pointerId);
  }

  function move(e: PointerEvent) {
    if (!drag) return;
    const target = cast(e).ray.intersectPlane(drag.plane, new THREE.Vector3());
    if (!target) return;
    const now = target.sub(drag.center).projectOnPlane(drag.normal);
    const turn = Math.atan2(drag.start.clone().cross(now).dot(drag.normal), drag.start.dot(now)) * 180 / Math.PI;
    pending = drag.angle + turn;
  }

  function pose() {
    if (pending === undefined || !drag) return;
    const result = drag.turn(pending);
    pending = undefined;
    sync();
    paint(result.overlaps);
    draw();
  }

  function up() {
    if (!drag) return;
    pose();
    drag = undefined;
    controls.enabled = true;
  }

  const host = canvas.parentElement!;
  host.addEventListener('pointerdown', down, { capture: true });
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  sync();
  paint();
  draw();

  return {
    frame: pose,
    reset() {
      up();
      sim.reset();
      sync();
      paint();
      draw();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      up();
      host.removeEventListener('pointerdown', down, { capture: true });
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      sim.free();
    },
  };
}
