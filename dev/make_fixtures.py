"""
產生 ?mock=1 用的假資料（dev/fixtures/*.json）。

不是手寫 JSON：把假的 Google、PTT 回應餵給「真的」後端（Flask 路由＋規劃邏輯），
存下它回給前端的 JSON。所以本機假資料模式看到的格式，跟正式後端一模一樣。
後端的輸出格式改了，重跑一次就好（在 meta repo 的結構下，用後端的 venv）：

    cd escape-day-web
    ..\\escape-day-backend\\.venv\\Scripts\\python dev\\make_fixtures.py

★ 這支會去找旁邊的 ../escape-day-backend，所以要在 meta repo（escape-day）裡跑。
★ 店名、評論、作者、PTT 標題全是編的，名字裡都有「示範」或「範例」，
  一看就知道不是真的資料（tests/fixtures.test.mjs 會檢查）。
"""

from __future__ import annotations

import json
import math
import sys
from datetime import datetime, timedelta
from pathlib import Path

WEB = Path(__file__).resolve().parents[1]
BACKEND = WEB.parent / "escape-day-backend"
OUT = WEB / "dev" / "fixtures"

sys.path.insert(0, str(BACKEND))
sys.path.insert(0, str(BACKEND / "tests"))

from fakes import FakeMaps, FakePtt, FakeStore, fake_verify  # noqa: E402
from maps_utils import places  # noqa: E402
from plan_utils.clock import TW, parse_rfc3339, rfc3339  # noqa: E402
from server import create_app  # noqa: E402
from settings import Settings  # noqa: E402
from source_utils import ptt  # noqa: E402

NOW = datetime(2026, 12, 8, 10, 0, tzinfo=TW)
EMAIL = "demo@example.com"

# ---------------------------------------------------------------- 地點

SPOTS = {
    "台北車站": (25.0478, 121.5170),
    "台南市中西區示範路1號": (22.9927, 120.2016),
    "台南市東區示範路2號": (22.9862, 120.2238),
    "台南市安平區示範路3號": (23.0008, 120.1612),
    "台南市北區示範路5號": (23.0050, 120.2080),
    "台南市中西區示範路9號": (22.9960, 120.1990),
    "台北市中正區示範路8號": (25.0440, 121.5140),
}
STATION_TAINAN = (22.9971, 120.2126)

STUDIOS = {
    "DemoPlace_StudioA": ("示範解謎工作室", "台南市中西區示範路1號", 4.8, 1520),
    "DemoPlace_StudioB": ("示範密室館", "台南市東區示範路2號", 4.6, 830),
    "DemoPlace_StudioC": ("範例實境解謎所", "台南市安平區示範路3號", 4.9, 412),
    "DemoPlace_StudioD": ("示範逃脫工坊", "台南市北區示範路6號", 4.4, 260),
    "DemoPlace_StudioE": ("範例謎題屋", "台南市南區示範路7號", 4.2, 95),
    "DemoPlace_TaipeiA": ("示範台北工作室", "台北市中正區示範路8號", 4.7, 2310),
}
PLACE_SPOTS = {
    "DemoPlace_StudioA": SPOTS["台南市中西區示範路1號"],
    "DemoPlace_StudioB": SPOTS["台南市東區示範路2號"],
    "DemoPlace_StudioC": SPOTS["台南市安平區示範路3號"],
    "DemoPlace_TaipeiA": SPOTS["台北市中正區示範路8號"],
}

DEMO_MAPS_URL = "https://www.google.com/maps/search/?api=1&query=%E7%A4%BA%E7%AF%84"


def ll(point):
    return {"latLng": {"latitude": point[0], "longitude": point[1]}}


def coords(waypoint: dict):
    if waypoint.get("placeId"):
        return PLACE_SPOTS[waypoint["placeId"]]
    return SPOTS[waypoint["address"]]


def haversine_km(a, b) -> float:
    phi1, phi2 = math.radians(a[0]), math.radians(b[0])
    dphi, dlng = phi2 - phi1, math.radians(b[1] - a[1])
    h = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlng / 2) ** 2
    return 2 * 6371.0 * math.asin(math.sqrt(h))


