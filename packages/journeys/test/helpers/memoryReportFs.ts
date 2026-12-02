import type { ReportFs } from '../../src/report/reportWriter';

export function memoryReportFs(): ReportFs & { files: Map<string, string>; dirs: Set<string> } {
  const files = new Map<string, string>();
  const dirs = new Set<string>();
  return {
    files,
    dirs,
    ensureDir: (p) => void dirs.add(p),
    writeFile: (p, c) => void files.set(p, c),
  };
}