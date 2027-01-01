import { NextResponse } from "next/server";
import { getCurrentUserId, getUserSettings } from "@/lib/context";
import { getResults, syncCgpa } from "@/lib/results";

export const dynamic = "force-dynamic";

/** CGPA from the results typed on the Results page. */
export async function GET() {
  const userId = await getCurrentUserId();
  const settings = await getUserSettings(userId);
  await syncCgpa(userId);
  const { cgpa, credits, semesters } = await getResults(userId);
  return NextResponse.json({
    has_snapshot: semesters.length > 0,
    effective_cgpa: cgpa,
    effective_credits: cgpa === null ? null : credits,
    computed_cgpa: cgpa,
    computed_credits: credits,
    is_manual_override: false,
    retake_rule: settings.retake_rule,
    supple_grade_cap: settings.supple_grade_cap,
  });
}
