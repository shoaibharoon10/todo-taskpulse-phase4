"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Plus,
  Trash2,
  CheckCircle2,
  Circle,
  ListTodo,
  CheckCheck,
  Clock,
} from "lucide-react";
import { toast } from "sonner";
import { useLanguage, dashboardT } from "@/context/LanguageContext";
import ChatInterface from "./ChatInterface";
import type { AgentAction } from "@/types/chat";

// ── Types ─────────────────────────────────────────────────────────────────────

type Priority = "high" | "medium" | "low";
type FilterType = "all" | "active" | "done";
type PriorityFilter = Priority | "all";

interface Todo {
  id: number;
  title: string;
  description: string;
  is_completed: boolean;
  priority: Priority;
}

// ── Priority config ───────────────────────────────────────────────────────────

const PRIORITY: Record<
  Priority,
  { badge: string; dot: string; ring: string; labelKey: "priorityHigh" | "priorityMedium" | "priorityLow" }
> = {
  high: {
    badge: "bg-red-100 text-red-700 hover:bg-red-200",
    dot: "bg-red-500",
    ring: "ring-red-200",
    labelKey: "priorityHigh",
  },
  medium: {
    badge: "bg-amber-100 text-amber-700 hover:bg-amber-200",
    dot: "bg-amber-400",
    ring: "ring-amber-200",
    labelKey: "priorityMedium",
  },
  low: {
    badge: "bg-green-100 text-green-700 hover:bg-green-200",
    dot: "bg-green-500",
    ring: "ring-green-200",
    labelKey: "priorityLow",
  },
};

const PRIORITY_CYCLE: Record<Priority, Priority> = {
  high: "medium",
  medium: "low",
  low: "high",
};

const PRIORITIES: Priority[] = ["high", "medium", "low"];

// ── Stat card ─────────────────────────────────────────────────────────────────

const COLOR_MAP = {
  indigo: { bg: "bg-indigo-50", icon: "bg-indigo-100 text-indigo-600", text: "text-indigo-700", value: "text-indigo-900" },
  green:  { bg: "bg-green-50",  icon: "bg-green-100 text-green-600",   text: "text-green-700",  value: "text-green-900"  },
  amber:  { bg: "bg-amber-50",  icon: "bg-amber-100 text-amber-600",   text: "text-amber-700",  value: "text-amber-900"  },
};

