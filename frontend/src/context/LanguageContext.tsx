'use client';

import { createContext, useContext, useState, useEffect, ReactNode } from 'react';

export type Lang = 'en' | 'ur';

interface LanguageContextType {
  lang: Lang;
  toggleLang: () => void;
}

const LanguageContext = createContext<LanguageContextType>({
  lang: 'en',
  toggleLang: () => {},
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>('en');

  useEffect(() => {
    const saved = localStorage.getItem('app-lang') as Lang | null;
    if (saved === 'en' || saved === 'ur') setLang(saved);
  }, []);

  const toggleLang = () => {
    setLang((prev) => {
      const next: Lang = prev === 'en' ? 'ur' : 'en';
      localStorage.setItem('app-lang', next);
      return next;
    });
  };

  return (
    <LanguageContext.Provider value={{ lang, toggleLang }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}

// ── Shared translation tables ─────────────────────────────────────────────────

export const dashboardT = {
  en: {
    // Stats
    totalTasks: 'Total Tasks',
    completed: 'Completed',
    pending: 'Pending',
    // Todo section
    myTasks: 'My Tasks',
    addTask: 'Add Task',
    taskPlaceholder: 'What needs to be done?',
    filterAll: 'All',
    filterActive: 'Active',
    filterDone: 'Done',
    noTasks: 'No tasks yet. Add one above!',
    noFilteredTasks: 'No tasks match this filter.',
    loadingTasks: 'Loading tasks...',
    deleteConfirm: 'Delete task?',
    // Toast messages
    taskAdded: 'Task added!',
    taskCompleted: 'Task marked complete.',
    taskReopened: 'Task reopened.',
    taskDeleted: 'Task deleted.',
    errorLoad: 'Failed to load tasks. Is the backend running?',
    errorAdd: 'Failed to add task.',
    errorToggle: 'Failed to update task.',
    errorDelete: 'Failed to delete task.',
    // Chat
    aiAssistant: 'AI Assistant',
    chatPlaceholder: 'Ask about your tasks...',
    send: 'Send',
    aiGreeting: "Hi! I'm your AI task assistant. Ask me about your tasks, get productivity tips, or just say hello!",
    // Sidebar
    brand: 'Phase 4 Advanced AI',
    navTasks: 'My Tasks',
    navChat: 'AI Chat',
    navSettings: 'Settings',
    signOut: 'Sign Out',
    switchLabel: 'اردو',
    // Priority
    priority: 'Priority',
    priorityAll: 'All',
    priorityHigh: 'High',
    priorityMedium: 'Medium',
    priorityLow: 'Low',
    priorityUpdated: 'Priority updated.',
    // Page
    welcomeBack: 'Welcome back',
  },
  ur: {
    totalTasks: 'کل کام',
    completed: 'مکمل',
    pending: 'زیر التواء',
    myTasks: 'میرے کام',
    addTask: 'کام شامل کریں',
    taskPlaceholder: 'کیا کرنا ہے؟',
    filterAll: 'سب',
    filterActive: 'فعال',
    filterDone: 'مکمل',
    noTasks: 'ابھی کوئی کام نہیں۔ اوپر ایک شامل کریں!',
    noFilteredTasks: 'اس فلٹر سے کوئی کام نہیں ملتا۔',
    loadingTasks: 'کام لوڈ ہو رہے ہیں...',
    deleteConfirm: 'کام حذف کریں؟',
    taskAdded: 'کام شامل ہو گیا!',
    taskCompleted: 'کام مکمل ہوا۔',
    taskReopened: 'کام دوبارہ کھولا گیا۔',
    taskDeleted: 'کام حذف ہوا۔',
    errorLoad: 'کام لوڈ نہیں ہوئے۔ بیک اینڈ چل رہا ہے؟',
    errorAdd: 'کام شامل نہیں ہوا۔',
    errorToggle: 'کام اپ ڈیٹ نہیں ہوا۔',
    errorDelete: 'کام حذف نہیں ہوا۔',
    aiAssistant: 'اے آئی معاون',
    chatPlaceholder: 'اپنے کاموں کے بارے میں پوچھیں...',
    send: 'بھیجیں',
    aiGreeting: 'سلام! میں آپ کا اے آئی معاون ہوں۔ اپنے کاموں کے بارے میں پوچھیں!',
    brand: 'فیز 4 ایڈوانسڈ اے آئی',
    navTasks: 'میرے کام',
    navChat: 'اے آئی چیٹ',
    navSettings: 'ترتیبات',
    signOut: 'سائن آؤٹ',
    switchLabel: 'English',
    // Priority
    priority: 'ترجیح',
    priorityAll: 'سب',
    priorityHigh: 'اعلی',
    priorityMedium: 'درمیانہ',
    priorityLow: 'کم',
    priorityUpdated: 'ترجیح اپ ڈیٹ ہوئی۔',
    welcomeBack: 'خوش آمدید',
  },
} as const;
