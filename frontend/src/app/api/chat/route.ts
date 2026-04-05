import { NextResponse } from "next/server";
import { eq, and } from "drizzle-orm";
import { db } from "@/db";
import { todo as todoTable } from "@/db/schema";
import type { AgentAction, TodoRecord } from "@/types/chat";

// ── Request / response types ──────────────────────────────────────────────────

interface ChatTodo {
  id: number;
  title: string;
  is_completed: boolean;
  priority?: string;
}

interface ChatRequest {
  message: string;
  todos: ChatTodo[];
  userId: string;
  lang?: "en" | "ur";
}

interface ChatResponse {
  reply: string;
  action?: AgentAction;
}

// ── Language helpers ──────────────────────────────────────────────────────────

/**
 * Detects Arabic-script (Urdu/Arabic) in a string.
 * Covers: Arabic block, Arabic Supplement, Presentation Forms A & B.
 */
function containsUrdu(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text);
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

// ── Intent detection ──────────────────────────────────────────────────────────

const ADD_EN = /^(add|create|new task|add a task|add task|make a task|make task|put|insert)\b/i;
const ADD_UR = /^(شامل کرو|شامل کریں|نیا کام|بناؤ|کام شامل|ڈالو|لگاؤ)/;

const DELETE_EN = /^(delete|remove|get rid of|erase|cancel)\b/i;
const DELETE_UR = /^(حذف کرو|حذف کریں|ہٹاؤ|مٹاؤ|ختم کرو یہ|ڈیلیٹ)/;

const COMPLETE_EN =
  /^(mark|complete|finish|done with|check off|tick off|set.*as done|set.*done)\b/i;
const COMPLETE_UR = /^(مکمل کرو|مکمل کریں|ختم کرو|ٹک لگاؤ|پورا کرو)/;

function detectIntent(
  msg: string,
  raw: string
): "ADD" | "DELETE" | "COMPLETE" | null {
  if (ADD_EN.test(msg) || ADD_UR.test(raw)) return "ADD";
  if (DELETE_EN.test(msg) || DELETE_UR.test(raw)) return "DELETE";
  if (COMPLETE_EN.test(msg) || COMPLETE_UR.test(raw)) return "COMPLETE";
  return null;
}

// ── Entity extraction ─────────────────────────────────────────────────────────

type Priority = "high" | "medium" | "low";

interface AddEntities {
  title: string;
  priority: Priority;
}

const PRIORITY_PATTERNS: Array<[Priority, RegExp, RegExp]> = [
  // [ level,  English pattern,             Urdu pattern            ]
  ["high",   /\b(high(\s+priority)?|urgent(ly)?|asap)\b/i,     /\b(اعلی(\s+ترجیح)?|فوری|جلدی)\b/],
  ["medium", /\b(medium(\s+priority)?|normal)\b/i,             /\b(درمیانہ(\s+ترجیح)?)\b/],
  ["low",    /\b(low(\s+priority)?|whenever|not urgent)\b/i,   /\b(کم(\s+ترجیح)?)\b/],
];

function extractPriority(text: string): Priority {
  for (const [level, enPat, urPat] of PRIORITY_PATTERNS) {
    if (enPat.test(text) || urPat.test(text)) return level;
  }
  return "medium";
}

