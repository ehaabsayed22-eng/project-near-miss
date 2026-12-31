"""
Checks one satellite against every object in TLE_catalogue.txt with SGP4.
Run TLE_fetching.py first, or change TLE_FILE to a file of your own.

Distances are in km, speeds in km/s and times in UTC.
High risk means closer than risk_limit. It is not a collision probability.
"""
import csv
import json
import numpy as np
from datetime import datetime, timedelta, timezone
from pathlib import Path
from sgp4 import omm
from sgp4.alpha5 import from_alpha5
from sgp4.api import Satrec, SatrecArray, SGP4_ERRORS, WGS72, jday
from sgp4.exporter import export_tle
from TLE_fetching import to_utc, to_text

TLE_FILE = Path(__file__).resolve().with_name("TLE_catalogue.txt")
chosen_satellite = "25544"
days = 7
threshold_distance = 50
risk_limit = 5
together_speed = 0.05
rows_shown = 30
hoots_distance = 50
timeStep = 120
mu = 398600
R_e = 6378.137
flattening = 1/298.257223563
batch_size = 1000000


def checksum(line):
    total = 0
    for character in line[0:68]:
        if character.isdigit():
            total = total + int(character)
        elif character == "-":
            total = total + 1
    return total % 10


def read_record(name, first_line, second_line):
    for line in (first_line, second_line):
        if len(line) < 69:
            raise ValueError(f"Line {line[0]} is too short, a TLE line has 69 characters.")
        if not line.isascii():
            raise ValueError(f"Line {line[0]} contains characters that do not belong in a TLE.")
        if line[68] != str(checksum(line)):
            raise ValueError(f"Checksum of line {line[0]} is wrong.")

    sat_number = first_line[2:7].strip()
    if sat_number == "":
        raise ValueError("The catalogue number is missing.")
    if second_line[2:7].strip() != sat_number:
        raise ValueError(f"Catalogue numbers disagree for {sat_number}.")
    if first_line[62] == "4":
        raise ValueError("This is an SGP4-XP element set, which normal SGP4 cannot use.")

    year = int(first_line[18:20])
    day = float(first_line[20:32])
    inclination = float(second_line[8:16])
    raan = float(second_line[17:25])
    eccentricity = float("0." + second_line[26:33].strip())
    argument = float(second_line[34:42])
    anomaly = float(second_line[43:51])
    motion = float(second_line[52:63]) * 2*np.pi/(24*3600)

    if not np.all(np.isfinite([inclination, raan, argument, anomaly])):
        raise ValueError("One of the angles is not a number.")
    if not 0 <= day < 367:
        raise ValueError("The epoch day is outside the year.")
    if not motion > 0:
        raise ValueError("The mean motion must be larger than zero.")

    if year < 57:
        year = year + 2000
    else:
        year = year + 1900
    epoch = datetime(year, 1, 1, tzinfo=timezone.utc) + timedelta(days=day - 1)

    satrec = Satrec.twoline2rv(first_line, second_line)
    if satrec.error != 0:
        raise ValueError(f"SGP4 cannot use this record: {SGP4_ERRORS[satrec.error]}.")
    sat_number = str(from_alpha5(sat_number)).zfill(5)

    semimajor_axis = float((mu/motion**2)**(1/3))

    return {
        "name": name or sat_number,
        "satCatNo": sat_number,
        "epoch": to_text(epoch),
        "inclination": inclination,
        "raan": raan,
        "eccentricity": eccentricity,
        "argumentOfPerigee": argument,
        "meanAnomaly": anomaly,
        "period_minutes": 2*np.pi/motion/60,
        "semimajor": semimajor_axis,
        "perigee_altitude": semimajor_axis * (1 - eccentricity) - R_e,
        "apogee_altitude": semimajor_axis * (1 + eccentricity) - R_e,
        "line1": first_line,
        "line2": second_line,
    }


def read_fields(fields):
    fields = dict(fields)
    fields["EPOCH"] = fields["EPOCH"].strip().rstrip("Z")
    if "." not in fields["EPOCH"]:
        fields["EPOCH"] = fields["EPOCH"] + ".0"
    fields["ELEMENT_SET_NO"] = int(fields["ELEMENT_SET_NO"]) % 10000
    fields["REV_AT_EPOCH"] = int(fields["REV_AT_EPOCH"]) % 100000
    fields["OBJECT_ID"] = fields.get("OBJECT_ID") or ""
    fields["CLASSIFICATION_TYPE"] = fields.get("CLASSIFICATION_TYPE") or "U"

    satrec = Satrec()
    omm.initialize(satrec, fields)
    first_line, second_line = export_tle(satrec)
    return read_record((fields.get("OBJECT_NAME") or "").strip(), first_line, second_line)