def encode_polyline(points) -> str:
    def encode(value: int) -> str:
        value = ~(value << 1) if value < 0 else value << 1
        out = ""
        while value >= 0x20:
            out += chr((0x20 | (value & 0x1F)) + 63)
            value >>= 5
        return out + chr(value + 63)

    text, prev_lat, prev_lng = "", 0, 0
    for lat, lng in points:
        ilat, ilng = round(lat * 1e5), round(lng * 1e5)
        text += encode(ilat - prev_lat) + encode(ilng - prev_lng)
        prev_lat, prev_lng = ilat, ilng
    return text


# 開車路線的 polyline → 兩端座標：沿路美食的請求只帶 polyline，用它找回是哪一段路。
POLYLINES: dict[str, tuple] = {}


def road_seconds(a, b, mode: str) -> int:
    km = haversine_km(a, b) * 1.3
    long_trip = km > 50
    speed = {"DRIVE": 85 if long_trip else 22, "TWO_WHEELER": 40 if long_trip else 28, "WALK": 4.5}[mode]
    return int(km / speed * 3600)


def road(origin: dict, destination: dict, mode: str) -> dict:
    a, b = coords(origin), coords(destination)
    seconds = road_seconds(a, b, mode)
    polyline = encode_polyline([a, b])
    POLYLINES[polyline] = (a, b)
    return {
        "duration": f"{seconds}s",
        "staticDuration": f"{max(seconds - 60, 0)}s",
        "distanceMeters": int(haversine_km(a, b) * 1300),
        "polyline": {"encodedPolyline": polyline},
        "legs": [{"startLocation": ll(a), "endLocation": ll(b)}],
    }


# ---------------------------------------------------------------- 大眾運輸

def walk_step(minutes: int) -> dict:
    return {"staticDuration": f"{minutes * 60}s"}


def ride_step(board: datetime, minutes: int, vehicle: str, *, short: str = "", name: str = "",
              from_stop: str, to_stop: str) -> dict:
    return {
        "staticDuration": f"{minutes * 60}s",
        "transitDetails": {
            "stopDetails": {
                "departureTime": rfc3339(board),
                "arrivalTime": rfc3339(board + timedelta(minutes=minutes)),
                "departureStop": {"name": from_stop},
                "arrivalStop": {"name": to_stop},
            },
            "transitLine": {"nameShort": short, "name": name, "vehicle": {"type": vehicle}},
        },
    }


def transit(origin: dict, destination: dict, steps: list[dict]) -> dict:
    a, b = coords(origin), coords(destination)
    total = sum(int(s["staticDuration"][:-1]) for s in steps)
    return {
        "duration": f"{total}s",
        "distanceMeters": int(haversine_km(a, b) * 1250),
        "polyline": {"encodedPolyline": encode_polyline([a, b])},
        "legs": [{"startLocation": ll(a), "endLocation": ll(b), "steps": steps}],
    }


def at(departure: datetime, hhmm: str) -> datetime:
    hour, minute = map(int, hhmm.split(":"))
    return departure.replace(hour=hour, minute=minute, second=0, microsecond=0)


def transit_routes(origin: dict, destination: dict, departure: datetime, allowed) -> list[dict]:
    a, b = coords(origin), coords(destination)
    far = haversine_km(a, b) > 50
    if allowed == ["SUBWAY", "LIGHT_RAIL"]:
        return []  # 台南沒有捷運；台北車站的捷運到不了台南
    if far:
        hsr = transit(origin, destination, [
            walk_step(4),
            ride_step(at(departure, "07:10"), 105, "HIGH_SPEED_TRAIN", name="台灣高鐵",
                      from_stop="台北", to_stop="台南"),
            walk_step(5),
            ride_step(at(departure, "09:05"), 22, "HEAVY_RAIL", short="區間車", from_stop="沙崙", to_stop="台南"),
            walk_step(10),
        ])
        tra = transit(origin, destination, [
            walk_step(4),
            ride_step(at(departure, "07:20"), 208, "HEAVY_RAIL", short="自強", from_stop="臺北", to_stop="臺南"),
            walk_step(10),
        ])
        bus = transit(origin, destination, [
            walk_step(6),
            ride_step(at(departure, "07:30"), 260, "INTERCITY_BUS", short="示範客運 9999",
                      from_stop="台北轉運站", to_stop="台南轉運站"),
            walk_step(8),
        ])
        if allowed == ["TRAIN"]:
            return [hsr, tra]
        if allowed == ["BUS"]:
            return [bus]
        return [hsr, tra, bus]

    if allowed == ["TRAIN"]:
        return []  # 市區兩間密室之間沒有火車可搭
    minutes = max(8, round(road_seconds(a, b, "DRIVE") / 60 * 1.1))
    board = departure + timedelta(minutes=10)
    bus = transit(origin, destination, [
        walk_step(5),
        ride_step(board, minutes, "BUS", short="示範 2", from_stop="示範站牌甲", to_stop="示範站牌乙"),
        walk_step(4),
    ])
    return [bus]


