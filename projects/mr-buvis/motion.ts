import type { Mesh } from "../../src/mesh.ts";
import { Simulation } from "../../src/physics.ts";
import { bodyName, hingeSwing, jointAngles, joints, linkNames } from "./design.ts";

const wagPerHinge = 12;
const angleTolerance = .15;
const sampleInterval = .45;
const maxSampleStep = 1.2;

export async function verifyTailMotion(meshes: readonly Mesh[]) {
  const parts = [bodyName, ...linkNames].map(name => {
    const matches = meshes.filter(mesh => mesh.name === name);
    if (matches.length !== 1) throw new Error(`Expected one motion mesh for ${name}; found ${matches.length}`);
    return matches[0];
  });
  // A weightless, clamped body with heavy links gives a repeatable sweep, not a model of printed PLA.
  const sim = await Simulation.create(parts, joints, {
    gravity: 0, contacts: false, fixed: [bodyName], timestep: 1 / 240, solverIterations: 24, inertiaScale: 50,
  });
  try {
    // Report angles from a straight tail rather than the curled print pose.
    const angles = () => sim.angles().map((angle, i) => angle + jointAngles[i]);
    let samples = 0, largestStep = 0;
    let sampled = angles();
    function sample(label: string, actual: number[]) {
      const change = Math.max(...actual.map((angle, i) => Math.abs(angle - sampled[i])));
      if (change > maxSampleStep) throw new Error(`${label}: hinge travel exceeded ${maxSampleStep}° between collision samples`);
      largestStep = Math.max(largestStep, change);
      samples++;
      const [hit] = sim.interferences();
      if (hit) throw new Error(`${label}: ${hit[0]} and ${hit[1]} intersect (joint angles ${actual.map(a => a.toFixed(1)).join(", ")}°)`);
      sampled = actual;
    }

    function step(label: string) {
      sim.step();
      sim.drift().forEach((error, i) => {
        if (error > .05) throw new Error(`${label}: hinge ${i + 1} drifted ${error.toFixed(3)} mm`);
      });
      const actual = angles();
      if (actual.some((angle, i) => Math.abs(angle - sampled[i]) >= sampleInterval)) sample(label, actual);
      return actual;
    }

    function move(label: string, targets: readonly number[]) {
      sim.drive(targets.map((target, i) => target - jointAngles[i]));
      for (let frame = 0; frame < 960; frame++) {
        const actual = step(label);
        if (actual.every((angle, i) => Math.abs(angle - targets[i]) <= angleTolerance)) {
          sample(label, actual);
          return actual;
        }
      }
      throw new Error(`${label}: reached ${angles().map(a => a.toFixed(2)).join(", ")}°; expected ${targets.join(", ")}°`);
    }

    sample("Print pose", sampled);
    const neutral = joints.map(() => 0);
    move("Straightening from the print pose", neutral);
    const range = joints.map((_, i) => {
      const endpoints = [-hingeSwing, hingeSwing].map(target => {
        const targets = neutral.map((angle, j) => i === j ? target : angle);
        return move(`Hinge ${i + 1} toward ${target}°`, targets)[i];
      });
      move(`Centering hinge ${i + 1}`, neutral);
      return endpoints;
    });
    const wag = [-wagPerHinge, wagPerHinge].map(target => move(`Whole-tail wag toward ${target}° per hinge`,
      neutral.map(() => target)).reduce((sum, angle) => sum + angle, 0));
    return { range, wag, samples, largestStep };
  } finally {
    sim.free();
  }
}