def parse_fields(text):
    satellites = []
    rejected = []

    if text.lstrip().startswith("["):
        records = json.loads(text)
        first = 1
    else:
        records = csv.DictReader(text.strip().splitlines())
        first = 2

    for number, fields in enumerate(records, start=first):
        try:
            satellites.append(read_fields(fields))
        except KeyError as problem:
            rejected.append({"line": number, "name": fields.get("OBJECT_NAME") or "",
                             "reason": f"The column {problem} is missing."})
        except (ValueError, TypeError, AttributeError, OverflowError) as problem:
            rejected.append({"line": number, "name": fields.get("OBJECT_NAME") or "",
                             "reason": str(problem)})

    return satellites, rejected


def parse_tle(text):
    text = text.lstrip("\ufeff")
    if text.lstrip().startswith("[") or "NORAD_CAT_ID" in text[0:2000]:
        satellites, rejected = parse_fields(text)
    else:
        satellites, rejected = parse_lines(text)

    newest = {}
    for satellite in satellites:
        sat_number = satellite["satCatNo"]
        if sat_number not in newest or satellite["epoch"] > newest[sat_number]["epoch"]:
            newest[sat_number] = satellite
    SatQty = len(satellites)
    satellites = list(newest.values())
    if SatQty > len(satellites):
        rejected.append({"line": 0, "name": "", "reason":
                         f"{SatQty - len(satellites)} repeated records, only the newest "
                         "one of each satellite is used."})

    return satellites, rejected


def parse_lines(text):
    satellites = []
    rejected = []
    name = ""
    first_line = ""
    first_number = 0

    def reject(line_number, reason):
        rejected.append({"line": line_number, "name": name, "reason": reason})

    for number, line in enumerate(text.splitlines(), start=1):
        line = line.rstrip()
        if line == "":
            continue

        if line.startswith("1 ") and len(line) > 40:
            if first_line:
                reject(first_number, "Line 1 has no line 2 after it.")
                name = ""
            first_line = line
            first_number = number
        elif line.startswith("2 ") and len(line) > 40:
            if first_line:
                try:
                    satellites.append(read_record(name, first_line, line))
                except (ValueError, OverflowError) as problem:
                    reject(first_number, str(problem))
            else:
                reject(number, "Line 2 has no line 1 before it.")
            name = ""
            first_line = ""
        else:
            if first_line:
                reject(first_number, "Line 1 has no line 2 after it.")
                first_line = ""
            if line.startswith("0 "):
                line = line[2:]
            name = line.strip()

    if first_line:
        reject(first_number, "The file ends with an incomplete TLE record.")

    return satellites, rejected


def make_satellite(name, epoch, inclination, raan, eccentricity, argumentOfPerigee,
                   meanAnomaly, meanMotion):
    if not 0 <= inclination <= 180:
        raise ValueError("The inclination must be between 0 and 180 degrees.")
    if not 0 <= eccentricity < 1:
        raise ValueError("The eccentricity must be between 0 and 1.")
    if not 0 < meanMotion < 18:
        raise ValueError("The mean motion must be between 0 and 18 revolutions per day.")
    for angle in (raan, argumentOfPerigee, meanAnomaly):
        if not 0 <= angle <= 360:
            raise ValueError("The angles must be between 0 and 360 degrees.")

    if not 1957 <= to_utc(epoch).year < 2057:
        raise ValueError("The epoch must be between 1957 and 2056.")

    epoch_days = (to_utc(epoch) - datetime(1949, 12, 31, tzinfo=timezone.utc)) / timedelta(days=1)
    satrec = Satrec()
    satrec.classification = "U"
    satrec.sgp4init(WGS72, "i", 0, epoch_days, 0.0, 0.0, 0.0, eccentricity,
                    np.radians(argumentOfPerigee), np.radians(inclination),
                    np.radians(meanAnomaly), meanMotion * 2*np.pi/(24*60), np.radians(raan))
    first_line, second_line = export_tle(satrec)
    satellite = read_record(name.strip(), first_line, second_line)
    if satellite["perigee_altitude"] < 0:
        raise ValueError("This orbit passes through the Earth, please check the values.")
    return satellite


