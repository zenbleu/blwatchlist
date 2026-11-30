// ── Monthly BL Wrapped — Full-Screen Presentation ────────────────────────────
// Clean, standard Spotify-Wrapped-style monthly story deck with fanned poster
// stacks, smooth transitions, swipe/tap/keyboard navigation, and safe scroll.

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ChevronLeft, ChevronRight, RotateCcw, Award, Star, Globe2 } from 'lucide-react';
import { useWrapped } from '@/context/WrappedContext';
import type { MonthlyWrappedSnapshot, TrackedEntry, WrappedSlide } from '@/types/wrapped';
import { buildSlides } from '@/lib/wrappedEngine';
import { monthKeyToLabel } from '@/lib/wrappedDB';
import { formatRating } from '@/lib/rating';
import { WrappedPosterStack } from './WrappedPosterStack';

// ── Gradient palette per slide type ──────────────────────────────────────────
const SLIDE_GRADIENTS: Record<string, string> = {
  intro:          'from-[#0a0a0a] via-[#1c0609] to-[#0a0a0a]',
  completed:      'from-[#0a0a0a] via-[#071f11] to-[#0a0a0a]',
  ongoing:        'from-[#0a0a0a] via-[#071528] to-[#0a0a0a]',
  planned:        'from-[#0a0a0a] via-[#140a24] to-[#0a0a0a]',
  dropped:        'from-[#0a0a0a] via-[#211007] to-[#0a0a0a]',
  favorites:      'from-[#0a0a0a] via-[#240616] to-[#0a0a0a]',
  ratings:        'from-[#0a0a0a] via-[#1f1506] to-[#0a0a0a]',
  'highest-rated':'from-[#0a0a0a] via-[#241604] to-[#0a0a0a]',
  'avg-rating':   'from-[#0a0a0a] via-[#131d06] to-[#0a0a0a]',
  country:        'from-[#0a0a0a] via-[#051824] to-[#0a0a0a]',
  top10:          'from-[#0a0a0a] via-[#211904] to-[#0a0a0a]',
  achievement:    'from-[#0a0a0a] via-[#170826] to-[#0a0a0a]',
  growth:         'from-[#0a0a0a] via-[#051d17] to-[#0a0a0a]',
  rank:           'from-[#0a0a0a] via-[#1f0724] to-[#0a0a0a]',
  quiet:          'from-[#0a0a0a] via-[#0d1024] to-[#0a0a0a]',
  ending:         'from-[#0a0a0a] via-[#1c0609] to-[#0a0a0a]',
};

const SLIDE_ACCENTS: Record<string, string> = {
  intro: '#E50914',
  completed: '#22c55e',
  ongoing: '#3b82f6',
  planned: '#a855f7',
  dropped: '#f97316',
  favorites: '#ec4899',
  ratings: '#f59e0b',
  'highest-rated': '#f59e0b',
  'avg-rating': '#84cc16',
  country: '#06b6d4',
  top10: '#eab308',
  achievement: '#c084fc',
  growth: '#10b981',
  rank: '#e879f9',
  quiet: '#6366f1',
  ending: '#E50914',
};

function SlideFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-full w-full overflow-y-auto overflow-x-hidden">
      <div className="mx-auto flex min-h-full w-full max-w-lg flex-col items-center justify-center px-6 pb-20 pt-20 text-center sm:px-8 sm:pb-16">
        {children}
      </div>
    </div>
  );
}

function NarratorComment({ comment, accent }: { comment: string; accent: string }) {
  return (
    <motion.blockquote
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.4 }}
      className="mt-4 max-w-sm rounded-xl border-l-2 bg-white/[0.04] px-3.5 py-2.5 text-left text-xs italic leading-relaxed text-white/75 sm:text-sm"
      style={{ borderColor: accent }}
    >
      “{comment}”
    </motion.blockquote>
  );
}

// ── Individual slide renderers ─────────────────────────────────────────────────

