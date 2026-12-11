// One Side or Both Sides: where a machine's plates go (user request,
// 2026-12-11: "i think a lot of gyms have it where you stack weights on one
// side"). In the Plate Calculator, and under the exercise sheet's Plate
// Calculator switch; the two are the same pick (utils/plates.ts withPick).

import { memo } from "react";

import SegmentedControl, { type SegmentOption } from "./SegmentedControl";
import type { PlateSides } from "../utils/plates";

const OPTIONS: readonly SegmentOption<"one" | "both">[] = [
  { key: "one", label: "One Side" },
  { key: "both", label: "Both Sides" },
];

function PlateSidesControl({ sides, onSides }: { sides: PlateSides; onSides: (sides: PlateSides) => void }) {
  return (
    <SegmentedControl
      options={OPTIONS}
      value={sides === 1 ? "one" : "both"}
      onChange={k => onSides(k === "one" ? 1 : 2)}
      segmentLabel={label => (label === "One Side" ? "Plates on one side" : "Plates on both sides")}
    />
  );
}

export default memo(PlateSidesControl);