# ---------------------------------------------------------------- 美食、住宿

def hours_periods(open_hm: str, close_hm: str, days=range(7)) -> dict:
    oh, om = map(int, open_hm.split(":"))
    ch, cm = map(int, close_hm.split(":"))
    return {"periods": [{"open": {"day": d, "hour": oh, "minute": om},
                         "close": {"day": d, "hour": ch, "minute": cm}} for d in days]}


def food(pid: str, name: str, rating: float, count: int, point, hours=None, kind: str = "restaurant") -> dict:
    raw = {
        "id": pid, "displayName": {"text": name}, "formattedAddress": "（示範地址）",
        "location": {"latitude": point[0], "longitude": point[1]},
        "rating": rating, "userRatingCount": count, "googleMapsUri": DEMO_MAPS_URL,
        "businessStatus": "OPERATIONAL", "types": [kind, "food"], "primaryType": kind,
    }
    if hours is not None:
        raw["regularOpeningHours"] = hours
    return raw


FOOD_MENU = {
    "美食": [
        ("DemoFood_Beef", "示範牛肉湯（示範）", 4.6, 3200, 0.35, 1, hours_periods("05:00", "13:00")),
        ("DemoFood_Cafe", "示範咖啡館（示範）", 4.5, 860, 0.7, 2, hours_periods("09:00", "18:00")),
        ("DemoFood_Low", "示範普通餐廳（示範）", 4.1, 5000, 0.5, 1, None),
        ("DemoFood_Far", "範例遠方小館（示範）", 4.8, 2100, 0.6, 7, None),
    ],
    "小吃": [
        ("DemoFood_Noodle", "範例擔仔麵（示範）", 4.4, 1900, 0.45, 2, hours_periods("10:00", "21:00")),
        ("DemoFood_Tofu", "示範豆花舖（示範）", 4.7, 640, 0.8, 1, None),
        ("DemoFood_New", "示範新開小吃（示範）", 4.9, 120, 0.3, 1, None),
    ],
}


LEG_TAGS: dict[str, int] = {}


def along_route(body: dict) -> dict:
    polyline = body["searchAlongRouteParameters"]["polyline"]["encodedPolyline"]
    a, b = POLYLINES[polyline]
    leg = LEG_TAGS.setdefault(polyline, len(LEG_TAGS) + 1)
    direct = max(road_seconds(a, b, "DRIVE") - 60, 0)
    found, summaries = [], []
    for pid, name, rating, count, fraction, extra_min, hours in FOOD_MENU[body["textQuery"]]:
        point = (a[0] + (b[0] - a[0]) * fraction + 0.0008, a[1] + (b[1] - a[1]) * fraction)
        found.append(food(f"{pid}_Leg{leg}", name, rating, count, point, hours))
        to_place = int(direct * fraction) + extra_min * 30
        to_end = int(direct * (1 - fraction)) + extra_min * 30
        summaries.append({"legs": [{"duration": f"{to_place}s"}, {"duration": f"{to_end}s"}]})
    return {"places": found, "routingSummaries": summaries}


