import type { JointSpec } from "../../src/physics.ts";

export const color = "#c9ece6";
export const lengths = [35, 22, 20, 18, 16, 16] as const;
export const jointAngles = [-19, 3, 15, 20, 22, 24] as const;
export const axleRadius = 2;
export const lipRadius = 3.2;
export const runningGap = .45;
export const lipHeight = .65;
export const taperTop = 1.85;
export const eyeTop = 4.2;
export const bridgeBottom = 4.8;
export const hoodHeights = [23, 21.5, 19.5, 17.6, 15.9, 14.7];
export const crownHeight = 2.5;

export const bodyName = "Mr. Buvis";
export const minionName = "Mud Minion";
export const minionPosition = { x: -54, y: -21 };
export const plateOffset = { x: 128, y: 96 };
export const linkNames = lengths.map((_, i) => i === lengths.length - 1 ? "Tail tip" : `Tail ${i + 1}`);
type Pose = { x: number; y: number; angle: number };
export const assembled: Record<string, Pose> = {
  [bodyName]: { x: 0, y: 0, angle: 0 },
};

let x = 0, y = 0, angle = 0;
lengths.forEach((length, i) => {
  x -= length * Math.sin(angle * Math.PI / 180);
  y += length * Math.cos(angle * Math.PI / 180);
  angle += jointAngles[i];
  assembled[linkNames[i]] = { x, y, angle };
});

export const hingeSwing = 24;
// Hinge limits are relative to the print pose, so offset the straight-tail swing by each saved angle.
export const joints: JointSpec[] = linkNames.map((child, i) => ({
  parent: i ? linkNames[i - 1] : bodyName,
  child,
  anchor: [assembled[child].x, assembled[child].y, 0],
  axis: [0, 0, 1],
  limits: [-hingeSwing - jointAngles[i], hingeSwing - jointAngles[i]],
}));
