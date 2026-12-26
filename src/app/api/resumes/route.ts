import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { extractResumeText, validateResumeFile } from "@/lib/resume/parser";
import { parseResumeWithAI, OpenAINotConfiguredError } from "@/lib/ai/openai-service";
import { isOpenAIConfigured } from "@/lib/env";
import { getUserPlanAndLimits, incrementDailyUsage } from "@/lib/billing/plan-guard";
import { recordAuditLog } from "@/lib/security/audit";
import { dbQuery, dbQueryOne } from "@/lib/db/pool";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const resumes = await dbQuery(
    `SELECT id, title, file_name, file_size, mime_type, structured_data, provenance_map,
            version, is_primary, parent_resume_id, target_job_id, verified_by_user,
            created_at, updated_at
     FROM public.resumes
     WHERE user_id = $1
     ORDER BY created_at DESC`,
    [auth.ctx.user.id]
  );
  return NextResponse.json({ resumes });
}

export async function POST(request: Request) {
  const auth = await requireAuth(request, { rateLimit: 20 });
  if (auth.error) return auth.error;
  const { user } = auth.ctx;

  const contentType = request.headers.get("content-type") || "";
  if (!contentType.includes("multipart/form-data")) {
    return NextResponse.json(
      { error: "Expected multipart/form-data with a PDF or DOCX file." },
      { status: 400 }
    );
  }

  const [{ limits }, countRow] = await Promise.all([
    getUserPlanAndLimits(user.id),
    dbQueryOne<{ count: number }>(
      "SELECT count(*)::int as count FROM public.resumes WHERE user_id = $1",
      [user.id]
    ),
  ]);
  const count = countRow?.count ?? 0;
  if (count >= limits.max_resumes) {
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

  const validation = validateResumeFile({ name: file.name, size: file.size, type: file.type });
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
      { error: "Could not extract readable text. Upload a text-based PDF or DOCX." },
      { status: 422 }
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
          : "AI parsing hit an issue; raw extracted text is saved so you can verify manually.";
    }
  } else {
    aiWarning =
      "Text extracted and saved in Neon Postgres. Add OPENAI_API_KEY in .env.local for automatic AI field parsing, or fill your profile manually.";
  }

  const resume = await dbQueryOne(
    `INSERT INTO public.resumes (
      user_id, title, file_path, file_name, file_size, mime_type, file_bytes,
      extracted_text, structured_data, provenance_map, version, is_primary, verified_by_user
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11,$12,false)
    RETURNING id, title, file_name, file_size, mime_type, structured_data, provenance_map,
              version, is_primary, verified_by_user, created_at, updated_at`,
    [
      user.id,
      title,
      `pg:${user.id}/${Date.now()}-${validation.sanitizedName}`,
      validation.sanitizedName,
      file.size,
      file.type,
      buffer,
      extractedText,
      JSON.stringify(structuredData),
      JSON.stringify({ source: `uploaded:${validation.sanitizedName}` }),
      count + 1,
      count === 0,
    ]
  );

  await recordAuditLog({
    userId: user.id,
    actorType: "user",
    action: "resume.uploaded",
    resourceType: "resume",
    resourceId: resume?.id,
    metadata: { fileSize: file.size, version: count + 1 },
  });

  return NextResponse.json({ resume, aiWarning }, { status: 201 });
}
