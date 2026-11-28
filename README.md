# 八重山トラベラー（画面）

Vite + React + Tailwind CSS + shadcn/ui。Vercel で公開する。

## ローカルで動かす

```
npm install
npm run dev
```

本物の予測を表示するには `.env.example` を `.env` にコピーして、Supabase の URL と anon キーを入れる。
未設定のときはサンプルデータで表示される。

## Vercel の設定

- Root Directory: `web`
- Framework Preset: Vite
- Environment Variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`

## 本物のデータを使っている画面

- ホーム、航路予報 … Supabase の route_forecasts（毎朝 GitHub Actions が更新）
- 旅程・予約管理・事業者 … まだサンプルデータ（画面上部にその旨を表示）