def nearby_food(body: dict) -> dict:
    center = body["locationBias"]["circle"]["center"]
    lat, lng = center["latitude"], center["longitude"]
    return {"places": [
        food("DemoFood_Rice", "示範碗粿（示範）", 4.6, 2400, (lat + 0.0012, lng + 0.0008), hours_periods("06:00", "14:00")),
        food("DemoFood_Tea", "範例冬瓜茶（示範）", 4.5, 1100, (lat - 0.0015, lng), None, kind="cafe"),
        food("DemoFood_Outside", "示範太遠的店（示範）", 4.8, 900, (lat + 0.02, lng), None),
    ]}


def lodging(body: dict) -> dict:
    center = body["locationBias"]["circle"]["center"]
    lat, lng = center["latitude"], center["longitude"]
    tag = "Station" if abs(lat - STATION_TAINAN[0]) < 0.001 else "Near"
    rows = [
        (f"DemoHotel_{tag}1", "示範旅店（示範）", 4.6, 1800, 0.004, 0.002, 6),
        (f"DemoHotel_{tag}2", "範例青年旅館（示範）", 4.7, 950, -0.006, 0.004, 11),
        (f"DemoHotel_{tag}3", "示範商務飯店（示範）", 4.3, 3400, 0.002, -0.008, 13),
        (f"DemoHotel_{tag}4", "示範評分偏低旅社（示範）", 3.8, 600, 0.001, 0.001, 2),
        (f"DemoHotel_{tag}5", "示範新開民宿（示範）", 4.9, 12, 0.003, 0.0, 5),
    ]
    found, summaries = [], []
    for pid, name, rating, count, dlat, dlng, walk_min in rows:
        found.append({
            "id": pid, "displayName": {"text": name}, "formattedAddress": "台南市（示範地址）",
            "location": {"latitude": lat + dlat, "longitude": lng + dlng}, "rating": rating,
            "userRatingCount": count, "googleMapsUri": DEMO_MAPS_URL, "websiteUri": "https://example.com/demo-hotel",
            "businessStatus": "OPERATIONAL",
        })
        summaries.append({"legs": [{"duration": f"{walk_min * 60}s", "distanceMeters": walk_min * 75}]})
    return {"places": found, "routingSummaries": summaries}


# ---------------------------------------------------------------- 工作室、評論

def studio_place(pid: str, status: str = "OPERATIONAL") -> dict:
    name, address, rating, count = STUDIOS[pid]
    point = PLACE_SPOTS.get(pid) or SPOTS.get(address) or (22.99, 120.21)
    return {
        "id": pid, "displayName": {"text": name}, "formattedAddress": address,
        "location": {"latitude": point[0], "longitude": point[1]}, "rating": rating, "userRatingCount": count,
        "googleMapsUri": DEMO_MAPS_URL, "websiteUri": "https://example.com/demo-studio", "businessStatus": status,
    }


def studio_search(body: dict) -> dict:
    if "台北" in body["textQuery"]:
        return {"places": [studio_place("DemoPlace_TaipeiA")]}
    closed = {**studio_place("DemoPlace_StudioE"), "id": "DemoPlace_Closed", "businessStatus": "CLOSED_PERMANENTLY",
              "displayName": {"text": "示範已歇業工作室"}}
    elsewhere = {**studio_place("DemoPlace_StudioD"), "id": "DemoPlace_Kaohsiung",
                 "displayName": {"text": "示範高雄工作室"}, "formattedAddress": "高雄市苓雅區示範路10號"}
    order = ("DemoPlace_StudioA", "DemoPlace_StudioC", "DemoPlace_StudioB", "DemoPlace_StudioD", "DemoPlace_StudioE")
    return {"places": [studio_place(pid) for pid in order] + [closed, elsewhere]}


