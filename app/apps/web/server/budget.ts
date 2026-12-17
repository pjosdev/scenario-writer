// Cumulative allowances. Charge before R2 writes, including retries, to bound tiny-file spam.
// A single guarded update and its trigger reserve both budgets atomically.
export async function reserveUpload(db: D1Database, userId: string, bytes: number) {
  const charge = Math.max(65536, bytes);
  const id = "user:" + userId;
  await db.prepare("INSERT OR IGNORE INTO upload_budget VALUES (?,0)").bind(id).run();
  const result = await db
    .prepare(`UPDATE upload_budget SET used=used+?1 WHERE id=?2
 AND used+?1<=134217728 AND (SELECT used FROM upload_budget WHERE id='total')+?1<=2147483648`)
    .bind(charge, id)
    .run();
  return result.meta.changes > 0;
}
