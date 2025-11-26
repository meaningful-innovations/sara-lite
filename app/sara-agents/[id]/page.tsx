"use client";

import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useParams } from "next/navigation";
import Sidebar from "../../Components/Sidebar";
import { Bar, Pie } from "react-chartjs-2";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ArcElement,
} from "chart.js";

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ArcElement
);

interface SaraAgent {
  id: string;
  name: string;
  description: string | null;
  dataSourceId: string;
  dataSourceType: string;
  frequency: string;
  outputType: string;
  enabled: boolean;
  queryText: string | null;
  notifyOnRun: boolean;
  notifyEmail: string | null;
}

interface SaraAgentRun {
  id: string;
  ranAt: string;
  rowCount: number | null;
  outputType: string;
  resultData: string;
  resultMeta: string | null;
  status: string;
  errorMessage: string | null;
}

export default function AgentHistoryPage() {
  const { status } = useSession();
  const router = useRouter();
  const params = useParams();
  const agentId = params.id as string;

  const [agent, setAgent] = useState<SaraAgent | null>(null);
  const [runs, setRuns] = useState<SaraAgentRun[]>([]);
  const [selectedRun, setSelectedRun] = useState<SaraAgentRun | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/auth/signin");
      return;
    }

    if (status === "authenticated" && agentId) {
      fetchAgentDetails();
      fetchRuns();
    }
  }, [status, router, agentId]);

  async function fetchAgentDetails() {
    try {
      const response = await fetch("/api/sara-agents");
      if (!response.ok) throw new Error("Failed to fetch agents");
      const data = await response.json();
      const foundAgent = data.agents.find((a: SaraAgent) => a.id === agentId);
      if (foundAgent) {
        setAgent(foundAgent);
      } else {
        router.push("/sara-agents");
      }
    } catch (error) {
      console.error("Failed to fetch agent:", error);
      router.push("/sara-agents");
    }
  }

  async function fetchRuns() {
    try {
      setIsLoading(true);
      // For now, we'll fetch runs via a simple endpoint
      // In a real implementation, you might want to create a dedicated endpoint
      // For simplicity, we'll fetch via a generic approach
      const response = await fetch(`/api/sara-agents/${agentId}/runs`);
      if (response.ok) {
        const data = await response.json();
        setRuns(data.runs || []);
      }
    } catch (error) {
      console.error("Failed to fetch runs:", error);
    } finally {
      setIsLoading(false);
    }
  }

  function formatDate(dateString: string) {
    const date = new Date(dateString);
    return date.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  }

  function renderRunResults(run: SaraAgentRun) {
    try {
      const data = JSON.parse(run.resultData);
      const meta = run.resultMeta ? JSON.parse(run.resultMeta) : {};

      if (run.outputType === "TABLE") {
        return renderTable(data);
      } else if (run.outputType === "BAR_CHART") {
        return renderBarChart(data, meta);
      } else if (run.outputType === "PIE_CHART") {
        return renderPieChart(data, meta);
      }
    } catch (error) {
      console.error("Error rendering results:", error);
      return <div className="text-destructive">Error rendering results</div>;
    }
  }

  function renderTable(data: any[]) {
    if (!data || data.length === 0) {
      return <div className="text-muted-foreground">No data</div>;
    }

    const columns = Object.keys(data[0]);

    return (
      <div className="overflow-x-auto border border-border rounded-lg">
        <table className="w-full">
          <thead className="bg-muted">
            <tr>
              {columns.map((col) => (
                <th key={col} className="text-left p-3 font-medium">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.slice(0, 100).map((row, i) => (
              <tr key={i} className="border-t border-border hover:bg-accent/50">
                {columns.map((col) => (
                  <td key={col} className="p-3 text-sm">
                    {String(row[col])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {data.length > 100 && (
          <div className="p-3 text-sm text-muted-foreground text-center border-t border-border">
            Showing first 100 of {data.length} rows
          </div>
        )}
      </div>
    );
  }

  function renderBarChart(data: any[], meta: any) {
    if (!data || data.length === 0) {
      return <div className="text-muted-foreground">No data</div>;
    }

    const columns = Object.keys(data[0]);
    const labelColumn = columns.find((col) =>
      data.every((row) => isNaN(Number(row[col])))
    ) || columns[0];
    const valueColumn = columns.find((col) =>
      data.every((row) => !isNaN(Number(row[col])))
    ) || columns[1] || columns[0];

    const chartData = {
      labels: data.map((row) => String(row[labelColumn])),
      datasets: [
        {
          label: valueColumn,
          data: data.map((row) => Number(row[valueColumn]) || 0),
          backgroundColor: "rgba(79, 70, 229, 0.6)",
          borderColor: "rgba(79, 70, 229, 1)",
          borderWidth: 1,
        },
      ],
    };

    return (
      <div className="h-96">
        <Bar
          data={chartData}
          options={{
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { display: true },
              title: { display: false },
            },
          }}
        />
      </div>
    );
  }

  function renderPieChart(data: any[], meta: any) {
    if (!data || data.length === 0) {
      return <div className="text-muted-foreground">No data</div>;
    }

    const columns = Object.keys(data[0]);
    const labelColumn = columns.find((col) =>
      data.every((row) => isNaN(Number(row[col])))
    ) || columns[0];
    const valueColumn = columns.find((col) =>
      data.every((row) => !isNaN(Number(row[col])))
    ) || columns[1] || columns[0];

    const chartData = {
      labels: data.map((row) => String(row[labelColumn])),
      datasets: [
        {
          data: data.map((row) => Number(row[valueColumn]) || 0),
          backgroundColor: [
            "rgba(79, 70, 229, 0.6)",
            "rgba(16, 185, 129, 0.6)",
            "rgba(245, 158, 11, 0.6)",
            "rgba(239, 68, 68, 0.6)",
            "rgba(139, 92, 246, 0.6)",
            "rgba(236, 72, 153, 0.6)",
          ],
          borderWidth: 1,
        },
      ],
    };

    return (
      <div className="h-96 flex items-center justify-center">
        <div className="w-full max-w-md">
          <Pie data={chartData} options={{ responsive: true }} />
        </div>
      </div>
    );
  }

  if (status === "loading" || isLoading || !agent) {
    return (
      <div className="flex h-[calc(100vh-65px)] bg-background text-foreground">
        <Sidebar />
        <main className="flex-1 overflow-y-auto p-8">
          <div className="max-w-7xl mx-auto">
            <p className="text-muted-foreground">Loading...</p>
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

            <div className="bg-card border border-border rounded-lg p-6">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <h1 className="text-3xl font-bold mb-2">{agent.name}</h1>
                  {agent.description && (
                    <p className="text-muted-foreground mb-4">{agent.description}</p>
                  )}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                    <div>
                      <span className="text-muted-foreground">Data Source:</span>
                      <div className="font-medium">{agent.dataSourceType}</div>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Frequency:</span>
                      <div className="font-medium">{agent.frequency}</div>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Output Type:</span>
                      <div className="font-medium">{agent.outputType}</div>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Status:</span>
                      <div>
                        <span
                          className={`px-2 py-1 rounded-full text-xs font-medium ${
                            agent.enabled
                              ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
                              : "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300"
                          }`}
                        >
                          {agent.enabled ? "Enabled" : "Disabled"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => router.push(`/sara-agents/reports/${agent.id}`)}
                  className="ml-4 px-4 py-2 bg-primary hover:bg-primary/90 text-primary-foreground rounded-md text-sm font-medium transition-colors flex items-center gap-2"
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
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                    <polyline points="14 2 14 8 20 8"></polyline>
                    <line x1="16" y1="13" x2="8" y2="13"></line>
                    <line x1="16" y1="17" x2="8" y2="17"></line>
                  </svg>
                  View Worksheet
                </button>
              </div>
            </div>
          </div>

          <div className="mb-6">
            <h2 className="text-2xl font-bold mb-4">Run History</h2>
            {runs.length === 0 ? (
              <div className="bg-card border border-border rounded-lg p-8 text-center">
                <p className="text-muted-foreground">No runs yet</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="md:col-span-1">
                  <div className="bg-card border border-border rounded-lg overflow-hidden">
                    {runs.map((run) => (
                      <button
                        key={run.id}
                        onClick={() => setSelectedRun(run)}
                        className={`w-full text-left p-4 border-b border-border hover:bg-accent/50 transition-colors ${
                          selectedRun?.id === run.id ? "bg-accent" : ""
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-sm font-medium">
                            {formatDate(run.ranAt)}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-xs ${
                              run.status === "success"
                                ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
                                : "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300"
                            }`}
                          >
                            {run.status}
                          </span>
                        </div>
                        <div className="text-sm text-muted-foreground">
                          {run.status === "success" ? (
                            <>{run.rowCount || 0} rows</>
                          ) : (
                            <>Error</>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="md:col-span-2">
                  {selectedRun ? (
                    <div className="bg-card border border-border rounded-lg p-6">
                      <div className="mb-4">
                        <h3 className="text-lg font-bold mb-2">
                          Run Details - {formatDate(selectedRun.ranAt)}
                        </h3>
                        {selectedRun.status === "error" && selectedRun.errorMessage && (
                          <div className="bg-destructive/10 border border-destructive/50 rounded p-3 text-destructive text-sm mb-4">
                            <strong>Error:</strong> {selectedRun.errorMessage}
                          </div>
                        )}
                      </div>
                      {selectedRun.status === "success" && renderRunResults(selectedRun)}
                    </div>
                  ) : (
                    <div className="bg-card border border-border rounded-lg p-8 text-center">
                      <p className="text-muted-foreground">
                        Select a run to view results
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

