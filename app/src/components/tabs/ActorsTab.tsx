import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowUpDown,
  CalendarDays,
  Check,
  ChevronDown,
  Edit3,
  Heart,
  ImagePlus,
  ListPlus,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  UserRound,
  UsersRound,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import type { Actor, ActorCredit, ActorRole, Entry } from '@/types';
import Poster from '../Poster';
import { formatRating, getEpisodeAverage } from '@/lib/rating';
import { formatSeasonLabel } from '@/lib/entry';
import { readAndOptimizeImage } from '@/lib/imageUtils';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import EntryModal from '../EntryModal';
import PairingsTracker from '../PairingsTracker';
import {
  loadTitleCpPartners,
  setTitleCpPartner,
  loadStoredPairings,
  makePairingId,
  TITLE_CP_UPDATED_EVENT,
  PAIRINGS_UPDATED_EVENT,
} from '@/lib/pairings';

const NATIONALITIES = [
  'Thai',
  'Chinese',
  'Korean',
  'Japanese',
  'Taiwanese',
  'Filipino',
  'Vietnamese',
  'Other',
];

type SortOption = 'nameAsc' | 'nameDesc' | 'filmography' | 'older' | 'younger';
type RoleFilter = 'ALL' | ActorRole;

const fieldClass = 'mt-1 h-10 border-white/10 bg-white/[0.04] text-white placeholder:text-[#666]';

function ageFromBirthDate(birthDate: string): number | null {
  if (!birthDate) return null;
  const birth = new Date(`${birthDate}T00:00:00`);
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const beforeBirthday = now.getMonth() < birth.getMonth()
    || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate());
  if (beforeBirthday) age -= 1;
  return age >= 0 ? age : null;
}

function actorId() {
  return `actor_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function ActorAvatar({
  actor,
  size = 'md',
}: {
  actor: Pick<Actor, 'photo' | 'name'>;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizes = {
    sm: 'h-11 w-11',
    md: 'h-24 w-24 sm:h-28 sm:w-28',
    lg: 'h-32 w-32 sm:h-40 sm:w-40',
  };
  return (
    <div className={`${sizes[size]} shrink-0 overflow-hidden rounded-full border-2 border-white/10 bg-[#1a1a1a]`}>
      {actor.photo ? (
        <img src={actor.photo} alt={actor.name} className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full w-full items-center justify-center">
          <UserRound className={`${size === 'sm' ? 'h-5 w-5' : 'h-10 w-10'} text-[#555]`} />
        </div>
      )}
    </div>
  );
}

