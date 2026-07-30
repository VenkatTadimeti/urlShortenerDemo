const status = document.getElementById("status");
const table = document.getElementById("analytics-table");
const tbody = table.querySelector("tbody");

async function loadAnalytics() {
  try {
    const response = await fetch("/analytics");
    const data = await response.json();

    if (!response.ok) {
      status.textContent = "Failed to load analytics.";
      return;
    }

    if (data.length === 0) {
      status.textContent = "No short links yet.";
      return;
    }

    tbody.innerHTML = data
      .map(
        (row) =>
          '<tr><td><a href="/' +
          row.code +
          '" target="_blank"><code>' +
          row.code +
          "</code></a></td><td>" +
          row.totalClicks +
          "</td><td>" +
          row.last30DaysClicks +
          "</td></tr>",
      )
      .join("");

    status.hidden = true;
    table.hidden = false;
  } catch (err) {
    status.textContent = "Request failed: " + err.message;
  }
}

loadAnalytics();
