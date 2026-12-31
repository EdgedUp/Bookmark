import {
  APP_STORAGE_KEYS,
  readAppStorage,
  writeAppStorage,
  type AppStorageSpec,
} from '../../utils/appStorage';
import {
  GLOSSARY_ENTRIES,
  REAL_WORLD_EXAMPLES,
  TUTORIAL_TRACKS,
  type GlossaryEntry,
  type RealWorldExample,
  type TutorialTrack,
} from './tutorialsData';

export interface TutorialProgressState {
  completedStepIds: string[];
  passedQuizIds: string[];
  lastTrackId: string | null;
}

export const EMPTY_TUTORIAL_PROGRESS: TutorialProgressState = {
  completedStepIds: [],
  passedQuizIds: [],
  lastTrackId: null,
};

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((item) => typeof item === 'string');
}

export const TUTORIAL_PROGRESS_SPEC: AppStorageSpec<TutorialProgressState> = {
  version: 1,
  defaultValue: EMPTY_TUTORIAL_PROGRESS,
  validate: (raw): raw is TutorialProgressState => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
    const obj = raw as Partial<TutorialProgressState>;
    return (
      isStringArray(obj.completedStepIds) &&
      isStringArray(obj.passedQuizIds) &&
      (obj.lastTrackId === null || typeof obj.lastTrackId === 'string')
    );
  },
};

const KNOWN_STEP_IDS = new Set(TUTORIAL_TRACKS.flatMap((t) => t.steps.map((step) => step.id)));
const KNOWN_QUIZ_IDS = new Set(TUTORIAL_TRACKS.map((t) => t.quiz.id));
const KNOWN_TRACK_IDS = new Set(TUTORIAL_TRACKS.map((t) => t.id));

/** Drop stale/foreign IDs from older builds and cap hostile storage. */
export function sanitizeTutorialProgress(state: TutorialProgressState): TutorialProgressState {
  return {
    completedStepIds: [...new Set(state.completedStepIds.filter((id) => KNOWN_STEP_IDS.has(id)))].slice(0, KNOWN_STEP_IDS.size),
    passedQuizIds: [...new Set(state.passedQuizIds.filter((id) => KNOWN_QUIZ_IDS.has(id)))].slice(0, KNOWN_QUIZ_IDS.size),
    lastTrackId: state.lastTrackId && KNOWN_TRACK_IDS.has(state.lastTrackId) ? state.lastTrackId : null,
  };
}

export function loadTutorialProgress(): TutorialProgressState {
  return sanitizeTutorialProgress(
    readAppStorage(APP_STORAGE_KEYS.tutorialProgress, TUTORIAL_PROGRESS_SPEC),
  );
}

export function saveTutorialProgress(state: TutorialProgressState): void {
  writeAppStorage(APP_STORAGE_KEYS.tutorialProgress, sanitizeTutorialProgress(state), TUTORIAL_PROGRESS_SPEC.version);
}

export function toggleStepComplete(
  state: TutorialProgressState,
  stepId: string,
  forceDone?: boolean,
): TutorialProgressState {
  const set = new Set(state.completedStepIds);
  const nextDone = forceDone ?? !set.has(stepId);
  if (nextDone) set.add(stepId);
  else set.delete(stepId);
  return { ...state, completedStepIds: [...set] };
}

export function markQuizPassed(
  state: TutorialProgressState,
  quizId: string,
): TutorialProgressState {
  if (state.passedQuizIds.includes(quizId)) return state;
  return { ...state, passedQuizIds: [...state.passedQuizIds, quizId] };
}

export interface OverallTutorialStats {
  completedSteps: number;
  totalSteps: number;
  passedQuizzes: number;
  totalQuizzes: number;
  masteredTracks: number;
  totalTracks: number;
  percent: number;
}

