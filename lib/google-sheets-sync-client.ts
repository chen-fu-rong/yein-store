export function notifyGoogleSheetsSync() {
  void fetch("/api/admin/reports/sync-sheets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ period: "all" }),
  })
    .then(async (response) => {
      if (!response.ok) {
        console.warn(`Google Sheets background sync failed with HTTP ${response.status}.`);
        return;
      }
      const result: unknown = await response.json();
      if (
        typeof result === "object" &&
        result !== null &&
        "skipped" in result &&
        result.skipped === true
      ) {
        return;
      }
      if (
        typeof result !== "object" ||
        result === null ||
        !("ok" in result) ||
        result.ok !== true
      ) {
        console.warn("Google Sheets background sync did not complete successfully.", result);
      }
    })
    .catch((error: unknown) => {
      console.warn("Google Sheets background sync request failed:", error);
    });
}
