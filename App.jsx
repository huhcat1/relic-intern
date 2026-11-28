/**
 * 八重山トラベラー
 *
 * 航路予報（ホーム・航路予報ページ）は Supabase の route_forecasts から本物の予測を読み込む。
 * 接続できないときや、旅程・予約・事業者の各画面は、下の `api`（サンプルデータ）で表示する。
 *
 * 想定テーブル（Supabase）
 *   routes            航路マスタ（id, name, port, minutes, operators）
 *   route_forecasts   航路×日付の欠航リスク（route_id, date, risk, wave_m, wind_ms, wind_dir）
 *   trips             ユーザーの旅程（user_id, title, arrival_date, nights, flex_days, reserve_day）
 *   trip_days         旅程の日ごとの予定（trip_id, date, kind, route_id）
 *   bookings          宿・レンタカー・ツアー・船の予約（trip_id, type, name, date, status, cancel_policy, route_id）
 *   business_guests   事業者側の宿泊者（business_id, name, arrival_date, route_id, contact_status）
 *   profiles          プラン情報（user_id, plan: free | plus | business）
 */

import { useState, useMemo, useEffect } from "react";
import { getForecast as getLiveForecast } from "./lib/forecast";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Ship, CalendarDays, Ticket, Store, User, Waves, AlertTriangle,
  ChevronDown, Check, Home, Plane, BedDouble, Car, Compass, Send,
  Anchor, RotateCcw, Info, Lock, MapPin, LogIn,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* デザイントークン                                                     */
/* ------------------------------------------------------------------ */

const STYLES = `
@import url('https://fonts.googleapis.com/css2?family=Zen+Kaku+Gothic+New:wght@400;500;700&family=Zen+Maru+Gothic:wght@500;700;900&display=swap');
.yt {
  --ai: #1B2F4B;        /* 藍：ミンサー織の地色 */
  --ai-soft: #2C4568;
  --sea: #1F7A8C;       /* 外洋の青 */
  --shallow: #DCEEEE;   /* リーフ内の浅瀬 */
  --reef: #C2E1DE;
  --land: #EEF0E4;
  --sand: #F4F7F6;
  --line: #D5DEDF;
  --ink: #16233A;
  --muted: #5B6B7A;
  --low: #2E8B65;       /* 海草の緑 */
  --mid: #C9921A;       /* 月桃の黄 */
  --high: #C23A4E;      /* ハイビスカスの赤 */
  font-family: 'Zen Kaku Gothic New', 'Hiragino Sans', 'Noto Sans JP', sans-serif;
  color: var(--ink);
  background: var(--sand);
  line-height: 1.7;
}
.yt-display { font-family: 'Zen Maru Gothic', 'Hiragino Maru Gothic ProN', sans-serif; letter-spacing: .02em; line-height: 1.35; }
.yt-num { font-variant-numeric: tabular-nums; }
.yt-ai { color: var(--ai); } .yt-bg-ai { background: var(--ai); color: #fff; }
.yt-muted { color: var(--muted); }
.yt-sea { color: var(--sea); }
.yt-border { border-color: var(--line); }
.yt-card { background: #fff; border: 1px solid var(--line); border-radius: 14px; }
.yt-panel { background: var(--shallow); border-radius: 14px; }
.yt-focus:focus-visible, .yt button:focus-visible, .yt [role=button]:focus-visible, .yt select:focus-visible {
  outline: 3px solid var(--sea); outline-offset: 2px;
}
.yt-pill { display:inline-flex; align-items:center; gap:.3rem; border-radius:999px; padding:.1rem .55rem; font-size:.78rem; font-weight:700; white-space:nowrap; font-variant-numeric: tabular-nums; }
.yt-low  { background:#E3F2EA; color:#1F6B4C; }
.yt-mid  { background:#FBF0D6; color:#7F5A0E; }
.yt-high { background:#F8E1E4; color:#9E2B3C; }
.yt-cell-low  { background:#CFE8DB; color:#164F38; }
.yt-cell-mid  { background:#F4DFA8; color:#5E430A; }
.yt-cell-high { background:#E9A9B3; color:#6E1C29; }
.yt-chip { border:1px solid var(--line); background:#fff; border-radius:999px; padding:.4rem .9rem; font-weight:500; transition: background .15s, border-color .15s; }
.yt-chip[aria-pressed=true] { background: var(--ai); border-color: var(--ai); color:#fff; }
.yt-seg { display:flex; border:1px solid var(--line); border-radius:10px; overflow:hidden; background:#fff; }
.yt-seg button { flex:1; padding:.5rem .25rem; font-size:.9rem; }
.yt-seg button[aria-pressed=true] { background: var(--ai); color:#fff; font-weight:700; }
.yt-select { width:100%; height:2.5rem; border:1px solid var(--line); border-radius:8px; padding:0 .75rem; background:#fff; }
.yt-btn-primary { background: var(--ai) !important; color:#fff !important; }
.yt-btn-primary:hover { background: var(--ai-soft) !important; }
.yt-route { stroke-dasharray: 600; stroke-dashoffset: 600; animation: yt-draw 1.4s ease-out forwards; }
@keyframes yt-draw { to { stroke-dashoffset: 0; } }
@media (prefers-reduced-motion: reduce) { .yt-route { animation: none; stroke-dashoffset: 0; } }
.yt-scroll::-webkit-scrollbar { height: 6px; } .yt-scroll::-webkit-scrollbar-thumb { background: var(--line); border-radius: 3px; }
`;

/* ------------------------------------------------------------------ */
/* マスタデータ・モックAPI（Supabase 接続時に差し替え）                  */
/* ------------------------------------------------------------------ */

const ROUTES = [
  { id: "taketomi", island: "竹富島", port: "竹富港", minutes: 15, base: 5, sens: 0.25, operators: ["八重山観光フェリー", "安栄観光"] },
  { id: "kohama", island: "小浜島", port: "小浜港", minutes: 25, base: 8, sens: 0.45, operators: ["八重山観光フェリー", "安栄観光"] },
  { id: "kuroshima", island: "黒島", port: "黒島港", minutes: 30, base: 12, sens: 0.7, operators: ["八重山観光フェリー", "安栄観光"] },
  { id: "ohara", island: "西表島（大原）", port: "大原港", minutes: 40, base: 10, sens: 0.6, operators: ["八重山観光フェリー", "安栄観光"] },
  { id: "uehara", island: "西表島（上原）", port: "上原港", minutes: 45, base: 20, sens: 1.0, operators: ["八重山観光フェリー", "安栄観光"] },
  { id: "hatoma", island: "鳩間島", port: "鳩間港", minutes: 50, base: 26, sens: 1.15, operators: ["八重山観光フェリー", "安栄観光"] },
  { id: "hateruma", island: "波照間島", port: "波照間港", minutes: 60, base: 28, sens: 1.2, operators: ["安栄観光"] },
];
const ROUTE = Object.fromEntries(ROUTES.map((r) => [r.id, r]));

// 欠航したときの代替案（島ごと）
const ALTERNATIVES = {
  taketomi: ["石垣島の川平湾でグラスボート", "石垣市街の公設市場と石垣やいま村"],
  kohama: ["竹富島で集落散策（小浜より欠航しにくい航路）", "石垣島北部の玉取崎展望台"],
  kuroshima: ["竹富島へ切り替え（同じ南側の島）", "石垣島の米原ビーチでシュノーケル"],
  ohara: ["上原航路が出ていれば上原から西表へ", "竹富島へ切り替え"],
  uehara: ["大原航路で西表島へ（南回りで欠航しにくい）", "大原から上原へは路線バスで約1時間"],
  hatoma: ["大原航路で西表島へ渡り、上原側から鳩間を眺める", "竹富島へ切り替え", "石垣島北部の平久保崎ドライブ"],
  hateruma: ["石垣島の南の浜で星空観察（波照間の代わりに）", "黒島か竹富島へ切り替え"],
};

const MONTH_FACTOR = [1.6, 1.3, 1.0, 0.6, 0.5, 0.7, 1.2, 1.5, 1.4, 0.9, 1.2, 1.6];

const DAY_MS = 86400000;
const WEEK = ["日", "月", "火", "水", "木", "金", "土"];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const addDays = (d, n) => new Date(d.getTime() + n * DAY_MS);
const fmtShort = (d) => `${d.getMonth() + 1}/${d.getDate()}`;
const fmtLong = (d) => `${d.getMonth() + 1}月${d.getDate()}日（${WEEK[d.getDay()]}）`;
const toInputDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fromInputDate = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };

function seaState(i) {
  const wave = Math.max(0.6, 1.6 + 1.4 * Math.sin(i * 0.9 + 1) + 0.6 * Math.sin(i * 2.3));
  return { wave: +wave.toFixed(1), wind: Math.round(wave * 3 + 2), dir: i % 3 === 0 ? "北東" : "北" };
}

