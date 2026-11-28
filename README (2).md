# 八重山トラベラー 公開手順

## 全体の仕組み

```
毎朝5:30  GitHub Actions
            ├─ Open-Meteo から9日分の波の予報を取得
            ├─ LightGBM（model_daily.txt）で航路ごとの欠航確率を計算
            └─ Supabase の route_forecasts テーブルに保存
                         │
利用者  ──  Vercel（React の画面） ──  Supabase から予測を読むだけ
```

Vercel では機械学習を動かしません。重い計算は1日1回 GitHub Actions が行い、
Vercel の画面は Supabase に保存された結果を表示するだけです。

## フォルダ構成

```
yaeyama-traveler/
├─ .github/workflows/daily-forecast.yml   毎朝の予測ジョブ
├─ ml/
│   ├─ predict_to_supabase.py            予測して Supabase に保存
│   ├─ requirements.txt
│   ├─ model_daily.txt                   ← Colab からダウンロードして置く
│   └─ route_points.csv                  ← Colab で作って置く
├─ supabase/schema.sql                   テーブルと閲覧ルール
└─ web/                                  画面（Vite + React）。Vercel にはここを公開
    └─ src/lib/ supabase.js, forecast.js
```

## 手順

### 1. Colab から2つのファイルを持ってくる

model_daily.txt はそのままダウンロード。route_points.csv は Colab で次を実行して作る。

```python
import pandas as pd
w = pd.read_csv("waves_hourly.csv", encoding="utf-8-sig", usecols=["route_id", "lat", "lon"])
w.drop_duplicates("route_id").to_csv("route_points.csv", index=False)
```

どちらも `ml/` に置く。

### 2. Supabase を準備する

1. Supabase でプロジェクトを作る
2. SQL Editor に `supabase/schema.sql` を貼り付けて実行
3. Project Settings → API から次の3つを控える
   - Project URL
   - anon キー（画面用。公開してよい）
   - service_role キー（予測の書き込み用。絶対に公開しない）

### 3. GitHub に置いて、毎朝の予測を動かす

1. このフォルダを GitHub のリポジトリにする
2. Settings → Secrets and variables → Actions に登録
   - `SUPABASE_URL` … Project URL
   - `SUPABASE_SERVICE_ROLE_KEY` … service_role キー
3. Actions タブ → daily-forecast → Run workflow で手動実行
4. Supabase の Table Editor で route_forecasts に行が入っていれば成功

以降は毎朝5:30（日本時間）に自動で実行されます。

### 4. 画面を Supabase につなぐ

1. UIプロトタイプ（yaeyama-traveler.jsx）を Bolt などで Vite + React のプロジェクトにして `web/` に置く
2. `npm install @supabase/supabase-js`
3. `web/src/lib/` の2ファイルを追加
4. 画面側の `api.getForecast()`（モック）を `getForecast()`（forecast.js）に置き換える。
   非同期になるので useEffect で読み込み、読み込み中の表示を入れる
5. 波・風の表示（wind, dir）はモックにしかないので、waveNorth / waveSouth の表示に変える

### 5. Vercel で公開する

1. Vercel で GitHub リポジトリを Import
2. Root Directory を `web`、Framework Preset を Vite にする
3. Environment Variables に登録
   - `VITE_SUPABASE_URL` … Project URL
   - `VITE_SUPABASE_ANON_KEY` … anon キー
4. Deploy

## 動作確認（Supabase に書き込まずに試す）

```
cd ml
pip install -r requirements.txt
DRY_RUN=1 python predict_to_supabase.py
```

## 公開前に必ず確認すること

- **確率の補正**: 学習時の scale_pos_weight により確率が高めに出る。%表示する前に、
  予測の平均と実際の欠航率のずれを確認し、必要なら補正を外して学習し直す
- **Open-Meteo の利用条件**: 無料で使えるのは非商用のみ。有料プランを出す段階では契約が必要
- **安栄観光のデータ利用**: 商用で使う前に、運航データの利用について先方の了承を得る
- **注意書き**: 「予測は参考値。運航の可否は各船会社の発表を確認してください」を画面に表示する
- **GitHub Actions の定期実行**: 混雑時は数分〜数十分遅れることがある。また公開リポジトリは
  60日間更新がないと定期実行が自動停止するので、止まっていたら Actions タブで再開する
- **モデルの更新**: 運航データが増えたら Colab で学習し直し、model_daily.txt を差し替えて
  MODEL_VERSION を変える
