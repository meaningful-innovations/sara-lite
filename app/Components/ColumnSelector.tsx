"use client";

import { useState, useRef, useEffect } from "react";

interface ColumnSelectorProps {
  availableColumns: string[];
  visibleColumns: string[];
  onColumnsChange: (columns: string[]) => void;
  formatColumnName?: (col: string) => string;
}

export default function ColumnSelector({
  availableColumns,
  visibleColumns,
  onColumnsChange,
  formatColumnName = (col) => col,
}: ColumnSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [isOpen]);

  const toggleColumn = (column: string) => {
    if (visibleColumns.includes(column)) {
      // Don't allow unchecking if it's the last column
      if (visibleColumns.length === 1) {
        return;
      }
      onColumnsChange(visibleColumns.filter((c) => c !== column));
    } else {
      onColumnsChange([...visibleColumns, column]);
    }
  };

  const selectAll = () => {
    onColumnsChange(availableColumns);
  };

  const clearAll = () => {
    // Keep at least one column
    onColumnsChange([availableColumns[0]]);
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium bg-card hover:bg-accent border border-border rounded-md transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
        aria-label="Select columns"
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
        <span>
          Columns ({visibleColumns.length}/{availableColumns.length})
        </span>
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`transition-transform ${isOpen ? "rotate-180" : ""}`}
        >
          <polyline points="6 9 12 15 18 9"></polyline>
        </svg>
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-72 bg-card border border-border rounded-lg shadow-lg z-50 max-h-96 flex flex-col">
          {/* Header with actions */}
          <div className="flex items-center justify-between p-3 border-b border-border bg-muted/50">
            <span className="text-sm font-medium text-foreground">Select Columns</span>
            <div className="flex gap-2">
              <button
                onClick={selectAll}
                className="text-xs text-primary hover:text-primary/80 font-medium transition-colors"
              >
                All
              </button>
              <span className="text-xs text-muted-foreground">|</span>
              <button
                onClick={clearAll}
                className="text-xs text-muted-foreground hover:text-foreground font-medium transition-colors"
              >
                Clear
              </button>
            </div>
          </div>

          {/* Column list */}
          <div className="overflow-y-auto flex-1 p-2">
            {availableColumns.map((column) => {
              const isVisible = visibleColumns.includes(column);
              const isLastColumn = visibleColumns.length === 1 && isVisible;

              return (
                <label
                  key={column}
                  className={`flex items-center gap-2 p-2 rounded hover:bg-accent cursor-pointer transition-colors ${
                    isLastColumn ? "opacity-50 cursor-not-allowed" : ""
                  }`}
                  title={isLastColumn ? "At least one column must be visible" : ""}
                >
                  <input
                    type="checkbox"
                    checked={isVisible}
                    onChange={() => toggleColumn(column)}
                    disabled={isLastColumn}
                    className="w-4 h-4 rounded border-border text-primary focus:ring-2 focus:ring-primary focus:ring-offset-0 disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                  <span className="text-sm text-foreground flex-1 truncate" title={formatColumnName(column)}>
                    {formatColumnName(column)}
                  </span>
                  {isVisible && (
                    <span className="text-xs text-muted-foreground">
                      {visibleColumns.indexOf(column) + 1}
                    </span>
                  )}
                </label>
              );
            })}
          </div>

          {/* Footer with count */}
          <div className="p-3 border-t border-border bg-muted/50 text-xs text-muted-foreground">
            {visibleColumns.length} of {availableColumns.length} columns selected
          </div>
        </div>
      )}
    </div>
  );
}

