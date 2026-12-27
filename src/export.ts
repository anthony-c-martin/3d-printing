import { writeFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import type { Mesh } from "./mesh.ts";

export const identity = "1 0 0 0 1 0 0 0 1";

export function meshXml(mesh: Mesh) {
  const { vertices, triangles } = mesh;
  const xml = ["<mesh><vertices>"];
  for (let i = 0; i < vertices.length; i += 3)
    xml.push(`<vertex x="${vertices[i]}" y="${vertices[i+1]}" z="${vertices[i+2]}"/>`);
  xml.push("</vertices><triangles>");
  for (let i = 0; i < triangles.length; i += 3)
    xml.push(`<triangle v1="${triangles[i]}" v2="${triangles[i+1]}" v3="${triangles[i+2]}"/>`);
  return xml.join("") + "</triangles></mesh>";
}

export function write3mf(path: string, resources: string[], items: string[], profile?: { version: string; settings: string; config: string }) {
  const metadata = profile ? `<metadata name="Application">BambuStudio-${profile.version}</metadata>
    <metadata name="BambuStudio:3mfVersion">1</metadata>` : "";
  const model = `<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"
    xmlns:BambuStudio="http://schemas.bambulab.com/package/2021">${metadata}
    <resources>${resources.join("")}</resources><build>${items.join("")}</build></model>`;
  const entries: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`),
    "_rels/.rels": strToU8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`),
    "3D/3dmodel.model": strToU8(model),
  };
  if (profile) {
    entries["Metadata/project_settings.config"] = strToU8(profile.settings);
    entries["Metadata/model_settings.config"] = strToU8(profile.config);
  }
  writeFileSync(path, zipSync(entries));
}
