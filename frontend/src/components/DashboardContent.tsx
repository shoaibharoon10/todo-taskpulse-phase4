"use client";

import { authClient } from "@/lib/auth-client";
import { useEffect, useState } from "react";

// Define the Todo interface
interface Todo {
  id: number;
  title: string;
  description: string;
  is_completed: boolean;
}

export default function DashboardContent({ session }: { session: any }) {
  const [aiReady, setAiReady] = useState(false);
  
  // Todo State
  const [todos, setTodos] = useState<Todo[]>([]);
  const [newTodoTitle, setNewTodoTitle] = useState("");
  const [loadingTodos, setLoadingTodos] = useState(false);
  const [todoError, setTodoError] = useState<string | null>(null);

  const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

  useEffect(() => {
    if (session?.user?.id) {
        // AI / MCP Lifecycle: AI is initialized ONLY IF: session.user.id exists
        console.log("Session valid. Initializing AI features for user:", session.user.id);
        setAiReady(true);
        fetchTodos();
    }
  }, [session]);

  const fetchTodos = async () => {
    setLoadingTodos(true);
    try {
      const response = await fetch(`${API_BASE_URL}/todos/`);
      if (!response.ok) throw new Error("Failed to fetch todos");
      const data = await response.json();
      setTodos(data);
      setTodoError(null);
    } catch (err) {
      setTodoError("Failed to load tasks. Is the backend running?");
      console.error(err);
    } finally {
      setLoadingTodos(false);
    }
  };

  const addTodo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTodoTitle.trim()) return;

    try {
      const response = await fetch(`${API_BASE_URL}/todos/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: newTodoTitle,
          description: "Created via Web UI",
          is_completed: false,
        }),
      });

      if (!response.ok) throw new Error("Failed to add todo");
      
      const newTodo = await response.json();
      setTodos([...todos, newTodo]);
      setNewTodoTitle("");
    } catch (err) {
      console.error(err);
      alert("Error adding task");
    }
  };

  const toggleTodo = async (id: number, currentStatus: boolean) => {
    // Optimistic update
    const updatedTodos = todos.map((todo) =>
      todo.id === id ? { ...todo, is_completed: !currentStatus } : todo
    );
    setTodos(updatedTodos);

    try {
      const response = await fetch(`${API_BASE_URL}/todos/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ is_completed: !currentStatus }),
      });

      if (!response.ok) {
        throw new Error("Failed to update status");
      }
    } catch (err) {
      console.error(err);
      fetchTodos(); // Revert
    }
  };

  const deleteTodo = async (id: number) => {
    // Optimistic update
    const updatedTodos = todos.filter((todo) => todo.id !== id);
    setTodos(updatedTodos);

    try {
      const response = await fetch(`${API_BASE_URL}/todos/${id}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        throw new Error("Failed to delete todo");
      }
    } catch (err) {
      console.error(err);
      fetchTodos(); // Revert
    }
  };

  return (
    <div className="max-w-4xl mx-auto">
      <h1 className="text-3xl font-bold text-gray-900 mb-6">Dashboard</h1>
      
      <div className="bg-white shadow rounded-lg p-6 mb-6">
        <h2 className="text-xl font-semibold mb-4">Welcome, {session.user.name}</h2>
        <p className="text-gray-600">Email: {session.user.email}</p>
      </div>

      {/* AI / MCP Section */}
      <div className="bg-white shadow rounded-lg p-6 mb-8 border-t-4 border-indigo-500">
        <h2 className="text-xl font-semibold mb-4">AI Agent & Chat</h2>
        {aiReady ? (
          <div className="space-y-4">
              <p className="text-green-600 font-medium">✓ AI Context Initialized</p>
              <div className="bg-gray-100 p-4 rounded border border-gray-200">
                  <p className="text-xs text-gray-500 font-mono">
                      // Guard Check Passed:<br/>
                      // - Session Exists<br/>
                      // - User ID Present ({session.user.id})<br/>
                      // - AI Ready
                  </p>
              </div>
          </div>
        ) : (
          <p className="text-yellow-600">Initializing AI...</p>
        )}
      </div>

      {/* Todo List Section */}
      <div className="bg-white shadow rounded-lg p-6 border-t-4 border-green-500">
          <h2 className="text-xl font-semibold mb-6">My Tasks</h2>

          {/* Add Task Form */}
          <form onSubmit={addTodo} className="flex gap-4 items-center mb-6">
              <input
                  type="text"
                  value={newTodoTitle}
                  onChange={(e) => setNewTodoTitle(e.target.value)}
                  placeholder="Add a new task..."
                  className="flex-1 block w-full text-black rounded-lg border-gray-300 border p-3 focus:border-indigo-500 focus:ring-indigo-500 shadow-sm"
                  dir="auto"
              />
              <button
                  type="submit"
                  disabled={!newTodoTitle.trim()}
                  className="bg-green-600 hover:bg-green-700 text-white font-bold py-3 px-6 rounded-lg shadow-md disabled:opacity-50"
              >
                  Add
              </button>
          </form>

          {/* Error Message */}
          {todoError && (
              <div className="bg-red-50 border-l-4 border-red-500 p-4 mb-6">
                  <p className="text-sm text-red-700">{todoError}</p>
              </div>
          )}

          {/* Task List */}
          {loadingTodos ? (
              <div className="text-center py-4 text-gray-500">Loading tasks...</div>
          ) : todos.length === 0 ? (
              <div className="text-center py-8 text-gray-500">No tasks yet.</div>
          ) : (
              <ul className="divide-y divide-gray-100">
                  {todos.map((todo) => (
                      <li key={todo.id} className={`flex items-center justify-between p-4 hover:bg-gray-50 ${todo.is_completed ? 'bg-gray-50/50' : ''}`}>
                          <div className="flex items-center gap-3">
                              <button
                                  onClick={() => toggleTodo(todo.id, todo.is_completed)}
                                  className={`h-5 w-5 rounded border flex items-center justify-center ${
                                      todo.is_completed ? "bg-green-500 border-green-500" : "border-gray-300"
                                  }`}
                              >
                                  {todo.is_completed && <span className="text-white text-xs">✓</span>}
                              </button>
                              <span className={todo.is_completed ? "line-through text-gray-400" : "text-gray-900"}>
                                  {todo.title}
                              </span>
                          </div>
                          <button
                              onClick={() => deleteTodo(todo.id)}
                              className="text-red-400 hover:text-red-600"
                          >
                              Delete
                          </button>
                      </li>
                  ))}
              </ul>
          )}
      </div>
    </div>
  );
}
