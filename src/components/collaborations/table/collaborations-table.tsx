"use client";

import { useRef, useMemo } from "react";
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Collaboration } from "@/types/collaboration";
import {
  getStatusPriority,
  getProgressPriority,
} from "@/lib/collaboration-utils";
import { type TablePreferences } from "@/types/table";
import { isColumnVisible, getSortIcon } from "@/lib/table-utils";
import { COLLABORATION_FIELDS } from "@/config/collaboration-fields";
import { CollaborationsTableRow } from "@/components/collaborations/table/collaborations-table-row";
import { useVirtualizedCollaborations } from "@/hooks/collaborations/use-virtualized-collaborations";

interface VirtualizedCollaborationListProps {
  collaborations: (Collaboration & {
    companyName?: string;
    projectName?: string;
    contactName?: string;
  })[];
  searchQuery: string;
  tablePreferences: TablePreferences;
  onEdit?: (collaboration: Collaboration) => void;
  canEdit: (collaboration: Collaboration) => boolean;
  onEditComment?: (collaboration: Collaboration) => void;
  onDelete?: (collaborationId: number) => Promise<void>;
  onSortColumn: (field: string) => void;
  hiddenColumns?: string[];
  currentUserName?: string;

  enableRowSelection?: boolean;
  selectedIds?: Set<number>;
  onSelectedIdsChange?: (next: Set<number>) => void;
}

