import { NextResponse } from "next/server";
import { getSystemStatusSummary } from "@/lib/env";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    services: getSystemStatusSummary(),
  });
}
