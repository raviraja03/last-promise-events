import { db, json, route } from "@/server/http";

export const GET = route(async () => {
  const items = await db().serviceCategory.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, slug: true, name: true } });
  return json({ items }, 200, { "Cache-Control": "public, max-age=60" });
});
