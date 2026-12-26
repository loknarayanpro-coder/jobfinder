import { sanitizeFileName } from "@/lib/utils";

const ALLOWED_EXTENSIONS = new Set([".pdf", ".docx", ".doc"]);
const ALLOWED_MIMES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
]);
export const MAX_RESUME_BYTES = 5 * 1024 * 1024; // 5 MB

export function validateResumeFile(file: {
  name: string;
  size: number;
  type: string;
}): { valid: boolean; error?: string; sanitizedName: string } {
  const sanitizedName = sanitizeFileName(file.name);
  const dotIdx = sanitizedName.lastIndexOf(".");
  const ext = dotIdx >= 0 ? sanitizedName.slice(dotIdx).toLowerCase() : "";

  if (!ALLOWED_EXTENSIONS.has(ext) && !ALLOWED_MIMES.has(file.type)) {
    return {
      valid: false,
      error: "Only PDF and DOCX resume files are supported.",
      sanitizedName,
    };
  }
  if (file.size <= 0) {
    return {
      valid: false,
      error: "Uploaded file appears to be empty.",
      sanitizedName,
    };
  }
  if (file.size > MAX_RESUME_BYTES) {
    return {
      valid: false,
      error: "Resume file size exceeds the 5 MB limit.",
      sanitizedName,
    };
  }
  return { valid: true, sanitizedName };
}

/**
 * Extracts plain text from an uploaded PDF or DOCX buffer server-side.
 */
export async function extractResumeText(
  buffer: Buffer,
  fileName: string,
  mimeType: string
): Promise<string> {
  const lower = fileName.toLowerCase();

  if (mimeType === "application/pdf" || lower.endsWith(".pdf")) {
    // Dynamic import avoids build-time test fixture load quirk in pdf-parse
    const pdfParseModule = await import("pdf-parse/lib/pdf-parse.js");
    const pdfParse = pdfParseModule.default ?? pdfParseModule;
    const result = await pdfParse(buffer);
    return (result.text ?? "").replace(/\r\n/g, "\n").trim();
  }

  if (
    mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    lower.endsWith(".docx")
  ) {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ buffer });
    return (result.value ?? "").replace(/\r\n/g, "\n").trim();
  }

  throw new Error("Unsupported resume format. Upload a .pdf or .docx file.");
}
