/** A task record as returned by the API / Drizzle and consumed by the frontend. */
export interface TodoRecord {
  id: number;
  title: string;
  description: string;
  is_completed: boolean;
  priority: string;
}

/**
 * Emitted by the chat route when the AI performed a mutation.
 * ChatInterface forwards this to DashboardContent via the onTaskAction callback.
 */
export interface AgentAction {
  type: "ADD" | "DELETE" | "COMPLETE";
  /** Populated for ADD — the newly created task row. */
  task?: TodoRecord;
  /** Populated for DELETE and COMPLETE — the affected row's id. */
  taskId?: number;
}
