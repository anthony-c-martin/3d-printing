// Shared by Node tests and the browser workbench, so keep this free of Node imports.
import RAPIER from "@dimforge/rapier3d-compat";

export type Vec3 = [number, number, number];
/**
 * Connects two named parts at a point in assembled coordinates. An axis makes a hinge; omit it for a ball joint.
 * Hinge limits are degrees relative to the assembled pose, positive counterclockwise about the axis.
 */
export type JointSpec = { parent: string; child: string; anchor: Vec3; axis?: Vec3; limits?: [number, number] };
export type BodyMesh = { name: string; vertices: ArrayLike<number>; triangles: ArrayLike<number> };
export type SimulationOptions = {
  /** Downward (-Z) acceleration in mm/s². */
  gravity?: number;
  /** Collide parts with each other and the bed using convex decompositions. Exact overlap checks are separate. */
  contacts?: boolean;
  /** Parts held in place, such as a base clamped to the bed. */
  fixed?: readonly string[];
  timestep?: number;
  solverIterations?: number;
  /** Scales every rotational inertia; larger values steady motor-driven chains in tests. */
  inertiaScale?: number;
};
type Pose = { position: { x: number; y: number; z: number }; rotation: { x: number; y: number; z: number; w: number } };

const radians = Math.PI / 180;
const density = 1.24e-3; // PLA, g/mm³
const point = (x = 0, y = 0, z = 0) => ({ x, y, z });
const vector = ([x, y, z]: Vec3) => point(x, y, z);
const identity = { x: 0, y: 0, z: 0, w: 1 };
let ready: Promise<void> | undefined;

/** Mass properties of a closed mesh, treating its bounding box as the inertia shape. */
function massProperties({ vertices: v, triangles: t }: BodyMesh) {
  let volume = 0, cx = 0, cy = 0, cz = 0;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < v.length; i++) {
    min[i % 3] = Math.min(min[i % 3], v[i]);
    max[i % 3] = Math.max(max[i % 3], v[i]);
  }
  for (let i = 0; i < t.length; i += 3) {
    const a = 3 * t[i], b = 3 * t[i + 1], c = 3 * t[i + 2];
    const signed = (v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) - v[a + 1] * (v[b] * v[c + 2] - v[b + 2] * v[c])
      + v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c])) / 6;
    volume += signed;
    cx += signed * (v[a] + v[b] + v[c]) / 4;
    cy += signed * (v[a + 1] + v[b + 1] + v[c + 1]) / 4;
    cz += signed * (v[a + 2] + v[b + 2] + v[c + 2]) / 4;
  }
  const [dx, dy, dz] = max.map((n, i) => n - min[i]);
  const mass = Math.max(Math.abs(volume), 1) * density;
  const center = Math.abs(volume) > 1e-6 ? point(cx / volume, cy / volume, cz / volume)
    : point((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
  return { mass, center, min, inertia: point(mass * (dy ** 2 + dz ** 2) / 12, mass * (dx ** 2 + dz ** 2) / 12, mass * (dx ** 2 + dy ** 2) / 12) };
}

function rotate(q: Pose["rotation"], { x, y, z }: Pose["position"]) {
  const tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x);
  return point(x + q.w * tx + q.y * tz - q.z * ty, y + q.w * ty + q.z * tx - q.x * tz, z + q.w * tz + q.x * ty - q.y * tx);
}
const conjugate = (q: Pose["rotation"]) => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
const multiply = (a: Pose["rotation"], b: Pose["rotation"]) => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
});

function snap(points: Float32Array, grid: number) {
  const seen = new Set<string>(), out: number[] = [];
  for (let i = 0; i < points.length; i += 3) {
    const p = [points[i], points[i + 1], points[i + 2]].map(n => Math.round(n / grid) * grid);
    const key = p.join();
    if (!seen.has(key)) { seen.add(key); out.push(...p); }
  }
  return Float32Array.from(out);
}

/**
 * Bodies start at the identity transform, so each pose is the displacement from the assembled model.
 */
export class Simulation {
  readonly names: string[];
  readonly joints: readonly JointSpec[];
  private world: RAPIER.World;
  private probe: RAPIER.World;
  private bodies: RAPIER.RigidBody[];
  private exact: RAPIER.Collider[];
  private handles: RAPIER.ImpulseJoint[];
  private ignored = new Set<string>();
  private hooks: RAPIER.PhysicsHooks;
  // Rapier only runs pair-filter hooks when stepping with an event queue.
  private events = new RAPIER.EventQueue(false);
  private hand?: { body: RAPIER.RigidBody; joint: RAPIER.ImpulseJoint };

