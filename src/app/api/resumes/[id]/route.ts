import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { generateResumePdf } from "@/lib/resume/pdf-generator";
import type { StructuredResumeData } from "@/types/database";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;
  const { id } = await params;

  const { data: resume, error } = await supabase
    .from("resumes")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error || !resume) {
    return NextResponse.json({ error: "Resume not found" }, { status: 404 });
  }

  const structured = (resume.structured_data ?? {}) as StructuredResumeData;
  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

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
    workExperience: structured.workExperience?.length
      ? structured.workExperience
      : profile?.work_experience ?? [],
    certifications: structured.certifications?.length
      ? structured.certifications
      : profile?.certifications ?? [],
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
  const { user, supabase } = auth.ctx;
  const { id } = await params;

  const body = await request.json().catch(() => ({}));
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof body.title === "string") updates.title = body.title.slice(0, 150);
  if (body.structured_data && typeof body.structured_data === "object") {
    updates.structured_data = body.structured_data;
  }
  if (typeof body.verified_by_user === "boolean") {
    updates.verified_by_user = body.verified_by_user;
  }
  if (typeof body.is_primary === "boolean" && body.is_primary) {
    await supabase.from("resumes").update({ is_primary: false }).eq("user_id", user.id);
    updates.is_primary = true;
  }

  const { data, error } = await supabase
    .from("resumes")
    .update(updates)
    .eq("id", id)
    .eq("user_id", user.id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ resume: data });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;
  const { id } = await params;

  const { data: existing } = await supabase
    .from("resumes")
    .select("file_path")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (existing?.file_path) {
    await supabase.storage.from("resumes").remove([existing.file_path]);
  }

  const { error } = await supabase
    .from("resumes")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ deleted: true });
}
