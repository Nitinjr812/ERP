import type { DesignRecord } from "../api/types";

export const currentStage = (d: DesignRecord) =>
  d.stages.find((s) => s.required && s.status !== "Completed") ?? d.stages[d.stages.length - 1];
export const isReadyForStock = (d: DesignRecord) =>
  d.status === "in_process" && d.stages.filter((s) => s.required && !s.final).every((s) => s.status === "Completed");
export const progress = (d: DesignRecord) => {
  const req = d.stages.filter((s) => s.required);
  return { done: req.filter((s) => s.status === "Completed").length, total: req.length };
};
