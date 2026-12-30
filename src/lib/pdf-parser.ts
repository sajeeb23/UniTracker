import zlib from "node:zlib";
import type { GradeScaleEntry } from "@/lib/types";

export interface ParsedCourseRow {
  logical_course_key: string;
  semester_label: string;
  course_code: string;
  course_title: string;
  credit_hours: number | null;
  raw_marker: string | null;
  attempt_tag: "regular" | "supple" | "retake" | "clear_supple" | "incomplete" | "exempt";
  taken_with_batch: string | null;
  letter_grade: string | null;
  grade_point: number | null;
  gp_x_ch: number | null;
  flags: string[];
  is_duplicate_suppressed: boolean;
  is_included_in_cgpa: boolean;
}

export interface ParsedTranscriptResult {
  extracted_text: string;
  is_draft: boolean;
  draft_disclaimer_text: string | null;
  rows: ParsedCourseRow[];
  warnings: string[];
}

export interface SnapshotDiffSummary {
  new_courses_count: number;
  changed_grades_count: number;
  cleared_supples_count: number;
  preserved_manual_overrides_count: number;
  cgpa_delta: number | null;
  new_courses: Array<{ code: string; semester: string; grade: string | null }>;
  changed_grades: Array<{ code: string; semester: string; from: string | null; to: string | null }>;
  cleared_supples: Array<{ code: string; semester: string; to: string | null }>;
  preserved_overrides: Array<{ code: string; semester: string; manual_grade: string | null; pdf_grade: string | null }>;
}

const DRAFT_REGEX =
  /\b(draft\s+(?:academic\s+)?(?:record|transcript|result|copy)|unverified|not\s+for\s+official\s+use|provisional\s+(?:result|record|transcript)|subject\s+to\s+verification)\b/i;

const COURSE_CODE_REGEX = /^([A-Za-z]{2,6})\s*[-–]?\s*(\d{3,4}[A-Za-z]?)$/;
const GRADE_TOKEN_REGEX = /^(A\+|A-|A|B\+|B-|B|C\+|C-|C|D\+|D|F|I|W|EX|AB)$/i;
const SEMESTER_HEADER_REGEX =
  /(?:semester|term|year|level|spring|summer|fall|autumn)\s*[:\-]?\s*[A-Za-z0-9.\-/ ]{1,24}/i;

function decodePdfLiteralString(raw: string): string {
  return raw
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, " ")
    .replace(/\\t/g, " ")
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\\\/g, "\\");
}

/**
 * Pure-Node PDF text extractor (supports uncompressed & FlateDecode streams).
 * Handles digital university result PDFs locally with zero external dependencies.
 */
export function extractTextFromPdfBuffer(buffer: Buffer): string {
  const binary = buffer.toString("latin1");
  const lines: string[] = [];

  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(binary)) !== null) {
    const rawSlice = Buffer.from(match[1], "latin1");
    let decoded = "";
    try {
      decoded = zlib.inflateSync(rawSlice).toString("latin1");
    } catch {
      try {
        decoded = zlib.inflateRawSync(rawSlice).toString("latin1");
      } catch {
        decoded = rawSlice.toString("latin1");
      }
    }

    if (!decoded.includes("BT") && !decoded.includes("Tj") && !decoded.includes("TJ")) {
      continue;
    }

    const chunks: string[] = [];
    const tjRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj|\[([\s\S]*?)\]\s*TJ/g;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tjRegex.exec(decoded)) !== null) {
      if (tMatch[1] !== undefined) {
        chunks.push(decodePdfLiteralString(tMatch[1]));
      } else if (tMatch[2] !== undefined) {
        const inner = tMatch[2].match(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g) || [];
        chunks.push(inner.map((s) => decodePdfLiteralString(s.slice(1, -1))).join(""));
      }
      if (/Td|TD|T\*|Tm/.test(decoded.slice(tMatch.index, tMatch.index + 80))) {
        chunks.push("\n");
      } else {
        chunks.push(" ");
      }
    }
    const joined = chunks.join("").replace(/[ \t]{2,}/g, " ").trim();
    if (joined) lines.push(joined);
  }

  return lines.join("\n");
}

