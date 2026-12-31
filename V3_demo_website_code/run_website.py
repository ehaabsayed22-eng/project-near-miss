"""
Opens the website in your browser and connects it to TLE_SGP4_screening.py.
Only this computer can reach it, nothing is put online.
"""
import csv
import json
import math
import secrets
import sys
import threading
import webbrowser
from datetime import datetime, timedelta, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

WEBSITE = Path(__file__).resolve().parent
sys.path.insert(0, str(WEBSITE.parent))
try:
    import TLE_SGP4_screening as engine
    import TLE_fetching as fetching
except ModuleNotFoundError as problem:
    sys.exit(f"The package {problem.name} is missing. Open the Terminal app, paste this line, "
             f"press Enter and run the file again:\n\"{sys.executable}\" -m pip install {problem.name}")
from sgp4.api import accelerated

PORT = 8000
MAX_UPLOAD = 60 * 1024 * 1024
MAX_DAYS = 14
SEARCH_DISTANCE = 100
KEEP = 8
DOWNLOADS = WEBSITE.parent / "saved_catalogue"

catalogues = {}
runs = {}
engine_lock = threading.Lock()
download_lock = threading.Lock()


class Stopped(Exception):
    pass


def keep(store, item):
    key = secrets.token_hex(8)
    store[key] = item
    while len(store) > KEEP:
        store.pop(next(iter(store)))
    return key


FIELDS = ("name", "satCatNo", "epoch", "inclination", "eccentricity",
          "perigee_altitude", "apogee_altitude", "period_minutes")


def describe_catalogue(satellites, rejected):
    return {
        "id": keep(catalogues, satellites),
        "latest_epoch": max(sat["epoch"] for sat in satellites),
        "satellites": [{field: sat[field] for field in FIELDS} for sat in satellites],
        "rejected": rejected,
    }


def load_file(text):
    satellites, rejected = engine.parse_tle(text)
    if len(satellites) == 0:
        reason = "No satellites found. A TLE file has pairs of lines starting with 1 and 2."
        if rejected:
            reason = (f"None of the {len(rejected)} records could be read. "
                      f"The first problem is on line {rejected[0]['line']}: {rejected[0]['reason']}")
        raise ValueError(reason)
    return describe_catalogue(satellites, rejected)


def load_celestrak(request):
    with download_lock:
        DOWNLOADS.mkdir(exist_ok=True)
        answer = fetching.fetch_catalogue(DOWNLOADS)
    catalogue = load_file(answer["text"])
    catalogue["fetched"] = answer["fetched"]
    catalogue["problem"] = answer["problem"]
    return catalogue


MAP_FILES = (("active", "A"), ("name%3Dr%252fb", "R"), ("name%3Ddeb", "D"), ("analyst", "U"))
MAP_FIELDS = ("OBJECT_NAME", "OBJECT_ID", "NORAD_CAT_ID", "EPOCH", "MEAN_MOTION", "ECCENTRICITY",
              "INCLINATION", "RA_OF_ASC_NODE", "ARG_OF_PERICENTER", "MEAN_ANOMALY", "BSTAR")


def pack_map(folder):
    seen, lines, times = set(), [], []
    for name, kind in MAP_FILES:
        name = name if name.startswith("name") else "group%3D" + name
        text, fetched, age = fetching.read_saved(Path(folder) / f"celestrak_{name}.csv")
        if not text:
            if kind == "A":
                raise ValueError("There is no orbit data for the map yet.")
            continue
        times.append(fetched)
        for row in csv.DictReader(text.splitlines()):
            if row["NORAD_CAT_ID"] not in seen:
                seen.add(row["NORAD_CAT_ID"])
                values = [row[field].strip().replace("|", " ") for field in MAP_FIELDS]
                lines.append("|".join([kind] + values))
    return {"fetched": min(times), "latest": max(times), "objects": "\n".join(lines)}


def load_map(request):
    with download_lock:
        DOWNLOADS.mkdir(exist_ok=True)
        fetching.fetch_catalogue(DOWNLOADS)
        answer = pack_map(DOWNLOADS)
    return {"same": True} if answer["latest"] == request.get("have") else answer


