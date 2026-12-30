import type { Course } from "@/lib/types";

export interface ParsedNoticeDraft {
  course_id: string | null;
  title: string;
  category: string | null;
  due_at: string | null;
  weight: number | null;
  link: string | null;
}

/**
 * Dynamic announcement parser — matches ONLY against the user's own database courses
 * and categories. Zero hardcoded course codes or academic values.
 */
export function parseAnnouncement(
  rawText: string,
  userCourses: Pick<Course, "id" | "code" | "title">[],
  knownCategories: string[]
): ParsedNoticeDraft {
  const text = rawText.trim();
  const lower = text.toLowerCase();

  // Match against user's dynamic courses by code or title
  let matchedCourseId: string | null = null;
  for (const c of userCourses) {
    const compactCode = c.code.toLowerCase().replace(/[\s-]/g, "");
    const compactText = lower.replace(/[\s-]/g, "");
    if (compactCode && compactText.includes(compactCode)) {
      matchedCourseId = c.id;
      break;
    }
    if (c.title.length >= 4 && lower.includes(c.title.toLowerCase())) {
      matchedCourseId = c.id;
      break;
    }
  }

  // Match against user-defined categories first
  let category: string | null = null;
  for (const cat of knownCategories) {
    if (cat && lower.includes(cat.toLowerCase())) {
      category = cat;
      break;
    }
  }

  // Extract first URL if present
  const urlMatch = text.match(/https?:\/\/[^\s<>"']+/i);
  const link = urlMatch ? urlMatch[0].replace(/[).,;]+$/, "") : null;

  // Extract marks/weight if mentioned
  const marksMatch = text.match(/\b(\d+(?:\.\d+)?)\s*(?:marks?|pts?|points?|%)\b/i);
  const weight = marksMatch ? Number(marksMatch[1]) : null;

  // Extract ISO date or relative day
  let dueAt: string | null = null;
  const isoMatch = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  const timeMatch = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  let hour = 23;
  let minute = 59;
  if (timeMatch) {
    hour = Number(timeMatch[1]);
    minute = Number(timeMatch[2] || 0);
    const mer = timeMatch[3].toLowerCase();
    if (mer === "pm" && hour < 12) hour += 12;
    if (mer === "am" && hour === 12) hour = 0;
  }

  const base = new Date();
  if (isoMatch) {
    const [y, m, d] = isoMatch[1].split("-").map(Number);
    dueAt = new Date(y, m - 1, d, hour, minute).toISOString();
  } else if (lower.includes("tomorrow")) {
    base.setDate(base.getDate() + 1);
    base.setHours(hour, minute, 0, 0);
    dueAt = base.toISOString();
  } else if (lower.includes("today") || lower.includes("tonight")) {
    base.setHours(hour, minute, 0, 0);
    dueAt = base.toISOString();
  }

  const firstLine = text.split("\n").map((s) => s.trim()).find(Boolean) || text;
  const title = firstLine.slice(0, 110);

  return {
    course_id: matchedCourseId,
    title,
    category,
    due_at: dueAt,
    weight,
    link,
  };
}
