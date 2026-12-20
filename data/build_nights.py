# 서울시 실시간 도시데이터(OA-21285) 기록에서 성수카페거리의 저녁만 뽑아 js/nights.js를 만든다.
#
# 쓰는 법:  python -I -X utf8 build_nights.py <기록 폴더> <js/nights.js 경로>
#   기록 폴더 = YYYYMMDD 폴더마다 citydata_*.jsonl.gz 파일이 있는 폴더
#   (한 줄이 장소 하나의 응답이고 code, fetch_ts, data를 담는다)
#
# 계산 규칙
#  - 인구: PPLTN_TIME마다 값 하나. 범위(최소~최대)의 가운데 값을 쓴다. 대체값(REPLACE_YN=Y)은 뺀다.
#  - 결제: CMRCL_TIME(10분 구간)마다 값 하나. 음식·음료 업종의 신한카드 내국인 결제 건수만 더한다.
#  - 시각 자체가 없으면 평균에서 뺀다. 기록이 있는 시각의 비공개 업종에만 3건씩 더한 예도 계산한다.
#  - 17~21시와 21~24시에 각각 남아 있는 10분당 평균을 시간당으로 환산한다. 3건은 상한이 아니다.
#  - 인구 80칸 이상, 저녁 결제 24칸 전부, 밤 결제 1칸 이상, 저녁 인구·결제 양수인 날짜.
import datetime as dt
import glob
import gzip
import json
import os
import sys

CODE = "POI068"
DOW = "월화수목금토일"
LEVELS = ["여유", "보통", "약간 붐빔", "붐빔"]
HIDDEN_MAX = 3


def rows(root):
    for path in sorted(glob.glob(os.path.join(root, "*", "*.jsonl.gz"))):
        with gzip.open(path, "rt", encoding="utf-8") as f:
            for line in f:
                if f'"{CODE}"' not in line[:80]:
                    continue
                row = json.loads(line)
                if row.get("code") == CODE:
                    yield row
                    break


