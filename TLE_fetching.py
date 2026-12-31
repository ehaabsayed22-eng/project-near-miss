"""
Downloads the newest orbits and saves them as TLE_catalogue.txt.
Run TLE_SGP4_screening.py after it.

CelesTrak needs no login, but most dead satellites are missing there.
Space-Track has all of them and asks for your own login, which is never saved.
Both block people who download too often, so a download is used again for
fetch_hours, and after an error the code waits for wait_hours.
"""
import gzip
import urllib.error
import urllib.parse
import urllib.request
import zlib
from datetime import datetime, timedelta, timezone
from http.client import HTTPException
from http.cookiejar import CookieJar
from pathlib import Path

data_source = "celestrak"
SAVE_FILE = Path(__file__).resolve().with_name("TLE_catalogue.txt")
DOWNLOADS = Path(__file__).resolve().with_name("downloads")
fetch_hours = 6
wait_hours = 2

SPACE_TRACK = "https://www.space-track.org/"
space_track_query = ("basicspacedata/query/class/gp/decay_date/null-val/epoch/%3Enow-10/"
                     "orderby/norad_cat_id/format/3le")
CELESTRAK = "https://celestrak.org/NORAD/elements/gp.php"
celestrak_queries = ["GROUP=active", "GROUP=analyst", "NAME=DEB", "NAME=R%2FB"]


def to_utc(time):
    if isinstance(time, str):
        time = datetime.fromisoformat(time.strip().replace("Z", "+00:00"))
    if time.tzinfo is None:
        time = time.replace(tzinfo=timezone.utc)
    return time.astimezone(timezone.utc)


def to_text(time):
    return time.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def save(file, text):
    file.parent.mkdir(parents=True, exist_ok=True)
    time = to_text(datetime.now(timezone.utc))
    file.write_text(time + "\n" + text, encoding="utf-8")
    return time


def read_saved(file):
    try:
        time, text = file.read_text(encoding="utf-8").split("\n", 1)
        age = datetime.now(timezone.utc) - to_utc(time)
    except (OSError, ValueError):
        return "", "", 1e9
    return text, time, age / timedelta(hours=1)


class StopRedirect(urllib.request.HTTPRedirectHandler):
    """Report a moved address as an error instead of following it."""
    def redirect_request(self, *details):
        return None


def ask(opener, url, form=None):
    if form is not None:
        form = urllib.parse.urlencode(form).encode("utf-8")
    request = urllib.request.Request(url, data=form, headers={
        "User-Agent": "conjunction-screening", "Accept-Encoding": "gzip"})
    try:
        with opener.open(request, timeout=120) as response:
            answer = response.read()
            if response.headers.get("Content-Encoding") == "gzip":
                answer = gzip.decompress(answer)
            return answer.decode("utf-8")
    except (HTTPException, EOFError, zlib.error, UnicodeDecodeError):
        raise OSError("the download was damaged") from None


def no_connection(site, error):
    if "CERTIFICATE" in str(error):
        return (f"Python could not check the security certificate of {site}. On a Mac, run "
                "Install Certificates.command from the Python folder in Applications.")
    return f"{site} could not be reached. Check the internet connection and try again."


def fetch_space_track(folder, username="", password=""):
    file = Path(folder) / "space_track_catalogue.txt"
    problem_file = Path(folder) / "space_track_problem.txt"
    text, fetched, age = read_saved(file)
    if age < fetch_hours:
        return {"text": text, "fetched": fetched, "problem": ""}

    problem, failed, failed_age = read_saved(problem_file)
    if failed_age < wait_hours:
        problem = f"{problem} Not asking again until {wait_hours} hours after {failed}."
    elif username == "" or password == "":
        raise ValueError("Space-Track needs your username and password.")
    else:
        cookies = urllib.request.HTTPCookieProcessor(CookieJar())
        opener = urllib.request.build_opener(StopRedirect, cookies)
        logged_in = False
        try:
            answer = ask(opener, SPACE_TRACK + "ajaxauth/login",
                         {"identity": username, "password": password})
            if "Failed" in answer:
                raise ValueError("Space-Track did not accept this username and password.")
            logged_in = True
            answer = ask(opener, SPACE_TRACK + space_track_query)
            if "\n1 " in answer and "\n2 " in answer:
                answer = answer.replace("\r\n", "\n")
                return {"text": answer, "fetched": save(file, answer), "problem": ""}
            problem = "Space-Track sent an answer without orbit data."
            save(problem_file, problem)
        except urllib.error.HTTPError as error:
            if error.code == 401:
                raise ValueError("Space-Track did not accept this username and password.") from None
            problem = f"Space-Track answered with error {error.code}."
            if "query rate limit" in error.read().decode("utf-8", "replace"):
                problem = "Space-Track says this account asked too often."
            save(problem_file, problem)
        except OSError as error:
            problem = no_connection("Space-Track", error)
        finally:
            if logged_in:
                try:
                    ask(opener, SPACE_TRACK + "ajaxauth/logout")
                except OSError:
                    pass

    if text == "":
        raise ValueError(problem)
    return {"text": text, "fetched": fetched, "problem": problem}