export function CollaborationsTable({
  collaborations,
  searchQuery,
  tablePreferences,
  onEdit,
  canEdit,
  onEditComment,
  onDelete,
  onSortColumn,
  hiddenColumns = [],
  currentUserName,
  enableRowSelection = false,
  selectedIds,
  onSelectedIdsChange,
}: VirtualizedCollaborationListProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  const lastSelectedIndexRef = useRef<number | null>(null);

  // Sort collaborations based on current sort field and direction
  const sortedCollaborations = useMemo(() => {
    return [...collaborations].sort((a, b) => {
      let aValue: unknown;
      let bValue: unknown;

      const { sortField, sortDirection } = tablePreferences;

      // Handle different field types
      switch (sortField) {
        case "status":
          // Calculate status priority using helper function
          aValue = getStatusPriority(a);
          bValue = getStatusPriority(b);
          break;
        case "progress":
          // Calculate progress priority using helper function
          aValue = getProgressPriority(a);
          bValue = getProgressPriority(b);
          break;
        case "priority":
          const priorityOrder = { High: 3, Medium: 2, Low: 1 };
          aValue = priorityOrder[a.priority as keyof typeof priorityOrder] || 0;
          bValue = priorityOrder[b.priority as keyof typeof priorityOrder] || 0;
          break;
        case "amount":
          aValue = a.amount;
          bValue = b.amount;
          break;
        case "contactId":
          aValue = a.contactId;
          bValue = b.contactId;
          break;
        case "contactInFuture":
          // Handle boolean fields - null values come last
          aValue = a.contactInFuture;
          bValue = b.contactInFuture;
          break;
        case "updatedAt":
          aValue = a.updatedAt ? new Date(a.updatedAt).getTime() : null;
          bValue = b.updatedAt ? new Date(b.updatedAt).getTime() : null;
          break;
        case "createdAt":
          aValue = a.createdAt ? new Date(a.createdAt).getTime() : null;
          bValue = b.createdAt ? new Date(b.createdAt).getTime() : null;
          break;
        case "companyName":
          aValue = a.companyName;
          bValue = b.companyName;
          break;
        case "projectName":
          aValue = a.projectName;
          bValue = b.projectName;
          break;
        case "contactName":
          aValue = a.contactName;
          bValue = b.contactName;
          break;
        default:
          // For other string fields, convert to lowercase for case-insensitive sorting
          aValue = (a as unknown as Record<string, unknown>)[sortField];
          bValue = (b as unknown as Record<string, unknown>)[sortField];
          break;
      }

      // Handle null/undefined values - they should always sort to the bottom
      const aIsEmpty =
        aValue == null || (typeof aValue === "string" && aValue.trim() === "");
      const bIsEmpty =
        bValue == null || (typeof bValue === "string" && bValue.trim() === "");

      if (aIsEmpty && bIsEmpty) return 0;
      if (aIsEmpty) return 1; // a is empty, b is not - a goes to bottom
      if (bIsEmpty) return -1; // b is empty, a is not - a goes to top

      // For string comparison, convert to lowercase
      if (typeof aValue === "string" && typeof bValue === "string") {
        const aStr = aValue.toLowerCase();
        const bStr = bValue.toLowerCase();
        if (aStr < bStr) return sortDirection === "asc" ? -1 : 1;
        if (aStr > bStr) return sortDirection === "asc" ? 1 : -1;
        return 0;
      }

      // For number comparison
      if (typeof aValue === "number" && typeof bValue === "number") {
        if (aValue < bValue) return sortDirection === "asc" ? -1 : 1;
        if (aValue > bValue) return sortDirection === "asc" ? 1 : -1;
        return 0;
      }

      // For boolean comparison (treat true > false)
      if (typeof aValue === "boolean" && typeof bValue === "boolean") {
        if (aValue === bValue) return 0;
        return aValue && !bValue
          ? sortDirection === "asc"
            ? 1
            : -1
          : sortDirection === "asc"
          ? -1
          : 1;
      }

      return 0;
    });
  }, [
    collaborations,
    tablePreferences.sortField,
    tablePreferences.sortDirection,
  ]);

  // Use virtualization hook
  const {
    filteredCollaborations,
    visibleCollaborations,
    rowVirtualizer,
    hasMore,
    totalCount,
    visibleCount,
  } = useVirtualizedCollaborations({
    collaborations: sortedCollaborations,
    searchQuery,
    containerRef: containerRef as React.RefObject<HTMLElement>,
  });

  const indexById = useMemo(() => {
    const map = new Map<number, number>();
    filteredCollaborations.forEach((c, i) => map.set(c.id, i));
    return map;
  }, [filteredCollaborations]);

  const isSelectable = (c: Collaboration) => {
    return !currentUserName || c.responsible === currentUserName;
  };

  const handleSelectChange = (
    id: number,
    checked: boolean,
    opts: { shiftKey: boolean }
  ) => {
    if (!enableRowSelection || !selectedIds || !onSelectedIdsChange) return;

    const index = indexById.get(id);
    if (index === undefined) return;

    const clicked = filteredCollaborations[index];
    if (!clicked || !isSelectable(clicked)) return;

    const next = new Set(selectedIds);

    if (opts.shiftKey && lastSelectedIndexRef.current !== null) {
      const start = Math.min(lastSelectedIndexRef.current, index);
      const end = Math.max(lastSelectedIndexRef.current, index);
      for (let i = start; i <= end; i++) {
        const collab = filteredCollaborations[i];
        if (!collab || !isSelectable(collab)) continue;
        if (checked) next.add(collab.id);
        else next.delete(collab.id);
      }
    } else {
      if (checked) next.add(id);
      else next.delete(id);
    }

    lastSelectedIndexRef.current = index;
    onSelectedIdsChange(next);
  };

  // Filter out hidden columns
  const visibleColumnsFields = COLLABORATION_FIELDS.filter(
    (field) => !hiddenColumns.includes(field.id)
  );

  const visibleColumnCount = useMemo(() => {
    return visibleColumnsFields.filter((column) =>
      isColumnVisible(column.id, tablePreferences)
    ).length;
  }, [visibleColumnsFields, tablePreferences]);

  const showActions = !!(onEdit || onDelete) && filteredCollaborations.some(canEdit);
  const colSpan =
    (enableRowSelection ? 1 : 0) + (showActions ? 1 : 0) + visibleColumnCount;

  if (totalCount === 0) {
    return (
      <div className="text-center py-8 text-muted-foreground">
        {searchQuery
          ? `No collaborations found matching "${searchQuery}"`
          : "No collaborations found"}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="rounded-sm border bg-zinc-50 overflow-hidden"
    >
      <Table>
        <TableHeader className="bg-zinc-100">
          <TableRow>
            {enableRowSelection && (
              <TableHead className="w-10 text-center font-bold"></TableHead>
            )}
            {showActions && <TableHead className="text-center font-bold">Actions</TableHead>}
            {visibleColumnsFields.map((column) => {
              if (!isColumnVisible(column.id, tablePreferences)) return null;

              return (
                <TableHead
                  key={column.id}
                  className={`${column.center ? "text-center" : ""}`}
                >
                  {column.sortable ? (
                    <Button
                      variant="ghost"
                      onClick={() => onSortColumn(column.id)}
                      className="h-auto p-0 font-bold hover:bg-transparent"
                    >
                      <span className="flex items-center gap-2">
                        {column.icon && (
                          <column.icon className="h-4 w-4 text-muted-foreground" />
                        )}
                        {column.label}
                        {getSortIcon(column.id, tablePreferences)}
                      </span>
                    </Button>
                  ) : (
                    <span className="flex items-center gap-2">
                      {column.icon && (
                        <column.icon className="h-4 w-4 text-muted-foreground" />
                      )}
                      {column.label}
                    </span>
                  )}
                </TableHead>
              );
            })}
          </TableRow>
        </TableHeader>

        {/* Virtualized Table Body */}
        <TableBody>
          {/* Spacer for non-visible items above */}
          {rowVirtualizer.getVirtualItems().length > 0 && (
            <tr
              style={{
                height: `${rowVirtualizer.getVirtualItems()[0]?.start || 0}px`,
              }}
            >
              <td colSpan={colSpan}></td>
            </tr>
          )}

          {/* Render visible items */}
          {rowVirtualizer.getVirtualItems().map((virtualRow) => {
            const collaboration = visibleCollaborations[virtualRow.index];
            if (!collaboration) return null;

            return (
              <CollaborationsTableRow
                key={collaboration.id}
                collaboration={collaboration}
                tablePreferences={tablePreferences}
                onEdit={onEdit}
                canEdit={canEdit}
                showActions={showActions}
                onEditComment={onEditComment}
                onDeleteConfirm={onDelete}
                hiddenColumns={hiddenColumns}
                currentUserName={currentUserName}
                enableRowSelection={enableRowSelection}
                isSelected={!!selectedIds?.has(collaboration.id)}
                onSelectChange={handleSelectChange}
              />
            );
          })}

          {/* Spacer for non-visible items below */}
          {rowVirtualizer.getVirtualItems().length > 0 && (
            <tr
              style={{
                height: `${
                  rowVirtualizer.getTotalSize() -
                  (rowVirtualizer.getVirtualItems()[
                    rowVirtualizer.getVirtualItems().length - 1
                  ]?.end || 0)
                }px`,
              }}
            >
              <td colSpan={colSpan}></td>
            </tr>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