const api = {
  // TODO: supabase.from('route_forecasts').select('*').gte('date', today).order('date')
  getForecast(days = 14) {
    const t = startOfToday();
    return Array.from({ length: days }, (_, i) => {
      const s = seaState(i);
      return {
        index: i,
        date: addDays(t, i),
        ...s,
        waveNorth: s.wave,
        waveSouth: +(s.wave * 0.7).toFixed(1),
        risks: Object.fromEntries(
          ROUTES.map((r) => [r.id, clamp(Math.round(r.base + r.sens * Math.max(0, s.wave - 1.2) * 28), 2, 95)])
        ),
      };
    });
  },
  // TODO: supabase.from('bookings').select('*').eq('trip_id', tripId)
  getBookings() {
    return [
      { id: "b1", type: "flight", name: "那覇 → 石垣 航空券", day: 2, status: "確定", policy: "船の欠航は変更理由にならないため、変更する場合は航空会社の規定に沿った手数料がかかります。", steps: ["予備日を使っても帰りの便に間に合うか確認する", "間に合わない場合は前日までに航空会社で便を変更する"] },
      { id: "b2", type: "car", name: "レンタカー（石垣島）", day: 2, status: "確定", policy: "前日17時までは無料で日程変更できます。", steps: ["欠航で石垣に残る日は延長を依頼する"] },
      { id: "b3", type: "ferry", name: "石垣港 → 鳩間島 往復乗船券", day: 3, route: "hatoma", status: "確定", policy: "欠航した便は全額払い戻しになります。", steps: ["石垣港離島ターミナルの窓口で払い戻しを受ける", "翌日以降の便に振り替える場合は当日中に申し出る"] },
      { id: "b4", type: "stay", name: "鳩間島の民宿（サンプル）", day: 3, route: "hatoma", status: "確定", policy: "船の欠航による到着不可は、当日朝までの連絡で無料キャンセルになります。", steps: ["欠航が決まったら宿に電話で連絡する", "翌日の空室を確認し、振り替えか取り消しを選ぶ"] },
      { id: "b5", type: "tour", name: "シュノーケルツアー（鳩間島発）", day: 4, route: "hatoma", status: "確定", policy: "船の欠航・海況不良で催行中止の場合は全額返金です。", steps: ["ツアー会社から中止の連絡が来るのを待つ", "連絡がない場合は前日18時までに問い合わせる"] },
      { id: "b6", type: "stay", name: "石垣市街のホテル（予備日用）", day: 5, status: "仮押さえ", policy: "2日前までは無料でキャンセルできます。", steps: ["予備日が不要になったら2日前までに取り消す"] },
      { id: "b7", type: "ferry", name: "石垣港 → 竹富島 往復乗船券", day: 5, route: "taketomi", status: "未購入", policy: "当日券で乗船できます。欠航時は払い戻し不要です。", steps: ["当日朝に運航状況を確認してから購入する"] },
    ];
  },
  // TODO: supabase.from('business_guests').select('*').eq('business_id', businessId)
  getGuests() {
    return [
      { id: "g1", name: "山田 花子", people: 2, day: 1, nights: 2, route: "hatoma", contact: "メール", status: "未連絡" },
      { id: "g2", name: "佐藤 健", people: 1, day: 1, nights: 1, route: "hatoma", contact: "電話", status: "未連絡" },
      { id: "g3", name: "Chen Wei", people: 3, day: 2, nights: 3, route: "hatoma", contact: "メール", status: "未連絡" },
      { id: "g4", name: "鈴木 由紀", people: 2, day: 4, nights: 2, route: "hatoma", contact: "LINE", status: "連絡済み" },
      { id: "g5", name: "高橋 誠", people: 4, day: 6, nights: 2, route: "hatoma", contact: "メール", status: "未連絡" },
    ];
  },
};

function level(p) {
  if (p < 20) return { key: "low", label: "低" };
  if (p < 50) return { key: "mid", label: "中" };
  return { key: "high", label: "高" };
}

/* 旅程の自動調整：重い航路から順に、欠航リスクの低い日に割り当てる */
function makePlan({ islandIds, arrival, nights, flex, reserve }, forecast) {
  const t0 = startOfToday();
  const a = Math.round((arrival - t0) / DAY_MS);
  const slots = Math.max(1, nights - 1 - (reserve ? 1 : 0));
  const ordered = [...islandIds].sort((x, y) => ROUTE[y].base * ROUTE[y].sens - ROUTE[x].base * ROUTE[x].sens);
  const targets = ordered.slice(0, slots);
  const maxStart = forecast.length - 1 - nights;

  const evaluate = (s) => {
    const free = Array.from({ length: slots }, (_, k) => s + 1 + k);
    const assignments = [];
    targets.forEach((id) => {
      let best = free[0], bestRisk = Infinity;
      free.forEach((d) => { const r = forecast[d].risks[id]; if (r < bestRisk) { bestRisk = r; best = d; } });
      free.splice(free.indexOf(best), 1);
      assignments.push({ islandId: id, dayIndex: best, risk: bestRisk });
    });
    const total = assignments.reduce((sum, x) => sum + x.risk, 0);
    return { start: s, assignments, avg: Math.round(total / Math.max(1, assignments.length)), score: total + Math.abs(s - a) * 4 };
  };

  const base = evaluate(clamp(a, 0, maxStart));
  let best = base;
  for (let s = Math.max(0, a - flex); s <= Math.min(a + flex, maxStart); s++) {
    const r = evaluate(s);
    if (r.score < best.score) best = r;
  }
  return {
    ...best,
    shift: best.start - a,
    baselineAvg: base.avg,
    nights,
    reserveIndex: reserve ? best.start + nights - 1 : null,
    endIndex: best.start + nights,
    skipped: ordered.slice(slots),
  };
}

/* ------------------------------------------------------------------ */
/* 共通パーツ                                                          */
/* ------------------------------------------------------------------ */

function RiskPill({ p }) {
  if (p == null) return <span className="yt-pill" style={{ background: "#EEF1F2", color: "var(--muted)" }}>予測なし</span>;
  const l = level(p);
  return (
    <span className={`yt-pill yt-${l.key}`} aria-label={`欠航リスク${l.label}、${p}パーセント`}>
      {l.label} {p}%
    </span>
  );
}

function Logo() {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
      <rect width="30" height="30" rx="8" fill="var(--ai)" />
      <path d="M8 15 h14 l-2.5 4 h-9 z" fill="#fff" />
      <path d="M14 7 v7 M14 7 l5 6 h-5" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinejoin="round" />
      <path d="M5 23 q2.5 -2 5 0 t5 0 t5 0 t5 0" stroke="#7FC6CF" strokeWidth="1.6" fill="none" />
    </svg>
  );
}

/* ミンサー織の「五つと四つ」の絣模様。ヘッダー下の帯として使う */
function MinsaStripe() {
  return (
    <svg className="block w-full" height="10" aria-hidden="true">
      <defs>
        <pattern id="minsa" width="100" height="10" patternUnits="userSpaceOnUse">
          <rect x="0" y="0" width="100" height="1" fill="var(--ai)" opacity=".35" />
          {[0, 8, 16, 24, 32].map((x) => <rect key={x} x={x + 4} y="3" width="5" height="4" fill="var(--ai)" />)}
          {[52, 60, 68, 76].map((x) => <rect key={x} x={x} y="3" width="5" height="4" fill="var(--sea)" />)}
          <rect x="0" y="9" width="100" height="1" fill="var(--ai)" opacity=".35" />
        </pattern>
      </defs>
      <rect width="100%" height="10" fill="url(#minsa)" />
    </svg>
  );
}

function SectionTitle({ children, sub }) {
  return (
    <div className="mb-4">
      <h2 className="yt-display text-xl md:text-2xl font-bold yt-ai">{children}</h2>
      {sub && <p className="yt-muted text-sm mt-1">{sub}</p>}
    </div>
  );
}

