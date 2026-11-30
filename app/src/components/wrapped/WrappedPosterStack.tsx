import { useState } from 'react';
import { motion } from 'framer-motion';
import { Film, Tv } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import type { TrackedEntry } from '@/types/wrapped';

interface WrappedPosterStackProps {
  entries: TrackedEntry[];
  accent: string;
  maxEntries?: number;
}

interface PosterEntry extends TrackedEntry {
  poster: string | null;
}

function PosterCard({ entry, accent, index, total }: {
  entry: PosterEntry;
  accent: string;
  index: number;
  total: number;
}) {
  const [hasError, setHasError] = useState(false);
  const offset = index - (total - 1) / 2;
  const showImage = Boolean(entry.poster && !hasError);

  return (
    <motion.div
      initial={{ opacity: 0, y: 18, scale: 0.85 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay: 0.1 + index * 0.07, type: 'spring', stiffness: 190, damping: 20 }}
      className="absolute left-1/2 top-0 h-44 w-28 overflow-hidden rounded-xl border bg-[#121212] shadow-2xl shadow-black/60"
      style={{
        zIndex: index + 1,
        marginLeft: '-56px',
        x: offset * 38,
        rotate: offset * 5.5,
        transformOrigin: 'bottom center',
        borderColor: `${accent}60`,
      }}
      aria-label={entry.title}
    >
      {showImage ? (
        <img
          src={entry.poster ?? undefined}
          alt={entry.title}
          referrerPolicy="no-referrer"
          draggable={false}
          className="h-full w-full select-none object-cover"
          onError={() => setHasError(true)}
        />
      ) : (
        <div
          className="flex h-full w-full flex-col items-center justify-center gap-2 p-2.5 text-center"
          style={{ background: `linear-gradient(155deg, ${accent}45, #141414 78%)` }}
        >
          {entry.type === 'Movie' ? (
            <Film className="h-5 w-5 text-white/60" />
          ) : (
            <Tv className="h-5 w-5 text-white/60" />
          )}
          <span className="line-clamp-4 text-[11px] font-bold leading-snug text-white/90">
            {entry.title}
          </span>
        </div>
      )}
      {showImage && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent px-2 pb-2 pt-7">
          <p className="truncate text-left text-[10px] font-semibold text-white">{entry.title}</p>
        </div>
      )}
    </motion.div>
  );
}

export function WrappedPosterStack({ entries, accent, maxEntries = 4 }: WrappedPosterStackProps) {
  const { state } = useApp();
  const visibleEntries = entries.slice(0, maxEntries).map(entry => ({
    ...entry,
    poster: state.entries.find(sourceEntry => sourceEntry.id === entry.id)?.poster ?? null,
  }));
  if (visibleEntries.length === 0) return null;

  return (
    <div
      className="relative mx-auto h-44 w-full max-w-[18rem]"
      aria-label={`${visibleEntries.length} title${visibleEntries.length === 1 ? '' : 's'}`}
    >
      {visibleEntries.map((entry, index) => (
        <PosterCard
          key={`${entry.id}-${entry.title}-${index}`}
          entry={entry}
          accent={accent}
          index={index}
          total={visibleEntries.length}
        />
      ))}
    </div>
  );
}