function normalizeCode(raw: string): string {
  const compact = raw.trim().toUpperCase().replace(/\s+/g, "").replace("–", "-");
  const m = compact.match(COURSE_CODE_REGEX);
  return m ? `${m[1]}-${m[2]}` : compact;
}

function parseMarker(
  rawMarker: string | null,
  rawGrade: string | null
): { tag: ParsedCourseRow["attempt_tag"]; flags: string[] } {
  const compact = `${rawMarker || ""} ${rawGrade || ""}`.toLowerCase().replace(/\s+/g, "");
  const flags: string[] = [];
  if (compact.includes("clear(s)") || compact.includes("clearsupple")) {
    flags.push("marker_clear_supple");
    return { tag: "clear_supple", flags };
  }
  if (compact.includes("f*(s)") || compact.includes("f(s)") || compact.includes("supple")) {
    flags.push("marker_supple");
    return { tag: "supple", flags };
  }
  if (compact.includes("f*(r)") || compact.includes("f(r)") || compact.includes("retake")) {
    flags.push("marker_retake", );
    return { tag: "retake", flags };
  }
  if (compact === "i" || compact === "inc" || compact === "incomplete") {
    flags.push("marker_incomplete");
    return { tag: "incomplete", flags };
  }
  if (compact === "ex" || compact.includes("exempt")) {
    return { tag: "exempt", flags };
  }
  return { tag: "regular", flags };
}

