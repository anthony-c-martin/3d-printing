import { writeFileSync } from "node:fs";
import { Vector3 } from "three";
import type { Mesh } from "../../../src/mesh.ts";

// Preserve the imported triangulation as STEP planar faces. Re-fitting it as
// analytic CAD surfaces can change the small gaps around the roof sockets.
export function writeFacetedStep(path: string, meshes: Mesh[]) {
  const records: string[] = [];
  function add(value: string) {
    const id = `#${records.length + 1}`;
    records.push(`${id}=${value};`);
    return id;
  }
  const app = add("APPLICATION_CONTEXT('automotive design')");
  add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${app})`);
  const length = add("(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))");
  const angle = add("(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))");
  const solidAngle = add("(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())");
  const units = add(`(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNIT_ASSIGNED_CONTEXT((${length},${angle},${solidAngle}))REPRESENTATION_CONTEXT('','3D'))`);
  const product = add(`PRODUCT_CONTEXT('',${app},'mechanical')`);
  const design = add(`PRODUCT_DEFINITION_CONTEXT('part definition',${app},'design')`);
  const xyz = (v: Vector3) => v.toArray().map(n => n.toExponential(13).toUpperCase()).join(",");
  for (const { name, vertices, triangles } of meshes) {
    const points: string[] = [], faces: string[] = [];
    for (let i = 0; i < vertices.length; i += 3)
      points.push(add(`CARTESIAN_POINT('',(${xyz(new Vector3().fromArray(vertices, i))}))`));
    const point = (i: number) => new Vector3().fromArray(vertices, 3 * i);
    for (let i = 0; i < triangles.length; i += 3) {
      const [a, b, c] = triangles.slice(i, i + 3);
      const u = point(b).sub(point(a)).normalize();
      const normal = u.clone().cross(point(c).sub(point(a))).normalize();
      const axis = add(`DIRECTION('',(${xyz(normal)}))`);
      const ref = add(`DIRECTION('',(${xyz(u)}))`);
      const placement = add(`AXIS2_PLACEMENT_3D('',${points[a]},${axis},${ref})`);
      const plane = add(`PLANE('',${placement})`);
      const loop = add(`POLY_LOOP('',(${points[a]},${points[b]},${points[c]}))`);
      const bound = add(`FACE_OUTER_BOUND('',${loop},.T.)`);
      faces.push(add(`FACE_SURFACE('',(${bound}),${plane},.T.)`));
    }
    const shell = add(`CLOSED_SHELL('',(${faces.join(",")}))`);
    const body = add(`FACETED_BREP('${name}',${shell})`);
    const rep = add(`FACETED_BREP_SHAPE_REPRESENTATION('',(${body}),${units})`);
    const part = add(`PRODUCT('${name}','${name}','',(${product}))`);
    const version = add(`PRODUCT_DEFINITION_FORMATION('','',${part})`);
    const definition = add(`PRODUCT_DEFINITION('design','',${version},${design})`);
    const shape = add(`PRODUCT_DEFINITION_SHAPE('','',${definition})`);
    add(`SHAPE_DEFINITION_REPRESENTATION(${shape},${rep})`);
  }
  writeFileSync(path, `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('Faceted solids'),'2;1');
FILE_NAME('Blissful','${new Date().toISOString()}',(''),(''),'Print Workbench','Print Workbench','');
FILE_SCHEMA(('AUTOMOTIVE_DESIGN'));
ENDSEC;
DATA;
${records.join("\n")}
ENDSEC;
END-ISO-10303-21;
`);
}