export function computeTrackProgress(
  track: TutorialTrack,
  progress: TutorialProgressState,
): { done: number; total: number; quizPassed: boolean; mastered: boolean; percent: number } {
  const doneSet = new Set(progress.completedStepIds);
  const total = track.steps.length;
  let done = 0;
  for (const step of track.steps) {
    if (doneSet.has(step.id)) done += 1;
  }
  const quizPassed = progress.passedQuizIds.includes(track.quiz.id);
  const mastered = done === total && quizPassed;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  return { done, total, quizPassed, mastered, percent };
}

export function computeOverallStats(
  progress: TutorialProgressState,
  tracks: readonly TutorialTrack[] = TUTORIAL_TRACKS,
): OverallTutorialStats {
  let completedSteps = 0;
  let totalSteps = 0;
  let passedQuizzes = 0;
  let masteredTracks = 0;
  for (const track of tracks) {
    const s = computeTrackProgress(track, progress);
    completedSteps += s.done;
    totalSteps += s.total;
    if (s.quizPassed) passedQuizzes += 1;
    if (s.mastered) masteredTracks += 1;
  }
  const percent = totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0;
  return {
    completedSteps,
    totalSteps,
    passedQuizzes,
    totalQuizzes: tracks.length,
    masteredTracks,
    totalTracks: tracks.length,
    percent,
  };
}

export function queryTerms(query: string): string[] {
  return query.trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
}

export function matchesAllTerms(haystack: string, terms: readonly string[]): boolean {
  const hay = haystack.toLowerCase();
  return terms.every((term) => hay.includes(term));
}

export function filterTracks(
  query: string,
  tracks: readonly TutorialTrack[] = TUTORIAL_TRACKS,
): TutorialTrack[] {
  const terms = queryTerms(query);
  if (!terms.length) return [...tracks];
  return tracks.filter((track) => matchesAllTerms([
    track.id,
    track.title,
    track.description,
    track.level,
    track.quiz.prompt,
    ...track.steps.flatMap((s) => [s.id, s.title, s.summary, s.realWorldTip, s.shortcut ?? '', ...s.instructions, ...s.actions.map((a) => a.label)]),
  ].join(' '), terms));
}

export interface NextTutorialStep {
  track: TutorialTrack;
  stepIndex: number;
}

/** First incomplete step, preferring the last-opened track. */
export function findNextTutorialStep(
  progress: TutorialProgressState,
  tracks: readonly TutorialTrack[] = TUTORIAL_TRACKS,
): NextTutorialStep | null {
  const done = new Set(progress.completedStepIds);
  const ordered = [...tracks].sort((a, b) => {
    if (a.id === progress.lastTrackId) return -1;
    if (b.id === progress.lastTrackId) return 1;
    return 0;
  });
  for (const track of ordered) {
    const stepIndex = track.steps.findIndex((step) => !done.has(step.id));
    if (stepIndex >= 0) return { track, stepIndex };
  }
  return null;
}

export function filterExamples(
  query: string,
  category: string,
  examples: readonly RealWorldExample[] = REAL_WORLD_EXAMPLES,
): RealWorldExample[] {
  const terms = queryTerms(query);
  return examples.filter((ex) => {
    if (category !== 'All' && ex.category !== category) return false;
    if (!terms.length) return true;
    return matchesAllTerms([
      ex.id,
      ex.title,
      ex.category,
      ex.scenario,
      ex.outcome,
      ...ex.sampleCommands,
      ...ex.steps.flatMap((s) => [s.tool, s.actionLabel, s.detail, s.command ?? '', s.action?.label ?? '']),
    ].join(' '), terms);
  });
}


export function filterGlossary(
  query: string,
  entries: readonly GlossaryEntry[] = GLOSSARY_ENTRIES,
): GlossaryEntry[] {
  const terms = queryTerms(query);
  if (!terms.length) return [...entries];
  return entries.filter((entry) =>
    matchesAllTerms(`${entry.term} ${entry.definition} ${entry.where}`, terms),
  );
}
