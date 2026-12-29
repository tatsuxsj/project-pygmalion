"use client";

import type { RegionInfo, RegionKey } from "@/engine/sheet";
import { MUSCLES, MUSCLE_NOTE, MUSCLE_REGION } from "@/body/regions";
import { useSelection } from "./selection";
import { Spark } from "./panels";

export function RegionCard({ regions, units }: { regions: Record<RegionKey, RegionInfo>; units: "imperial" | "metric" }) {
  const { hover, selected, tour } = useSelection();
  const id = selected ?? (hover != null && MUSCLE_REGION[hover] ? hover : tour) ?? 4;
  const state = selected != null ? "pinned" : hover === id ? "hover" : "tour";
  const key = MUSCLE_REGION[id];
  const r = key ? regions[key] : null;
  const name = MUSCLES[id];
  return (
    <div className="panel rcard" aria-live="polite">
      <div className="rc-h"><span><span>{name}</span><em>{state}</em></span><b>{r ? r.display.current : "no measurement"}</b></div>
      {r ? (
        <>
          <div className="rc-row"><span>vs previous</span><b>{r.display.delta}</b></div>
          <div className="rc-row"><span>Grecian target</span><b>{r.display.target}{r.progress != null ? ` · ${Math.round(r.progress)}%` : ""}</b></div>
          <div className="bar"><i style={{ width: `${r.progress ?? 0}%` }} /></div>
          <Spark values={r.seriesCm} className="rc-s spark" />
          <div className="rc-note">
            {MUSCLE_NOTE[id]} {r.symmetry != null ? `Left/right symmetry ${r.symmetry.toFixed(1)}.` : ""} {r.lastMeasuredAt ? `Last measured ${new Date(r.lastMeasuredAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}.` : `Not measured yet. Log a ${r.label.toLowerCase()} girth on the Log page.`} {units === "imperial" ? "" : ""}
          </div>
        </>
      ) : (
        <div className="rc-note">{name} has no tape measurement. Hover a muscle group with a girth, or click to pin one.</div>
      )}
    </div>
  );
}
