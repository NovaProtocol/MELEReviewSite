# Study Tools

The tools live in the React workspace as dockable panels. The server-rendered pages still use a
searchable rail, and each tool page is also served at `/tools/<slug>` for either shell.

## The rail

`_shell/base.html` provides the page chrome; `base.html` adds the rail on server-rendered pages:

```html
<aside class="tools-rail" id="tools-rail">
  <div class="rail-search"><input type="search" id="rail-search"></div>
  <ul class="rail-list" id="rail-list"></ul>
  <div class="rail-frame-wrap" id="rail-frame-wrap" hidden>
    <iframe id="rail-frame"></iframe>
  </div>
</aside>
```

The catalogue is rendered into a `<meta>` tag on every page and read by `app.js`, so the rail is
complete without a round trip. Search matches the name, the group and a keyword list.

| Query | Opens |
|---|---|
| `convert` | Unit converter |
| `carnot` | Thermo cycle solver, and its Carnot inputs |
| `pump` | Pipe flow |
| `psychro` | Psychrometrics |
| `belt` | Machine elements |

Picking a tool loads `/tools/<slug>` into the iframe. Each tool page is a standalone document that
extends `tools/_embed.html`: no navbar, no footer, `min-height: 100dvh`, its own stylesheet. That
keeps the calculator JS, its element ids and Plotly isolated from the page chrome. The workspace
client embeds the same tools in its own panels.

On a viewport narrower than 1100px the rail becomes a drawer, opened by the **Tools** button in the
navbar and dismissed with Escape, the backdrop or the close button. Above that width it sits open as
a column and the main content gives way to it.

## The catalogue

| Slug | Name | What it does |
|---|---|---|
| `unit` | Unit converter | Quantity, value, from, to |
| `thermo` | Thermo cycle solver | Seven cycles, T-s and P-v diagrams, state table |
| `fluids` | Pipe flow | Velocity, Reynolds number, friction factor, head loss, pump power |
| `heat` | Heat transfer | Conduction through a plane wall, convection |
| `strength` | Strength of materials | Axial stress and strain, centre-loaded beam, shaft torsion |
| `steam` | Steam and refrigerant tables | Saturation and superheated tables, state lookup, dome charts |
| `psychro` | Psychrometrics | Dry-bulb and relative humidity, plus mixing two streams |
| `machine` | Machine elements | Gear ratio, belt drive, power transmission |

The catalogue is `TOOLS` in `app/routes/tools.py`: slug, name, group and keywords. Adding a tool is a
template at `app/templates/tools/<slug>.html` extending `tools/_embed.html`, a script if it needs
one, and one entry in that tuple.

## The cycle solver

`POST /api/tools/cycle` requires a session. It solves with CoolProp rather than steam tables, so a
fluid is a parameter (`water`, `r134a`, `r410a`, `air`) and the state points come back with `P`,
`T`, `h`, `s` and `v`.

| Cycle | Parameters |
|---|---|
| Carnot | `T_high`, `T_low`, `P1`, `r_exp` |
| Otto | `r`, `T1`, `P1`, `T3` |
| Diesel | `r`, `rc`, `T1`, `P1` |
| Dual | `r`, `rc`, `rp`, `T1`, `P1` |
| Rankine | `P_boiler`, `P_cond`, `T_turbine` |
| Brayton | `rp`, `T1`, `P1`, `T3` |
| Vapor compression | `P_evap`, `P_cond`, `T_comp` |

`format: "plot"` returns segments and a saturation dome for the chosen axes; the default returns
states and segments. `_guard` rejects a result containing a non-finite value and reports it as
"inputs are outside the fluid property limits" instead of plotting nonsense.

The solver itself is `app/thermo/`: `props.py` for state resolution, `solvers/` for one module per
cycle, `plot.py` for the geometry. It is pure Python over CoolProp, which is why the tests exercise
it directly rather than through the page.

## Steam and refrigerant tables

`/tools/steam` is a fluid table, read the way a printed one is. The fluid is
chosen at the top: Water, R134a, R410A or Ammonia. `app/thermo/steam.py` asks
CoolProp for each fluid's triple and critical points once and caches them, so the
ranges, the clamping and the dome all follow the choice.

**State.** Give pressure and temperature, or pressure with a quality, or temperature
with a quality. It answers with the phase (compressed liquid, saturated mixture,
superheated vapour, supercritical), specific volume, internal energy, enthalpy,
entropy and, for a mixture, the quality. Units are the ones the tables use: MPa,
degrees Celsius, m3/kg, kJ/kg, kJ/kg-K.

**Tables.** Saturation by temperature or by pressure, over any range and any
number of rows. Two ends are fenced in: below, the triple point, where the liquid
range begins; above, the critical point, where liquid and vapour stop being
distinct. The page says when it clamped either.

**The chart.** The state is plotted on the saturation dome, in T-s, h-s or P-h.
`app/thermo/steam.py` builds one pass of saturation data and picks each pair's two
coordinates out of it, so all three charts agree, and the point uses the same
units as the dome (a mismatch here puts the point a hundredfold off the page, and
a test pins it).

Everything comes from CoolProp, which the cycle solver already used.

## Embeds in prose

The calculator at `calculator.projectnova.download` can be embedded in question and topic prose with
a fenced `assorted-tool` block. The block holds one JSON object with `category`, `slug`, optional
`inputs`, optional `output` and optional `theme`:

````markdown
```assorted-tool
{"category":"conversions","slug":"length","inputs":{"value":{"value":10,"unit":"m"},"from":"m","to":"mm"},"output":["answer","formula"],"theme":"light"}
```
````

`category` and `slug` are lower kebab-case. `inputs` maps a name to a number, a string or a
`{"value": ..., "unit": "..."}` object. `output` is a string or list drawn from `answer`, `formula`,
`data`, `chart` and `diagram`, defaulting to `["answer"]`. `theme` is `light` or `dark` when present.
The renderer builds the iframe source on the fixed calculator host with `form=embed`; it does not
accept a URL from the block. Invalid JSON or schema renders an escaped `p.form-error` paragraph and no
iframe.

The iframe has class `assorted-embed__frame` inside `div.assorted-embed[data-assorted-embed]`, with a
readable title and `loading="lazy"`. The React `Prose` component and the classic `app.js` listen for
`assorted-tool:resize` messages and resize the matching iframe by `contentWindow`, clamped to 120 to
3000 px. Styles for the wrapper and iframe live in `frontend/src/styles.css` and
`app/static/css/main.css`.

## Tests

`tests/test_tools.py` solves every cycle and checks it converges with finite states, asserts the
endpoint refuses an anonymous caller, and checks that every element id the calculator scripts touch
exists in the template that hosts them. That last one is the contract between the two, and it fails
here rather than in a browser.