def load_space_track(request):
    username = str(request.get("username", ""))
    password = str(request.get("password", ""))
    try:
        with download_lock:
            DOWNLOADS.mkdir(exist_ok=True)
            answer = fetching.fetch_space_track(DOWNLOADS, username, password)
    except ValueError:
        raise
    except Exception:
        # The details could hold the login, so they are not shown
        raise ValueError("Space-Track could not be read. Try again later.") from None
    catalogue = load_file(answer["text"])
    catalogue["fetched"] = answer["fetched"]
    catalogue["problem"] = answer["problem"]
    return catalogue


def add_satellites(satellites, new):
    numbers = {sat["satCatNo"] for sat in new}
    return new + [sat for sat in satellites if sat["satCatNo"] not in numbers]


def look_up(request):
    satellites = find_catalogue(request)
    words = str(request.get("words", "")).strip()
    if len(words) < 3:
        raise ValueError("Type at least three characters of the name, or the catalog number.")
    with download_lock:
        DOWNLOADS.mkdir(exist_ok=True)
        answer = fetching.fetch_satellite(words, DOWNLOADS)
    new, rejected = engine.parse_tle(answer["text"])
    if not new:
        raise ValueError(f"CelesTrak has no orbit for {words}.")
    catalogue = describe_catalogue(add_satellites(satellites, new), [])
    catalogue["added"] = len(new)
    return catalogue


def enter_satellite(request):
    satellites = find_catalogue(request)
    if request.get("tle"):
        new, rejected = engine.parse_tle(request["tle"])
        if not new:
            raise ValueError(rejected[0]["reason"] if rejected else
                             "Paste both lines of the TLE. They start with 1 and 2.")
        new = new[:1]
    else:
        values = request["elements"]
        numbers = {}
        for field, label in ELEMENTS.items():
            try:
                numbers[field] = float(values[field])
            except (KeyError, TypeError, ValueError):
                raise ValueError(f"Enter a number for the {label}.") from None
        new = [engine.make_satellite(str(values.get("name", "")).strip() or "My satellite",
                                     values.get("epoch"), **numbers)]
    catalogue = describe_catalogue(add_satellites(satellites, new), [])
    catalogue["added"] = 1
    return catalogue


ELEMENTS = {
    "inclination": "inclination", "raan": "right ascension of the ascending node",
    "eccentricity": "eccentricity", "argumentOfPerigee": "argument of perigee",
    "meanAnomaly": "mean anomaly", "meanMotion": "mean motion",
}


def load_position(request):
    satellites = find_catalogue(request)
    satellite = satellites[pick(satellites, request.get("chosen"))]
    answer = {"last_seen": engine.last_seen(satellite), "now": None}
    try:
        answer["now"] = engine.last_seen(satellite, datetime.now(timezone.utc))
    except ValueError:
        pass
    return answer


def find_catalogue(request):
    satellites = catalogues.get(request.get("catalogue"))
    if satellites is None:
        raise ValueError("The tool no longer has this file in memory. Load it again.")
    return satellites


def pick(satellites, index):
    if type(index) is not int or not 0 <= index < len(satellites):
        raise ValueError("That satellite is not in the file.")
    return index


def start_run(request):
    satellites = find_catalogue(request)
    chosen = pick(satellites, request.get("chosen"))
    start_time = engine.to_utc(request["start_time"])
    days = float(request["days"])
    if len(satellites) == 1:
        raise ValueError("There is only one satellite here, so there is nothing to compare it with.")
    if not 0 < days <= MAX_DAYS:
        raise ValueError(f"The time window must be between 0 and {MAX_DAYS} days.")

    run = {"done": 0, "total": 0, "result": None, "error": None, "stop": False}

    def progress(done, total):
        run["done"] = done
        run["total"] = total
        if run["stop"]:
            raise Stopped()

    def work():
        try:
            with engine_lock:
                progress(0, 0)
                run["result"] = engine.screen_satellite(
                    satellites, chosen, start_time, days, SEARCH_DISTANCE, progress=progress)
        except Stopped:
            run["error"] = "Stopped."
        except ValueError as problem:
            run["error"] = str(problem)
        except Exception as problem:
            run["error"] = f"The engine stopped with an error: {problem}"
            raise

    threading.Thread(target=work, daemon=True).start()
    return {"run": keep(runs, run)}