REVIEWS = [
    ("示範玩家 1", 5, "3 週前",
     "（示範評論）《失落的鐘樓》的場景做得非常細緻，一進門就有被拉進故事裡的感覺。謎題的難度循序漸進，"
     "前半段比較重觀察，後半段需要大家分工合作。我們五個人剛好在時間內出來，關主的引導也很到位，"
     "不會直接給答案，而是用問題提示方向。適合有幾場經驗、想挑戰中高難度的隊伍。"),
    ("示範玩家 2", 4, "1 個月前",
     "（示範評論）整體體驗很好，燈光和音效營造的氣氛很到位。機關的觸發很順，沒有遇到卡住或壞掉的情況。"
     "扣一分是因為中段有一題比較需要靈感，我們卡了快十五分鐘。建議至少四人以上，分工會比較順。"),
    ("示範玩家 3", 5, "2 個月前",
     "（示範評論）這是我們今年玩過最喜歡的一場！劇情有起承轉合，遊戲結束後關主還很用心地帶大家回顧，"
     "把整個故事串起來。店家很乾淨、有置物櫃，等候區也很舒服。雖然難度標高手，但提示制度友善，"
     "不用擔心完全出不來。"),
    ("示範玩家 4", 4, "3 個月前",
     "（示範評論）最後一關的暗門藏在鐘擺後面，密碼是三個數字，結局反轉很精彩。這則故意寫了劇透字眼，"
     "用來示範「可能有雷」的模糊顯示。"),
    ("示範玩家 5", 3, "5 個月前", "（示範評論）還不錯。"),
]


def place_details(place_id: str) -> dict:
    raw = studio_place(place_id)
    weekdays = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"]
    open_days = [0, 2, 3, 4, 5, 6]  # 週一公休
    raw["regularOpeningHours"] = {
        **hours_periods("10:00", "22:00", open_days),
        "weekdayDescriptions": [f"{weekdays[(i + 1) % 7]}: {'休息' if (i + 1) % 7 == 1 else '10:00 – 22:00'}"
                                for i in range(7)],
    }
    raw["reviews"] = [
        {
            "rating": rating,
            "relativePublishTimeDescription": when,
            "publishTime": "2026-11-17T08:00:00Z",
            "text": {"text": text, "languageCode": "zh-Hant"},
            "originalText": {"text": text, "languageCode": "zh-Hant"},
            "authorAttribution": {"displayName": author, "uri": ""},
            "googleMapsUri": "",
        }
        for author, rating, when, text in REVIEWS
    ]
    return raw


def handler(method: str, url: str, body: dict, mask: str):
    if method == "GET":
        place_id = url.rsplit("/", 1)[-1]
        return place_details(place_id)
    if "computeRoutes" in url:
        origin, destination, mode = body["origin"], body["destination"], body["travelMode"]
        if mode in ("DRIVE", "TWO_WHEELER", "WALK"):
            return {"routes": [road(origin, destination, mode)]}
        departure = parse_rfc3339(body["departureTime"])
        allowed = (body.get("transitPreferences") or {}).get("allowedTravelModes")
        return {"routes": transit_routes(origin, destination, departure, allowed)}

    assert url == places.SEARCH_URL, url
    if "searchAlongRouteParameters" in body:
        return along_route(body)
    if body.get("includedType") == "lodging":
        return lodging(body)
    if mask == places.STUDIO_FIELDS:
        return studio_search(body)
    if mask == places.LOOKUP_FIELDS:
        if "車站" in body["textQuery"] and "locationRestriction" in body:
            return {"places": [{"id": "DemoPlace_Station", "displayName": {"text": "台南車站"},
                                "location": {"latitude": STATION_TAINAN[0], "longitude": STATION_TAINAN[1]}}]}
        return {"places": [
            {"id": "DemoPlace_Search1", "displayName": {"text": "示範地點：台南車站（示範）"},
             "formattedAddress": "台南市東區（示範地址）",
             "location": {"latitude": STATION_TAINAN[0], "longitude": STATION_TAINAN[1]}},
            {"id": "DemoPlace_Search2", "displayName": {"text": "範例地點：台南轉運站（示範）"},
             "formattedAddress": "台南市東區（示範地址）",
             "location": {"latitude": 22.9935, "longitude": 120.2180}},
        ]}
    if mask == places.NEARBY_FOOD_FIELDS:
        return nearby_food(body)
    raise AssertionError(f"沒有處理到的請求：{mask} {body}")


# ---------------------------------------------------------------- PTT

