import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { extractResumeText, validateResumeFile } from "@/lib/resume/parser";
import { parseResumeWithAI, OpenAINotConfiguredError } from "@/lib/ai/openai-service";
import { isOpenAIConfigured } from "@/lib/env";
import { getUserPlanAndLimits, incrementDailyUsage } from "@/lib/billing/plan-guard";
import { recordAuditLog } from "@/lib/security/audit";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  const { data, error } = await supabase
    .from("resumes")
    .select("id, title, file_name, file_size, mime_type, structured_data, provenance_map, version, is_primary, parent_resume_id, target_job_id, verified_by_user, created_at, updated_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ resumes: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await requireAuth(request, { rateLimit: 20 });
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  const contentType = request.headers.get("content-type") || "";
  if (!contentType.includes("multipart/form-data")) {
    return NextResponse.json(
      { error: "Expected multipart/form-data with a PDF or DOCX file." },
      { status: 400 }
    );
  }

  // Enforce plan resume version quota
  const [{ limits }, { count }] = await Promise.all([
    getUserPlanAndLimits(user.id),
    supabase.from("resumes").select("id", { count: "exact", head: true }).eq("user_id", user.id),
  ]);
  if ((count ?? 0) >= limits.max_resumes) {
    return NextResponse.json(
      { error: `Resume version limit (${limits.max_resumes}) reached on your ${limits.display_name} plan.` },
      { status: 403 }
    );
  }

  const formData = await request.formData();
  const file = formData.get("file");
  const title = String(formData.get("title") || "Uploaded Resume").slice(0, 150);

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No resume file uploaded." }, { status: 400 });
  }

  const validation = validateResumeFile({
    name: file.name,
    size: file.size,
    type: file.type,
  });
  if (!validation.valid) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  let extractedText = "";
  try {
    extractedText = await extractResumeText(buffer, validation.sanitizedName, file.type);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to extract text from resume file." },
      { status: 422 }
    );
  }

  if (extractedText.length < 20) {
    return NextResponse.json(
      { error: "Could not extract readable text from this file. Please upload a text-based PDF or DOCX (not a scanned image)." },
      { status: 422 }
    );
  }

  // Store file privately in user-scoped Storage folder: {user_id}/{timestamp}-{filename}
  const storagePath = `${user.id}/${Date.now()}-${validation.sanitizedName}`;
  const { error: uploadErr } = await supabase.storage
    .from("resumes")
    .upload(storagePath, buffer, {
      contentType: file.type || "application/octet-stream",
      upsert: true,
    });

  if (uploadErr) {
    return NextResponse.json(
      { error: `Storage upload failed: ${uploadErr.message}` },
      { status: 500 }
    );
  }

  let structuredData: Record<string, unknown> = {};
  let aiWarning: string | null = null;
  if (isOpenAIConfigured()) {
    try {
      structuredData = (await parseResumeWithAI(extractedText)) as unknown as Record<string, unknown>;
      await incrementDailyUsage(user.id, "ai_request");
    } catch (err) {
      aiWarning =
        err instanceof OpenAINotConfiguredError
          ? err.message
          : "AI extraction encountered an issue; raw extracted text is saved so you can verify and edit manually.";
    }
  } else {
    aiWarning =
      "Raw text extracted successfully. Add OPENAI_API_KEY in .env.local to enable automatic AI field parsing, or fill your profile manually.";
  }

  const nextVersion = (count ?? 0) + 1;
  const { data: resume, error: dbErr } = await supabase
    .from("resumes")
    .insert({
      user_id: user.id,
      title,
      file_path: storagePath,
      file_name: validation.sanitizedName,
      file_size: file.size,
      mime_type: file.type,
      extracted_text: extractedText,
      structured_data: structuredData,
      provenance_map: { source: `uploaded:${validation.sanitizedName}` },
      version: nextVersion,
      is_primary: (count ?? 0) === 0,
      verified_by_user: false,
    })
    .select("*")
    .single();

  if (dbErr) {
    return NextResponse.json({ error: dbErr.message }, { status: 500 });
  }

  await recordAuditLog({
    userId: user.id,
    actorType: "user",
    action: "resume.uploaded",
    resourceType: "resume",
    resourceId: resume.id,
    metadata: { fileSize: file.size, version: nextVersion },
  });

  return NextResponse.json({ resume, aiWarning }, { status: 201 });
}