def check_run(request):
    run = runs.get(request.get("run"))
    if run is None:
        raise ValueError("This run is no longer in memory. Start it again.")
    if request.get("stop"):
        run["stop"] = True
    return {key: run[key] for key in ("done", "total", "result", "error")}


def load_pair(request):
    satellites = find_catalogue(request)
    chosen = pick(satellites, request.get("chosen"))
    other = pick(satellites, request.get("other"))
    time = engine.to_utc(request["time"])
    speed = max(float(request["relative_speed"]), 1e-6)

    half = min(max(200 / speed, 15), 3600)
    times, distances = engine.pair_distance(
        satellites, chosen, other, time - timedelta(seconds=half), 2 * half / 3600, 201)

    orbits = []
    for index in (chosen, other):
        hours = satellites[index]["period_minutes"] / 60
        positions = engine.satellite_positions(
            satellites, index, time - timedelta(hours=hours / 2), hours, 181)[1]
        orbits.append([p and [round(value, 1) for value in p] for p in positions])

    return {"half": half, "distances": distances, "orbits": orbits}


ACTIONS = {
    "/api/celestrak": load_celestrak,
    "/api/map": load_map,
    "/api/spacetrack": load_space_track,
    "/api/lookup": look_up,
    "/api/enter": enter_satellite,
    "/api/position": load_position,
    "/api/start": start_run,
    "/api/check": check_run,
    "/api/pair": load_pair,
}


def clean(value):
    # JSON has no NaN
    if isinstance(value, float) and not math.isfinite(value):
        return None
    if isinstance(value, dict):
        return {key: clean(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [clean(item) for item in value]
    return value


class Handler(SimpleHTTPRequestHandler):

    def local(self):
        # Other websites must not be able to send requests to this address
        port = self.server.server_address[1]
        if self.headers.get("Host") in (f"127.0.0.1:{port}", f"localhost:{port}"):
            return True
        self.send_error(403)
        return False

    def do_GET(self):
        if self.local():
            super().do_GET()

    def do_HEAD(self):
        if self.local():
            super().do_HEAD()

    def end_headers(self):
        fonts = self.path.endswith(".woff2")
        self.send_header("Cache-Control", "max-age=86400" if fonts else "no-store")
        super().end_headers()

    def answer(self, status, value):
        body = json.dumps(clean(value)).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if not self.local():
            return
        size = int(self.headers.get("Content-Length") or 0)
        if self.headers.get("X-Near-Miss") != "1":
            self.close_connection = True
            return self.answer(403, {"error": "This request did not come from the screening tool."})
        if size > MAX_UPLOAD:
            self.close_connection = True
            return self.answer(413, {"error": "The file is larger than 60 MB."})
        body = self.rfile.read(size)

        try:
            if self.path == "/api/catalogue":
                return self.answer(200, load_file(body.decode("utf-8", errors="replace")))
            if self.path not in ACTIONS:
                return self.answer(404, {"error": "Unknown request."})
            return self.answer(200, ACTIONS[self.path](json.loads(body)))
        except (ValueError, KeyError, TypeError, AttributeError, OverflowError) as problem:
            return self.answer(400, {"error": str(problem)})
        except OSError as problem:
            return self.answer(500, {"error": f"The computer reported a problem: {problem}"})

    def log_message(self, *args):
        pass


def make_server(port):
    return ThreadingHTTPServer(("127.0.0.1", port), partial(Handler, directory=str(WEBSITE)))


if __name__ == "__main__":
    for port in range(PORT, PORT + 20):
        try:
            server = make_server(port)
            break
        except OSError:
            continue
    else:
        sys.exit("No free port found between 8000 and 8019.")

    address = f"http://127.0.0.1:{port}/index.html"
    print("Project Near Miss is running. It opens in your browser. If it does not, open this address:")
    print(address)
    if not accelerated:
        print("The fast version of sgp4 does not work here, so searches will be much slower.")
    print("Keep this running while you use the website. Stop it with Ctrl+C or the red stop button.")
    webbrowser.open(address)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("Stopped.")
    server.server_close()
