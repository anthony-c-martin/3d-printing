export const colors = ["#929499", "#005BF1", "#FF5F00", "#FF1493"];

type Placement = {
  mesh: string;
  name: string;
  x: number;
  y: number;
  rotation?: number;
};

// Offsets in mm from each plate's center. OBJ files use the original local axes.
export const plates: { label: string; slot: number; tower?: number[]; parts: Placement[] }[] = [
  { label: "Grey", slot: 1, tower: [164.864, 220.697], parts: [
    { mesh: "topsides", name: "01-Grey-Topsides", x: 0, y: -10.185417, rotation: 92 },
    { mesh: "locator", name: "03-Grey-Locator", x: 43.206369, y: -48.1648549 },
    { mesh: "locator", name: "03-Grey-Locator", x: 62.206377, y: -48.1648549 },
  ] },
  { label: "Blue", slot: 2, parts: [
    { mesh: "keel", name: "02-Blue-Keel", x: 0, y: -30.7954464 },
    { mesh: "stand", name: "04-Blue-Stand", x: -.161163, y: 26.000002 },
  ] },
  { label: "Neon orange", slot: 3, parts: [
    { mesh: "davit", name: "05-Neon-Orange-Davit", x: -17.420004, y: -14.500002 },
    { mesh: "davit", name: "05-Neon-Orange-Davit", x: -17.420004, y: 14.500006 },
    { mesh: "achilles", name: "06-Neon-Orange-Achilles", x: 18.000002, y: .512503 },
  ] },
  { label: "Neon pink", slot: 4, parts: [
    { mesh: "set-sails", name: "07A-Neon-Pink-Set-sails", x: -53.519998, y: 0 },
    { mesh: "furled", name: "07B-Neon-Pink-Furled", x: 53.499998, y: 0 },
  ] },
];