function IntroSlide({ slide, accent }: { slide: WrappedSlide; accent: string }) {
  const p = slide.payload as { monthName: string; year: number };
  return (
    <SlideFrame>
      <motion.div
        initial={{ scale: 0.7, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 0.1, type: 'spring', stiffness: 200 }}
        className="mb-3 text-5xl"
      >
        🎬
      </motion.div>
      <motion.p
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.18 }}
        className="text-xs font-bold uppercase tracking-[0.28em] text-white/45"
      >
        Monthly Recap
      </motion.p>
      <motion.h1
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.28 }}
        className="mt-2 font-black text-5xl tracking-tight leading-none sm:text-6xl"
        style={{ color: accent }}
      >
        {p.monthName}
      </motion.h1>
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.38 }}
        className="mt-1.5 text-xl font-semibold tabular-nums text-white/55 sm:text-2xl"
      >
        {p.year}
      </motion.div>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.5 }}
        className="mt-3 text-base font-medium text-white/80 sm:text-lg"
      >
        Your Monthly BL Story
      </motion.div>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.68 }}
        className="mt-6 text-xs text-white/35"
      >
        Tap to continue →
      </motion.div>
    </SlideFrame>
  );
}

function StatSlide({ slide, accent }: { slide: WrappedSlide; accent: string }) {
  const p = slide.payload as {
    count: number;
    label: string;
    titles?: string[];
    entries?: TrackedEntry[];
  };
  const formattedCount = Number.isInteger(p.count) ? p.count : p.count.toFixed(2);

  return (
    <SlideFrame>
      {p.entries && p.entries.length > 0 && (
        <div className="mb-4 w-full">
          <WrappedPosterStack entries={p.entries} accent={accent} />
        </div>
      )}
      <motion.div
        initial={{ scale: 0.72, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 0.12, type: 'spring', stiffness: 185 }}
        className="font-black leading-none tabular-nums"
        style={{
          fontSize: p.entries?.length ? 'clamp(3.6rem, 15vw, 5.8rem)' : 'clamp(4.4rem, 18vw, 7.5rem)',
          color: accent,
        }}
      >
        {formattedCount}
      </motion.div>
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.24 }}
        className="mt-1.5 text-xl font-bold tracking-tight text-white sm:text-2xl"
      >
        {p.label}
      </motion.div>
      {p.titles && p.titles.length > 0 && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.34 }}
          className="mt-3 flex w-full max-w-xs flex-col gap-1"
        >
          {p.titles.map((t, i) => (
            <div
              key={`${t}-${i}`}
              className="truncate text-xs text-white/60 sm:text-sm"
            >
              {t}
            </div>
          ))}
        </motion.div>
      )}
      {slide.narratorComment && (
        <NarratorComment comment={slide.narratorComment} accent={accent} />
      )}
    </SlideFrame>
  );
}

function HighlightSlide({ slide, accent }: { slide: WrappedSlide; accent: string }) {
  const p = slide.payload as {
    title: string;
    country: string;
    type: string;
    rating: number;
    entryId?: string;
  };
  return (
    <SlideFrame>
      <WrappedPosterStack
        entries={[
          {
            id: p.entryId ?? p.title,
            title: p.title,
            country: p.country,
            type: p.type as 'Movie' | 'Series',
          },
        ]}
        accent={accent}
        maxEntries={1}
      />
      <motion.div
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15 }}
        className="mt-4 flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.22em] text-white/50"
      >
        <Star className="h-3.5 w-3.5" style={{ color: accent, fill: accent }} />
        <span>Highest Rated This Month</span>
      </motion.div>
      <motion.div
        initial={{ scale: 0.78, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 0.22, type: 'spring', stiffness: 170 }}
        className="mt-1.5 flex items-baseline gap-1 font-black text-6xl tabular-nums sm:text-7xl"
        style={{ color: accent }}
      >
        <span>{formatRating(p.rating)}</span>
        <span className="text-sm font-bold text-white/40">/ 10</span>
      </motion.div>
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.32 }}
        className="mt-1 max-w-xs text-lg font-bold leading-snug text-white sm:text-xl"
      >
        {p.title}
      </motion.div>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.38 }}
        className="mt-0.5 text-xs text-white/50"
      >
        {p.country} · {p.type}
      </motion.div>
      {slide.narratorComment && (
        <NarratorComment comment={slide.narratorComment} accent={accent} />
      )}
    </SlideFrame>
  );
}

