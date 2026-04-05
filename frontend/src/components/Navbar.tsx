"use client";

import Link from "next/link";
import { authClient } from "@/lib/auth-client";
import { useRouter, usePathname } from "next/navigation";
import { useLanguage } from "@/context/LanguageContext";
import { Sparkles } from "lucide-react";

const t = {
  en: {
    brand: "Phase 4 Advanced AI",
    loading: "Loading...",
    hi: "Hi",
    dashboard: "Dashboard",
    signOut: "Sign Out",
    signIn: "Sign In",
    signUp: "Sign Up",
    switchLabel: "اردو",
  },
  ur: {
    brand: "فیز 4 ایڈوانسڈ اے آئی",
    loading: "لوڈ ہو رہا ہے...",
    hi: "ہیلو",
    dashboard: "ڈیش بورڈ",
    signOut: "سائن آؤٹ",
    signIn: "سائن ان",
    signUp: "سائن اپ",
    switchLabel: "English",
  },
} as const;

export default function Navbar() {
  const { data: session, isPending } = authClient.useSession();
  const router = useRouter();
  const pathname = usePathname();
  const { lang, toggleLang } = useLanguage();
  const tx = t[lang];

  // Hide on auth pages (they render their own toggle) and on dashboard (sidebar takes over)
  if (
    pathname === "/sign-in" ||
    pathname === "/sign-up" ||
    pathname.startsWith("/dashboard")
  ) {
    return null;
  }

  const handleSignOut = async () => {
    await authClient.signOut({ fetchOptions: { onSuccess: () => router.push("/") } });
  };

  return (
    <nav className="bg-white shadow-sm border-b border-gray-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16 items-center">
          {/* Brand */}
          <Link href="/" className="flex items-center gap-2 text-indigo-600 font-bold">
            <div className="w-7 h-7 rounded-lg bg-indigo-600 flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            {tx.brand}
          </Link>

          {/* Right side */}
          <div className="flex items-center space-x-3">
            <button
              onClick={toggleLang}
              className="px-3 py-1 rounded-full border border-indigo-300 text-indigo-600 hover:bg-indigo-50 text-sm font-medium transition-colors"
            >
              🌐 {tx.switchLabel}
            </button>

            {isPending ? (
              <span className="text-sm text-gray-500">{tx.loading}</span>
            ) : session ? (
              <>
                <span className="text-sm text-gray-600 hidden sm:block">
                  {tx.hi}, {session.user.name}
                </span>
                <Link
                  href="/dashboard"
                  className="text-gray-700 hover:text-indigo-600 px-3 py-2 rounded-md text-sm font-medium"
                >
                  {tx.dashboard}
                </Link>
                <button
                  onClick={handleSignOut}
                  className="text-gray-700 hover:text-red-500 px-3 py-2 rounded-md text-sm font-medium transition-colors"
                >
                  {tx.signOut}
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/sign-in"
                  className="text-gray-700 hover:text-indigo-600 px-3 py-2 rounded-md text-sm font-medium"
                >
                  {tx.signIn}
                </Link>
                <Link
                  href="/sign-up"
                  className="bg-indigo-600 text-white hover:bg-indigo-700 px-4 py-2 rounded-md text-sm font-medium transition-colors"
                >
                  {tx.signUp}
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}
