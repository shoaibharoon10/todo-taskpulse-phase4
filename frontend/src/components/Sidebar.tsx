"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckSquare,
  MessageSquare,
  Settings,
  LogOut,
  Globe,
  Sparkles,
  X,
  Sun,
  Moon,
  Monitor,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { authClient } from "@/lib/auth-client";
import { useLanguage, dashboardT } from "@/context/LanguageContext";
import { useTheme, type Theme } from "@/context/ThemeContext";

interface SidebarProps {
  session: any;
  isOpen: boolean;
  onClose: () => void;
}

interface NavItem {
  key: "navTasks" | "navChat" | "navSettings";
  icon: React.ElementType;
  href: string;
  disabled?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { key: "navTasks",    icon: CheckSquare,  href: "/dashboard" },
  { key: "navChat",     icon: MessageSquare, href: "/dashboard#chat" },
  { key: "navSettings", icon: Settings,      href: "#", disabled: true },
];

// Cycle order: light → dark → system → light
const NEXT_THEME: Record<Theme, Theme> = {
  light: "dark",
  dark: "system",
  system: "light",
};

const THEME_META: Record<
  Theme,
  { icon: React.ElementType; label: { en: string; ur: string } }
> = {
  light:  { icon: Sun,     label: { en: "Light",  ur: "روشن"   } },
  dark:   { icon: Moon,    label: { en: "Dark",   ur: "تاریک"  } },
  system: { icon: Monitor, label: { en: "System", ur: "سسٹم"   } },
};

export default function Sidebar({ session, isOpen, onClose }: SidebarProps) {
  const { lang, toggleLang } = useLanguage();
  const tx = dashboardT[lang];
  const isUrdu = lang === "ur";
  const router = useRouter();
  const { theme, setTheme } = useTheme();

  const handleSignOut = async () => {
    await authClient.signOut({ fetchOptions: { onSuccess: () => router.push("/") } });
  };

  const ThemeIcon = THEME_META[theme].icon;
  const themeLabel = THEME_META[theme].label[lang];

  const sidebarContent = (
    <div
      className="flex flex-col h-full w-64 flex-shrink-0
                 bg-white dark:bg-gray-900
                 border-r border-gray-100 dark:border-gray-800"
      dir={isUrdu ? "rtl" : "ltr"}
    >
      {/* ── Brand ─────────────────────────────────────────────────────────── */}
      <div className="px-5 py-5 border-b border-gray-100 dark:border-gray-800">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center flex-shrink-0">
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <span className="font-bold text-sm leading-tight text-gray-900 dark:text-white">
            {tx.brand}
          </span>
        </div>
      </div>

      {/* ── Navigation ────────────────────────────────────────────────────── */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map(({ key, icon: Icon, href, disabled }) => (
          <Link
            key={key}
            href={disabled ? "#" : href}
            onClick={() => { if (!disabled) onClose(); }}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
              disabled
                ? "text-gray-300 dark:text-gray-600 cursor-not-allowed"
                : "text-gray-600 dark:text-gray-300 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 hover:text-indigo-700 dark:hover:text-indigo-400"
            }`}
          >
            <Icon className="w-4 h-4 flex-shrink-0" />
            {tx[key]}
            {disabled && (
              <span className="ml-auto text-xs bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-500 px-1.5 py-0.5 rounded">
                Soon
              </span>
            )}
          </Link>
        ))}
      </nav>

      {/* ── Bottom controls ───────────────────────────────────────────────── */}
      <div className="px-3 py-4 border-t border-gray-100 dark:border-gray-800 space-y-2">

        {/* Theme toggle — cycles light → dark → system */}
        <button
          onClick={() => setTheme(NEXT_THEME[theme])}
          title={`Current: ${themeLabel}. Click to cycle.`}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors
                     text-gray-600 dark:text-gray-300
                     hover:bg-gray-50 dark:hover:bg-gray-800"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={theme}
              initial={{ opacity: 0, rotate: -30, scale: 0.7 }}
              animate={{ opacity: 1, rotate: 0,   scale: 1   }}
              exit={{    opacity: 0, rotate:  30, scale: 0.7 }}
              transition={{ duration: 0.18 }}
              className="flex-shrink-0"
            >
              <ThemeIcon className="w-4 h-4" />
            </motion.span>
          </AnimatePresence>
          <span>{themeLabel}</span>
        </button>

        {/* Language toggle */}
        <button
          onClick={toggleLang}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors
                     text-gray-600 dark:text-gray-300
                     hover:bg-gray-50 dark:hover:bg-gray-800"
        >
          <Globe className="w-4 h-4 flex-shrink-0" />
          {tx.switchLabel}
        </button>

        {/* User card */}
        <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-gray-50 dark:bg-gray-800">
          <div className="w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center flex-shrink-0">
            <span className="text-white text-xs font-bold">
              {session?.user?.name?.[0]?.toUpperCase() ?? "U"}
            </span>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold truncate text-gray-900 dark:text-gray-100">
              {session?.user?.name}
            </p>
            <p className="text-xs truncate text-gray-400 dark:text-gray-500">
              {session?.user?.email}
            </p>
          </div>
        </div>

        {/* Sign out */}
        <button
          onClick={handleSignOut}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors
                     text-red-500 dark:text-red-400
                     hover:bg-red-50 dark:hover:bg-red-900/30"
        >
          <LogOut className="w-4 h-4 flex-shrink-0" />
          {tx.signOut}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop — always visible */}
      <div className="hidden lg:flex flex-shrink-0">{sidebarContent}</div>

      {/* Mobile — animated drawer */}
      <AnimatePresence>
        {isOpen && (
          <>
            <motion.div
              key="overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
              className="fixed inset-0 bg-black/40 z-40 lg:hidden"
            />
            <motion.div
              key="drawer"
              initial={{ x: isUrdu ? "100%" : "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: isUrdu ? "100%" : "-100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className={`fixed top-0 ${isUrdu ? "right-0" : "left-0"} h-full z-50 lg:hidden shadow-2xl`}
            >
              <button
                onClick={onClose}
                className={`absolute top-4 ${isUrdu ? "left-4" : "right-4"} z-10 w-8 h-8 rounded-full
                            bg-gray-100 dark:bg-gray-700 flex items-center justify-center
                            hover:bg-gray-200 dark:hover:bg-gray-600`}
              >
                <X className="w-4 h-4 text-gray-600 dark:text-gray-300" />
              </button>
              {sidebarContent}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