function ActorForm({
  actor,
  onSave,
  onCancel,
}: {
  actor: Actor | null;
  onSave: (actor: Actor) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<Actor>(() => actor ?? {
    id: actorId(),
    photo: null,
    name: '',
    nationality: 'Thai',
    birthDate: '',
    filmography: [],
  });
  const fileRef = useRef<HTMLInputElement>(null);
  const age = ageFromBirthDate(draft.birthDate);

  const update = <K extends keyof Actor>(key: K, value: Actor[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const handlePhoto = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) return;
    const optimized = await readAndOptimizeImage(file, {
      maxWidth: 400,
      maxHeight: 400,
      quality: 0.84,
    });
    if (optimized) {
      update('photo', optimized);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="group relative"
          aria-label="Choose actor profile photo"
        >
          <ActorAvatar actor={draft} size="lg" />
          <span className="absolute bottom-1 right-1 flex h-9 w-9 items-center justify-center rounded-full bg-[#E50914] text-white shadow-lg transition-transform group-hover:scale-105">
            <ImagePlus className="h-4 w-4" />
          </span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            handlePhoto(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
        <p className="text-[11px] text-[#777]">Add a profile photo from your device</p>
      </div>

      <label className="block text-xs font-medium text-[#B3B3B3]">
        Full name
        <Input
          autoFocus
          value={draft.name}
          onChange={(event) => update('name', event.target.value)}
          placeholder="Actor name"
          className={fieldClass}
        />
      </label>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="block text-xs font-medium text-[#B3B3B3]">
          Nationality
          <select
            value={NATIONALITIES.includes(draft.nationality) ? draft.nationality : 'Other'}
            onChange={(event) => update('nationality', event.target.value)}
            className={`w-full rounded-md border px-3 text-sm outline-none focus:border-[#E50914] ${fieldClass}`}
          >
            {NATIONALITIES.map((nationality) => <option key={nationality} value={nationality}>{nationality}</option>)}
          </select>
          {(!NATIONALITIES.includes(draft.nationality) || draft.nationality === 'Other') && (
            <Input
              value={NATIONALITIES.includes(draft.nationality) ? '' : draft.nationality}
              onChange={(event) => update('nationality', event.target.value || 'Other')}
              placeholder="Please specify"
              className={fieldClass}
            />
          )}
        </label>
        <label className="block text-xs font-medium text-[#B3B3B3]">
          Birth date
          <div className="relative">
            <Input
              type="date"
              value={draft.birthDate}
              onChange={(event) => update('birthDate', event.target.value)}
              className={fieldClass}
            />
            <CalendarDays className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-[#777]" />
          </div>
          <span className="mt-1 block text-[11px] text-[#666]">{age === null ? 'Age calculates automatically' : `${age} years old`}</span>
        </label>
      </div>

      <div className="flex justify-end gap-2 border-t border-white/[0.08] pt-4">
        <button type="button" onClick={onCancel} className="rounded-lg px-4 py-2 text-sm text-[#B3B3B3] hover:bg-white/[0.06]">Cancel</button>
        <button
          type="button"
          disabled={!draft.name.trim()}
          onClick={() => onSave({ ...draft, name: draft.name.trim(), nationality: draft.nationality.trim() || 'Other' })}
          className="rounded-lg bg-[#E50914] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          {actor ? 'Save changes' : 'Add actor'}
        </button>
      </div>
    </div>
  );
}

function CreditEditor({
  entry,
  credit,
  onSave,
}: {
  entry: Entry;
  credit: ActorCredit;
  onSave: (credit: ActorCredit) => void;
}) {
  const [character, setCharacter] = useState(credit.character);
  const [role, setRole] = useState<ActorRole>(credit.role);
  const [isEditing, setIsEditing] = useState(false);
  const changed = character !== credit.character || role !== credit.role;

  if (!isEditing) {
    return (
      <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-black/20 p-3">
        <div className="min-w-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
          <span className="truncate text-[#B3B3B3]">
            <span className="text-[#666]">Character:</span> {credit.character || 'Character not set'}
          </span>
          <span className={`rounded-full px-2 py-1 ${credit.role === 'MAIN' ? 'bg-[#E50914]/15 text-[#ff6970]' : 'bg-white/[0.08] text-[#aaa]'}`}>
            {credit.role === 'MAIN' ? 'Main Role' : 'Supporting Role'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setIsEditing(true)}
          className="shrink-0 rounded-md p-2 text-[#777] hover:bg-white/[0.08] hover:text-white"
          aria-label={`Edit character and role for ${entry.title}`}
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="mt-3 grid gap-2 rounded-xl border border-white/[0.08] bg-black/20 p-3 sm:grid-cols-[1fr_150px_auto] sm:items-end">
      <label className="text-[11px] font-medium text-[#888]">
        Character name
        <Input value={character} onChange={(event) => setCharacter(event.target.value)} placeholder="Character" className={fieldClass} />
      </label>
      <label className="text-[11px] font-medium text-[#888]">
        Role
        <select value={role} onChange={(event) => setRole(event.target.value as ActorRole)} className={`w-full rounded-md border px-3 text-sm outline-none ${fieldClass}`}>
          <option value="MAIN">Main Role</option>
          <option value="SUPPORTING">Supporting Role</option>
        </select>
      </label>
      <button
        type="button"
        disabled={!changed}
        onClick={() => {
          onSave({ entryId: entry.id, character: character.trim(), role });
          setIsEditing(false);
        }}
        className="flex h-10 items-center justify-center gap-1 rounded-md bg-white/[0.08] px-3 text-xs font-semibold text-white disabled:opacity-30"
      >
        <Pencil className="h-3.5 w-3.5" /> Save
      </button>
    </div>
  );
}

function FilmographyRow({
  entry,
  credit,
  rating,
  favorite,
  top10,
  currentActor,
  titleCpPartners,
  onSaveCredit,
  onRemoveCredit,
  onSetCpPartner,
}: {
  entry: Entry;
  credit: ActorCredit;
  rating: ReturnType<typeof useApp>['state']['ratings'][number] | undefined;
  favorite: boolean;
  top10: { year: number; rank: number } | null;
  currentActor: Actor;
  titleCpPartners: Record<string, string>;
  onSaveCredit: (credit: ActorCredit) => void;
  onRemoveCredit: () => void;
  onSetCpPartner: (entryId: string, partnerId: string | null) => void;
}) {
  const { state } = useApp();
  const episodeRating = getEpisodeAverage(entry.episodeRatings);
  const overallRating = rating?.overallRating || episodeRating;

  // Other actors credited in this same title
  const coStars = useMemo(() => {
    return state.actors.filter(
      (a) => a.id !== currentActor.id && a.filmography.some((c) => c.entryId === entry.id)
    );
  }, [state.actors, currentActor.id, entry.id]);

  const assignedPartnerId = titleCpPartners[`${entry.id}_${currentActor.id}`] || '';
  const assignedPartner = state.actors.find((a) => a.id === assignedPartnerId);

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#141414] p-3 sm:p-4">
      <div className="flex gap-3">
        <Poster src={entry.poster} title={entry.title} size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold text-white">{entry.title}</h3>
              <p className="mt-1 text-[11px] text-[#777]">
                {entry.year} · {entry.country}
                {entry.season != null ? ` · ${formatSeasonLabel(entry.season)}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full px-2 py-1 text-[10px] ${
                  entry.status === 'COMPLETE'
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : entry.status === 'ONGOING'
                    ? 'bg-amber-500/15 text-amber-400'
                    : 'bg-white/[0.08] text-[#999]'
                }`}
              >
                {entry.status === 'COMPLETE'
                  ? 'Completed'
                  : entry.status[0] + entry.status.slice(1).toLowerCase()}
              </span>
              <button
                type="button"
                onClick={onRemoveCredit}
                className="rounded-md p-1.5 text-[#666] transition-colors hover:bg-[#E50914]/10 hover:text-[#E50914]"
                aria-label={`Remove ${entry.title} from filmography`}
                title="Remove from filmography"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-[#999]">
            <span
              className={`rounded-full px-2 py-1 ${
                credit.role === 'MAIN'
                  ? 'bg-[#E50914]/15 text-[#ff6970]'
                  : 'bg-white/[0.08] text-[#aaa]'
              }`}
            >
              {credit.role === 'MAIN' ? 'Main Role' : 'Supporting Role'}
            </span>
            <span className="truncate">as {credit.character || 'Character not set'}</span>
            {overallRating ? (
              <span className="inline-flex items-center gap-1 text-yellow-400">
                <Star className="h-3 w-3 fill-current" /> {formatRating(overallRating)}
              </span>
            ) : null}
            {favorite && (
              <Heart
                className="h-3.5 w-3.5 fill-[#E50914] text-[#E50914]"
                aria-label="Favorite"
              />
            )}
            {top10 && <span className="font-bold text-[#E50914]">Top 10 #{top10.rank}</span>}
          </div>

          {/* CP Partner Selector for this title (handles 2 or more Main/Supporting roles) */}
          {coStars.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 text-xs">
              <div className="flex items-center gap-1.5 text-[#aaa]">
                <Heart className="h-3.5 w-3.5 text-rose-400 fill-rose-400 shrink-0" />
                <span className="text-[11px] font-semibold text-[#888]">
                  CP Partner in this title:
                </span>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={assignedPartnerId}
                  onChange={(e) => onSetCpPartner(entry.id, e.target.value || null)}
                  className="rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 text-xs text-white outline-none hover:border-white/20 focus:border-rose-400 transition-colors cursor-pointer"
                >
                  <option value="">No CP Partner / Solo</option>
                  {coStars.map((cs) => {
                    const csRole = cs.filmography.find((c) => c.entryId === entry.id)?.role;
                    return (
                      <option key={cs.id} value={cs.id}>
                        {cs.name} ({csRole === 'MAIN' ? 'Main' : 'Supporting'})
                      </option>
                    );
                  })}
                </select>

                {assignedPartner && (
                  <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-300 border border-rose-500/30">
                    <Check className="h-3 w-3" />
                    <span>Linked</span>
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      <CreditEditor entry={entry} credit={credit} onSave={onSaveCredit} />
    </div>
  );
}

function ActorDetail({
  actor,
  titleCpPartners,
  onBack,
  onEdit,
  onOpenLinkCp,
  onOpenPairingsTab,
  onSelectActorId,
  onSetCpPartner,
}: {
  actor: Actor;
  titleCpPartners: Record<string, string>;
  onBack: () => void;
  onEdit: () => void;
  onOpenLinkCp: (actorId: string) => void;
  onOpenPairingsTab: () => void;
  onSelectActorId: (actorId: string) => void;
  onSetCpPartner: (entryId: string, partnerId: string | null) => void;
}) {
  const { state, dispatch, isFavorited, isInTop10 } = useApp();
  const [addingEntryId, setAddingEntryId] = useState('');
  const [entrySearch, setEntrySearch] = useState('');
  const [entryPickerOpen, setEntryPickerOpen] = useState(false);
  const [addingRole, setAddingRole] = useState<ActorRole>('MAIN');
  const [addingCharacter, setAddingCharacter] = useState('');

  // Pairings involving this actor
  const actorPairings = useMemo(() => {
    const stored = loadStoredPairings();
    const pairs: {
      pairId: string;
      partner: Actor;
      shipName: string;
      isFavorite: boolean;
      sharedCount: number;
    }[] = [];

    // Checked stored custom pairings
    for (const [id, record] of Object.entries(stored)) {
      if (record.actor1Id === actor.id || record.actor2Id === actor.id) {
        const partnerId = record.actor1Id === actor.id ? record.actor2Id : record.actor1Id;
        const partner = state.actors.find((a) => a.id === partnerId);
        if (partner && !pairs.some((p) => p.partner.id === partnerId)) {
          const sharedCount = actor.filmography.filter((c1) =>
            partner.filmography.some((c2) => c2.entryId === c1.entryId)
          ).length;
          pairs.push({
            pairId: id,
            partner,
            shipName: record.shipName || `${actor.name.split(' ')[0]}${partner.name.split(' ')[0]}`,
            isFavorite: Boolean(record.isFavorite),
            sharedCount,
          });
        }
      }
    }

    // Also check titleCpPartners
    for (const [key, partnerId] of Object.entries(titleCpPartners)) {
      if (key.endsWith(`_${actor.id}`)) {
        const partner = state.actors.find((a) => a.id === partnerId);
        if (partner && !pairs.some((p) => p.partner.id === partnerId)) {
          const pairId = makePairingId(actor.id, partnerId);
          const sharedCount = actor.filmography.filter((c1) =>
            partner.filmography.some((c2) => c2.entryId === c1.entryId)
          ).length;
          pairs.push({
            pairId,
            partner,
            shipName: `${actor.name.split(' ')[0]}${partner.name.split(' ')[0]}`,
            isFavorite: false,
            sharedCount,
          });
        }
      }
    }

    return pairs;
  }, [actor, state.actors, titleCpPartners]);

  const credits = actor.filmography
    .map((credit) => ({ credit, entry: state.entries.find((entry) => entry.id === credit.entryId) }))
    .filter((item): item is { credit: ActorCredit; entry: Entry } => Boolean(item.entry));
  const sortByRecentYear = (a: { entry: Entry }, b: { entry: Entry }) => b.entry.year - a.entry.year;
  const series = credits.filter(({ entry }) => entry.type === 'Series').sort(sortByRecentYear);
  const movies = credits.filter(({ entry }) => entry.type === 'Movie').sort(sortByRecentYear);
  const age = ageFromBirthDate(actor.birthDate);

  const addCredit = () => {
    if (!addingEntryId) return;
    dispatch({
      type: 'UPDATE_ACTOR_CREDIT',
      payload: { actorId: actor.id, entryId: addingEntryId, character: addingCharacter, role: addingRole },
    });
    setAddingEntryId('');
    setEntrySearch('');
    setEntryPickerOpen(false);
    setAddingCharacter('');
  };

  const renderCredits = (title: string, items: typeof credits) =>
    items.length > 0 ? (
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold">{title}</h2>
          <span className="rounded-full bg-white/[0.07] px-2 py-0.5 text-[10px] text-[#888]">{items.length}</span>
        </div>
        {items.map(({ credit, entry }) => (
          <FilmographyRow
            key={entry.id}
            entry={entry}
            credit={credit}
            rating={state.favorites.find((item) => item.entryId === entry.id) ?? state.ratings.find((item) => item.entryId === entry.id)}
            favorite={isFavorited(entry.id)}
            top10={isInTop10(entry.id)}
            currentActor={actor}
            titleCpPartners={titleCpPartners}
            onSaveCredit={(next) => dispatch({ type: 'UPDATE_ACTOR_CREDIT', payload: { actorId: actor.id, ...next } })}
            onRemoveCredit={() => dispatch({ type: 'REMOVE_ACTOR_CREDIT', payload: { actorId: actor.id, entryId: entry.id } })}
            onSetCpPartner={onSetCpPartner}
          />
        ))}
      </section>
    ) : null;

  const availableEntries = state.entries.filter((entry) => !actor.filmography.some((credit) => credit.entryId === entry.id));
  const selectedEntry = availableEntries.find((entry) => entry.id === addingEntryId);
  const matchingEntries = availableEntries
    .filter((entry) => {
      const normalizedQuery = entrySearch.trim().toLocaleLowerCase();
      if (!normalizedQuery) return true;
      return `${entry.title} ${entry.year} ${entry.country} ${entry.type}`.toLocaleLowerCase().includes(normalizedQuery);
    })
    .slice(0, 8);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <button type="button" onClick={onBack} className="flex items-center gap-2 text-sm text-[#B3B3B3] hover:text-white">
        <ArrowLeft className="h-4 w-4" /> Back to Actors
      </button>

      <section className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-gradient-to-br from-[#1c1113] via-[#141414] to-[#101010] p-5 sm:p-8">
        <div className="absolute -right-16 -top-20 h-56 w-56 rounded-full bg-[#E50914]/10 blur-3xl" />
        <div className="relative flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
          <ActorAvatar actor={actor} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#E50914]">Actor profile</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight">{actor.name}</h1>
            <p className="mt-2 text-sm text-[#B3B3B3]">{actor.nationality}{age !== null ? ` · ${age} years old` : ''}</p>
            <p className="mt-3 text-xs text-[#777]">{credits.length} {credits.length === 1 ? 'show' : 'shows'} in filmography</p>
          </div>
          <button type="button" onClick={onEdit} className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2 text-sm text-white hover:bg-white/10">
            <Edit3 className="h-4 w-4" /> Edit profile
          </button>
        </div>
      </section>

      {/* ── Couple Pairings (CP) Section on Actor Profile ── */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Heart className="h-4 w-4 text-rose-400 fill-rose-400" />
            <h2 className="text-base sm:text-lg font-bold">Couple Pairings (CP)</h2>
            <span className="rounded-full bg-white/[0.07] px-2 py-0.5 text-[10px] text-[#888]">
              {actorPairings.length}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onOpenLinkCp(actor.id)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/25 transition-colors tap-active"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Link / Tag CP Partner</span>
          </button>
        </div>

        {actorPairings.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {actorPairings.map((p) => (
              <div
                key={p.pairId}
                className="flex items-center justify-between p-3.5 rounded-2xl bg-[#141414] border border-white/[0.08] hover:border-white/20 transition-all"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    onClick={() => onSelectActorId(p.partner.id)}
                    className="w-11 h-11 rounded-full overflow-hidden bg-[#222] border-2 border-white/10 shrink-0 cursor-pointer hover:scale-105 transition-transform"
                    title={p.partner.name}
                  >
                    {p.partner.photo ? (
                      <img src={p.partner.photo} alt={p.partner.name} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#666]">
                        <UserRound className="w-5 h-5" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-white truncate">{p.shipName}</p>
                      {p.isFavorite && (
                        <Star className="w-3.5 h-3.5 text-rose-400 fill-rose-400 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-[#888] truncate">
                      Partner:{' '}
                      <strong
                        className="text-white hover:underline cursor-pointer"
                        onClick={() => onSelectActorId(p.partner.id)}
                      >
                        {p.partner.name}
                      </strong>
                    </p>
                    <p className="text-[10px] text-[#666] mt-0.5">
                      {p.sharedCount} joint {p.sharedCount === 1 ? 'project' : 'projects'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onOpenPairingsTab}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-white/[0.05] hover:bg-white/[0.1] text-white shrink-0 ml-2"
                >
                  CP Tracker &rarr;
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-4 rounded-2xl border border-dashed border-white/10 bg-white/[0.02] text-center text-xs text-[#777]">
            No verified CP partners linked yet. Assign a partner in their filmography below or click &ldquo;Link / Tag CP Partner&rdquo;.
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-4">
        <div className="mb-3 flex items-center gap-2">
          <Plus className="h-4 w-4 text-[#E50914]" />
          <h2 className="text-sm font-bold">Add to filmography</h2>
        </div>
        <div className="grid gap-2 sm:grid-cols-[1fr_170px_170px_auto]">
          <div className="relative">
            <Input
              value={selectedEntry ? `${selectedEntry.title} (${selectedEntry.year})` : entrySearch}
              onChange={(event) => {
                setEntrySearch(event.target.value);
                setAddingEntryId('');
                setEntryPickerOpen(true);
              }}
              onFocus={() => setEntryPickerOpen(true)}
              onBlur={() => window.setTimeout(() => setEntryPickerOpen(false), 120)}
              placeholder="Search your BL titles"
              className={fieldClass}
              aria-label="Search entries to add to filmography"
            />
            {entryPickerOpen && (
              <div className="absolute left-0 right-0 top-11 z-20 max-h-64 overflow-y-auto rounded-xl border border-white/10 bg-[#1a1a1a] p-1 shadow-2xl">
                {matchingEntries.length > 0 ? matchingEntries.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      setAddingEntryId(entry.id);
                      setEntrySearch('');
                      setEntryPickerOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs text-white hover:bg-[#E50914]/15"
                  >
                    <span className="min-w-0 truncate">{entry.title}</span>
                    <span className="ml-2 shrink-0 text-[10px] text-[#777]">{entry.year} · {entry.type}</span>
                  </button>
                )) : (
                  <p className="px-3 py-3 text-xs text-[#777]">No matching titles in your BL list.</p>
                )}
              </div>
            )}
          </div>
          <Input value={addingCharacter} onChange={(event) => setAddingCharacter(event.target.value)} placeholder="Character name" className={fieldClass} />
          <select value={addingRole} onChange={(event) => setAddingRole(event.target.value as ActorRole)} className={`w-full rounded-md border px-3 text-sm outline-none ${fieldClass}`}>
            <option value="MAIN">Main Role</option>
            <option value="SUPPORTING">Supporting Role</option>
          </select>
          <button type="button" onClick={addCredit} disabled={!addingEntryId} className="rounded-md bg-[#E50914] px-4 text-sm font-semibold text-white disabled:opacity-40">Add</button>
        </div>
        {availableEntries.length === 0 && <p className="mt-2 text-[11px] text-[#666]">All titles in your collection are already linked to this actor.</p>}
      </section>

      <div className="space-y-8">
        {renderCredits('Series', series)}
        {renderCredits('Movies', movies)}
        {credits.length === 0 && (
          <div className="rounded-2xl border border-white/[0.08] bg-[#141414] py-14 text-center">
            <FilmographyEmpty />
            <p className="mt-3 text-sm text-[#777]">No filmography yet</p>
            <p className="mt-1 text-xs text-[#555]">Link this actor to a title above.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function FilmographyEmpty() {
  return <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-white/[0.06]"><Star className="h-5 w-5 text-[#555]" /></div>;
}

function BulkCastDialog({
  open,
  onOpenChange,
  actors,
  entries,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actors: Actor[];
  entries: Entry[];
  onAdd: (entryIds: string[], role: ActorRole) => void;
}) {
  const [query, setQuery] = useState('');
  const [selectedEntryIds, setSelectedEntryIds] = useState<string[]>([]);
  const [role, setRole] = useState<ActorRole>('MAIN');
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const matchingEntries = [...entries]
    .filter((entry) => !normalizedQuery
      || `${entry.title} ${entry.year} ${entry.country} ${entry.type}`.toLocaleLowerCase().includes(normalizedQuery))
    .sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));

  const toggleEntry = (entryId: string) => {
    setSelectedEntryIds((current) => current.includes(entryId)
      ? current.filter((id) => id !== entryId)
      : [...current, entryId]);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-white/10 bg-[#101010] text-white sm:max-w-lg">
        <div>
          <p className="text-xs uppercase tracking-[0.16em] text-[#E50914]">Bulk cast</p>
          <h2 className="mt-1 text-xl font-bold">Add actors to entries</h2>
          <p className="mt-2 text-xs text-[#777]">
            Add {actors.length} selected actors to one or more BL entries at once.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {actors.map((actor) => (
            <span key={actor.id} className="rounded-full bg-white/[0.07] px-2.5 py-1 text-[11px] text-[#B3B3B3]">
              {actor.name}
            </span>
          ))}
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-medium text-[#B3B3B3]">
            Search entries
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search your BL titles"
              className={fieldClass}
              autoFocus
            />
          </label>
          <div className="max-h-64 overflow-y-auto rounded-xl border border-white/10 bg-black/20 p-1">
            {matchingEntries.length > 0 ? matchingEntries.map((entry) => {
              const selected = selectedEntryIds.includes(entry.id);
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => toggleEntry(entry.id)}
                  aria-pressed={selected}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors ${selected ? 'bg-[#E50914]/15' : 'hover:bg-white/[0.05]'}`}
                >
                  <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${selected ? 'border-[#E50914] bg-[#E50914] text-white' : 'border-white/20 text-transparent'}`}>
                    <Check className="h-3 w-3" />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-xs text-white">{entry.title}</span>
                  <span className="shrink-0 text-[10px] text-[#777]">{entry.year} · {entry.type}</span>
                </button>
              );
            }) : (
              <p className="px-3 py-4 text-center text-xs text-[#777]">No matching entries in your BL list.</p>
            )}
          </div>
          <p className="text-[11px] text-[#777]">{selectedEntryIds.length} {selectedEntryIds.length === 1 ? 'entry' : 'entries'} selected</p>
        </div>

        <label className="block text-xs font-medium text-[#B3B3B3]">
          Role for all selected credits
          <select value={role} onChange={(event) => setRole(event.target.value as ActorRole)} className={`w-full rounded-md border px-3 text-sm outline-none ${fieldClass}`}>
            <option value="MAIN">Main Role</option>
            <option value="SUPPORTING">Supporting Role</option>
          </select>
        </label>

        <p className="rounded-xl bg-white/[0.04] p-3 text-[11px] leading-relaxed text-[#777]">
          New credits start without a character name. You can add character names later from each actor&apos;s filmography.
        </p>

        <div className="flex justify-end gap-2 border-t border-white/[0.08] pt-4">
          <button type="button" onClick={() => onOpenChange(false)} className="rounded-lg px-4 py-2 text-sm text-[#B3B3B3] hover:bg-white/[0.06]">Cancel</button>
          <button
            type="button"
            disabled={selectedEntryIds.length === 0}
            onClick={() => onAdd(selectedEntryIds, role)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#E50914] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ListPlus className="h-4 w-4" /> Add cast
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function ActorsTab() {
  const { state, dispatch } = useApp();
  const [actorViewMode, setActorViewMode] = useState<'cast' | 'pairings'>('cast');
  const [selectedEntry, setSelectedEntry] = useState<Entry | null>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortOption>('nameAsc');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');
  const [nationalityFilter, setNationalityFilter] = useState('ALL');
  const [showFilters, setShowFilters] = useState(false);
  const [editingActor, setEditingActor] = useState<Actor | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [selectedActorId, setSelectedActorId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedActorIds, setSelectedActorIds] = useState<string[]>([]);
  const [bulkDialogOpen, setBulkDialogOpen] = useState(false);
  const [bulkDialogVersion, setBulkDialogVersion] = useState(0);

  // Title-specific CP partner assignments
  const [titleCpPartners, setTitleCpPartners] = useState<Record<string, string>>(loadTitleCpPartners);
  const [pairingModalActor1Id, setPairingModalActor1Id] = useState<string | null>(null);
  const [openPairingModalOnMount, setOpenPairingModalOnMount] = useState(false);

  useEffect(() => {
    const handleUpdate = () => {
      setTitleCpPartners(loadTitleCpPartners());
    };
    window.addEventListener(TITLE_CP_UPDATED_EVENT, handleUpdate);
    window.addEventListener(PAIRINGS_UPDATED_EVENT, handleUpdate);
    window.addEventListener('storage', handleUpdate);
    return () => {
      window.removeEventListener(TITLE_CP_UPDATED_EVENT, handleUpdate);
      window.removeEventListener(PAIRINGS_UPDATED_EVENT, handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, []);

  const handleSetCpPartner = (entryId: string, actorId: string, partnerId: string | null) => {
    setTitleCpPartner(entryId, actorId, partnerId);
    setTitleCpPartners(loadTitleCpPartners());
  };

  const selectedActor = state.actors.find((actor) => actor.id === selectedActorId) ?? null;
  const selectedActors = state.actors.filter((actor) => selectedActorIds.includes(actor.id));
  const nationalities = useMemo(() => [...new Set(state.actors.map((actor) => actor.nationality))].sort(), [state.actors]);

  const visibleActors = useMemo(() => {
    const filtered = state.actors.filter((actor) => {
      const matchesQuery = !query.trim() || actor.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
      const matchesNationality = nationalityFilter === 'ALL' || actor.nationality === nationalityFilter;
      const matchesRole = roleFilter === 'ALL' || actor.filmography.some((credit) => credit.role === roleFilter);
      return matchesQuery && matchesNationality && matchesRole;
    });
    return filtered.sort((a, b) => {
      if (sort === 'nameDesc') return b.name.localeCompare(a.name);
      if (sort === 'filmography') return b.filmography.length - a.filmography.length || a.name.localeCompare(b.name);
      if (sort === 'older' || sort === 'younger') {
        const aDate = a.birthDate || '9999-12-31';
        const bDate = b.birthDate || '9999-12-31';
        return sort === 'older' ? aDate.localeCompare(bDate) : bDate.localeCompare(aDate);
      }
      return a.name.localeCompare(b.name);
    });
  }, [nationalityFilter, query, roleFilter, sort, state.actors]);

  const openCreate = () => {
    setEditingActor(null);
    setFormOpen(true);
  };
  const openEdit = (actor: Actor) => {
    setEditingActor(actor);
    setFormOpen(true);
  };
  const saveActor = (actor: Actor) => {
    dispatch({ type: editingActor ? 'UPDATE_ACTOR' : 'ADD_ACTOR', payload: actor });
    setFormOpen(false);
    setEditingActor(null);
  };
  const toggleSelectionMode = () => {
    setSelectionMode((current) => !current);
    setSelectedActorIds([]);
  };
  const toggleActorSelection = (actorId: string) => {
    setSelectedActorIds((current) => current.includes(actorId)
      ? current.filter((id) => id !== actorId)
      : [...current, actorId]);
  };
  const openBulkDialog = () => {
    if (selectedActorIds.length < 2) return;
    setBulkDialogVersion((version) => version + 1);
    setBulkDialogOpen(true);
  };
  const addBulkCast = (entryIds: string[], role: ActorRole) => {
    dispatch({ type: 'BULK_ADD_ACTOR_CREDITS', payload: { actorIds: selectedActorIds, entryIds, role } });
    setBulkDialogOpen(false);
    setSelectionMode(false);
    setSelectedActorIds([]);
  };

  if (selectedActor) {
    return (
      <>
        <ActorDetail
          actor={selectedActor}
          titleCpPartners={titleCpPartners}
          onBack={() => setSelectedActorId(null)}
          onEdit={() => openEdit(selectedActor)}
          onOpenLinkCp={(actorId) => {
            setPairingModalActor1Id(actorId);
            setOpenPairingModalOnMount(true);
            setActorViewMode('pairings');
            setSelectedActorId(null);
          }}
          onOpenPairingsTab={() => {
            setActorViewMode('pairings');
            setSelectedActorId(null);
          }}
          onSelectActorId={(actorId) => setSelectedActorId(actorId)}
          onSetCpPartner={(entryId, partnerId) => handleSetCpPartner(entryId, selectedActor.id, partnerId)}
        />
        <Dialog open={formOpen} onOpenChange={(open) => !open && setFormOpen(false)}>
          <DialogContent className="max-h-[92vh] overflow-y-auto border-white/10 bg-[#101010] text-white sm:max-w-xl">
            <div className="mb-1 flex items-center justify-between">
              <div><p className="text-xs uppercase tracking-[0.16em] text-[#E50914]">Actors</p><h2 className="text-xl font-bold">Edit actor</h2></div>
            </div>
            <ActorForm actor={editingActor} onSave={saveActor} onCancel={() => setFormOpen(false)} />
          </DialogContent>
        </Dialog>
      </>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <UsersRound className="h-6 w-6 text-[#E50914]" />
            <h1 className="text-2xl font-extrabold tracking-tight">Actors &amp; Pairings</h1>
          </div>
          <p className="mt-1 text-sm text-[#777]">
            {actorViewMode === 'cast'
              ? 'Your cast library for main and supporting actors.'
              : 'Track recurring couple pairings (CPs), calculate on-screen chemistry, and log shared filmographies.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* View switcher */}
          <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-1">
            <button
              type="button"
              onClick={() => setActorViewMode('cast')}
              className={`flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all tap-active ${
                actorViewMode === 'cast'
                  ? 'bg-[#E50914] text-white shadow-sm'
                  : 'text-[#888] hover:bg-white/[0.04] hover:text-white'
              }`}
            >
              <UsersRound className="h-3.5 w-3.5" />
              <span>Cast Library</span>
            </button>
            <button
              type="button"
              onClick={() => setActorViewMode('pairings')}
              className={`flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all tap-active ${
                actorViewMode === 'pairings'
                  ? 'bg-[#E50914] text-white shadow-sm'
                  : 'text-[#888] hover:bg-white/[0.04] hover:text-white'
              }`}
            >
              <Heart className="h-3.5 w-3.5" />
              <span>Pairings &amp; CPs</span>
            </button>
          </div>

          {actorViewMode === 'cast' && (
            <>
              <button
                type="button"
                onClick={toggleSelectionMode}
                className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold ${
                  selectionMode ? 'bg-white/[0.1] text-white' : 'border border-white/10 bg-white/[0.04] text-[#B3B3B3]'
                }`}
              >
                <ListPlus className="h-4 w-4" /> {selectionMode ? 'Done selecting' : 'Select multiple'}
              </button>
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#E50914] px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-red-950/30"
              >
                <Plus className="h-4 w-4" /> Add actor
              </button>
            </>
          )}
        </div>
      </div>

      {actorViewMode === 'pairings' ? (
        <PairingsTracker
          onSelectEntry={(entry) => setSelectedEntry(entry)}
          onSelectActor={(id) => {
            setActorViewMode('cast');
            setSelectedActorId(id);
          }}
          initialActor1Id={pairingModalActor1Id || undefined}
          openCreateOnMount={openPairingModalOnMount}
          onCloseCreate={() => {
            setOpenPairingModalOnMount(false);
            setPairingModalActor1Id(null);
          }}
        />
      ) : (
        <>
          <div className="flex flex-col gap-2 rounded-2xl border border-white/[0.08] bg-[#111] p-3 sm:flex-row">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute left-3 top-3 h-4 w-4 text-[#666]" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search actors"
                className="h-10 border-white/10 bg-white/[0.04] pl-9 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowFilters((open) => !open)}
              className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg px-3 text-sm ${
                showFilters ? 'bg-[#E50914]/15 text-[#ff6970]' : 'bg-white/[0.05] text-[#B3B3B3]'
              }`}
            >
              <ChevronDown className={`h-4 w-4 transition-transform ${showFilters ? 'rotate-180' : ''}`} /> Filters
            </button>
            <label className="flex h-10 items-center gap-2 rounded-lg bg-white/[0.05] px-3 text-xs text-[#888]">
              <ArrowUpDown className="h-4 w-4" />
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value as SortOption)}
                className="bg-transparent text-xs text-white outline-none"
              >
                <option value="nameAsc">Name (A → Z)</option>
                <option value="nameDesc">Name (Z → A)</option>
                <option value="filmography">Filmography</option>
                <option value="older">Older</option>
                <option value="younger">Younger</option>
              </select>
            </label>
          </div>

          {selectionMode && (
            <div className="flex flex-col gap-3 rounded-2xl border border-[#E50914]/25 bg-[#E50914]/[0.06] p-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-bold text-white">{selectedActorIds.length} actors selected</p>
                <p className="mt-1 text-[11px] text-[#999]">Select at least 2 actors to add them as a cast together.</p>
              </div>
              <button
                type="button"
                onClick={openBulkDialog}
                disabled={selectedActorIds.length < 2}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#E50914] px-3 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ListPlus className="h-4 w-4" /> Add to entries
              </button>
            </div>
          )}

          <AnimatePresence initial={false}>
            {showFilters && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden"
              >
                <div className="flex flex-wrap gap-2 rounded-2xl border border-white/[0.08] bg-[#111] p-3">
                  {(['ALL', 'MAIN', 'SUPPORTING'] as RoleFilter[]).map((role) => (
                    <button
                      key={role}
                      type="button"
                      onClick={() => setRoleFilter(role)}
                      className={`rounded-full px-3 py-1.5 text-xs ${
                        roleFilter === role ? 'bg-[#E50914] text-white' : 'bg-white/[0.06] text-[#999]'
                      }`}
                    >
                      {role === 'ALL' ? 'All roles' : role === 'MAIN' ? 'Main Role' : 'Supporting Role'}
                    </button>
                  ))}
                  <select
                    value={nationalityFilter}
                    onChange={(event) => setNationalityFilter(event.target.value)}
                    className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-xs text-white outline-none"
                  >
                    <option value="ALL">All nationalities</option>
                    {nationalities.map((nationality) => (
                      <option key={nationality} value={nationality}>
                        {nationality}
                      </option>
                    ))}
                  </select>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {visibleActors.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-white/10 bg-[#111] py-20 text-center">
              <UsersRound className="mx-auto h-10 w-10 text-[#444]" />
              <h2 className="mt-4 text-lg font-bold">
                {state.actors.length === 0 ? 'Build your cast library' : 'No actors match these filters'}
              </h2>
              <p className="mx-auto mt-2 max-w-sm text-sm text-[#666]">
                {state.actors.length === 0
                  ? 'Add the main and supporting actors from your favorite BL series and movies.'
                  : 'Try a different search or filter.'}
              </p>
              {state.actors.length === 0 && (
                <button
                  type="button"
                  onClick={openCreate}
                  className="mt-5 rounded-xl bg-[#E50914] px-4 py-2 text-sm font-bold"
                >
                  Add your first actor
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-5 md:grid-cols-4 lg:grid-cols-5">
              {visibleActors.map((actor) => (
                <motion.div
                  key={actor.id}
                  layout
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`group relative min-w-0 text-center ${
                    selectionMode && selectedActorIds.includes(actor.id)
                      ? 'rounded-2xl bg-[#E50914]/10 ring-1 ring-[#E50914]/50'
                      : ''
                  }`}
                >
                  {selectionMode && (
                    <span
                      className={`absolute left-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full border ${
                        selectedActorIds.includes(actor.id)
                          ? 'border-[#E50914] bg-[#E50914] text-white'
                          : 'border-white/20 bg-[#161616] text-transparent'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      selectionMode ? toggleActorSelection(actor.id) : setSelectedActorId(actor.id)
                    }
                    aria-pressed={selectionMode ? selectedActorIds.includes(actor.id) : undefined}
                    className="flex w-full flex-col items-center rounded-2xl p-2 text-center transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E50914]"
                  >
                    <ActorAvatar actor={actor} size="md" />
                    <p className="mt-3 w-full truncate text-sm font-bold text-white">{actor.name}</p>
                    <p className="mt-1 w-full truncate text-xs text-[#777]">{actor.nationality}</p>
                    <span className="mt-2 text-[10px] text-[#555]">
                      {actor.filmography.length} {actor.filmography.length === 1 ? 'title' : 'titles'}
                    </span>
                  </button>
                  {!selectionMode && (
                    <div className="absolute right-0 top-0 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                      <button
                        type="button"
                        onClick={() => openEdit(actor)}
                        className="rounded-full bg-[#222] p-2 text-[#aaa] hover:text-white"
                        aria-label={`Edit ${actor.name}`}
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteId(actor.id)}
                        className="rounded-full bg-[#222] p-2 text-[#aaa] hover:text-[#E50914]"
                        aria-label={`Delete ${actor.name}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </motion.div>
              ))}
            </div>
          )}

          <Dialog open={formOpen} onOpenChange={(open) => !open && setFormOpen(false)}>
            <DialogContent className="max-h-[92vh] overflow-y-auto border-white/10 bg-[#101010] text-white sm:max-w-xl">
              <div className="mb-1 flex items-center justify-between">
                <div>
                  <p className="text-xs uppercase tracking-[0.16em] text-[#E50914]">Actors</p>
                  <h2 className="text-xl font-bold">{editingActor ? 'Edit actor' : 'Add actor'}</h2>
                </div>
              </div>
              <ActorForm actor={editingActor} onSave={saveActor} onCancel={() => setFormOpen(false)} />
            </DialogContent>
          </Dialog>

          <Dialog open={Boolean(deleteId)} onOpenChange={(open) => !open && setDeleteId(null)}>
            <DialogContent className="border-white/10 bg-[#141414] text-white sm:max-w-sm">
              <h2 className="text-lg font-bold">Delete actor?</h2>
              <p className="text-sm text-[#999]">
                This removes the actor and their filmography links. Your BL titles stay untouched.
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteId(null)}
                  className="rounded-lg px-3 py-2 text-sm text-[#aaa]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (deleteId) dispatch({ type: 'DELETE_ACTOR', payload: deleteId });
                    setDeleteId(null);
                  }}
                  className="rounded-lg bg-[#E50914] px-3 py-2 text-sm font-semibold"
                >
                  Delete
                </button>
              </div>
            </DialogContent>
          </Dialog>

          <BulkCastDialog
            key={bulkDialogVersion}
            open={bulkDialogOpen}
            onOpenChange={setBulkDialogOpen}
            actors={selectedActors}
            entries={state.entries}
            onAdd={addBulkCast}
          />
        </>
      )}

      <EntryModal
        isOpen={Boolean(selectedEntry)}
        onClose={() => setSelectedEntry(null)}
        entry={selectedEntry}
      />
    </div>
  );
}