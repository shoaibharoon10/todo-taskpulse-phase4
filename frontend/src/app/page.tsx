"use client";

import Link from "next/link";
import { authClient } from "@/lib/auth-client";
import DashboardContent from "@/components/DashboardContent";

export default function Home() {
  const { data: session, isPending } = authClient.useSession();

  if (isPending) {
     return <div className="flex justify-center items-center min-h-screen">Loading...</div>;
  }

  if (session) {
      return (
        <main className="min-h-screen bg-gray-50 py-10 px-4 sm:px-6 lg:px-8 font-sans">
            <DashboardContent session={session} />
        </main>
      );
  }

  return (
    <main className="min-h-screen bg-gray-50 flex flex-col justify-center items-center py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-3xl mx-auto text-center">
        <header className="mb-10">
          <h1 className="text-4xl font-extrabold text-gray-900 mb-2 tracking-tight">
            Todo Phase 4
          </h1>
          <p className="text-lg text-gray-600 mb-8">
            Full-stack Task Manager with AI & Urdu Support
          </p>
          <div className="flex justify-center gap-4">
            <Link 
                href="/sign-in" 
                className="bg-white text-indigo-600 border border-indigo-600 hover:bg-gray-50 font-bold py-3 px-6 rounded-lg shadow-md transition duration-150 ease-in-out"
            >
                Sign In
            </Link>
            <Link 
                href="/sign-up" 
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 px-6 rounded-lg shadow-md transition duration-150 ease-in-out"
            >
                Sign Up
            </Link>
          </div>
        </header>

        <div className="bg-white rounded-xl shadow-lg p-8 border border-gray-100">
            <h2 className="text-2xl font-bold text-gray-800 mb-4">Welcome to the Future of Productivity</h2>
            <p className="text-gray-600">
                Please sign in to access your tasks, enable AI features, and manage your workflow.
            </p>
        </div>
      </div>
    </main>
  );
}