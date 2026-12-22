# SRK Quant

Trading maths for NSE and BSE: market condition, strategy testing, position size, pairs, portfolio risk, options, journal and tax.
Android, Windows 11 and web. By Dr. M. Rajkumar, ShazVerse Technologies.

An Indian-market app built from the methods in [claude-trading-skills](https://github.com/agiprolabs/claude-trading-skills) (MIT).
For study and planning only. It does not place orders and is not investment advice.

## Get it

| Device | File |
|---|---|
| Android | Releases, **apk-latest**, `SRK-Quant.apk` |
| Windows 11 | Releases, **windows-latest**, `SRK-Quant-Setup.exe` |
| Web | Settings, Pages, Source: **GitHub Actions**, then run "Publish web dashboard" |

The builds start by themselves when the code is pushed to `main`.

## What came from which skill

| Screen | Source skills |
|---|---|
| Market | regime-detection, volatility-modeling, mean-reversion |
| Strategy | vectorbt / backtrader, strategy-framework, walk-forward-validation, exit-strategies, slippage-modeling, pandas-ta |
| Risk | position-sizing, kelly-criterion, risk-management |
| Pairs | cointegration-analysis, correlation-analysis |
| Portfolio | portfolio-analytics, tax-loss-harvesting |
| Options | options-pricing, fixed-income |
| Journal | trade-journal, risk-management (loss-streak breaker) |
| Tax | cost and tax skills, rewritten for Indian rules |

Left out: Solana, DeFi, PumpFun, wallet tracking, Kalshi/Polymarket and US tax (no use for NSE/BSE), and machine learning and sentiment.

## Changes from the source

- 252 trading days instead of 365; rupees; Indian brokerage, STT, stamp duty, GST and DP charges in every test
- Deflated Sharpe uses the spread of the trial results, as in the original paper (the source script leaves it out)
- Hurst exponent corrected for small samples; pairs use MacKinnon critical values and are traded only on data not used to fit them
- No wash-sale rule (that is US law)

## Rates to review each April

`www/js/quant.js`: `RATES` (charges, from 1 April 2026) and `TAX` (20% short term, 12.5% long term above ₹1.25 lakh).

## Folders

`www/` the app, `electron/` Windows wrapper, `signing/` the key that lets a new APK install over the old one, `tests/` run with `npm test`.
The signing key is public because this repo is. Install APKs only from this repo's Releases page.
The web page reads prices through the SRK Charts data service (`www/config.js`).