function LockPanel({ title, body, go }) {
  return (
    <div className="yt-card p-8 text-center max-w-lg mx-auto">
      <div className="mx-auto mb-4 w-12 h-12 rounded-full yt-bg-ai flex items-center justify-center"><Lock size={20} /></div>
      <h2 className="yt-display text-xl font-bold yt-ai">{title}</h2>
      <p className="yt-muted mt-2 text-sm">{body}</p>
      <div className="mt-6 flex flex-col sm:flex-row gap-2 justify-center">
        <Button className="yt-btn-primary" onClick={() => go("pricing")}>プラスの内容を見る</Button>
        <Button variant="outline" onClick={() => go("forecast")}>無料の航路予報を見る</Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 八重山の航路マップ（ヒーロー）                                        */
/* ------------------------------------------------------------------ */

const PORT_ISHIGAKI = [432, 216];
const ISLANDS_SVG = [
  { id: "ishigaki", name: "石垣島", d: "M420 200 C400 170 415 135 450 125 C480 115 500 100 520 70 C530 55 548 50 552 62 C556 78 540 95 532 115 C525 135 530 160 515 185 C500 210 470 225 445 222 C432 220 425 210 420 200 Z", label: [482, 170] },
  { id: "iriomote", name: "西表島", d: "M140 150 C150 110 200 95 250 105 C290 112 310 140 305 175 C300 210 270 235 230 238 C185 240 150 220 140 190 Z", label: [222, 172] },
  { id: "taketomi", d: "M384 232 a9 8 0 1 0 18 0 a9 8 0 1 0 -18 0 Z" },
  { id: "kohama", d: "M313 214 C315 204 340 200 356 208 C362 214 352 226 334 226 C320 226 312 222 313 214 Z" },
  { id: "kuroshima", d: "M360 284 C358 274 368 270 374 276 C380 270 390 274 386 284 C384 294 376 298 372 298 C366 298 361 292 360 284 Z" },
  { id: "hatoma", d: "M219 62 a9 7 0 1 0 18 0 a9 7 0 1 0 -18 0 Z" },
  { id: "hateruma", d: "M282 360 C284 352 312 350 318 358 C320 366 302 370 292 368 C286 367 281 365 282 360 Z" },
];
const ROUTE_GEOM = {
  taketomi: { to: [396, 226], ctrl: [414, 214], label: [392, 252], anchor: "middle" },
  kohama: { to: [352, 212], ctrl: [392, 198], label: [334, 194], anchor: "middle" },
  kuroshima: { to: [374, 274], ctrl: [412, 254], label: [400, 304], anchor: "start" },
  ohara: { to: [286, 214], ctrl: [360, 250], label: [286, 258], anchor: "middle" },
  uehara: { to: [206, 104], ctrl: [330, 80], label: [282, 120], anchor: "start" },
  hatoma: { to: [230, 66], ctrl: [360, 40], label: [228, 40], anchor: "middle" },
  hateruma: { to: [300, 352], ctrl: [400, 320], label: [300, 390], anchor: "middle" },
};

function RouteMap({ day, selected, onSelect, focusIds }) {
  return (
    <svg viewBox="0 0 600 400" className="w-full h-auto block" role="group" aria-label="石垣港から各島への航路と欠航リスク">
      <rect width="600" height="400" fill="#E8F3F3" />
      {/* リーフ */}
      {ISLANDS_SVG.map((i) => (
        <path key={`r-${i.id}`} d={i.d} fill="var(--reef)" stroke="var(--reef)" strokeWidth={i.id === "ishigaki" || i.id === "iriomote" ? 16 : 10} strokeLinejoin="round" />
      ))}
      {/* 航路 */}
      {ROUTES.map((r) => {
        const g = ROUTE_GEOM[r.id];
        const p = day.risks[r.id];
        const has = p != null;
        const l = has ? level(p) : { key: "none", label: "不明" };
        const dim = focusIds && !focusIds.includes(r.id);
        const isSel = selected === r.id;
        const color = has ? `var(--${l.key})` : "var(--muted)";
        return (
          <g
            key={r.id}
            role="button"
            tabIndex={0}
            aria-label={has ? `${r.island}航路、欠航リスク${l.label}${p}パーセント` : `${r.island}航路、予測なし`}
            onClick={() => onSelect?.(r.id)}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect?.(r.id)}
            style={{ cursor: onSelect ? "pointer" : "default", opacity: dim ? 0.3 : 1 }}
          >
            <path
              className={l.key === "high" ? undefined : "yt-route"}
              d={`M${PORT_ISHIGAKI[0]} ${PORT_ISHIGAKI[1]} Q${g.ctrl[0]} ${g.ctrl[1]} ${g.to[0]} ${g.to[1]}`}
              fill="none"
              stroke={color}
              strokeWidth={isSel ? 5 : 3}
              strokeDasharray={l.key === "high" ? "7 6" : undefined}
              strokeLinecap="round"
            />
            <path d={`M${PORT_ISHIGAKI[0]} ${PORT_ISHIGAKI[1]} Q${g.ctrl[0]} ${g.ctrl[1]} ${g.to[0]} ${g.to[1]}`} fill="none" stroke="transparent" strokeWidth="18" />
            <text x={g.label[0]} y={g.label[1]} textAnchor={g.anchor} fontSize="13" fontWeight="700" fill="var(--ink)" paintOrder="stroke" stroke="#E8F3F3" strokeWidth="4">
              {r.island.replace("西表島", "西表")}
              <tspan fill={color} dx="5">{has ? `${p}%` : "—"}</tspan>
            </text>
          </g>
        );
      })}
      {/* 島 */}
      {ISLANDS_SVG.map((i) => (
        <path key={i.id} d={i.d} fill="var(--land)" stroke="#9FB3A8" strokeWidth="1" pointerEvents="none" />
      ))}
      {ISLANDS_SVG.filter((i) => i.label).map((i) => (
        <text key={`l-${i.id}`} x={i.label[0]} y={i.label[1]} textAnchor="middle" fontSize="14" fontWeight="700" fill="#5C7366" pointerEvents="none">{i.name}</text>
      ))}
      <circle cx={PORT_ISHIGAKI[0]} cy={PORT_ISHIGAKI[1]} r="6" fill="var(--ai)" stroke="#fff" strokeWidth="2" />
      <text x={PORT_ISHIGAKI[0] + 12} y={PORT_ISHIGAKI[1] + 22} fontSize="11" fill="var(--ai)" fontWeight="700">石垣港離島ターミナル</text>
      {/* 方位 */}
      <g transform="translate(560 340)" aria-hidden="true">
        <path d="M0 -18 L6 4 L0 0 L-6 4 Z" fill="var(--ai)" />
        <text x="0" y="20" textAnchor="middle" fontSize="11" fill="var(--ai)" fontWeight="700">N</text>
      </g>
    </svg>
  );
}

function DayTabs({ forecast, day, setDay, count = 3 }) {
  const names = ["今日", "明日", "明後日"];
  return (
    <div className="yt-seg" role="group" aria-label="予報の日付">
      {forecast.slice(0, count).map((f, i) => (
        <button key={i} aria-pressed={day === i} onClick={() => setDay(i)} className="yt-num">
          {names[i] ?? ""} {fmtShort(f.date)}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* ページ：ホーム                                                       */
/* ------------------------------------------------------------------ */

function HomePage({ forecast, go }) {
  const [day, setDay] = useState(0);
  const [sel, setSel] = useState(null);
  const f = forecast[day];

  return (
    <div>
      <section className="max-w-6xl mx-auto px-4 pt-8 md:pt-14 pb-10 grid md:grid-cols-5 gap-8 items-center">
        <div className="md:col-span-2">
          <h1 className="yt-display text-3xl md:text-4xl lg:text-5xl font-black yt-ai">
            船が出る日に、<br />島へ渡る。
          </h1>
          <p className="mt-5 text-base md:text-lg yt-muted max-w-md">
            行きたい島と日程を入れると、欠航しにくい日に渡航日を寄せた旅程と、止まったときの代わりの予定をまとめて提案します。
          </p>
          <div className="mt-7 flex flex-col sm:flex-row gap-3">
            <Button size="lg" className="yt-btn-primary" onClick={() => go("plan")}>
              <CalendarDays size={18} className="mr-2" />旅程をつくる
            </Button>
            <Button size="lg" variant="outline" onClick={() => go("forecast")}>航路ごとの予報を見る</Button>
          </div>
        </div>
        <div className="md:col-span-3">
          <div className="yt-card overflow-hidden">
            <div className="p-3 md:p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between border-b yt-border">
              <div className="flex items-center gap-3 text-sm yt-muted yt-num">
                <span className="flex items-center gap-1"><Waves size={16} />北の海 最大{f.waveNorth ?? "—"}m</span>
                <span className="flex items-center gap-1"><Waves size={16} />南の海 最大{f.waveSouth ?? "—"}m</span>
              </div>
              <div className="sm:w-72"><DayTabs forecast={forecast} day={day} setDay={setDay} /></div>
            </div>
            <RouteMap day={f} selected={sel} onSelect={(id) => { setSel(id); }} />
            <div className="px-4 py-3 border-t yt-border flex flex-wrap items-center gap-x-4 gap-y-1 text-xs yt-muted">
              <span className="flex items-center gap-1"><span className="inline-block w-5 h-1 rounded" style={{ background: "var(--low)" }} />20%未満</span>
              <span className="flex items-center gap-1"><span className="inline-block w-5 h-1 rounded" style={{ background: "var(--mid)" }} />20〜49%</span>
              <span className="flex items-center gap-1"><span className="inline-block w-5 h-0 border-t-2 border-dashed" style={{ borderColor: "var(--high)" }} />50%以上</span>
              {sel && (
                <button className="ml-auto font-bold yt-sea underline" onClick={() => go("forecast", { route: sel })}>
                  {ROUTE[sel].island}の詳細を見る
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-4 pb-12">
        <SectionTitle sub="石垣港発の7航路。毎朝5時半ごろ更新します。数字はその日に全便欠航となる確率です。">3日先までの欠航リスク</SectionTitle>
        <ForecastTable forecast={forecast} go={go} />
      </section>

      <section className="bg-white border-y yt-border">
        <div className="max-w-6xl mx-auto px-4 py-12">
          <SectionTitle>欠航を前提に組む旅程</SectionTitle>
          <div className="grid md:grid-cols-3 gap-6">
            {[
              { icon: <CalendarDays size={22} />, t: "渡航日を寄せる", b: "鳩間や波照間のように止まりやすい航路ほど、リスクの低い日に優先して割り当てます。" },
              { icon: <RotateCcw size={22} />, t: "予備日を入れる", b: "帰りの飛行機の前日を予備日にして、船が止まっても乗り遅れない日程にします。" },
              { icon: <Compass size={22} />, t: "代わりの予定を用意する", b: "別航路での上陸や石垣島内の観光など、欠航した日にそのまま使える案を島ごとに出します。" },
            ].map((x) => (
              <div key={x.t}>
                <div className="w-11 h-11 rounded-xl yt-panel flex items-center justify-center yt-ai">{x.icon}</div>
                <h3 className="yt-display font-bold text-lg mt-3">{x.t}</h3>
                <p className="yt-muted text-sm mt-1">{x.b}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-4 py-12 grid md:grid-cols-2 gap-6">
        <div className="yt-card p-6">
          <Ticket className="yt-ai" />
          <h3 className="yt-display font-bold text-lg mt-2">宿・レンタカー・ツアーをまとめて管理</h3>
          <p className="yt-muted text-sm mt-1">欠航しそうな日に関わる予約を洗い出し、キャンセルや振り替えの手順を予約ごとに表示します。</p>
          <Button variant="outline" className="mt-4" onClick={() => go("bookings")}>予約管理を見る</Button>
        </div>
        <div className="yt-card p-6">
          <Store className="yt-ai" />
          <h3 className="yt-display font-bold text-lg mt-2">宿・ツアー事業者の方へ</h3>
          <p className="yt-muted text-sm mt-1">到着予定のお客様ごとに航路のリスクを表示し、欠航が見込まれる方へまとめて連絡できます。</p>
          <Button variant="outline" className="mt-4" onClick={() => go("business")}>事業者向け画面を見る</Button>
        </div>
      </section>
    </div>
  );
}

function ForecastTable({ forecast, go }) {
  const days = forecast.slice(0, 3);
  return (
    <div className="yt-card overflow-x-auto yt-scroll">
      <table className="w-full text-sm min-w-[520px]">
        <thead>
          <tr className="border-b yt-border text-left">
            <th className="p-3 font-bold">航路（石垣港発）</th>
            {days.map((d, i) => (
              <th key={i} className="p-3 font-bold yt-num">
                {fmtLong(d.date)}
                <div className="text-xs font-normal yt-muted">北の海 {d.waveNorth ?? "—"}m／南の海 {d.waveSouth ?? "—"}m</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROUTES.map((r) => (
            <tr key={r.id} className="border-b yt-border last:border-0">
              <td className="p-3">
                <button className="font-bold text-left hover:underline" onClick={() => go("forecast", { route: r.id })}>{r.island}</button>
                <div className="text-xs yt-muted">所要 約{r.minutes}分</div>
              </td>
              {days.map((d, i) => <td key={i} className="p-3"><RiskPill p={d.risks[r.id]} /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* ページ：航路予報                                                     */
/* ------------------------------------------------------------------ */

function ForecastPage({ forecast, go, isPlus, initialRoute }) {
  const [routeId, setRouteId] = useState(initialRoute || "hatoma");
  const r = ROUTE[routeId];
  const monthly = MONTH_FACTOR.map((k) => clamp(Math.round(r.base * k * 0.8), 1, 60));
  const maxM = Math.max(...monthly);
  const thisMonth = new Date().getMonth();

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <h1 className="yt-display text-2xl md:text-3xl font-bold yt-ai">航路予報</h1>
      <p className="yt-muted text-sm mt-1">予測は気象・海象データと過去の運航実績から算出した参考値です。運航の可否は各船会社の発表を確認してください。</p>

      <div className="grid lg:grid-cols-3 gap-6 mt-6">
        <div className="lg:col-span-1">
          <div className="flex lg:flex-col gap-2 overflow-x-auto yt-scroll pb-2 lg:pb-0">
            {ROUTES.map((x) => (
              <button
                key={x.id}
                onClick={() => setRouteId(x.id)}
                aria-pressed={routeId === x.id}
                className={`shrink-0 text-left rounded-xl border p-3 transition-colors ${routeId === x.id ? "bg-white shadow-sm" : "bg-transparent"} yt-border`}
                style={routeId === x.id ? { borderColor: "var(--ai)", borderWidth: 2 } : undefined}
              >
                <div className="font-bold whitespace-nowrap">{x.island}</div>
                <div className="flex gap-1 mt-1">{forecast.slice(0, 3).map((d, i) => <RiskPill key={i} p={d.risks[x.id]} />)}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-2 space-y-6">
          <div className="yt-card p-5 md:p-6">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="yt-display text-2xl font-bold">{r.island}</h2>
                <p className="text-sm yt-muted">石垣港 → {r.port}　所要 約{r.minutes}分</p>
              </div>
              <div className="flex flex-wrap gap-1">{r.operators.map((o) => <Badge key={o} variant="secondary">{o}</Badge>)}</div>
            </div>
            <div className="grid sm:grid-cols-3 gap-3 mt-5">
              {forecast.slice(0, 3).map((d, i) => {
                const p = d.risks[r.id];
                const l = p == null ? { key: "low", label: "なし" } : level(p);
                return (
                  <div key={i} className={`rounded-xl p-4 ${p == null ? "bg-slate-100" : `yt-cell-${l.key}`}`}>
                    <div className="text-sm font-bold">{["今日", "明日", "明後日"][i]}　{fmtShort(d.date)}</div>
                    <div className="yt-display text-4xl font-black yt-num mt-1">{p ?? "—"}{p != null && <span className="text-lg">%</span>}</div>
                    <div className="text-xs mt-1">全便欠航のリスク {l.label}</div>
                    <div className="text-xs mt-2 yt-num opacity-80">北の海 {d.waveNorth ?? "—"}m　南の海 {d.waveSouth ?? "—"}m</div>
                  </div>
                );
              })}
            </div>
            <p className="text-sm mt-4 flex gap-2"><Info size={16} className="shrink-0 mt-1 yt-sea" />
              {r.sens >= 1
                ? "外洋に面した航路のため、北〜北東の風が強まる冬場と台風期は連続して欠航することがあります。"
                : "リーフ内を通る区間が長く、他の航路より欠航しにくい航路です。"}
            </p>
          </div>

          <div className="yt-card p-5 md:p-6 relative overflow-hidden">
            <div className="flex items-center justify-between">
              <h3 className="yt-display font-bold text-lg">この先の予測</h3>
              {!isPlus && <Badge className="yt-btn-primary">プラス</Badge>}
            </div>
            <div className={`mt-4 flex gap-1 overflow-x-auto yt-scroll pb-2 ${isPlus ? "" : "select-none"}`} style={isPlus ? undefined : { filter: "blur(5px)" }} aria-hidden={!isPlus}>
              {forecast.map((d, i) => {
                const p = d.risks[r.id];
                const l = level(p ?? 0);
                return (
                  <div key={i} className={`shrink-0 w-12 rounded-lg p-1 text-center ${p == null ? "bg-slate-100" : `yt-cell-${l.key}`}`}>
                    <div className="text-[11px] yt-num">{fmtShort(d.date)}</div>
                    <div className="text-[11px]">{WEEK[d.date.getDay()]}</div>
                    <div className="font-bold text-sm yt-num">{p ?? "—"}</div>
                  </div>
                );
              })}
            </div>
            {!isPlus && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/60 text-center p-4" style={{ background: "rgba(255,255,255,.6)" }}>
                <p className="font-bold">4日目以降の予測はプラスで見られます</p>
                <Button size="sm" className="yt-btn-primary mt-3" onClick={() => go("pricing")}>プラスの内容を見る</Button>
              </div>
            )}
          </div>

          <div className="yt-card p-5 md:p-6">
            <h3 className="yt-display font-bold text-lg">月別の欠航率（サンプル表示）</h3>
            <div className="mt-4 flex items-end gap-1 md:gap-2 h-36" role="img" aria-label={`${r.island}航路の月別欠航率`}>
              {monthly.map((v, m) => (
                <div key={m} className="flex-1 flex flex-col items-center justify-end h-full">
                  <span className="text-[10px] md:text-xs yt-num yt-muted">{v}</span>
                  <div className="w-full rounded-t" style={{ height: `${(v / maxM) * 100}%`, background: m === thisMonth ? "var(--ai)" : "var(--reef)" }} />
                  <span className={`text-[10px] md:text-xs mt-1 ${m === thisMonth ? "font-bold" : "yt-muted"}`}>{m + 1}月</span>
                </div>
              ))}
            </div>
          </div>

          <Button className="yt-btn-primary w-full sm:w-auto" onClick={() => go("plan", { islands: [routeId] })}>
            {r.island}を含む旅程をつくる
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* ページ：旅程をつくる                                                 */
/* ------------------------------------------------------------------ */

function PlanFormPage({ forecast, go, isPlus, preset, onSubmit }) {
  const t0 = startOfToday();
  const [islands, setIslands] = useState(preset?.islands ?? ["hatoma", "taketomi"]);
  const [arrival, setArrival] = useState(toInputDate(addDays(t0, 2)));
  const [nights, setNights] = useState(4);
  const [flex, setFlex] = useState(2);
  const [reserve, setReserve] = useState(true);
  const [error, setError] = useState("");

  if (!isPlus) {
    return (
      <div className="px-4 py-12">
        <LockPanel go={go} title="旅程の提案はプラスの機能です" body="無料プランでは3日先までの航路ごとの欠航リスクを確認できます。" />
      </div>
    );
  }

  const maxDate = toInputDate(addDays(t0, forecast.length - 1 - nights));
  const toggle = (id) => setIslands((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const submit = () => {
    if (islands.length === 0) return setError("行きたい島を1つ以上選んでください。");
    const a = fromInputDate(arrival);
    if (a < t0 || a > fromInputDate(maxDate)) return setError(`到着日は${fmtLong(t0)}から${fmtLong(fromInputDate(maxDate))}の間で選んでください。予測は14日先までです。`);
    setError("");
    onSubmit({ islandIds: islands, arrival: a, nights, flex, reserve });
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <h1 className="yt-display text-2xl md:text-3xl font-bold yt-ai">旅程をつくる</h1>
      <p className="yt-muted text-sm mt-1">石垣空港に着く日と泊数を入れてください。島への渡航日は欠航リスクを見て自動で割り当てます。</p>

      <div className="yt-card p-5 md:p-7 mt-6 space-y-7">
        <fieldset>
          <legend className="font-bold mb-3">行きたい島</legend>
          <div className="flex flex-wrap gap-2">
            {ROUTES.map((r) => (
              <button key={r.id} className="yt-chip" aria-pressed={islands.includes(r.id)} onClick={() => toggle(r.id)}>
                {islands.includes(r.id) && <Check size={14} className="inline mr-1 -mt-0.5" />}{r.island}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="grid sm:grid-cols-2 gap-5">
          <div>
            <Label htmlFor="arrival" className="font-bold">石垣に着く日</Label>
            <Input id="arrival" type="date" className="mt-2" value={arrival} min={toInputDate(t0)} max={maxDate} onChange={(e) => setArrival(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="nights" className="font-bold">泊数</Label>
            <select id="nights" className="yt-select mt-2" value={nights} onChange={(e) => setNights(Number(e.target.value))}>
              {[2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n}泊{n + 1}日</option>)}
            </select>
          </div>
        </div>

        <div>
          <p className="font-bold">日程をずらせる幅</p>
          <p className="text-xs yt-muted mb-2">前後にずらせる日数です。0日なら日程は固定し、島の順番だけを調整します。</p>
          <div className="yt-seg max-w-sm" role="group" aria-label="日程をずらせる幅">
            {[0, 1, 2, 3].map((n) => <button key={n} aria-pressed={flex === n} onClick={() => setFlex(n)}>±{n}日</button>)}
          </div>
        </div>

        <div className="flex items-start justify-between gap-4 yt-panel p-4">
          <div>
            <Label htmlFor="reserve" className="font-bold">帰りの前日を予備日にする</Label>
            <p className="text-xs yt-muted mt-1">帰りの船が欠航しても、飛行機に乗り遅れないようにします。</p>
          </div>
          <Switch id="reserve" checked={reserve} onCheckedChange={setReserve} />
        </div>

        {error && <p role="alert" className="text-sm font-bold" style={{ color: "var(--high)" }}>{error}</p>}

        <Button size="lg" className="yt-btn-primary w-full" onClick={submit}>旅程を提案してもらう</Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* ページ：旅程の提案結果                                               */
/* ------------------------------------------------------------------ */

function PlanResultPage({ forecast, input, go, notify }) {
  const plan = useMemo(() => makePlan(input, forecast), [input, forecast]);
  const [open, setOpen] = useState(plan.assignments[0]?.islandId ?? null);
  const start = forecast[plan.start].date;
  const end = forecast[plan.endIndex].date;
  const assignedByDay = Object.fromEntries(plan.assignments.map((a) => [a.dayIndex, a]));
  const routesShown = input.islandIds;
  const riskiest = [...plan.assignments].sort((a, b) => b.risk - a.risk)[0];

  const timeline = [];
  for (let i = plan.start; i <= plan.endIndex; i++) {
    const d = forecast[i];
    if (i === plan.start) timeline.push({ i, kind: "arrive", d });
    else if (i === plan.endIndex) timeline.push({ i, kind: "depart", d });
    else if (assignedByDay[i]) timeline.push({ i, kind: "cross", d, a: assignedByDay[i] });
    else if (i === plan.reserveIndex) timeline.push({ i, kind: "reserve", d });
    else timeline.push({ i, kind: "free", d });
  }

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <button className="text-sm yt-sea font-bold" onClick={() => go("plan")}>条件を変える</button>
      <h1 className="yt-display text-2xl md:text-3xl font-bold yt-ai mt-2">
        {fmtLong(start)}〜{fmtLong(end)}
      </h1>
      <p className="yt-muted">{plan.nights}泊{plan.nights + 1}日　{input.islandIds.map((id) => ROUTE[id].island).join("、")}</p>

      <div className="mt-5 yt-card p-5 flex flex-col md:flex-row md:items-center gap-4 justify-between" style={{ borderColor: "var(--ai)" }}>
        <div className="text-sm md:text-base">
          {plan.shift !== 0 ? (
            <p>到着日を<strong>{Math.abs(plan.shift)}日{plan.shift > 0 ? "遅く" : "早く"}</strong>すると、渡航日の平均欠航リスクが <strong className="yt-num">{plan.baselineAvg}%</strong> から <strong className="yt-num">{plan.avg}%</strong> に下がります。</p>
          ) : (
            <p>入力した日程のまま、渡航日を欠航リスクの低い日に割り当てました。渡航日の平均欠航リスクは <strong className="yt-num">{plan.avg}%</strong> です。</p>
          )}
          {plan.skipped.length > 0 && (
            <p className="mt-1 text-sm" style={{ color: "var(--high)" }}>
              日数が足りないため {plan.skipped.map((id) => ROUTE[id].island).join("、")} は入れられませんでした。泊数を増やすか予備日を外してください。
            </p>
          )}
        </div>
        <Button className="yt-btn-primary shrink-0" onClick={() => notify("旅程を保存しました")}>この旅程を保存</Button>
      </div>

      {/* 欠航リスクカレンダー */}
      <section className="mt-8">
        <SectionTitle sub="枠で囲んだ期間が提案した日程です。数字は欠航リスク（%）。">14日間の欠航リスク</SectionTitle>
        <div className="yt-card overflow-x-auto yt-scroll">
          <table className="text-xs border-separate" style={{ borderSpacing: 3 }}>
            <thead>
              <tr>
                <th className="sticky left-0 bg-white p-2 text-left min-w-[96px]">航路</th>
                {forecast.map((d, i) => {
                  const inPlan = i >= plan.start && i <= plan.endIndex;
                  return (
                    <th key={i} className="p-1 font-normal yt-num min-w-[40px]" style={inPlan ? { background: "var(--ai)", color: "#fff", borderRadius: 6 } : undefined}>
                      {fmtShort(d.date)}<br />{WEEK[d.date.getDay()]}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {routesShown.map((id) => (
                <tr key={id}>
                  <th className="sticky left-0 bg-white p-2 text-left whitespace-nowrap">{ROUTE[id].island}</th>
                  {forecast.map((d, i) => {
                    const p = d.risks[id];
                    const chosen = plan.assignments.some((a) => a.islandId === id && a.dayIndex === i);
                    return (
                      <td key={i} className={`text-center font-bold rounded-md yt-num yt-cell-${level(p).key}`} style={{ height: 34, outline: chosen ? "3px solid var(--ai)" : undefined, outlineOffset: -3 }}>
                        {p}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid lg:grid-cols-5 gap-6 mt-8">
        {/* タイムライン */}
        <section className="lg:col-span-3">
          <SectionTitle>日ごとの予定</SectionTitle>
          <ol className="relative border-l-2 ml-3 space-y-5" style={{ borderColor: "var(--reef)" }}>
            {timeline.map((t) => (
              <li key={t.i} className="ml-6 relative">
                <span className="absolute -left-9 top-1 w-6 h-6 rounded-full flex items-center justify-center text-white" style={{ background: t.kind === "cross" ? `var(--${level(t.a.risk).key})` : t.kind === "reserve" ? "var(--sea)" : "var(--ai)" }}>
                  {t.kind === "arrive" || t.kind === "depart" ? <Plane size={13} /> : t.kind === "cross" ? <Ship size={13} /> : t.kind === "reserve" ? <RotateCcw size={13} /> : <MapPin size={13} />}
                </span>
                <div className="text-xs yt-muted yt-num">{fmtLong(t.d.date)}　{t.i - plan.start + 1}日目</div>
                <div className="yt-card p-4 mt-1">
                  {t.kind === "arrive" && <><p className="font-bold">石垣空港に到着</p><p className="text-sm yt-muted">石垣市街に泊まります。翌朝の船に乗りやすい離島ターミナル周辺がおすすめです。</p></>}
                  {t.kind === "depart" && <><p className="font-bold">石垣空港から帰路へ</p><p className="text-sm yt-muted">前日までに石垣島へ戻っているので、当日の船の運航に左右されません。</p></>}
                  {t.kind === "free" && <><p className="font-bold">石垣島で過ごす</p><p className="text-sm yt-muted">他の島への渡航日を、ここに移すこともできます。</p></>}
                  {t.kind === "reserve" && <><p className="font-bold">予備日</p><p className="text-sm yt-muted">欠航で渡れなかった島へ再挑戦する日、または島から石垣へ戻る日として空けています。石垣市街の宿を仮押さえしておきましょう。</p></>}
                  {t.kind === "cross" && (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-bold">石垣港 ⇄ {ROUTE[t.a.islandId].island}</p>
                        <RiskPill p={t.a.risk} />
                      </div>
                      <p className="text-sm yt-muted mt-1">14日間でこの航路のリスクが低い日を選びました。所要 約{ROUTE[t.a.islandId].minutes}分。</p>
                      <button
                        className="mt-3 text-sm font-bold yt-sea flex items-center gap-1"
                        aria-expanded={open === t.a.islandId}
                        onClick={() => setOpen(open === t.a.islandId ? null : t.a.islandId)}
                      >
                        欠航したときの代わりの予定
                        <ChevronDown size={16} style={{ transform: open === t.a.islandId ? "rotate(180deg)" : "none", transition: "transform .2s" }} />
                      </button>
                      {open === t.a.islandId && (
                        <ul className="mt-2 space-y-2 text-sm">
                          {plan.reserveIndex != null && (
                            <li className="yt-panel p-3"><strong>予備日 {fmtShort(forecast[plan.reserveIndex].date)}</strong> に振り替える（リスク <span className="yt-num">{forecast[plan.reserveIndex].risks[t.a.islandId]}%</span>）</li>
                          )}
                          {ALTERNATIVES[t.a.islandId].map((alt) => <li key={alt} className="yt-panel p-3">{alt}</li>)}
                        </ul>
                      )}
                    </>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* サイド */}
        <aside className="lg:col-span-2 space-y-4">
          <div className="yt-card p-5">
            <h3 className="yt-display font-bold text-lg flex items-center gap-2"><BedDouble size={20} className="yt-ai" />延泊の備え</h3>
            {riskiest ? (
              <p className="text-sm mt-2">
                いちばん欠航しやすいのは <strong>{ROUTE[riskiest.islandId].island}</strong>（<span className="yt-num">{riskiest.risk}%</span>）です。島に泊まる場合は、帰りの船が止まったときに延泊できるか、予約時に宿へ確認しておきましょう。
              </p>
            ) : <p className="text-sm mt-2 yt-muted">渡航する島がありません。</p>}
            <ul className="text-sm mt-3 space-y-1 yt-muted">
              <li className="flex gap-2"><Check size={16} className="shrink-0 mt-1 yt-sea" />欠航時のキャンセル料の有無</li>
              <li className="flex gap-2"><Check size={16} className="shrink-0 mt-1 yt-sea" />翌日の空室と延泊料金</li>
              <li className="flex gap-2"><Check size={16} className="shrink-0 mt-1 yt-sea" />港までの送迎の有無</li>
            </ul>
          </div>
          <div className="yt-card p-5">
            <h3 className="yt-display font-bold text-lg flex items-center gap-2"><Ticket size={20} className="yt-ai" />予約をまとめる</h3>
            <p className="text-sm mt-2 yt-muted">この旅程に宿・レンタカー・ツアーを登録すると、欠航しそうな日に影響する予約と、その取り消し方をまとめて確認できます。</p>
            <Button variant="outline" className="mt-3 w-full" onClick={() => go("bookings")}>予約管理へ</Button>
          </div>
          <p className="text-xs yt-muted flex gap-2"><Info size={14} className="shrink-0 mt-0.5" />予測は参考値です。当日の運航は八重山観光フェリー・安栄観光の発表を確認してください。</p>
        </aside>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* ページ：予約管理                                                     */
/* ------------------------------------------------------------------ */

const TYPE_ICON = { flight: Plane, car: Car, ferry: Ship, stay: BedDouble, tour: Anchor };
const TYPE_LABEL = { flight: "航空券", car: "レンタカー", ferry: "乗船券", stay: "宿泊", tour: "ツアー" };

function BookingsPage({ forecast, go, isPlus }) {
  const bookings = useMemo(() => api.getBookings(), []);
  const [open, setOpen] = useState(null);

  if (!isPlus) {
    return (
      <div className="px-4 py-12">
        <LockPanel go={go} title="予約の一括管理はプラスの機能です" body="欠航しそうな日に関わる宿・レンタカー・ツアーと、そのキャンセル方法をまとめて確認できます。" />
      </div>
    );
  }

  const withRisk = bookings.map((b) => ({ ...b, risk: b.route ? forecast[b.day].risks[b.route] : null, date: forecast[b.day].date }));
  const affected = withRisk.filter((b) => b.risk != null && b.risk >= 50);

  const List = ({ items }) => (
    <ul className="space-y-3">
      {items.map((b) => {
        const Icon = TYPE_ICON[b.type];
        const isOpen = open === b.id;
        return (
          <li key={b.id} className="yt-card">
            <button className="w-full text-left p-4 flex items-start gap-3" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : b.id)}>
              <span className="w-10 h-10 rounded-lg yt-panel flex items-center justify-center shrink-0 yt-ai"><Icon size={18} /></span>
              <span className="flex-1 min-w-0">
                <span className="text-xs yt-muted yt-num">{fmtLong(b.date)}　{TYPE_LABEL[b.type]}</span>
                <span className="block font-bold">{b.name}</span>
                <span className="flex flex-wrap gap-2 mt-1">
                  <Badge variant={b.status === "確定" ? "secondary" : "outline"}>{b.status}</Badge>
                  {b.risk != null && <RiskPill p={b.risk} />}
                </span>
              </span>
              <ChevronDown size={18} className="shrink-0 mt-2 yt-muted" style={{ transform: isOpen ? "rotate(180deg)" : "none", transition: "transform .2s" }} />
            </button>
            {isOpen && (
              <div className="px-4 pb-4 ml-0 sm:ml-[52px] text-sm">
                <p className="font-bold">欠航したとき</p>
                <p className="yt-muted mt-1">{b.policy}</p>
                <ol className="mt-3 space-y-2">
                  {b.steps.map((s, i) => (
                    <li key={i} className="flex gap-2"><span className="w-5 h-5 rounded-full yt-bg-ai text-xs flex items-center justify-center shrink-0 mt-0.5 yt-num">{i + 1}</span>{s}</li>
                  ))}
                </ol>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <h1 className="yt-display text-2xl md:text-3xl font-bold yt-ai">予約管理</h1>
      <p className="yt-muted text-sm mt-1">鳩間島と竹富島 4泊5日</p>

      {affected.length > 0 && (
        <div className="mt-5 rounded-xl p-4 flex gap-3" style={{ background: "#F8E1E4", color: "#6E1C29" }} role="status">
          <AlertTriangle className="shrink-0" />
          <div>
            <p className="font-bold">欠航リスクが高い日に関わる予約が{affected.length}件あります</p>
            <p className="text-sm mt-1">各予約を開くと、欠航したときの取り消し・振り替えの手順を確認できます。</p>
          </div>
        </div>
      )}

      <Tabs defaultValue="all" className="mt-6">
        <TabsList>
          <TabsTrigger value="all">すべて（{withRisk.length}）</TabsTrigger>
          <TabsTrigger value="affected">影響あり（{affected.length}）</TabsTrigger>
        </TabsList>
        <TabsContent value="all" className="mt-4"><List items={withRisk} /></TabsContent>
        <TabsContent value="affected" className="mt-4">
          {affected.length ? <List items={affected} /> : <p className="yt-muted text-sm">いま欠航リスクが高い日に関わる予約はありません。</p>}
        </TabsContent>
      </Tabs>

      <Button variant="outline" className="mt-6 w-full">予約を追加する</Button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* ページ：事業者向け                                                   */
/* ------------------------------------------------------------------ */

function BusinessPage({ forecast, notify }) {
  const [guests, setGuests] = useState(() => api.getGuests());
  const [picked, setPicked] = useState([]);
  const [composing, setComposing] = useState(false);
  const rows = guests.map((g) => ({ ...g, date: forecast[g.day].date, risk: forecast[g.day].risks[g.route] }));
  const highRows = rows.filter((g) => g.risk >= 50);
  const [message, setMessage] = useState(
    "このたびはご予約ありがとうございます。\nご到着予定日の石垣〜鳩間航路は、風と波の予報から欠航の可能性が高くなっています。\n欠航した場合は、翌日以降への振り替えまたは無料でのキャンセルを承ります。ご希望をご返信ください。\n\n民宿 はとま荘（サンプル）"
  );

  const togglePick = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const send = () => {
    setGuests((gs) => gs.map((g) => (picked.includes(g.id) ? { ...g, status: "連絡済み" } : g)));
    notify(`${picked.length}件に連絡しました`);
    setPicked([]);
    setComposing(false);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="yt-display text-2xl md:text-3xl font-bold yt-ai">民宿 はとま荘（サンプル）</h1>
        <Badge variant="secondary">事業者プラン</Badge>
      </div>
      <p className="yt-muted text-sm mt-1">鳩間航路の欠航リスクと、到着予定のお客様</p>

      <div className="grid grid-cols-3 gap-3 mt-6">
        {[
          { label: "7日以内の到着", v: rows.filter((g) => g.day <= 7).length },
          { label: "欠航リスクが高い到着", v: highRows.length, color: "var(--high)" },
          { label: "未連絡", v: rows.filter((g) => g.status === "未連絡").length },
        ].map((s) => (
          <div key={s.label} className="yt-card p-4">
            <div className="text-xs yt-muted">{s.label}</div>
            <div className="yt-display text-3xl font-black yt-num" style={{ color: s.color }}>{s.v}<span className="text-base ml-1">件</span></div>
          </div>
        ))}
      </div>

      <div className="yt-card mt-6">
        <div className="p-4 border-b yt-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-bold">到着予定のお客様</h2>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setPicked(highRows.filter((g) => g.status === "未連絡").map((g) => g.id))}>リスクが高い未連絡を選ぶ</Button>
            <Button size="sm" className="yt-btn-primary" disabled={picked.length === 0} onClick={() => setComposing(true)}>
              <Send size={14} className="mr-1" />連絡文を作成（{picked.length}）
            </Button>
          </div>
        </div>
        <ul>
          {rows.map((g) => (
            <li key={g.id} className="p-4 border-b yt-border last:border-0 flex items-center gap-3">
              <input type="checkbox" className="w-5 h-5 shrink-0" style={{ accentColor: "var(--ai)" }} checked={picked.includes(g.id)} onChange={() => togglePick(g.id)} aria-label={`${g.name}様を選択`} />
              <div className="flex-1 min-w-0 grid sm:grid-cols-4 gap-x-4 gap-y-1 items-center">
                <div>
                  <div className="font-bold">{g.name} 様</div>
                  <div className="text-xs yt-muted">{g.people}名　{g.nights}泊　連絡先：{g.contact}</div>
                </div>
                <div className="text-sm yt-num">{fmtLong(g.date)} 着</div>
                <div><RiskPill p={g.risk} /></div>
                <div>
                  <Badge variant={g.status === "連絡済み" ? "secondary" : "outline"}>{g.status}</Badge>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>

      {composing && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" style={{ background: "rgba(22,35,58,.45)" }} role="dialog" aria-modal="true" aria-labelledby="compose-title">
          <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl p-5">
            <h3 id="compose-title" className="yt-display font-bold text-lg">{picked.length}件のお客様へ連絡</h3>
            <p className="text-xs yt-muted mt-1">登録された連絡先（メール・LINE）に送ります。電話の方には送信後に一覧で通知します。</p>
            <textarea className="w-full mt-3 border rounded-lg p-3 text-sm h-48 yt-border" value={message} onChange={(e) => setMessage(e.target.value)} aria-label="連絡文" />
            <div className="flex gap-2 justify-end mt-3">
              <Button variant="ghost" onClick={() => setComposing(false)}>閉じる</Button>
              <Button className="yt-btn-primary" onClick={send}><Send size={14} className="mr-1" />送信する</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* ページ：料金・アカウント・ログイン                                    */
/* ------------------------------------------------------------------ */

function PricingPage({ go }) {
  const plans = [
    { name: "無料", price: "0円", for: "まず欠航の傾向を知りたい方", items: ["主要7航路の欠航リスク（3日先まで）", "航路ごとの月別欠航率"], cta: "このまま使う", action: () => go("forecast") },
    { name: "プラス", price: "月480円（仮）", for: "離島巡りが趣味の方・初めて離島へ行く方", items: ["14日先までの欠航リスク", "欠航を踏まえた旅程の提案", "宿・レンタカー・ツアーの一括管理", "欠航時のキャンセル・振り替え手順", "リスクが上がったときの通知"], cta: "プラスにする", action: () => go("login"), strong: true },
    { name: "事業者", price: "月4,980円（仮）", for: "離島の宿・ツアー事業者", items: ["到着予定客ごとの欠航リスク", "欠航が見込まれるお客様への一括連絡", "連絡状況の管理"], cta: "問い合わせる", action: () => go("business") },
  ];
  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <h1 className="yt-display text-2xl md:text-3xl font-bold yt-ai">料金</h1>
      <div className="grid md:grid-cols-3 gap-5 mt-6">
        {plans.map((p) => (
          <div key={p.name} className="yt-card p-6 flex flex-col" style={p.strong ? { borderColor: "var(--ai)", borderWidth: 2 } : undefined}>
            <h2 className="yt-display text-xl font-bold">{p.name}</h2>
            <p className="text-sm yt-muted">{p.for}</p>
            <p className="yt-display text-2xl font-black mt-3 yt-num">{p.price}</p>
            <ul className="mt-4 space-y-2 text-sm flex-1">
              {p.items.map((i) => <li key={i} className="flex gap-2"><Check size={16} className="shrink-0 mt-1 yt-sea" />{i}</li>)}
            </ul>
            <Button className={`mt-6 ${p.strong ? "yt-btn-primary" : ""}`} variant={p.strong ? "default" : "outline"} onClick={p.action}>{p.cta}</Button>
          </div>
        ))}
      </div>
    </div>
  );
}

function AccountPage({ user, setUser, go }) {
  if (!user) return <LoginPage setUser={setUser} go={go} />;
  return (
    <div className="max-w-xl mx-auto px-4 py-8">
      <h1 className="yt-display text-2xl md:text-3xl font-bold yt-ai">アカウント</h1>
      <div className="yt-card p-5 mt-6 space-y-5">
        <div>
          <div className="text-xs yt-muted">メールアドレス</div>
          <div className="font-bold">{user.email}</div>
        </div>
        <div className="flex items-start justify-between gap-4 yt-panel p-4">
          <div>
            <Label htmlFor="plus" className="font-bold">プラス会員として表示（デモ用）</Label>
            <p className="text-xs yt-muted mt-1">無料プランとの画面の違いを確認できます。Supabase 接続後は profiles.plan を参照します。</p>
          </div>
          <Switch id="plus" checked={user.plan === "plus"} onCheckedChange={(v) => setUser({ ...user, plan: v ? "plus" : "free" })} />
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <Button variant="outline" onClick={() => go("business")}><Store size={16} className="mr-2" />事業者向け画面</Button>
          <Button variant="ghost" onClick={() => setUser(null)}>ログアウト</Button>
        </div>
      </div>
    </div>
  );
}

function LoginPage({ setUser, go }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  // TODO: supabase.auth.signInWithOtp({ email }) / supabase.auth.signInWithOAuth({ provider: 'google' })
  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <div className="yt-card p-6">
        <h1 className="yt-display text-2xl font-bold yt-ai">ログイン</h1>
        <p className="text-sm yt-muted mt-1">メールに届くリンクからログインします。パスワードは不要です。</p>
        {sent ? (
          <div className="mt-6 yt-panel p-4 text-sm">
            <p className="font-bold">{email} にログイン用のリンクを送りました</p>
            <p className="yt-muted mt-1">届かない場合は迷惑メールフォルダを確認してください。</p>
            <Button className="yt-btn-primary mt-4 w-full" onClick={() => { setUser({ email, plan: "free" }); go("home"); }}>（デモ）リンクを開いたことにする</Button>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            <div>
              <Label htmlFor="email">メールアドレス</Label>
              <Input id="email" type="email" className="mt-2" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <Button className="yt-btn-primary w-full" disabled={!email.includes("@")} onClick={() => setSent(true)}>
              <LogIn size={16} className="mr-2" />ログインリンクを送る
            </Button>
            <Button variant="outline" className="w-full" onClick={() => { setUser({ email: "google-user@example.com", plan: "free" }); go("home"); }}>Googleでログイン</Button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* レイアウト                                                          */
/* ------------------------------------------------------------------ */

const NAV = [
  { key: "home", label: "ホーム", icon: Home, mobile: true },
  { key: "forecast", label: "航路予報", icon: Waves, mobile: true },
  { key: "plan", label: "旅程", icon: CalendarDays, mobile: true, desktopLabel: "旅程をつくる" },
  { key: "bookings", label: "予約", icon: Ticket, mobile: true, desktopLabel: "予約管理" },
  { key: "business", label: "事業者の方へ", icon: Store },
  { key: "pricing", label: "料金", icon: Ticket },
];

function Header({ page, go, user }) {
  const active = page === "planResult" ? "plan" : page;
  return (
    <header className="sticky top-0 z-40 bg-white">
      <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
        <button onClick={() => go("home")} className="flex items-center gap-2 rounded" aria-label="八重山トラベラー ホーム">
          <Logo />
          <span className="yt-display font-bold text-lg yt-ai">八重山トラベラー</span>
        </button>
        <nav className="hidden md:flex items-center gap-1" aria-label="メイン">
          {NAV.filter((n) => n.key !== "home").map((n) => (
            <button
              key={n.key}
              onClick={() => go(n.key)}
              aria-current={active === n.key ? "page" : undefined}
              className={`px-3 py-2 rounded-lg text-sm ${active === n.key ? "font-bold yt-ai" : "yt-muted"}`}
              style={active === n.key ? { background: "var(--shallow)" } : undefined}
            >
              {n.desktopLabel ?? n.label}
            </button>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {user?.plan === "plus" && <Badge className="yt-btn-primary hidden sm:inline-flex">プラス</Badge>}
          <Button variant={user ? "ghost" : "outline"} size="sm" onClick={() => go(user ? "account" : "login")}>
            {user ? <><User size={16} className="mr-1" /><span className="hidden sm:inline">アカウント</span></> : "ログイン"}
          </Button>
        </div>
      </div>
      <MinsaStripe />
    </header>
  );
}

function BottomNav({ page, go, user }) {
  const active = page === "planResult" ? "plan" : page === "login" ? "account" : page;
  const items = [...NAV.filter((n) => n.mobile), { key: "account", label: user ? "アカウント" : "ログイン", icon: User }];
  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t yt-border" aria-label="メイン">
      <ul className="grid grid-cols-5">
        {items.map((n) => {
          const Icon = n.icon;
          const on = active === n.key;
          return (
            <li key={n.key}>
              <button onClick={() => go(n.key)} aria-current={on ? "page" : undefined} className="w-full py-2 flex flex-col items-center gap-0.5 text-[11px]" style={{ color: on ? "var(--ai)" : "var(--muted)", fontWeight: on ? 700 : 400 }}>
                <Icon size={20} />{n.label}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Footer({ go }) {
  return (
    <footer className="border-t yt-border bg-white mt-8">
      <div className="max-w-6xl mx-auto px-4 py-8 text-sm grid sm:grid-cols-2 gap-4">
        <div>
          <div className="flex items-center gap-2"><Logo /><span className="yt-display font-bold yt-ai">八重山トラベラー</span></div>
          <p className="text-xs yt-muted mt-3 max-w-sm">欠航リスクは参考値です。運航の可否は八重山観光フェリー・安栄観光など各船会社の発表を確認してください。</p>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2 sm:justify-end content-start yt-muted">
          <button onClick={() => go("pricing")}>料金</button>
          <button onClick={() => go("business")}>事業者の方へ</button>
          <button>利用規約</button>
          <button>プライバシーポリシー</button>
        </div>
      </div>
    </footer>
  );
}

/* ------------------------------------------------------------------ */
/* アプリ本体（Bolt 移行時は React Router のルートに置き換え）            */
/* ------------------------------------------------------------------ */

function DataNotice({ live }) {
  if (live.status === "live") {
    const t = live.updatedAt ? new Date(live.updatedAt) : null;
    return t ? (
      <p className="max-w-6xl mx-auto px-4 pt-3 text-xs yt-muted">
        予測の更新：{t.getMonth() + 1}月{t.getDate()}日 {String(t.getHours()).padStart(2, "0")}:{String(t.getMinutes()).padStart(2, "0")}　予測は参考値です。運航は各船会社の発表を確認してください。
      </p>
    ) : null;
  }
  const text = live.status === "loading"
    ? "最新の予測を読み込んでいます…"
    : "最新の予測を読み込めなかったため、サンプルデータを表示しています。";
  return (
    <div role="status" className="max-w-6xl mx-auto px-4 pt-3">
      <p className="text-xs rounded-lg px-3 py-2" style={{ background: "var(--shallow)", color: "var(--ai)" }}>{text}</p>
    </div>
  );
}

export default function App() {
  const demoForecast = useMemo(() => api.getForecast(14), []);
  const [live, setLive] = useState({ status: "loading", data: null, updatedAt: null });

  useEffect(() => {
    let alive = true;
    getLiveForecast()
      .then((data) => {
        if (!alive) return;
        setLive(data.length ? { status: "live", data, updatedAt: data[0].updatedAt } : { status: "empty", data: null });
      })
      .catch((e) => {
        console.warn("予測の読み込みに失敗:", e);
        if (alive) setLive({ status: "error", data: null });
      });
    return () => { alive = false; };
  }, []);

  // 航路予報は本物の予測、旅程・予約・事業者の画面はサンプルデータで表示する
  const forecast = live.status === "live" ? live.data : demoForecast;

  const [page, setPage] = useState("home");
  const [params, setParams] = useState({});
  const [user, setUser] = useState({ email: "demo@example.com", plan: "plus" });
  const [planInput, setPlanInput] = useState(null);
  const [toast, setToast] = useState(null);

  const go = (p, data = {}) => {
    setPage(p);
    setParams(data);
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  };
  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };
  const isPlus = user?.plan === "plus";
  const isDemoPage = ["plan", "planResult", "bookings", "business"].includes(page);

  let content;
  switch (page) {
    case "forecast": content = <ForecastPage key={params.route} forecast={forecast} go={go} isPlus={isPlus} initialRoute={params.route} />; break;
    case "plan": content = <PlanFormPage forecast={demoForecast} go={go} isPlus={isPlus} preset={params} onSubmit={(input) => { setPlanInput(input); go("planResult"); }} />; break;
    case "planResult": content = planInput ? <PlanResultPage forecast={demoForecast} input={planInput} go={go} notify={notify} /> : null; break;
    case "bookings": content = <BookingsPage forecast={demoForecast} go={go} isPlus={isPlus} />; break;
    case "business": content = <BusinessPage forecast={demoForecast} notify={notify} />; break;
    case "pricing": content = <PricingPage go={go} />; break;
    case "account": content = <AccountPage user={user} setUser={setUser} go={go} />; break;
    case "login": content = <LoginPage setUser={setUser} go={go} />; break;
    default: content = <HomePage forecast={forecast} go={go} />;
  }

  return (
    <div className="yt min-h-screen flex flex-col">
      <style>{STYLES}</style>
      <Header page={page} go={go} user={user} />
      <main className="flex-1 pb-20 md:pb-0">
        {isDemoPage ? (
          <div className="max-w-6xl mx-auto px-4 pt-3">
            <p className="text-xs rounded-lg px-3 py-2" style={{ background: "var(--shallow)", color: "var(--ai)" }}>
              この画面は開発中の機能です。表示している旅程・予約・欠航リスクはサンプルデータです。
            </p>
          </div>
        ) : (
          <DataNotice live={live} />
        )}
        {content}
      </main>
      <div className="pb-16 md:pb-0"><Footer go={go} /></div>
      <BottomNav page={page} go={go} user={user} />
      {toast && (
        <div role="status" className="fixed z-50 left-1/2 -translate-x-1/2 bottom-24 md:bottom-8 yt-bg-ai px-4 py-2 rounded-full text-sm shadow-lg flex items-center gap-2">
          <Check size={16} />{toast}
        </div>
      )}
    </div>
  );
}
