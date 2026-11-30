# SuryaSetu architecture

```mermaid
flowchart LR
    A[Cloud cover by daypart] --> B[Weighted nearest-neighbor model]
    B --> C[Hourly solar forecast]
    D[Requests and water cap] --> E[Per-group water allowance]
    C --> F[Dynamic programming scheduler]
    E --> F
    E --> G[Fixed baseline timetable]
    H[Run windows and feeder limit] --> F
    H --> G
    F --> I[Energy and water comparison]
    G --> I
    C --> I
    I --> J[Dashboard and CSV export]
```

## Forecast

The browser generates 400 reproducible synthetic training days with a solar daylight envelope, cloud attenuation by daypart and hourly variation. The three cloud inputs are fractions between 0 and 1. A weighted k-nearest-neighbor model finds seven training days with the closest profiles and combines their hourly solar output. A separate random seed generates 80 held-out synthetic days, yielding 1.9 kW average absolute error per hourly forecast. This score measures accuracy against a simulator; it provides no field accuracy estimate.

## Scheduling and accounting

The model contains four pump groups, each with a requested number of hours, a permitted time window and a preferred fixed-timetable start. Each group uses 30 kW and 48 m³ per one-hour block. The water budget is allocated one block at a time across groups, up to each request. Partial blocks remain unused.

The fixed timetable follows preferred start times and can start earlier when delaying would make the group's allotted hours infeasible within its own window. Groups are visited in a fixed order. The solar-aware solver uses dynamic programming over the number of hours already assigned to each group. It applies group windows, water allowances and the feeder power limit to each hour. It maximizes delivered blocks first, then minimizes the sum of squared per-group shortfalls, then minimizes grid imports. The planner is sized for four groups and twelve hourly intervals.

Hourly grid draw is pump load minus simultaneous forecast solar, floored at zero. A one-hour interval converts average kW directly into kWh. The comparison assumes grid power covers hourly solar shortfalls. It models irrigation loads in isolation and excludes other feeder loads, distribution losses, outage risk, storage and accounting for excess solar. The dashboard calls out when the plans deliver different amounts of water. The prototype neither controls pumps nor measures emissions.

## Path to an Indian feeder pilot

Use one feeder and have a distribution utility operator review the recommended schedule with farmer representatives. Collect hourly generation, feeder imports, pump runtime, measured discharge and approved pumping windows. Use local weather forecasts as model inputs and evaluate against time-separated meter data. In a pilot, compare grid kWh per delivered cubic metre and unmet requests per group against the existing timetable. Monitor actual withdrawal against the operator's cap. Confirm feasible switching and preserve operator control before sending suggested run times to farmers.
