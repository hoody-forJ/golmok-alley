# 점등 규칙을 다른 방법으로 다시 계산한다. js/engine.js를 옮겨 적은 것이 아니다.
# engine.js는 안 되는 가게를 차례로 빼고, 여기서는 '함께 열 수'를 큰 쪽부터 하나씩 가정해 맞는지 본다.
# 쓰는 법: node tools/check_rule.mjs
import json
import sys

MIN_OPEN = 5


def solve(shops, pledges):
    people = {s["id"]: set() for s in shops}
    for p in pledges:
        if p["shop"] in people:
            people[p["shop"]].add(p["visitor"])
    ready = [s for s in shops if len(people[s["id"]]) >= s["m"]]
    for size in range(len(ready), 0, -1):
        fits = [s["id"] for s in ready if s["k"] <= size - 1]
        if len(fits) == size:
            return {"lit": size >= MIN_OPEN, "stable": sorted(fits)}
    return {"lit": False, "stable": []}


if __name__ == "__main__":
    json.dump([solve(c["shops"], c["pledges"]) for c in json.load(sys.stdin)], sys.stdout)
