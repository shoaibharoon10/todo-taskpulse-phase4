import type { Metadata } from "next";
import "./globals.css";
import Navbar from "@/components/Navbar";
import { LanguageProvider } from "@/context/LanguageContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { Toaster } from "sonner";

export const metadata: Metadata = {
  title: "Todo Chatbot — Phase 4 Advanced AI",
  description: "Full-stack Task Manager with Auth, AI Chat & Kubernetes deployment",
};

/**
 * Anti-flash script — runs synchronously before the first paint so the correct
 * theme class is already on <html> before React hydrates.
 * Must be a plain string (no JSX) to avoid serialisation issues.
 */
const THEME_SCRIPT = `
(function(){
  try {
    var t = localStorage.getItem('app-theme') || 'system';
    var d = document.documentElement;
    d.classList.remove('light','dark');
    if (t === 'dark') {
      d.classList.add('dark');
    } else if (t === 'light') {
      d.classList.add('light');
    } else if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
      d.classList.add('dark');
    } else {
      d.classList.add('light');
    }
  } catch(e) {}
})();
`.trim();

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Runs before React — prevents white flash when theme is 'dark' */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body style={{ fontFamily: "Inter, Arial, sans-serif" }} className="antialiased">
        <ThemeProvider>
          <LanguageProvider>
            <Navbar />
            {children}
            <Toaster position="top-right" richColors closeButton />
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