function CountrySlide({ slide, accent }: { slide: WrappedSlide; accent: string }) {
  const p = slide.payload as {
    country: string;
    count: number;
    allCountries: [string, number][];
    entries?: TrackedEntry[];
  };
  const total = Math.max(1, p.allCountries.reduce((s, [, n]) => s + n, 0));

  return (
    <SlideFrame>
      {p.entries && p.entries.length > 0 && (
        <div className="mb-4 w-full">
          <WrappedPosterStack entries={p.entries} accent={accent} />
        </div>
      )}
      <motion.div
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.12 }}
        className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.22em] text-white/50"
      >
        <Globe2 className="h-3.5 w-3.5" style={{ color: accent }} />
        <span>Most Watched Country</span>
      </motion.div>
      <motion.div
        initial={{ scale: 0.78, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 0.2, type: 'spring', stiffness: 165 }}
        className="mt-1 max-w-xs text-3xl font-black leading-tight sm:text-4xl"
        style={{ color: accent }}
      >
        {p.country}
      </motion.div>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.28 }}
        className="mt-0.5 text-xs font-medium tabular-nums text-white/55 sm:text-sm"
      >
        {p.count} title{p.count !== 1 ? 's' : ''} watched
      </motion.div>
      {p.allCountries.length > 1 && (
        <div className="mt-4 flex w-full max-w-xs flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
          {p.allCountries.slice(0, 4).map(([country, count], i) => (
            <div key={country} className="flex items-center gap-2 text-xs">
              <span className="w-24 truncate text-right font-medium text-white/70">{country}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: count / total }}
                  transition={{ delay: 0.25 + i * 0.07, duration: 0.4 }}
                  className="h-full w-full origin-left rounded-full"
                  style={{ background: accent }}
                />
              </div>
              <span className="w-5 text-right font-semibold tabular-nums text-white/55">
                {count}
              </span>
            </div>
          ))}
        </div>
      )}
      {slide.narratorComment && (
        <NarratorComment comment={slide.narratorComment} accent={accent} />
      )}
    </SlideFrame>
  );
}

