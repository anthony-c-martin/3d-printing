import { resolve } from "node:path";

export const project = resolve("projects/casper");
export const output = resolve("output/casper");
export const width = 200;
export const pocketDepth = 0.4;
export const clearance = 0.22;
export const divider = 0.55;
export const thickness: Record<string, number> = {
  back: 4, panel: 1.6, rim: 3.2, corner_o: 3.2, corner_b: 3.2, dog: 1.6, badge: 1.6,
  patches: 1.4, pink: 1.4, fur: 1.4, script: 1.4, eyes: 1.2, nose: 1.2,
};
export const layers: Record<string, string[]> = {
  back: ["rim", "panel", "corner_o", "corner_b"],
  rim: ["badge"], panel: ["dog"], badge: ["script"],
  dog: ["patches", "fur", "pink"], patches: ["eyes"], pink: ["nose"],
};
export const colors = ["#85899d", "#fc1686", "#ff7400", "#005bf1"];
export const plates = [
  { label: "01_gray_back", slot: 1, groups: ["back"] },
  { label: "02_pink", slot: 2, groups: ["rim", "pink"] },
  { label: "03_orange", slot: 3, groups: ["panel", "corner_o"] },
  { label: "04_gray_portrait", slot: 1, groups: ["dog", "badge"] },
  { label: "05_orange_markings", slot: 3, groups: ["patches"] },
  { label: "06_blue", slot: 4, groups: ["corner_b", "fur", "script", "eyes", "nose"] },
];

export const elevation: Record<string, number> = { back: 0 };
for (const [base, children] of Object.entries(layers)) {
  for (const child of children) {
    elevation[child] = elevation[base] + thickness[base] - (base === "back" ? pocketDepth : 0);
  }
}
