'use client';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/cn';

/**
 * Reorderable list: drag-and-drop with the grip handle, plus keyboard/screen-reader friendly
 * move up / move down buttons (drag-and-drop alone is not accessible).
 */
export function Sortable<T extends { id: string }>({ items, onReorder, render, disabled, label }: { items: T[]; onReorder: (ids: string[]) => void; render: (item: T, controls: React.ReactNode) => React.ReactNode; disabled?: boolean; label: string }) {
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    const ids = items.map((i) => i.id);
    const [x] = ids.splice(from, 1);
    ids.splice(to, 0, x);
    onReorder(ids);
  };
  return (
    <ul aria-label={label} className="space-y-3">
      {items.map((it, i) => {
        const controls = disabled ? null : (
          <span className="flex items-center gap-0.5">
            <span className="cursor-grab p-1 text-muted" aria-hidden title="Drag to reorder"><GripVertical className="h-4 w-4" /></span>
            <button type="button" className="rounded p-1 text-muted hover:bg-canvas hover:text-ink disabled:opacity-30" aria-label="Move up" disabled={i === 0} onClick={() => move(i, i - 1)}><ArrowUp className="h-4 w-4" /></button>
            <button type="button" className="rounded p-1 text-muted hover:bg-canvas hover:text-ink disabled:opacity-30" aria-label="Move down" disabled={i === items.length - 1} onClick={() => move(i, i + 1)}><ArrowDown className="h-4 w-4" /></button>
          </span>
        );
        return (
          <li
            key={it.id}
            draggable={!disabled}
            onDragStart={() => setDrag(it.id)}
            onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(it.id); } }}
            onDragEnd={() => { setDrag(null); setOver(null); }}
            onDrop={(e) => {
              e.preventDefault();
              if (drag) move(items.findIndex((x) => x.id === drag), i);
              setDrag(null);
              setOver(null);
            }}
            className={cn(over === it.id && drag !== it.id && 'rounded-xl ring-2 ring-brand-500', drag === it.id && 'opacity-50')}
          >
            {render(it, controls)}
          </li>
        );
      })}
    </ul>
  );
}
