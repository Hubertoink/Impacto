import { z } from "zod";
import { attachment } from "./documents.ts";
import { states } from "./domain.ts";

export const options = z.object({
  provider: z.literal("openai"),
  model: z.string().min(1).max(100),
  effort: z.enum(["low", "medium", "high"]),
  names: z.boolean(),
  notes: z.boolean(),
});
export type Options = z.infer<typeof options>;
export const defaults: Options = {
  provider: "openai",
  model: "auto",
  effort: "medium",
  names: false,
  notes: false,
};
export const selection = z.object({
  period: z.string().regex(/^20\d\d(-Q[1-4])?$/),
  unit: z.union([z.uuid(), z.literal("")]),
  pillar: z.union([z.uuid(), z.literal("")]),
  mine: z.boolean(),
  status: z.string().max(30),
  level: z.string().max(30),
});
export type Selection = z.infer<typeof selection>;
export const draft = z.object({
  action: z.enum(["create", "check", "edit", "attach"]),
  attachment: attachment.optional(),
  ref: z.string().max(80),
  kind: z.enum([
    "pillar",
    "goal",
    "objective",
    "kr",
    "kpi",
    "project",
    "decision",
  ]),
  parent: z.string().max(80).optional(),
  title: z.string().trim().min(1).max(200).optional(),
  note: z.string().max(4000).optional(),
  status: z.enum(states).optional(),
  value: z.number().optional(),
  baseline: z.number().optional(),
  target: z.number().optional(),
  measure: z.string().max(60).optional(),
});
export type Draft = z.infer<typeof draft> & { version?: number; unit?: string };
export const followup = z.object({
  question: z.string().trim().min(1).max(500),
  choices: z.array(z.string().trim().min(1).max(100)).max(6).optional(),
});
export type Followup = z.infer<typeof followup>;
export type Applied = {
  id: string;
  action: Draft["action"];
  attachment?: string;
};
export const searchQuery = z.string().trim().min(2).max(350);
export const research = z.object({
  query: searchQuery,
  project: z.string().max(80).optional(),
});
export type WebSource = { title: string; url: string };
export function sourceLink(source: WebSource) {
  return {
    type: "link" as const,
    url: source.url,
    title: source.title
      .replace(/[\\/\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]+/g, " – ")
      .trim()
      .slice(0, 200),
  };
}
export type Answer = {
  research?: z.infer<typeof research>;
  web?: { query: string; sources: WebSource[] };
  actions?: Applied[];
  followups?: Followup[];
  question: string;
  text: string;
  model: string;
  sources: string[];
  chart: string[];
  drafts: Draft[];
  applied?: string[];
};
export type Thread = { id: string; filter: Selection; messages: Answer[] };
export type HistoryItem = { id: string; title: string };