  static async create(meshes: readonly BodyMesh[], joints: readonly JointSpec[] = [], options: SimulationOptions = {}) {
    await (ready ??= RAPIER.init());
    return new Simulation(meshes, joints, options);
  }

  private constructor(meshes: readonly BodyMesh[], joints: readonly JointSpec[], options: SimulationOptions) {
    const { gravity = 9810, contacts = true, fixed = [], timestep = 1 / 120, solverIterations = 16, inertiaScale = 1 } = options;
    this.names = [...new Set(meshes.map(mesh => mesh.name))];
    this.joints = joints;
    this.world = new RAPIER.World(point(0, 0, -gravity));
    this.world.timestep = timestep;
    this.world.numSolverIterations = solverIterations;
    this.world.lengthUnit = 1000;
    this.probe = new RAPIER.World(point());
    const index = new Map(this.names.map((name, i) => [name, i]));
    const pair = (a: number, b: number) => a < b ? `${a},${b}` : `${b},${a}`;
    this.hooks = {
      filterContactPair: (_c1, _c2, b1, b2) => this.ignored.has(pair(b1, b2)) ? null : RAPIER.SolverFlags.COMPUTE_IMPULSE,
      filterIntersectionPair: () => true,
    };
    let floor = Infinity;
    this.exact = [];
    this.bodies = this.names.map(name => {
      const parts = meshes.filter(mesh => mesh.name === name);
      const merged = { name, vertices: [] as number[], triangles: [] as number[] };
      for (const { vertices, triangles } of parts) {
        const offset = merged.vertices.length / 3;
        for (let i = 0; i < vertices.length; i++) merged.vertices.push(vertices[i]);
        for (let i = 0; i < triangles.length; i++) merged.triangles.push(triangles[i] + offset);
      }
      const { mass, center, min, inertia } = massProperties(merged);
      floor = Math.min(floor, min[2]);
      const desc = fixed.includes(name) ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic()
        .setAdditionalMassProperties(mass, center, point(inertia.x * inertiaScale, inertia.y * inertiaScale, inertia.z * inertiaScale), identity)
        .setLinearDamping(.3).setAngularDamping(1.5).setCcdEnabled(contacts).setCanSleep(contacts);
      const body = this.world.createRigidBody(desc);
      const vertices = Float32Array.from(merged.vertices), triangles = Uint32Array.from(merged.triangles);
      if (contacts) {
        const shape = RAPIER.ColliderDesc.convexDecomposition(vertices, triangles)?.shape;
        if (!(shape instanceof RAPIER.Compound)) throw new Error(`Could not build a collision shape for ${name}`);
        shape.shapes.forEach((hull, i) => {
          // Dense, nearly coplanar hull points make resting contacts unstable; a 1 mm grid keeps flat bases flat.
          const points = hull instanceof RAPIER.ConvexPolyhedron ? snap(hull.vertices, 1) : undefined;
          const desc = points && RAPIER.ColliderDesc.convexHull(points);
          if (!desc) throw new Error(`Could not build a collision hull for ${name}`);
          this.world.createCollider(desc.setTranslation(shape.positions[i].x, shape.positions[i].y, shape.positions[i].z)
            .setRotation(shape.rotations[i]).setDensity(0).setFriction(.8).setActiveHooks(RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS), body);
        });
      }
      // Exact concave meshes are only queried, so they report printed interference without pushing parts apart.
      this.exact.push(this.probe.createCollider(RAPIER.ColliderDesc.trimesh(vertices, triangles)
        .setSensor(true).setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.FIXED_FIXED)));
      return body;
    });
    if (contacts) this.world.createCollider(RAPIER.ColliderDesc.cuboid(5000, 5000, 5).setTranslation(0, 0, floor - 5).setFriction(.8));

    this.handles = joints.map(({ parent, child, anchor, axis, limits }) => {
      const [a, b] = [parent, child].map(name => {
        const i = index.get(name);
        if (i === undefined) throw new Error(`Joint references unknown part ${name}`);
        return i;
      });
      this.ignored.add(pair(this.bodies[a].handle, this.bodies[b].handle));
      const data = axis ? RAPIER.JointData.revolute(vector(anchor), vector(anchor), vector(axis))
        : RAPIER.JointData.spherical(vector(anchor), vector(anchor));
      const joint = this.world.createImpulseJoint(data, this.bodies[a], this.bodies[b], true);
      if (limits) {
        if (!(joint instanceof RAPIER.RevoluteImpulseJoint)) throw new Error(`Limits need a hinge axis: ${parent} to ${child}`);
        joint.setLimits(limits[0] * radians, limits[1] * radians);
      }
      return joint;
    });

