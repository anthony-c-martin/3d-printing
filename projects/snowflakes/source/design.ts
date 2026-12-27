export const styles = ["Crystal", "Star", "Rosette"] as const;
export type Style = typeof styles[number];
export const thickness = 2;
export const clearance = .15; // per side
export const slotWidth = thickness + 2 * clearance;
export const relief = .4;
export const eyeRadius = 1.8;
export const colors = ["#FFFFFF", "#929499", "#005BF1", "#FF1493"];
export const plates = [{ label: "White", slot: 1 }];

export const pieces = styles.flatMap((style, i) => [true, false].map(hanger => ({
  style, hanger, name: `${style}-${hanger ? "Hanger" : "Insert"}`,
  x: (i - 1) * 72, y: hanger ? 35 : -35,
})));
