/** Finds, reads and validates journey files: `<appsRoot>/<app>/journeys/*.json`. */
import { basename, join } from 'node:path';
import { validateJourney, type FieldPath, type Journey } from './journeySchema';

export interface DirEntry {
  name: string;
  isDirectory: boolean;
}

/** The file system calls the loader needs. Injected so tests can use memory. */
export interface FileSystem {
  /** Entries of a folder, or null when the folder does not exist. */
  listDir(path: string): DirEntry[] | null;
  readFile(path: string): string;
}

export interface LoadedJourney {
  journey: Journey;
  filePath: string;
}

export interface LoadError {
  filePath: string;
  field: FieldPath;
  message: string;
}

export interface LoadResult {
  loaded: LoadedJourney[];
  errors: LoadError[];
  /** Selected apps that have no journey files. */
  emptyApps: string[];
}

/** Lexicographic by file name (then by full path, for a stable order). */
export function orderJourneyFiles(filePaths: readonly string[]): string[] {
  return [...filePaths].sort((a, b) => {
    const na = basename(a);
    const nb = basename(b);
    if (na !== nb) return na < nb ? -1 : 1;
    return a < b ? -1 : a > b ? 1 : 0;
  });
}

/** App folders under `appsRoot` that contain a `journeys` folder, sorted. */
export function listAppsWithJourneys(fs: FileSystem, appsRoot: string): string[] {
  const entries = fs.listDir(appsRoot) ?? [];
  return entries
    .filter((e) => e.isDirectory)
    .map((e) => e.name)
    .filter((name) => (fs.listDir(join(appsRoot, name)) ?? []).some((e) => e.isDirectory && e.name === 'journeys'))
    .sort();
}

/** The `.json` files directly inside `<appsRoot>/<app>/journeys`, in run order. */
export function journeyFilesOf(fs: FileSystem, appsRoot: string, app: string): string[] {
  const dir = join(appsRoot, app, 'journeys');
  const entries = fs.listDir(dir) ?? [];
  const files = entries.filter((e) => !e.isDirectory && e.name.endsWith('.json')).map((e) => join(dir, e.name));
  return orderJourneyFiles(files);
}

/** Checks the `app` field against the folder the file lives in. */
export function appMismatch(folderApp: string, journeyApp: string): boolean {
  return folderApp !== journeyApp;
}

export function loadJourneys(fs: FileSystem, appsRoot: string, apps: readonly string[]): LoadResult {
  const result: LoadResult = { loaded: [], errors: [], emptyApps: [] };
  for (const app of apps) {
    const files = journeyFilesOf(fs, appsRoot, app);
    if (files.length === 0) {
      result.emptyApps.push(app);
      continue;
    }
    for (const filePath of files) {
      let data: unknown;
      try {
        data = JSON.parse(fs.readFile(filePath));
      } catch (err) {
        result.errors.push({
          filePath,
          field: '(file)',
          message: `This file is not valid JSON: ${err instanceof Error ? err.message : String(err)}`,
        });
        continue;
      }
      const v = validateJourney(data);
      if (!v.valid) {
        result.errors.push({ filePath, field: v.firstInvalidField!, message: `Invalid field: ${v.firstInvalidField}` });
        continue;
      }
      const journey = data as Journey;
      if (appMismatch(app, journey.app)) {
        result.errors.push({
          filePath,
          field: 'app',
          message: `The app field is "${journey.app}" but the file is in the "${app}" folder.`,
        });
        continue;
      }
      result.loaded.push({ journey, filePath });
    }
  }
  return result;
}

/** The real file system. */
export function nodeFileSystem(): FileSystem {
  return {
    listDir(path) {
      try {
        return fsMod.readdirSync(path, { withFileTypes: true }).map((d) => ({ name: d.name, isDirectory: d.isDirectory() }));
      } catch {
        return null;
      }
    },
    readFile(path) {
      return fsMod.readFileSync(path, 'utf8');
    },
  };
}

import * as fsMod from 'node:fs';