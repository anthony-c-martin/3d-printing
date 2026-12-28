import * as THREE from 'three';
import type { TrackballControls } from 'three/addons/controls/TrackballControls.js';
import type { BodyMesh, JointSpec, Simulation } from 'workbench/physics';

type Pieces = THREE.Group & { children: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] };
type Options = {
  parts: BodyMesh[]; joints: JointSpec[]; pieces: Pieces; camera: THREE.Camera;
  canvas: HTMLCanvasElement; controls: TrackballControls;
  selected(): string; draw(): void;
};
type Mode = 'gravity' | 'pose';
type Drag = { plane: THREE.Plane } & ({ mode: 'gravity' } | {
  mode: 'pose'; turn: ReturnType<Simulation['beginTurn']>; center: THREE.Vector3; normal: THREE.Vector3; start: THREE.Vector3; angle: number;
});

const ray = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const red = new THREE.Color(0xd92d2d);

/**
 * Drives assembled meshes from the shared physics simulation. Gravity mode drops parts on the bed and lets the
 * pointer pick them up; Pose mode turns individual hinges, stopping at limits or before exact-mesh overlaps.
 */
export async function startMotion({ parts, joints, pieces, camera, canvas, controls, selected, draw }: Options) {
  const { Simulation } = await import('workbench/physics');
  const sim = await Simulation.create(parts, joints);
  let mode: Mode = 'gravity', drag: Drag | undefined, pending: number | undefined;
  let last = performance.now(), checked = 0, disposed = false;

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

  function local(point: THREE.Vector3) {
    return pieces.worldToLocal(point.clone()).toArray();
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
    const name = hit.object.name;
    const facing = camera.getWorldDirection(new THREE.Vector3());
    if (mode === 'gravity') {
      sim.grab(name, local(hit.point));
      drag = { mode, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(facing, hit.point) };
    } else {
      const index = joints.findIndex(joint => joint.child === name && joint.axis);
      if (index < 0) return;
      const { anchor, axis } = sim.hinge(index);
      const center = pieces.localToWorld(new THREE.Vector3(...anchor));
      const normal = new THREE.Vector3(...axis);
      // An edge-on hinge plane can't follow the pointer, so drag across the screen and project instead.
      const plane = Math.abs(normal.dot(facing)) > .2
        ? new THREE.Plane().setFromNormalAndCoplanarPoint(normal, hit.point)
        : new THREE.Plane().setFromNormalAndCoplanarPoint(facing, hit.point);
      const start = hit.point.clone().sub(center).projectOnPlane(normal);
      drag = { mode, turn: sim.beginTurn(index), plane, center, normal, start, angle: sim.angles()[index] };
    }
    // Stop the camera controls from starting a rotation on the same press.
    e.stopImmediatePropagation();
    controls.enabled = false;
    canvas.setPointerCapture(e.pointerId);
  }

  function move(e: PointerEvent) {
    if (!drag) return;
    const target = cast(e).ray.intersectPlane(drag.plane, new THREE.Vector3());
    if (!target) return;
    if (drag.mode === 'gravity') return sim.moveGrab(local(target));
    const now = target.sub(drag.center).projectOnPlane(drag.normal);
    const turn = Math.atan2(drag.start.clone().cross(now).dot(drag.normal), drag.start.dot(now)) * 180 / Math.PI;
    pending = drag.angle + turn;
  }

  function pose() {
    if (pending === undefined || drag?.mode !== 'pose') return;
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
    sim.release();
    controls.enabled = true;
    if (mode === 'gravity') paint();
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
    get mode() { return mode; },
    setMode(next: Mode) {
      up();
      mode = next;
      paint();
    },
    reset() {
      up();
      sim.reset();
      sync();
      paint();
      draw();
    },
    frame(now: number) {
      const elapsed = Math.min((now - last) / 1000, 1 / 20);
      last = now;
      if (mode === 'gravity') {
        sim.step(elapsed);
        sync();
        // Exact mesh checks are slower than a frame, so sample them a few times a second.
        if (now - checked > 250) {
          checked = now;
          paint();
        }
        draw();
      } else pose();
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