def ask_celestrak(query, folder):
    file = Path(folder) / ("celestrak_" + urllib.parse.quote(query.lower(), safe="") + ".csv")
    problem_file = Path(folder) / "celestrak_problem.txt"
    text, fetched, age = read_saved(file)
    if age < fetch_hours:
        return text, fetched, ""

    problem, failed, failed_age = read_saved(problem_file)
    if failed_age < wait_hours:
        return text, fetched, f"{problem} Not asking again until {wait_hours} hours after {failed}."

    opener = urllib.request.build_opener(StopRedirect)
    problem = ""
    try:
        answer = ask(opener, CELESTRAK + "?" + query + "&FORMAT=csv")
        if "NORAD_CAT_ID" not in answer:
            answer = ""
            problem = "CelesTrak sent an answer without orbit data."
    except urllib.error.HTTPError as error:
        answer = ""
        problem = f"CelesTrak answered with error {error.code}."
        if error.code != 404:
            save(problem_file, problem)
            return text, fetched, problem
    except OSError as error:
        return text, fetched, no_connection("CelesTrak", error)

    if problem and query in celestrak_queries:
        save(problem_file, problem)
        return text, fetched, problem
    if answer == "" and text != "":
        return text, fetched, problem
    return answer, save(file, answer), ""


def fetch_catalogue(folder):
    lines = []
    times = []
    problem = ""

    for query in celestrak_queries:
        text, fetched, trouble = ask_celestrak(query, folder)
        if text:
            lines.extend(text.strip().splitlines())
            times.append(fetched)
        elif trouble:
            trouble = trouble + " Part of the catalogue is missing."
        problem = trouble or problem

    if not lines:
        raise ValueError(problem)
    lines = dict.fromkeys(lines)
    return {"text": "\n".join(lines), "fetched": min(times), "problem": problem}


def fetch_satellite(name, folder):
    name = name.strip()
    if name == "" or len(name) > 40:
        raise ValueError("Please give a name or a catalogue number.")
    if name.isdigit():
        query = "CATNR=" + name
    else:
        query = "NAME=" + urllib.parse.quote(name)

    text, fetched, problem = ask_celestrak(query, folder)
    if text == "":
        raise ValueError(problem or f"CelesTrak has no orbit data for {name}.")
    return {"text": text, "fetched": fetched, "problem": problem}


if __name__ == "__main__":
    from getpass import getpass
    from TLE_SGP4_screening import parse_tle

    data = {"text": "", "fetched": "", "problem": ""}
    try:
        if data_source == "celestrak":
            data = fetch_catalogue(DOWNLOADS)
        else:
            data = fetch_space_track(DOWNLOADS)
    except ValueError as problem:
        print(problem)
        if "needs your username" in str(problem):
            username = input("Space-Track username: ")
            try:
                data = fetch_space_track(DOWNLOADS, username, getpass("Space-Track password: "))
            except ValueError as problem:
                print(problem)

    satellites, rejected = parse_tle(data["text"])
    for record in rejected:
        print(f"Skipped line {record['line']} {record['name']}: {record['reason']}")

    if len(satellites) == 0:
        print("No satellites were downloaded, so nothing was saved.")
    else:
        with open(SAVE_FILE, "w", encoding="utf-8") as file:
            for sat in satellites:
                file.write(f"0 {sat['name']}\n{sat['line1']}\n{sat['line2']}\n")
        print(f"Data from {data_source}, downloaded {data['fetched']}. {data['problem']}")
        print(f"Saved {len(satellites):,} satellites in {SAVE_FILE.name}.")
