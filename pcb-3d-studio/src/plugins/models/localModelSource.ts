import { checkMapping, expand, matches, orderRules, type MappingFile, type MappingRule } from '@boardui/models';
import type { ModelComponent, ModelFormat, ModelRef, ModelSource } from '@boardui/viewer';

export interface LocalModelEntry {
  path: string;
  baseName: string;
  stem: string;
  format: ModelFormat;
  loadBytes: () => Promise<ArrayBuffer>;
}

const SUPPORTED_FORMATS = new Set<string>(['step', 'stp', 'obj', 'glb', 'gltf']);

function formatFromFilename(name: string): ModelFormat | null {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (!SUPPORTED_FORMATS.has(ext)) return null;
  if (ext === 'stp') return 'step';
  return ext;
}

function normalizePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

function stemOf(filename: string): string {
  const base = filename.split('/').pop() ?? filename;
  return base.replace(/\.[^.]+$/, '');
}

function sanitizeMatchKey(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '_');
}

export interface LocalModelSourceOptions {
  name?: string;
  entries: LocalModelEntry[];
  mapping?: MappingFile | null;
}

/**
 * Offline air-gapped ModelSource that resolves local `.step`/`.stp`/`.obj`/`.glb`/`.gltf`
 * files via an optional `models.json` mapping file or by matching component package/part names.
 */
export function createLocalFileModelSource(options: LocalModelSourceOptions): ModelSource {
  const entriesByPath = new Map<string, LocalModelEntry>();
  const entriesByBase = new Map<string, LocalModelEntry>();
  const entriesByStem = new Map<string, LocalModelEntry>();

  for (const entry of options.entries) {
    const norm = normalizePath(entry.path);
    entriesByPath.set(norm.toLowerCase(), entry);
    entriesByBase.set(entry.baseName.toLowerCase(), entry);
    entriesByStem.set(entry.stem.toLowerCase(), entry);
    entriesByStem.set(sanitizeMatchKey(entry.stem), entry);
  }

  let orderedRules: MappingRule[] = [];
  if (options.mapping) {
    try {
      orderedRules = orderRules(checkMapping(options.mapping));
    } catch {
      orderedRules = orderRules(options.mapping.models ?? []);
    }
  }

  const findEntryByPath = (relPath: string): LocalModelEntry | undefined => {
    const clean = normalizePath(decodeURIComponent(relPath)).toLowerCase();
    const direct = entriesByPath.get(clean);
    if (direct) return direct;
    const base = clean.split('/').pop() ?? clean;
    return entriesByBase.get(base);
  };

  return {
    name: options.name ?? 'Local Models (Offline)',
    async resolve(component: ModelComponent): Promise<ModelRef | null> {
      // 1. Check explicit models.json mapping rules if provided
      if (orderedRules.length > 0) {
        for (const rule of orderedRules) {
          if (matches(rule.match, component)) {
            const expanded = expand(rule.file, component);
            if (!expanded) continue;
            const hit = findEntryByPath(expanded);
            if (hit) {
              const fmt = rule.format ?? formatFromFilename(hit.baseName) ?? 'glb';
              return {
                key: `local:${normalizePath(hit.path).toLowerCase()}`,
                format: fmt,
                transform: {
                  offsetMm: rule.offsetMm,
                  rotationDeg: rule.rotationDeg,
                  scale: rule.scale,
                },
                load: async () => hit.loadBytes(),
              };
            }
          }
        }
      }

      // 2. Fallback: direct filename stem match against RefDes, Package, or Part
      const candidates = [component.refDes, component.package, component.part]
        .filter(Boolean)
        .flatMap((v) => [v.toLowerCase(), sanitizeMatchKey(v)]);
      for (const cand of candidates) {
        const hit = entriesByStem.get(cand);
        if (hit) {
          return {
            key: `local:${normalizePath(hit.path).toLowerCase()}`,
            format: hit.format,
            load: async () => hit.loadBytes(),
          };
        }
      }
      return null;
    },
  };
}

export function localEntriesFromFileList(files: FileList | File[]): {
  entries: LocalModelEntry[];
  mappingFile: File | null;
} {
  const arr = Array.from(files);
  let mappingFile: File | null = null;
  const entries: LocalModelEntry[] = [];
  for (const file of arr) {
    const rel = normalizePath((file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name);
    if (file.name.toLowerCase() === 'models.json') {
      mappingFile = file;
      continue;
    }
    const format = formatFromFilename(file.name);
    if (!format) continue;
    entries.push({
      path: rel,
      baseName: file.name,
      stem: stemOf(file.name),
      format,
      loadBytes: () => file.arrayBuffer(),
    });
  }
  return { entries, mappingFile };
}

export async function createLocalSourceFromUrls(
  mappingUrl: string,
  fileUrls: Array<{ path: string; url: string }>,
  name = 'Sample Models',
): Promise<ModelSource> {
  let mapping: MappingFile | null = null;
  try {
    const resp = await fetch(mappingUrl);
    if (resp.ok) {
      mapping = (await resp.json()) as MappingFile;
    }
  } catch {
    mapping = null;
  }
  const entries: LocalModelEntry[] = [];
  for (const item of fileUrls) {
    const baseName = item.path.split('/').pop() ?? item.path;
    const format = formatFromFilename(baseName);
    if (!format) continue;
    entries.push({
      path: normalizePath(item.path),
      baseName,
      stem: stemOf(baseName),
      format,
      loadBytes: async () => {
        const resp = await fetch(item.url);
        if (!resp.ok) throw new Error(`HTTP ${resp.status} loading ${item.url}`);
        return resp.arrayBuffer();
      },
    });
  }
  return createLocalFileModelSource({ name, entries, mapping });
}
