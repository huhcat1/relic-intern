import { supabase } from "./supabase";

const ROUTE_IDS = ["taketomi", "kohama", "kuroshima", "ohara", "uehara", "hatoma", "hateruma"];

/**
 * Supabase から欠航予測を読み込む
 *   [{ index, date: Date, risks: { hatoma: 78, ... }, waveNorth, waveSouth, updatedAt }]
 * 無料ユーザーは3日分、プラス会員は全期間が返る（Supabase の RLS で制御）
 */
export async function getForecast() {
  if (!supabase) throw new Error("Supabase の環境変数が設定されていません");
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(new Date());

  const { data, error } = await supabase
    .from("route_forecasts")
    .select("route_id, date, risk, north_wave_max, south_wave_max, updated_at")
    .gte("date", today)
    .order("date");
  if (error) throw error;

  const byDate = new Map();
  for (const row of data) {
    if (!byDate.has(row.date)) {
      const [y, m, d] = row.date.split("-").map(Number);
      byDate.set(row.date, {
        date: new Date(y, m - 1, d),
        risks: Object.fromEntries(ROUTE_IDS.map((id) => [id, null])),
        waveNorth: row.north_wave_max,
        waveSouth: row.south_wave_max,
        updatedAt: row.updated_at,
      });
    }
    byDate.get(row.date).risks[row.route_id] = Math.round(row.risk * 100);
  }
  return [...byDate.values()].map((d, index) => ({ index, ...d }));
}