function AchievementSlide({ slide, accent }: { slide: WrappedSlide; accent: string }) {
  const p = slide.payload as { achievements: Array<{ title: string; type: string }> };
  return (
    <SlideFrame>
      <motion.div
        initial={{ scale: 0.7, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 0.1, type: 'spring', stiffness: 200 }}
        className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.06]"
      >
        <Award className="h-7 w-7" style={{ color: accent }} />
      </motion.div>
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="text-xl font-bold text-white sm:text-2xl"
      >
        Achievement{p.achievements.length !== 1 ? 's' : ''} Unlocked
      </motion.div>
      <div className="mt-4 flex w-full max-w-xs flex-col gap-2">
        {p.achievements.slice(0, 4).map((a, i) => (
          <motion.div
            key={`${a.title}-${i}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25 + i * 0.08 }}
            className="rounded-xl px-4 py-3 text-sm font-semibold text-white"
            style={{ background: `${accent}1e`, border: `1px solid ${accent}45` }}
          >
            {a.title}
          </motion.div>
        ))}
      </div>
      {slide.narratorComment && (
        <NarratorComment comment={slide.narratorComment} accent={accent} />
      )}
    </SlideFrame>
  );
}

function RankSlide({ slide, accent }: { slide: WrappedSlide; accent: string }) {
  const p = slide.payload as { rank: string; emoji: string; isNew: boolean };
  return (
    <SlideFrame>
      <motion.div
        initial={{ scale: 0.7, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 0.14, type: 'spring', stiffness: 180 }}
        className="flex h-20 w-20 items-center justify-center rounded-full border border-white/15 bg-white/[0.05] text-5xl"
      >
        {p.emoji}
      </motion.div>
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.24 }}
        className="mt-4 text-xs font-bold uppercase tracking-[0.24em] text-white/50"
      >
        Your BL Rank
      </motion.div>
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.32 }}
        className="mt-1.5 text-3xl font-black sm:text-4xl"
        style={{ color: accent }}
      >
        {p.rank}
      </motion.div>
      {slide.narratorComment && (
        <NarratorComment comment={slide.narratorComment} accent={accent} />
      )}
    </SlideFrame>
  );
}

function EndingSlide({
  slide,
  accent,
  onReplay,
  onDismiss,
}: {
  slide: WrappedSlide;
  accent: string;
  onReplay: () => void;
  onDismiss: () => void;
}) {
  const p = slide.payload as { monthName: string; year: number; totalCompleted: number };
  return (
    <SlideFrame>
      <motion.div
        initial={{ scale: 0.7, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 0.12, type: 'spring', stiffness: 180 }}
        className="mb-3 text-5xl"
      >
        ✨
      </motion.div>
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.22 }}
        className="text-2xl font-black leading-tight text-white sm:text-3xl"
      >
        That’s your {p.monthName} {p.year}
      </motion.div>
      {p.totalCompleted > 0 && (
        <p className="mt-2 text-xs font-semibold uppercase tracking-[0.18em] tabular-nums text-white/50">
          {p.totalCompleted} BL{p.totalCompleted === 1 ? '' : 's'} completed
        </p>
      )}
      {slide.narratorComment && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.34 }}
          className="mt-3 max-w-sm text-sm leading-relaxed text-white/65"
        >
          {slide.narratorComment}
        </motion.div>
      )}
      <div
        className="mt-6 flex flex-wrap items-center justify-center gap-2.5"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onReplay();
          }}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/15"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Replay
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDismiss();
          }}
          className="inline-flex min-h-[44px] items-center rounded-full px-5 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90"
          style={{ background: accent }}
        >
          Done
        </button>
      </div>
    </SlideFrame>
  );
}

function QuietSlide({ slide, accent }: { slide: WrappedSlide; accent: string }) {
  const p = slide.payload as { monthName: string; year: number };
  return (
    <SlideFrame>
      <motion.div
        initial={{ opacity: 0, scale: 0.85 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 0.14 }}
        className="mb-3 text-5xl"
      >
        🌙
      </motion.div>
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.24 }}
        className="text-2xl font-bold text-white"
      >
        A Quiet {p.monthName}
      </motion.div>
      {slide.narratorComment && (
        <NarratorComment comment={slide.narratorComment} accent={accent} />
      )}
    </SlideFrame>
  );
}

function renderSlide(
  slide: WrappedSlide,
  accent: string,
  onReplay: () => void,
  onDismiss: () => void,
) {
  switch (slide.type) {
    case 'intro':          return <IntroSlide slide={slide} accent={accent} />;
    case 'completed':
    case 'ongoing':
    case 'planned':
    case 'dropped':
    case 'favorites':
    case 'ratings':
    case 'avg-rating':
    case 'top10':
    case 'growth':         return <StatSlide slide={slide} accent={accent} />;
    case 'highest-rated':  return <HighlightSlide slide={slide} accent={accent} />;
    case 'country':        return <CountrySlide slide={slide} accent={accent} />;
    case 'achievement':    return <AchievementSlide slide={slide} accent={accent} />;
    case 'rank':           return <RankSlide slide={slide} accent={accent} />;
    case 'ending':         return <EndingSlide slide={slide} accent={accent} onReplay={onReplay} onDismiss={onDismiss} />;
    case 'quiet':          return <QuietSlide slide={slide} accent={accent} />;
    default:               return <StatSlide slide={slide} accent={accent} />;
  }
}

// ── Main Presentation Component ───────────────────────────────────────────────

interface Props {
  snapshot: MonthlyWrappedSnapshot;
  onDismiss: () => void;
}

export default function WrappedPresentation({ snapshot, onDismiss }: Props) {
  const slides = useMemo(() => buildSlides(snapshot), [snapshot]);
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const currentSlide = slides[Math.min(index, slides.length - 1)];
  const accent = SLIDE_ACCENTS[currentSlide.type] ?? '#E50914';
  const gradient = SLIDE_GRADIENTS[currentSlide.type] ?? SLIDE_GRADIENTS.intro;

  const goNext = useCallback(() => {
    if (index < slides.length - 1) {
      setDirection(1);
      setIndex(i => i + 1);
    } else {
      onDismiss();
    }
  }, [index, slides.length, onDismiss]);

  const goPrev = useCallback(() => {
    if (index > 0) {
      setDirection(-1);
      setIndex(i => i - 1);
    }
  }, [index]);

  const replayFromStart = useCallback(() => {
    setDirection(-1);
    setIndex(0);
  }, []);

  // Keyboard nav
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft') {
        goPrev();
      } else if (e.key === 'Escape') {
        onDismiss();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [goNext, goPrev, onDismiss]);

  // Touch / swipe
  const onTouchStart = (e: React.TouchEvent) => {
    touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStart.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStart.current.x;
    const dy = e.changedTouches[0].clientY - touchStart.current.y;
    touchStart.current = null;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.25) {
      if (dx < 0) goNext();
      else goPrev();
    }
  };

  // Tap zones (left 30% = prev, right 70% = next)
  const handleTap = (e: React.MouseEvent) => {
    if (e.clientX < window.innerWidth * 0.3) goPrev();
    else goNext();
  };

  const slideVariants = {
    enter:  (dir: number) => ({ x: dir * 50, opacity: 0 }),
    center: { x: 0, opacity: 1 },
    exit:   (dir: number) => ({ x: -dir * 50, opacity: 0 }),
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      role="dialog"
      aria-modal="true"
      aria-label={`${monthKeyToLabel(snapshot.month)} BL Wrapped`}
      className="fixed inset-0 z-[100] flex select-none flex-col overflow-hidden bg-[#0a0a0a]"
      style={{ touchAction: 'pan-y' }}
    >
      {/* Background gradient */}
      <motion.div
        key={currentSlide.type}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.45 }}
        className={`absolute inset-0 bg-gradient-to-b ${gradient}`}
      />
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 h-[380px] w-[380px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-20 blur-3xl transition-colors duration-500"
        style={{ background: `radial-gradient(circle, ${accent}66 0%, transparent 70%)` }}
      />

      {/* Top progress bar & header */}
      <div className="relative z-30 px-4 pt-3">
        <div className="flex gap-1">
          {slides.map((s, i) => (
            <div key={s.id} className="h-0.5 flex-1 overflow-hidden rounded-full bg-white/20">
              <motion.div
                className="h-full rounded-full"
                style={{ background: accent, transformOrigin: 'left' }}
                initial={false}
                animate={{ scaleX: i <= index ? 1 : 0 }}
                transition={{ duration: 0.22, ease: 'easeOut' }}
              />
            </div>
          ))}
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium tracking-wide text-white/55">
              {monthKeyToLabel(snapshot.month)}
            </span>
            <span className="text-xs tabular-nums text-white/30">
              {index + 1} / {slides.length}
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDismiss();
            }}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white/75 transition-colors hover:bg-white/20 hover:text-white"
            aria-label="Close Wrapped"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Desktop prev / next buttons */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          goPrev();
        }}
        disabled={index === 0}
        className="absolute left-3 top-1/2 z-30 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white/70 transition-colors hover:bg-white/20 hover:text-white disabled:pointer-events-none disabled:opacity-20 md:flex"
        aria-label="Previous slide"
      >
        <ChevronLeft size={20} />
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          goNext();
        }}
        className="absolute right-3 top-1/2 z-30 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white/70 transition-colors hover:bg-white/20 hover:text-white md:flex"
        aria-label="Next slide"
      >
        <ChevronRight size={20} />
      </button>

      {/* Slide area */}
      <div
        className="relative z-10 flex-1 overflow-hidden"
        onClick={handleTap}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <AnimatePresence mode="wait" custom={direction}>
          <motion.div
            key={currentSlide.id}
            custom={direction}
            variants={slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="absolute inset-0 flex flex-col"
          >
            {renderSlide(currentSlide, accent, replayFromStart, onDismiss)}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Mobile bottom nav */}
      <div
        className="pointer-events-none relative z-30 flex items-center justify-between px-4 pb-3 md:hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            goPrev();
          }}
          disabled={index === 0}
          aria-label="Previous slide"
          className="pointer-events-auto flex h-11 min-w-[44px] items-center justify-center gap-1 rounded-full bg-white/10 px-3 text-xs font-medium text-white/80 disabled:opacity-25"
        >
          <ChevronLeft size={16} />
          Prev
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            goNext();
          }}
          aria-label={index === slides.length - 1 ? 'Done' : 'Next slide'}
          className="pointer-events-auto flex h-11 min-w-[44px] items-center justify-center gap-1 rounded-full bg-white/15 px-3.5 text-xs font-semibold text-white"
        >
          {index === slides.length - 1 ? 'Done' : 'Next'}
          <ChevronRight size={16} />
        </button>
      </div>
    </motion.div>
  );
}

// ── Auto-presented wrapper (used in App.tsx) ──────────────────────────────────

export function WrappedPresentationContainer() {
  const { activeSnapshot, pendingSnapshot, viewSnapshot, dismissPresentation } = useWrapped();

  // Auto-present the first unviewed wrapped once on load
  const autoPresentedRef = useRef(false);
  useEffect(() => {
    if (!autoPresentedRef.current && pendingSnapshot) {
      autoPresentedRef.current = true;
      viewSnapshot(pendingSnapshot);
    }
  }, [pendingSnapshot, viewSnapshot]);

  if (!activeSnapshot) return null;

  return (
    <AnimatePresence>
      <WrappedPresentation
        key={activeSnapshot.month}
        snapshot={activeSnapshot}
        onDismiss={dismissPresentation}
      />
    </AnimatePresence>
  );
}
