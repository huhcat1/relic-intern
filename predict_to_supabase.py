"""
毎朝実行：Open-Meteo の波の予報 → LightGBM で欠航確率 → Supabase の route_forecasts に保存

GitHub Actions から実行する想定。必要な環境変数:
  SUPABASE_URL                 例: https://xxxx.supabase.co
  SUPABASE_SERVICE_ROLE_KEY    Supabase の service_role キー（絶対に公開しないこと）
同じフォルダに必要なファイル:
  model_daily.txt   Colab で学習・保存したモデル
  route_points.csv  航路ごとの地点（route_id, lat, lon）
"""

import os
import sys
import time
from datetime import datetime
from zoneinfo import ZoneInfo

import lightgbm as lgb
import numpy as np
import pandas as pd
import requests

FORECAST_DAYS = 9   # Open-Meteo で24時間そろって取れるのが9日分
PAST_DAYS = 3
MODEL_VERSION = "daily-v1"
URL = "https://marine-api.open-meteo.com/v1/marine"
VARS = [
    "wave_height", "wave_direction", "wave_period",
    "wind_wave_height", "swell_wave_height", "swell_wave_direction", "swell_wave_period",
]
NORTH, SOUTH = "hatoma", "hateruma"


# ---------------------------------------------------------------- 予報の取得

def fetch_forecast(points):
    frames = []
    for rid, lat, lon in points.itertuples(index=False):
        params = {
            "latitude": lat, "longitude": lon,
            "hourly": ",".join(VARS),
            "timezone": "Asia/Tokyo",
            "past_days": PAST_DAYS,
            "forecast_days": FORECAST_DAYS,
        }
        for attempt in range(3):
            try:
                data = requests.get(URL, params=params, timeout=30).json()
                break
            except Exception as e:
                print(f"{rid}: 通信エラー（{e}）再試行します")
                time.sleep(5 * (attempt + 1))
        else:
            continue
        if "hourly" not in data:
            print(f"{rid}: 予報を取得できませんでした → {data.get('reason', data)}")
            continue
        df = pd.DataFrame(data["hourly"])
        df.insert(0, "route_id", rid)
        frames.append(df)
        print(f"{rid}: 予報を取得")
        time.sleep(1)
    if not frames:
        sys.exit("どの航路の予報も取得できませんでした")
    hourly = pd.concat(frames, ignore_index=True)

    # 24時間そろっていない日（予報の最終日など）は除く
    hourly = hourly.dropna(subset=["wave_height"])
    hours = hourly.groupby(["route_id", hourly["time"].str[:10]])["wave_height"].transform("count")
    return hourly[hours >= 24]


# ---------------------------------------------------------------- 特徴量（学習時と同じ作り方）

def circular_mean(deg):
    rad = np.deg2rad(deg.dropna())
    if len(rad) == 0:
        return np.nan
    return np.rad2deg(np.arctan2(np.sin(rad).mean(), np.cos(rad).mean())) % 360


def daily_wave_features(w):
    w = w.copy()
    w["time"] = pd.to_datetime(w["time"])
    w["date"] = w["time"].dt.strftime("%Y-%m-%d")
    w["hour"] = w["time"].dt.hour
    morning = w[w["hour"].between(6, 9)]

    g = w.groupby(["route_id", "date"])
    m = morning.groupby(["route_id", "date"])
    d = pd.DataFrame({
        "wave_max": g["wave_height"].max(),
        "wave_mean": g["wave_height"].mean(),
        "wave_morning": m["wave_height"].mean(),
        "swell_max": g["swell_wave_height"].max(),
        "wind_wave_max": g["wind_wave_height"].max(),
        "period_mean": g["wave_period"].mean(),
        "wave_dir_morning": m["wave_direction"].apply(circular_mean),
    }).reset_index().sort_values(["route_id", "date"])

    rad = np.deg2rad(d["wave_dir_morning"])
    d["wave_dir_sin"], d["wave_dir_cos"] = np.sin(rad), np.cos(rad)
    d = d.drop(columns=["wave_dir_morning"])
    d["wave_max_prev"] = d.groupby("route_id")["wave_max"].shift(1)
    d["wave_max_3d"] = d.groupby("route_id")["wave_max"].transform(lambda s: s.rolling(3, min_periods=1).max())
    return d


def add_area_features(d):
    for name, rid in [("north", NORTH), ("south", SOUTH)]:
        a = d[d["route_id"] == rid][["date", "wave_max", "wave_morning", "wave_max_prev"]]
        a = a.rename(columns={c: f"{name}_{c}" for c in a.columns if c != "date"})
        d = d.merge(a, on="date", how="left")
    d["north_minus_south"] = d["north_wave_max"] - d["south_wave_max"]
    return d


def add_calendar(d):
    dt = pd.to_datetime(d["date"])
    d["month"] = dt.dt.month
    d["doy_sin"] = np.sin(2 * np.pi * dt.dt.dayofyear / 365.25)
    d["doy_cos"] = np.cos(2 * np.pi * dt.dt.dayofyear / 365.25)
    d["route_id"] = d["route_id"].astype("category")
    return d


# ---------------------------------------------------------------- 予測と保存

def level(p):
    return "high" if p >= 0.5 else "mid" if p >= 0.2 else "low"


def predict(model, hourly):
    d = add_calendar(add_area_features(daily_wave_features(hourly)))
    today = datetime.now(ZoneInfo("Asia/Tokyo")).strftime("%Y-%m-%d")
    d = d[d["date"] >= today].copy()
    d["risk"] = model.predict(d[model.feature_name()])
    return d


def to_rows(d):
    now = datetime.now(ZoneInfo("Asia/Tokyo")).isoformat()
    rows = []
    for r in d.itertuples():
        rows.append({
            "route_id": str(r.route_id),
            "date": r.date,
            "risk": round(float(r.risk), 4),
            "risk_level": level(r.risk),
            "wave_max": None if pd.isna(r.wave_max) else round(float(r.wave_max), 2),
            "north_wave_max": None if pd.isna(r.north_wave_max) else round(float(r.north_wave_max), 2),
            "south_wave_max": None if pd.isna(r.south_wave_max) else round(float(r.south_wave_max), 2),
            "model_version": MODEL_VERSION,
            "updated_at": now,
        })
    return rows


def upsert(rows):
    url = os.environ["SUPABASE_URL"].rstrip("/") + "/rest/v1/route_forecasts?on_conflict=route_id,date"
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates,return=minimal",  # 同じ航路・日付は上書き
    }
    res = requests.post(url, json=rows, headers=headers, timeout=30)
    if res.status_code >= 300:
        sys.exit(f"Supabase への保存に失敗しました: {res.status_code} {res.text}")
    print(f"Supabase に {len(rows)} 件保存しました")


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    model = lgb.Booster(model_file=os.path.join(here, "model_daily.txt"))
    points = pd.read_csv(os.path.join(here, "route_points.csv"))[["route_id", "lat", "lon"]]

    d = predict(model, fetch_forecast(points))
    table = d.pivot(index="route_id", columns="date", values="risk").mul(100).round()
    print(table.to_string())

    rows = to_rows(d)
    if os.environ.get("DRY_RUN") == "1":
        print("DRY_RUN のため保存しません")
    else:
        upsert(rows)


if __name__ == "__main__":
    main()
