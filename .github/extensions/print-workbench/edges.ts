import { BufferGeometry, EdgesGeometry, Triangle, Vector3 } from 'three';

export function featureEdges(geometry: BufferGeometry) {
  const edges = new EdgesGeometry(geometry, 30);
  const points = edges.getAttribute('position');
  const at = (i: number) => new Vector3().fromBufferAttribute(points, i);
  const ends = new Map<string, number[]>();
  const incident: number[][] = [];
  for (let i = 0; i < points.count; i++) {
    const key = at(i).toArray().join();
    const list = ends.get(key) ?? [];
    list.push(i);
    ends.set(key, list);
    incident.push(list);
  }

  // A sliver at a loft pole can give one triangle a misleading face normal.
  // Suppress only isolated triangular outlines narrower than the CAD mesh tolerance.
  const keep: number[] = [];
  for (let i = 0; i < points.count; i += 2) {
    const left = incident[i], right = incident[i + 1];
    if (left.length === 2 && right.length === 2) {
      const a = (left[0] === i ? left[1] : left[0]) ^ 1;
      const b = (right[0] === i + 1 ? right[1] : right[0]) ^ 1;
      if (incident[a] === incident[b] && incident[a].length === 2) {
        const t = new Triangle(at(i), at(i + 1), at(a));
        const longest = Math.max(t.a.distanceTo(t.b), t.b.distanceTo(t.c), t.c.distanceTo(t.a));
        if (2 * t.getArea() < .01 * longest) continue;
      }
    }
    keep.push(i, i + 1);
  }
  if (keep.length !== points.count) edges.setIndex(keep);
  return edges;
}
