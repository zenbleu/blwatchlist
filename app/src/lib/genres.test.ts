import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GENRE_TAGS,
  MERGED_GENRE_ID_MAP,
  createCustomGenreTag,
  migrateEntryGenreIds,
} from './genres';

test('DEFAULT_GENRE_TAGS contains the exact 22 uncategorized merged genres', () => {
  assert.equal(DEFAULT_GENRE_TAGS.length, 22);
  assert.deepEqual(
    DEFAULT_GENRE_TAGS.map((tag) => tag.name),
    [
      'Drama',
      'Slice of Life',
      'Family',
      'Coming of Age',
      'Historical',
      'Medical',
      'Political',
      'Comedy',
      'School',
      'Workplace',
      'Entertainment Industry',
      'Music',
      'Dance',
      'Sports',
      'Action',
      'Crime',
      'Mystery',
      'Psychological',
      'Horror',
      'Fantasy',
      'Supernatural',
      'Sci-Fi',
    ],
  );
  for (const tag of DEFAULT_GENRE_TAGS) {
    assert.equal(tag.category, undefined);
  }
});

test('migrateEntryGenreIds remaps absorbed genres and deduplicates cleanly', () => {
  const input = [
    'genre-university',
    'genre-academic',
    'genre-youth',
    'genre-school',
    'genre-martial-arts',
    'genre-detective',
    'genre-legal',
    'genre-suspense',
    'genre-survival',
    'genre-magic',
    'genre-paranormal',
    'genre-science-fiction',
    'genre-post-apocalyptic',
    'custom-road-trip',
  ];

  const migrated = migrateEntryGenreIds(input);
  assert.deepEqual(migrated, [
    'genre-school',
    'genre-action',
    'genre-crime',
    'genre-mystery',
    'genre-horror',
    'genre-fantasy',
    'genre-supernatural',
    'genre-sci-fi',
    'custom-road-trip',
  ]);
  assert.equal(Object.keys(MERGED_GENRE_ID_MAP).length, 12);
});

test('createCustomGenreTag creates uncategorized custom tags with unique IDs', () => {
  const first = createCustomGenreTag('Road Trip', DEFAULT_GENRE_TAGS);
  const second = createCustomGenreTag('Road Trip', [...DEFAULT_GENRE_TAGS, first]);

  assert.equal(first.id, 'custom-road-trip');
  assert.equal(first.category, undefined);
  assert.equal(first.custom, true);
  assert.equal(second.id, 'custom-road-trip-2');
});
