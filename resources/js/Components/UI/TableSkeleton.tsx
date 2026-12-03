// resources/js/Components/UI/TableSkeleton.tsx
import React from 'react';

interface TableSkeletonProps {
  columns: number;
  rows?: number;
}

export default function TableSkeleton({ columns, rows = 5 }: TableSkeletonProps) {
  return (
    <>
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <tr key={`skeleton-row-${rowIndex}`} className="animate-pulse border-b border-slate-100">
          {Array.from({ length: columns }).map((_, colIndex) => (
            <td key={`skeleton-col-${colIndex}`} className="py-3.5 px-4">
              <div
                className={`h-3.5 bg-slate-200 rounded ${
                  colIndex === 0 ? 'w-16' : colIndex === columns - 1 ? 'w-12 ml-auto' : 'w-3/4'
                }`}
              />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}