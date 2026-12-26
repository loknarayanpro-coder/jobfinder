import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { StructuredResumeData } from "@/types/database";

function wrapText(text: string, maxChars: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Sanitizes text to WinAnsi-safe characters supported by PDF standard fonts.
 */
function safePdfText(input: string): string {
  return input
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, "-")
    .replace(/[^\x20-\x7E]/g, " ");
}

/**
 * Generates an ATS-clean, single-column PDF resume directly in Node.js (zero Chromium required).
 */
export async function generateResumePdf(data: StructuredResumeData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28; // A4
  const pageHeight = 841.89;
  const margin = 46;
  let page = doc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const ensureSpace = (needed: number) => {
    if (y - needed < margin) {
      page = doc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
  };

  const drawSectionHeading = (title: string) => {
    ensureSpace(28);
    y -= 10;
    page.drawText(safePdfText(title.toUpperCase()), {
      x: margin,
      y,
      size: 10,
      font: bold,
      color: rgb(0.08, 0.12, 0.2),
    });
    y -= 4;
    page.drawLine({
      start: { x: margin, y },
      end: { x: pageWidth - margin, y },
      thickness: 0.75,
      color: rgb(0.7, 0.75, 0.82),
    });
    y -= 13;
  };

  const drawBody = (text: string, size = 9.5, indent = 0) => {
    const lines = wrapText(safePdfText(text), indent > 0 ? 86 : 92);
    for (const line of lines) {
      ensureSpace(14);
      page.drawText(line, {
        x: margin + indent,
        y,
        size,
        font: regular,
        color: rgb(0.18, 0.2, 0.24),
      });
      y -= 13;
    }
  };

  // Header
  page.drawText(safePdfText(data.fullName || "Candidate"), {
    x: margin,
    y,
    size: 20,
    font: bold,
    color: rgb(0.05, 0.08, 0.14),
  });
  y -= 18;

  const contacts = [
    data.email,
    data.phone,
    data.linkedinUrl,
    data.githubUrl,
    data.portfolioUrl,
  ]
    .filter(Boolean)
    .join("  |  ");
  if (contacts) {
    drawBody(contacts, 8.5);
  }

  // Summary
  if (data.summary) {
    drawSectionHeading("Summary");
    drawBody(data.summary);
  }

  // Skills
  if (data.skills && data.skills.length > 0) {
    drawSectionHeading("Technical Skills");
    drawBody(data.skills.join(", "));
  }

  // Work Experience
  if (data.workExperience && data.workExperience.length > 0) {
    drawSectionHeading("Work Experience");
    for (const exp of data.workExperience) {
      ensureSpace(26);
      const header = `${exp.role} - ${exp.company}`;
      page.drawText(safePdfText(header), {
        x: margin,
        y,
        size: 10.5,
        font: bold,
        color: rgb(0.08, 0.1, 0.15),
      });
      const dateStr = safePdfText(`${exp.startDate}${exp.endDate ? ` - ${exp.endDate}` : exp.isCurrent ? " - Present" : ""}`);
      if (dateStr) {
        const tw = regular.widthOfTextAtSize(dateStr, 9);
        page.drawText(dateStr, {
          x: pageWidth - margin - tw,
          y,
          size: 9,
          font: regular,
          color: rgb(0.35, 0.4, 0.48),
        });
      }
      y -= 13;
      if (exp.description) drawBody(exp.description, 9.2);
      for (const h of exp.highlights ?? []) {
        drawBody(`- ${h}`, 9.2, 8);
      }
      y -= 4;
    }
  }

  // Internships
  if (data.internships && data.internships.length > 0) {
    drawSectionHeading("Internships");
    for (const exp of data.internships) {
      ensureSpace(24);
      page.drawText(safePdfText(`${exp.role} - ${exp.company}`), {
        x: margin,
        y,
        size: 10,
        font: bold,
        color: rgb(0.08, 0.1, 0.15),
      });
      y -= 13;
      if (exp.description) drawBody(exp.description, 9.2);
      for (const h of exp.highlights ?? []) {
        drawBody(`- ${h}`, 9.2, 8);
      }
      y -= 4;
    }
  }

  // Projects
  if (data.projects && data.projects.length > 0) {
    drawSectionHeading("Projects");
    for (const p of data.projects) {
      ensureSpace(24);
      const stack = p.techStack?.length ? ` (${p.techStack.join(", ")})` : "";
      page.drawText(safePdfText(`${p.name}${stack}`), {
        x: margin,
        y,
        size: 10,
        font: bold,
        color: rgb(0.08, 0.1, 0.15),
      });
      y -= 13;
      if (p.description) drawBody(p.description, 9.2);
      for (const h of p.highlights ?? []) {
        drawBody(`- ${h}`, 9.2, 8);
      }
      y -= 4;
    }
  }

  // Education
  if (data.education || data.college) {
    drawSectionHeading("Education");
    const line = [data.education, data.college, data.graduationYear ? `Class of ${data.graduationYear}` : ""]
      .filter(Boolean)
      .join(" | ");
    drawBody(line, 9.8);
  }

  // Certifications
  if (data.certifications && data.certifications.length > 0) {
    drawSectionHeading("Certifications");
    for (const c of data.certifications) {
      drawBody(`- ${c.name}${c.issuer ? ` (${c.issuer})` : ""}${c.year ? `, ${c.year}` : ""}`, 9.2, 4);
    }
  }

  return await doc.save();
}
