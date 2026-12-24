/**
 * Adapted from Cult UI Sortable List (https://www.cult-ui.com/docs/components/sortable-list)
 * MIT License. Motion Reorder list with drag handle and remove action.
 */
import * as React from 'react';
import { GripVertical, Trash2 } from 'lucide-react';
import { Reorder, useDragControls } from 'motion/react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

function SortableRow({
  item,
  children,
  onRemove,
}: {
  item: string;
  children: React.ReactNode;
  onRemove: () => void;
}) {
  const controls = useDragControls();
  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={controls}
      className="relative flex items-center gap-2 bg-surface-container-low px-2 py-2"
      whileDrag={{ zIndex: 10, backgroundColor: 'var(--surface-container-high)' }}
      transition={{ type: 'spring', bounce: 0, duration: 0.3 }}
    >
      <button
        type="button"
        aria-label="拖动排序"
        className="cursor-grab touch-none rounded-md p-1.5 text-muted-foreground hover:bg-surface-container-high hover:text-foreground active:cursor-grabbing"
        onPointerDown={(event) => controls.start(event)}
      >
        <GripVertical className="size-4" aria-hidden />
      </button>
      <div className="min-w-0 flex-1">{children}</div>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label="删除"
        className="text-muted-foreground hover:text-destructive"
        onClick={onRemove}
      >
        <Trash2 aria-hidden />
      </Button>
    </Reorder.Item>
  );
}

export function SortableList({
  items,
  onReorder,
  onRemove,
  renderItem,
  className,
}: {
  items: string[];
  onReorder: (items: string[]) => void;
  onRemove: (item: string) => void;
  renderItem: (item: string) => React.ReactNode;
  className?: string;
}) {
  return (
    <Reorder.Group
      axis="y"
      values={items}
      onReorder={onReorder}
      className={cn('divide-y divide-outline-variant/40 overflow-hidden rounded-lg border border-outline-variant', className)}
    >
      {items.map((item) => (
        <SortableRow key={item} item={item} onRemove={() => onRemove(item)}>
          {renderItem(item)}
        </SortableRow>
      ))}
    </Reorder.Group>
  );
}
