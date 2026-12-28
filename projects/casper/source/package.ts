import { packageProject } from "../../../src/package.ts";
import { colors, plates } from "../../_shared/portrait/design.ts";

packageProject("casper", colors, plates, {
  back_1: { top_shell_layers: 3, top_shell_thickness: .6 },
});
