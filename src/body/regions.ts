import type { RegionKey } from "@/engine/sheet";

/** Granular anatomical regions painted onto the mesh. Index = region id used in the shader masks. */
export const MUSCLES = [
  "Head", "Neck", "Traps", "Deltoids", "Chest", "Lats", "Lower back", "Biceps", "Triceps", "Forearms", "Hands",
  "Abs", "Obliques", "Glutes", "Hips", "Quads", "Hamstrings", "Adductors", "Calves", "Shins", "Feet",
] as const;
export type MuscleId = number;

/** Which tape measurement each muscle group is read through. Null = no measurement. */
export const MUSCLE_REGION: Array<RegionKey | null> = [
  null, "neck", "shoulders", "shoulders", "chest", "chest", "waist", "upperArm", "upperArm", "forearm", null,
  "waist", "waist", "hips", "hips", "thigh", "thigh", "thigh", "calf", "calf", null,
];

export const MUSCLE_NOTE: string[] = [
  "", "Neck girth. Feeds the US Navy body-fat estimate with the waist.",
  "Upper traps and rhomboids, read through the shoulder girth. Shrug and row volume shows here first.",
  "Deltoids, measured as shoulder girth over the caps. Drives the shoulder-to-waist ratio.",
  "Pectorals at the nipple line, relaxed. Grecian ideal is 6.5× wrist.",
  "Lats, read through the chest girth at the armpit line. Pairs with shoulders for the V-taper.",
  "Erectors and lower back, read through the waist band.",
  "Biceps, flexed at the peak. Grecian ideal is 2.5× wrist, the same as the calf.",
  "Triceps share the upper-arm girth and make up about two thirds of it.",
  "Forearms one inch below the elbow, relaxed.", "",
  "Rectus abdominis, read through the waist at the navel. Feeds waist-to-height and body fat.",
  "Obliques and serratus. The waist band drops fastest here as body fat falls.",
  "Glutes at the widest point of the hips. Feeds waist-to-hip.",
  "Hip flexors and pelvis. Shares the hip girth with the glutes.",
  "Quadriceps, mid-thigh standing. Grecian ideal is 1.75× knee.",
  "Hamstrings share the thigh girth.",
  "Adductors, inner thigh. Shares the thigh girth.",
  "Calves at the widest point, standing. Grecian ideal matches the upper arm.",
  "Tibialis and shins. Shares the calf girth.", "",
];

/** Idle tour order when there is no change data to paint. */
export const TOUR: MuscleId[] = [4, 3, 2, 5, 7, 8, 9, 11, 12, 6, 13, 14, 15, 16, 17, 18, 19, 1];

export const RING_DEFS = [
  { k: "chest" as RegionKey, label: "Chest", y: 0.40, part: "torso" as const, side: 1 },
  { k: "waist" as RegionKey, label: "Waist", y: 0.24, part: "torso" as const, side: 1 },
  { k: "hips" as RegionKey, label: "Hips", y: 0.02, part: "torso" as const, side: 1 },
  { k: "upperArm" as RegionKey, label: "Arm", y: 0.34, part: "arm" as const, side: -1 },
  { k: "thigh" as RegionKey, label: "Thigh", y: -0.14, part: "leg" as const, side: -1 },
  { k: "calf" as RegionKey, label: "Calf", y: -0.48, part: "leg" as const, side: -1 },
];
