import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Circle,
  Copy,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useViewerStore } from '../../state/viewerStore';
import { requestConfirm } from '../../utils/dialogService';
import {
  FEATURE_REFERENCE,
  TUTORIAL_TRACKS,
  findSampleById,
  type TutorialAction,
  type TutorialTrack,
} from './tutorialsData';
import {
  EMPTY_TUTORIAL_PROGRESS,
  computeOverallStats,
  computeTrackProgress,
  filterExamples,
  filterGlossary,
  filterTracks,
  findNextTutorialStep,
  loadTutorialProgress,
  markQuizPassed,
  matchesAllTerms,
  queryTerms,
  saveTutorialProgress,
  toggleStepComplete,
  type TutorialProgressState,
} from './tutorialsEngine';

type HubTab = 'tours' | 'examples' | 'reference';

const EXAMPLE_CATEGORIES = [
  'All',
  'Power & SI',
  'Stackup & DFM',
  'Review & ECO',
  'Rework & Lab',
  '3D Models',
  'Import Triage',
] as const;

export interface TutorialActionHandlers {
  hasBoard: boolean;
  onLoadSample: (sampleId: string) => void;
  onOpenTab: (tab: Extract<TutorialAction, { type: 'open-tab' }>['tab']) => void;
  onSetView: (preset: 'top' | 'bottom' | 'iso') => void;
  onToggleXray: (on?: boolean) => void;
  onToggleBareBoard: () => void;
  onOpenAppearance: () => void;
  onOpenSection: () => void;
  onOpenCommandPalette: () => void;
  onOpenWarnings: () => void;
  onOpenAbout: () => void;
  onStartTour: () => void;
  onRunCommand: (command: string) => void;
  onToast: (msg: string) => void;
}

export interface TutorialsModalProps {
  open: boolean;
  onClose: () => void;
  actions: TutorialActionHandlers;
}

function actionRequiresBoard(action: TutorialAction): boolean {
  return (
    action.type !== 'load-sample' &&
    action.type !== 'open-about' &&
    action.type !== 'open-warnings'
  );
}

