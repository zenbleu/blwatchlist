import type { GenreTag } from '@/types';

interface GenreChipProps {
  tag: GenreTag;
  size?: 'small' | 'regular';
  onRemove?: () => void;
}

export default function GenreChip({ tag, size = 'small', onRemove }: GenreChipProps) {
  const style = {
    color: tag.color,
    borderColor: `color-mix(in srgb, ${tag.color} 38%, transparent)`,
    backgroundColor: `color-mix(in srgb, ${tag.color} 10%, transparent)`,
  };

  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 rounded-md border font-medium leading-none ${
        size === 'regular' ? 'px-2.5 py-1.5 text-xs' : 'px-2 py-1 text-[11px]'
      }`}
      style={style}
      title={tag.name}
    >
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-[2px]"
        style={{ backgroundColor: tag.color }}
        aria-hidden="true"
      />
      <span className="truncate">{tag.name}</span>
      {onRemove && (
        <button
          type="button"
          aria-label={`Remove ${tag.name}`}
          onClick={onRemove}
          className="ml-0.5 grid h-4 w-4 shrink-0 place-items-center rounded hover:bg-white/15 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60"
        >
          <span aria-hidden="true">×</span>
        </button>
      )}
    </span>
  );
}
