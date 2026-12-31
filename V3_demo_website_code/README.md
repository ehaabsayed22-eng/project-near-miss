# The demo website

This is the full code of the [online demo](https://project-near-miss.up.railway.app). To run it on your computer, do the install steps in the main README, then run this from the main folder:

```bash
python V3_demo_website_code/run_website.py
```

It opens in your browser. It has to be opened this way, because the search needs Python. Press Ctrl+C to stop it.

| File or folder | What it is for |
|---|---|
| `run_website.py` | Opens the website and connects it to `TLE_SGP4_screening.py` |
| `index.html` | The home page |
| `screen/` | The screening tool: type a satellite and see its close passes |
| `map/` | The satellite map |
| `stages/` | The six steps of the method, one page each |
| `data/` | The sample results, and the sample file to download |
| `model/` | The simulation of one close pass |
| `assets/` | Parts that every page shares, such as the menu, the globe and the style |
| `map/sgp4.js`, `assets/fonts/` | The SGP4 library for the browser and the fonts, made by other people. Their licenses are beside them |

The first search downloads the newest orbits from [CelesTrak](https://celestrak.org) and keeps them for six hours. To try it without a download, press "See a real example" in the screening tool.
