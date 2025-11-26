"use client";

import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Sidebar from "../../Components/Sidebar";
import toast from "react-hot-toast";

interface SaraAgent {
  id: string;
  name: string;
  description: string | null;
  enabled: boolean;
  frequency: string;
  outputType: string;
  lastRunAt: string | null;
}

export default function ReportsPage() {
  const { status } = useSession();
  const router = useRouter();
  const [agents, setAgents] = useState<SaraAgent[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/auth/signin");
      return;
    }

    if (status === "authenticated") {
      fetchAgents();
    }
  }, [status, router]);

  async function fetchAgents() {
    try {
      setIsLoading(true);
      const response = await fetch("/api/sara-agents");
      if (!response.ok) throw new Error("Failed to fetch agents");
      const data = await response.json();
      setAgents(data.agents || []);
    } catch (error) {
      console.error("Failed to fetch agents:", error);
      toast.error("Failed to load agents");
    } finally {
      setIsLoading(false);
    }
  }

  function formatDate(dateString: string | null) {
    if (!dateString) return "Never";
    const date = new Date(dateString);
    return date.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }

  if (status === "loading" || isLoading) {
    return (
      <div className="flex h-[calc(100vh-65px)] bg-background text-foreground">
        <Sidebar />
        <main className="flex-1 overflow-y-auto p-8">
          <div className="max-w-7xl mx-auto">
            <h1 className="text-3xl font-bold mb-2">Reports</h1>
            <p className="text-muted-foreground mb-8">Loading...</p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-65px)] bg-background text-foreground">
      <Sidebar />
      <main className="flex-1 overflow-y-auto p-8">
        <div className="max-w-7xl mx-auto">
          <div className="mb-6">
            <button
              onClick={() => router.push("/sara-agents")}
              className="text-sm text-primary hover:underline flex items-center gap-1 mb-4"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <polyline points="15 18 9 12 15 6"></polyline>
              </svg>
              Back to SARA Agents
            </button>

            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-3xl font-bold">Agent Reports</h1>
                <p className="text-muted-foreground mt-1">
                  View consolidated worksheets for all agent runs with timestamps
                </p>
              </div>
            </div>
          </div>

          {agents.length === 0 ? (
            <div className="border border-border rounded-lg p-12 text-center bg-card">
              <div className="mb-4 flex justify-center">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="64"
                  height="64"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  className="text-muted-foreground"
                >
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                  <polyline points="14 2 14 8 20 8"></polyline>
                  <line x1="16" y1="13" x2="8" y2="13"></line>
                  <line x1="16" y1="17" x2="8" y2="17"></line>
                  <polyline points="10 9 9 9 8 9"></polyline>
                </svg>
              </div>
              <h3 className="text-xl font-semibold mb-2">No Agents Yet</h3>
              <p className="text-muted-foreground mb-6">
                Create agents to see their report worksheets here
              </p>
              <button
                onClick={() => router.push("/sara-agents")}
                className="bg-primary hover:bg-primary/90 text-primary-foreground px-6 py-3 rounded-md font-medium transition-colors"
              >
                Go to SARA Agents
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {agents.map((agent) => (
                <button
                  key={agent.id}
                  onClick={() => router.push(`/sara-agents/reports/${agent.id}`)}
                  className="block border border-border rounded-lg p-6 hover:border-primary/50 hover:bg-accent/50 transition-all duration-200 cursor-pointer group text-left bg-card"
                >
                  <div className="mb-4">
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="text-lg font-medium group-hover:text-primary transition-colors">
                        {agent.name}
                      </h3>
                      <span
                        className={`px-2 py-1 rounded-full text-xs font-medium ${
                          agent.enabled
                            ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
                            : "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300"
                        }`}
                      >
                        {agent.enabled ? "Active" : "Inactive"}
                      </span>
                    </div>
                    {agent.description && (
                      <p className="text-sm text-muted-foreground line-clamp-2 mb-3">
                        {agent.description}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Frequency:</span>
                      <span className="font-medium capitalize">{agent.frequency}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Last Run:</span>
                      <span className="font-medium">{formatDate(agent.lastRunAt)}</span>
                    </div>
                  </div>

                  <div className="mt-4 pt-4 border-t border-border">
                    <div className="flex items-center justify-between text-sm text-primary opacity-0 group-hover:opacity-100 transition-opacity">
                      <span>View Worksheet</span>
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <polyline points="9 18 15 12 9 6"></polyline>
                      </svg>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