    if (contacts) {
      // Approximate hulls can overlap where the printed parts don't; leave those pairs to the exact check.
      const settle = this.world.gravity;
      this.world.gravity = point();
      this.world.step(this.events, { filterContactPair: () => RAPIER.SolverFlags.EMPTY, filterIntersectionPair: () => true });
      this.world.gravity = settle;
      this.world.forEachCollider(a => this.world.forEachCollider(b => {
        const [p, q] = [a.parent(), b.parent()];
        if (!p || !q || p.handle >= q.handle) return;
        this.world.contactPair(a, b, manifold => {
          for (let i = 0; i < manifold.numContacts(); i++) {
            if (manifold.contactDist(i) < -.01) this.ignored.add(pair(p.handle, q.handle));
          }
        });
      }));
      this.reset();
    }
  }

  /** Advances by whole timesteps covering `seconds`. */
  step(seconds = this.world.timestep) {
    for (let i = 0, n = Math.max(1, Math.round(seconds / this.world.timestep)); i < n; i++) this.world.step(this.events, this.hooks);
  }

  pose(name: string): Pose {
    const body = this.bodies[this.names.indexOf(name)];
    return { position: body.translation(), rotation: body.rotation() };
  }

  /** Hinge angles in degrees relative to the assembled pose; NaN for ball joints. */
  angles() {
    return this.joints.map(({ parent, child, axis }) => {
      if (!axis) return NaN;
      const relative = multiply(conjugate(this.pose(parent).rotation), this.pose(child).rotation);
      const length = Math.hypot(...axis);
      const along = (relative.x * axis[0] + relative.y * axis[1] + relative.z * axis[2]) / length;
      return 2 * Math.atan2(along, relative.w) / radians;
    });
  }

  /** Current world-space anchor and axis of a joint, as carried by its parent. */
  hinge(index: number) {
    const { parent, anchor, axis = [0, 0, 1] } = this.joints[index];
    const { position, rotation } = this.pose(parent);
    const at = rotate(rotation, vector(anchor));
    const direction = rotate(rotation, vector(axis));
    const length = Math.hypot(direction.x, direction.y, direction.z);
    return {
      anchor: [at.x + position.x, at.y + position.y, at.z + position.z] as Vec3,
      axis: [direction.x / length, direction.y / length, direction.z / length] as Vec3,
    };
  }

  /**
   * Places every jointed part from hinge angles (degrees from the assembled pose), keeping root parts where they are.
   * Ball joints keep their current relative rotation. Bodies are left at rest.
   */
  setAngles(angles: readonly number[]) {
    const index = new Map(this.names.map((name, i) => [name, i]));
    const relative = this.joints.map(({ parent, child, axis }, i) => {
      if (!axis) return multiply(conjugate(this.pose(parent).rotation), this.pose(child).rotation);
      const length = Math.hypot(...axis), half = angles[i] * radians / 2, s = Math.sin(half) / length;
      return { x: axis[0] * s, y: axis[1] * s, z: axis[2] * s, w: Math.cos(half) };
    });
    const children = new Set(this.joints.map(joint => joint.child));
    const placed = new Set(this.names.filter(name => !children.has(name)));
    for (let pending = this.joints.length; pending > 0;) {
      let progress = false;
      this.joints.forEach(({ parent, child, anchor }, i) => {
        if (placed.has(child) || !placed.has(parent)) return;
        const { position, rotation } = this.pose(parent);
        const swung = rotate(relative[i], vector(anchor));
        const offset = rotate(rotation, point(anchor[0] - swung.x, anchor[1] - swung.y, anchor[2] - swung.z));
        const body = this.bodies[index.get(child)!];
        body.setTranslation(point(position.x + offset.x, position.y + offset.y, position.z + offset.z), false);
        body.setRotation(multiply(rotation, relative[i]), false);
        body.setLinvel(point(), false);
        body.setAngvel(point(), false);
        placed.add(child);
        pending--;
        progress = true;
      });
      if (!progress) throw new Error("Joints must form a tree");
    }
  }

  /**
   * Start one continuous drag. Until release, only this hinge changes, so pairs on the
   * same side of the hinge retain their initial clearance. Do not step the world mid-drag.
   */
  beginTurn(index: number) {
    const angles = this.angles();
    const limits = this.joints[index].limits;
    // Remove any solver drift before treating the two sides of this hinge as rigid groups.
    this.setAngles(angles);
    const existing = this.interferences();
    const moving = new Set([this.joints[index].child]);
    for (const parent of moving) {
      for (const joint of this.joints) if (joint.parent === parent) moving.add(joint.child);
    }
    const moved: number[] = [];
    this.exact.forEach((collider, i) => {
      const moves = moving.has(this.names[i]);
      if (moves) moved.push(i);
      // Rapier packs membership and filter masks into the upper and lower 16 bits.
      collider.setCollisionGroups(moves ? 0x00010002 : 0x00020001);
    });
    const unchanged = existing.filter(([a, b]) => moving.has(a) === moving.has(b));
    let overlaps = existing;
    return (target: number) => {
      const goal = limits ? Math.min(Math.max(target, limits[0]), limits[1]) : target;
      const start = angles[index];
      const steps = Math.ceil(Math.abs(goal - start));
      for (let i = 1; i <= steps; i++) {
        const previous = angles[index];
        angles[index] = start + (goal - start) * i / steps;
        this.setAngles(angles);
        const hits = this.query(moved);
        const hit = hits.find(([a, b]) => !overlaps.some(([x, y]) => x === a && y === b));
        if (hit) {
          angles[index] = previous;
          this.setAngles(angles);
          return { angle: previous, blockedBy: hit, overlaps };
        }
        overlaps = unchanged.concat(hits);
      }
      return { angle: goal, blockedBy: goal !== target ? "limit" as const : undefined, overlaps };
    };
  }

  /** Distance in mm between where each side of every joint places its anchor. */
  drift() {
    return this.joints.map(({ parent, child, anchor }) => {
      const [a, b] = [parent, child].map(name => {
        const { position, rotation } = this.pose(name);
        const p = rotate(rotation, vector(anchor));
        return [p.x + position.x, p.y + position.y, p.z + position.z];
      });
      return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    });
  }

  /** Drives hinges toward target degrees; null releases a hinge. Motors are acceleration-based. */
  drive(targets: readonly (number | null)[], stiffness = 150, damping = 30) {
    this.handles.forEach((joint, i) => {
      if (!(joint instanceof RAPIER.RevoluteImpulseJoint)) return;
      const target = targets[i];
      if (target === null || target === undefined) joint.configureMotorPosition(0, 0, 0);
      else joint.configureMotorPosition(target * radians, stiffness, damping);
    });
  }

  /** Picks up a part at a point in current world coordinates. */
  grab(name: string, at: Vec3) {
    this.release();
    const target = this.bodies[this.names.indexOf(name)];
    if (!target.isDynamic()) return;
    const { position, rotation } = this.pose(name);
    const local = rotate(conjugate(rotation), point(at[0] - position.x, at[1] - position.y, at[2] - position.z));
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(...at));
    // A spring sized to the whole model's weight lifts it without tearing hinges when dragged hard.
    const total = this.bodies.reduce((sum, b) => sum + (b.isDynamic() ? b.mass() : 0), 0);
    const stiffness = total * 40 ** 2, damping = total * 40;
    const joint = this.world.createImpulseJoint(RAPIER.JointData.spring(0, stiffness, damping, point(), local), body, target, true);
    this.hand = { body, joint };
  }

  moveGrab(to: Vec3) {
    this.hand?.body.setNextKinematicTranslation(vector(to));
  }

  release() {
    if (!this.hand) return;
    this.world.removeImpulseJoint(this.hand.joint, true);
    this.world.removeRigidBody(this.hand.body);
    this.hand = undefined;
  }

  get grabbing() {
    return this.hand !== undefined;
  }

  /** Pairs of parts whose exact meshes intersect in the current pose. */
  interferences() {
    for (const collider of this.exact) if (collider.collisionGroups() !== 0xffffffff) collider.setCollisionGroups(0xffffffff);
    return this.query(this.exact.keys());
  }

  private query(indices: Iterable<number>) {
    for (const i of indices) {
      const collider = this.exact[i];
      collider.setTranslation(this.bodies[i].translation());
      collider.setRotation(this.bodies[i].rotation());
    }
    this.probe.step();
    const found: [string, string][] = [];
    for (let i = 0; i < this.exact.length; i++) {
      for (let j = i + 1; j < this.exact.length; j++) {
        if (this.probe.intersectionPair(this.exact[i], this.exact[j])) found.push([this.names[i], this.names[j]]);
      }
    }
    return found;
  }

  reset() {
    this.release();
    this.drive([]);
    for (const body of this.bodies) {
      body.setTranslation(point(), false);
      body.setRotation(identity, false);
      body.setLinvel(point(), false);
      body.setAngvel(point(), true);
    }
  }

  free() {
    this.world.free();
    this.probe.free();
    this.events.free();
  }
}
