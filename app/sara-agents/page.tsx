"use client";

import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Sidebar from "../Components/Sidebar";
import toast from "react-hot-toast";

interface SaraAgent {
  id: string;
  name: string;
  description: string | null;
  dataSourceId: string;
  dataSourceType: string;
  frequency: string;
  outputType: string;
  enabled: boolean;
  lastRunAt: string | null;
  savedQueryId: string | null;
  queryText: string | null;
  notifyOnRun: boolean;
  notifyEmail: string | null;
  runs?: Array<{
    id: string;
    ranAt: string;
    rowCount: number;
    status: string;
  }>;
}

interface DataSource {
  id: string;
  name: string;
  type: string;
}

interface StarredQuery {
  id: string;
  query: string;
  createdAt: string;
}

export default function SaraAgentsPage() {
  const { status } = useSession();
  const router = useRouter();
  const [agents, setAgents] = useState<SaraAgent[]>([]);
  const [dataSources, setDataSources] = useState<DataSource[]>([]);
  const [starredQueries, setStarredQueries] = useState<StarredQuery[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingAgent, setEditingAgent] = useState<SaraAgent | null>(null);

  // Form state
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    dataSourceId: "",
    frequency: "daily",
    outputType: "TABLE",
    notifyOnRun: false,
    notifyEmail: "",
    queryText: "",
    savedQueryId: "",
  });

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/auth/signin");
      return;
    }

    if (status === "authenticated") {
      fetchAgents();
      fetchDataSources();
      fetchStarredQueries();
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
      toast.error("Failed to load SARA Agents");
    } finally {
      setIsLoading(false);
    }
  }

  async function fetchDataSources() {
    try {
      const response = await fetch("/api/data-sources/list");
      if (!response.ok) throw new Error("Failed to fetch data sources");
      const data = await response.json();
      setDataSources(data.dataSources || []);
    } catch (error) {
      console.error("Failed to fetch data sources:", error);
    }
  }

  async function fetchStarredQueries() {
    try {
      const response = await fetch("/api/starred-queries");
      if (!response.ok) throw new Error("Failed to fetch starred queries");
      const data = await response.json();
      setStarredQueries(data.starredQueries || []);
    } catch (error) {
      console.error("Failed to fetch starred queries:", error);
    }
  }

  function openCreateModal() {
    setEditingAgent(null);
    setFormData({
      name: "",
      description: "",
      dataSourceId: dataSources[0]?.id || "",
      frequency: "daily",
      outputType: "TABLE",
      notifyOnRun: false,
      notifyEmail: "",
      queryText: "",
      savedQueryId: "",
    });
    setShowCreateModal(true);
  }

  function openEditModal(agent: SaraAgent) {
    setEditingAgent(agent);
    setFormData({
      name: agent.name,
      description: agent.description || "",
      dataSourceId: agent.dataSourceId,
      frequency: agent.frequency,
      outputType: agent.outputType,
      notifyOnRun: agent.notifyOnRun,
      notifyEmail: agent.notifyEmail || "",
      queryText: agent.queryText || "",
      savedQueryId: agent.savedQueryId || "",
    });
    setShowCreateModal(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    // Validation
    if (!formData.name.trim()) {
      toast.error("Please enter a name");
      return;
    }
    if (!formData.dataSourceId) {
      toast.error("Please select a data source");
      return;
    }
    if (!formData.queryText.trim() && !formData.savedQueryId) {
      toast.error("Please enter a query or select a saved query");
      return;
    }

    try {
      const dataSource = dataSources.find((ds) => ds.id === formData.dataSourceId);
      const payload = {
        ...formData,
        dataSourceType: dataSource?.type || "postgresql",
      };

      if (editingAgent) {
        // Update existing agent
        const response = await fetch("/api/sara-agents", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: editingAgent.id, ...payload }),
        });

        if (!response.ok) throw new Error("Failed to update agent");
        toast.success("Agent updated successfully");
      } else {
        // Create new agent
        const response = await fetch("/api/sara-agents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        if (!response.ok) throw new Error("Failed to create agent");
        toast.success("Agent created successfully");
      }

      setShowCreateModal(false);
      fetchAgents();
    } catch (error) {
      console.error("Error saving agent:", error);
      toast.error(error instanceof Error ? error.message : "Failed to save agent");
    }
  }

  async function handleToggleEnabled(agent: SaraAgent) {
    try {
      const response = await fetch("/api/sara-agents", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: agent.id,
          enabled: !agent.enabled,
        }),
      });

      if (!response.ok) throw new Error("Failed to toggle agent");
      toast.success(agent.enabled ? "Agent disabled" : "Agent enabled");
      fetchAgents();
    } catch (error) {
      console.error("Error toggling agent:", error);
      toast.error("Failed to toggle agent");
    }
  }

  async function handleRunNow(agent: SaraAgent) {
    try {
      toast.loading("Running agent...", { id: "run-agent" });
      const response = await fetch("/api/sara-agents/run-due", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentId: agent.id }),
      });

      if (!response.ok) throw new Error("Failed to run agent");
      const data = await response.json();
      
      toast.dismiss("run-agent");
      if (data.results && data.results[0]?.status === "success") {
        toast.success(`Agent ran successfully! ${data.results[0].rowCount} rows returned`);
      } else {
        toast.error(data.results && data.results[0]?.error ? data.results[0].error : "Agent run failed");
      }
      fetchAgents();
    } catch (error) {
      toast.dismiss("run-agent");
      console.error("Error running agent:", error);
      toast.error("Failed to run agent");
    }
  }

  async function handleDelete(agent: SaraAgent) {
    if (!confirm(`Are you sure you want to delete "${agent.name}"?`)) return;

    try {
      const response = await fetch(`/api/sara-agents?id=${agent.id}`, {
        method: "DELETE",
      });

      if (!response.ok) throw new Error("Failed to delete agent");
      toast.success("Agent deleted successfully");
      fetchAgents();
    } catch (error) {
      console.error("Error deleting agent:", error);
      toast.error("Failed to delete agent");
    }
  }

  function formatDate(dateString: string | null) {
    if (!dateString) return "Never";
    const date = new Date(dateString);
    return date.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  }

  function getFrequencyLabel(frequency: string) {
    const labels: Record<string, string> = {
      daily: "Daily",
      weekly: "Weekly",
      monthly: "Monthly",
    };
    return labels[frequency] || frequency;
  }

  function getOutputTypeLabel(outputType: string) {
    const labels: Record<string, string> = {
      TABLE: "Table",
      BAR_CHART: "Bar Chart",
      PIE_CHART: "Pie Chart",
    };
    return labels[outputType] || outputType;
  }

  if (status === "loading" || isLoading) {
    return (
      <div className="flex h-[calc(100vh-65px)] bg-background text-foreground">
        <Sidebar />
        <main className="flex-1 overflow-y-auto p-8">
          <div className="max-w-7xl mx-auto">
            <h1 className="text-3xl font-bold mb-2">SARA Agents</h1>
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
          <div className="flex items-center justify-between mb-4">
            <div>
              <h1 className="text-3xl font-bold">SARA Agents</h1>
              <p className="text-muted-foreground mt-1">
                Automate queries, store historical results, and get notified when new data is ready.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => router.push("/sara-agents/reports")}
                className="bg-muted hover:bg-accent text-foreground px-6 py-3 rounded-md font-medium transition-all duration-200 shadow-sm hover:shadow focus:outline-none focus:ring-2 focus:ring-ring flex items-center gap-2"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="18"
                  height="18"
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
                View Reports
              </button>
              <button
                onClick={openCreateModal}
                className="bg-primary hover:bg-primary/90 text-primary-foreground px-6 py-3 rounded-md font-medium transition-all duration-200 shadow-sm hover:shadow focus:outline-none focus:ring-2 focus:ring-ring"
              >
                + New Agent
              </button>
            </div>
          </div>

          {agents.length === 0 ? (
            <div className="border border-border rounded-lg p-12 text-center bg-card mt-8">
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
                  <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path>
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
                  <line x1="12" y1="19" x2="12" y2="22"></line>
                </svg>
              </div>
              <h3 className="text-xl font-semibold mb-2">No Agents Yet</h3>
              <p className="text-muted-foreground mb-6">
                Create your first automation agent to run queries on a schedule
              </p>
              <button
                onClick={openCreateModal}
                className="bg-primary hover:bg-primary/90 text-primary-foreground px-6 py-3 rounded-md font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-ring"
              >
                Create Agent
              </button>
            </div>
          ) : (
            <div className="bg-card border border-border rounded-lg overflow-hidden mt-8">
              <table className="w-full">
                <thead className="bg-muted">
                  <tr>
                    <th className="text-left p-4 font-medium">Name</th>
                    <th className="text-left p-4 font-medium">Data Source</th>
                    <th className="text-left p-4 font-medium">Frequency</th>
                    <th className="text-left p-4 font-medium">Output</th>
                    <th className="text-left p-4 font-medium">Last Run</th>
                    <th className="text-left p-4 font-medium">Status</th>
                    <th className="text-right p-4 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {agents.map((agent) => {
                    const dataSource = dataSources.find((ds) => ds.id === agent.dataSourceId);
                    const lastRun = agent.runs && agent.runs.length > 0 ? agent.runs[0] : null;

                    return (
                      <tr
                        key={agent.id}
                        className="border-t border-border hover:bg-accent/50 transition-colors"
                      >
                        <td className="p-4">
                          <div>
                            <div className="font-medium">{agent.name}</div>
                            {agent.description && (
                              <div className="text-sm text-muted-foreground mt-1 line-clamp-1">
                                {agent.description}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="p-4 text-sm">
                          {dataSource?.name || "Unknown"}
                          <span className="text-muted-foreground ml-1">
                            ({agent.dataSourceType})
                          </span>
                        </td>
                        <td className="p-4 text-sm">{getFrequencyLabel(agent.frequency)}</td>
                        <td className="p-4 text-sm">{getOutputTypeLabel(agent.outputType)}</td>
                        <td className="p-4 text-sm">
                          {lastRun ? (
                            <div>
                              <div>{formatDate(lastRun.ranAt)}</div>
                              <div className="text-muted-foreground">
                                {lastRun.rowCount} rows
                              </div>
                            </div>
                          ) : (
                            <span className="text-muted-foreground">Never</span>
                          )}
                        </td>
                        <td className="p-4">
                          <button
                            onClick={() => handleToggleEnabled(agent)}
                            className={`px-3 py-1 rounded-full text-xs font-medium ${
                              agent.enabled
                                ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
                                : "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300"
                            }`}
                          >
                            {agent.enabled ? "Enabled" : "Disabled"}
                          </button>
                        </td>
                        <td className="p-4">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={() => router.push(`/sara-agents/${agent.id}`)}
                              className="text-sm text-primary hover:underline"
                              title="View History"
                            >
                              History
                            </button>
                            <button
                              onClick={() => handleRunNow(agent)}
                              className="text-sm text-primary hover:underline"
                              title="Run Now"
                            >
                              Run
                            </button>
                            <button
                              onClick={() => openEditModal(agent)}
                              className="text-sm text-primary hover:underline"
                              title="Edit"
                            >
                              Edit
                            </button>
                            <button
                              onClick={() => handleDelete(agent)}
                              className="text-sm text-destructive hover:underline"
                              title="Delete"
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>

      {/* Create/Edit Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-border flex items-center justify-between">
              <h2 className="text-2xl font-bold">
                {editingAgent ? "Edit Agent" : "Create New Agent"}
              </h2>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium mb-2">Name *</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                  placeholder="My Daily Report"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Description</label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3 py-2 border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                  rows={3}
                  placeholder="Optional description"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Data Source *</label>
                <select
                  value={formData.dataSourceId}
                  onChange={(e) => setFormData({ ...formData, dataSourceId: e.target.value })}
                  className="w-full px-3 py-2 border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">Select a data source</option>
                  {dataSources.map((ds) => (
                    <option key={ds.id} value={ds.id}>
                      {ds.name} ({ds.type})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Query *</label>
                <textarea
                  value={formData.queryText}
                  onChange={(e) => setFormData({ ...formData, queryText: e.target.value })}
                  className="w-full px-3 py-2 border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring font-mono text-sm"
                  rows={4}
                  placeholder="Enter your query in natural language, e.g., 'Show me all donations from last month'"
                />
              </div>

              {starredQueries.length > 0 && (
                <div>
                  <label className="block text-sm font-medium mb-2">
                    Or Select Saved Query
                  </label>
                  <select
                    value={formData.savedQueryId}
                    onChange={(e) => setFormData({ ...formData, savedQueryId: e.target.value })}
                    className="w-full px-3 py-2 border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="">Select a saved query</option>
                    {starredQueries.map((sq) => (
                      <option key={sq.id} value={sq.id}>
                        {sq.query.substring(0, 60)}...
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-2">Frequency *</label>
                  <select
                    value={formData.frequency}
                    onChange={(e) => setFormData({ ...formData, frequency: e.target.value })}
                    className="w-full px-3 py-2 border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2">Output Type *</label>
                  <select
                    value={formData.outputType}
                    onChange={(e) => setFormData({ ...formData, outputType: e.target.value })}
                    className="w-full px-3 py-2 border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="TABLE">Table</option>
                    <option value="BAR_CHART">Bar Chart</option>
                    <option value="PIE_CHART">Pie Chart</option>
                  </select>
                </div>
              </div>

              <div className="border border-border rounded-md p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="notifyOnRun"
                    checked={formData.notifyOnRun}
                    onChange={(e) =>
                      setFormData({ ...formData, notifyOnRun: e.target.checked })
                    }
                    className="rounded"
                  />
                  <label htmlFor="notifyOnRun" className="text-sm font-medium">
                    Email me when this agent runs
                  </label>
                </div>

                {formData.notifyOnRun && (
                  <div>
                    <label className="block text-sm font-medium mb-2">
                      Notification Email (optional)
                    </label>
                    <input
                      type="email"
                      value={formData.notifyEmail}
                      onChange={(e) =>
                        setFormData({ ...formData, notifyEmail: e.target.value })
                      }
                      className="w-full px-3 py-2 border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                      placeholder="Leave blank to use your account email"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 border border-border rounded-md hover:bg-accent transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors"
                >
                  {editingAgent ? "Update Agent" : "Create Agent"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

