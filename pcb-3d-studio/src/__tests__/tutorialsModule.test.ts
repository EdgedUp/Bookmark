import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_WORKSPACE_TOOLS } from '../config/workspaces';
import { DOCK_SHORTCUT_ROWS, TUTORIAL_TARGET_BY_TAB } from '../config/shortcuts';
import { BUNDLED_SAMPLES } from '../core/samples';
import { useViewerStore } from '../state/viewerStore';
import { readAppStorage, writeAppStorage } from '../utils/appStorage';
import { parseSuperCommand } from '../plugins/search/commandParser';
import {
  FEATURE_REFERENCE,
  REAL_WORLD_EXAMPLES,
  TUTORIAL_TRACKS,
  type TutorialAction,
} from '../plugins/tutorials/tutorialsData';
import {
  EMPTY_TUTORIAL_PROGRESS,
  TUTORIAL_PROGRESS_SPEC,
  computeOverallStats,
  computeTrackProgress,
  filterExamples,
  filterGlossary,
  filterTracks,
  findNextTutorialStep,
  matchesAllTerms,
  queryTerms,
  sanitizeTutorialProgress,
  markQuizPassed,
  toggleStepComplete,
} from '../plugins/tutorials/tutorialsEngine';

function collectActions(): TutorialAction[] {
  const out: TutorialAction[] = [];
  for (const track of TUTORIAL_TRACKS) {
    for (const step of track.steps) out.push(...step.actions);
  }
  for (const ex of REAL_WORLD_EXAMPLES) {
    for (const step of ex.steps) {
      if (step.action) out.push(step.action);
    }
  }
  return out;
}

