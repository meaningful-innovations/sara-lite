"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Sidebar from "../Components/Sidebar";
import ColumnSelector from "../Components/ColumnSelector";
import { Bar, Pie } from "react-chartjs-2";
import toast from "react-hot-toast";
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
import { TableSkeleton, TextSkeleton, ChartSkeleton, CardSkeleton } from "../Components/Skeleton";
import { getBarChartOptions, getPieChartOptions, chartColors } from "../lib/chartConfig";
import * as XLSX from 'xlsx';

// Register Chart.js components
ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ArcElement
);

interface DataSource {
  id: string;
  name: string;
  type: string;
}

interface Message {
  role: string;
  content: string;
  query?: string;
  sql?: string;
  result?: string;
  outputType?: string;
}

interface Conversation {
  id: string;
  title: string;
  lastMessage: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

interface StarredQuery {
  id: string;
  query: string;
  response: string;
  sql?: string;
  createdAt: string;
}

interface NewInsightProps {
  /** When true, hide Sidebar and use full viewport height (for embed / tab use). */
  embedMode?: boolean;
}

export default function NewInsight({ embedMode = false }: NewInsightProps) {
  const { data: session, status } = useSession();
  const router = useRouter();
  
  const [isSaraCollapsed, setIsSaraCollapsed] = useState(false);
  const [isDashboardCollapsed, setIsDashboardCollapsed] = useState(true);
  const [isSchemaCollapsed, setIsSchemaCollapsed] = useState(true);
  const [activeTab, setActiveTab] = useState<"conversation" | "history" | "saved">("conversation");
  const [saraWidth, setSaraWidth] = useState(500); // Default width in pixels
  const [isResizing, setIsResizing] = useState(false);

  // Helper functions to ensure at least one section is always expanded
  const handleSaraCollapse = (collapse: boolean) => {
    if (collapse && isDashboardCollapsed && isSchemaCollapsed) {
      // Can't collapse if others are already collapsed, expand dashboard instead
      setIsDashboardCollapsed(false);
      return;
    }
    setIsSaraCollapsed(collapse);
    // Stop resizing if SARA is collapsed
    if (collapse) {
      setIsResizing(false);
    }
  };

  const handleDashboardCollapse = (collapse: boolean) => {
    if (collapse && isSaraCollapsed && isSchemaCollapsed) {
      // Can't collapse if others are already collapsed, expand schema instead
      setIsSchemaCollapsed(false);
      return;
    }
    setIsDashboardCollapsed(collapse);
    // Stop resizing if dashboard is collapsed
    if (collapse) {
      setIsResizing(false);
    }
  };

  const handleSchemaCollapse = (collapse: boolean) => {
    if (collapse && isSaraCollapsed && isDashboardCollapsed) {
      // Can't collapse if others are already collapsed, expand SARA instead
      setIsSaraCollapsed(false);
      return;
    }
    setIsSchemaCollapsed(collapse);
  };
  
  // Data sources
  const [dataSources, setDataSources] = useState<DataSource[]>([]);
  const [selectedDataSource, setSelectedDataSource] = useState<string>("");
  
  // Schema state
  interface SchemaTable {
    tableName: string;
    columns: Array<{ name: string; type: string; nullable: boolean }>;
  }
  const [schema, setSchema] = useState<SchemaTable[]>([]);
  const [schemaLoading, setSchemaLoading] = useState(false);
  const [expandedTables, setExpandedTables] = useState<Set<string>>(new Set());
  
  // Query state
  const [query, setQuery] = useState("");
  const [outputType, setOutputType] = useState<"natural_language" | "table" | "bar_chart" | "pie_chart">("natural_language");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [columnSearchQuery, setColumnSearchQuery] = useState("");
  const [selectedTableFilter, setSelectedTableFilter] = useState<string>("all");
  const [columnMode, setColumnMode] = useState<"auto" | "all">("auto");
  const [columnStatus, setColumnStatus] = useState<"active" | "available">("active");
  const [isColumnBrowserCollapsed, setIsColumnBrowserCollapsed] = useState(true);
  const queryInputRef = useRef<HTMLInputElement>(null);

  const getOutputTypeLabel = (type: typeof outputType): string => {
    const labels: Record<typeof outputType, string> = {
      natural_language: "Text",
      table: "Table",
      bar_chart: "Bar Chart",
      pie_chart: "Pie Chart",
    };
    return labels[type];
  };
  
  // Conversation state
  const [currentConversationId, setCurrentConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  
  // History & starred queries
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [starredQueries, setStarredQueries] = useState<StarredQuery[]>([]);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  
  // Track visualization type for each message (for toggling)
  const [messageVisualizationTypes, setMessageVisualizationTypes] = useState<Record<number, "table" | "bar_chart" | "pie_chart">>({});
  
  // Dashboard state
  const [dashboardTab, setDashboardTab] = useState<"create" | "saved">("create");
  const [editingDashboardId, setEditingDashboardId] = useState<string | null>(null);
  const [savedDashboards, setSavedDashboards] = useState<Array<{
    id: string;
    title: string;
    description: string | null;
    createdAt: string;
    updatedAt: string;
    widgets: Array<{ id: string; title: string; visualizationType: string }>;
  }>>([]);
  const [dashboardTitle, setDashboardTitle] = useState("");
  const [dashboardWidgets, setDashboardWidgets] = useState<Array<{
    id: string;
    messageIndex: number;
    query: string;
    sql?: string;
    result: string;
    outputType: "table" | "bar_chart" | "pie_chart";
    visualizationType: "table" | "bar_chart" | "pie_chart";
    colSpan: number;
    rowSpan: number;
    header: string;
    notes: string;
    visibleColumns?: string[]; // Track which columns are visible
    columnOrder?: string[]; // Track column order
    sortState?: { column: string | null; direction: "asc" | "desc" }; // Track sort state
  }>>([]);
  
  // Track visible columns per message
  const [messageVisibleColumns, setMessageVisibleColumns] = useState<Record<number, string[]>>({});
  // Track column order per message
  const [messageColumnOrder, setMessageColumnOrder] = useState<Record<number, string[]>>({});
  // Track sort state per message
  const [messageSortState, setMessageSortState] = useState<Record<number, { column: string | null; direction: "asc" | "desc" }>>({});
  const [isDragOver, setIsDragOver] = useState(false);
  const [resizingWidget, setResizingWidget] = useState<string | null>(null);
  const [showWidgetMenu, setShowWidgetMenu] = useState<string | null>(null);
  const [isSavingDashboard, setIsSavingDashboard] = useState(false);
  const [isDeletingDashboard, setIsDeletingDashboard] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareUrl, setShareUrl] = useState<string>("");
  const [isGeneratingShare, setIsGeneratingShare] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/auth/signin");
    }
  }, [status, router]);

  // Close widget menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (showWidgetMenu && !(e.target as HTMLElement).closest('.widget-menu-container')) {
        setShowWidgetMenu(null);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [showWidgetMenu]);

  // Scroll to bottom when messages change
  useEffect(() => {
    if (messagesContainerRef.current && messages.length > 0) {
      setTimeout(() => {
        if (messagesContainerRef.current) {
          messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
        }
      }, 100);
    }
  }, [messages]);

  useEffect(() => {
    if (status === "authenticated") {
      fetchDataSources();
      fetchConversations();
      fetchStarredQueries();
      fetchSavedDashboards();
    }
  }, [status]);

  // Fetch schema when data source changes
  useEffect(() => {
    if (selectedDataSource && status === "authenticated") {
      setSelectedTableFilter("all"); // Reset table filter when data source changes
      setColumnSearchQuery(""); // Reset search query
      fetchSchema(selectedDataSource);
    } else {
      setSchema([]);
    }
  }, [selectedDataSource, status]);

  // Resize handlers for SARA section
  useEffect(() => {
    if (!isResizing) {
      // Remove cursor style when not resizing
      document.body.style.cursor = '';
      return;
    }

    // Add resize cursor to body
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const handleMouseMove = (e: MouseEvent) => {
      const newWidth = e.clientX;
      // Constrain width between 300px and 70% of viewport
      const minWidth = 300;
      const maxWidth = window.innerWidth * 0.7;
      const constrainedWidth = Math.max(minWidth, Math.min(maxWidth, newWidth));
      setSaraWidth(constrainedWidth);
    };

    const handleMouseUp = () => {
      setIsResizing(false);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [isResizing]);

  async function fetchDataSources() {
    try {
      const response = await fetch("/api/data-sources/list");
      if (response.ok) {
        const data = await response.json();
        setDataSources(data.dataSources);
        if (data.dataSources.length > 0) {
          setSelectedDataSource(data.dataSources[0].id);
        }
      }
    } catch (error) {
      console.error("Failed to fetch data sources:", error);
    }
  }

  async function fetchConversations() {
    try {
      const response = await fetch("/api/conversations/list");
      if (response.ok) {
        const data = await response.json();
        setConversations(data.conversations);
      }
    } catch (error) {
      console.error("Failed to fetch conversations:", error);
    }
  }

  async function fetchStarredQueries() {
    try {
      const response = await fetch("/api/starred-queries");
      if (response.ok) {
        const data = await response.json();
        setStarredQueries(data.starredQueries);
      }
    } catch (error) {
      console.error("Failed to fetch starred queries:", error);
    }
  }

  async function fetchSchema(dataSourceId: string) {
    setSchemaLoading(true);
    try {
      const response = await fetch(`/api/data-sources/${dataSourceId}/schema`);
      if (response.ok) {
        const data = await response.json();
        setSchema(data.schema || []);
        // Expand first table by default
        if (data.schema && data.schema.length > 0) {
          setExpandedTables(new Set([data.schema[0].tableName]));
        }
      } else {
        console.error("Failed to fetch schema");
        setSchema([]);
      }
    } catch (error) {
      console.error("Failed to fetch schema:", error);
      setSchema([]);
    } finally {
      setSchemaLoading(false);
    }
  }

  function toggleTable(tableName: string) {
    setExpandedTables(prev => {
      const newSet = new Set(prev);
      if (newSet.has(tableName)) {
        newSet.delete(tableName);
      } else {
        newSet.add(tableName);
      }
      return newSet;
    });
  }

  function expandAllTables() {
    setExpandedTables(new Set(schema.map(t => t.tableName)));
  }

  function collapseAllTables() {
    setExpandedTables(new Set());
  }

  async function fetchSavedDashboards() {
    try {
      const response = await fetch("/api/dashboards");
      if (response.ok) {
        const data = await response.json();
        setSavedDashboards(data.dashboards || []);
      }
    } catch (error) {
      console.error("Failed to fetch saved dashboards:", error);
    }
  }

  async function loadDashboardForEdit(dashboardId: string) {
    try {
      const response = await fetch(`/api/dashboards/${dashboardId}`);
      if (!response.ok) {
        throw new Error("Failed to load dashboard");
      }
      const data = await response.json();
      const dashboard = data.dashboard;

      // Set the dashboard title
      setDashboardTitle(dashboard.title || "");

      // Parse and set widgets
      const loadedWidgets = dashboard.widgets.map((widget: any) => {
        let size = { colSpan: 6, rowSpan: 4 };
        try {
          size = JSON.parse(widget.size);
        } catch {
          // Use defaults
        }

        // Parse visible columns if available
        let visibleColumns: string[] | undefined = undefined;
        if (widget.visibleColumns) {
          try {
            visibleColumns = JSON.parse(widget.visibleColumns);
          } catch (e) {
            // If parsing fails, leave as undefined to show all columns
          }
        }

        // Parse column order if available
        let columnOrder: string[] | undefined = undefined;
        if (widget.columnOrder) {
          try {
            columnOrder = JSON.parse(widget.columnOrder);
          } catch (e) {
            // If parsing fails, leave as undefined
          }
        }

        // Parse sort state if available
        let sortState: { column: string | null; direction: "asc" | "desc" } | undefined = undefined;
        if (widget.sortState) {
          try {
            sortState = JSON.parse(widget.sortState);
          } catch (e) {
            // If parsing fails, leave as undefined
          }
        }

        return {
          id: widget.id,
          messageIndex: -1, // Not from a message
          query: widget.query || "",
          sql: widget.sql,
          result: widget.result || "",
          outputType: widget.visualizationType as "table" | "bar_chart" | "pie_chart",
          visualizationType: widget.visualizationType as "table" | "bar_chart" | "pie_chart",
          colSpan: size.colSpan || 6,
          rowSpan: size.rowSpan || 4,
          header: widget.title || "",
          notes: widget.notes || "", // Load notes from database
          visibleColumns: visibleColumns, // Load visible columns from database
          columnOrder: columnOrder, // Load column order from database
          sortState: sortState, // Load sort state from database
        };
      });

      setDashboardWidgets(loadedWidgets);
      setEditingDashboardId(dashboardId);
      setDashboardTab("create"); // Switch to create tab to show the loaded dashboard
    } catch (error) {
      console.error("Failed to load dashboard:", error);
      toast.error("Failed to load dashboard");
    }
  }

  async function handleUpdateDashboard() {
    if (!editingDashboardId) return;
    if (!dashboardTitle.trim()) {
      toast.error("Please enter a dashboard title");
      return;
    }
    if (dashboardWidgets.length === 0) {
      toast.error("Please add at least one widget to the dashboard");
      return;
    }

    setIsSavingDashboard(true);
    try {
      const widgets = dashboardWidgets.map((widget, index) => {
        const widgetData: any = {
          title: widget.header || widget.query || "Untitled Widget",
          query: widget.query,
          sql: widget.sql || undefined,
          result: widget.result,
          visualizationType: widget.visualizationType,
          position: index,
          size: JSON.stringify({ colSpan: widget.colSpan, rowSpan: widget.rowSpan }),
        };
        // Always include notes field - send as string (empty if no notes)
        // JSON.stringify removes undefined, so we need to send null or empty string
        widgetData.notes = (widget.notes && widget.notes.trim()) || null;
        console.log(`[Update Dashboard] Widget ${index} notes:`, widget.notes, '->', widgetData.notes);
        
        // Include visible columns if set
        if (widget.visibleColumns && widget.visibleColumns.length > 0) {
          widgetData.visibleColumns = JSON.stringify(widget.visibleColumns);
        } else {
          widgetData.visibleColumns = null;
        }

        // Include column order if set
        if (widget.columnOrder && widget.columnOrder.length > 0) {
          widgetData.columnOrder = JSON.stringify(widget.columnOrder);
        } else {
          widgetData.columnOrder = null;
        }

        // Include sort state if set
        if (widget.sortState && widget.sortState.column) {
          widgetData.sortState = JSON.stringify(widget.sortState);
        } else {
          widgetData.sortState = null;
        }
        return widgetData;
      });

      const response = await fetch(`/api/dashboards/${editingDashboardId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: dashboardTitle,
          description: "",
          widgets,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to update dashboard");
      }

      toast.success("Dashboard updated successfully!");
      fetchSavedDashboards();
    } catch (error) {
      console.error("Failed to update dashboard:", error);
      toast.error(error instanceof Error ? error.message : "Failed to update dashboard");
    } finally {
      setIsSavingDashboard(false);
    }
  }

  async function handleDeleteDashboard() {
    if (!editingDashboardId) return;
    if (!confirm("Are you sure you want to delete this dashboard? This action cannot be undone.")) {
      return;
    }

    setIsDeletingDashboard(true);
    try {
      const response = await fetch(`/api/dashboards/${editingDashboardId}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to delete dashboard");
      }

      toast.success("Dashboard deleted successfully!");
      // Clear the editor
      setDashboardTitle("");
      setDashboardWidgets([]);
      setEditingDashboardId(null);
      fetchSavedDashboards();
    } catch (error) {
      console.error("Failed to delete dashboard:", error);
      toast.error(error instanceof Error ? error.message : "Failed to delete dashboard");
    } finally {
      setIsDeletingDashboard(false);
    }
  }

  function handleNewDashboard() {
    setDashboardTitle("");
    setDashboardWidgets([]);
    setEditingDashboardId(null);
    setDashboardTab("create");
  }

  function formatColumnNameForDisplay(columnName: string): string {
    // Convert UPPERCASE or snake_case to Title Case
    return columnName
      .split(/[_\s]+/)
      .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ');
  }

  function getColumnTypeColor(type: string): string {
    const lowerType = type.toLowerCase();
    if (lowerType.includes('int') || lowerType.includes('number') || lowerType.includes('decimal') || lowerType.includes('float')) {
      return 'bg-purple-600/20 border-purple-500/30 text-purple-300 hover:bg-purple-600/30';
    }
    if (lowerType.includes('date') || lowerType.includes('time')) {
      return 'bg-green-600/20 border-green-500/30 text-green-300 hover:bg-green-600/30';
    }
    if (lowerType.includes('bool')) {
      return 'bg-orange-600/20 border-orange-500/30 text-orange-300 hover:bg-orange-600/30';
    }
    if (lowerType.includes('text') || lowerType.includes('varchar') || lowerType.includes('char')) {
      return 'bg-blue-600/20 border-blue-500/30 text-blue-300 hover:bg-blue-600/30';
    }
    return 'bg-zinc-600/20 border-zinc-500/30 text-zinc-300 hover:bg-zinc-600/30';
  }

  function getColumnCategory(tableName: string, columnName: string): "gifts" | "constituents" | "calculated" {
    const lowerTable = tableName.toLowerCase();
    const lowerColumn = columnName.toLowerCase();
    
    // Check for calculated/aggregate fields
    if (lowerColumn.includes('total') || lowerColumn.includes('sum') || 
        lowerColumn.includes('count') || lowerColumn.includes('average') || 
        lowerColumn.includes('avg') || lowerColumn.includes('amount') && 
        (lowerColumn.includes('total') || lowerColumn.includes('sum'))) {
      return "calculated";
    }
    
    // Check for gifts/donations related
    if (lowerTable.includes('gift') || lowerTable.includes('donation') || 
        lowerTable.includes('transaction') || lowerTable.includes('payment') ||
        lowerColumn.includes('gift') || lowerColumn.includes('donation') ||
        lowerColumn.includes('appeal') || lowerColumn.includes('pledge')) {
      return "gifts";
    }
    
    // Default to constituents/donors
    return "constituents";
  }

  function getCategoryName(category: "gifts" | "constituents" | "calculated"): string {
    const names = {
      gifts: "Gifts & Donations",
      constituents: "Constituents & Donors",
      calculated: "Calculated Fields"
    };
    return names[category];
  }

  function getCategoryColor(category: "gifts" | "constituents" | "calculated"): string {
    const colors = {
      gifts: "bg-blue-500",
      constituents: "bg-green-500",
      calculated: "bg-purple-500"
    };
    return colors[category];
  }

  // Calculated fields that can be added
  const calculatedFields = [
    { name: "Average Amount", displayName: "Average Amount" },
    { name: "Count", displayName: "Count" },
    { name: "Total Amount", displayName: "Total Amount" },
    { name: "Year", displayName: "Year" }
  ];

  function insertColumnIntoQuery(columnName: string) {
    const input = queryInputRef.current;
    if (!input) return;

    const text = query;
    const includeColumnsPrefix = "Include Columns: ";
    
    // Check if "Include Columns: " already exists in the query
    const includeColumnsIndex = text.indexOf(includeColumnsPrefix);
    
    let newText: string;
    let newCursorPos: number;
    let isRemoving = false;
    
    if (includeColumnsIndex !== -1) {
      // "Include Columns: " exists, check if column already exists
      // Find the end of the columns list (look for line break or end of string)
      const afterPrefix = text.substring(includeColumnsIndex + includeColumnsPrefix.length);
      const lineBreakIndex = afterPrefix.search(/[\n\r]/);
      const endOfColumnsIndex = lineBreakIndex !== -1 
        ? includeColumnsIndex + includeColumnsPrefix.length + lineBreakIndex
        : text.length;
      
      // Get existing columns text
      const existingColumnsText = text.substring(includeColumnsIndex + includeColumnsPrefix.length, endOfColumnsIndex).trim();
      
      // Parse existing columns
      const existingColumns = existingColumnsText
        .split(',')
        .map(col => col.trim())
        .filter(col => col.length > 0);
      
      // Check if column already exists (toggle off)
      const columnIndex = existingColumns.indexOf(columnName);
      
      if (columnIndex !== -1) {
        // Column exists, remove it (toggle off)
        isRemoving = true;
        existingColumns.splice(columnIndex, 1);
        
        if (existingColumns.length === 0) {
          // No columns left, remove the entire "Include Columns: " section
          const before = text.substring(0, includeColumnsIndex);
          const after = text.substring(endOfColumnsIndex);
          // Remove the prefix and any trailing space before it, keep it inline
          const trimmedBefore = before.trimEnd();
          // Remove any space before "Include Columns: " if it exists
          const finalBefore = trimmedBefore.endsWith(' ') ? trimmedBefore.slice(0, -1) : trimmedBefore;
          newText = finalBefore + after.trimStart();
          newCursorPos = finalBefore.length;
        } else {
          // Still have columns, update the list
          const updatedColumnsText = existingColumns.join(', ');
          const before = text.substring(0, includeColumnsIndex + includeColumnsPrefix.length);
          const after = text.substring(endOfColumnsIndex);
          newText = before + updatedColumnsText + after;
          newCursorPos = before.length + updatedColumnsText.length;
        }
      } else {
        // Column doesn't exist, add it (toggle on)
        existingColumns.push(columnName);
        const updatedColumnsText = existingColumns.join(', ');
        const before = text.substring(0, includeColumnsIndex + includeColumnsPrefix.length);
        const after = text.substring(endOfColumnsIndex);
        newText = before + updatedColumnsText + after;
        newCursorPos = before.length + updatedColumnsText.length;
      }
      } else {
        // "Include Columns: " doesn't exist, add it inline
        if (text.trim().length === 0) {
          // Empty query, just add the prefix and column
          newText = includeColumnsPrefix + columnName;
          newCursorPos = newText.length;
        } else {
          // Add inline at the end of existing query with a space
          const trimmedText = text.trimEnd();
          const needsSpace = !trimmedText.endsWith(' ');
          newText = trimmedText + (needsSpace ? ' ' : '') + includeColumnsPrefix + columnName;
          newCursorPos = newText.length;
        }
      }
    
    setQuery(newText);
    
    // Set cursor position after inserted text
    setTimeout(() => {
      input.focus();
      input.setSelectionRange(newCursorPos, newCursorPos);
    }, 0);
    
    // Show appropriate toast message
    if (isRemoving) {
      toast.success(`Removed "${formatColumnNameForDisplay(columnName)}"`);
    } else {
      toast.success(`Added "${formatColumnNameForDisplay(columnName)}"`);
    }
  }

  async function handleQuerySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim() || !selectedDataSource) return;

    setIsLoading(true);
    setError("");

    const userQuery = query.trim();

    try {
      // Add user message immediately
      setMessages((prev) => [
        ...prev,
        {
          role: "user",
          content: userQuery,
          query: userQuery,
        },
      ]);

      // Use streaming endpoint
      const response = await fetch("/api/query/execute-stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dataSourceId: selectedDataSource,
          query: userQuery,
          ...(currentConversationId && { conversationId: currentConversationId }),
          outputType,
        }),
      });

      if (!response.ok) {
        // Try to get error message from response
        try {
          const errorData = await response.json();
          throw new Error(errorData.error || "Query failed");
        } catch {
          throw new Error("Query execution failed");
        }
      }

      // Check if response body exists
      if (!response.body) {
        throw new Error("No response stream available");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      
      let buffer = "";
      let streamingSummary = "";

      // Create placeholder for assistant message
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: "",
          query: userQuery,
          sql: "",
          result: "",
          outputType,
        },
      ]);

      // Helper function to update the streaming message (last assistant message with matching query)
      const updateStreamingMessage = (updates: Partial<Message>) => {
        setMessages((prev) => {
          const updated = [...prev];
          // Find the last assistant message that matches our query
          for (let i = updated.length - 1; i >= 0; i--) {
            if (updated[i].role === "assistant" && updated[i].query === userQuery) {
              updated[i] = {
                ...updated[i],
                ...updates,
              };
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
                case "initial":
                  // Update conversation ID
                  if (!currentConversationId) {
                    setCurrentConversationId(data.conversationId);
                  }
                  // Update message with initial data
                  updateStreamingMessage({
                    sql: data.sql || "",
                    result: JSON.stringify(data.data || []),
                    outputType: data.outputType || outputType,
                  });
                  break;

                case "chunk":
                  streamingSummary += data.content;
                  // Update message content incrementally
                  updateStreamingMessage({
                    content: streamingSummary,
                  });
                  break;

                case "complete":
                  // Final update with complete summary
                  updateStreamingMessage({
                    content: data.summary || streamingSummary,
                  });
                  break;

                case "error":
                  throw new Error(data.error || "Streaming error occurred");
              }
            } catch (parseError) {
              console.error("Error parsing stream data:", parseError);
              // Continue processing other chunks
            }
          }
        }
      }

      // Clear query input
      setQuery("");

      // Refresh conversations list
      fetchConversations();

      // Scroll to bottom after streaming completes
      setTimeout(() => {
        if (messagesContainerRef.current) {
          messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
        }
      }, 100);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Query failed");
      // Remove the placeholder assistant message if there was an error
      setMessages((prev) => {
        if (prev.length > 0 && prev[prev.length - 1].role === "assistant" && !prev[prev.length - 1].content) {
          return prev.slice(0, -1);
        }
        return prev;
      });
    } finally {
      setIsLoading(false);
    }
  }

  async function handleHistoryClick(conversation: Conversation) {
    try {
      const response = await fetch(`/api/conversations/${conversation.id}`);
      if (response.ok) {
        const data = await response.json();
        const conv = data.conversation;
        
        // Set the data source if available
        if (conv.dataSource) {
          setSelectedDataSource(conv.dataSource.id);
        }
        
        // Ensure messages are properly formatted
        const formattedMessages = conv.messages.map((msg: any) => ({
          role: msg.role,
          content: msg.content || "",
          query: msg.query || undefined,
          sql: msg.sql || undefined,
          result: msg.result || undefined,
          outputType: msg.outputType || undefined,
        }));
        
        console.log(`[History] Loaded conversation with ${formattedMessages.length} messages:`, formattedMessages);
        setMessages(formattedMessages);
        setCurrentConversationId(conversation.id);
        setQuery(""); // Clear the query input
        setMessageVisualizationTypes({}); // Reset visualization types
        setActiveTab("conversation");
      }
    } catch (error) {
      console.error("Failed to load conversation:", error);
    }
  }

  async function handleSavedQueryClick(starredQuery: StarredQuery) {
    try {
      // Try to find the conversation that contains this query
      const response = await fetch(`/api/conversations/find-by-query?query=${encodeURIComponent(starredQuery.query)}`);
      
      if (response.ok) {
        const data = await response.json();
        
        if (data.conversation) {
          // Found the conversation - load the full thread
          const conv = data.conversation;
          
          // Set the data source if available
          if (conv.dataSource) {
            setSelectedDataSource(conv.dataSource.id);
          }
          
          // Ensure messages are properly formatted
          const formattedMessages = conv.messages.map((msg: any) => ({
            role: msg.role,
            content: msg.content || "",
            query: msg.query || null,
            sql: msg.sql || null,
            result: msg.result || null,
            outputType: msg.outputType || null,
          }));
          
          console.log(`[Starred Query] Loaded conversation with ${formattedMessages.length} messages:`, formattedMessages);
          setMessages(formattedMessages);
          setCurrentConversationId(conv.id);
          setQuery("");
          setMessageVisualizationTypes({}); // Reset visualization types
          setActiveTab("conversation");
        } else {
          // No conversation found - show just the starred query and response
          const formattedMessages: Message[] = [
            {
              role: "user",
              content: starredQuery.query,
              query: starredQuery.query,
            },
            {
              role: "assistant",
              content: starredQuery.response,
              sql: starredQuery.sql || undefined,
              result: undefined,
              outputType: undefined,
            },
          ];
          
          setMessages(formattedMessages);
          setCurrentConversationId(null);
          setQuery("");
          setActiveTab("conversation");
        }
      }
    } catch (error) {
      console.error("Failed to load starred query:", error);
      // Fallback: just set the query
      setQuery(starredQuery.query);
      setActiveTab("conversation");
    }
  }

  function isQueryStarred(): { isStarred: boolean; starredQueryId?: string } {
    if (messages.length < 2) return { isStarred: false };
    
    const lastUserMessage = messages[messages.length - 2];
    const starredQuery = starredQueries.find(sq => sq.query === lastUserMessage.query);
    
    return {
      isStarred: !!starredQuery,
      starredQueryId: starredQuery?.id,
    };
  }

  async function handleStarQuery() {
    if (messages.length < 2) return;

    const lastUserMessage = messages[messages.length - 2];
    const lastAssistantMessage = messages[messages.length - 1];
    const { isStarred, starredQueryId } = isQueryStarred();

    try {
      if (isStarred && starredQueryId) {
        // Unstar the query
        const response = await fetch(`/api/starred-queries?id=${starredQueryId}`, {
          method: "DELETE",
        });

        if (response.ok) {
          fetchStarredQueries();
        }
      } else {
        // Star the query
        const response = await fetch("/api/starred-queries", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: lastUserMessage.query,
            response: lastAssistantMessage.content,
            sql: lastAssistantMessage.sql,
          }),
        });

        if (response.ok) {
          fetchStarredQueries();
        }
      }
    } catch (error) {
      console.error("Failed to toggle star:", error);
    }
  }

  async function handleDeleteStarredQuery(id: string) {
    try {
      const response = await fetch(`/api/starred-queries?id=${id}`, {
        method: "DELETE",
      });

      if (response.ok) {
        fetchStarredQueries();
      }
    } catch (error) {
      console.error("Failed to delete starred query:", error);
    }
  }

  function handleNewConversation() {
    setMessages([]);
    setCurrentConversationId(null);
    setQuery("");
    setMessageVisualizationTypes({}); // Reset visualization types
    setActiveTab("conversation");
  }

  async function handleSaveDashboard() {
    if (!dashboardTitle.trim()) {
      toast.error("Please enter a dashboard title");
      return;
    }

    if (dashboardWidgets.length === 0) {
      toast.error("Please add at least one widget to the dashboard");
      return;
    }

    setIsSavingDashboard(true);
    try {
      const widgets = dashboardWidgets.map((widget, index) => {
        const widgetData: any = {
          title: widget.header || widget.query || "Untitled Widget",
          query: widget.query,
          sql: widget.sql || undefined,
          result: widget.result,
          visualizationType: widget.visualizationType,
          position: index,
          size: JSON.stringify({ colSpan: widget.colSpan, rowSpan: widget.rowSpan }),
        };
        // Always include notes field - send as string (empty if no notes)
        // JSON.stringify removes undefined, so we need to send null or empty string
        widgetData.notes = (widget.notes && widget.notes.trim()) || null;
        console.log(`[Save Dashboard] Widget ${index} notes:`, widget.notes, '->', widgetData.notes);
        
        // Include visible columns if set
        if (widget.visibleColumns && widget.visibleColumns.length > 0) {
          widgetData.visibleColumns = JSON.stringify(widget.visibleColumns);
        } else {
          widgetData.visibleColumns = null;
        }

        // Include column order if set
        if (widget.columnOrder && widget.columnOrder.length > 0) {
          widgetData.columnOrder = JSON.stringify(widget.columnOrder);
        } else {
          widgetData.columnOrder = null;
        }

        // Include sort state if set
        if (widget.sortState && widget.sortState.column) {
          widgetData.sortState = JSON.stringify(widget.sortState);
        } else {
          widgetData.sortState = null;
        }
        return widgetData;
      });

      const response = await fetch("/api/dashboards", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: dashboardTitle,
          description: "",
          widgets,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to save dashboard");
      }

      toast.success("Dashboard saved successfully!");
      setEditingDashboardId(data.dashboard.id);
      fetchSavedDashboards();
    } catch (error) {
      console.error("Failed to save dashboard:", error);
      toast.error(error instanceof Error ? error.message : "Failed to save dashboard");
    } finally {
      setIsSavingDashboard(false);
    }
  }

  function handleClearDashboard() {
    if (dashboardWidgets.length === 0 && !dashboardTitle.trim()) {
      return; // Already empty
    }

    if (confirm("Are you sure you want to clear the dashboard? This action cannot be undone.")) {
      setDashboardWidgets([]);
      setDashboardTitle("");
    }
  }

  async function handleShareDashboard(dashboardId: string) {
    if (!dashboardId) {
      toast.error("Please save the dashboard first");
      return;
    }

    setIsGeneratingShare(true);
    try {
      const response = await fetch(`/api/dashboards/${dashboardId}/share`, {
        method: "POST",
      });

      if (!response.ok) {
        throw new Error("Failed to generate share link");
      }

      const data = await response.json();
      // Construct URL using current origin for correct environment
      const fullShareUrl = `${window.location.origin}/shared/${data.shareToken}`;
      setShareUrl(fullShareUrl);
      setShowShareModal(true);
    } catch (error) {
      console.error("Failed to share dashboard:", error);
      toast.error(error instanceof Error ? error.message : "Failed to share dashboard");
    } finally {
      setIsGeneratingShare(false);
    }
  }

  if (status === "loading") {
    return (
      <div className="flex h-screen items-center justify-center bg-background text-foreground">
        <div className="w-full max-w-4xl p-8">
          <TextSkeleton lines={3} className="w-64 mb-8" />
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
    <>
      <style jsx>{`
        .column-scroll::-webkit-scrollbar {
          height: 6px;
        }
        .column-scroll::-webkit-scrollbar-track {
          background: transparent;
        }
        .column-scroll::-webkit-scrollbar-thumb {
          background: #3f3f46;
          border-radius: 3px;
        }
        .column-scroll::-webkit-scrollbar-thumb:hover {
          background: #52525b;
        }
      `}</style>
    <div className={`flex flex-col md:flex-row bg-background text-foreground overflow-hidden ${embedMode ? "h-screen" : "h-[calc(100vh-65px)]"}`}>
      {!embedMode && <Sidebar />}

      <div className="flex flex-1 min-w-0 overflow-hidden">
        {/* Left Section - ASK SARA */}
        <section
          className={`${
            isSaraCollapsed ? "w-16 shrink-0" : 
            (!isDashboardCollapsed ? "relative" : "flex-1")
          } border-r border-border flex flex-col ${isResizing ? '' : 'transition-all duration-300'}`}
          style={!isSaraCollapsed ? 
            (!isDashboardCollapsed ? 
              { width: `${saraWidth}px`, minWidth: '400px', maxWidth: '70vw' } : 
              { minWidth: '400px' }
            ) : undefined
          }
        >
        <div className="p-4 border-b border-border flex items-center justify-between shrink-0 bg-muted/30">
          {!isSaraCollapsed ? (
            <>
              <h2 className="text-lg font-semibold">ASK SARA</h2>
              <button
                onClick={() => handleSaraCollapse(true)}
                className="text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background rounded px-2 py-1"
                title="Collapse Ask SARA"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="11 17 6 12 11 7"></polyline>
                  <polyline points="18 17 13 12 18 7"></polyline>
                </svg>
              </button>
            </>
          ) : (
            <button
              onClick={() => handleSaraCollapse(false)}
              className="text-zinc-400 hover:text-white transition-colors mx-auto"
              title="Expand Ask SARA"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="13 7 18 12 13 17"></polyline>
                <polyline points="6 7 11 12 6 17"></polyline>
              </svg>
            </button>
          )}
        </div>

        {!isSaraCollapsed && (
          <>
            {/* Tabs */}
            <div className="flex border-b border-border px-3 shrink-0 bg-muted/20">
              <button
                onClick={() => setActiveTab("conversation")}
                className={`px-3 py-2.5 font-medium border-b-2 transition-all flex items-center gap-1.5 ${
                  activeTab === "conversation"
                    ? "border-primary text-foreground bg-muted/50"
                    : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/30"
                }`}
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
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                </svg>
                <span className="text-xs">Active</span>
              </button>
              <button
                onClick={() => setActiveTab("history")}
                className={`px-3 py-2.5 font-medium border-b-2 transition-all flex items-center gap-1.5 ${
                  activeTab === "history"
                    ? "border-primary text-foreground bg-muted/50"
                    : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/30"
                }`}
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
                  <circle cx="12" cy="12" r="10"></circle>
                  <polyline points="12 6 12 12 16 14"></polyline>
                </svg>
                <span className="text-xs">History</span>
              </button>
              <button
                onClick={() => setActiveTab("saved")}
                className={`px-3 py-2.5 font-medium border-b-2 transition-all flex items-center gap-1.5 ${
                  activeTab === "saved"
                    ? "border-primary text-foreground bg-muted/50"
                    : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/30"
                }`}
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
                  <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
                </svg>
                <span className="text-xs">Saved</span>
              </button>
            </div>

            {/* Tab Content */}
            <div className="flex-1 overflow-y-auto p-5" ref={messagesContainerRef} data-messages-container>
              {activeTab === "conversation" && (
                <div className="space-y-4">
                  {dataSources.length === 0 ? (
                    <div className="text-center py-12">
                      <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-zinc-800/50 mb-4">
                        <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-zinc-500">
                          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                        </svg>
                      </div>
                      <p className="text-zinc-400 mb-2 font-medium">No data sources connected</p>
                      <p className="text-zinc-500 text-sm mb-6">Connect a data source to start querying</p>
                      <a href="/data-sources" className="inline-flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-500 text-white rounded-lg text-sm font-medium transition-colors">
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 5v14M5 12h14"></path>
                        </svg>
                        Add a data source
                      </a>
                    </div>
                  ) : (
                    <>
                      {messages.length === 0 ? (
                        <div className="py-6 space-y-4 ">
                          {/* Main Message */}
                          <div className="text-center" >
                            <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-zinc-800/50 mb-3">
                              <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-zinc-400">
                                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                              </svg>
                            </div>
                            <p className="text-zinc-400 mb-1.5 font-semibold text-base">Ask SARA anything about your data</p>
                            <p className="text-zinc-500 text-xs">Run a query to see results here</p>
                          </div>

                          {/* Connected Data Source */}
                          {/* {selectedDataSource && (
                            <div className="bg-zinc-900/50 border border-zinc-800 rounded-lg p-2.5">
                              <div className="flex items-center gap-2">
                                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-green-400">
                                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                                  <polyline points="22 4 12 14.01 9 11.01"></polyline>
                                </svg>
                                <span className="text-[10px] text-zinc-400">Connected:</span>
                                <span className="text-xs text-white font-medium">
                                  {dataSources.find((ds) => ds.id === selectedDataSource)?.name || "Unknown"}
                                </span>
                              </div>
                            </div>
                          )} */}

                          {/* Output Type Guide */}
                          <div className=" w-1/2 mx-auto space-y-2">
                            <p className="text-xs font-medium text-start text-zinc-400">Output Types</p>
                            <div className=" grid grid-cols-2 grid-rows-2 gap-2">
                              <div className="bg-zinc-900/50 border border-zinc-800 rounded-lg p-2 text-center">
                                <div className="flex justify-center mb-1">
                                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-zinc-400">
                                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                                  </svg>
                                </div>
                                <p className="text-xs text-zinc-400">Text</p>
                              </div>
                              <div className="bg-zinc-900/50 border border-zinc-800 rounded-lg p-2 text-center">
                                <div className="flex justify-center mb-1">
                                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-zinc-400">
                                    <rect x="3" y="3" width="7" height="7"></rect>
                                    <rect x="14" y="3" width="7" height="7"></rect>
                                    <rect x="14" y="14" width="7" height="7"></rect>
                                    <rect x="3" y="14" width="7" height="7"></rect>
                                  </svg>
                                </div>
                                <p className="text-xs text-zinc-400">Table</p>
                              </div>
                              <div className="bg-zinc-900/50 border border-zinc-800 rounded-lg p-2 text-center">
                                <div className="flex justify-center mb-1">
                                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-zinc-400">
                                    <line x1="12" y1="20" x2="12" y2="10"></line>
                                    <line x1="18" y1="20" x2="18" y2="4"></line>
                                    <line x1="6" y1="20" x2="6" y2="16"></line>
                                  </svg>
                                </div>
                                <p className="text-xs text-zinc-400">Bar</p>
                              </div>
                              <div className="bg-zinc-900/50 border border-zinc-800 rounded-lg p-2 text-center">
                                <div className="flex justify-center mb-1">
                                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-zinc-400">
                                    <path d="M21.21 15.89A10 10 0 1 1 8 2.83"></path>
                                    <path d="M22 12A10 10 0 0 0 12 2v10z"></path>
                                  </svg>
                                </div>
                                <p className="text-xs text-zinc-400">Pie</p>
                              </div>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <button
                          onClick={handleNewConversation}
                          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs text-green-500 hover:text-green-400 hover:bg-green-500/10 rounded-lg border border-zinc-800 hover:border-green-500/30 transition-all mb-3 font-medium"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M12 5v14M5 12h14"></path>
                          </svg>
                          New Conversation
                        </button>
                      )}

                      {messages.map((msg, idx) => (
                        <div
                          key={idx}
                          className={`${
                            msg.role === "user" ? "flex justify-end" : "space-y-3"
                          }`}
                        >
                          {msg.role === "user" ? (
                            <div className="bg-zinc-800 rounded-lg px-3.5 py-2.5 max-w-[80%]">
                              <p className="text-sm">{msg.content}</p>
                            </div>
                          ) : (
                            <div>
                              <div className="mb-2.5">
                                <h3 className="font-semibold mb-2 text-sm text-white">SARA Insights:</h3>
                                <div className="text-zinc-300 text-sm leading-relaxed whitespace-pre-wrap">
                                  {formatRAGOutput(msg.content)}
                                </div>
                              </div>

                              {msg.sql && (
                                <details className="mb-3 group">
                                  <summary className="text-xs text-zinc-500 cursor-pointer hover:text-zinc-400 list-none">
                                    <span className="inline-flex items-center gap-1">
                                      <span>SQL Query</span>
                                      <span className="text-zinc-600 group-open:hidden">▼</span>
                                      <span className="text-zinc-600 hidden group-open:inline">▲</span>
                                    </span>
                                  </summary>
                                  <code className="block mt-2 bg-zinc-900/50 border border-zinc-800 rounded px-3 py-2 text-xs text-zinc-400 overflow-x-auto font-mono">
                                    {msg.sql}
                                  </code>
                                </details>
                              )}

                              {msg.result && (() => {
                                // Determine the current visualization type (toggled or original)
                                const originalType = msg.outputType;
                                const isVisualizable = originalType === "table" || originalType === "bar_chart" || originalType === "pie_chart";
                                const currentVizType = isVisualizable 
                                  ? (messageVisualizationTypes[idx] || originalType as "table" | "bar_chart" | "pie_chart")
                                  : originalType;

                                // Handle toggle visualization type
                                const handleToggleVizType = (newType: "table" | "bar_chart" | "pie_chart") => {
                                  setMessageVisualizationTypes(prev => ({
                                    ...prev,
                                    [idx]: newType,
                                  }));
                                };

                                // Handle export to Excel
                                const handleExportToExcel = () => {
                                  try {
                                    // Create a new workbook
                                    const wb = XLSX.utils.book_new();
                                    
                                    // Convert data to worksheet
                                    const ws = XLSX.utils.json_to_sheet(parsedData);
                                    
                                    // Add the worksheet to the workbook
                                    XLSX.utils.book_append_sheet(wb, ws, "Results");
                                    
                                    // Generate filename with timestamp
                                    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
                                    const filename = `sara-export-${timestamp}.xlsx`;
                                    
                                    // Write the file
                                    XLSX.writeFile(wb, filename);
                                    
                                    toast.success('Excel file downloaded successfully!');
                                  } catch (error) {
                                    console.error('Export error:', error);
                                    toast.error('Failed to export to Excel');
                                  }
                                };

                                if (originalType === "natural_language") {
                                  return (
                                    <div className="mt-3">
                                      {(() => {
                                        try {
                                          const data = JSON.parse(msg.result);
                                          // If data is an array and has items, show it
                                          if (Array.isArray(data) && data.length > 0) {
                                            return (
                                              <details className="mt-2">
                                                <summary className="text-xs text-zinc-500 cursor-pointer hover:text-zinc-400">
                                                  View detailed data ({data.length} items)
                                                </summary>
                                                <div className="mt-2 border border-zinc-800 rounded overflow-auto max-h-60">
                                                  {renderTable(data)}
                                                </div>
                                              </details>
                                            );
                                          }
                                          return null;
                                        } catch {
                                          return null;
                                        }
                                      })()}
                                    </div>
                                  );
                                }

                                if (!isVisualizable) return null;

                                // Parse the data once
                                let parsedData: any[] = [];
                                try {
                                  parsedData = JSON.parse(msg.result);
                                } catch {
                                  return <p className="text-zinc-500 text-center py-8">Unable to parse data</p>;
                                }

                                // Handle drag start
                                const handleDragStart = (e: React.DragEvent) => {
                                  const dragData = {
                                    messageIndex: idx,
                                    query: msg.query || "",
                                    sql: msg.sql,
                                    result: msg.result || "",
                                    outputType: originalType as "table" | "bar_chart" | "pie_chart",
                                    visualizationType: currentVizType,
                                    visibleColumns: messageVisibleColumns[idx], // Include visible columns
                                    columnOrder: messageColumnOrder[idx], // Include column order
                                    sortState: messageSortState[idx], // Include sort state
                                  };
                                  e.dataTransfer.setData("application/json", JSON.stringify(dragData));
                                  e.dataTransfer.effectAllowed = "move";
                                  // Add visual feedback
                                  if (e.currentTarget instanceof HTMLElement) {
                                    e.currentTarget.style.opacity = "0.5";
                                  }
                                };

                                const handleDragEnd = (e: React.DragEvent) => {
                                  if (e.currentTarget instanceof HTMLElement) {
                                    e.currentTarget.style.opacity = "1";
                                  }
                                };

                                return (
                                  <div className="mt-3">
                                    {/* Render based on current visualization type */}
                                    <div
                                      draggable
                                      onDragStart={handleDragStart}
                                      onDragEnd={handleDragEnd}
                                      className="cursor-move"
                                    >
                                      {currentVizType === "table" && (
                                        <div className="border border-zinc-800 rounded-lg overflow-hidden flex flex-col" style={{ height: '500px' }}>
                                          <TableWithPagination 
                                            data={parsedData} 
                                            initialRows={15}
                                            initialVisibleColumns={messageVisibleColumns[idx]}
                                            initialColumnOrder={messageColumnOrder[idx]}
                                            initialSortState={messageSortState[idx]}
                                            onColumnsChange={(cols) => {
                                              setMessageVisibleColumns(prev => ({
                                                ...prev,
                                                [idx]: cols
                                              }));
                                            }}
                                            onColumnOrderChange={(order) => {
                                              setMessageColumnOrder(prev => ({
                                                ...prev,
                                                [idx]: order
                                              }));
                                            }}
                                            onSortStateChange={(state) => {
                                              setMessageSortState(prev => ({
                                                ...prev,
                                                [idx]: state
                                              }));
                                            }}
                                          />
                                        </div>
                                      )}

                                      {currentVizType === "bar_chart" && (
                                        <div className="border border-zinc-800 rounded-lg p-4">
                                          <div className="bg-zinc-900/30 rounded p-4">
                                            {(() => {
                                              try {
                                                const chartDataInfo = prepareChartData(parsedData, "bar");
                                                return (
                                                  <div className="h-48">
                                                    <Bar
                                                      data={chartDataInfo}
                                                      options={getBarChartOptions()}
                                                    />
                                                  </div>
                                                );
                                              } catch (e) {
                                                console.error("Bar chart error:", e);
                                                return <p className="text-zinc-500 text-center py-8">Unable to render chart</p>;
                                              }
                                            })()}
                                          </div>
                                        </div>
                                      )}

                                      {currentVizType === "pie_chart" && (
                                        <div className="border border-zinc-800 rounded-lg p-4">
                                          <div className="bg-zinc-900/30 rounded p-4">
                                            {(() => {
                                              try {
                                                const chartData = prepareChartData(parsedData, "pie");
                                                return (
                                                  <div className="h-48 flex items-center justify-center">
                                                    <Pie
                                                      data={chartData}
                                                      options={getPieChartOptions()}
                                                    />
                                                  </div>
                                                );
                                              } catch {
                                                return <p className="text-zinc-500 text-center py-8">Unable to render chart</p>;
                                              }
                                            })()}
                                          </div>
                                        </div>
                                      )}
                                    </div>

                                    {/* Toggle buttons */}
                                    <div className="mt-3 flex items-center justify-center gap-2">
                                      <button
                                        onClick={() => handleToggleVizType("table")}
                                        className={`px-3 py-1.5 text-xs rounded-lg border transition-all ${
                                          currentVizType === "table"
                                            ? "bg-green-600/20 border-green-500 text-green-400"
                                            : "bg-zinc-900 border-zinc-700 text-zinc-400 hover:border-zinc-600"
                                        }`}
                                        title="Table"
                                      >
                                        <div className="flex items-center gap-1.5">
                                          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <rect x="3" y="3" width="7" height="7"></rect>
                                            <rect x="14" y="3" width="7" height="7"></rect>
                                            <rect x="14" y="14" width="7" height="7"></rect>
                                            <rect x="3" y="14" width="7" height="7"></rect>
                                          </svg>
                                          <span>Table</span>
                                        </div>
                                      </button>
                                      <button
                                        onClick={() => handleToggleVizType("bar_chart")}
                                        className={`px-3 py-1.5 text-xs rounded-lg border transition-all ${
                                          currentVizType === "bar_chart"
                                            ? "bg-green-600/20 border-green-500 text-green-400"
                                            : "bg-zinc-900 border-zinc-700 text-zinc-400 hover:border-zinc-600"
                                        }`}
                                        title="Bar Chart"
                                      >
                                        <div className="flex items-center gap-1.5">
                                          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <line x1="12" y1="20" x2="12" y2="10"></line>
                                            <line x1="18" y1="20" x2="18" y2="4"></line>
                                            <line x1="6" y1="20" x2="6" y2="16"></line>
                                          </svg>
                                          <span>Bar</span>
                                        </div>
                                      </button>
                                      <button
                                        onClick={() => handleToggleVizType("pie_chart")}
                                        className={`px-3 py-1.5 text-xs rounded-lg border transition-all ${
                                          currentVizType === "pie_chart"
                                            ? "bg-green-600/20 border-green-500 text-green-400"
                                            : "bg-zinc-900 border-zinc-700 text-zinc-400 hover:border-zinc-600"
                                        }`}
                                        title="Pie Chart"
                                      >
                                        <div className="flex items-center gap-1.5">
                                          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M21.21 15.89A10 10 0 1 1 8 2.83"></path>
                                            <path d="M22 12A10 10 0 0 0 12 2v10z"></path>
                                          </svg>
                                          <span>Pie</span>
                                        </div>
                                      </button>
                                      
                                      {/* Export to Excel Button */}
                                      <button
                                        onClick={handleExportToExcel}
                                        className="px-3 py-1.5 text-xs rounded-lg border bg-blue-600/20 border-blue-500 text-blue-400 hover:bg-blue-600/30 transition-all"
                                        title="Export to Excel"
                                      >
                                        <div className="flex items-center gap-1.5">
                                          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                                            <polyline points="7 10 12 15 17 10"></polyline>
                                            <line x1="12" y1="15" x2="12" y2="3"></line>
                                          </svg>
                                          <span>Excel</span>
                                        </div>
                                      </button>
                                    </div>
                                  </div>
                                );
                              })()}

                              {idx === messages.length - 1 && (() => {
                                const { isStarred } = isQueryStarred();
                                return (
                                  <button
                                    onClick={handleStarQuery}
                                    className={`mt-3 text-xs flex items-center gap-1 transition-colors ${
                                      isStarred 
                                        ? "text-yellow-400 hover:text-yellow-300" 
                                        : "text-yellow-500 hover:text-yellow-400"
                                    }`}
                                  >
                                    <svg
                                      xmlns="http://www.w3.org/2000/svg"
                                      width="12"
                                      height="12"
                                      viewBox="0 0 24 24"
                                      fill={isStarred ? "currentColor" : "none"}
                                      stroke="currentColor"
                                      strokeWidth="2"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                    >
                                      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                                    </svg>
                                    {isStarred ? "Saved" : "Save this query"}
                                  </button>
                                );
                              })()}
                            </div>
                          )}
                        </div>
                      ))}

                      {/* Loading Message in Chat - Bottom */}
                      {isLoading && (
                        <div className="flex flex-col items-center justify-center py-8">
                          <svg className="animate-spin h-8 w-8 text-green-500 mb-3" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                          </svg>
                          <span className="text-sm text-zinc-400">SARA is thinking...</span>
                        </div>
                      )}

                      {/* {messages.length === 0 && (
                        <div className="text-center py-8 text-zinc-500">
                          <p>Ask SARA anything about your data</p>
                        </div>
                      )} */}
                    </>
                  )}
                </div>
              )}

              {activeTab === "history" && (
                <div className="space-y-2.5">
                  <h3 className="text-base font-semibold mb-3">Query History</h3>
                  {conversations.length === 0 ? (
                    <p className="text-zinc-500 text-center py-8">No conversations yet</p>
                  ) : (
                    conversations.map((conv) => (
                      <div
                        key={conv.id}
                        onClick={() => handleHistoryClick(conv)}
                        className="border border-zinc-700 rounded-lg p-3 hover:border-zinc-500 hover:bg-zinc-900/30 cursor-pointer transition-all group"
                      >
                        <div className="flex items-start justify-between mb-1.5">
                          <h4 className="font-medium text-sm text-white group-hover:text-green-400 transition-colors">
                            {conv.title}
                          </h4>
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
                            className="text-zinc-600 group-hover:text-zinc-400 transition-colors"
                          >
                            <polyline points="9 18 15 12 9 6"></polyline>
                          </svg>
                        </div>
                        <div className="flex items-center gap-4 text-xs text-zinc-500">
                          <span>{new Date(conv.createdAt).toLocaleDateString()}</span>
                          <span>•</span>
                          <span>{conv.messageCount} queries</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeTab === "saved" && (
                <div className="space-y-2.5">
                  <h3 className="text-base font-semibold mb-3">Saved Queries</h3>
                  {starredQueries.length === 0 ? (
                    <p className="text-zinc-500 text-center py-8">No starred queries yet</p>
                  ) : (
                    starredQueries.map((item) => (
                      <div
                        key={item.id}
                        className="border border-zinc-700 rounded-lg p-3 hover:border-zinc-500 hover:bg-zinc-900/30 transition-all group"
                      >
                        <div className="flex items-start gap-2.5">
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="14"
                            height="14"
                            viewBox="0 0 24 24"
                            fill="currentColor"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="text-yellow-500 shrink-0 mt-0.5"
                          >
                            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                          </svg>
                          <div className="flex-1">
                            <p
                              onClick={() => handleSavedQueryClick(item)}
                              className="text-sm text-white group-hover:text-green-400 transition-colors mb-1.5 cursor-pointer"
                            >
                              {item.query}
                            </p>
                            <p className="text-[10px] text-zinc-500">
                              Saved on {new Date(item.createdAt).toLocaleDateString()}
                            </p>
                          </div>
                          <button
                            onClick={() => handleDeleteStarredQuery(item.id)}
                            className="text-zinc-600 hover:text-red-400 transition-colors"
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
                    ))
                  )}
                </div>
              )}
            </div>

              {/* Query Input - Only show for active conversation */}
              {activeTab === "conversation" && dataSources.length > 0 && (
               <form onSubmit={handleQuerySubmit} className="p-3.5 border-t border-zinc-800 space-y-2.5 shrink-0 bg-zinc-900/20">
                 {/* Data Source and Output Type in one row */}
                 <div className="flex gap-2 justify-between min-w-0">
                   <div className="w-1/3 max-w-[200px] min-w-0 shrink-0">
                     <label className="text-xs font-medium text-zinc-400 mb-1.5 block">Data Source</label>
                     <select
                       value={selectedDataSource}
                       onChange={(e) => setSelectedDataSource(e.target.value)}
                       className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent transition-all"
                     >
                       {dataSources.map((ds) => (
                         <option key={ds.id} value={ds.id}>
                           {ds.name} ({ds.type})
                         </option>
                       ))}
                     </select>
                   </div>
                   <div className="w-1/3 max-w-[200px] min-w-0 shrink-0">
                     <label className="text-xs font-medium text-zinc-400 mb-1.5 block">
                       Output: {getOutputTypeLabel(outputType)}
                     </label>
                     <div className="flex gap-1.5 min-w-0">
                       <button
                         type="button"
                         onClick={() => setOutputType("natural_language")}
                         className={`flex items-center justify-center px-1.5 py-1.5 rounded-lg border transition-all shrink-0 ${
                           outputType === "natural_language"
                             ? "bg-green-600/20 border-green-500 text-green-400"
                             : "bg-zinc-900 border-zinc-700 text-zinc-400 hover:border-zinc-600"
                         }`}
                         title="Text"
                       >
                         <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                           <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                         </svg>
                       </button>
                       <button
                         type="button"
                         onClick={() => setOutputType("table")}
                         className={`flex items-center justify-center px-1.5 py-1.5 rounded-lg border transition-all shrink-0 ${
                           outputType === "table"
                             ? "bg-green-600/20 border-green-500 text-green-400"
                             : "bg-zinc-900 border-zinc-700 text-zinc-400 hover:border-zinc-600"
                         }`}
                         title="Table"
                       >
                         <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                           <rect x="3" y="3" width="7" height="7"></rect>
                           <rect x="14" y="3" width="7" height="7"></rect>
                           <rect x="14" y="14" width="7" height="7"></rect>
                           <rect x="3" y="14" width="7" height="7"></rect>
                         </svg>
                       </button>
                       <button
                         type="button"
                         onClick={() => setOutputType("bar_chart")}
                         className={`flex items-center justify-center px-1.5 py-1.5 rounded-lg border transition-all shrink-0 ${
                           outputType === "bar_chart"
                             ? "bg-green-600/20 border-green-500 text-green-400"
                             : "bg-zinc-900 border-zinc-700 text-zinc-400 hover:border-zinc-600"
                         }`}
                         title="Bar Chart"
                       >
                         <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                           <line x1="12" y1="20" x2="12" y2="10"></line>
                           <line x1="18" y1="20" x2="18" y2="4"></line>
                           <line x1="6" y1="20" x2="6" y2="16"></line>
                         </svg>
                       </button>
                       <button
                         type="button"
                         onClick={() => setOutputType("pie_chart")}
                         className={`flex items-center justify-center px-1.5 py-1.5 rounded-lg border transition-all shrink-0 ${
                           outputType === "pie_chart"
                             ? "bg-green-600/20 border-green-500 text-green-400"
                             : "bg-zinc-900 border-zinc-700 text-zinc-400 hover:border-zinc-600"
                         }`}
                         title="Pie Chart"
                       >
                         <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                           <path d="M21.21 15.89A10 10 0 1 1 8 2.83"></path>
                           <path d="M22 12A10 10 0 0 0 12 2v10z"></path>
                         </svg>
                       </button>
                     </div>
                   </div>
                 </div>

                 {/* Current Query Section - Compact */}
                 <div className="min-w-0">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-md font-medium text-zinc-400">Current Query</label>
                    {(schema.length > 0 || schemaLoading) && (
                      <button
                        type="button"
                        onClick={() => setIsColumnBrowserCollapsed(!isColumnBrowserCollapsed)}
                        className="flex items-center gap-1.5 text-zinc-400 hover:text-zinc-300 transition-colors"
                        title={isColumnBrowserCollapsed ? "Expand column browser" : "Collapse column browser"}
                      >
                        <span className="text-xs font-medium">Show/Hide Column Browser</span>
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
                          className={`transition-transform ${isColumnBrowserCollapsed ? 'rotate-180' : ''}`}
                        >
                          <polyline points="6 9 12 15 18 9"></polyline>
                        </svg>
                      </button>
                    )}
                  </div>
                  
                  {/* Horizontal Column Browser - Minimal Design */}
                  {(schema.length > 0 || schemaLoading) && !isColumnBrowserCollapsed && (
                    <div className="mb-2 border border-zinc-700 rounded-lg bg-zinc-900/50 p-2 min-w-0 overflow-hidden">
                      {/* Top Row: Auto/All Columns + Search + Filter */}
                      <div className="flex items-center gap-2 mb-2 min-w-0 overflow-hidden">
                        {/* Auto / All Columns Buttons */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setColumnMode("auto")}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-all flex items-center gap-1 ${
                              columnMode === "auto"
                                ? "bg-zinc-700 text-white"
                                : "bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-300"
                            }`}
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <polyline points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polyline>
                            </svg>
                            Auto
                          </button>
                          <button
                            type="button"
                            onClick={() => setColumnMode("all")}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-all ${
                              columnMode === "all"
                                ? "bg-zinc-700 text-white"
                                : "bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-300"
                            }`}
                          >
                            All Columns
                          </button>
                        </div>
                        
                        {/* Search */}
                        <div className="flex items-center gap-1.5 shrink-0 bg-zinc-800 border border-zinc-700 rounded px-2 py-1 min-w-0">
                          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-zinc-500 shrink-0">
                            <circle cx="11" cy="11" r="8"></circle>
                            <path d="m21 21-4.35-4.35"></path>
                          </svg>
                          <input
                            type="text"
                            placeholder="Search..."
                            value={columnSearchQuery}
                            onChange={(e) => setColumnSearchQuery(e.target.value)}
                            disabled={schemaLoading}
                            className="w-24 min-w-0 bg-transparent text-xs text-white placeholder-zinc-500 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
                          />
                        </div>
                        
                        {/* Table Filter */}
                        <select
                          value={selectedTableFilter}
                          onChange={(e) => setSelectedTableFilter(e.target.value)}
                          disabled={schemaLoading}
                          className="bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                        >
                          <option value="all">All Tables</option>
                          {schema.map((table) => (
                            <option key={table.tableName} value={table.tableName}>
                              {formatColumnNameForDisplay(table.tableName)}
                            </option>
                          ))}
                        </select>
                        
                        {/* Divider */}
                        <div className="h-5 w-px bg-zinc-700 shrink-0"></div>
                      </div>

                      {/* Horizontal Scrollable Columns with Categories */}
                      <div 
                        className="min-w-0 overflow-x-auto flex items-center gap-2 py-1 column-scroll"
                        style={{
                          scrollbarWidth: 'thin',
                          scrollbarColor: '#3f3f46 transparent'
                        }}
                      >
                        {(() => {
                          // Parse selected columns from query
                          const includeColumnsPrefix = "Include Columns: ";
                          const includeColumnsIndex = query.indexOf(includeColumnsPrefix);
                          const selectedColumns = new Set<string>();
                          
                          if (includeColumnsIndex !== -1) {
                            const afterPrefix = query.substring(includeColumnsIndex + includeColumnsPrefix.length);
                            const lineBreakIndex = afterPrefix.search(/[\n\r]/);
                            const columnsText = lineBreakIndex !== -1 
                              ? afterPrefix.substring(0, lineBreakIndex)
                              : afterPrefix;
                            
                            columnsText
                              .split(',')
                              .map(col => col.trim())
                              .filter(col => col.length > 0)
                              .forEach(col => selectedColumns.add(col));
                          }

                          // Group columns by table name
                          const columnsByTable: Record<string, Array<{ tableName: string; column: { name: string; type: string; nullable: boolean } }>> = {};

                          // Add schema columns grouped by table
                          schema
                            .filter(table => selectedTableFilter === "all" || table.tableName === selectedTableFilter)
                            .forEach(table => {
                              if (!columnsByTable[table.tableName]) {
                                columnsByTable[table.tableName] = [];
                              }
                              table.columns
                                .filter(col => !columnSearchQuery || col.name.toLowerCase().includes(columnSearchQuery.toLowerCase()))
                                .forEach(col => {
                                  columnsByTable[table.tableName].push({ tableName: table.tableName, column: col });
                                });
                            });

                          // Add calculated fields as a separate group
                          const calculatedColumns: Array<{ tableName: string; column: { name: string; type: string; nullable: boolean } }> = [];
                          calculatedFields
                            .filter(field => !columnSearchQuery || field.displayName.toLowerCase().includes(columnSearchQuery.toLowerCase()))
                            .forEach(field => {
                              calculatedColumns.push({
                                tableName: "calculated",
                                column: { name: field.name, type: "calculated", nullable: false }
                              });
                            });

                          if (schemaLoading) {
                            return (
                              <div className="flex items-center gap-2 px-2">
                                <svg className="animate-spin h-3 w-3 text-blue-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                </svg>
                                <span className="text-xs text-zinc-500">Loading columns...</span>
                              </div>
                            );
                          }

                          // Flatten all columns with table info for horizontal display
                          const allColumns: Array<{ tableName: string; column: { name: string; type: string; nullable: boolean }; displayTableName: string; categoryColor: string }> = [];
                          
                          // Add table columns
                          Object.keys(columnsByTable).sort().forEach(tableName => {
                            // Determine category color based on table name (use first column if available)
                            const firstColumn = columnsByTable[tableName][0]?.column;
                            const category = firstColumn ? getColumnCategory(tableName, firstColumn.name) : "constituents";
                            const categoryColor = getCategoryColor(category);
                            columnsByTable[tableName].forEach(item => {
                              allColumns.push({
                                ...item,
                                displayTableName: formatColumnNameForDisplay(tableName),
                                categoryColor
                              });
                            });
                          });

                          // Add calculated fields at the end
                          if (calculatedColumns.length > 0) {
                            calculatedColumns.forEach(item => {
                              allColumns.push({
                                ...item,
                                displayTableName: getCategoryName("calculated"),
                                categoryColor: getCategoryColor("calculated")
                              });
                            });
                          }

                          // Group by table for display (show table name header, then columns)
                          // eslint-disable-next-line @typescript-eslint/no-explicit-any
                          const result: any[] = [];
                          let lastTableName = "";
                          
                          allColumns.forEach(({ tableName, column, displayTableName, categoryColor }) => {
                            // Add table name header if new table
                            if (displayTableName !== lastTableName) {
                              result.push(
                                <div key={`header-${tableName}`} className="flex items-center gap-1.5 shrink-0 px-2">
                                  <div className={`w-1.5 h-1.5 rounded-full ${categoryColor}`}></div>
                                  <span className="text-xs font-semibold text-zinc-400">{displayTableName}</span>
                                </div>
                              );
                              lastTableName = displayTableName;
                            }
                            
                            const isSelected = selectedColumns.has(column.name);
                            const displayName = tableName === "calculated"
                              ? calculatedFields.find(f => f.name === column.name)?.displayName || formatColumnNameForDisplay(column.name)
                              : formatColumnNameForDisplay(column.name);
                            
                            result.push(
                              <button
                                key={`${tableName}.${column.name}`}
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  insertColumnIntoQuery(column.name);
                                }}
                                className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-all shrink-0 whitespace-nowrap ${
                                  isSelected
                                    ? "bg-zinc-700 border-zinc-600 text-white"
                                    : "bg-zinc-800 border-zinc-700 text-zinc-300 hover:bg-zinc-700 hover:border-zinc-600"
                                }`}
                                title={tableName !== "calculated" ? `${formatColumnNameForDisplay(tableName)} • ${column.type}${column.nullable ? ' • Nullable' : ''}` : "Calculated field"}
                              >
                                {displayName}
                              </button>
                            );
                          });

                          if (result.length === 0) {
                            return <span className="text-xs text-zinc-500 px-2">No columns found</span>;
                          }

                          return result;
                        })()}
                      </div>

                      {/* AI Note */}
                      <p className="mt-1.5 text-[9px] text-zinc-700 text-center">
                        AI may add additional relevant columns to your results to provide better context
                      </p>
                    </div>
                  )}
                  
                   <div className="flex-1 relative flex flex-row items-center gap-2">
                     <input
                      ref={queryInputRef}
                       type="text"
                       value={query}
                       onChange={(e) => {
                         // Strip newlines to keep it single-line
                         const value = e.target.value.replace(/[\n\r]/g, '');
                         setQuery(value);
                       }}
                       placeholder="e.g. Show me the top 10 donors of 2024"
                       className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-4 py-3 pr-12 text-base text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent transition-all"
                       disabled={isLoading}
                       onKeyDown={(e) => {
                         if (e.key === 'Enter') {
                           e.preventDefault();
                           if (query.trim() && !isLoading) {
                             handleQuerySubmit(e as any);
                           }
                         }
                       }}
                     />
                     <button
                       type="submit"
                       disabled={isLoading || !query.trim()}
                       className=" bg-green-600 p-3 hover:bg-green-500 text-white p-2 rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-green-600"
                       title="Search"
                     >
                       {isLoading ? (
                         <svg className="animate-spin h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                           <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                           <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                         </svg>
                       ) : (
                         <svg
                           xmlns="http://www.w3.org/2000/svg"
                           className="h-5 w-5"
                           fill="none"
                           viewBox="0 0 24 24"
                           stroke="currentColor"
                           strokeWidth={2}
                         >
                           <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                         </svg>
                       )}
                     </button>
                   </div>
                 </div>

                 {/* Error Message */}
                 {error && (
                   <div className="bg-destructive/10 border border-destructive/50 rounded-lg p-2 text-destructive text-xs flex items-start gap-2">
                     <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 mt-0.5">
                       <circle cx="12" cy="12" r="10"></circle>
                       <line x1="12" y1="8" x2="12" y2="12"></line>
                       <line x1="12" y1="16" x2="12.01" y2="16"></line>
                     </svg>
                     <span>{error}</span>
                   </div>
                 )}
              </form>
            )}
          </>
        )}
        
        {/* Resizer handle - only show when both ASK SARA and DASHBOARD are expanded */}
        {!isSaraCollapsed && !isDashboardCollapsed && (
          <div
            onMouseDown={(e) => {
              e.preventDefault();
              setIsResizing(true);
            }}
            className="absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-primary/30 bg-transparent transition-colors z-10 group"
            style={{ touchAction: 'none' }}
            title="Drag to resize"
          >
            <div className="absolute right-0 top-1/2 -translate-y-1/2 w-0.5 h-20 bg-border rounded-full group-hover:bg-primary group-hover:w-1 transition-all" />
          </div>
        )}
      </section>

      {/* Middle Section - CREATE DASHBOARD */}
      <section 
        className={`${isDashboardCollapsed ? 'w-0 md:w-20 shrink-0' : 'flex-1 min-w-0'} flex flex-col overflow-hidden transition-all duration-300 border-r border-border`}
      >
        <div className="p-5 border-b border-border  flex flex-col shrink-0">
          {!isDashboardCollapsed ? (
            <>
              <div className="flex   items-center justify-between ">
                <h2 className="text-lg font-semibold">CREATE DASHBOARD</h2>
                <button
                  onClick={() => handleDashboardCollapse(true)}
                  className="text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background rounded px-2 py-1"
                  title="Collapse Dashboard"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="13 7 18 12 13 17"></polyline>
                    <polyline points="6 7 11 12 6 17"></polyline>
                  </svg>
                </button>
              </div>
              
              {/* Tabs */}
              <div className="flex -mx-5 -mb-5 px-3 shrink-0 bg-zinc-900/20">
                <button
                  onClick={() => setDashboardTab("create")}
                  className={`px-3 py-2.5 font-medium border-b-2 transition-all flex items-center gap-1.5 ${
                    dashboardTab === "create"
                      ? "border-green-500 text-white bg-zinc-900/50"
                      : "border-transparent text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900/30"
                  }`}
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
                    <path d="M12 5v14M5 12h14"></path>
                  </svg>
                  <span className="text-xs">Create</span>
                </button>
                <button
                  onClick={() => setDashboardTab("saved")}
                  className={`px-3 py-2.5 font-medium border-b-2 transition-all flex items-center gap-1.5 ${
                    dashboardTab === "saved"
                      ? "border-green-500 text-white bg-zinc-900/50"
                      : "border-transparent text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900/30"
                  }`}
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
                    <rect x="3" y="3" width="7" height="7"></rect>
                    <rect x="14" y="3" width="7" height="7"></rect>
                    <rect x="14" y="14" width="7" height="7"></rect>
                    <rect x="3" y="14" width="7" height="7"></rect>
                  </svg>
                  <span className="text-xs">Saved</span>
                </button>
              </div>
            </>
          ) : (
            <button
              onClick={() => handleDashboardCollapse(false)}
              className="text-zinc-400 hover:text-white transition-colors mx-auto rotate-90"
              title="Expand Dashboard"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="3" width="7" height="7"></rect>
                <rect x="14" y="3" width="7" height="7"></rect>
                <rect x="14" y="14" width="7" height="7"></rect>
                <rect x="3" y="14" width="7" height="7"></rect>
              </svg>
            </button>
          )}
        </div>

        {!isDashboardCollapsed && (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {dashboardTab === "create" ? (
              <>
                {/* Action buttons when editing */}
                {editingDashboardId && (
                  <div className="p-4 border-b border-zinc-800 flex items-center justify-between shrink-0 bg-zinc-900/30">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-zinc-400">Editing:</span>
                      <span className="text-sm text-white font-medium">{dashboardTitle || "Untitled Dashboard"}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleNewDashboard}
                        className="text-xs text-zinc-400 hover:text-white transition-colors flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-zinc-800"
                        title="New Dashboard"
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
                          <path d="M12 5v14M5 12h14"></path>
                        </svg>
                        New
                      </button>
                      <button
                        onClick={handleDeleteDashboard}
                        disabled={isDeletingDashboard}
                        className="text-xs text-red-400 hover:text-red-300 transition-colors flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-zinc-800 disabled:opacity-50 disabled:cursor-not-allowed"
                        title="Delete Dashboard"
                      >
                        {isDeletingDashboard ? (
                          <>
                            <svg className="animate-spin h-3.5 w-3.5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                            </svg>
                            Deleting...
                          </>
                        ) : (
                          <>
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
                              <polyline points="3 6 5 6 21 6"></polyline>
                              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                            </svg>
                            Delete
                          </>
                        )}
                      </button>
                      <button
                        onClick={() => editingDashboardId && handleShareDashboard(editingDashboardId)}
                        disabled={!editingDashboardId || isGeneratingShare}
                        className="text-xs bg-zinc-700 hover:bg-zinc-600 text-white transition-colors flex items-center gap-1.5 px-3 py-1.5 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed font-medium"
                        title="Share Dashboard"
                      >
                        {isGeneratingShare ? (
                          <>
                            <svg className="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                            </svg>
                            Sharing...
                          </>
                        ) : (
                          <>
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
                              <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"></path>
                              <polyline points="16 6 12 2 8 6"></polyline>
                              <line x1="12" y1="2" x2="12" y2="15"></line>
                            </svg>
                            Share
                          </>
                        )}
                      </button>
                      <button
                        onClick={editingDashboardId ? handleUpdateDashboard : handleSaveDashboard}
                        disabled={isSavingDashboard || !dashboardTitle.trim() || dashboardWidgets.length === 0}
                        className="text-xs bg-green-600 hover:bg-green-700 text-white transition-colors flex items-center gap-1.5 px-3 py-1.5 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed font-medium"
                        title={editingDashboardId ? "Update Dashboard" : "Save Dashboard"}
                      >
                        {isSavingDashboard ? (
                          <>
                            <svg className="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                            </svg>
                            {editingDashboardId ? "Updating..." : "Saving..."}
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
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path>
                              <polyline points="17 21 17 13 7 13 7 21"></polyline>
                              <polyline points="7 3 7 8 15 8"></polyline>
                            </svg>
                            {editingDashboardId ? "Update" : "Save Dashboard"}
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {/* Action buttons when creating new */}
                {!editingDashboardId && (
                  <div className="p-4 border-b border-zinc-800 flex items-center justify-between shrink-0 bg-zinc-900/30">
                    <p className="text-xs text-zinc-400">
                      Drag responses from Ask SARA to create your custom dashboard
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleClearDashboard}
                        disabled={dashboardWidgets.length === 0 && !dashboardTitle.trim()}
                        className="text-xs text-zinc-400 hover:text-red-400 transition-colors flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-zinc-800 disabled:opacity-50 disabled:cursor-not-allowed"
                        title="Clear Dashboard"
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
                          <polyline points="3 6 5 6 21 6"></polyline>
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                        </svg>
                        Clear
                      </button>
                      <button
                        onClick={handleSaveDashboard}
                        disabled={isSavingDashboard || !dashboardTitle.trim() || dashboardWidgets.length === 0}
                        className="text-xs bg-green-600 hover:bg-green-700 text-white transition-colors flex items-center gap-1.5 px-3 py-1.5 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed font-medium"
                        title="Save Dashboard"
                      >
                        {isSavingDashboard ? (
                          <>
                            <svg className="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                            </svg>
                            Saving...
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
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path>
                              <polyline points="17 21 17 13 7 13 7 21"></polyline>
                              <polyline points="7 3 7 8 15 8"></polyline>
                            </svg>
                            Save Dashboard
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex-1 min-h-0 overflow-y-auto p-5">
                  <div className="mb-4">
                    <input
                      type="text"
                      placeholder="Untitled Dashboard"
                      value={dashboardTitle}
                      onChange={(e) => setDashboardTitle(e.target.value)}
                      className="w-full bg-transparent border-none border-b border-transparent focus:border-zinc-700 text-lg font-medium text-white placeholder-zinc-500 focus:outline-none focus:ring-0 px-0 py-1 transition-colors"
                    />
                  </div>

            <div
              className={`grid grid-cols-12  gap-3 transition-all duration-200 dashboard-grid ${
                isDragOver ? "bg-green-900/10 border-2 border-green-500 border-dashed rounded-lg scale-[1.01]" : ""
              }`}
              style={{ gridAutoRows: "80px" }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                setIsDragOver(true);
              }}
              onDragLeave={(e) => {
                // Only set drag over to false if we're leaving the grid container itself
                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                const x = e.clientX;
                const y = e.clientY;
                if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) {
                  setIsDragOver(false);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                try {
                  const dragData = JSON.parse(e.dataTransfer.getData("application/json"));
                  
                  // Create a new widget
                  const newWidget = {
                    id: `widget-${Date.now()}-${Math.random()}`,
                    messageIndex: dragData.messageIndex,
                    query: dragData.query,
                    sql: dragData.sql,
                    result: dragData.result,
                    outputType: dragData.outputType,
                    visualizationType: dragData.visualizationType,
                    colSpan: 6, // Default to half width (6 of 12 columns)
                    rowSpan: 4, // Default to 320px height (4 of 80px rows)
                    header: "",
                    notes: "",
                    visibleColumns: dragData.visibleColumns, // Preserve column selection
                    columnOrder: dragData.columnOrder, // Preserve column order
                    sortState: dragData.sortState, // Preserve sort state
                  };
                  
                  setDashboardWidgets([...dashboardWidgets, newWidget]);
                } catch (error) {
                  console.error("Failed to handle drop:", error);
                }
              }}
            >
              {dashboardWidgets.length === 0 ? (
                <div className="col-span-12 h-auto row-span-8 border-2 border-dashed border-zinc-700 rounded-xl p-12 flex items-center justify-center text-zinc-500 hover:border-zinc-600 transition-colors">
                  <div className="text-center max-w-md">
                    <div className="mb-4 flex justify-center">
                      <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-zinc-600">
                        <rect x="3" y="3" width="7" height="7"></rect>
                        <rect x="14" y="3" width="7" height="7"></rect>
                        <rect x="14" y="14" width="7" height="7"></rect>
                        <rect x="3" y="14" width="7" height="7"></rect>
                      </svg>
                    </div>
                    <h3 className="text-lg font-semibold text-zinc-400 mb-2">Start Building Your Dashboard</h3>
                    <p className="text-sm text-zinc-500 mb-4">
                      Ask SARA a question and drag the results here to create your custom dashboard
                    </p>
                    <div className="flex items-center justify-center gap-2 text-xs text-zinc-600">
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                        <polyline points="17 8 12 3 7 8"></polyline>
                        <line x1="12" y1="3" x2="12" y2="15"></line>
                      </svg>
                      <span>Drag and drop visualizations from ASK SARA</span>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                {dashboardWidgets.map((widget) => {
                  let parsedData: any[] = [];
                  try {
                    parsedData = JSON.parse(widget.result);
                  } catch {
                    return null;
                  }

                  // Resize handlers - supports all edges and corners
                  const handleResizeStart = (e: React.MouseEvent, direction: 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw') => {
                    e.preventDefault();
                    e.stopPropagation();
                    setResizingWidget(widget.id);
                    
                    const startX = e.clientX;
                    const startY = e.clientY;
                    const startColSpan = widget.colSpan;
                    const startRowSpan = widget.rowSpan;
                    const gridElement = (e.currentTarget as HTMLElement).closest('.dashboard-grid') as HTMLElement;
                    if (!gridElement) return;
                    
                    const gridRect = gridElement.getBoundingClientRect();
                    const computedStyle = window.getComputedStyle(gridElement);
                    const gapValue = computedStyle.gap || computedStyle.columnGap || '12px';
                    const gap = parseInt(gapValue) || 12; // gap-3 = 12px
                    // 12 columns with 11 gaps between them
                    const cellWidth = (gridRect.width - (gap * 11)) / 12;
                    const cellHeight = 80; // gridAutoRows: 80px
                    
                    let rafId: number | null = null;
                    
                    const handleMouseMove = (moveEvent: MouseEvent) => {
                      // Cancel previous frame if pending
                      if (rafId !== null) {
                        cancelAnimationFrame(rafId);
                      }
                      
                      // Schedule update for next frame
                      rafId = requestAnimationFrame(() => {
                        const deltaX = moveEvent.clientX - startX;
                        const deltaY = moveEvent.clientY - startY;
                        
                        // Calculate new spans based on direction
                        let colSpanFloat = startColSpan;
                        let rowSpanFloat = startRowSpan;
                        
                        // Handle horizontal resizing
                        if (direction.includes('e')) {
                          // Resize from right (east)
                          colSpanFloat = startColSpan + deltaX / cellWidth;
                        } else if (direction.includes('w')) {
                          // Resize from left (west)
                          colSpanFloat = startColSpan - deltaX / cellWidth;
                        }
                        
                        // Handle vertical resizing
                        if (direction.includes('s')) {
                          // Resize from bottom (south)
                          rowSpanFloat = startRowSpan + deltaY / cellHeight;
                        } else if (direction.includes('n')) {
                          // Resize from top (north)
                          rowSpanFloat = startRowSpan - deltaY / cellHeight;
                        }
                        
                        // Round to nearest integer for grid alignment
                        let newColSpan = Math.round(colSpanFloat);
                        let newRowSpan = Math.round(rowSpanFloat);
                        
                        // Clamp to valid ranges (12 columns, 20 rows max)
                        newColSpan = Math.max(1, Math.min(12, newColSpan));
                        newRowSpan = Math.max(1, Math.min(20, newRowSpan));
                        
                        // Only update if changed
                        setDashboardWidgets(prev => {
                          const current = prev.find(w => w.id === widget.id);
                          if (current && (current.colSpan !== newColSpan || current.rowSpan !== newRowSpan)) {
                            return prev.map(w => 
                              w.id === widget.id 
                                ? { ...w, colSpan: newColSpan, rowSpan: newRowSpan }
                                : w
                            );
                          }
                          return prev;
                        });
                      });
                    };
                    
                    const handleMouseUp = () => {
                      setResizingWidget(null);
                      if (rafId !== null) {
                        cancelAnimationFrame(rafId);
                        rafId = null;
                      }
                      document.removeEventListener('mousemove', handleMouseMove);
                      document.removeEventListener('mouseup', handleMouseUp);
                      
                      // Final snap to grid on mouse up
                      setDashboardWidgets(prev => prev.map(w => {
                        if (w.id === widget.id) {
                          return {
                            ...w,
                            colSpan: Math.round(w.colSpan),
                            rowSpan: Math.round(w.rowSpan),
                          };
                        }
                        return w;
                      }));
                    };
                    
                    document.addEventListener('mousemove', handleMouseMove, { passive: true });
                    document.addEventListener('mouseup', handleMouseUp);
                  };

                  return (
                    <div
                      key={widget.id}
                      className="border border-zinc-800 rounded-lg bg-zinc-900/50 p-4 flex flex-col overflow-hidden group relative transition-all duration-200 hover:border-zinc-700 hover:shadow-lg hover:shadow-zinc-900/50"
                      style={{
                        gridColumn: `span ${widget.colSpan}`,
                        gridRow: `span ${widget.rowSpan}`,
                        transition: resizingWidget === widget.id ? 'none' : 'grid-column 0.2s ease-out, grid-row 0.2s ease-out',
                      }}
                      onMouseLeave={() => {
                        setShowWidgetMenu(null);
                      }}
                    >
                      {/* Widget header input */}
                      <div className="mb-1.5 shrink-0 flex items-center gap-2">
                        <input
                          type="text"
                          placeholder="Widget Title"
                          value={widget.header}
                          onChange={(e) => {
                            setDashboardWidgets(prev => prev.map(w => 
                              w.id === widget.id ? { ...w, header: e.target.value } : w
                            ));
                          }}
                          className="flex-1 bg-transparent border-none text-xs font-medium text-white placeholder-zinc-500 focus:outline-none focus:ring-0 p-0"
                          onClick={(e) => e.stopPropagation()}
                        />
                        {/* Widget actions menu */}
                        <div className="relative widget-menu-container">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setShowWidgetMenu(showWidgetMenu === widget.id ? null : widget.id);
                            }}
                            className="opacity-0 group-hover:opacity-100 text-zinc-500 hover:text-zinc-300 transition-opacity p-1"
                            title="Widget options"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <circle cx="12" cy="12" r="1"></circle>
                              <circle cx="12" cy="5" r="1"></circle>
                              <circle cx="12" cy="19" r="1"></circle>
                            </svg>
                          </button>
                          {showWidgetMenu === widget.id && (
                            <div className="absolute right-0 top-6 bg-zinc-800 border border-zinc-700 rounded-lg shadow-xl z-20 min-w-[140px] transition-all">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const widgetToDuplicate = dashboardWidgets.find(w => w.id === widget.id);
                                  if (widgetToDuplicate) {
                                    const newWidget = {
                                      ...widgetToDuplicate,
                                      id: `widget-${Date.now()}-${Math.random()}`,
                                      header: widgetToDuplicate.header ? `${widgetToDuplicate.header} (Copy)` : "",
                                    };
                                    setDashboardWidgets([...dashboardWidgets, newWidget]);
                                  }
                                  setShowWidgetMenu(null);
                                }}
                                className="w-full text-left px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-700 transition-colors flex items-center gap-2"
                              >
                                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                                </svg>
                                Duplicate
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDashboardWidgets(dashboardWidgets.filter(w => w.id !== widget.id));
                                  setShowWidgetMenu(null);
                                }}
                                className="w-full text-left px-3 py-2 text-sm text-red-400 hover:bg-zinc-700 transition-colors flex items-center gap-2"
                              >
                                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                  <polyline points="3 6 5 6 21 6"></polyline>
                                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                                </svg>
                                Delete
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Widget content */}
                      <div className="flex-1 overflow-auto">
                        {widget.visualizationType === "table" && (
                          <div className="border border-border rounded-lg overflow-hidden h-full flex flex-col bg-card shadow-sm">
                            <TableWithPagination 
                              data={parsedData} 
                              initialRows={15}
                              initialVisibleColumns={widget.visibleColumns}
                              initialColumnOrder={widget.columnOrder}
                              initialSortState={widget.sortState}
                            />
                          </div>
                        )}

                        {widget.visualizationType === "bar_chart" && (
                          <div className="border border-border rounded-lg p-2 h-full flex flex-col bg-card shadow-sm">
                            <div className="bg-muted/30 rounded p-2 flex-1 min-h-0">
                              {(() => {
                                try {
                                  const chartDataInfo = prepareChartData(parsedData, "bar");
                                  return (
                                    <div className="h-full w-full">
                                      <Bar
                                        data={chartDataInfo}
                                        options={getBarChartOptions()}
                                      />
                                    </div>
                                  );
                                } catch (e) {
                                  console.error("Bar chart error:", e);
                                  return <p className="text-zinc-500 text-center py-4 text-xs">Unable to render chart</p>;
                                }
                              })()}
                            </div>
                          </div>
                        )}

                        {widget.visualizationType === "pie_chart" && (
                          <div className="border border-zinc-800 rounded-lg p-2 h-full flex flex-col">
                            <div className="bg-zinc-900/30 rounded p-2 flex-1 min-h-0 flex items-center justify-center">
                              {(() => {
                                try {
                                  const chartData = prepareChartData(parsedData, "pie");
                                  return (
                                    <div className="h-full w-full flex items-center justify-center">
                                      <Pie
                                        data={chartData}
                                        options={{
                                          responsive: true,
                                          maintainAspectRatio: false,
                                          plugins: {
                                            legend: {
                                              position: 'right',
                                              labels: { color: '#9ca3af', font: { size: 10 } },
                                            },
                                            title: { display: false },
                                          },
                                        }}
                                      />
                                    </div>
                                  );
                                } catch {
                                  return <p className="text-zinc-500 text-center py-4 text-xs">Unable to render chart</p>;
                                }
                              })()}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Notes section */}
                      <div className="shrink-0 mt-1 border-t border-zinc-800 pt-1">
                        <textarea
                          placeholder="Add notes..."
                          value={widget.notes || ""}
                          onChange={(e) => {
                            setDashboardWidgets(prev => prev.map(w => 
                              w.id === widget.id ? { ...w, notes: e.target.value } : w
                            ));
                          }}
                          className="w-full bg-transparent border-none text-[10px] text-zinc-400 placeholder-zinc-600 focus:outline-none focus:ring-0 resize-none"
                          rows={1}
                          onClick={(e) => e.stopPropagation()}
                          onFocus={(e) => {
                            e.target.rows = 2;
                          }}
                          onBlur={(e) => {
                            if (!widget.notes) {
                              e.target.rows = 1;
                            }
                          }}
                        />
                      </div>


                      {/* Resize handles - all edges and corners */}
                      {/* Top edge */}
                      <div
                        onMouseDown={(e) => handleResizeStart(e, 'n')}
                        className={`absolute top-0 left-0 right-0 h-2 cursor-ns-resize opacity-0 group-hover:opacity-100 transition-all ${
                          resizingWidget === widget.id ? 'opacity-100' : ''
                        } hover:bg-green-500/20`}
                        title="Resize from top"
                      />
                      
                      {/* Right edge */}
                      <div
                        onMouseDown={(e) => handleResizeStart(e, 'e')}
                        className={`absolute top-0 right-0 bottom-0 w-2 cursor-ew-resize opacity-0 group-hover:opacity-100 transition-all ${
                          resizingWidget === widget.id ? 'opacity-100' : ''
                        } hover:bg-green-500/20`}
                        title="Resize from right"
                      />
                      
                      {/* Bottom edge */}
                      <div
                        onMouseDown={(e) => handleResizeStart(e, 's')}
                        className={`absolute bottom-0 left-0 right-0 h-2 cursor-ns-resize opacity-0 group-hover:opacity-100 transition-all ${
                          resizingWidget === widget.id ? 'opacity-100' : ''
                        } hover:bg-green-500/20`}
                        title="Resize from bottom"
                      />
                      
                      {/* Left edge */}
                      <div
                        onMouseDown={(e) => handleResizeStart(e, 'w')}
                        className={`absolute top-0 left-0 bottom-0 w-2 cursor-ew-resize opacity-0 group-hover:opacity-100 transition-all ${
                          resizingWidget === widget.id ? 'opacity-100' : ''
                        } hover:bg-green-500/20`}
                        title="Resize from left"
                      />
                      
                      {/* Corner handles */}
                      {/* Top-left */}
                      <div
                        onMouseDown={(e) => handleResizeStart(e, 'nw')}
                        className={`absolute top-0 left-0 w-4 h-4 cursor-nwse-resize opacity-0 group-hover:opacity-100 transition-all ${
                          resizingWidget === widget.id ? 'opacity-100' : ''
                        }`}
                        title="Resize from top-left"
                      >
                        <div className="absolute top-0 left-0 w-3 h-3 border-l-2 border-t-2 border-green-500/50 rounded-tl"></div>
                      </div>
                      
                      {/* Top-right */}
                      <div
                        onMouseDown={(e) => handleResizeStart(e, 'ne')}
                        className={`absolute top-0 right-0 w-4 h-4 cursor-nesw-resize opacity-0 group-hover:opacity-100 transition-all ${
                          resizingWidget === widget.id ? 'opacity-100' : ''
                        }`}
                        title="Resize from top-right"
                      >
                        <div className="absolute top-0 right-0 w-3 h-3 border-r-2 border-t-2 border-green-500/50 rounded-tr"></div>
                      </div>
                      
                      {/* Bottom-right */}
                      <div
                        onMouseDown={(e) => handleResizeStart(e, 'se')}
                        className={`absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize opacity-0 group-hover:opacity-100 transition-all ${
                          resizingWidget === widget.id ? 'opacity-100' : ''
                        }`}
                        title="Resize from bottom-right"
                      >
                        <div className="absolute bottom-0 right-0 w-3 h-3 border-r-2 border-b-2 border-green-500/50 rounded-br"></div>
                      </div>
                      
                      {/* Bottom-left */}
                      <div
                        onMouseDown={(e) => handleResizeStart(e, 'sw')}
                        className={`absolute bottom-0 left-0 w-4 h-4 cursor-nesw-resize opacity-0 group-hover:opacity-100 transition-all ${
                          resizingWidget === widget.id ? 'opacity-100' : ''
                        }`}
                        title="Resize from bottom-left"
                      >
                        <div className="absolute bottom-0 left-0 w-3 h-3 border-l-2 border-b-2 border-green-500/50 rounded-bl"></div>
                      </div>
                    </div>
                  );
                })}
                </>
                )}
                {isDragOver && dashboardWidgets.length > 0 && (
                  <div className="col-span-12 border-2 border-dashed border-green-500 rounded-lg p-8 flex items-center justify-center bg-green-900/20 animate-pulse">
                    <div className="flex items-center gap-3 text-green-400">
                      <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                        <polyline points="17 8 12 3 7 8"></polyline>
                        <line x1="12" y1="3" x2="12" y2="15"></line>
                      </svg>
                      <p className="font-medium">Drop here to add widget</p>
                    </div>
                  </div>
                )}
            </div>
                </div>
              </>
            ) : (
              <div className="p-5 flex-1 overflow-y-auto">
                <div className="space-y-2.5">
                  {savedDashboards.length === 0 ? (
                    <div className="text-center py-12">
                      <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-zinc-800/50 mb-3">
                        <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-zinc-400">
                          <rect x="3" y="3" width="7" height="7"></rect>
                          <rect x="14" y="3" width="7" height="7"></rect>
                          <rect x="14" y="14" width="7" height="7"></rect>
                          <rect x="3" y="14" width="7" height="7"></rect>
                        </svg>
                      </div>
                      <p className="text-zinc-400 mb-2 font-medium text-sm">No saved dashboards</p>
                      <p className="text-zinc-500 text-xs mb-4">Create a dashboard to see it here</p>
                    </div>
                  ) : (
                    savedDashboards.map((dashboard) => {
                      const widgetCount = dashboard.widgets ? dashboard.widgets.length : 0;
                      const formatDate = (dateString: string) => {
                        const date = new Date(dateString);
                        return date.toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        });
                      };
                      
                      return (
                        <div
                          key={dashboard.id}
                          onClick={() => loadDashboardForEdit(dashboard.id)}
                          className="border border-zinc-700 rounded-lg p-3 hover:border-zinc-500 hover:bg-zinc-900/30 cursor-pointer transition-all group"
                        >
                          <div className="flex items-start justify-between mb-1.5">
                            <h4 className="font-medium text-sm text-white group-hover:text-green-400 transition-colors">
                              {dashboard.title || "Untitled Dashboard"}
                            </h4>
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleShareDashboard(dashboard.id);
                                }}
                                disabled={isGeneratingShare}
                                className="text-zinc-500 hover:text-zinc-300 transition-colors p-1 rounded hover:bg-zinc-800 disabled:opacity-50 disabled:cursor-not-allowed"
                                title="Share Dashboard"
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
                                  <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"></path>
                                  <polyline points="16 6 12 2 8 6"></polyline>
                                  <line x1="12" y1="2" x2="12" y2="15"></line>
                                </svg>
                              </button>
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
                                className="text-zinc-600 group-hover:text-zinc-400 transition-colors"
                              >
                                <polyline points="9 18 15 12 9 6"></polyline>
                              </svg>
                            </div>
                          </div>
                          <div className="flex items-center gap-4 text-[10px] text-zinc-500">
                            <span>{formatDate(dashboard.updatedAt)}</span>
                            <span>•</span>
                            <span>{widgetCount} {widgetCount === 1 ? "widget" : "widgets"}</span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Right Section - SCHEMA DETAILS */}
      <section className={`${isSchemaCollapsed ? 'w-16' : 'w-80'} border-l border-zinc-800 flex flex-col transition-all duration-300 shrink-0`}>
        <div className="p-4 border-b border-zinc-800 flex items-center justify-between shrink-0">
          {!isSchemaCollapsed ? (
            <>
              <h2 className="text-lg font-semibold">SCHEMA DETAILS</h2>
              <button
                onClick={() => handleSchemaCollapse(true)}
                className="text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background rounded px-2 py-1"
                title="Collapse Schema Details"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="13 7 18 12 13 17"></polyline>
                  <polyline points="6 7 11 12 6 17"></polyline>
                </svg>
              </button>
            </>
          ) : (
            <button
              onClick={() => handleSchemaCollapse(false)}
              className="text-zinc-400 hover:text-white transition-colors mx-auto"
              title="Expand Schema Details"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="11 17 6 12 11 7"></polyline>
                <polyline points="18 17 13 12 18 7"></polyline>
              </svg>
            </button>
          )}
        </div>

        {!isSchemaCollapsed && (
          <div className="flex-1 overflow-y-auto p-4">
            {selectedDataSource && dataSources.length > 0 && (
              <div className="mb-4">
                <label className="text-xs text-zinc-400 mb-2 block font-medium">Data Source:</label>
                <div className="bg-zinc-900 border border-zinc-700 rounded-md px-3 py-2 text-sm font-medium">
                  {dataSources.find((ds) => ds.id === selectedDataSource)?.name || "None"}
                </div>
              </div>
            )}

            {schemaLoading ? (
              <div className="flex items-center justify-center py-8">
                <div className="text-zinc-500 text-sm">Loading schema...</div>
              </div>
            ) : schema.length > 0 ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between mb-3">
                  <div className="text-xs text-zinc-400 font-medium">
                    Tables ({schema.length})
                  </div>
                  <div className="flex gap-1">
                    <button
                      onClick={expandAllTables}
                      className="text-[10px] text-zinc-500 hover:text-zinc-300 px-2 py-1 rounded transition-colors"
                      title="Expand All"
                    >
                      Expand All
                    </button>
                    <span className="text-zinc-700">|</span>
                    <button
                      onClick={collapseAllTables}
                      className="text-[10px] text-zinc-500 hover:text-zinc-300 px-2 py-1 rounded transition-colors"
                      title="Collapse All"
                    >
                      Collapse All
                    </button>
                  </div>
                </div>
                {schema.map((table) => {
                  const isExpanded = expandedTables.has(table.tableName);
                  return (
                    <div
                      key={table.tableName}
                      className="border border-zinc-800 rounded-lg overflow-hidden bg-zinc-900/30"
                    >
                      <button
                        onClick={() => toggleTable(table.tableName)}
                        className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-zinc-800/50 transition-colors text-left"
                      >
                        <div className="flex items-center gap-2 flex-1 min-w-0">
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
                            className={`text-zinc-500 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
                          >
                            <polyline points="9 18 15 12 9 6"></polyline>
                          </svg>
                          <span className="text-sm font-medium text-zinc-300 truncate">
                            {table.tableName}
                          </span>
                          <span className="text-xs text-zinc-600 ml-auto">
                            {table.columns.length} cols
                          </span>
                        </div>
                      </button>
                      {isExpanded && (
                        <div className="border-t border-zinc-800 bg-zinc-900/50">
                          <div className="px-3 py-2 space-y-1.5 max-h-64 overflow-y-auto">
                            {table.columns.map((column) => (
                              <div
                                key={column.name}
                                className="flex items-start gap-2 text-xs py-1.5 px-2 rounded hover:bg-zinc-800/50 transition-colors"
                              >
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="font-medium text-zinc-200 truncate">
                                      {column.name}
                                    </span>
                                    <span className="text-zinc-600 text-[10px] shrink-0">
                                      {column.type}
                                    </span>
                                    {!column.nullable && (
                                      <span className="text-[10px] text-green-400 shrink-0">NOT NULL</span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : dataSources.length === 0 ? (
              <div className="text-center py-8">
                <p className="text-zinc-500 mb-4 text-sm">No data sources available</p>
                <a
                  href="/data-sources"
                  className="text-green-500 hover:text-green-400 text-sm"
                >
                  Add a data source
                </a>
              </div>
            ) : selectedDataSource ? (
              <div className="text-center py-8">
                <p className="text-zinc-500 text-sm">No schema available</p>
                <p className="text-zinc-600 text-xs mt-1">Schema may still be loading</p>
              </div>
            ) : null}
          </div>
        )}
      </section>
      </div>
    </div>

      {/* Share Modal */}
      {showShareModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowShareModal(false)}>
          <div className="bg-zinc-900 border border-zinc-700 rounded-lg p-6 max-w-md w-full mx-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-white">Share Dashboard</h3>
              <button
                onClick={() => setShowShareModal(false)}
                className="text-zinc-400 hover:text-white transition-colors"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>
            <p className="text-sm text-zinc-400 mb-4">
              Share this view-only link with others. Anyone with this link can view your dashboard.
            </p>
            <div className="flex items-center gap-2 mb-4">
              <input
                type="text"
                value={shareUrl}
                readOnly
                className="flex-1 bg-zinc-800 border border-zinc-700 rounded-md px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent"
              />
              <button
                onClick={() => {
                  navigator.clipboard.writeText(shareUrl);
                  toast.success("Link copied to clipboard!");
                }}
                className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-md text-sm font-medium transition-colors flex items-center gap-2"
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
                  <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path>
                  <rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect>
                </svg>
                Copy
              </button>
            </div>
            <div className="flex justify-end">
              <button
                onClick={() => setShowShareModal(false)}
                className="px-4 py-2 text-sm text-zinc-400 hover:text-white transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function formatRAGOutput(content: string) {
  if (!content) return content;

  // Split by double newlines to preserve paragraphs
  const paragraphs = content.split(/\n\n+/);
  
  return (
    <div className="space-y-3">
      {paragraphs.map((para, idx) => {
        const trimmed = para.trim();
        if (!trimmed) return null;

        // Check if it's a numbered list item (e.g., "1. ", "2. ")
        if (/^\d+\.\s/.test(trimmed)) {
          const listItems = trimmed.split(/\n(?=\d+\.\s)/);
          return (
            <ol key={idx} className="list-decimal list-inside space-y-2 ml-2 text-base">
              {listItems.map((item, itemIdx) => (
                <li key={itemIdx} className="text-zinc-300">
                  {item.replace(/^\d+\.\s/, '')}
                </li>
              ))}
            </ol>
          );
        }

        // Check if it's a bullet list item (e.g., "* ", "- ")
        if (/^[\*\-\•]\s/.test(trimmed)) {
          const listItems = trimmed.split(/\n(?=[\*\-\•]\s)/);
          return (
            <ul key={idx} className="list-disc list-inside space-y-2 ml-2 text-base">
              {listItems.map((item, itemIdx) => (
                <li key={itemIdx} className="text-zinc-300">
                  {item.replace(/^[\*\-\•]\s/, '')}
                </li>
              ))}
            </ul>
          );
        }

        // Check if it's a header (starts with ** or ends with :)
        if (trimmed.startsWith('**') && trimmed.endsWith('**')) {
          return (
            <h4 key={idx} className="font-semibold text-white mt-4 mb-2 first:mt-0 text-lg">
              {trimmed.replace(/\*\*/g, '')}
            </h4>
          );
        }

        // Check if line ends with colon (likely a section header)
        if (trimmed.endsWith(':') && trimmed.length < 100) {
          return (
            <h4 key={idx} className="font-semibold text-white mt-4 mb-2 first:mt-0 text-lg">
              {trimmed}
            </h4>
          );
        }

        // Regular paragraph
        return (
          <p key={idx} className="text-zinc-300 text-base">
            {trimmed.split('\n').map((line, lineIdx, lines) => (
              <span key={lineIdx}>
                {line}
                {lineIdx < lines.length - 1 && <br />}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}

function prepareChartData(data: any[], type: "bar" | "pie") {
  if (!data || data.length === 0) {
    return { labels: [], datasets: [] };
  }

  // Auto-detect label and value columns
  const firstRow = data[0];
  const columns = Object.keys(firstRow);

  // Find numeric columns (excluding IDs which are usually not good for charts)
  const numericColumns = columns.filter((col) => {
    const colLower = col.toLowerCase();
    // Skip ID columns
    if (colLower.includes('id') || colLower === 'id') return false;
    // Check if values are actually numeric
    return data.slice(0, 5).every((row) => {
      const val = row[col];
      return val !== null && val !== '' && !isNaN(Number(val));
    });
  });

  // Find text columns (good for labels) - prefer name, title, category, region, type
  const textColumns = columns.filter((col) => !numericColumns.includes(col));
  
  // Smart label column selection
  const labelColumn = textColumns.find(col => {
    const lower = col.toLowerCase();
    return lower.includes('name') || lower.includes('title') || 
           lower.includes('category') || lower.includes('region') ||
           lower.includes('type') || lower.includes('tier');
  }) || textColumns[0] || columns[0];

  // Smart value column selection - prefer amount, count, total, value
  const valueColumn = numericColumns.find(col => {
    const lower = col.toLowerCase();
    return lower.includes('amount') || lower.includes('total') || 
           lower.includes('count') || lower.includes('value') ||
           lower.includes('donation') || lower.includes('price');
  }) || numericColumns[0] || columns[1] || columns[0];

  // Create shorter labels for better display (limit to 20 chars)
  const labels = data.map((row) => {
    const label = String(row[labelColumn] || 'Unknown');
    return label.length > 20 ? label.substring(0, 17) + '...' : label;
  });
  
  const values = data.map((row) => Number(row[valueColumn]) || 0);

  // Use modern color palette
  const colors = chartColors.primary;

  if (type === "bar") {
    return {
      labels,
      datasets: [
        {
          label: valueColumn,
          data: values,
          backgroundColor: 'rgba(59, 130, 246, 0.8)',
          borderColor: 'rgba(59, 130, 246, 1)',
          borderWidth: 1,
        },
      ],
    };
  } else {
    // Pie chart - use multiple colors
    return {
      labels,
      datasets: [
        {
          label: valueColumn,
          data: values,
          backgroundColor: colors.slice(0, values.length),
          borderColor: colors.slice(0, values.length).map(c => c.replace('0.8', '1')),
          borderWidth: 1,
        },
      ],
    };
  }
}

// Helper function to format numbers with commas
function formatNumber(value: any): string {
  if (value === null || value === undefined || value === '') return '';
  const num = typeof value === 'string' ? parseFloat(value.replace(/[^0-9.-]/g, '')) : Number(value);
  if (isNaN(num)) return String(value);
  return num.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

// Helper function to detect if a column contains numeric/money values
function isNumericColumn(data: any[], column: string): boolean {
  if (data.length === 0) return false;
  const sampleSize = Math.min(10, data.length);
  let numericCount = 0;
  
  for (let i = 0; i < sampleSize; i++) {
    const value = data[i][column];
    if (value === null || value === undefined || value === '') continue;
    const num = typeof value === 'string' ? parseFloat(value.replace(/[^0-9.-]/g, '')) : Number(value);
    if (!isNaN(num)) numericCount++;
  }
  
  // Consider it numeric if at least 70% of sample values are numeric
  return numericCount / sampleSize >= 0.7;
}

// Helper function to detect money/amount columns
function isMoneyColumn(columnName: string, data: any[]): boolean {
  const colLower = columnName.toLowerCase();
  const moneyKeywords = ['amount', 'price', 'cost', 'total', 'sum', 'value', 'donation', 'gift', 'payment', 'fee', 'revenue', 'income'];
  return moneyKeywords.some(keyword => colLower.includes(keyword)) || isNumericColumn(data, columnName);
}

// Helper function to format column names for human readability
function formatColumnName(columnName: string): string {
  if (!columnName) return columnName;
  
  // Check if the entire column name is all caps (excluding numbers and special chars)
  const isAllCaps = columnName === columnName.toUpperCase() && /[A-Z]/.test(columnName);
  
  // Replace underscores and hyphens with spaces
  let formatted = columnName.replace(/[_-]/g, ' ');
  
  // If it's all caps and a single word (no spaces), try to split compound words
  if (isAllCaps && !formatted.includes(' ')) {
    // Common word patterns to split on (e.g., FULLNAME -> FULL NAME, USERID -> USER ID)
    // Split before common word endings/patterns
    formatted = formatted
      .replace(/([A-Z]+)(NAME|ID|DATE|TIME|TYPE|CODE|KEY|VALUE|AMOUNT|COUNT|TOTAL|SUM|AVG|MAX|MIN|STATUS|LEVEL|RATE|SIZE|SORT|ORDER)/g, '$1 $2')
      .replace(/(FULL|FIRST|LAST|MIDDLE|USER|ACCOUNT|CUSTOMER|CLIENT|MEMBER|DONOR|GIFT|PAYMENT|TRANSACTION|ORDER|ITEM|PRODUCT|CATEGORY|GROUP|TEAM|DEPARTMENT|COMPANY|ORGANIZATION)([A-Z]+)/g, '$1 $2');
  }
  
  // Handle camelCase: insert space before capital letters (but not the first one)
  formatted = formatted.replace(/([a-z])([A-Z])/g, '$1 $2');
  
  // Split by spaces and capitalize each word
  const words = formatted.split(/\s+/);
  formatted = words
    .map(word => {
      // If original column was all caps, convert each word to title case
      if (isAllCaps) {
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      }
      // Don't preserve common abbreviations if they're all caps (unless it's a known abbreviation)
      if (word.match(/^[A-Z]{2,}$/)) {
        // Only preserve known abbreviations like ID, API, URL, etc.
        const knownAbbreviations = ['ID', 'API', 'URL', 'HTTP', 'HTTPS', 'SQL', 'XML', 'JSON', 'PDF', 'CSV'];
        if (knownAbbreviations.includes(word)) {
          return word;
        }
        // Otherwise convert to title case
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      }
      // Capitalize first letter, lowercase the rest
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
  
  return formatted.trim();
}

function TableWithPagination({ 
  data, 
  initialRows = 15, 
  initialVisibleColumns,
  initialColumnOrder,
  initialSortState,
  onColumnsChange,
  onColumnOrderChange,
  onSortStateChange
}: { 
  data: any[]; 
  initialRows?: number;
  initialVisibleColumns?: string[];
  initialColumnOrder?: string[];
  initialSortState?: { column: string | null; direction: "asc" | "desc" };
  onColumnsChange?: (columns: string[]) => void;
  onColumnOrderChange?: (order: string[]) => void;
  onSortStateChange?: (state: { column: string | null; direction: "asc" | "desc" }) => void;
}) {
  const [visibleRows, setVisibleRows] = useState(initialRows);
  const increment = 25; // Load 25 more rows at a time

  // Get all columns from all rows (memoized to avoid dependency issues)
  // This ensures we capture all columns even if the first row is missing some
  const allColumns = useMemo(() => {
    if (!data || data.length === 0) return [];
    
    // Collect all unique column names from all rows
    // This handles cases where different rows might have different columns
    const columnSet = new Set<string>();
    data.forEach((row) => {
      if (row && typeof row === 'object' && !Array.isArray(row)) {
        // Get all keys from this row
        const rowKeys = Object.keys(row);
        rowKeys.forEach(key => {
          // Only add valid column names
          if (key && key !== null && key !== undefined && key !== '') {
            columnSet.add(String(key).trim());
          }
        });
      }
    });
    
    // Convert to sorted array for consistent display
    const columns = Array.from(columnSet).sort((a, b) => a.localeCompare(b));
    return columns;
  }, [data]);

  // Column selection state - use memo to derive visible columns
  const [selectedColumns, setSelectedColumns] = useState<string[] | null>(
    initialVisibleColumns || null
  );
  
  // Column order state (for drag-and-drop reordering)
  const [columnOrder, setColumnOrder] = useState<string[]>(initialColumnOrder || []);
  
  // Sorting state
  const [sortColumn, setSortColumn] = useState<string | null>(initialSortState?.column || null);
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">(initialSortState?.direction || "asc");

  // Sync props to state when they change (for dashboard widgets)
  useEffect(() => {
    if (initialColumnOrder && initialColumnOrder.length > 0) {
      // Defer state update to avoid synchronous setState in effect
      requestAnimationFrame(() => {
        setColumnOrder(initialColumnOrder);
      });
    }
  }, [initialColumnOrder]);

  useEffect(() => {
    if (initialSortState) {
      // Defer state update to avoid synchronous setState in effect
      requestAnimationFrame(() => {
        setSortColumn(initialSortState.column);
        setSortDirection(initialSortState.direction);
      });
    }
  }, [initialSortState]);
  
  // Use selected columns if user made a choice, otherwise show all
  const baseVisibleColumns = useMemo(() => {
    if (selectedColumns !== null && selectedColumns.length > 0) {
      // User has made a selection, use it
      return selectedColumns.filter(col => allColumns.includes(col));
    }
    // No selection yet, show all columns
    return allColumns;
  }, [selectedColumns, allColumns]);

  // Apply column order if set, otherwise use base order
  const visibleColumns = useMemo(() => {
    if (columnOrder.length > 0 && columnOrder.every(col => baseVisibleColumns.includes(col))) {
      // Use custom order, but filter to only include visible columns
      return columnOrder.filter(col => baseVisibleColumns.includes(col))
        .concat(baseVisibleColumns.filter(col => !columnOrder.includes(col)));
    }
    return baseVisibleColumns;
  }, [columnOrder, baseVisibleColumns]);

  // Sort data if sort column is set (must be before early return)
  const sortedData = useMemo(() => {
    if (!data || data.length === 0) return [];
    if (!sortColumn) return data;
    
    return [...data].sort((a, b) => {
      const aVal = a[sortColumn];
      const bVal = b[sortColumn];
      
      // Handle null/undefined values
      if (aVal === null || aVal === undefined) return 1;
      if (bVal === null || bVal === undefined) return -1;
      
      // Try numeric comparison
      const aNum = typeof aVal === 'string' ? parseFloat(aVal.replace(/[^0-9.-]/g, '')) : Number(aVal);
      const bNum = typeof bVal === 'string' ? parseFloat(bVal.replace(/[^0-9.-]/g, '')) : Number(bVal);
      
      if (!isNaN(aNum) && !isNaN(bNum)) {
        // Both are numeric
        return sortDirection === "asc" ? aNum - bNum : bNum - aNum;
      }
      
      // String comparison
      const aStr = String(aVal).toLowerCase();
      const bStr = String(bVal).toLowerCase();
      if (sortDirection === "asc") {
        return aStr.localeCompare(bStr);
      } else {
        return bStr.localeCompare(aStr);
      }
    });
  }, [data, sortColumn, sortDirection]);

  // Handler for column changes
  const handleColumnsChange = (cols: string[]) => {
    setSelectedColumns(cols);
    // Reset column order when columns change
    setColumnOrder([]);
    onColumnsChange?.(cols); // Notify parent of column changes
  };

  // Drag and drop handlers for column reordering
  const [draggedColumn, setDraggedColumn] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<string | null>(null);

  const handleDragStart = (e: React.DragEvent, column: string) => {
    setDraggedColumn(column);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", column);
  };

  const handleDragOver = (e: React.DragEvent, column: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (draggedColumn && draggedColumn !== column) {
      setDragOverColumn(column);
    }
  };

  const handleDragLeave = () => {
    setDragOverColumn(null);
  };

  const handleDrop = (e: React.DragEvent, targetColumn: string) => {
    e.preventDefault();
    if (!draggedColumn || draggedColumn === targetColumn) {
      setDraggedColumn(null);
      setDragOverColumn(null);
      return;
    }

    const newOrder = [...visibleColumns];
    const draggedIndex = newOrder.indexOf(draggedColumn);
    const targetIndex = newOrder.indexOf(targetColumn);

    // Remove dragged column from its position
    newOrder.splice(draggedIndex, 1);
    // Insert at target position
    newOrder.splice(targetIndex, 0, draggedColumn);

    setColumnOrder(newOrder);
    onColumnOrderChange?.(newOrder); // Notify parent of column order change
    setDraggedColumn(null);
    setDragOverColumn(null);
  };

  // Sort handler
  const handleSort = (column: string) => {
    let newSortColumn: string | null;
    let newSortDirection: "asc" | "desc";
    
    if (sortColumn === column) {
      // Toggle direction if clicking same column
      if (sortDirection === "asc") {
        newSortDirection = "desc";
        newSortColumn = column;
      } else {
        // Third click: unsort
        newSortColumn = null;
        newSortDirection = "asc";
      }
    } else {
      // New column, start with ascending
      newSortColumn = column;
      newSortDirection = "asc";
    }
    
    setSortColumn(newSortColumn);
    setSortDirection(newSortDirection);
    onSortStateChange?.({ column: newSortColumn, direction: newSortDirection }); // Notify parent of sort change
  };

  if (!data || data.length === 0) {
    return <p className="text-muted-foreground p-4 text-sm">No data available</p>;
  }

  const displayData = sortedData.slice(0, visibleRows);
  const hasMore = sortedData.length > visibleRows;
  const remainingRows = sortedData.length - visibleRows;
  const isExpanded = visibleRows > initialRows;

  const handleLoadMore = () => {
    setVisibleRows(prev => Math.min(prev + increment, sortedData.length));
  };

  const handleShowAll = () => {
    setVisibleRows(sortedData.length);
  };

  const handleShowLess = () => {
    setVisibleRows(initialRows);
  };

  const formatCellValue = (value: any, column: string): string => {
    if (value === null || value === undefined || value === '') return '';
    
    // Format money/numeric columns
    if (isMoneyColumn(column, data)) {
      return formatNumber(value);
    }
    
    return String(value);
  };

  return (
    <div className="flex flex-col h-full">
      {/* Column Selector */}
      <div className="flex items-center justify-between p-2 bg-muted/50 border-b border-border shrink-0">
        <div className="text-xs text-muted-foreground">
          {sortedData.length} {sortedData.length === 1 ? 'row' : 'rows'} × {visibleColumns.length} {visibleColumns.length === 1 ? 'column' : 'columns'}
          {sortColumn && (
            <span className="ml-2 text-primary">
              (sorted by {formatColumnName(sortColumn)} {sortDirection === "asc" ? "↑" : "↓"})
            </span>
          )}
        </div>
        <ColumnSelector
          availableColumns={allColumns}
          visibleColumns={visibleColumns}
          onColumnsChange={handleColumnsChange}
          formatColumnName={formatColumnName}
        />
      </div>

      <div className="overflow-auto flex-1 min-h-0">
        <table className="w-full" style={{ fontSize: '0.8125rem' }}>
          <thead className="bg-muted sticky top-0 z-10">
            <tr className="border-b border-border">
              {visibleColumns.map((col) => (
                <th
                  key={col}
                  draggable
                  onDragStart={(e) => handleDragStart(e, col)}
                  onDragOver={(e) => handleDragOver(e, col)}
                  onDragLeave={handleDragLeave}
                  onDrop={(e) => handleDrop(e, col)}
                  onClick={() => handleSort(col)}
                  className={`text-left p-2 font-medium text-foreground cursor-pointer select-none transition-colors ${
                    dragOverColumn === col ? 'bg-primary/20' : ''
                  } ${draggedColumn === col ? 'opacity-50' : ''} ${
                    sortColumn === col ? 'bg-primary/10' : 'hover:bg-muted/80'
                  }`}
                  style={{ fontSize: '0.8125rem' }}
                  title="Click to sort, drag to reorder"
                >
                  <div className="flex items-center gap-1.5">
                    <span>{formatColumnName(col)}</span>
                    {sortColumn === col && (
                      <span className="text-primary">
                        {sortDirection === "asc" ? "↑" : "↓"}
                      </span>
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="text-muted-foreground">
            {displayData.map((row, idx) => (
              <tr key={idx} className="border-b border-border">
                {visibleColumns.map((col) => (
                  <td key={col} className="p-2" style={{ fontSize: '0.8125rem' }}>
                    {formatCellValue(row[col], col)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {hasMore && (
        <div className="p-2 text-xs text-muted-foreground bg-muted border-t border-border flex items-center justify-between gap-2 shrink-0">
          <span className="text-muted-foreground">
            Showing {visibleRows} of {sortedData.length} rows
          </span>
          <div className="flex gap-2">
            {isExpanded && (
              <button
                onClick={handleShowLess}
                className="px-2 py-1 text-xs bg-secondary hover:bg-secondary/80 text-foreground rounded transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
              >
                Show Less
              </button>
            )}
            <button
              onClick={handleLoadMore}
              className="px-2 py-1 text-xs bg-primary hover:bg-primary/90 text-primary-foreground rounded transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
            >
              Load {Math.min(increment, remainingRows)} More
            </button>
            {remainingRows > increment && (
              <button
                onClick={handleShowAll}
                className="px-2 py-1 text-xs bg-secondary hover:bg-secondary/80 text-foreground rounded transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
              >
                Show All
              </button>
            )}
          </div>
        </div>
      )}
      {!hasMore && data.length > initialRows && (
        <div className="p-2 text-xs text-muted-foreground bg-muted border-t border-border flex items-center justify-between gap-2 shrink-0">
          <span className="text-muted-foreground">
            Showing all {data.length} rows
          </span>
          <button
            onClick={handleShowLess}
            className="px-2 py-1 text-xs bg-secondary hover:bg-secondary/80 text-foreground rounded transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
          >
            Show Less
          </button>
        </div>
      )}
    </div>
  );
}

// Keep the old function for backward compatibility in places where we don't need pagination
function renderTable(data: any[], maxRows: number = 15) {
  if (!data || data.length === 0) {
    return <p className="text-zinc-500 p-4 text-sm">No data available</p>;
  }

  const columns = Object.keys(data[0]);
  const displayData = data.slice(0, maxRows);

  const formatCellValue = (value: any, column: string): string => {
    if (value === null || value === undefined || value === '') return '';
    
    // Format money/numeric columns
    if (isMoneyColumn(column, data)) {
      return formatNumber(value);
    }
    
    return String(value);
  };

  return (
    <div className="overflow-x-auto" style={{ fontSize: '0.8125rem' }}>
      <table className="w-full">
        <thead className="bg-zinc-900">
          <tr className="border-b border-zinc-700">
            {columns.map((col) => (
              <th key={col} className="text-left p-2 font-medium text-zinc-300" style={{ fontSize: '0.8125rem' }}>
                {formatColumnName(col)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="text-white">
          {displayData.map((row, idx) => (
            <tr key={idx} className="border-b border-zinc-800">
              {columns.map((col) => (
                <td key={col} className="p-2" style={{ fontSize: '0.8125rem' }}>
                  {formatCellValue(row[col], col)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {data.length > maxRows && (
        <div className="p-2 text-xs text-zinc-500 text-center bg-zinc-900">
          Showing {maxRows} of {data.length} rows
        </div>
      )}
    </div>
  );
}