function stripPriority(text: string): string {
  let out = text;
  for (const [, enPat, urPat] of PRIORITY_PATTERNS) {
    out = out.replace(enPat, "").replace(urPat, "");
  }
  // Also remove connector phrases around priority
  return out
    .replace(/\b(with|using|at|as|ke sath|کے ساتھ|کے طور پر)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function extractAddEntities(raw: string): AddEntities {
  // Remove the leading action keyword
  let text = raw
    .replace(/^(add a task to|add a task|add task|new task[:\s]|new task|create a task to|create task|create|add|make a task|make task|put|insert)\s+/i, "")
    .replace(/^(شامل کرو|شامل کریں|نیا کام[:\s]|نیا کام|بناؤ|کام شامل کرو|ڈالو|لگاؤ)\s*/i, "")
    .trim();

  const priority = extractPriority(text);
  const title = stripPriority(text).replace(/^["']|["']$/g, "").trim();

  return { title: title || "New Task", priority };
}

/**
 * Extract the task referenced in a DELETE or COMPLETE command.
 * Tries: numeric ID first, then fuzzy title match.
 */
function extractTarget(
  raw: string,
  todos: ChatTodo[]
): { found: ChatTodo | null; raw: string } {
  // Numeric ID: "task 3", "task #3", "#3", "number 3"
  const idMatch = raw.match(
    /(?:task\s+(?:number\s+)?#?|#|number\s+)(\d+)/i
  );
  if (idMatch) {
    const id = parseInt(idMatch[1], 10);
    const found = todos.find((t) => t.id === id) ?? null;
    return { found, raw: `#${id}` };
  }

  // Strip the action verb and find the best title match
  const stripped = raw
    .replace(/^(delete|remove|get rid of|erase|cancel|mark|complete|finish|done with|check off|tick off)\s+/i, "")
    .replace(/^(حذف کرو|حذف کریں|ہٹاؤ|مٹاؤ|مکمل کرو|مکمل کریں|ختم کرو|ٹک لگاؤ|پورا کرو)\s*/i, "")
    .replace(/\s+(as\s+)?(done|complete|completed|finished)\s*$/i, "")
    .replace(/^["']|["']$/g, "")
    .trim();

  const lower = stripped.toLowerCase();
  const found =
    todos.find((t) => t.title.toLowerCase() === lower) ??
    todos.find((t) => t.title.toLowerCase().includes(lower)) ??
    todos.find((t) => lower.includes(t.title.toLowerCase())) ??
    null;

  return { found, raw: stripped };
}

// ── Priority label helpers ────────────────────────────────────────────────────

const PRI_LABEL: Record<Priority, { en: string; ur: string }> = {
  high:   { en: "high",   ur: "اعلی"     },
  medium: { en: "medium", ur: "درمیانہ"  },
  low:    { en: "low",    ur: "کم"        },
};

// ── Action handlers ───────────────────────────────────────────────────────────

async function handleAdd(
  raw: string,
  todos: ChatTodo[],
  userId: string,
  useUrdu: boolean
): Promise<ChatResponse> {
  const { title, priority } = extractAddEntities(raw);
  const priLabel = PRI_LABEL[priority];

  try {
    const [row] = await db
      .insert(todoTable)
      .values({
        title,
        description: "Added via AI Chat",
        isCompleted: false,
        priority,
        userId,
      })
      .returning();

    const task: TodoRecord = {
      id: row.id,
      title: row.title,
      description: row.description,
      is_completed: row.isCompleted,
      priority: row.priority,
    };

    const newTotal = todos.length + 1;
    const reply = useUrdu
      ? pick([
          `بالکل! ✅ میں نے "${title}" کو ${priLabel.ur} ترجیح کے ساتھ شامل کر دیا ہے۔ اب آپ کے ${newTotal} کام ہیں۔`,
          `ٹھیک ہے! 🎯 "${title}" ${priLabel.ur} ترجیح کے ساتھ فہرست میں آ گیا۔ آگے بڑھتے رہیں!`,
        ])
      : pick([
          `Done! ✅ I've added "${title}" with ${priLabel.en} priority to your list. You now have ${newTotal} task(s).`,
          `Got it! 🎯 "${title}" (${priLabel.en} priority) has been added. ${newTotal} tasks and counting — keep it up!`,
        ]);

    return { reply, action: { type: "ADD", task } };
  } catch (err) {
    console.error("[chat/add]", err);
    return {
      reply: useUrdu
        ? `معذرت، "${title}" شامل نہیں ہو سکا۔ دوبارہ کوشش کریں۔ ❌`
        : `Sorry, I couldn't add "${title}". Please try again. ❌`,
    };
  }
}

async function handleDelete(
  raw: string,
  todos: ChatTodo[],
  userId: string,
  useUrdu: boolean
): Promise<ChatResponse> {
  const { found, raw: label } = extractTarget(raw, todos);

  if (!found) {
    return {
      reply: useUrdu
        ? `مجھے "${label}" نام کا کوئی کام نہیں ملا۔ مکمل نام یا ID استعمال کریں۔`
        : `I couldn't find a task matching "${label}". Try using the exact title or task ID.`,
    };
  }

  try {
    await db
      .delete(todoTable)
      .where(and(eq(todoTable.id, found.id), eq(todoTable.userId, userId)));

    const reply = useUrdu
      ? pick([
          `حذف ہو گیا! 🗑️ "${found.title}" کو کامیابی سے ہٹا دیا گیا۔`,
          `مکمل! 🗑️ "${found.title}" فہرست سے ہٹا دیا گیا ہے۔`,
        ])
      : pick([
          `Deleted! 🗑️ "${found.title}" has been removed from your list.`,
          `Done! 🗑️ "${found.title}" is gone. ${todos.length - 1} tasks remaining.`,
        ]);

    return { reply, action: { type: "DELETE", taskId: found.id } };
  } catch (err) {
    console.error("[chat/delete]", err);
    return {
      reply: useUrdu
        ? `معذرت، "${found.title}" حذف نہیں ہو سکا۔`
        : `Sorry, I couldn't delete "${found.title}". Please try again. ❌`,
    };
  }
}

async function handleComplete(
  raw: string,
  todos: ChatTodo[],
  userId: string,
  useUrdu: boolean
): Promise<ChatResponse> {
  const { found, raw: label } = extractTarget(raw, todos);

  if (!found) {
    return {
      reply: useUrdu
        ? `"${label}" نام کا کوئی کام نہیں ملا۔ مکمل نام یا ID لکھیں۔`
        : `I couldn't find a task matching "${label}". Try the exact title or task ID.`,
    };
  }

  if (found.is_completed) {
    return {
      reply: useUrdu
        ? `"${found.title}" پہلے ہی مکمل ہے! ✅`
        : `"${found.title}" is already marked as complete! ✅`,
    };
  }

  try {
    await db
      .update(todoTable)
      .set({ isCompleted: true })
      .where(and(eq(todoTable.id, found.id), eq(todoTable.userId, userId)));

    const reply = useUrdu
      ? pick([
          `شاباش! ✅ "${found.title}" مکمل ہو گیا۔ آگے بڑھتے رہیں! 💪`,
          `زبردست! ✅ "${found.title}" کو مکمل نشان لگا دیا۔ آپ بہت اچھا کر رہے ہیں!`,
        ])
      : pick([
          `Marked done! ✅ "${found.title}" is now complete. Great work — keep that momentum! 💪`,
          `Checked off! ✅ "${found.title}" is done. You're on a roll! 🔥`,
        ]);

    return { reply, action: { type: "COMPLETE", taskId: found.id } };
  } catch (err) {
    console.error("[chat/complete]", err);
    return {
      reply: useUrdu
        ? `معذرت، "${found.title}" مکمل نہیں کر سکا۔`
        : `Sorry, I couldn't mark "${found.title}" as done. Please try again. ❌`,
    };
  }
}

// ── Conversational reply (unchanged coaching logic) ───────────────────────────

function pctStr(done: number, total: number) {
  return total === 0 ? "0%" : `${Math.round((done / total) * 100)}%`;
}
function motivator(done: number, total: number) {
  if (total === 0) return "🚀";
  const p = done / total;
  if (p === 1) return "🏆"; if (p >= 0.75) return "🔥";
  if (p >= 0.5) return "💪"; if (p >= 0.25) return "⚡";
  return "🌱";
}
function L(useUrdu: boolean, en: string, ur: string) { return useUrdu ? ur : en; }

function isGreeting(msg: string, raw: string) {
  return /^(hi|hello|hey|howdy|greetings|good\s+(morning|afternoon|evening)|what'?s\s+up|yo)\b/.test(msg)
    || /^(سلام|آداب|ہیلو|ہائے|کیا\s+حال|خیریت)/.test(raw);
}
function isAssalam(msg: string, raw: string) {
  return msg.includes("assalam") || msg.includes("assalamu")
    || raw.includes("السلام علیکم") || raw.includes("اسلام علیکم") || raw.includes("وعلیکم");
}

function conversationalReply(
  message: string,
  todos: ChatTodo[],
  useUrdu: boolean
): string {
  const msg = message.toLowerCase().trim();
  const raw = message;
  const total = todos.length;
  const done = todos.filter(t => t.is_completed).length;
  const pending = total - done;
  const pct = pctStr(done, total);
  const mv = motivator(done, total);
  const highCount = todos.filter(t => !t.is_completed && t.priority === "high").length;

  if (isAssalam(msg, raw)) {
    const ctx = pending === 0 && total > 0
      ? L(useUrdu, `All ${total} tasks done! ${mv}`, `تمام ${total} کام مکمل! ${mv}`)
      : total === 0
      ? L(useUrdu, "Let's add your first task!", "پہلا کام شامل کریں!")
      : L(useUrdu, `${pending} task(s) remaining. You're ${pct} done!`, `${pending} کام باقی ہیں۔ ${pct} مکمل!`);
    return L(useUrdu,
      pick([`Wa Alaikum Assalam! 🌟 Welcome! ${ctx} How can I help?`, `Wa Alaikum Assalam! 😊 ${ctx} What can I do for you?`]),
      pick([`وعلیکم السلام! 🌟 خوش آمدید! ${ctx} میں کیا مدد کروں؟`, `وعلیکم السلام! 😊 ${ctx} کیا مدد چاہیے؟`])
    );
  }

  if (isGreeting(msg, raw)) {
    const ctx = total === 0
      ? L(useUrdu, "No tasks yet — ready to add one? Just say \"add [task name]\"!", "کوئی کام نہیں — شامل کرنا ہے؟ بس کہیں \"شامل کرو [کام کا نام]\"!")
      : pending === 0
      ? L(useUrdu, `All ${total} done! ${mv} You're amazing!`, `تمام ${total} مکمل! ${mv} آپ لاجواب ہیں!`)
      : highCount > 0
      ? L(useUrdu, `${highCount} urgent task(s) need you first!`, `${highCount} فوری کام آپ کا انتظار کر رہے ہیں!`)
      : L(useUrdu, `${pending} left out of ${total}. You're ${pct} done!`, `${total} میں سے ${pending} باقی۔ ${pct} مکمل!`);
    return L(useUrdu,
      pick([`Hey! 👋 I'm your task agent — I can add, delete, or complete tasks for you! ${ctx}`, `Hello! 😊 Your productivity agent is here! ${ctx} Just ask me to add or complete a task!`]),
      pick([`ہیلو! 👋 میں آپ کا ٹاسک ایجنٹ ہوں — کام شامل، حذف یا مکمل کر سکتا ہوں! ${ctx}`, `سلام! 😊 آپ کا پیداواریت ایجنٹ حاضر ہے! ${ctx} بس مجھ سے کام کروائیں!`])
    );
  }

  // Help / capabilities
  if (msg.includes("help") || msg.includes("what can") || raw.includes("مدد") || raw.includes("کیا کر")) {
    return L(useUrdu,
      `I'm your AI task agent! Here's what I can do:\n\n🆕 **Add** — "Add Buy milk with high priority"\n🗑️ **Delete** — "Delete Buy milk" or "Delete task 3"\n✅ **Complete** — "Mark Buy milk as done"\n📊 **Progress** — "How many tasks?"\n⏳ **Pending** — "Show pending tasks"\n💡 **Tips** — "Give me a tip"\n\nJust tell me what to do!`,
      `میں آپ کا اے آئی ٹاسک ایجنٹ ہوں! میں یہ کر سکتا ہوں:\n\n🆕 **شامل** — "شامل کرو دودھ خریدنا اعلی ترجیح"\n🗑️ **حذف** — "حذف کرو دودھ خریدنا" یا "حذف کرو ٹاسک 3"\n✅ **مکمل** — "مکمل کرو دودھ خریدنا"\n📊 **پیش رفت** — "کتنے کام ہیں؟"\n⏳ **باقی** — "باقی کام دکھاؤ"\n💡 **مشورہ** — "مشورہ دیں"\n\nبس مجھے بتائیں کیا کرنا ہے!`
    );
  }

  // Count / progress
  if (msg.includes("how many") || msg.includes("progress") || msg.includes("summary") || msg.includes("count")
    || raw.includes("کتنے") || raw.includes("خلاصہ") || raw.includes("پیش رفت")) {
    if (total === 0) return L(useUrdu, "No tasks yet! Say \"Add [task name]\" to create your first one. 🚀", "ابھی کوئی کام نہیں! \"شامل کرو [کام]\" کہہ کر شروع کریں۔ 🚀");
    return L(useUrdu,
      pick([
        `Here's your progress ${mv}\nTotal: ${total} tasks | Done: ${done} ✅ | Pending: ${pending} ⏳\nYou're ${pct} there — keep going!`,
        `Progress snapshot: ${total} tasks total, ${done} crushed ✅, ${pending} to go. That's ${pct} done! ${mv}`,
      ]),
      pick([
        `یہ ہے آپ کی پیش رفت ${mv}\nکل: ${total} | مکمل: ${done} ✅ | باقی: ${pending} ⏳\nآپ ${pct} تک پہنچ چکے!`,
        `پیش رفت: ${total} کام، ${done} مکمل ✅، ${pending} باقی۔ ${pct} ہو گئے! ${mv}`,
      ])
    );
  }

  // Pending list
  if (msg.includes("pending") || msg.includes("remaining") || msg.includes("left") || raw.includes("باقی") || raw.includes("نامکمل")) {
    if (pending === 0) return L(useUrdu, "Zero pending tasks! 🏆 All done!", "کوئی باقی کام نہیں! 🏆 سب مکمل!");
    const list = todos.filter(t => !t.is_completed)
      .sort((a, b) => {
        const o = { high: 0, medium: 1, low: 2 };
        return (o[a.priority as keyof typeof o] ?? 1) - (o[b.priority as keyof typeof o] ?? 1);
      })
      .map((t, i) => {
        const dot = t.priority === "high" ? "🔴" : t.priority === "low" ? "🟢" : "🟡";
        return `${i+1}. ${dot} ${t.title}`;
      }).join("\n");
    return L(useUrdu,
      `${pending} task(s) still pending — sorted by priority:\n${list}\n\nSay "Complete [task name]" when you're done with one! 💪`,
      `${pending} کام ابھی باقی ہیں — ترجیح کے مطابق:\n${list}\n\nمکمل ہونے پر کہیں "مکمل کرو [کام کا نام]"! 💪`
    );
  }

  // Completed list
  if ((msg.includes("complet") && !msg.includes("incomplete")) || msg.includes("done") || raw.includes("مکمل")) {
    if (done === 0) return L(useUrdu, "Nothing completed yet — say \"Add [task]\" and start crushing it! 💪", "ابھی تک کچھ مکمل نہیں — \"شامل کرو [کام]\" کہہ کر شروع کریں! 💪");
    const list = todos.filter(t => t.is_completed).map((t, i) => `${i+1}. ✅ ${t.title}`).join("\n");
    return L(useUrdu,
      `${done} tasks done — nice work! ${mv}\n${list}\n\n${pending > 0 ? `${pending} more to go!` : "Complete list — you're a champion! 🏆"}`,
      `${done} کام مکمل — شاندار! ${mv}\n${list}\n\n${pending > 0 ? `${pending} اور باقی!` : "پوری فہرست مکمل — آپ چیمپئن ہیں! 🏆"}`
    );
  }

  // Tip
  if (msg.includes("tip") || msg.includes("advice") || raw.includes("مشورہ") || raw.includes("ٹپ")) {
    const tips = [
      { en: "Eat the frog 🐸 — tackle your hardest task first.", ur: "مینڈک کھائیں 🐸 — سب سے مشکل کام پہلے کریں۔" },
      { en: "The 2-minute rule: if it takes <2 min, do it NOW.", ur: "2 منٹ کا اصول: 2 منٹ سے کم ہو تو ابھی کریں۔" },
      { en: "Batch similar tasks — less context switching, more output.", ur: "ایک جیسے کام اکٹھے کریں — زیادہ نتائج، کم تھکاوٹ۔" },
      { en: "High-priority tasks first, always. Low can wait.", ur: "اعلی ترجیح ہمیشہ پہلے۔ کم ترجیح انتظار کر سکتا ہے۔" },
    ];
    const tip = pick(tips);
    return L(useUrdu,
      `💡 Coach's tip:\n${tip.en}\n\nYou have ${pending} pending task(s). ${pending > 0 ? "Let's keep moving! 💪" : "Keep your list clean! 🏆"}`,
      `💡 کوچ کا مشورہ:\n${tip.ur}\n\nآپ کے ${pending} کام باقی ہیں۔ ${pending > 0 ? "جاری رہیں! 💪" : "فہرست صاف رکھیں! 🏆"}`
    );
  }

  // Default
  if (total === 0) return L(useUrdu,
    "Your list is empty! Try: \"Add Buy groceries with high priority\" 🚀",
    "فہرست خالی ہے! آزمائیں: \"شامل کرو سودا خریدنا اعلی ترجیح\" 🚀"
  );

  return L(useUrdu,
    pick([
      `I'm your task agent! ${mv} ${done}/${total} done. Say "add", "delete", or "complete [task]" — I'll handle it instantly!`,
      `Ready to act! ${mv} You're ${pct} done. Tell me to add, delete, or complete a task — no need to touch the panel!`,
    ]),
    pick([
      `میں آپ کا ٹاسک ایجنٹ ہوں! ${mv} ${done}/${total} مکمل۔ "شامل کرو"، "حذف کرو"، یا "مکمل کرو [کام]" کہیں!`,
      `عمل کے لیے تیار! ${mv} آپ ${pct} مکمل کر چکے۔ کام شامل کریں، حذف کریں یا مکمل کریں — بغیر پینل چھوئے!`,
    ])
  );
}

// ── Route handler ─────────────────────────────────────────────────────────────

export async function POST(request: Request) {
  try {
    const body: ChatRequest = await request.json();
    const { message, todos = [], userId, lang: uiLang = "en" } = body;

    if (!message?.trim()) {
      return NextResponse.json({ error: "Message is required" }, { status: 400 });
    }
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const raw = message.trim();
    const msg = raw.toLowerCase();
    const useUrdu = uiLang === "ur" || (uiLang === "en" && containsUrdu(raw));

    // ── Detect action intent — handle before conversational flow ──────────────
    const intent = detectIntent(msg, raw);

    let result: ChatResponse;
    if (intent === "ADD") {
      result = await handleAdd(raw, todos, userId, useUrdu);
    } else if (intent === "DELETE") {
      result = await handleDelete(raw, todos, userId, useUrdu);
    } else if (intent === "COMPLETE") {
      result = await handleComplete(raw, todos, userId, useUrdu);
    } else {
      result = { reply: conversationalReply(raw, todos, useUrdu) };
    }

    return NextResponse.json(result satisfies ChatResponse);
  } catch (err) {
    console.error("[api/chat]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
