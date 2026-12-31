# Trading Floor: Rookie Year

A browser game that teaches how a bank's bond and equity-options desks work. You play a rookie trader: each level
teaches one concept in a short lesson, then you trade on it, scoring P&L without breaking your risk limit.

**Status:** In development.

## Run it

ES modules need a local web server (browsers block them on `file://`):

```bash
python3 -m http.server 8000     # then open http://localhost:8000
```

## Test

```bash
node --test tests/              # Node 18 or newer; no dependencies
```