def make_satrecs(satellites):
    return [Satrec.twoline2rv(sat["line1"], sat["line2"]) for sat in satellites]


def propagate(satrecs, start_time, seconds):
    jd, fr = jday(start_time.year, start_time.month, start_time.day, start_time.hour,
                  start_time.minute, start_time.second + start_time.microsecond/1e6)
    seconds = np.asarray(seconds, dtype=float)
    error, r, v = SatrecArray(satrecs).sgp4(np.full(len(seconds), jd), fr + seconds/(24*3600))
    r[error != 0] = np.nan
    v[error != 0] = np.nan
    return error, r, v


def last_seen(satellite, time=None):
    time = to_utc(time or satellite["epoch"])
    error, r, v = propagate(make_satrecs([satellite]), time, [0])
    if error[0, 0] != 0:
        raise ValueError(f"SGP4 fails for {satellite['name']}: {SGP4_ERRORS[int(error[0, 0])]}.")
    x, y, z = r[0, 0]

    T = (time - datetime(2000, 1, 1, 12, tzinfo=timezone.utc)) / timedelta(days=36525)
    sidereal = (67310.54841 + (876600*3600 + 8640184.812866)*T + 0.093104*T**2 - 6.2e-6*T**3)
    longitude = np.degrees(np.arctan2(y, x)) - (sidereal % 86400) / 240
    longitude = (longitude + 180) % 360 - 180

    e2 = flattening * (2 - flattening)
    p = np.hypot(x, y)
    latitude = np.arctan2(z, p)
    for i in range(10):
        N = R_e / np.sqrt(1 - e2 * np.sin(latitude)**2)
        latitude = np.arctan2(z + N * e2 * np.sin(latitude), p)
    N = R_e / np.sqrt(1 - e2 * np.sin(latitude)**2)
    altitude = p * np.cos(latitude) + (z + N * e2 * np.sin(latitude)) * np.sin(latitude) - N

    return {"time": to_text(time), "latitude": float(np.degrees(latitude)),
            "longitude": float(longitude), "altitude": float(altitude)}


def risk_level(miss_distance, limit=risk_limit):
    if miss_distance < limit:
        return "high"
    return "low"


