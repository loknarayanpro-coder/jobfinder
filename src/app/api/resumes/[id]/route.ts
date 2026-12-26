import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { generateResumePdf } from "@/lib/resume/pdf-generator";
import { dbQuery, dbQueryOne } from "@/lib/db/pool";
import type { StructuredResumeData } from "@/types/database";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user } = auth.ctx;
  const { id } = await params;

  const [resume, profile] = await Promise.all([
    dbQueryOne<any>(
      "SELECT id, title, structured_data FROM public.resumes WHERE id = $1 AND user_id = $2",
      [id, user.id]
    ),
    dbQueryOne<any>("SELECT * FROM public.profiles WHERE user_id = $1", [user.id]),
  ]);

  if (!resume) return NextResponse.json({ error: "Resume not found" }, { status: 404 });

  const structured = (resume.structured_data ?? {}) as StructuredResumeData;
  const pdfInput: StructuredResumeData = {
    fullName: structured.fullName || profile?.full_name || "Candidate",
    email: structured.email || profile?.email || user.email || "",
    phone: structured.phone || profile?.phone || undefined,
    linkedinUrl: structured.linkedinUrl || profile?.linkedin_url || undefined,
    githubUrl: structured.githubUrl || profile?.github_url || undefined,
    portfolioUrl: structured.portfolioUrl || profile?.portfolio_url || undefined,
    summary: structured.summary || profile?.summary || undefined,
    education: structured.education || profile?.education || undefined,
    college: structured.college || profile?.college || undefined,
    graduationYear: structured.graduationYear ?? profile?.graduation_year ?? undefined,
    skills: structured.skills?.length ? structured.skills : [],
    projects: structured.projects?.length ? structured.projects : profile?.projects ?? [],
    internships: structured.internships?.length ? structured.internships : profile?.internships ?? [],
    workExperience: structured.workExperience?.length ? structured.workExperience : profile?.work_experience ?? [],
    certifications: structured.certifications?.length ? structured.certifications : profile?.certifications ?? [],
  };

  const pdfBytes = await generateResumePdf(pdfInput);
  const safeTitle = (resume.title || "resume").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60);

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${safeTitle}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user } = auth.ctx;
  const { id } = await params;

  const body = await request.json().catch(() => ({}));
  const sets: string[] = ["updated_at = now()"];
  const vals: unknown[] = [id, user.id];
  let idx = 3;

  if (typeof body.title === "string") {
    vals.push(body.title.slice(0, 150));
    sets.push(`title = $${idx++}`);
  }
  if (body.structured_data && typeof body.structured_data === "object") {
    vals.push(JSON.stringify(body.structured_data));
    sets.push(`structured_data = $${idx++}::jsonb`);
  }
  if (typeof body.verified_by_user === "boolean") {
    vals.push(body.verified_by_user);
    sets.push(`verified_by_user = $${idx++}`);
  }
  if (body.is_primary === true) {
    await dbQuery("UPDATE public.resumes SET is_primary = false WHERE user_id = $1", [user.id]);
    sets.push("is_primary = true");
  }

  const resume = await dbQueryOne(
    `UPDATE public.resumes SET ${sets.join(", ")} WHERE id = $1 AND user_id = $2
     RETURNING id, title, structured_data, provenance_map, version, is_primary, verified_by_user, updated_at`,
    vals
  );
  if (!resume) return NextResponse.json({ error: "Resume not found" }, { status: 404 });
  return NextResponse.json({ resume });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { id } = await params;
  await dbQuery("DELETE FROM public.resumes WHERE id = $1 AND user_id = $2", [id, auth.ctx.user.id]);
  return NextResponse.json({ deleted: true });
}
