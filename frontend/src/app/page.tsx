"use client";

import Link from "next/link";
import { authClient } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Sparkles, CheckCircle, Bot, Globe } from "lucide-react";
import { motion } from "framer-motion";

const FEATURES = [
  { icon: CheckCircle, title: "Smart Task Manager", desc: "Create, organize, and track tasks with real-time updates and filters." },
  { icon: Bot, title: "AI Chat Assistant", desc: "Ask your AI about pending tasks, productivity tips, and more." },
  { icon: Globe, title: "Bilingual (EN / اردو)", desc: "Full English and Urdu RTL support across every page." },
];

export default function Home() {
  const { data: session, isPending } = authClient.useSession();
  const router = useRouter();

  useEffect(() => {
    if (!isPending && session) router.push("/dashboard");
  }, [session, isPending, router]);

  if (isPending) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
          className="w-8 h-8 rounded-full border-indigo-600 border-t-transparent"
          style={{ borderWidth: "3px", borderStyle: "solid" }}
        />
      </div>
    );
  }

  if (session) return null;

  return (
    <main className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-indigo-50 flex flex-col justify-center items-center py-16 px-4">
      <div className="max-w-3xl mx-auto text-center">
        {/* Logo */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex justify-center mb-6"
        >
          <div className="w-16 h-16 rounded-2xl bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-200">
            <Sparkles className="w-8 h-8 text-white" />
          </div>
        </motion.div>

        {/* Headline */}
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
          <h1 className="text-4xl sm:text-5xl font-extrabold text-gray-900 mb-4 tracking-tight">
            Phase 4{" "}
            <span className="text-indigo-600">Advanced AI</span>
          </h1>
          <p className="text-lg text-gray-500 mb-8 max-w-xl mx-auto">
            A production-grade task manager with AI chat, real-time CRUD, bilingual support, and Kubernetes deployment.
          </p>
        </motion.div>

        {/* CTA buttons */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="flex justify-center gap-4 mb-14"
        >
          <Link
            href="/sign-up"
            className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-3 px-8 rounded-xl shadow-md shadow-indigo-200 transition-all hover:-translate-y-0.5"
          >
            Get Started
          </Link>
          <Link
            href="/sign-in"
            className="bg-white text-indigo-600 border border-indigo-200 hover:bg-indigo-50 font-semibold py-3 px-8 rounded-xl shadow-sm transition-all hover:-translate-y-0.5"
          >
            Sign In
          </Link>
        </motion.div>

        {/* Feature cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          {FEATURES.map(({ icon: Icon, title, desc }, i) => (
            <motion.div
              key={title}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 + i * 0.1 }}
              className="bg-white border border-gray-100 rounded-xl p-5 text-left shadow-sm"
            >
              <div className="w-9 h-9 rounded-lg bg-indigo-50 flex items-center justify-center mb-3">
                <Icon className="w-5 h-5 text-indigo-600" />
              </div>
              <h3 className="font-semibold text-gray-900 text-sm mb-1">{title}</h3>
              <p className="text-xs text-gray-500 leading-relaxed">{desc}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </main>
  );
}
