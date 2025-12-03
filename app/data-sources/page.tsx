"use client";

import { useState, useEffect, useRef } from "react";
import { useSession, signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Sidebar from "../Components/Sidebar";
import { TableSkeleton, CardSkeleton } from "../Components/Skeleton";
import toast from "react-hot-toast";

interface DataSource {
  id: string;
  name: string;
  type: string;
  status: string;
  selectedTables?: string[] | undefined; // undefined = never set, [] = explicitly empty, [strings] = selected
  primaryTable?: string | null;
  createdAt: string;
  updatedAt: string;
}

export default function DataSources() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [dataSources, setDataSources] = useState<DataSource[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingDataSource, setEditingDataSource] = useState<DataSource | null>(null);
  const [selectedType, setSelectedType] = useState<"database" | "csv" | "sheets" | "blackbaud" | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/auth/signin");
    }
  }, [status, router]);

  useEffect(() => {
    if (status === "authenticated") {
      fetchDataSources();
    }
  }, [status]);

  async function fetchDataSources() {
    try {
      const response = await fetch("/api/data-sources/list");
      if (response.ok) {
        const data = await response.json();
        setDataSources(data.dataSources);
      }
    } catch (error) {
      console.error("Failed to fetch data sources:", error);
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteDataSource(id: string) {
    if (!window.confirm("Are you sure you want to delete this data source? This will also delete all related conversations and dashboards.")) {
      return;
    }

    try {
      const response = await fetch(`/api/data-sources/${id}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        throw new Error("Failed to delete data source");
      }

      fetchDataSources();
    } catch (error) {
      console.error("Failed to delete data source:", error);
      toast.error("Failed to delete data source");
    }
  }

  async function handleRefreshSchema(id: string, name: string) {
    const toastId = toast.loading(`Refreshing schema for ${name}...`);
    
    try {
      const response = await fetch(`/api/data-sources/${id}/schema`, {
        method: "POST",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to refresh schema");
      }

      if (data.refreshed) {
        toast.success(`Schema refreshed! Found ${data.tableCount} tables.`, { id: toastId });
      } else {
        toast.success(data.message, { id: toastId });
      }
    } catch (error) {
      console.error("Failed to refresh schema:", error);
      toast.error(error instanceof Error ? error.message : "Failed to refresh schema", { id: toastId });
    }
  }

  if (status === "loading" || loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background text-foreground">
        <div className="w-full max-w-4xl p-8">
          <CardSkeleton className="mb-4" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (status === "unauthenticated") {
    return null;
  }

  return (
    <div className="flex flex-col md:flex-row h-[calc(100vh-65px)] bg-background text-foreground">
      <Sidebar />

      <main className="flex-1 overflow-y-auto p-8">
        <div className="max-w-6xl">
          <div className="flex items-center justify-between mb-8">
            <div>
              <h1 className="text-4xl font-bold mb-2">Data Sources</h1>
              <p className="text-zinc-400">
                Connect your databases, upload files, or link spreadsheets
              </p>
            </div>
            <button
              onClick={() => setShowAddModal(true)}
              className="bg-green-700 hover:bg-green-600 text-white px-6 py-3 rounded-md font-medium transition-colors"
            >
              + Add Data Source
            </button>
          </div>

          <div className="mb-12">
            <h2 className="text-2xl font-bold mb-4">Connected Sources</h2>
            {dataSources.length === 0 ? (
              <div className="border border-zinc-700 rounded-lg p-12 text-center">
                <p className="text-zinc-400 mb-4">No data sources connected yet</p>
                <button
                  onClick={() => setShowAddModal(true)}
                  className="text-green-500 hover:text-green-400"
                >
                  Add your first data source
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {dataSources.map((source) => (
                  <div
                    key={source.id}
                    className="border border-zinc-700 rounded-lg p-6 hover:border-zinc-500 transition-colors relative group"
                  >
                    <div className="flex items-start justify-between mb-2">
                      <div className="flex-1">
                        <h3 className="font-bold text-lg mb-1">{source.name}</h3>
                        <p className="text-sm text-zinc-400 mb-2">
                          {source.type === "blackbaud_sky" ? "Blackbaud SKY API" : 
                           source.type === "raisers_edge_sql" ? "Raiser's Edge (SQL Server)" :
                           source.type}
                        </p>
                        {source.primaryTable && (
                          <p className="text-xs text-green-400 mb-2">
                            Primary: {source.primaryTable}
                          </p>
                        )}
                        {source.selectedTables && source.selectedTables.length > 0 && (
                          <p className="text-xs text-zinc-500">
                            {source.selectedTables.length} table{source.selectedTables.length !== 1 ? 's' : ''} selected
                          </p>
                        )}
                      </div>
                      <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        {source.type !== "csv" && (
                          <button
                            onClick={() => handleRefreshSchema(source.id, source.name)}
                            className="text-blue-400 hover:text-blue-300 p-1.5 rounded hover:bg-blue-400/10 transition-colors"
                            title="Refresh Schema"
                          >
                            <svg
                              xmlns="http://www.w3.org/2000/svg"
                              width="16"
                              height="16"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2"/>
                            </svg>
                          </button>
                        )}
                        <button
                          onClick={async () => {
                            // Fetch fresh data source data before opening modal
                            try {
                              const response = await fetch(`/api/data-sources/${source.id}`);
                              if (response.ok) {
                                const data = await response.json();
                                console.log('[DataSources] Fetched data source for edit:', {
                                  id: data.dataSource.id,
                                  selectedTables: data.dataSource.selectedTables,
                                  hasSelectedTables: data.dataSource.selectedTables !== undefined,
                                  fullResponse: data.dataSource,
                                });
                                setEditingDataSource(data.dataSource);
                                setShowEditModal(true);
                              } else {
                                // Fallback to cached data
                                console.log('[DataSources] API error, using cached data source:', {
                                  id: source.id,
                                  selectedTables: source.selectedTables,
                                  hasSelectedTables: source.selectedTables !== undefined,
                                });
                                setEditingDataSource(source);
                                setShowEditModal(true);
                              }
                            } catch (error) {
                              console.error('[DataSources] Error fetching data source:', error);
                              // Fallback to cached data
                              setEditingDataSource(source);
                              setShowEditModal(true);
                            }
                          }}
                          className="text-green-400 hover:text-green-300 p-1.5 rounded hover:bg-green-400/10 transition-colors"
                          title="Edit"
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                          </svg>
                        </button>
                        <button
                          onClick={() => handleDeleteDataSource(source.id)}
                          className="text-red-400 hover:text-red-300 p-1.5 rounded hover:bg-red-400/10 transition-colors"
                          title="Delete"
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <polyline points="3 6 5 6 21 6"></polyline>
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                          </svg>
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1 text-green-500">
                        <span className="w-2 h-2 bg-green-500 rounded-full"></span>
                        {source.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>

      {showAddModal && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50">
          <div className="bg-zinc-900 border border-zinc-700 rounded-lg w-full max-w-4xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-zinc-700">
              <h2 className="text-2xl font-bold">Add Data Source</h2>
              <button
                onClick={() => {
                  setShowAddModal(false);
                  setSelectedType(null);
                }}
                className="text-zinc-400 hover:text-white transition-colors"
              >
                ×
              </button>
            </div>

            <div className="p-6">
              {!selectedType ? (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <button
                    onClick={() => setSelectedType("database")}
                    className="border border-zinc-700 rounded-lg p-6 hover:border-green-500 hover:bg-zinc-800 transition-all text-left"
                  >
                    <h3 className="font-bold text-lg mb-2">Database</h3>
                    <p className="text-sm text-zinc-400">
                      Connect to PostgreSQL, MySQL, or SQL Server
                    </p>
                  </button>
                  <button
                    onClick={() => setSelectedType("csv")}
                    className="border border-zinc-700 rounded-lg p-6 hover:border-green-500 hover:bg-zinc-800 transition-all text-left"
                  >
                    <h3 className="font-bold text-lg mb-2">CSV File</h3>
                    <p className="text-sm text-zinc-400">
                      Upload CSV files from your computer
                    </p>
                  </button>
                  <button
                    onClick={() => setSelectedType("sheets")}
                    className="border border-zinc-700 rounded-lg p-6 hover:border-emerald-500 hover:bg-zinc-800 transition-all text-left"
                  >
                    <h3 className="font-bold text-lg mb-2">Google Sheets</h3>
                    <p className="text-sm text-zinc-400">
                      Connect to Google Sheets (Coming Soon)
                    </p>
                  </button>
                  <button
                    onClick={() => setSelectedType("blackbaud")}
                    className="border border-zinc-700 rounded-lg p-6 hover:border-blue-500 hover:bg-zinc-800 transition-all text-left"
                  >
                    <h3 className="font-bold text-lg mb-2">Blackbaud SKY API</h3>
                    <p className="text-sm text-zinc-400">
                      Connect to Raiser's Edge via Blackbaud SKY API
                    </p>
                  </button>
                </div>
              ) : selectedType === "database" ? (
                <DatabaseForm
                  onBack={() => setSelectedType(null)}
                  onSuccess={() => {
                    setShowAddModal(false);
                    setSelectedType(null);
                    fetchDataSources();
                  }}
                />
              ) : selectedType === "csv" ? (
                <CSVForm
                  onBack={() => setSelectedType(null)}
                  onSuccess={() => {
                    setShowAddModal(false);
                    setSelectedType(null);
                    fetchDataSources();
                  }}
                />
              ) : selectedType === "blackbaud" ? (
                <BlackbaudForm
                  onBack={() => setSelectedType(null)}
                  onSuccess={() => {
                    setShowAddModal(false);
                    setSelectedType(null);
                    fetchDataSources();
                  }}
                />
              ) : null}
            </div>
          </div>
        </div>
      )}

      {showEditModal && editingDataSource && (
        <EditDataSourceModal
          dataSource={editingDataSource}
          onClose={() => {
            setShowEditModal(false);
            setEditingDataSource(null);
          }}
          onSuccess={async () => {
            // Fetch fresh data before closing to ensure we have the latest selectedTables
            try {
              const response = await fetch(`/api/data-sources/${editingDataSource.id}`);
              if (response.ok) {
                const data = await response.json();
                console.log('[DataSources] Refreshing after save:', {
                  id: data.dataSource.id,
                  selectedTables: data.dataSource.selectedTables,
                  hasSelectedTables: data.dataSource.selectedTables !== undefined,
                });
                // Update editingDataSource with fresh data before closing
                setEditingDataSource(data.dataSource);
              }
            } catch (error) {
              console.error('[DataSources] Error refreshing after save:', error);
            }
            setShowEditModal(false);
            setEditingDataSource(null);
            fetchDataSources();
          }}
        />
      )}
    </div>
  );
}

function DatabaseForm({ onBack, onSuccess }: { onBack: () => void; onSuccess: () => void }) {
  const [formData, setFormData] = useState({
    name: "",
    type: "postgresql",
    connectionString: "",
  });
  const [loading, setLoading] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [error, setError] = useState("");
  const [availableTables, setAvailableTables] = useState<string[]>([]);
  const [selectedTables, setSelectedTables] = useState<string[]>([]);
  const [showTableSelection, setShowTableSelection] = useState(false);

  async function handleTestConnection() {
    setError("");
    setTestingConnection(true);

    try {
      // Test connection by fetching tables (this will test the connection)
      const tablesResponse = await fetch("/api/data-sources/fetch-tables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: formData.type,
          connectionString: formData.connectionString,
        }),
      });

      if (!tablesResponse.ok) {
        const data = await tablesResponse.json();
        throw new Error(data.error || "Failed to connect or fetch tables");
      }

      const tablesData = await tablesResponse.json();
      setAvailableTables(tablesData.tables || []);
      setSelectedTables(tablesData.tables || []); // Select all by default
      setShowTableSelection(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connection failed");
    } finally {
      setTestingConnection(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch("/api/data-sources/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formData,
          selectedTables: selectedTables.length > 0 ? selectedTables : undefined,
        }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to connect");
      }

      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connection failed");
    } finally {
      setLoading(false);
    }
  }

  function toggleTable(tableName: string) {
    setSelectedTables((prev) =>
      prev.includes(tableName)
        ? prev.filter((t) => t !== tableName)
        : [...prev, tableName]
    );
  }

  function selectAllTables() {
    setSelectedTables([...availableTables]);
  }

  function deselectAllTables() {
    setSelectedTables([]);
  }

  return (
    <div className="space-y-6">
      <button onClick={onBack} className="text-zinc-400 hover:text-white">
        ← Back
      </button>
      <form onSubmit={handleSubmit} className="space-y-4">
        <h3 className="text-xl font-bold">Connect to Database</h3>
        {error && (
          <div className="bg-red-900/20 border border-red-800 rounded p-3 text-red-400 text-sm">
            {error}
          </div>
        )}
        <div>
          <label className="block text-sm font-medium mb-2">Name</label>
          <input
            type="text"
            required
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            className="w-full bg-zinc-800 border border-zinc-700 rounded-md px-4 py-2 text-white"
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-2">Type</label>
          <select
            value={formData.type}
            onChange={(e) => {
              setFormData({ ...formData, type: e.target.value });
              setShowTableSelection(false);
              setAvailableTables([]);
              setSelectedTables([]);
            }}
            className="w-full bg-zinc-800 border border-zinc-700 rounded-md px-4 py-2 text-white"
          >
            <option value="postgresql">PostgreSQL</option>
            <option value="mysql">MySQL</option>
            <option value="sqlserver">SQL Server</option>
            <option value="raisers_edge_sql">Raiser's Edge (SQL Server)</option>
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium mb-2">Connection String</label>
          <input
            type="text"
            required
            value={formData.connectionString}
            onChange={(e) => {
              setFormData({ ...formData, connectionString: e.target.value });
              setShowTableSelection(false);
              setAvailableTables([]);
              setSelectedTables([]);
            }}
            placeholder={
              formData.type === "sqlserver"
                ? "sqlserver://host:port;database=db;user=user;password=pass;encrypt=true"
                : formData.type === "mysql"
                ? "mysql://user:pass@host:port/db"
                : "postgresql://user:pass@host:port/db"
            }
            className="w-full bg-zinc-800 border border-zinc-700 rounded-md px-4 py-2 text-white"
          />
        </div>

        {!showTableSelection ? (
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testingConnection || !formData.connectionString}
            className="w-full bg-green-600 hover:bg-green-500 text-white px-6 py-3 rounded-md font-medium disabled:opacity-50"
          >
            {testingConnection ? "Testing Connection..." : "Test Connection & Select Tables"}
          </button>
        ) : (
          <>
            <div className="border border-zinc-700 rounded-lg p-4 bg-zinc-800/50">
              <div className="flex items-center justify-between mb-4">
                <h4 className="font-semibold">Select Tables ({selectedTables.length} of {availableTables.length})</h4>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={selectAllTables}
                    className="text-xs text-green-400 hover:text-green-300"
                  >
                    Select All
                  </button>
                  <span className="text-zinc-600">|</span>
                  <button
                    type="button"
                    onClick={deselectAllTables}
                    className="text-xs text-green-400 hover:text-green-300"
                  >
                    Deselect All
                  </button>
                </div>
              </div>
              <div className="max-h-64 overflow-y-auto space-y-2">
                {availableTables.length === 0 ? (
                  <p className="text-zinc-400 text-sm">No tables found</p>
                ) : (
                  availableTables.map((table) => (
                    <label
                      key={table}
                      className="flex items-center gap-3 p-2 hover:bg-zinc-700/50 rounded cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedTables.includes(table)}
                        onChange={() => toggleTable(table)}
                        className="w-4 h-4 text-green-600 bg-zinc-700 border-zinc-600 rounded focus:ring-green-500"
                      />
                      <span className="text-sm">{table}</span>
                    </label>
                  ))
                )}
              </div>
            </div>
            <button
              type="submit"
              disabled={loading || selectedTables.length === 0}
              className="w-full bg-green-600 hover:bg-green-500 text-white px-6 py-3 rounded-md font-medium disabled:opacity-50"
            >
              {loading ? "Connecting..." : `Connect (${selectedTables.length} table${selectedTables.length !== 1 ? 's' : ''} selected)`}
            </button>
          </>
        )}
      </form>
    </div>
  );
}

function CSVForm({ onBack, onSuccess }: { onBack: () => void; onSuccess: () => void }) {
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;

    setError("");
    setLoading(true);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("name", name);

      const response = await fetch("/api/data-sources/upload-csv", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Upload failed");
      }

      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <button onClick={onBack} className="text-zinc-400 hover:text-white">
        ← Back
      </button>
      <form onSubmit={handleSubmit} className="space-y-4">
        <h3 className="text-xl font-bold">Upload CSV File</h3>
        {error && (
          <div className="bg-red-900/20 border border-red-800 rounded p-3 text-red-400 text-sm">
            {error}
          </div>
        )}
        <div>
          <label className="block text-sm font-medium mb-2">Name</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full bg-zinc-800 border border-zinc-700 rounded-md px-4 py-2 text-white"
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-2">CSV File</label>
          <input
            type="file"
            accept=".csv"
            required
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="w-full bg-zinc-800 border border-zinc-700 rounded-md px-4 py-2 text-white"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !file}
          className="w-full bg-green-600 hover:bg-green-500 text-white px-6 py-3 rounded-md font-medium disabled:opacity-50"
        >
          {loading ? "Uploading..." : "Upload & Connect"}
        </button>
      </form>
    </div>
  );
}

function EditDataSourceModal({
  dataSource,
  onClose,
  onSuccess,
}: {
  dataSource: DataSource;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [name, setName] = useState(dataSource.name);
  const [loading, setLoading] = useState(false);
  const [fetchingTables, setFetchingTables] = useState(false);
  const [error, setError] = useState("");
  const [availableTables, setAvailableTables] = useState<string[]>([]);
  // Check if dataSource has saved selectedTables (explicitly set, not just empty)
  // If selectedTables exists (even if empty array), it means it was explicitly saved
  // We need to distinguish between "never set" (undefined/null) and "explicitly set to empty" ([])
  const hasSavedSelectedTables = dataSource.selectedTables !== undefined && dataSource.selectedTables !== null;
  // Store the original saved tables to compare against - use ref to persist across renders
  const savedSelectedTablesRef = useRef<string[] | undefined>(dataSource.selectedTables);
  
  // Debug: Log what we receive
  console.log('[EditDataSourceModal] Component initialized with dataSource:', {
    id: dataSource.id,
    selectedTables: dataSource.selectedTables,
    hasSelectedTables: dataSource.selectedTables !== undefined,
    selectedTablesType: typeof dataSource.selectedTables,
    selectedTablesIsArray: Array.isArray(dataSource.selectedTables),
  });
  
  // Initialize with saved tables if they exist, otherwise empty array
  // This will be the starting point, and fetchAvailableTables will only override if no saved tables exist
  const getInitialSelectedTables = () => {
    if (hasSavedSelectedTables && dataSource.selectedTables && dataSource.selectedTables.length > 0) {
      return dataSource.selectedTables;
    }
    return [];
  };
  
  const [selectedTables, setSelectedTables] = useState<string[]>(getInitialSelectedTables());
  const [primaryTable, setPrimaryTable] = useState<string | null>(dataSource.primaryTable || null);
  const [showTableSelection, setShowTableSelection] = useState(false);
  const hasInitializedRef = useRef(false);
  const dataSourceIdRef = useRef(dataSource.id);
  const userHasManuallyChangedRef = useRef(false);

  // Reset initialization when dataSource changes
  useEffect(() => {
    if (dataSourceIdRef.current !== dataSource.id) {
      hasInitializedRef.current = false;
      userHasManuallyChangedRef.current = false;
      dataSourceIdRef.current = dataSource.id;
      savedSelectedTablesRef.current = dataSource.selectedTables;
      // Reset selectedTables to the new dataSource's saved tables
      const newHasSaved = dataSource.selectedTables !== undefined && dataSource.selectedTables !== null;
      if (newHasSaved && dataSource.selectedTables && dataSource.selectedTables.length > 0) {
        // Only set if there are actually saved tables (not empty array)
        setSelectedTables(dataSource.selectedTables);
      } else if (newHasSaved && dataSource.selectedTables && dataSource.selectedTables.length === 0) {
        // Explicitly empty - set to empty array
        setSelectedTables([]);
      } else {
        // Never set - start with empty, will auto-select in fetchAvailableTables if needed
        setSelectedTables([]);
      }
    } else if (dataSource.selectedTables !== savedSelectedTablesRef.current) {
      // Data source was updated (e.g., after save), update the ref
      savedSelectedTablesRef.current = dataSource.selectedTables;
      // Only update state if user hasn't manually changed it
      if (!userHasManuallyChangedRef.current) {
        const newHasSaved = dataSource.selectedTables !== undefined && dataSource.selectedTables !== null;
        if (newHasSaved) {
          setSelectedTables(dataSource.selectedTables || []);
        }
      }
    }
  }, [dataSource.id, dataSource.selectedTables]);

  useEffect(() => {
    // Only fetch tables if:
    // 1. Not a CSV data source
    // 2. Haven't initialized yet
    // 3. Either no saved tables exist OR we need to fetch available tables for the UI
    const hasSavedTables = dataSource.selectedTables !== undefined && dataSource.selectedTables !== null && dataSource.selectedTables.length > 0;
    
    if (dataSource.type !== "csv" && !hasInitializedRef.current) {
      // If we have saved tables, we still need to fetch available tables for the UI
      // but we won't auto-select in fetchAvailableTables
      fetchAvailableTables();
    }
  }, [dataSource.id]);

  async function fetchAvailableTables() {
    setFetchingTables(true);
    try {
      const response = await fetch(`/api/data-sources/${dataSource.id}/tables`);
      if (response.ok) {
        const data = await response.json();
        setAvailableTables(data.tables || []);
        
        // Check if we have saved tables from the dataSource prop (most reliable source)
        const hasSavedFromProp = dataSource.selectedTables !== undefined && dataSource.selectedTables !== null;
        const hasSavedFromRef = savedSelectedTablesRef.current !== undefined && savedSelectedTablesRef.current !== null;
        const hasSaved = hasSavedFromProp || hasSavedFromRef;
        const savedTables = hasSavedFromProp ? dataSource.selectedTables : savedSelectedTablesRef.current;
        
        // Debug logging
        console.log('[EditDataSourceModal] fetchAvailableTables:', {
          hasSavedFromProp,
          hasSavedFromRef,
          hasSaved,
          savedTables,
          currentSelectedTables: selectedTables,
          hasInitialized: hasInitializedRef.current,
          userHasManuallyChanged: userHasManuallyChangedRef.current,
        });
        
        // CRITICAL: If we have saved tables, ALWAYS use them and NEVER auto-select
        if (hasSaved && savedTables && Array.isArray(savedTables)) {
          // We have saved tables - use them regardless of other conditions
          if (JSON.stringify(selectedTables.sort()) !== JSON.stringify(savedTables.sort())) {
            console.log('[EditDataSourceModal] Setting saved tables:', savedTables);
            setSelectedTables(savedTables);
          }
        } else if (hasSaved && savedTables && Array.isArray(savedTables) && savedTables.length === 0) {
          // Explicitly empty array was saved - keep it empty
          if (selectedTables.length > 0) {
            console.log('[EditDataSourceModal] Clearing tables (explicitly empty was saved)');
            setSelectedTables([]);
          }
        } else if (!hasInitializedRef.current && !hasSaved && !userHasManuallyChangedRef.current && data.tables && data.tables.length > 0 && selectedTables.length === 0) {
          // Only auto-select if:
          // 1. We haven't initialized yet
          // 2. No saved tables exist
          // 3. User hasn't manually changed selection
          // 4. Available tables exist
          // 5. Current state is empty
          console.log('[EditDataSourceModal] Auto-selecting all tables (no saved selection)');
          setSelectedTables(data.tables);
        } else {
          console.log('[EditDataSourceModal] Not changing selection:', {
            hasInitialized: hasInitializedRef.current,
            hasSaved,
            userHasManuallyChanged: userHasManuallyChangedRef.current,
            hasTables: data.tables && data.tables.length > 0,
            currentLength: selectedTables.length,
          });
        }
        hasInitializedRef.current = true;
      }
    } catch (error) {
      console.error("Failed to fetch tables:", error);
    } finally {
      setFetchingTables(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      console.log('[EditDataSourceModal] Saving with selectedTables:', selectedTables);
      const response = await fetch(`/api/data-sources/${dataSource.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          selectedTables: selectedTables, // Always send the array, even if empty
          primaryTable: primaryTable || undefined,
        }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to update data source");
      }

      const responseData = await response.json();
      console.log('[EditDataSourceModal] Save response:', {
        id: responseData.dataSource.id,
        selectedTables: responseData.dataSource.selectedTables,
        hasSelectedTables: responseData.dataSource.selectedTables !== undefined,
        fullResponse: responseData.dataSource,
      });

      // Update the editingDataSource with the saved data so it persists
      // This ensures that if the modal stays open or reopens, it has the latest data
      if (responseData.dataSource) {
        // The onSuccess callback will refresh the list, but we want to make sure
        // the editingDataSource is updated with the saved selectedTables
        console.log('[EditDataSourceModal] Updating editingDataSource with saved data');
      }

      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setLoading(false);
    }
  }

  function toggleTable(tableName: string) {
    userHasManuallyChangedRef.current = true; // Mark that user has manually changed selection
    setSelectedTables((prev) => {
      const isCurrentlySelected = prev.includes(tableName);
      const newSelected = isCurrentlySelected
        ? prev.filter((t) => t !== tableName)
        : [...prev, tableName];
      
      // If this was the primary table and we're deselecting it, clear primary
      if (primaryTable === tableName && isCurrentlySelected) {
        setPrimaryTable(null);
      }
      
      return newSelected;
    });
  }

  function selectAllTables() {
    userHasManuallyChangedRef.current = true; // Mark that user has manually changed selection
    setSelectedTables([...availableTables]);
  }

  function deselectAllTables() {
    userHasManuallyChangedRef.current = true; // Mark that user has manually changed selection
    setSelectedTables([]);
    setPrimaryTable(null);
  }

  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50">
      <div className="bg-zinc-900 border border-zinc-700 rounded-lg w-full max-w-4xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b border-zinc-700">
          <h2 className="text-2xl font-bold">Edit Data Source</h2>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-white transition-colors"
          >
            ×
          </button>
        </div>

        <div className="p-6">
          <form onSubmit={handleSubmit} className="space-y-6">
            {error && (
              <div className="bg-red-900/20 border border-red-800 rounded p-3 text-red-400 text-sm">
                {error}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium mb-2">Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-zinc-800 border border-zinc-700 rounded-md px-4 py-2 text-white"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">Type</label>
              <input
                type="text"
                value={dataSource.type}
                disabled
                className="w-full bg-zinc-800/50 border border-zinc-700 rounded-md px-4 py-2 text-zinc-400 cursor-not-allowed"
              />
            </div>

            {dataSource.type !== "csv" && (
              <>
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-sm font-medium">Tables</label>
                    <button
                      type="button"
                      onClick={() => setShowTableSelection(!showTableSelection)}
                      className="text-sm text-green-400 hover:text-green-300"
                    >
                      {showTableSelection ? "Hide" : "Manage Tables"}
                    </button>
                  </div>
                  {fetchingTables ? (
                    <p className="text-sm text-zinc-400">Loading tables...</p>
                  ) : (
                    <p className="text-sm text-zinc-400">
                      {selectedTables.length} of {availableTables.length} tables selected
                    </p>
                  )}
                </div>

                {showTableSelection && (
                  <div className="border border-zinc-700 rounded-lg p-4 bg-zinc-800/50">
                    <div className="flex items-center justify-between mb-4">
                      <h4 className="font-semibold">
                        Select Tables ({selectedTables.length} of {availableTables.length})
                      </h4>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={selectAllTables}
                          className="text-xs text-green-400 hover:text-green-300"
                        >
                          Select All
                        </button>
                        <span className="text-zinc-600">|</span>
                        <button
                          type="button"
                          onClick={deselectAllTables}
                          className="text-xs text-green-400 hover:text-green-300"
                        >
                          Deselect All
                        </button>
                      </div>
                    </div>
                    <div className="max-h-64 overflow-y-auto space-y-2 mb-4">
                      {availableTables.length === 0 ? (
                        <p className="text-zinc-400 text-sm">No tables found</p>
                      ) : (
                        availableTables.map((table) => (
                          <div
                            key={table}
                            className="flex items-center gap-3 p-2 hover:bg-zinc-700/50 rounded"
                          >
                            <input
                              type="checkbox"
                              checked={selectedTables.includes(table)}
                              onChange={() => toggleTable(table)}
                              className="w-4 h-4 text-green-600 bg-zinc-700 border-zinc-600 rounded focus:ring-green-500"
                            />
                            <span className="text-sm flex-1">{table}</span>
                            <button
                              type="button"
                              onClick={() => {
                                if (selectedTables.includes(table)) {
                                  setPrimaryTable(table === primaryTable ? null : table);
                                }
                              }}
                              className={`text-xs px-2 py-1 rounded ${
                                primaryTable === table
                                  ? "bg-green-600 text-white"
                                  : "bg-zinc-700 text-zinc-300 hover:bg-zinc-600"
                              }`}
                              disabled={!selectedTables.includes(table)}
                            >
                              {primaryTable === table ? "Primary" : "Set Primary"}
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                    {primaryTable && (
                      <div className="mt-2 p-2 bg-green-900/20 border border-green-800 rounded text-sm text-green-300">
                        Primary Table: <strong>{primaryTable}</strong>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            <div className="flex gap-3">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 bg-zinc-700 hover:bg-zinc-600 text-white px-6 py-3 rounded-md font-medium transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading || (dataSource.type !== "csv" && selectedTables.length === 0)}
                className="flex-1 bg-green-600 hover:bg-green-500 text-white px-6 py-3 rounded-md font-medium disabled:opacity-50"
              >
                {loading ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

function BlackbaudForm({ onBack, onSuccess }: { onBack: () => void; onSuccess: () => void }) {
  const [formData, setFormData] = useState({
    name: "",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { data: session } = useSession();

  useEffect(() => {
    // Check if we're returning from OAuth callback
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get("code");
    const provider = urlParams.get("provider");
    
    if (code && provider === "blackbaud") {
      // Handle OAuth callback
      handleOAuthCallback(code);
    }
  }, []);

  async function handleOAuthCallback(code: string) {
    try {
      setLoading(true);
      setError("");

      // Exchange code for tokens and create data source
      // Note: In a real implementation, you'd need to handle the OAuth callback properly
      // This is a simplified version - you may need to adjust based on your OAuth flow
      
      // For now, we'll redirect to a callback handler
      const response = await fetch("/api/data-sources/connect-blackbaud", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formData.name || "Blackbaud Connection",
          code,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Failed to connect");
      }

      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to connect to Blackbaud");
    } finally {
      setLoading(false);
    }
  }

  async function handleConnect() {
    if (!formData.name.trim()) {
      setError("Please enter a name for this connection");
      return;
    }

    try {
      setLoading(true);
      setError("");

      // Initiate OAuth flow by redirecting to NextAuth signin
      // Store the name in sessionStorage to retrieve after OAuth
      sessionStorage.setItem("blackbaud_connection_name", formData.name);
      
      // Redirect to NextAuth signin with Blackbaud provider
      await signIn("blackbaud", {
        callbackUrl: `${window.location.origin}/data-sources?provider=blackbaud`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to initiate connection");
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <button onClick={onBack} className="text-zinc-400 hover:text-white">
        ← Back
      </button>
      <form onSubmit={(e) => { e.preventDefault(); handleConnect(); }} className="space-y-4">
        <h3 className="text-xl font-bold">Connect to Blackbaud SKY API</h3>
        {error && (
          <div className="bg-red-900/20 border border-red-800 rounded p-3 text-red-400 text-sm">
            {error}
          </div>
        )}
        <div>
          <label className="block text-sm font-medium mb-2">Connection Name</label>
          <input
            type="text"
            required
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            placeholder="e.g., Raiser's Edge Production"
            className="w-full bg-zinc-800 border border-zinc-700 rounded-md px-4 py-2 text-white"
          />
        </div>
        <div className="bg-zinc-800/50 border border-zinc-700 rounded p-4 text-sm text-zinc-300">
          <p className="mb-2">You will be redirected to Blackbaud to authorize this application.</p>
          <p className="text-zinc-400 text-xs">
            Make sure you have registered this application in the Blackbaud Developer Portal and configured the OAuth credentials.
          </p>
        </div>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={onBack}
            className="flex-1 bg-zinc-700 hover:bg-zinc-600 text-white px-6 py-3 rounded-md font-medium transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading}
            className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-800 disabled:cursor-not-allowed text-white px-6 py-3 rounded-md font-medium transition-colors"
          >
            {loading ? "Connecting..." : "Connect to Blackbaud"}
          </button>
        </div>
      </form>
    </div>
  );
}
