import {
  APP_STORAGE_KEYS,
  readAppStorage,
  writeAppStorage,
  type AppStorageSpec,
} from '../../utils/appStorage';
import {
  REAL_WORLD_EXAMPLES,
  TUTORIAL_TRACKS,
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

export function loadTutorialProgress(): TutorialProgressState {
  const loaded = readAppStorage(APP_STORAGE_KEYS.tutorialProgress, TUTORIAL_PROGRESS_SPEC);
  return {
    completedStepIds: [...new Set(loaded.completedStepIds)],
    passedQuizIds: [...new Set(loaded.passedQuizIds)],
    lastTrackId: loaded.lastTrackId,
  };
}

export function saveTutorialProgress(state: TutorialProgressState): void {
  writeAppStorage(APP_STORAGE_KEYS.tutorialProgress, state, TUTORIAL_PROGRESS_SPEC.version);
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

export function filterTracks(
  query: string,
  tracks: readonly TutorialTrack[] = TUTORIAL_TRACKS,
): TutorialTrack[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...tracks];
  return tracks.filter((track) => {
    const hay = [
      track.title,
      track.description,
      track.level,
      ...track.steps.flatMap((s) => [s.title, s.summary, s.realWorldTip, ...s.instructions]),
    ].join(' ').toLowerCase();
    return hay.includes(q);
  });
}

export function filterExamples(
  query: string,
  category: string,
  examples: readonly RealWorldExample[] = REAL_WORLD_EXAMPLES,
): RealWorldExample[] {
  const q = query.trim().toLowerCase();
  return examples.filter((ex) => {
    if (category !== 'All' && ex.category !== category) return false;
    if (!q) return true;
    const hay = [
      ex.title,
      ex.category,
      ex.scenario,
      ex.outcome,
      ...ex.sampleCommands,
      ...ex.steps.flatMap((s) => [s.tool, s.actionLabel, s.detail, s.command ?? '']),
    ].join(' ').toLowerCase();
    return hay.includes(q);
  });
}