PTT_HTML = "".join(
    f'<div class="r-ent"><div class="nrec"><span class="hl">{push}</span></div>'
    f'<div class="title"><a href="/bbs/True-Escape/M.{stamp}.A.{code}.html">{title}</a></div>'
    f'<div class="meta"><div class="date"> 1/1</div></div></div>'
    for push, stamp, code, title in (
        ("12", 1764900000, "1A2", "[心得] 失落的鐘樓（示範） 無雷心得"),
        ("爆", 1763000000, "2B3", "[心得] 示範解謎工作室 兩場連刷 微雷（示範）"),
        ("3", 1762000000, "3C4", "[問題] 失落的鐘樓（示範）適合新手嗎"),
        ("X1", 1761000000, "4D5", "[心得] 失落的鐘樓（示範） 有雷 結局討論"),
    )
)

# ---------------------------------------------------------------- 主程式

ROOMS = [
    {"county": "tainan", "studioName": "示範解謎工作室", "name": "失落的鐘樓（示範）", "category": "密室逃脫",
     "tags": ["劇情", "機關"], "playersMin": 2, "playersMax": 6, "durationMin": 90, "difficulty": "expert",
     "difficultyRaw": "★★★★☆", "priceFrom": 750, "address": "台南市中西區示範路1號", "placeId": "DemoPlace_StudioA"},
    {"county": "tainan", "studioName": "示範密室館", "name": "午夜病院（示範）", "category": "密室逃脫",
     "tags": ["恐怖", "劇情"], "playersMin": 4, "playersMax": 8, "durationMin": 75, "difficulty": "intermediate",
     "difficultyRaw": "中等", "priceFrom": 680, "address": "台南市東區示範路2號", "placeId": "DemoPlace_StudioB"},
    {"county": "tainan", "studioName": "範例實境解謎所", "name": "港口的最後一封信（示範）", "category": "實境解謎",
     "tags": ["解謎", "推理"], "playersMin": 2, "playersMax": 5, "durationMin": 90, "difficulty": "expert",
     "difficultyRaw": "燒腦", "priceFrom": 800, "address": "台南市安平區示範路3號", "placeId": "DemoPlace_StudioC"},
    {"county": "tainan", "studioName": "示範解謎工作室", "name": "小小偵探社（示範）", "category": "密室逃脫",
     "tags": ["親子", "歡樂"], "playersMin": 2, "playersMax": 6, "durationMin": 60, "difficulty": "beginner",
     "difficultyRaw": "新手友善", "priceFrom": 550, "address": "台南市中西區示範路1號", "placeId": "DemoPlace_StudioA"},
    {"county": "tainan", "studioName": "示範密室館", "name": "沉默的劇場（示範）", "category": "沉浸式劇場",
     "tags": ["沉浸", "互動演員", "角色扮演"], "playersMin": 5, "playersMax": 10, "durationMin": 120,
     "difficulty": "unknown", "difficultyRaw": "", "priceFrom": 1200, "address": "台南市東區示範路2號",
     "placeId": "DemoPlace_StudioB"},
    {"county": "tainan", "studioName": "範例小屋", "name": "閣樓的秘密（示範）", "category": "密室逃脫",
     "tags": ["解謎"], "playersMin": 2, "playersMax": 4, "durationMin": 60, "difficulty": "intermediate",
     "difficultyRaw": "3/5", "priceFrom": 500, "address": "台南市北區示範路5號"},
    {"county": "taipei", "studioName": "示範台北工作室", "name": "地下鐵的謎（示範）", "category": "密室逃脫",
     "tags": ["機關", "動作"], "playersMin": 3, "playersMax": 6, "durationMin": 100, "difficulty": "expert",
     "difficultyRaw": "地獄", "priceFrom": 900, "address": "台北市中正區示範路8號", "placeId": "DemoPlace_TaipeiA"},
    {"county": "taipei", "studioName": "示範台北工作室", "name": "夜市尋寶（示範）", "category": "實境解謎",
     "tags": ["歡樂", "戶外"], "playersMin": 2, "playersMax": 6, "durationMin": 80, "difficulty": "intermediate",
     "difficultyRaw": "進階", "priceFrom": 600, "address": "台北市中正區示範路8號", "placeId": "DemoPlace_TaipeiA"},
]
for room in ROOMS:
    room.update({
        "officialUrl": "https://example.com/demo-studio",
        "sourceUrl": "https://example.com/demo-source",
        "checkedOn": "2026-12-08",
        "notes": "示範資料，不是真的密室。",
    })