def main(root, out):
    pop, pay, sky, fetches, food = {}, {}, {}, [], set()
    for row in rows(root):
        data = row.get("data") or {}
        fetched = dt.datetime.fromisoformat(row["fetch_ts"])
        people = (data.get("LIVE_PPLTN_STTS") or [{}])[0]
        if not people.get("PPLTN_TIME"):
            continue
        fetches.append(fetched)
        if people.get("REPLACE_YN") != "Y":
            t = dt.datetime.strptime(people["PPLTN_TIME"], "%Y-%m-%d %H:%M")
            pop[t] = (int(people["AREA_PPLTN_MIN"]), int(people["AREA_PPLTN_MAX"]), people.get("AREA_CONGEST_LVL"))
        shops = data.get("LIVE_CMRCL_STTS") or {}
        if shops.get("CMRCL_TIME"):
            t = dt.datetime.strptime(shops["CMRCL_TIME"], "%Y%m%d %H%M")
            shown = {}
            for c in shops.get("CMRCL_RSB") or []:
                if c["RSB_LRG_CTGR"] == "음식·음료":
                    shown[c["RSB_MID_CTGR"]] = int(c["RSB_SH_PAYMENT_CNT"])
            food |= set(shown)
            pay[t] = shown
        weather = (data.get("WEATHER_STTS") or [{}])[0]
        if weather.get("TEMP"):
            sky[fetched] = (float(weather["TEMP"]), weather.get("PRECPT_TYPE"))

    if not fetches:
        sys.exit("기록이 없다: " + root)
    smallest = min(v for w in pay.values() for v in w.values())
    if smallest < HIDDEN_MAX + 1:
        sys.exit(f"공개된 가장 작은 값이 {smallest}건이다. HIDDEN_MAX를 다시 정해야 한다.")

    gaps = [[a.strftime("%Y-%m-%d %H:%M"), b.strftime("%Y-%m-%d %H:%M"), round((b - a).total_seconds() / 3600, 1)]
            for a, b in zip(fetches, fetches[1:]) if (b - a) > dt.timedelta(minutes=60)]

    nights, skipped = [], []
    for day in sorted({t.date() for t in pop}):
        start = dt.datetime.combine(day, dt.time(17, 0))
        end = start + dt.timedelta(hours=7)
        minute = lambda t: int((t - start).total_seconds() // 60)
        people = [[minute(t), v[0], v[1]] for t, v in sorted(pop.items()) if start <= t < end]
        windows = []
        for i in range(42):
            t = start + dt.timedelta(minutes=10 * i)
            shown = pay.get(t)
            windows.append([10 * i, None if shown is None else sum(shown.values()),
                             0 if shown is None else len(food) - len(shown)])
        observed = [w for w in windows[24:] if w[1] is not None]
        if len(people) < 80 or any(w[1] is None for w in windows[:24]) or not observed:
            if people:
                skipped.append(str(day))
            continue
        mid = lambda part: sum((lo + hi) / 2 for _, lo, hi in part) / len(part)
        pop_eve, pop_night = mid([p for p in people if p[0] < 240]), mid([p for p in people if p[0] >= 240])
        eve = sum(w[1] for w in windows[:24]) / 4
        if not eve or not pop_eve:
            skipped.append(str(day))
            continue
        night = sum(w[1] for w in observed) * 6 / len(observed)
        night_max = sum(w[1] + HIDDEN_MAX * w[2] for w in observed) * 6 / len(observed)
        evening_sky = [v for t, v in sky.items() if start <= t < end]
        levels = [v[2] for t, v in pop.items() if start <= t < end and v[2] in LEVELS]
        nights.append({
            "date": str(day), "dow": DOW[day.weekday()],
            "rain": any(p not in (None, "", "없음") for _, p in evening_sky),
            "temp": [round(min(v[0] for v in evening_sky)), round(max(v[0] for v in evening_sky))],
            "crowd": max(levels, key=LEVELS.index),
            "pop": people, "pay": windows,
            "popEve": round(pop_eve), "popNight": round(pop_night), "popRatio": round(100 * pop_night / pop_eve),
            "payEve": round(eve), "payNight": round(night), "payRatio": round(100 * night / eve),
            "payRatioMax": round(100 * night_max / eve),
        })

    if not nights:
        sys.exit("조건에 맞는 저녁이 없다")
    span = lambda key: [min(n[key] for n in nights), max(n[key] for n in nights)]
    result = {
        "place": "성수카페거리", "code": CODE,
        "from": fetches[0].strftime("%Y-%m-%d %H:%M"), "to": fetches[-1].strftime("%Y-%m-%d %H:%M"),
        "gaps": gaps, "food": sorted(food), "hiddenMax": HIDDEN_MAX,
        "range": {"popRatio": span("popRatio"), "payRatio": span("payRatio"), "payRatioMax": span("payRatioMax")},
        "nights": nights,
    }
    text = json.dumps(result, ensure_ascii=False, separators=(",", ":")).replace('{"date"', '\n{"date"')
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        f.write("// data/build_nights.py가 만든 파일이다. 손으로 고치지 않는다.\n")
        f.write("// 출처: 서울 열린데이터광장, 서울시 실시간 도시데이터(OA-21285)를 5~10분마다 받아 기록한 값\n")
        f.write("(function (A) {\n  A.nights = " + text + ";\n")
        f.write("  if (typeof module !== 'undefined') module.exports = A.nights;\n")
        f.write("})(globalThis.Alley = globalThis.Alley || {});\n")
    print("기간", result["from"], "~", result["to"], "| 업종", result["food"])
    print("끊긴 때", gaps)
    for n in nights:
        print(n["date"], n["dow"], "비" if n["rain"] else "-", n["temp"], n["crowd"],
              f"인구 {n['popEve']}→{n['popNight']} ({n['popRatio']}%)",
              f"결제/시간 {n['payEve']}→{n['payNight']} ({n['payRatio']}%, 3건씩 가정 {n['payRatioMax']}%)")
    print("뺀 날(기록이 모자람)", skipped, "| 범위", result["range"])


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main(sys.argv[1], sys.argv[2])