function parseNumber(val: string | undefined | null): number | null {
  if (!val) return null;
  const cleaned = val.trim().replace(/,/g, "");
  if (!cleaned || cleaned === "-" || cleaned === "--") return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function parseTranscriptText(
  fullText: string,
  userGradeScale: GradeScaleEntry[]
): ParsedTranscriptResult {
  const warnings: string[] = [];
  const gpMap = new Map<string, number>();
  for (const entry of userGradeScale) {
    if (entry.letter.trim()) {
      gpMap.set(entry.letter.trim().toUpperCase(), Number(entry.gp));
    }
  }

  let isDraft = false;
  let draftText: string | null = null;
  for (const line of fullText.split(/\r?\n/)) {
    if (DRAFT_REGEX.test(line)) {
      isDraft = true;
      draftText = line.trim().slice(0, 220);
      break;
    }
  }

  const rows: ParsedCourseRow[] = [];
  let currentSemester = "Unspecified";

  for (const rawLine of fullText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    // Detect semester section headers
    const firstToken = line.split(/\s+/)[0] || "";
    if (!COURSE_CODE_REGEX.test(firstToken.replace(/\s+/g, "")) && SEMESTER_HEADER_REGEX.test(line)) {
      if (line.length <= 60) {
        currentSemester = line.replace(/[:\-]+$/, "").trim();
        continue;
      }
    }

    // Match course row starting with code token
    const m = line.match(/^([A-Za-z]{2,6}\s*[-–]?\s*\d{3,4}[A-Za-z]?)\s+(.+)$/);
    if (!m) continue;

    const code = normalizeCode(m[1]);
    const rest = m[2].trim();
    const tokens = rest.split(/\s+/);
    let idx = tokens.length - 1;

    let gpXCh: number | null = null;
    let letterGrade: string | null = null;
    let takenWith: string | null = null;
    let creditHours: number | null = null;
    let rawMarker: string | null = null;
    let shifted = false;

    // Scan right-to-left: GP/CH -> LG -> With -> CH -> Status marker -> Title
    if (idx >= 0) {
      const n = parseNumber(tokens[idx]);
      if (n !== null && idx >= 1 && (GRADE_TOKEN_REGEX.test(tokens[idx - 1]) || tokens[idx - 1].toUpperCase().startsWith("F*"))) {
        gpXCh = n;
        idx -= 1;
      }
    }
    if (idx >= 0 && (GRADE_TOKEN_REGEX.test(tokens[idx]) || /^F\*?\([SR]\)$/i.test(tokens[idx]))) {
      letterGrade = tokens[idx].toUpperCase();
      idx -= 1;
    }
    if (idx >= 0 && /^\d{1,3}(st|nd|rd|th)?$/i.test(tokens[idx]) && parseNumber(tokens[idx]) === null) {
      takenWith = tokens[idx];
      idx -= 1;
    }
    if (idx >= 0 && parseNumber(tokens[idx]) !== null) {
      const chCandidate = parseNumber(tokens[idx]);
      if (chCandidate !== null && chCandidate >= 0 && chCandidate <= 12) {
        creditHours = chCandidate;
        idx -= 1;
      }
    }
    if (idx >= 0 && /(f\*\(|f\(|clear\(|supple|retake)/i.test(tokens[idx])) {
      rawMarker = tokens[idx];
      idx -= 1;
    }

    let title = tokens.slice(0, idx + 1).join(" ").trim();

    // Shifted column repair: marker leaked into title text
    if (!rawMarker) {
      const leaked = title.match(/(clear\(S\)|F\*\(S\)|F\*\(R\)|F\(S\)|F\(R\))/i);
      if (leaked) {
        rawMarker = leaked[1];
        title = title.replace(leaked[1], "").replace(/\s{2,}/g, " ").trim();
        shifted = true;
      }
    }
    if (letterGrade && /^F\*?\([SR]\)$/i.test(letterGrade)) {
      rawMarker = rawMarker || letterGrade;
      letterGrade = "F";
      shifted = true;
    }

    const { tag, flags } = parseMarker(rawMarker, letterGrade);
    if (shifted && !flags.includes("shifted_columns")) flags.push("shifted_columns");
    if (creditHours === null) flags.push("missing_ch");
    if (!letterGrade) flags.push("missing_grade");

    let gp: number | null = letterGrade && gpMap.has(letterGrade) ? gpMap.get(letterGrade)! : null;
    if (gp === null && gpXCh !== null && creditHours !== null && creditHours > 0) {
      gp = Math.round((gpXCh / creditHours) * 100) / 100;
    }
    if (gpXCh === null && gp !== null && creditHours !== null) {
      gpXCh = Math.round(gp * creditHours * 100) / 100;
    }

    rows.push({
      logical_course_key: `${code}::${currentSemester.toUpperCase().replace(/\s+/g, "-")}`,
      semester_label: currentSemester,
      course_code: code,
      course_title: title || code,
      credit_hours: creditHours,
      raw_marker: rawMarker,
      attempt_tag: tag,
      taken_with_batch: takenWith,
      letter_grade: letterGrade,
      grade_point: gp,
      gp_x_ch: gpXCh,
      flags,
      is_duplicate_suppressed: false,
      is_included_in_cgpa: creditHours !== null,
    });
  }

  // Flag duplicate course rows printed more than once in the same semester
  const seen = new Map<string, number[]>();
  rows.forEach((r, i) => {
    const key = r.logical_course_key;
    const arr = seen.get(key) ?? [];
    arr.push(i);
    seen.set(key, arr);
  });
  for (const indices of seen.values()) {
    if (indices.length > 1) {
      indices.forEach((rowIdx, pos) => {
        if (!rows[rowIdx].flags.includes("duplicate_row")) {
          rows[rowIdx].flags.push("duplicate_row");
        }
        if (pos < indices.length - 1) {
          rows[rowIdx].is_duplicate_suppressed = true;
          rows[rowIdx].is_included_in_cgpa = false;
        }
      });
    }
  }

  const flagged = rows.filter((r) => r.flags.length > 0).length;
  if (rows.length === 0) {
    warnings.push("No structured course rows detected — if scanned, paste text manually below.");
  } else if (flagged > 0) {
    warnings.push(`${flagged} row(s) flagged for review (markers, missing CH, duplicates, or shifted columns).`);
  }

  return {
    extracted_text: fullText,
    is_draft: isDraft,
    draft_disclaimer_text: draftText,
    rows,
    warnings,
  };
}

export function computeCgpaFromRecords(
  records: Array<{
    course_code: string;
    credit_hours: number | null;
    grade_point: number | null;
    attempt_tag: string;
    is_duplicate_suppressed: boolean | number;
    is_included_in_cgpa: boolean | number;
  }>,
  retakeRule: "best_grade" | "latest_attempt" = "best_grade",
  suppleGradeCap: number | null = null
): { cgpa: number | null; credits: number } {
  const byCode = new Map<string, typeof records>();
  for (const r of records) {
    if (r.is_duplicate_suppressed || !r.is_included_in_cgpa) continue;
    if (r.credit_hours === null || r.credit_hours <= 0 || r.grade_point === null) continue;
    if (r.attempt_tag === "exempt" || r.attempt_tag === "incomplete") continue;
    const key = r.course_code.toUpperCase();
    const arr = byCode.get(key) ?? [];
    arr.push(r);
    byCode.set(key, arr);
  }

  let totalCredits = 0;
  let totalPoints = 0;
  for (const attempts of byCode.values()) {
    const chosen =
      retakeRule === "latest_attempt"
        ? attempts[attempts.length - 1]
        : attempts.reduce((best, cur) => ((cur.grade_point ?? 0) >= (best.grade_point ?? 0) ? cur : best));
    const ch = Number(chosen.credit_hours);
    let gp = Number(chosen.grade_point);
    if (suppleGradeCap !== null && chosen.attempt_tag === "clear_supple") {
      gp = Math.min(gp, suppleGradeCap);
    }
    totalCredits += ch;
    totalPoints += ch * gp;
  }

  if (totalCredits <= 0) return { cgpa: null, credits: 0 };
  return {
    cgpa: Math.round((totalPoints / totalCredits) * 100) / 100,
    credits: Math.round(totalCredits * 100) / 100,
  };
}

export function computeDiff(
  newRows: Array<{
    logical_course_key: string;
    course_code: string;
    semester_label: string;
    letter_grade: string | null;
    attempt_tag: string;
    is_duplicate_suppressed: boolean | number;
  }>,
  prevRows: Array<{
    logical_course_key: string;
    course_code: string;
    semester_label: string;
    letter_grade: string | null;
    attempt_tag: string;
    is_manual_override: boolean | number;
    is_duplicate_suppressed: boolean | number;
  }>,
  newCgpa: number | null,
  prevCgpa: number | null
): SnapshotDiffSummary {
  const prevMap = new Map<string, (typeof prevRows)[number]>();
  for (const p of prevRows) {
    if (!p.is_duplicate_suppressed) prevMap.set(p.logical_course_key, p);
  }

  const newCourses: SnapshotDiffSummary["new_courses"] = [];
  const changedGrades: SnapshotDiffSummary["changed_grades"] = [];
  const clearedSupples: SnapshotDiffSummary["cleared_supples"] = [];
  const preservedOverrides: SnapshotDiffSummary["preserved_overrides"] = [];

  for (const r of newRows) {
    if (r.is_duplicate_suppressed) continue;
    const prev = prevMap.get(r.logical_course_key);
    if (!prev) {
      newCourses.push({ code: r.course_code, semester: r.semester_label, grade: r.letter_grade });
      continue;
    }
    if (prev.is_manual_override) {
      preservedOverrides.push({
        code: prev.course_code,
        semester: prev.semester_label,
        manual_grade: prev.letter_grade,
        pdf_grade: r.letter_grade,
      });
    }
    if (prev.letter_grade !== r.letter_grade) {
      changedGrades.push({
        code: r.course_code,
        semester: prev.semester_label,
        from: prev.letter_grade,
        to: r.letter_grade,
      });
    }
    if (
      (prev.attempt_tag === "supple" || prev.attempt_tag === "retake") &&
      (r.attempt_tag === "clear_supple" || (r.letter_grade && r.letter_grade.toUpperCase() !== "F"))
    ) {
      clearedSupples.push({ code: r.course_code, semester: r.semester_label, to: r.letter_grade });
    }
  }

  return {
    new_courses_count: newCourses.length,
    changed_grades_count: changedGrades.length,
    cleared_supples_count: clearedSupples.length,
    preserved_manual_overrides_count: preservedOverrides.length,
    cgpa_delta:
      newCgpa !== null && prevCgpa !== null ? Math.round((newCgpa - prevCgpa) * 100) / 100 : null,
    new_courses: newCourses,
    changed_grades: changedGrades,
    cleared_supples: clearedSupples,
    preserved_overrides: preservedOverrides,
  };
}