STUDIO_COUNTS = {
    "taipei": 48, "new-taipei": 30, "taichung": 35, "kaohsiung": 28, "tainan": 22, "taoyuan": 18,
    "hsinchu-city": 9, "hsinchu-county": 3, "changhua": 4, "chiayi-city": 3, "yilan": 2, "hualien": 1,
    "keelung": 0, "miaoli": 0, "nantou": 0, "yunlin": 0, "chiayi-county": 0, "pingtung": 0, "taitung": 0,
}


def check(response, status=200):
    assert response.status_code == status, (response.status_code, response.get_json())
    return response.get_json()


def write(name: str, data) -> None:
    path = OUT / name
    # newline="\n"：Windows 上文字模式預設把 \n 寫成 \r\n，整個專案都是 LF。
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"寫入 {path.relative_to(WEB)}")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    config = Settings(
        database_url="postgresql://unused", google_client_id="demo.apps.googleusercontent.com",
        allowed_origins=("http://localhost:5173",), allowed_emails=frozenset({EMAIL}),
        maps_server_key="demo-key",
    )
    store = FakeStore(now=lambda: NOW)
    maps = FakeMaps(handler)
    feed = FakePtt(ptt.parse(PTT_HTML))
    app = create_app(config, store=store, maps=maps, ptt=feed, verify_token=fake_verify, now=lambda: NOW)
    client = app.test_client()

    login = check(client.post("/auth/login", json={"credential": f"ok|{EMAIL}|demo-sub"}))
    auth = {"Authorization": f"Bearer {login['token']}"}
    store.users[login["user"]["id"]]["name"] = "示範使用者"

    for slug, count in STUDIO_COUNTS.items():
        ids = {f"DemoScan_{slug}_{i}" for i in range(count)}
        store.save_studio_scan(slug, ids, NOW.date(), NOW.date() - timedelta(days=21), NOW - timedelta(days=2))

    room_ids = [check(client.post("/api/rooms", json=room, headers=auth), 201)["id"] for room in ROOMS]

    write("me.json", check(client.get("/auth/me", headers=auth)))
    write("meta.json", check(client.get("/api/meta", headers=auth)))
    write("counties.json", check(client.get("/api/counties", headers=auth)))
    write("rooms.json", check(client.get("/api/rooms", headers=auth)))
    write("studios-tainan.json", check(client.get("/api/counties/tainan/studios", headers=auth)))
    write("studios-taipei.json", check(client.get("/api/counties/taipei/studios", headers=auth)))
    write("places-search.json", check(client.get("/api/places/search", query_string={"q": "台南車站", "county": "tainan"},
                                                 headers=auth)))
    for place_id, room_name in (("DemoPlace_StudioA", "失落的鐘樓（示範）"), ("DemoPlace_StudioB", "午夜病院（示範）"),
                                ("DemoPlace_StudioC", "港口的最後一封信（示範）"),
                                ("DemoPlace_TaipeiA", "地下鐵的謎（示範）")):
        write(f"place-{place_id}.json",
              check(client.get(f"/api/places/{place_id}", query_string={"room": room_name}, headers=auth)))
    write("ptt.json", check(client.get("/api/ptt", query_string={"q": "失落的鐘樓（示範）"}, headers=auth)))

    trip = {
        "title": "台南一日三刷（示範）",
        "date": "2026-12-20",
        "county": "tainan",
        "party": 4,
        "arriveEarlyMin": 15,
        "origin": {"label": "", "address": "台北車站", "placeId": None, "departAt": "07:00"},
        "end": {"label": "今晚住的地方", "address": "台南市中西區示範路9號", "placeId": None},
        "bookings": [
            {"roomId": room_ids[0], "start": "10:00"},
            {"roomId": room_ids[1], "start": "13:00"},
            {"roomId": room_ids[2], "start": "15:00"},
        ],
    }
    check(client.post("/api/trips", json=trip, headers=auth), 201)
    write("trips.json", check(client.get("/api/trips", headers=auth)))
    write("plan.json", check(client.post("/api/plan", json=trip, headers=auth)))
    print(f"Google 呼叫（假的）共 {len(maps.calls)} 次")


if __name__ == "__main__":
    main()
