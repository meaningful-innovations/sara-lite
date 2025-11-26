"use client";

import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useParams } from "next/navigation";
import Sidebar from "../../../Components/Sidebar";
import toast from "react-hot-toast";
import { Bar, Pie } from "react-chartjs-2";
import * as XLSX from 'xlsx';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
} from "chart.js";
import { getBarChartOptions, getPieChartOptions, chartColors } from "../../../lib/chartConfig";

// Register Chart.js components
ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend
);

interface SaraAgent {
  id: string;
  name: string;
  description: string | null;
  enabled: boolean;
  frequency: string;
  outputType: string;
  queryText: string | null;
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

interface WorksheetData {
  timestamp: string;
  rows: any[];
  outputType: string;
}

export default function AgentWorksheetPage() {
  const { status } = useSession();
  const router = useRouter();
  const params = useParams();
  const agentId = params.id as string;

  const [agent, setAgent] = useState<SaraAgent | null>(null);
  const [runs, setRuns] = useState<SaraAgentRun[]>([]);
  const [worksheetData, setWorksheetData] = useState<WorksheetData[]>([]);
  const [allColumns, setAllColumns] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"stacked" | "tabs">("stacked");
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [expandedRuns, setExpandedRuns] = useState<Set<number>>(new Set());
  const [showAnalysis, setShowAnalysis] = useState(false);
  const [analysis, setAnalysis] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(true);
  const [chatMessages, setChatMessages] = useState<Array<{ role: "user" | "assistant"; content: string }>>([]);
  const [userInput, setUserInput] = useState("");
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/auth/signin");
      return;
    }

