/**
 * Phase 6: short optional activities. Each one is finished through play, never a checklist, and
 * rewards something visible: a journal entry, a look for Laika or a souvenir in her room.
 */
export interface ActivityDef {
  id: string;
  name: string;
  /** Progress marks that finish it (stored in state.adv.activities). */
  marks: string[];
  reward: string;
}

export const SURVEY_SITES = ["formation_canyon", "formation_ridge", "formation_ice"];

export const ACTIVITIES: ActivityDef[] = [
  { id: "survey", name: "Rover survey", marks: SURVEY_SITES.map((id) => `survey:${id}`), reward: "Mint trim look + rock garden" },
  { id: "iceRoom", name: "Hidden ice room", marks: ["found:iceRoom"], reward: "Golden Treat" },
  { id: "viewpoint", name: "Ice viewpoint", marks: ["found:viewpoint"], reward: "Northern patch souvenir" },
  { id: "garden", name: "Greenhouse visit", marks: ["found:garden"], reward: "R-2's flower pot" },
  { id: "recording", name: "Lost recording", marks: ["found:recording"], reward: "Radio journal entry" },
];

/** Every valid mark (save sanitising keeps only these, plus finished activity ids). */
export const ACTIVITY_MARKS = new Set<string>([...ACTIVITIES.flatMap((a) => a.marks), ...ACTIVITIES.map((a) => `done:${a.id}`)]);
