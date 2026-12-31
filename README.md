<h1 align="center">Project Near Miss</h1>

<p align="center">Predicts close passes between satellites from public orbit data, and shows them on a website.</p>

<p align="center">
  <b><a href="https://project-near-miss.up.railway.app">Open the online demo</a></b>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <b><a href="#run-the-code">Run the code</a></b>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <b><a href="#how-it-works">How it works</a></b>
</p>

---

Project Near Miss has two parts. The **orbit code**, `TLE_parser.py`, reads the orbits of a few satellites, moves them forward for seven days and flags the pairs that come closer than 5 km. The **live search** compares one satellite with about 30,000 objects, using the standard SGP4 model, and runs behind the website.

## Start here

| What you want | What to do | Time |
|---|---|---|
| See it working | Open the [online demo](https://project-near-miss.up.railway.app). Nothing to install. | 1 minute |
| Test the orbit code | [Install it](#run-the-code), then run `TLE_parser.py` | The install, then up to a minute |
| Search for one satellite | [Install it](#run-the-code), then run `TLE_fetching.py` and `TLE_SGP4_screening.py` | About 2 minutes |
| Run the website yourself | [Install it](#run-the-code), then run `V3_demo_website_code/run_website.py` | A few seconds |

> Use `TLE_parser.py` in the main folder. The two in `V1_first_parser/` and `V2_gravity_mistake/` are older versions, kept to show how the code grew. V2 gives wrong positions.

## What is in this repo

| File or folder | What it does | Run it? |
|---|---|---|
| `TLE_parser.py` | The final orbit code. Reads the orbits, filters the pairs, moves the satellites forward and flags the close ones | **Yes, start with this one** |
| `TLE_values.txt` | Six real satellites to test with, from CelesTrak, 24 December 2026 | No, `TLE_parser.py` reads it |
| `TLE_fetching.py` | Downloads the newest orbits and saves them as `TLE_catalogue.txt` | Yes, before the live search |
| `TLE_SGP4_screening.py` | Checks one satellite against every object in `TLE_catalogue.txt` with SGP4 | Yes, after `TLE_fetching.py` |
| `requirements.txt` | The Python packages the code needs | No, it is a list for the install step |
| `V1_first_parser/` | The first version. It reads the file and works out where each satellite is, but doesn't move them | You can. It only prints how many satellites it read |
| `V2_gravity_mistake/` | The second version. It moves the satellites, but with a mistake in the gravity | You can, to see the mistake. It prints a very long list. Don't use its results |
| `V3_demo_website_code/` | The code of the online demo | You can, or just [open the demo](https://project-near-miss.up.railway.app) |
| `sample_results/` | Pictures of what you should see when you run the code | No, just look at them |

## Run the code

You need [Python](https://www.python.org/downloads/) 3.11 or newer.

**1. Get the code.** Press the green **Code** button above, choose **Download ZIP** and unzip it.

**2. Open a terminal in that folder.** On a Mac, open Terminal, type `cd` and a space, drag the unzipped folder onto the window and press Enter. On Windows, open the folder, right-click and choose **Open in Terminal**.

**3. Install what it needs.** Run these one at a time. You only do this once.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

On Windows, the first line is `python -m venv .venv` and the second is `.venv\Scripts\activate`.

**4. Test the orbit code** with the six satellites. The `-i` keeps Python open, so you can look at the results.

```bash
python -i TLE_parser.py
```

You should see `Parsed 6 TLE records.` and then six numbers, the days each satellite is moved forward. Type these to see the results, and `exit()` to leave:

```python
high_risk            # [[1, 4]]
Conjunction_matrix   # 1 for the three pairs that were compared
```

`[[1, 4]]` means satellites 1 and 4 of the file, counting from 0. They are TERRASAR-X and TANDEM-X, which fly side by side on purpose.

**5. Search for one satellite** with the newest data.

```bash
python TLE_fetching.py
python TLE_SGP4_screening.py
```

The first line downloads about 30,000 objects from [CelesTrak](https://celestrak.org) and saves them. The second checks the space station (25544) and lists its closest passes. To check another satellite, change `chosen_satellite` near the top of `TLE_SGP4_screening.py`.

To test it without a download, set `TLE_FILE` to `TLE_values.txt` and `chosen_satellite` to `"49260"`. The closest pass to LANDSAT 9 is PLEIADES 1A, at 6.465 km.

**6. Open the website** on your computer.

```bash
python V3_demo_website_code/run_website.py
```

It opens in your browser. The results of a search appear on the page, and you can download them there.

### In Spyder

1. Do steps 1 to 3 above, then also run `pip install spyder-kernels`.
2. In Spyder, open **Preferences**, then **Python interpreter**, and choose the Python inside the `.venv` folder.
3. Open `TLE_parser.py` and press Run. The orbit is in Plots, and `high_risk` and `Conjunction_matrix` are in the Variable Explorer.

## How it works

1. Each satellite is a name and two lines of numbers, called a TLE. The code turns them into a position and a velocity. (`TLE_parser.py`)
2. The Hoots filter skips every pair whose altitude ranges stay more than 50 km apart. (`TLE_parser.py`)
3. Gravity and J2, the pull of Earth's bulge, move the other satellites forward for seven days, in steps of 4.32 seconds. (`TLE_parser.py`)
4. At every step the code measures the distance of each pair. Under 5 km is flagged as high risk. (`TLE_parser.py`)
5. The live search uses SGP4, which also includes air drag, and zooms in on the exact moment of each pass. (`TLE_SGP4_screening.py`)

## How the code grew

1. **V1** reads the file and turns every orbit into a position and a velocity. Nothing moves yet.
2. **V2** adds the Hoots filter, gravity with J2 and the 5 km check, but it works out gravity from where the satellite started and not from where it is now. So the satellite flies away from Earth, and after about a day and a half it is 77 million km away. The real one stays about 6,900 km from the center of Earth.
3. **The final `TLE_parser.py`** uses the new position at every step, checks all six satellites and looks seven days ahead.
4. **V3** is the website, with the live search and the satellite map.

V2 reads only the first three satellites, so its `TLE_values.txt` has the same six in another order. With the order of the main file it stops with an error.

## Limits

- High risk means a small predicted distance. It is not the chance of a collision.
- `TLE_parser.py` works for a few satellites at a time, because it stores every position. Some files with other start times can stop it with an error.
- Public orbit data can be off by a kilometer or more, and it gets worse with every day.
- It was tested on a Mac and on Linux, not on Windows.

**Project Near Miss is for educational purposes only.** Please don't use the results for real decisions about satellites.

The orbit data is from [CelesTrak](https://celestrak.org) and the map data from [Natural Earth](https://www.naturalearthdata.com) and NASA Blue Marble. The satellite map uses [satellite.js](https://github.com/shashwatak/satellite-js). The licenses beside that library and the fonts are only for those files.

Please ask before you copy or reuse the code in this repo.