function StatCard({
  title, value, icon, color, delay,
}: {
  title: string; value: number; icon: React.ReactNode;
  color: keyof typeof COLOR_MAP; delay: number;
}) {
  const c = COLOR_MAP[color];
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.3 }}
      className={`${c.bg} rounded-xl p-4 flex items-center gap-4`}
    >
      <div className={`${c.icon} w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0`}>
        {icon}
      </div>
      <div>
        <p className={`text-2xl font-bold ${c.value}`}>{value}</p>
        <p className={`text-xs font-medium ${c.text}`}>{title}</p>
      </div>
    </motion.div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function DashboardContent({ session }: { session: any }) {
  const { lang } = useLanguage();
  const tx = dashboardT[lang];
  const isUrdu = lang === "ur";

  const [todos, setTodos] = useState<Todo[]>([]);
  const [newTodoTitle, setNewTodoTitle] = useState("");
  const [newPriority, setNewPriority] = useState<Priority>("medium");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [filter, setFilter] = useState<FilterType>("all");
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("all");

  const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
  const userId = session?.user?.id;

  // ── Stats ─────────────────────────────────────────────────────────────────
  const total = todos.length;
  const done = todos.filter((t) => t.is_completed).length;
  const pending = total - done;

  const filteredTodos = todos
    .filter((t) => {
      if (filter === "active") return !t.is_completed;
      if (filter === "done") return t.is_completed;
      return true;
    })
    .filter((t) => priorityFilter === "all" || t.priority === priorityFilter);

  // ── Fetch ─────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!userId) return;
    fetchTodos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const fetchTodos = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/todos/?user_id=${userId}`);
      if (!res.ok) throw new Error();
      setTodos(await res.json());
    } catch {
      toast.error(tx.errorLoad);
    } finally {
      setLoading(false);
    }
  };

  // ── Add ───────────────────────────────────────────────────────────────────
  const addTodo = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTodoTitle.trim();
    if (!title || submitting) return;

    const tempId = Date.now();
    const optimistic: Todo = { id: tempId, title, description: "", is_completed: false, priority: newPriority };
    setTodos((prev) => [optimistic, ...prev]);
    setNewTodoTitle("");
    setSubmitting(true);

    try {
      const res = await fetch(`${API}/todos/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description: "Created via Web UI",
          is_completed: false,
          priority: newPriority,
          user_id: userId,
        }),
      });
      if (!res.ok) throw new Error();
      const created: Todo = await res.json();
      setTodos((prev) => prev.map((t) => (t.id === tempId ? created : t)));
      toast.success(tx.taskAdded);
    } catch {
      setTodos((prev) => prev.filter((t) => t.id !== tempId));
      setNewTodoTitle(title);
      toast.error(tx.errorAdd);
    } finally {
      setSubmitting(false);
    }
  };

  // ── Toggle complete ───────────────────────────────────────────────────────
  const toggleTodo = async (id: number, current: boolean) => {
    setTodos((prev) => prev.map((t) => (t.id === id ? { ...t, is_completed: !current } : t)));
    try {
      const res = await fetch(`${API}/todos/${id}?user_id=${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_completed: !current }),
      });
      if (!res.ok) throw new Error();
      toast.success(current ? tx.taskReopened : tx.taskCompleted);
    } catch {
      setTodos((prev) => prev.map((t) => (t.id === id ? { ...t, is_completed: current } : t)));
      toast.error(tx.errorToggle);
    }
  };

  // ── Cycle priority ────────────────────────────────────────────────────────
  const cyclePriority = async (id: number, current: Priority) => {
    const next = PRIORITY_CYCLE[current];
    setTodos((prev) => prev.map((t) => (t.id === id ? { ...t, priority: next } : t)));
    try {
      const res = await fetch(`${API}/todos/${id}?user_id=${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ priority: next }),
      });
      if (!res.ok) throw new Error();
      toast.success(tx.priorityUpdated);
    } catch {
      setTodos((prev) => prev.map((t) => (t.id === id ? { ...t, priority: current } : t)));
      toast.error(tx.errorToggle);
    }
  };

  // ── Chat agent action handler ─────────────────────────────────────────────
  const handleChatAction = (action: AgentAction) => {
    if (action.type === "ADD" && action.task) {
      setTodos((prev) => [
        { ...action.task!, priority: (action.task!.priority as Priority) },
        ...prev,
      ]);
    } else if (action.type === "DELETE" && action.taskId != null) {
      setTodos((prev) => prev.filter((t) => t.id !== action.taskId));
    } else if (action.type === "COMPLETE" && action.taskId != null) {
      setTodos((prev) =>
        prev.map((t) => (t.id === action.taskId ? { ...t, is_completed: true } : t))
      );
    }
  };

  // ── Delete ────────────────────────────────────────────────────────────────
  const deleteTodo = async (id: number) => {
    const snapshot = todos;
    setTodos((prev) => prev.filter((t) => t.id !== id));
    toast.success(tx.taskDeleted);
    try {
      const res = await fetch(`${API}/todos/${id}?user_id=${userId}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
    } catch {
      setTodos(snapshot);
      toast.error(tx.errorDelete);
    }
  };

  // ── Filter tab configs ────────────────────────────────────────────────────
  const STATUS_TABS: { key: FilterType; label: string }[] = [
    { key: "all",    label: tx.filterAll    },
    { key: "active", label: tx.filterActive },
    { key: "done",   label: tx.filterDone   },
  ];

  const PRIORITY_TABS: { key: PriorityFilter; label: string; dot?: string }[] = [
    { key: "all", label: tx.priorityAll },
    ...PRIORITIES.map((p) => ({
      key: p as PriorityFilter,
      label: tx[PRIORITY[p].labelKey],
      dot: PRIORITY[p].dot,
    })),
  ];

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="p-6" dir={isUrdu ? "rtl" : "ltr"}>

      {/* Welcome */}
      <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
          {tx.welcomeBack}, {session?.user?.name} 👋
        </h1>
        <p className="text-sm text-gray-500 mt-0.5">{session?.user?.email}</p>
      </motion.div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <StatCard title={tx.totalTasks} value={total} icon={<ListTodo className="w-5 h-5" />} color="indigo" delay={0}    />
        <StatCard title={tx.completed}  value={done}  icon={<CheckCheck className="w-5 h-5" />} color="green"  delay={0.05} />
        <StatCard title={tx.pending}    value={pending} icon={<Clock className="w-5 h-5" />}   color="amber"  delay={0.1}  />
      </div>

      {/* Main grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* ── Todo panel ─────────────────────────────────────────────────── */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="lg:col-span-2 bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800"
        >
          {/* Header row: title + status filter */}
          <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between gap-3">
            <h2 className="font-semibold text-gray-900 dark:text-white flex-shrink-0">{tx.myTasks}</h2>
            <div className="flex gap-1 bg-gray-100 dark:bg-gray-800 rounded-lg p-1">
              {STATUS_TABS.map(({ key, label }) => (
                <button
                  key={key}
                  onClick={() => setFilter(key)}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                    filter === key
                      ? "bg-white dark:bg-gray-700 text-indigo-700 dark:text-indigo-300 shadow-sm"
                      : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Priority filter row */}
          <div className="px-5 py-2.5 border-b border-gray-100 dark:border-gray-800 flex items-center gap-2 flex-wrap">
            <span className="text-xs font-medium text-gray-400 dark:text-gray-500 flex-shrink-0">
              {tx.priority}:
            </span>
            <div className="flex gap-1 flex-wrap">
              {PRIORITY_TABS.map(({ key, label, dot }) => (
                <button
                  key={key}
                  onClick={() => setPriorityFilter(key)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                    priorityFilter === key
                      ? key === "all"
                        ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300"
                        : PRIORITY[key as Priority].badge
                      : "text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
                  }`}
                >
                  {dot && (
                    <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${dot}`} />
                  )}
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-5">
            {/* Add todo form */}
            <form onSubmit={addTodo} className="flex gap-2 mb-5">
              <input
                type="text"
                value={newTodoTitle}
                onChange={(e) => setNewTodoTitle(e.target.value)}
                placeholder={tx.taskPlaceholder}
                dir="auto"
                className="flex-1 min-w-0 rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2 text-sm
                           text-gray-800 dark:text-gray-100 bg-white dark:bg-gray-800
                           placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-transparent transition"
              />

              {/* Priority selector */}
              <div className="flex rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 flex-shrink-0">
                {PRIORITIES.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setNewPriority(p)}
                    title={tx[PRIORITY[p].labelKey]}
                    className={`flex items-center justify-center px-2.5 py-2 transition-colors ${
                      newPriority === p
                        ? PRIORITY[p].badge
                        : "bg-white dark:bg-gray-800 text-gray-300 dark:text-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700"
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${PRIORITY[p].dot}`} />
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={!newTodoTitle.trim() || submitting}
                className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium
                           px-4 py-2 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex-shrink-0"
              >
                <Plus className="w-4 h-4" />
                {tx.addTask}
              </button>
            </form>

            {/* Todo list */}
            {loading ? (
              <div className="text-center py-10 text-sm text-gray-400">{tx.loadingTasks}</div>
            ) : filteredTodos.length === 0 ? (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center py-10">
                <ListTodo className="w-10 h-10 text-gray-200 dark:text-gray-700 mx-auto mb-2" />
                <p className="text-sm text-gray-400">
                  {todos.length === 0 ? tx.noTasks : tx.noFilteredTasks}
                </p>
              </motion.div>
            ) : (
              <ul className="space-y-2">
                <AnimatePresence>
                  {filteredTodos.map((todo) => {
                    const pri = PRIORITY[todo.priority ?? "medium"];
                    return (
                      <motion.li
                        key={todo.id}
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 10, height: 0 }}
                        transition={{ duration: 0.18 }}
                        className={`flex items-center gap-3 px-3 py-2.5 rounded-lg border transition-colors ${
                          todo.is_completed
                            ? "bg-gray-50 dark:bg-gray-800/50 border-gray-100 dark:border-gray-800"
                            : `bg-white dark:bg-gray-800 border-gray-100 dark:border-gray-700
                               hover:border-indigo-200 dark:hover:border-indigo-700 hover:bg-indigo-50/30 dark:hover:bg-indigo-900/20`
                        }`}
                      >
                        {/* Complete toggle */}
                        <button
                          onClick={() => toggleTodo(todo.id, todo.is_completed)}
                          className="flex-shrink-0 text-gray-400 hover:text-indigo-600 transition-colors"
                          aria-label="Toggle complete"
                        >
                          {todo.is_completed ? (
                            <CheckCircle2 className="w-5 h-5 text-green-500" />
                          ) : (
                            <Circle className="w-5 h-5" />
                          )}
                        </button>

                        {/* Title */}
                        <span
                          className={`flex-1 text-sm ${
                            todo.is_completed
                              ? "line-through text-gray-400 dark:text-gray-600"
                              : "text-gray-700 dark:text-gray-200"
                          }`}
                        >
                          {todo.title}
                        </span>

                        {/* Priority badge — click to cycle */}
                        <button
                          onClick={() => cyclePriority(todo.id, todo.priority ?? "medium")}
                          title="Click to change priority"
                          className={`flex-shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium
                                      transition-colors cursor-pointer ${pri.badge}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${pri.dot}`} />
                          {tx[pri.labelKey]}
                        </button>

                        {/* Delete */}
                        <button
                          onClick={() => deleteTodo(todo.id)}
                          className="flex-shrink-0 text-gray-300 dark:text-gray-600 hover:text-red-500 transition-colors p-1 rounded"
                          aria-label="Delete task"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            )}
          </div>
        </motion.div>

        {/* ── Chat panel ─────────────────────────────────────────────────── */}
        <motion.div
          id="chat"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 flex flex-col"
          style={{ minHeight: "420px", maxHeight: "600px" }}
        >
          <ChatInterface userId={userId} todos={todos} lang={lang} onTaskAction={handleChatAction} />
        </motion.div>
      </div>
    </div>
  );
}