    if (status === "authenticated" && agentId) {
      fetchAgentAndRuns();
    }
  }, [status, router, agentId]);

  useEffect(() => {
    if (autoRefresh) {
      const interval = setInterval(() => {
        fetchAgentAndRuns();
      }, 30000); // Refresh every 30 seconds
      return () => clearInterval(interval);
    }
  }, [autoRefresh]);

  async function fetchAgentAndRuns() {
    try {
      setIsLoading(true);
      
      // Fetch agent details
      const agentResponse = await fetch("/api/sara-agents");
      if (!agentResponse.ok) throw new Error("Failed to fetch agent");
      const agentData = await agentResponse.json();
      const foundAgent = agentData.agents.find((a: SaraAgent) => a.id === agentId);
      
      if (!foundAgent) {
        router.push("/sara-agents/reports");
        return;
      }
      setAgent(foundAgent);

      // Fetch runs
      const runsResponse = await fetch(`/api/sara-agents/${agentId}/runs`);
      if (!runsResponse.ok) throw new Error("Failed to fetch runs");
      const runsData = await runsResponse.json();
      const fetchedRuns = runsData.runs || [];
      setRuns(fetchedRuns);

      // Process worksheet data
      processWorksheetData(fetchedRuns);
    } catch (error) {
      console.error("Failed to fetch data:", error);
      toast.error("Failed to load worksheet");
    } finally {
      setIsLoading(false);
    }
  }

  function processWorksheetData(runs: SaraAgentRun[]) {
    const columnsSet = new Set<string>();
    const processedData: WorksheetData[] = [];

    // Process each run (newest first)
    runs.forEach((run) => {
      if (run.status === "success") {
        try {
          const data = JSON.parse(run.resultData);
          if (Array.isArray(data) && data.length > 0) {
            // Collect all unique columns
            data.forEach((row) => {
              Object.keys(row).forEach((col) => columnsSet.add(col));
            });

            processedData.push({
              timestamp: run.ranAt,
              rows: data,
              outputType: run.outputType || 'TABLE', // Default to TABLE if not specified
            });
          }
        } catch (error) {
          console.error("Error parsing run data:", error);
        }
      }
    });

    setAllColumns(Array.from(columnsSet));
    setWorksheetData(processedData);
  }

  function formatTimestamp(dateString: string) {
    const date = new Date(dateString);
    return date.toLocaleString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  }

  function toggleExpanded(index: number) {
    setExpandedRuns((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(index)) {
        newSet.delete(index);
      } else {
        newSet.add(index);
      }
      return newSet;
    });
  }

  function isExpanded(index: number): boolean {
    return expandedRuns.has(index);
  }

  function getVisibleRows(rows: any[], index: number): any[] {
    const PREVIEW_ROWS = 10;
    if (isExpanded(index) || rows.length <= PREVIEW_ROWS) {
      return rows;
    }
    return rows.slice(0, PREVIEW_ROWS);
  }

  function prepareChartData(rows: any[], outputType: string) {
    if (!rows || rows.length === 0) return null;

    // Identify label column and value columns
    const firstRow = rows[0];
    const columns = Object.keys(firstRow);
    
    // Helper function to check if a value is numeric (handles both numbers and numeric strings)
    const isNumericValue = (val: any): boolean => {
      if (typeof val === 'number') return !isNaN(val);
      if (typeof val === 'string') {
        const num = parseFloat(val);
        return !isNaN(num) && val.trim() !== '';
      }
      return false;
    };

    // Find columns that contain numeric data
    const valueColumns = columns.filter(col => {
      const value = firstRow[col];
      return isNumericValue(value);
    });

    // Find a suitable label column (first non-numeric column, or first column)
    const labelColumn = columns.find(col => !isNumericValue(firstRow[col])) || columns[0];

    if (valueColumns.length === 0) {
      // No numeric data, can't render chart
      return null;
    }

    // Helper to safely convert to number
    const toNumber = (val: any): number => {
      if (typeof val === 'number') return val;
      if (typeof val === 'string') {
        const num = parseFloat(val);
        return isNaN(num) ? 0 : num;
      }
      return 0;
    };

    const labels = rows.map(row => String(row[labelColumn] || ''));

    if (outputType === 'PIE_CHART') {
      // For pie chart, use first value column only
      const valueColumn = valueColumns[0];
      const data = rows.map(row => toNumber(row[valueColumn]));

      return {
        labels,
        datasets: [{
          label: valueColumn,
          data,
          backgroundColor: chartColors.primary,
          borderColor: '#ffffff',
          borderWidth: 2,
        }],
      };
    } else {
      // For bar chart, can show multiple value columns as different bars
      const datasets = valueColumns.map((col, index) => ({
        label: col,
        data: rows.map(row => toNumber(row[col])),
        backgroundColor: chartColors.primary[index % chartColors.primary.length],
        borderColor: chartColors.primary[index % chartColors.primary.length].replace('0.8', '1'),
        borderWidth: 1,
      }));

      return {
        labels,
        datasets,
      };
    }
  }

  function renderVisualization(worksheet: WorksheetData, index: number, outputType: string) {
    const rows = worksheet.rows;
    
    if (outputType === 'TABLE') {
      // Render table (existing logic)
      return renderTable(rows, index);
    } else if (outputType === 'BAR_CHART' || outputType === 'PIE_CHART') {
      const chartData = prepareChartData(rows, outputType);
      
      if (!chartData) {
        // Fallback to table if chart data can't be prepared
        return (
          <div className="p-6">
            <p className="text-sm text-muted-foreground mb-4">
              Unable to render {outputType.toLowerCase().replace('_', ' ')} - no numeric data found. Showing table instead:
            </p>
            {renderTable(rows, index)}
          </div>
        );
      }

      return (
        <div className="p-6">
          <div className="h-[400px] mb-4">
            {outputType === 'BAR_CHART' ? (
              <Bar data={chartData} options={getBarChartOptions()} />
            ) : (
              <Pie data={chartData} options={getPieChartOptions()} />
            )}
          </div>
          
          {/* Add a collapsible table view for data details */}
          <div className="mt-6">
            <button
              onClick={() => toggleExpanded(index)}
              className="text-sm text-primary hover:underline font-medium flex items-center gap-2 mb-3"
            >
              {isExpanded(index) ? (
                <>
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <polyline points="18 15 12 9 6 15"></polyline>
                  </svg>
                  Hide Data Table
                </>
              ) : (
                <>
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <polyline points="6 9 12 15 18 9"></polyline>
                  </svg>
                  Show Data Table ({rows.length} rows)
                </>
              )}
            </button>
            
            {isExpanded(index) && renderTable(rows, index, true)}
          </div>
        </div>
      );
    }

    // Fallback
    return renderTable(rows, index);
  }

  function renderTable(rows: any[], index: number, showAll: boolean = false) {
    const visibleRows = showAll ? rows : getVisibleRows(rows, index);
    
    return (
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="bg-muted">
            <tr>
              <th className="text-left p-3 font-medium text-xs uppercase tracking-wider text-muted-foreground border-r border-border">
                #
              </th>
              {allColumns.map((col) => (
                <th
                  key={col}
                  className="text-left p-3 font-medium text-xs uppercase tracking-wider text-muted-foreground border-r border-border last:border-r-0"
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row, rowIndex) => (
              <tr
                key={rowIndex}
                className="border-t border-border hover:bg-accent/30 transition-colors"
              >
                <td className="p-3 text-sm text-muted-foreground font-mono border-r border-border">
                  {rowIndex + 1}
                </td>
                {allColumns.map((col) => (
                  <td
                    key={col}
                    className="p-3 text-sm border-r border-border last:border-r-0"
                  >
                    {row[col] !== undefined && row[col] !== null
                      ? String(row[col])
                      : "-"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        
        {/* Show More/Less Button for table view */}
        {!showAll && rows.length > 10 && (
          <div className="border-t border-border bg-muted/50 px-6 py-3">
            <button
              onClick={() => toggleExpanded(index)}
              className="text-sm text-primary hover:underline font-medium flex items-center gap-2"
            >
              {isExpanded(index) ? (
                <>
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <polyline points="18 15 12 9 6 15"></polyline>
                  </svg>
                  Show Less
                </>
              ) : (
                <>
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <polyline points="6 9 12 15 18 9"></polyline>
                  </svg>
                  Show More ({rows.length - 10} more rows)
                </>
              )}
            </button>
          </div>
        )}
      </div>
    );
  }

  async function analyzeReport() {
    if (!agent) return;

    try {
      setIsAnalyzing(true);
      setShowAnalysis(true);
      setAnalysis(null);

      const response = await fetch("/api/sara-agents/analyze-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId: agent.id,
          maxRuns: 10, // Analyze last 10 runs
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Analysis failed");
      }

      if (!response.body) {
        throw new Error("No response stream available");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      
      let buffer = "";
      let streamingAnalysis = "";

      // Initialize chat with empty assistant message
      setChatMessages([
        {
          role: "assistant",
          content: "",
        },
      ]);

      // Read the stream
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));
              
              switch (data.type) {
                case "metadata":
                  // Metadata received, can be used for UI updates if needed
                  break;

                case "chunk":
                  streamingAnalysis += data.content;
                  setAnalysis(streamingAnalysis);
                  // Update chat message
                  setChatMessages([
                    {
                      role: "assistant",
                      content: streamingAnalysis,
                    },
                  ]);
                  break;

                case "done":
                  // Streaming complete
                  break;

                case "error":
                  throw new Error(data.error || "Streaming error occurred");
              }
            } catch (parseError) {
              console.error("Error parsing stream data:", parseError);
            }
          }
        }
      }
      
      toast.success("Analysis complete!");
    } catch (error) {
      console.error("Analysis error:", error);
      toast.error(error instanceof Error ? error.message : "Failed to analyze report");
      setShowAnalysis(false);
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function sendMessage() {
    if (!agent || !userInput.trim() || isSending) return;

    const message = userInput.trim();
    setUserInput("");
    setIsSending(true);

    // Add user message to chat
    const newUserMessage = { role: "user" as const, content: message };
    setChatMessages((prev) => [...prev, newUserMessage]);

    // Add empty assistant message for streaming
    setChatMessages((prev) => [
      ...prev,
      { role: "assistant", content: "" },
    ]);

    try {
      const response = await fetch("/api/sara-agents/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId: agent.id,
          message,
          conversationHistory: chatMessages.slice(0, -1), // Exclude the empty assistant message
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to send message");
      }

      if (!response.body) {
        throw new Error("No response stream available");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      
      let buffer = "";
      let streamingResponse = "";

      // Helper to update the last assistant message
      const updateLastAssistantMessage = (content: string) => {
        setChatMessages((prev) => {
          const updated = [...prev];
          // Find the last assistant message and update it
          for (let i = updated.length - 1; i >= 0; i--) {
            if (updated[i].role === "assistant") {
              updated[i] = { ...updated[i], content };
              break;
            }
          }
          return updated;
        });
      };

      // Read the stream
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));
              
              switch (data.type) {
                case "chunk":
                  streamingResponse += data.content;
                  updateLastAssistantMessage(streamingResponse);
                  break;

                case "done":
                  // Streaming complete
                  break;

                case "error":
                  throw new Error(data.error || "Streaming error occurred");
              }
            } catch (parseError) {
              console.error("Error parsing stream data:", parseError);
            }
          }
        }
      }
    } catch (error) {
      console.error("Chat error:", error);
      toast.error(error instanceof Error ? error.message : "Failed to send message");
      
      // Remove both user and empty assistant messages if failed
      setChatMessages((prev) => prev.slice(0, -2));
    } finally {
      setIsSending(false);
    }
  }

  function handleKeyPress(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }

  function renderMarkdown(text: string) {
    // Simple markdown rendering for bold, headers, and lists
    return text
      .split("\n")
      .map((line, i) => {
        // Headers
        if (line.startsWith("### ")) {
          return (
            <h3 key={i} className="text-lg font-semibold mt-4 mb-2">
              {line.replace("### ", "")}
            </h3>
          );
        }
        if (line.startsWith("## ")) {
          return (
            <h2 key={i} className="text-xl font-bold mt-6 mb-3">
              {line.replace("## ", "")}
            </h2>
          );
        }
        if (line.startsWith("# ")) {
          return (
            <h1 key={i} className="text-2xl font-bold mt-6 mb-4">
              {line.replace("# ", "")}
            </h1>
          );
        }
        // Bold text
        if (line.includes("**")) {
          const parts = line.split("**");
          return (
            <p key={i} className="mb-2">
              {parts.map((part, j) =>
                j % 2 === 1 ? <strong key={j}>{part}</strong> : part
              )}
            </p>
          );
        }
        // List items
        if (line.trim().startsWith("- ")) {
          return (
            <li key={i} className="ml-4 mb-1">
              {line.replace(/^-\s+/, "")}
            </li>
          );
        }
        // Regular paragraphs
        if (line.trim().length > 0) {
          return (
            <p key={i} className="mb-2">
              {line}
            </p>
          );
        }
        return <br key={i} />;
      });
  }

  function exportToCSV() {
    if (worksheetData.length === 0) {
      toast.error("No data to export");
      return;
    }

    let csv = "";
    
    // Create CSV with timestamp headers
    worksheetData.forEach((worksheet, index) => {
      // Add timestamp header
      csv += `\n"Run ${index + 1}: ${formatTimestamp(worksheet.timestamp)}"\n`;
      
      // Add column headers
      csv += allColumns.map((col) => `"${col}"`).join(",") + "\n";
      
      // Add data rows
      worksheet.rows.forEach((row) => {
        const values = allColumns.map((col) => {
          const value = row[col] !== undefined ? row[col] : "";
          return `"${String(value).replace(/"/g, '""')}"`;
        });
        csv += values.join(",") + "\n";
      });
      
      csv += "\n";
    });

    // Download CSV
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", `${agent?.name || "report"}_worksheet_${Date.now()}.csv`);
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    toast.success("Worksheet exported to CSV");
  }

  function exportRunToExcel(worksheet: WorksheetData, runNumber: number) {
    if (!worksheet.rows || worksheet.rows.length === 0) {
      toast.error("No data to export");
      return;
    }

    try {
      // Get all columns from the data
      const columns = new Set<string>();
      worksheet.rows.forEach((row) => {
        Object.keys(row).forEach((col) => columns.add(col));
      });
      const columnArray = Array.from(columns);

      // Create worksheet data
      const wsData: any[][] = [];
      
      // Add header row
      wsData.push(columnArray);
      
      // Add data rows
      worksheet.rows.forEach((row) => {
        const rowData = columnArray.map((col) => {
          const value = row[col];
          // Convert to number if it's a numeric string
          if (typeof value === 'string' && !isNaN(Number(value)) && value.trim() !== '') {
            return Number(value);
          }
          return value !== null && value !== undefined ? value : '';
        });
        wsData.push(rowData);
      });

      // Create workbook
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet(wsData);

      // Set column widths
      const colWidths = columnArray.map((col) => ({
        wch: Math.max(col.length, 15),
      }));
      ws['!cols'] = colWidths;

      // Add worksheet to workbook
      XLSX.utils.book_append_sheet(wb, ws, `Run ${runNumber}`);

      // Generate filename with timestamp
      const timestamp = formatTimestamp(worksheet.timestamp).replace(/[^\w\s]/gi, '_');
      const filename = `${agent?.name || "report"}_Run${runNumber}_${timestamp}.xlsx`;

      // Download file
      XLSX.writeFile(wb, filename);
      
      toast.success("Run exported to Excel");
    } catch (error) {
      console.error("Export error:", error);
      toast.error("Failed to export to Excel");
    }
  }

  if (status === "loading" || isLoading || !agent) {
    return (
      <div className="flex h-[calc(100vh-65px)] bg-background text-foreground">
        <Sidebar />
        <main className="flex-1 overflow-y-auto p-8">
          <div className="max-w-7xl mx-auto">
            <p className="text-muted-foreground">Loading worksheet...</p>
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
          {/* Header */}
          <div className="mb-6">
            <button
              onClick={() => router.push("/sara-agents/reports")}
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
              Back to Reports
            </button>

            <div className="bg-card border border-border rounded-lg p-6 mb-6">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <h1 className="text-3xl font-bold">{agent.name}</h1>
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-medium ${
                        agent.enabled
                          ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
                          : "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300"
                      }`}
                    >
                      {agent.enabled ? "Active" : "Inactive"}
                    </span>
                  </div>
                  {agent.description && (
                    <p className="text-muted-foreground mb-4">{agent.description}</p>
                  )}
                  <div className="flex items-center gap-6 text-sm">
                    <div>
                      <span className="text-muted-foreground">Total Runs: </span>
                      <span className="font-medium">{worksheetData.length}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Frequency: </span>
                      <span className="font-medium capitalize">{agent.frequency}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Total Rows: </span>
                      <span className="font-medium">
                        {worksheetData.reduce((sum, ws) => sum + ws.rows.length, 0)}
                      </span>
                    </div>
                  </div>
                </div>
                
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setAutoRefresh(!autoRefresh)}
                    className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                      autoRefresh
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted hover:bg-accent"
                    }`}
                    title={autoRefresh ? "Auto-refresh enabled" : "Enable auto-refresh"}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      className={autoRefresh ? "animate-spin" : ""}
                    >
                      <polyline points="23 4 23 10 17 10"></polyline>
                      <polyline points="1 20 1 14 7 14"></polyline>
                      <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
                    </svg>
                  </button>
                  <button
                    onClick={exportToCSV}
                    className="px-4 py-2 bg-primary hover:bg-primary/90 text-primary-foreground rounded-md text-sm font-medium transition-colors flex items-center gap-2"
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
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                      <polyline points="7 10 12 15 17 10"></polyline>
                      <line x1="12" y1="15" x2="12" y2="3"></line>
                    </svg>
                    Export CSV
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Main Content - Flex Container */}
          <div className="flex gap-6">
            {/* Left Side - Report Runs */}
            <div className={`transition-all duration-300 ${isChatOpen ? 'flex-1' : 'w-full'}`}>
              {/* View Mode Toggle */}
          <div className="flex items-center gap-2 mb-4">
            <span className="text-sm text-muted-foreground">View:</span>
            <button
              onClick={() => setViewMode("stacked")}
              className={`px-3 py-1 rounded-md text-sm font-medium transition-colors ${
                viewMode === "stacked"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted hover:bg-accent"
              }`}
            >
              Stacked
            </button>
            <button
              onClick={() => setViewMode("tabs")}
              className={`px-3 py-1 rounded-md text-sm font-medium transition-colors ${
                viewMode === "tabs"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted hover:bg-accent"
              }`}
            >
              Tabs
            </button>
          </div>

          {/* Worksheet Data */}
          {worksheetData.length === 0 ? (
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
                </svg>
              </div>
              <h3 className="text-xl font-semibold mb-2">No Data Yet</h3>
              <p className="text-muted-foreground mb-6">
                This agent hasn't run successfully yet. Run it to populate this worksheet.
              </p>
              <button
                onClick={() => router.push("/sara-agents")}
                className="bg-primary hover:bg-primary/90 text-primary-foreground px-6 py-3 rounded-md font-medium transition-colors"
              >
                Go to Agent
              </button>
            </div>
          ) : viewMode === "stacked" ? (
            <div className="space-y-8">
              {worksheetData.map((worksheet, index) => (
                <div key={index} className="bg-card border border-border rounded-lg overflow-hidden">
                  {/* Timestamp Header */}
                  <div className="bg-primary/10 border-b border-border px-6 py-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="font-semibold text-lg">
                          Run #{worksheetData.length - index}
                        </h3>
                        <p className="text-sm text-muted-foreground">
                          {formatTimestamp(worksheet.timestamp)}
                        </p>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="text-sm">
                          <span className="text-muted-foreground">Rows: </span>
                          <span className="font-medium">{worksheet.rows.length}</span>
                        </div>
                        <button
                          onClick={() => exportRunToExcel(worksheet, worksheetData.length - index)}
                          className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium bg-green-600 hover:bg-green-700 text-white rounded-md transition-colors"
                          title="Export this run to Excel"
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="14"
                            height="14"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                            <polyline points="17 8 12 3 7 8"></polyline>
                            <line x1="12" y1="3" x2="12" y2="15"></line>
                          </svg>
                          Export Excel
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Data Visualization */}
                  {renderVisualization(worksheet, index, worksheet.outputType)}
                </div>
              ))}
            </div>
          ) : (
            // Tabs view
            <div className="bg-card border border-border rounded-lg overflow-hidden">
              <div className="flex overflow-x-auto border-b border-border bg-muted/50">
                {worksheetData.map((worksheet, index) => (
                  <button
                    key={index}
                    onClick={() => {
                      document.getElementById(`worksheet-${index}`)?.scrollIntoView({
                        behavior: "smooth",
                        block: "start",
                      });
                    }}
                    className="px-4 py-3 text-sm font-medium whitespace-nowrap hover:bg-accent transition-colors border-r border-border"
                  >
                    Run #{worksheetData.length - index}
                    <span className="text-xs text-muted-foreground ml-2">
                      ({worksheet.rows.length})
                    </span>
                  </button>
                ))}
              </div>
              
              <div className="p-6">
                {worksheetData.map((worksheet, index) => (
                  <div key={index} id={`worksheet-${index}`} className="mb-8 last:mb-0">
                    <div className="mb-4 flex items-center justify-between">
                      <div>
                        <h3 className="font-semibold text-lg">
                          Run #{worksheetData.length - index}
                        </h3>
                        <p className="text-sm text-muted-foreground">
                          {formatTimestamp(worksheet.timestamp)} · {worksheet.rows.length} rows
                        </p>
                      </div>
                      <button
                        onClick={() => exportRunToExcel(worksheet, worksheetData.length - index)}
                        className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium bg-green-600 hover:bg-green-700 text-white rounded-md transition-colors"
                        title="Export this run to Excel"
                      >
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                          <polyline points="17 8 12 3 7 8"></polyline>
                          <line x1="12" y1="3" x2="12" y2="15"></line>
                        </svg>
                        Export Excel
                      </button>
                    </div>
                    
                    <div className="border border-border rounded-lg overflow-hidden">
                      {renderVisualization(worksheet, index, worksheet.outputType)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
            </div>

            {/* Right Side - SARA Chatbot */}
            <div className={`transition-all duration-300 ${isChatOpen ? 'w-96' : 'w-0 overflow-hidden'}`}>
              {isChatOpen && (
                <div className="bg-card border border-border rounded-lg h-[calc(100vh-280px)] flex flex-col sticky top-6">
                  {/* Chat Header */}
                  <div className="flex items-center justify-between p-4 border-b border-border bg-gradient-to-r from-primary/10 to-primary/5">
                    <div className="flex items-center gap-3">
                      <div className="bg-primary/20 p-2 rounded-lg">
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          width="20"
                          height="20"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          className="text-primary"
                        >
                          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                          <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
                          <line x1="12" y1="22.08" x2="12" y2="12"></line>
                        </svg>
                      </div>
                      <div>
                        <h3 className="font-semibold text-sm">SARA Assistant</h3>
                        <p className="text-xs text-muted-foreground">AI-Powered Analysis</p>
                      </div>
                    </div>
                    <button
                      onClick={() => setIsChatOpen(false)}
                      className="text-muted-foreground hover:text-foreground p-1 rounded hover:bg-accent"
                      title="Close SARA"
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="20"
                        height="20"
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

                  {/* Chat Messages Area */}
                  <div className="flex-1 overflow-y-auto p-4 space-y-4">
                    {/* Welcome Message */}
                    {chatMessages.length === 0 && !isAnalyzing && (
                      <div className="flex gap-3">
                        <div className="bg-primary/20 p-2 rounded-full h-8 w-8 flex-shrink-0">
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            className="text-primary"
                          >
                            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                            <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
                            <line x1="12" y1="22.08" x2="12" y2="12"></line>
                          </svg>
                        </div>
                        <div className="flex-1 bg-muted rounded-lg p-3">
                          <p className="text-sm">
                            Hi! I'm SARA, your AI assistant. I can analyze your report data to identify trends, patterns, and provide actionable insights.
                          </p>
                          <p className="text-sm mt-2 text-muted-foreground">
                            Click "Analyze Report" below to get started, or ask me a question!
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Chat Messages */}
                    {chatMessages.map((msg, index) => (
                      <div key={index} className="flex gap-3">
                        {msg.role === "assistant" ? (
                          <>
                            <div className="bg-primary/20 p-2 rounded-full h-8 w-8 flex-shrink-0">
                              <svg
                                xmlns="http://www.w3.org/2000/svg"
                                width="16"
                                height="16"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                className="text-primary"
                              >
                                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                                <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
                                <line x1="12" y1="22.08" x2="12" y2="12"></line>
                              </svg>
                            </div>
                            <div className="flex-1 bg-muted rounded-lg p-3">
                              <div className="prose prose-sm max-w-none text-sm">
                                {renderMarkdown(msg.content)}
                              </div>
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="flex-1" />
                            <div className="bg-primary text-primary-foreground rounded-lg p-3 max-w-[80%]">
                              <p className="text-sm">{msg.content}</p>
                            </div>
                            <div className="bg-primary/20 p-2 rounded-full h-8 w-8 flex-shrink-0">
                              <svg
                                xmlns="http://www.w3.org/2000/svg"
                                width="16"
                                height="16"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                className="text-primary"
                              >
                                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                                <circle cx="12" cy="7" r="4"></circle>
                              </svg>
                            </div>
                          </>
                        )}
                      </div>
                    ))}

                    {/* Analyzing State */}
                    {isAnalyzing && (
                      <div className="flex gap-3">
                        <div className="bg-primary/20 p-2 rounded-full h-8 w-8 flex-shrink-0">
                          <svg
                            className="animate-spin"
                            xmlns="http://www.w3.org/2000/svg"
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                          >
                            <path d="M21 12a9 9 0 1 1-6.219-8.56"></path>
                          </svg>
                        </div>
                        <div className="flex-1 bg-muted rounded-lg p-3">
                          <p className="text-sm text-muted-foreground">
                            Analyzing your report data...
                          </p>
                          <div className="flex gap-1 mt-2">
                            <div className="w-2 h-2 bg-primary rounded-full animate-bounce"></div>
                            <div className="w-2 h-2 bg-primary rounded-full animate-bounce" style={{animationDelay: '0.1s'}}></div>
                            <div className="w-2 h-2 bg-primary rounded-full animate-bounce" style={{animationDelay: '0.2s'}}></div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Sending State */}
                    {isSending && (
                      <div className="flex gap-3">
                        <div className="bg-primary/20 p-2 rounded-full h-8 w-8 flex-shrink-0">
                          <svg
                            className="animate-spin"
                            xmlns="http://www.w3.org/2000/svg"
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                          >
                            <path d="M21 12a9 9 0 1 1-6.219-8.56"></path>
                          </svg>
                        </div>
                        <div className="flex-1 bg-muted rounded-lg p-3">
                          <p className="text-sm text-muted-foreground">Thinking...</p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Chat Input Area */}
                  <div className="p-4 border-t border-border space-y-2">
                    {/* Quick Action Button */}
                    {chatMessages.length === 0 && (
                      <button
                        onClick={analyzeReport}
                        disabled={isAnalyzing || worksheetData.length === 0}
                        className="w-full px-4 py-2 bg-primary/10 hover:bg-primary/20 text-primary rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 text-sm border border-primary/20"
                      >
                        {isAnalyzing ? (
                          <>
                            <svg
                              className="animate-spin"
                              xmlns="http://www.w3.org/2000/svg"
                              width="16"
                              height="16"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                            >
                              <path d="M21 12a9 9 0 1 1-6.219-8.56"></path>
                            </svg>
                            Analyzing...
                          </>
                        ) : (
                          <>
                            <svg
                              xmlns="http://www.w3.org/2000/svg"
                              width="16"
                              height="16"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                            >
                              <circle cx="11" cy="11" r="8"></circle>
                              <path d="m21 21-4.35-4.35"></path>
                            </svg>
                            Analyze Report
                          </>
                        )}
                      </button>
                    )}

                    {/* Message Input */}
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={userInput}
                        onChange={(e) => setUserInput(e.target.value)}
                        onKeyPress={handleKeyPress}
                        placeholder="Ask a follow-up question..."
                        disabled={isSending || isAnalyzing}
                        className="flex-1 px-4 py-2 border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary text-sm disabled:opacity-50"
                      />
                      <button
                        onClick={sendMessage}
                        disabled={!userInput.trim() || isSending || isAnalyzing}
                        className="px-4 py-2 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        title="Send message"
                      >
                        {isSending ? (
                          <svg
                            className="animate-spin"
                            xmlns="http://www.w3.org/2000/svg"
                            width="20"
                            height="20"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                          >
                            <path d="M21 12a9 9 0 1 1-6.219-8.56"></path>
                          </svg>
                        ) : (
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="20"
                            height="20"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                          >
                            <line x1="22" y1="2" x2="11" y2="13"></line>
                            <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
                          </svg>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Toggle Button - Show when chat is closed */}
            {!isChatOpen && (
              <button
                onClick={() => setIsChatOpen(true)}
                className="fixed right-8 top-1/2 -translate-y-1/2 bg-primary hover:bg-primary/90 text-primary-foreground p-3 rounded-l-lg shadow-lg transition-all z-10"
                title="Open SARA Assistant"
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
                  <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                  <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
                  <line x1="12" y1="22.08" x2="12" y2="12"></line>
                </svg>
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

