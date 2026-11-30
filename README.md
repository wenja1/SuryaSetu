# SuryaSetu

**BUILD 2036 · Climate & Clean Energy · CleanTech / Grids / Decarbonization**

SuryaSetu helps agricultural feeder operators decide when to run irrigation pumps. It uses a solar forecast to shift flexible pumping into hours with higher solar output, while respecting farm availability, feeder capacity and a daily water cap. When constraints prevent full irrigation, the planner shows the unserved water volume.

## Problem in India

PM-KUSUM Component C includes feeder-level solarisation for grid-connected agricultural pumps. Scheduling matters because solar output varies within the day, while pump groups have specific run windows. An operator needs to see what can be shifted, how much grid energy a shift could avoid, and whose irrigation would be deferred. [Ministry of New and Renewable Energy guidance via PIB](https://www.pib.gov.in/Pressreleaseshare.aspx?PRID=1678286&lang=2&reg=48)

The prototype uses an illustrative feeder in Indore district, Madhya Pradesh. All feeder inputs, training data and results are synthetic.

## Run the demo

Open `dist/index.html` in a browser, or serve it locally with `python -m http.server 8765 --directory dist` and visit `http://localhost:8765`. The app runs in the browser with no keys, accounts, database, or build step. If external fonts are unavailable, the browser uses system fonts.

| Preset | Grid import, fixed → solar-aware | Water delivered in both plans |
| --- | ---: | ---: |
| Clear sky | 118 → 0 kWh | 720 m³ |
| Midday clouds | 138 → 65 kWh | 720 m³ |
| Water restriction | 99 → 0 kWh | 480 m³ |
| Feeder derating | 73 → 73 kWh | 576 m³ |

### 90-second judge walkthrough

1. Open **Clear sky**. Switch the chart between **Fixed** and **Solar-aware** to show when pumping moves. Both plans deliver 720 m³. Modeled grid import falls by 118 kWh.
2. Select **Midday clouds**. The forecast, schedule and comparison update. The solar-aware plan still delivers 720 m³ and saves 73 kWh relative to the fixed timetable.
3. Select **Water restriction**, then **Feeder derating**. Show how the planner reports water denied by each constraint and see run hours by pump group.
4. Select **Download CSV** to export both plans and their assumptions for every hour.

## Architecture and code

- [Architecture and pilot validation plan](ARCHITECTURE.md)
- `dist/model.js` contains synthetic data generation, weighted k-nearest-neighbor forecasting, water allocation, scheduling and impact calculation.
- `dist/app.js` connects scenario inputs to the model, chart, schedule and CSV export.
- `dist/index.html` and `dist/style.css` contain the dashboard and its responsive layout.

Run `node --test` from the project directory to verify the model.