def altitude_limits(satellites, start_time, end):
    # Drag, the Moon and the Sun change an orbit during the week, so check every 80 minutes
    seconds = np.linspace(0, end, int(end / 5000) + 2)
    perigees = []
    apogees = []
    batch = max(1, batch_size // len(seconds))

    for first in range(0, len(satellites), batch):
        error, r, v = propagate(make_satrecs(satellites[first:first + batch]), start_time, seconds)
        radius = np.linalg.norm(r, axis=2)
        speed = np.linalg.norm(v, axis=2)
        momentum = np.linalg.norm(np.cross(r, v), axis=2)

        a = 1 / (2/radius - speed**2/mu)
        e = np.sqrt(np.maximum(1 - momentum**2/(mu*a), 0))
        perigees.extend(np.min(a * (1 - e), axis=1))
        apogees.extend(np.max(a * (1 + e), axis=1))

    return perigees, apogees


def hoots_filter(satellites, chosen, others, start_time, end, threshold):
    perigees, apogees = altitude_limits([satellites[j] for j in [chosen] + others], start_time, end)
    candidates = []

    for k in range(1, len(perigees)):
        q = max(perigees[0], perigees[k])
        Q = min(apogees[0], apogees[k])
        # Written this way because perigees can be NaN when SGP4 fails, and those stay in
        if not q - Q > hoots_distance + threshold:
            candidates.append(others[k - 1])

    return candidates


def closest_approach(satrec1, satrec2, start_time, low, high):
    for zoom in range(5):
        seconds = np.linspace(low, high, 61)
        error, r, v = propagate([satrec1, satrec2], start_time, seconds)
        distance = np.linalg.norm(r[1] - r[0], axis=1)
        if np.all(np.isnan(distance)):
            return None
        k = int(np.nanargmin(distance))
        low = seconds[max(k - 1, 0)]
        high = seconds[min(k + 1, 60)]

    return float(seconds[k]), float(distance[k]), r[:, k], v[:, k]


def screen_satellite(satellites, chosen, start_time=None, days=days,
                     threshold=threshold_distance, others=None, progress=None,
                     risk_limit=risk_limit):
    if not days > 0 or not threshold > 0:
        raise ValueError("The number of days and the threshold must be larger than zero.")
    if start_time is None:
        start_time = satellites[chosen]["epoch"]
    start_time = to_utc(start_time)
    if others is None:
        others = range(len(satellites))
    others = [j for j in others if j != chosen]

    end = days * 24*3600
    seconds = np.append(np.arange(0, end, timeStep), end)
    satrec = make_satrecs([satellites[chosen]])[0]
    error, r, v = propagate([satrec], start_time, seconds)
    if np.any(error):
        k = int(np.argmax(error != 0))
        raise ValueError(f"SGP4 fails for {satellites[chosen]['name']} at "
                         f"{to_text(start_time + timedelta(seconds=float(seconds[k])))}: "
                         f"{SGP4_ERRORS[int(error[0, k])]}.")
    r_chosen = r[0]
    v_chosen = v[0]

    candidates = hoots_filter(satellites, chosen, others, start_time, end, threshold)
    conjunctions = []
    failed = []
    margin = 0.5 * 0.02 * (timeStep/2)**2
    batch = max(1, batch_size // len(seconds))

    for first in range(0, len(candidates), batch):
        group = candidates[first:first + batch]
        satrecs = make_satrecs([satellites[j] for j in group])
        error, r, v = propagate(satrecs, start_time, seconds)

        for i in range(len(group)):
            j = group[i]
            if np.any(error[i]):
                k = int(np.argmax(error[i] != 0))
                failed.append({"index": j, "name": satellites[j]["name"],
                               "satCatNo": satellites[j]["satCatNo"],
                               "time": to_text(start_time + timedelta(seconds=float(seconds[k]))),
                               "reason": SGP4_ERRORS[int(error[i, k])]})

            displacement = r[i] - r_chosen
            relative_velocity = v[i] - v_chosen
            distance_rate = np.einsum("ij,ij->i", displacement, relative_velocity)
            speed_squared = np.einsum("ij,ij->i", relative_velocity, relative_velocity)

            broken = np.isnan(distance_rate)
            distance = np.linalg.norm(displacement, axis=1)
            distance[broken] = np.inf
            before = np.append(np.inf, distance[:-1])
            after = np.append(distance[1:], np.inf)
            steps = np.flatnonzero((distance < before) & (distance <= after))
            low = np.maximum(steps - 1, 0)
            high = np.minimum(steps + 1, len(seconds) - 1)

            estimate = np.full(len(steps), np.inf)
            for m in (low, steps, high):
                wait = -distance_rate[m] / np.maximum(speed_squared[m], 1e-12)
                wait = np.clip(wait, -timeStep, timeStep).reshape(-1, 1)
                straight_line = displacement[m] + wait * relative_velocity[m]
                estimate = np.fmin(estimate, np.linalg.norm(straight_line, axis=1))
            estimate[broken[low] | broken[high]] = 0

            for k in np.flatnonzero(estimate <= threshold + margin):
                found = closest_approach(satrec, satrecs[i], start_time,
                                         seconds[low[k]], seconds[high[k]])
                if found is None or found[1] >= threshold:
                    continue
                moment, miss_distance, r_pair, v_pair = found
                conjunction = describe(satellites, chosen, j, start_time, moment, end,
                                       miss_distance, r_pair, v_pair)
                conjunction["risk"] = risk_level(miss_distance, risk_limit)
                conjunctions.append(conjunction)

        if progress is not None:
            progress(min(first + batch, len(candidates)), len(candidates))

    conjunctions.sort(key=lambda conjunction: conjunction["miss_distance"])

    return {
        "chosen": chosen,
        "start_time": to_text(start_time),
        "end_time": to_text(start_time + timedelta(seconds=end)),
        "threshold": threshold,
        "risk_limit": risk_limit,
        "total": len(others),
        "filtered_out": len(others) - len(candidates),
        "compared": len(candidates),
        "failed": failed,
        "conjunctions": conjunctions,
    }


def describe(satellites, chosen, j, start_time, moment, end, miss_distance, r_pair, v_pair):
    displacement = r_pair[1] - r_pair[0]
    relative_velocity = v_pair[1] - v_pair[0]

    radial = r_pair[0] / np.linalg.norm(r_pair[0])
    cross_track = np.cross(r_pair[0], v_pair[0])
    cross_track = cross_track / np.linalg.norm(cross_track)
    along_track = np.cross(cross_track, radial)

    time = start_time + timedelta(seconds=moment)
    age1 = (time - to_utc(satellites[chosen]["epoch"])).total_seconds() / (24*3600)
    age2 = (time - to_utc(satellites[j]["epoch"])).total_seconds() / (24*3600)

    return {
        "index": j,
        "name": satellites[j]["name"],
        "satCatNo": satellites[j]["satCatNo"],
        "time": to_text(time),
        "miss_distance": miss_distance,
        "relative_speed": float(np.linalg.norm(relative_velocity)),
        "radial": float(displacement @ radial),
        "along_track": float(displacement @ along_track),
        "cross_track": float(displacement @ cross_track),
        "days_from_epoch_chosen": age1,
        "days_from_epoch_other": age2,
        "moving_together": bool(np.linalg.norm(relative_velocity) < together_speed),
        "at_window_edge": bool(moment <= 0 or moment >= end),
    }


def pair_distance(satellites, first, second, start_time, hours, points=601):
    start_time = to_utc(start_time)
    seconds = np.linspace(0, hours * 3600, points)
    satrecs = make_satrecs([satellites[first], satellites[second]])
    error, r, v = propagate(satrecs, start_time, seconds)
    distance = np.linalg.norm(r[1] - r[0], axis=1)
    times = [to_text(start_time + timedelta(seconds=float(s))) for s in seconds]
    return times, [None if np.isnan(d) else float(d) for d in distance]


def satellite_positions(satellites, chosen, start_time, hours, points=601):
    start_time = to_utc(start_time)
    seconds = np.linspace(0, hours * 3600, points)
    error, r, v = propagate(make_satrecs([satellites[chosen]]), start_time, seconds)
    times = [to_text(start_time + timedelta(seconds=float(s))) for s in seconds]
    return times, [None if np.isnan(p[0]) else p.tolist() for p in r[0]]


if __name__ == "__main__":
    import matplotlib.pyplot as plt

    satellites, rejected = parse_tle(TLE_FILE.read_text(encoding="utf-8"))
    print(f"Parsed {len(satellites):,} TLE records.")
    for record in rejected:
        print(f"Skipped line {record['line']} {record['name']}: {record['reason']}")

    satCatNo = [sat["satCatNo"] for sat in satellites]
    chosen_satellite = chosen_satellite.zfill(5)
    if chosen_satellite not in satCatNo:
        raise ValueError(f"Satellite {chosen_satellite} is not in {TLE_FILE.name}.")
    chosen = satCatNo.index(chosen_satellite)

    result = screen_satellite(satellites, chosen)
    print(f"{satellites[chosen]['name']} from {result['start_time']} to {result['end_time']}")
    print(f"Ruled out by the filter: {result['filtered_out']:,}, compared: "
          f"{result['compared']:,}, SGP4 failures: {len(result['failed'])}")

    together = []
    passes = []
    for conjunction in result["conjunctions"]:
        if not conjunction["moving_together"]:
            passes.append(conjunction)
        elif conjunction["name"] not in together:
            together.append(conjunction["name"])
    high = [conjunction for conjunction in passes if conjunction["risk"] == "high"]

    if together:
        print(f"Moving together with it, for example docked: {', '.join(together)}")
    print(f"Passes below {threshold_distance} km: {len(passes):,}, high risk below "
          f"{risk_limit} km: {len(high)}. The closest {min(rows_shown, len(passes))}:")
    for conjunction in passes[0:rows_shown]:
        print(f"{conjunction['time']}  {conjunction['miss_distance']:8.3f} km  "
              f"{conjunction['relative_speed']:7.3f} km/s  {conjunction['risk']:4}  "
              f"{conjunction['satCatNo']} {conjunction['name']}")

    hours = satellites[chosen]["period_minutes"] / 60
    times, positions = satellite_positions(satellites, chosen, result["start_time"], hours)
    positions = [position for position in positions if position is not None]
    x = [position[0] for position in positions]
    y = [position[1] for position in positions]
    z = [position[2] for position in positions]
    fig = plt.figure(figsize=(8, 6))
    ax = fig.add_subplot(111, projection='3d')
    ax.plot(x, y, z)
    plt.show()
