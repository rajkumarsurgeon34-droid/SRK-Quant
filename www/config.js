// Web only: browsers can't read Yahoo or Angel One directly, so the web page uses the same data service as SRK Charts.
// The Android and Windows apps fetch data straight from the source and don't need this.
window.SRK_PROXY = "https://srk-charts.hatchable.site/api/proxy";
