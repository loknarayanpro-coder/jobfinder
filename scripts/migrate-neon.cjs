// Push Neon schema & seed data, and ensure NEON_AUTH_COOKIE_SECRET exists in .env.local
const fs = require("fs");
const crypto = require("crypto");
const { Client } = require("pg");

(async () => {
  // Ensure NEON_AUTH_COOKIE_SECRET exists (32+ chars base64) without printing it
  const envPath = ".env.local";
  let envContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";
  if (!/^NEON_AUTH_COOKIE_SECRET=/m.test(envContent)) {
    const secret = crypto.randomBytes(32).toString("base64");
    envContent += `${envContent.endsWith("\n") || envContent === "" ? "" : "\n"}NEON_AUTH_COOKIE_SECRET=${secret}\n`;
    fs.writeFileSync(envPath, envContent, "utf8");
    console.log("Generated NEON_AUTH_COOKIE_SECRET in .env.local");
  }
  if (!/^ENCRYPTION_KEY=/m.test(envContent)) {
    const enc = crypto.randomBytes(32).toString("hex");
    envContent += `ENCRYPTION_KEY=${enc}\n`;
    fs.writeFileSync(envPath, envContent, "utf8");
    console.log("Generated ENCRYPTION_KEY in .env.local");
  }

  const client = new Client({ connectionString: process.env.DATABASE_URL_UNPOOLED });
  await client.connect();

  const schemaSql = fs.readFileSync("neon/migrations/0001_neon_schema.sql", "utf8");
  const seedSql = fs.readFileSync("supabase/seed.sql", "utf8");

  await client.query(schemaSql);
  await client.query(seedSql);

  const tables = await client.query(
    "select count(*)::int as c from information_schema.tables where table_schema='public' and table_type='BASE TABLE'"
  );
  const plans = await client.query("select plan_code, price_inr_monthly from public.plan_limits order by price_inr_monthly");
  const sources = await client.query("select count(*)::int as c from public.job_sources");
  const skills = await client.query("select count(*)::int as c from public.skills");

  console.log("MIGRATION OK:", {
    publicTables: tables.rows[0].c,
    plans: plans.rows,
    jobSources: sources.rows[0].c,
    skills: skills.rows[0].c,
  });
  await client.end();
})();