export function TutorialsModal({ open, onClose, actions }: TutorialsModalProps) {
  const [hubTab, setHubTab] = useState<HubTab>('tours');
  const docked = useViewerStore((s) => s.tutorialsDocked);
  const tutorialTarget = useViewerStore((s) => s.tutorialTarget);
  const setDocked = useCallback((next: boolean) => useViewerStore.getState().setTutorialsDocked(next), []);
  const [query, setQuery] = useState('');
  const [exampleCategory, setExampleCategory] = useState<string>('All');
  const [progress, setProgress] = useState<TutorialProgressState>(() => loadTutorialProgress());
  const [selectedTrackId, setSelectedTrackId] = useState<string>(
    () => loadTutorialProgress().lastTrackId ?? TUTORIAL_TRACKS[0].id,
  );
  const [stepIndex, setStepIndex] = useState(0);
  const [quizChoice, setQuizChoice] = useState<number | null>(null);
  const [quizFeedback, setQuizFeedback] = useState<string | null>(null);
  const [quizAttempts, setQuizAttempts] = useState(0);

  const modalRef = useRef<HTMLDivElement>(null);
  const handledTargetTokenRef = useRef<number | null>(null);
  const prevActiveTrackIdRef = useRef<string | null>(null);
  const pendingTrackStepRef = useRef<{ trackId: string; stepIndex: number } | null>(null);
  useFocusTrap(modalRef, open && !docked);

  useEffect(() => {
    if (!open) setDocked(false);
  }, [open, setDocked]);

  const updateProgress = useCallback((next: TutorialProgressState) => {
    setProgress(next);
    saveTutorialProgress(next);
  }, []);

  const overallStats = useMemo(() => computeOverallStats(progress), [progress]);
  const visibleTracks = useMemo(() => filterTracks(query), [query]);
  const visibleExamples = useMemo(
    () => filterExamples(query, exampleCategory),
    [query, exampleCategory],
  );

  const activeTrack: TutorialTrack = useMemo(() => {
    // Search owns the detail pane: never show a non-matching track
    // beside a filtered list. Invalid persisted IDs fall back safely.
    return (
      visibleTracks.find((t) => t.id === selectedTrackId) ??
      visibleTracks[0] ??
      TUTORIAL_TRACKS.find((t) => t.id === selectedTrackId) ??
      TUTORIAL_TRACKS[0]
    );
  }, [selectedTrackId, visibleTracks]);

  // Reset step & quiz state when search switches the active track implicitly.
  useEffect(() => {
    const prevId = prevActiveTrackIdRef.current;
    prevActiveTrackIdRef.current = activeTrack.id;
    if (prevId === null || prevId === activeTrack.id) return;
    const pending = pendingTrackStepRef.current;
    if (pending && pending.trackId === activeTrack.id) {
      pendingTrackStepRef.current = null;
      return;
    }
    setStepIndex(0);
    setQuizChoice(null);
    setQuizFeedback(null);
    setQuizAttempts(0);
  }, [activeTrack.id]);

  // Apply contextual deep-link targets triggered by the inspector `?` button.
  useEffect(() => {
    if (!open || !tutorialTarget) return;
    if (handledTargetTokenRef.current === tutorialTarget.token) return;
    handledTargetTokenRef.current = tutorialTarget.token;
    const track = TUTORIAL_TRACKS.find((t) => t.id === tutorialTarget.trackId);
    if (!track) return;
    const clampedStep = Math.min(Math.max(0, tutorialTarget.stepIndex), track.steps.length - 1);
    pendingTrackStepRef.current = { trackId: track.id, stepIndex: clampedStep };
    setHubTab('tours');
    setQuery('');
    setSelectedTrackId(track.id);
    setStepIndex(clampedStep);
    setQuizChoice(null);
    setQuizFeedback(null);
    setQuizAttempts(0);
    setProgress((prev) => {
      const next = { ...prev, lastTrackId: track.id };
      saveTutorialProgress(next);
      return next;
    });
  }, [open, tutorialTarget]);

  const nextStep = useMemo(() => findNextTutorialStep(progress), [progress]);

  const activeTrackStats = useMemo(
    () => computeTrackProgress(activeTrack, progress),
    [activeTrack, progress],
  );

  const safeStepIndex = Math.min(Math.max(0, stepIndex), activeTrack.steps.length - 1);
  const activeStep = activeTrack.steps[safeStepIndex];
  const stepCompleted = progress.completedStepIds.includes(activeStep.id);

  const selectTrack = useCallback(
    (trackId: string, nextStepIndex = 0) => {
      pendingTrackStepRef.current = { trackId, stepIndex: nextStepIndex };
      setSelectedTrackId(trackId);
      setStepIndex(nextStepIndex);
      setQuizChoice(null);
      setQuizFeedback(null);
      setQuizAttempts(0);
      updateProgress({ ...progress, lastTrackId: trackId });
    },
    [progress, updateProgress],
  );

  const runAction = useCallback(
    (action: TutorialAction, autoDock = true) => {
      if (actionRequiresBoard(action) && !actions.hasBoard) {
        actions.onToast('Load a board or click a bundled sample first to run that interactive action.');
        return;
      }
      switch (action.type) {
        case 'load-sample':
          actions.onLoadSample(action.sampleId);
          break;
        case 'open-tab':
          actions.onOpenTab(action.tab);
          break;
        case 'set-view':
          actions.onSetView(action.preset);
          break;
        case 'toggle-xray':
          actions.onToggleXray(action.on);
          break;
        case 'toggle-bare-board':
          actions.onToggleBareBoard();
          break;
        case 'open-appearance':
          actions.onOpenAppearance();
          break;
        case 'open-section':
          actions.onOpenSection();
          break;
        case 'open-command-palette':
          actions.onOpenCommandPalette();
          break;
        case 'open-warnings':
          actions.onOpenWarnings();
          break;
        case 'open-about':
          actions.onOpenAbout();
          break;
        case 'start-tour':
          actions.onStartTour();
          break;
        case 'run-command':
          actions.onRunCommand(action.command);
          break;
      }
      if (autoDock && action.type !== 'open-about' && action.type !== 'open-warnings') {
        setDocked(true);
      }
    },
    [actions, setDocked],
  );

  const copyCommand = useCallback(
    (cmd: string) => {
      const text = cmd.trim();
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(text).then(
          () => actions.onToast(`Copied command: ${text}`),
          () => actions.onToast(`Copy failed — type ${text} in Ctrl+K`),
        );
      } else {
        actions.onToast(`Type ${text} in Ctrl+K`);
      }
    },
    [actions],
  );

  const handleCheckQuiz = useCallback(() => {
    if (quizChoice === null) return;
    if (quizChoice === activeTrack.quiz.correctIndex) {
      updateProgress(markQuizPassed(progress, activeTrack.quiz.id));
      setQuizFeedback(`Correct! ${activeTrack.quiz.explanation}`);
    } else {
      const attempts = quizAttempts + 1;
      setQuizAttempts(attempts);
      setQuizFeedback(
        attempts >= 2
          ? `Not quite. Review the track steps, then try again. Explanation: ${activeTrack.quiz.explanation}`
          : 'Not quite — re-read the step tips and try once more before the explanation is revealed.',
      );
    }
  }, [activeTrack.quiz, progress, quizAttempts, quizChoice, updateProgress]);

  const handleResetProgress = useCallback(async () => {
    const ok = await requestConfirm({
      title: 'Reset tutorial progress?',
      message: 'This clears your completed tutorial steps and quiz checkmarks. Your board data and settings are untouched.',
      confirmLabel: 'Reset progress',
      tone: 'danger',
    });
    if (!ok) return;
    updateProgress({ ...EMPTY_TUTORIAL_PROGRESS });
    setSelectedTrackId(TUTORIAL_TRACKS[0].id);
    setStepIndex(0);
    setQuery('');
    setExampleCategory('All');
    setHubTab('tours');
    setQuizChoice(null);
    setQuizFeedback(null);
    setQuizAttempts(0);
    actions.onToast('Tutorial progress reset.');
  }, [actions, updateProgress]);

  const filteredCommands = useMemo(() => {
    const terms = queryTerms(query);
    if (!terms.length) return FEATURE_REFERENCE.superCommands;
    return FEATURE_REFERENCE.superCommands.filter((c) =>
      matchesAllTerms(`${c.syntax} ${c.description} ${c.badge}`, terms),
    );
  }, [query]);

  const filteredShortcuts = useMemo(() => {
    const terms = queryTerms(query);
    if (!terms.length) return FEATURE_REFERENCE.shortcuts;
    return FEATURE_REFERENCE.shortcuts.filter((s) =>
      matchesAllTerms(`${s.keys} ${s.action} ${s.scope}`, terms),
    );
  }, [query]);

  const filteredWorkspaces = useMemo(() => {
    const terms = queryTerms(query);
    if (!terms.length) return FEATURE_REFERENCE.workspaces;
    return FEATURE_REFERENCE.workspaces
      .map((ws) => ({
        ...ws,
        tools: ws.tools.filter((t) =>
          matchesAllTerms(`${ws.label} ${t.label} ${t.description} ${t.keywords}`, terms),
        ),
      }))
      .filter((ws) => ws.tools.length > 0);
  }, [query]);

  const filteredGlossary = useMemo(() => filterGlossary(query), [query]);
  const filteredSamples = useMemo(() => {
    const terms = queryTerms(query);
    if (!terms.length) return FEATURE_REFERENCE.samples;
    return FEATURE_REFERENCE.samples.filter((sample) =>
      matchesAllTerms(`${sample.id} ${sample.name} ${sample.description ?? ''} ${sample.format ?? ''}`, terms),
    );
  }, [query]);

  if (!open) return null;

  // Compact non-blocking floating Step Coach so users can interact with the live 3D board & panels.
  if (docked) {
    return (
      <aside
        data-testid="tutorial-step-coach"
        aria-label="Interactive Step Coach"
        className="pointer-events-auto fixed bottom-4 left-4 z-40 w-[min(390px,calc(100vw-2rem))] rounded-xl border border-[var(--pcb-info-border)] bg-[var(--pcb-surface)] p-3 text-xs pcb-text-primary shadow-2xl backdrop-blur"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide pcb-text-info">
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                {activeTrack.badge} · Step {safeStepIndex + 1}/{activeTrack.steps.length}
              </span>
            </div>
            <div className="mt-0.5 truncate text-[13px] font-semibold pcb-text-primary">
              {activeStep.title}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setDocked(false)}
              className="rounded p-1 text-slate-300 hover:bg-slate-800 hover:text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              title="Expand full Tutorials & Field Guide"
              aria-label="Expand full tutorial hub"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              title="Close tutorials"
              aria-label="Close tutorials"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">{activeStep.summary}</p>
        {activeStep.actions.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {activeStep.actions.slice(0, 3).map((action) => (
              <button
                key={`${activeStep.id}-${action.label}`}
                type="button"
                onClick={() => runAction(action, true)}
                className="inline-flex min-h-[26px] items-center gap-1 rounded border border-cyan-500/40 bg-cyan-950/60 px-2 py-0.5 text-[11px] font-medium text-cyan-200 hover:bg-cyan-900/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                <Play className="h-3 w-3" />
                <span>{action.label}</span>
              </button>
            ))}
          </div>
        )}
        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-800 pt-2">
          <button
            type="button"
            onClick={() => updateProgress(toggleStepComplete(progress, activeStep.id))}
            className={`inline-flex min-h-[26px] items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              stepCompleted
                ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-500/40'
                : 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            {stepCompleted ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
            <span>{stepCompleted ? 'Done' : 'Mark done'}</span>
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={safeStepIndex === 0}
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
              className="inline-flex min-h-[26px] items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            >
              <ArrowLeft className="h-3 w-3" /> Prev
            </button>
            <button
              type="button"
              disabled={safeStepIndex >= activeTrack.steps.length - 1}
              onClick={() => setStepIndex((i) => Math.min(activeTrack.steps.length - 1, i + 1))}
              className="inline-flex min-h-[26px] items-center gap-1 rounded border border-cyan-500/50 bg-cyan-600/80 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-cyan-500 disabled:opacity-40"
            >
              Next <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      </aside>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tutorialsModalTitle"
      data-testid="tutorials-modal"
    >
      <div
        ref={modalRef}
        className="flex h-[min(860px,calc(100vh-2rem))] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[var(--pcb-control-border)] bg-[var(--pcb-surface)] text-xs pcb-text-primary shadow-2xl"
      >
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--pcb-border)] bg-[var(--pcb-surface-muted)] px-4 py-3">
          <div className="min-w-0">
            <h2 id="tutorialsModalTitle" className="flex items-center gap-2 text-sm font-semibold pcb-text-primary">
              <BookOpen className="h-4 w-4 pcb-text-info" />
              <span>Interactive Tutorials &amp; Field Guide</span>
              <span className="pcb-badge-info hidden rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold sm:inline">
                {overallStats.percent}% · {overallStats.completedSteps}/{overallStats.totalSteps} steps
              </span>
            </h2>
            <p className="mt-0.5 text-[11px] pcb-text-muted">
              Hands-on walkthroughs, real-world case studies, and copyable super-commands for every PCB viewer tool. Press <kbd className="pcb-control rounded px-1 font-mono text-[10px]">?</kbd> anytime.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {nextStep && (
              <button
                type="button"
                data-testid="tutorials-continue-btn"
                onClick={() => {
                  setHubTab('tours');
                  setQuery('');
                  selectTrack(nextStep.track.id, nextStep.stepIndex);
                }}
                className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-emerald-500/50 bg-emerald-950/60 px-2.5 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-900/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                title={`Continue ${nextStep.track.title}, step ${nextStep.stepIndex + 1}`}
              >
                <Play className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Continue</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setDocked(true)}
              data-testid="tutorials-dock-btn"
              className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-cyan-500/60 hover:text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              title="Dock as compact Step Coach while interacting with the live 3D board"
            >
              <Minimize2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Dock Coach</span>
            </button>
            <button
              type="button"
              onClick={() => void handleResetProgress()}
              className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              title="Reset saved tutorial progress"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Reset</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Tutorials & Field Guide"
              className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-md border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Tabs & Search */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/90 px-4 py-2">
          <div role="tablist" aria-label="Tutorial sections" className="flex flex-wrap gap-1.5">
            {([
              ['tours', 'Interactive Tours', BookOpen],
              ['examples', 'Real-World Examples', Sparkles],
              ['reference', 'Reference & Commands', Terminal],
            ] as const).map(([id, label, Icon]) => {
              const active = hubTab === id;
              return (
                <button
                  key={id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  data-testid={`tutorials-tab-${id}`}
                  onClick={() => setHubTab(id)}
                  className={`inline-flex min-h-[28px] items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    active
                      ? 'border-cyan-500/70 bg-cyan-950/70 text-cyan-200'
                      : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
          <label className="relative flex min-w-[200px] flex-1 max-w-xs items-center">
            <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tutorials, tools, >commands…"
              aria-label="Search tutorials and reference"
              className="w-full rounded-md border border-slate-700 bg-slate-950/80 py-1.5 pl-8 pr-7 text-[11px] text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear tutorial search"
                onClick={() => setQuery('')}
                className="absolute right-1.5 rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </label>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {hubTab === 'tours' && (
            <div className="grid gap-4 lg:grid-cols-[270px_1fr]">
              {/* Track list */}
              <nav aria-label="Tutorial tracks" className="space-y-2">
                {visibleTracks.map((track) => {
                  const stats = computeTrackProgress(track, progress);
                  const selected = track.id === activeTrack.id;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      data-testid={`tutorial-track-${track.id}`}
                      onClick={() => selectTrack(track.id)}
                      className={`w-full rounded-xl border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                        selected
                          ? 'border-cyan-500/70 bg-cyan-950/40'
                          : 'border-slate-800 bg-slate-950/50 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-bold text-cyan-300">
                          TRACK {track.badge} · {track.level}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {stats.mastered ? '★ Mastered' : `${stats.done}/${stats.total}`}
                        </span>
                      </div>
                      <div className="mt-1 text-[12px] font-semibold text-slate-100">{track.title}</div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full transition-all ${stats.mastered ? 'bg-emerald-500' : 'bg-cyan-500'}`}
                          style={{ width: `${stats.percent}%` }}
                        />
                      </div>
                      <div className="mt-1 text-[10px] text-slate-400">~{track.estimatedMinutes} min</div>
                    </button>
                  );
                })}
                {visibleTracks.length === 0 && (
                  <p className="rounded-lg border border-slate-800 bg-slate-950/40 p-3 text-[11px] text-slate-400">
                    No tutorial tracks match &ldquo;{query}&rdquo;.
                  </p>
                )}
              </nav>

              {/* Active track detail */}
              {visibleTracks.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-[12px] text-slate-300">
                  No tracks match every search term. Clear the search or try terms like
                  {' '}<button type="button" className="text-cyan-300 hover:underline" onClick={() => setQuery('verify itinerary')}>verify itinerary</button>,
                  {' '}<button type="button" className="text-cyan-300 hover:underline" onClick={() => setQuery('accessory fit')}>accessory fit</button>, or
                  {' '}<button type="button" className="text-cyan-300 hover:underline" onClick={() => setQuery('')}>show all tracks</button>.
                </div>
              ) : (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-mono text-[10px] font-semibold uppercase tracking-wide text-cyan-300">
                        Track {activeTrack.badge} · {activeTrack.level} · ~{activeTrack.estimatedMinutes} min
                      </div>
                      <h3 className="mt-0.5 text-base font-semibold text-slate-100">{activeTrack.title}</h3>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{activeTrack.description}</p>
                    </div>
                    {(() => {
                      const sample = findSampleById(activeTrack.recommendedSampleId);
                      if (!sample) return null;
                      return (
                        <button
                          type="button"
                          onClick={() => runAction({ type: 'load-sample', sampleId: sample.id, label: sample.name }, true)}
                          className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md border border-cyan-500/50 bg-cyan-950/70 px-2.5 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-900/80"
                        >
                          <Play className="h-3.5 w-3.5" />
                          <span>Load {sample.name}</span>
                        </button>
                      );
                    })()}
                  </div>

                  {/* Step pills */}
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {activeTrack.steps.map((s, idx) => {
                      const done = progress.completedStepIds.includes(s.id);
                      const isCur = idx === safeStepIndex;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setStepIndex(idx)}
                          className={`inline-flex min-h-[26px] items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                            isCur
                              ? 'border-cyan-400 bg-cyan-950 text-cyan-100'
                              : done
                                ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300'
                                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          {done ? <CheckCircle2 className="h-3 w-3" /> : <span className="font-mono text-[10px]">{idx + 1}</span>}
                          <span>{s.title}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Current step card */}
                <section className="rounded-xl border border-slate-700/80 bg-slate-950/80 p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 font-mono text-[10px] text-cyan-300">
                        <span>STEP {safeStepIndex + 1} OF {activeTrack.steps.length}</span>
                        {activeStep.shortcut && (
                          <kbd className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-slate-200">
                            {activeStep.shortcut}
                          </kbd>
                        )}
                      </div>
                      <h4 className="mt-1 text-sm font-semibold text-slate-100">{activeStep.title}</h4>
                      <p className="mt-0.5 text-[12px] text-slate-300">{activeStep.summary}</p>
                    </div>
                    <button
                      type="button"
                      data-testid="tutorial-mark-step-done"
                      onClick={() => updateProgress(toggleStepComplete(progress, activeStep.id))}
                      className={`inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
                        stepCompleted
                          ? 'border-emerald-500/50 bg-emerald-950/60 text-emerald-200'
                          : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                      }`}
                    >
                      {stepCompleted ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
                      <span>{stepCompleted ? 'Completed' : 'Mark complete'}</span>
                    </button>
                  </div>

                  <ol className="list-decimal space-y-1.5 pl-5 text-[12px] leading-relaxed text-slate-200">
                    {activeStep.instructions.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ol>

                  <div className="rounded-lg border border-amber-500/30 bg-amber-950/30 p-2.5 text-[11px] leading-relaxed text-amber-100">
                    <strong className="text-amber-300">Real-world tip:</strong> {activeStep.realWorldTip}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {activeStep.actions.map((action) => {
                      const needsBoard = actionRequiresBoard(action) && !actions.hasBoard;
                      return (
                        <button
                          key={action.label}
                          type="button"
                          disabled={needsBoard}
                          title={needsBoard ? 'Load a board or sample first' : `Try live: ${action.label}`}
                          onClick={() => runAction(action, true)}
                          className="inline-flex min-h-[30px] items-center gap-1.5 rounded-md border border-cyan-500/50 bg-cyan-600/80 px-3 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <Play className="h-3.5 w-3.5" />
                          <span>{action.label}</span>
                        </button>
                      );
                    })}
                    {activeStep.requiresBoard && !actions.hasBoard && (
                      <span className="text-[11px] text-amber-300">
                        Load a sample board above to unlock live actions for this step.
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-800 pt-3">
                    <button
                      type="button"
                      disabled={safeStepIndex === 0}
                      onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                      className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-3 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" /> Previous Step
                    </button>
                    <button
                      type="button"
                      disabled={safeStepIndex >= activeTrack.steps.length - 1}
                      onClick={() => setStepIndex((i) => Math.min(activeTrack.steps.length - 1, i + 1))}
                      className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-cyan-500/50 bg-slate-800 px-3 py-1 text-[11px] font-medium text-cyan-200 hover:bg-slate-700 disabled:opacity-40"
                    >
                      Next Step <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </section>

                {/* Track quiz check */}
                <section className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-[12px] font-semibold text-slate-100">Quick Check — {activeTrack.title}</h4>
                    {activeTrackStats.quizPassed && (
                      <span className="rounded-full border border-emerald-500/40 bg-emerald-950/60 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                        ✓ Passed
                      </span>
                    )}
                  </div>
                  <p className="text-[12px] text-slate-300">{activeTrack.quiz.prompt}</p>
                  <div className="space-y-1.5">
                    {activeTrack.quiz.options.map((opt, idx) => (
                      <label
                        key={opt}
                        className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-[11px] transition-colors ${
                          quizChoice === idx
                            ? 'border-cyan-500/70 bg-cyan-950/40 text-cyan-100'
                            : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`quiz-${activeTrack.quiz.id}`}
                          checked={quizChoice === idx}
                          onChange={() => {
                            setQuizChoice(idx);
                            setQuizFeedback(null);
                          }}
                          className="accent-cyan-500"
                        />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={quizChoice === null}
                      onClick={handleCheckQuiz}
                      className="rounded-md border border-cyan-500/50 bg-cyan-600/80 px-3 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500 disabled:opacity-40"
                    >
                      Check Answer
                    </button>
                    {quizFeedback && (
                      <span
                        className={`text-[11px] ${
                          quizChoice === activeTrack.quiz.correctIndex ? 'text-emerald-300' : 'text-amber-300'
                        }`}
                      >
                        {quizFeedback}
                      </span>
                    )}
                  </div>
                </section>
              </div>
              )}
            </div>
          )}

          {hubTab === 'examples' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {EXAMPLE_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setExampleCategory(cat)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      exampleCategory === cat
                        ? 'border-cyan-500/70 bg-cyan-950/70 text-cyan-200'
                        : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {visibleExamples.map((ex) => {
                  const sample = findSampleById(ex.recommendedSampleId);
                  return (
                    <article
                      key={ex.id}
                      data-testid={`tutorial-example-${ex.id}`}
                      className="flex flex-col rounded-xl border border-slate-800 bg-slate-950/60 p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="rounded-full border border-cyan-500/40 bg-cyan-950/50 px-2 py-0.5 font-mono text-[10px] font-semibold text-cyan-200">
                          {ex.category}
                        </span>
                        {sample && (
                          <span className="font-mono text-[10px] text-slate-400">
                            Sample: {sample.name}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-2 text-sm font-semibold text-slate-100">{ex.title}</h3>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-300">{ex.scenario}</p>

                      <ol className="mt-3 flex-1 space-y-2 border-t border-slate-800 pt-3">
                        {ex.steps.map((step, i) => (
                          <li key={i} className="flex items-start justify-between gap-2 text-[11px]">
                            <div className="min-w-0">
                              <span className="font-semibold text-cyan-300">{i + 1}. {step.tool}:</span>{' '}
                              <span className="text-slate-300">{step.detail}</span>
                              {step.command && (
                                <code className="ml-1 rounded bg-slate-800 px-1 py-0.5 font-mono text-[10px] text-amber-200">
                                  {step.command}
                                </code>
                              )}
                            </div>
                            {step.action && (
                              <button
                                type="button"
                                disabled={actionRequiresBoard(step.action) && !actions.hasBoard}
                                onClick={() => step.action && runAction(step.action, true)}
                                className="shrink-0 rounded border border-cyan-500/40 bg-cyan-950/60 px-2 py-0.5 text-[10px] font-medium text-cyan-200 hover:bg-cyan-900/70 disabled:opacity-40"
                              >
                                Run
                              </button>
                            )}
                          </li>
                        ))}
                      </ol>

                      <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-950/25 px-2.5 py-1.5 text-[11px] text-emerald-200">
                        <strong>Outcome:</strong> {ex.outcome}
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        {ex.sampleCommands.map((cmd) => (
                          <button
                            key={cmd}
                            type="button"
                            onClick={() => copyCommand(cmd)}
                            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-200 hover:border-cyan-500/60"
                            title="Copy command for Ctrl+K"
                          >
                            <Copy className="h-3 w-3 text-slate-400" />
                            <span>{cmd}</span>
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            selectTrack(ex.relatedTrackId, 0);
                            setHubTab('tours');
                          }}
                          className="ml-auto text-[11px] font-medium text-cyan-300 hover:underline"
                        >
                          Open related track →
                        </button>
                      </div>
                    </article>
                  );
                })}
                {visibleExamples.length === 0 && (
                  <p className="rounded-lg border border-slate-800 bg-slate-950/40 p-4 text-[11px] text-slate-400">
                    No real-world examples match your filter.
                  </p>
                )}
              </div>
            </div>
          )}

          {hubTab === 'reference' && (
            <div className="space-y-5">
              {/* All 6 Workspaces / 18 Tools */}
              <section className="space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-100">All 6 Workspaces &amp; 18 Tools</h3>
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {filteredWorkspaces.map((ws) => (
                    <div key={ws.id} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[12px] font-semibold text-cyan-300">{ws.label}</span>
                        <kbd className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-200">
                          {ws.shortcutDigit}
                        </kbd>
                      </div>
                      <ul className="space-y-1.5">
                        {ws.tools.map((tool) => (
                          <li key={tool.id} className="flex items-start justify-between gap-2 text-[11px]">
                            <div className="min-w-0">
                              <div className="font-medium text-slate-100">{tool.label}</div>
                              <div className="text-[10px] text-slate-400">{tool.description}</div>
                            </div>
                            <button
                              type="button"
                              disabled={!actions.hasBoard}
                              onClick={() => runAction({ type: 'open-tab', tab: tool.id, label: tool.label }, true)}
                              className="shrink-0 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-200 hover:border-cyan-500/60 disabled:opacity-40"
                            >
                              Open
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>

              <section className="space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-100">Bundled Sample Boards ({filteredSamples.length})</h3>
                <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
                  {filteredSamples.map((sample) => (
                    <div key={sample.id} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-[12px] font-semibold text-slate-100">{sample.name}</div>
                          <div className="font-mono text-[10px] text-slate-500">{sample.id}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => runAction({ type: 'load-sample', sampleId: sample.id, label: sample.name }, true)}
                          className="shrink-0 rounded border border-cyan-500/40 bg-cyan-950/60 px-2 py-1 text-[10px] font-medium text-cyan-200 hover:bg-cyan-900/70"
                        >
                          Load
                        </button>
                      </div>
                      {sample.description && <p className="mt-1.5 text-[10px] leading-relaxed text-slate-400">{sample.description}</p>}
                    </div>
                  ))}
                </div>
                {filteredSamples.length === 0 && <p className="text-[11px] text-slate-400">No bundled samples match your search.</p>}
              </section>

              <section className="space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-100">Glossary ({filteredGlossary.length})</h3>
                <div className="grid gap-2 md:grid-cols-2">
                  {filteredGlossary.map((entry) => (
                    <div key={entry.term} className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong className="text-[12px] text-cyan-200">{entry.term}</strong>
                        <span className="font-mono text-[9px] text-slate-500">{entry.where}</span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-300">{entry.definition}</p>
                    </div>
                  ))}
                </div>
                {filteredGlossary.length === 0 && <p className="text-[11px] text-slate-400">No glossary terms match your search.</p>}
              </section>

              {/* Keyboard Shortcuts */}
              <section className="space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-100">Keyboard &amp; Mouse Shortcuts</h3>
                <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/60">
                  <table className="w-full text-left text-[11px]">
                    <thead className="border-b border-slate-800 bg-slate-900/80 text-slate-400">
                      <tr>
                        <th className="px-3 py-2 font-medium">Shortcut</th>
                        <th className="px-3 py-2 font-medium">Action</th>
                        <th className="px-3 py-2 font-medium">Scope</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {filteredShortcuts.map((s) => (
                        <tr key={s.keys}>
                          <td className="whitespace-nowrap px-3 py-2">
                            <kbd className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200">
                              {s.keys}
                            </kbd>
                          </td>
                          <td className="px-3 py-2 text-slate-200">{s.action}</td>
                          <td className="whitespace-nowrap px-3 py-2 text-slate-400">{s.scope}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Ctrl+K Super-Commands */}
              <section className="space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-100">
                  Ctrl+K Super-Command Cookbook ({filteredCommands.length})
                </h3>
                <div className="grid gap-2 md:grid-cols-2">
                  {filteredCommands.map((cmd) => {
                    const runnable = !cmd.syntax.endsWith(' ');
                    return (
                      <div
                        key={cmd.syntax}
                        className="flex items-start justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <code className="font-mono text-[11px] font-semibold text-amber-200">{cmd.syntax}</code>
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] text-slate-400">
                              {cmd.badge}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-400">{cmd.description}</div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => copyCommand(cmd.syntax)}
                            className="rounded border border-slate-700 bg-slate-800 p-1 text-slate-300 hover:text-cyan-200"
                            title="Copy command"
                            aria-label={`Copy ${cmd.syntax}`}
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                          {runnable && (
                            <button
                              type="button"
                              disabled={!actions.hasBoard}
                              onClick={() => runAction({ type: 'run-command', command: cmd.syntax, label: cmd.syntax }, true)}
                              className="rounded border border-cyan-500/40 bg-cyan-950/60 px-2 py-1 text-[10px] font-medium text-cyan-200 hover:bg-cyan-900/70 disabled:opacity-40"
                            >
                              Run
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