describe('PCB viewer interactive tutorials module', () => {
  it('covers every workspace tool across the 6 workspaces', () => {
    const refIds = new Set(FEATURE_REFERENCE.workspaces.flatMap((w) => w.tools.map((t) => t.id)));
    const actionTabs = new Set(
      collectActions()
        .filter((a): a is Extract<TutorialAction, { type: 'open-tab' }> => a.type === 'open-tab')
        .map((a) => a.tab),
    );
    expect(refIds.size).toBe(ALL_WORKSPACE_TOOLS.length);
    for (const tool of ALL_WORKSPACE_TOOLS) {
      expect(refIds.has(tool.id), `missing from reference: ${tool.id}`).toBe(true);
    }
    // Core workspaces should have multiple interactive open-tab actions.
    expect(actionTabs.size).toBeGreaterThanOrEqual(15);
  });

  it('references only real bundled sample IDs', () => {
    const validIds = new Set(BUNDLED_SAMPLES.map((s) => s.id));
    for (const track of TUTORIAL_TRACKS) {
      expect(validIds.has(track.recommendedSampleId), `track ${track.id}`).toBe(true);
      for (const step of track.steps) {
        if (step.sampleId) expect(validIds.has(step.sampleId), `step ${step.id}`).toBe(true);
      }
    }
    for (const ex of REAL_WORLD_EXAMPLES) {
      expect(validIds.has(ex.recommendedSampleId), `example ${ex.id}`).toBe(true);
      expect(
        TUTORIAL_TRACKS.some((t) => t.id === ex.relatedTrackId),
        `example ${ex.id} relatedTrackId`,
      ).toBe(true);
    }
    for (const action of collectActions()) {
      if (action.type === 'load-sample') {
        expect(validIds.has(action.sampleId), `action ${action.label}`).toBe(true);
      }
    }
  });

  it('uses only valid parseable Ctrl+K super-commands', () => {
    for (const ex of REAL_WORLD_EXAMPLES) {
      for (const cmd of ex.sampleCommands) {
        expect(parseSuperCommand(cmd), `example ${ex.id}: ${cmd}`).not.toBeNull();
      }
      for (const step of ex.steps) {
        if (step.command) {
          expect(parseSuperCommand(step.command), `step ${ex.id}: ${step.command}`).not.toBeNull();
        }
      }
    }
    for (const action of collectActions()) {
      if (action.type === 'run-command') {
        expect(parseSuperCommand(action.command), `action ${action.command}`).not.toBeNull();
      }
    }
  });

  it('tracks step completion, quiz mastery, and overall stats accurately', () => {
    const track = TUTORIAL_TRACKS[0];
    let state = { ...EMPTY_TUTORIAL_PROGRESS };
    expect(computeOverallStats(state).completedSteps).toBe(0);

    for (const step of track.steps) {
      state = toggleStepComplete(state, step.id, true);
    }
    let trackStats = computeTrackProgress(track, state);
    expect(trackStats.done).toBe(track.steps.length);
    expect(trackStats.percent).toBe(100);
    expect(trackStats.mastered).toBe(false);

    state = markQuizPassed(state, track.quiz.id);
    trackStats = computeTrackProgress(track, state);
    expect(trackStats.quizPassed).toBe(true);
    expect(trackStats.mastered).toBe(true);

    const overall = computeOverallStats(state);
    expect(overall.masteredTracks).toBe(1);
    expect(overall.passedQuizzes).toBe(1);
    expect(overall.completedSteps).toBe(track.steps.length);
  });

  it('persists progress via versioned appStorage and falls back safely on corrupt data', () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, v); },
    };
    const sample = { completedStepIds: ['gs-load'], passedQuizIds: ['q-gs'], lastTrackId: 'getting-started' };
    const written = writeAppStorage('dla-pcb3d-tutorials-progress-v1', sample, TUTORIAL_PROGRESS_SPEC.version, storage);
    expect(written.ok).toBe(true);
    expect(readAppStorage('dla-pcb3d-tutorials-progress-v1', TUTORIAL_PROGRESS_SPEC, storage)).toEqual(sample);

    // Corrupt JSON
    mem.set('dla-pcb3d-tutorials-progress-v1', '{bad json');
    expect(readAppStorage('dla-pcb3d-tutorials-progress-v1', TUTORIAL_PROGRESS_SPEC, storage)).toEqual(EMPTY_TUTORIAL_PROGRESS);

    // Wrong schema version
    mem.set('dla-pcb3d-tutorials-progress-v1', JSON.stringify({ v: 99, data: sample }));
    expect(readAppStorage('dla-pcb3d-tutorials-progress-v1', TUTORIAL_PROGRESS_SPEC, storage)).toEqual(EMPTY_TUTORIAL_PROGRESS);
  });

  it('filters tracks and real-world examples cleanly', () => {
    expect(filterTracks('teamcenter').some((t) => t.id === 'explore-workspace')).toBe(true);
    expect(filterTracks('zzzz-no-match')).toEqual([]);
    expect(filterExamples('', 'Rework & Lab').every((e) => e.category === 'Rework & Lab')).toBe(true);
    expect(filterExamples('blind', 'All').some((e) => e.id === 'ex-blind-vias')).toBe(true);
  });

  it('sanitizes stale progress, searches multi-term, and finds continue step', () => {
    const clean = sanitizeTutorialProgress({
      completedStepIds: ['gs-load', 'gs-load', 'foreign-step'],
      passedQuizIds: ['q-gs', 'foreign-quiz'],
      lastTrackId: 'foreign-track',
    });
    expect(clean).toEqual({ completedStepIds: ['gs-load'], passedQuizIds: ['q-gs'], lastTrackId: null });
    expect(filterTracks('verify itinerary').some((t) => t.id === 'advanced-verification')).toBe(true);
    expect(filterTracks('accessory enclosure fit').some((t) => t.id === 'accessories-enclosure')).toBe(true);
    expect(filterExamples('blue wire itinerary', 'All').some((e) => e.id === 'ex-verification-itinerary')).toBe(true);
    expect(filterGlossary('aabb collision').some((e) => e.term.includes('AABB'))).toBe(true);
    const next = findNextTutorialStep({ completedStepIds: ['gs-load'], passedQuizIds: [], lastTrackId: 'getting-started' });
    expect(next?.track.id).toBe('getting-started');
    expect(next?.stepIndex).toBe(1);
    expect(TUTORIAL_TRACKS.length).toBeGreaterThanOrEqual(8);
    expect(REAL_WORLD_EXAMPLES.length).toBeGreaterThanOrEqual(10);
  });

  it('wires discoverability and modal shortcut guard', () => {
    const root = resolve(import.meta.dirname, '..');
    const palette = readFileSync(resolve(root, 'hooks/useCommandPaletteEntries.ts'), 'utf8');
    const about = readFileSync(resolve(root, 'components/AboutModal.tsx'), 'utf8');
    const shortcuts = readFileSync(resolve(root, 'hooks/useBoardKeyboardShortcuts.ts'), 'utf8');
    expect(palette).toContain("id: 'act:tutorials'");
    expect(about).toContain('about-open-tutorials');
    expect(shortcuts).toContain('s.tutorialsOpen && !s.tutorialsDocked');
  });

  it('shares dock shortcuts and maps every tool to a valid contextual tutorial step', () => {
    const dockKeys = new Set(DOCK_SHORTCUT_ROWS.map(([keys]) => keys));
    expect(dockKeys.has('?')).toBe(true);
    expect(dockKeys.has('Alt + ←')).toBe(true);
    for (const tool of ALL_WORKSPACE_TOOLS) {
      const target = TUTORIAL_TARGET_BY_TAB[tool.id];
      expect(target, `missing tutorial target for ${tool.id}`).toBeDefined();
      const track = TUTORIAL_TRACKS.find((t) => t.id === target.trackId);
      expect(track, `invalid trackId ${target.trackId} for ${tool.id}`).toBeDefined();
      expect(target.stepIndex).toBeGreaterThanOrEqual(0);
      expect(target.stepIndex).toBeLessThan(track!.steps.length);
    }
    const terms = queryTerms('export png');
    expect(matchesAllTerms('>export png-transparent Export transparent PNG', terms)).toBe(true);
    expect(matchesAllTerms('>layers reset Restore default visibility', terms)).toBe(false);
  });

  it('enforces single-modal exclusivity while keeping docked Step Coach visible', () => {
    const s = useViewerStore.getState();
    s.setAboutOpen(true);
    s.setWarningsPanelOpen(true);
    expect(useViewerStore.getState().aboutOpen).toBe(false);
    expect(useViewerStore.getState().warningsPanelOpen).toBe(true);

    s.openTutorialTarget('verify-workspace', 1);
    let cur = useViewerStore.getState();
    expect(cur.tutorialsOpen).toBe(true);
    expect(cur.tutorialsDocked).toBe(false);
    expect(cur.warningsPanelOpen).toBe(false);
    expect(cur.tutorialTarget?.trackId).toBe('verify-workspace');
    expect(cur.tutorialTarget?.stepIndex).toBe(1);

    // Undocked tutorials close when another modal opens.
    s.setAboutOpen(true);
    expect(useViewerStore.getState().tutorialsOpen).toBe(false);
    expect(useViewerStore.getState().aboutOpen).toBe(true);

    // Docked Step Coach stays visible while another modal opens.
    s.setTutorialsOpen(true);
    s.setTutorialsDocked(true);
    s.setAboutOpen(true);
    cur = useViewerStore.getState();
    expect(cur.tutorialsOpen).toBe(true);
    expect(cur.tutorialsDocked).toBe(true);
    expect(cur.aboutOpen).toBe(true);

    // Clean up store state.
    s.setAboutOpen(false);
    s.setTutorialsOpen(false);
  });

  it('enforces offline and DOM-safety guardrails in tutorials source', () => {
    const dir = resolve(import.meta.dirname, '../plugins/tutorials');
    for (const file of ['tutorialsData.ts', 'tutorialsEngine.ts', 'TutorialsModal.tsx']) {
      const code = readFileSync(resolve(dir, file), 'utf8');
      expect(code, `${file} innerHTML`).not.toMatch(/\.innerHTML\s*=/);
      expect(code, `${file} eval`).not.toMatch(/\beval\s*\(/);
      expect(code, `${file} CDN`).not.toMatch(/https?:\/\//i);
    }
  });
});
