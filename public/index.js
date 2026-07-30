const form = document.getElementById("shorten-form");
const urlInput = document.getElementById("url-input");
const result = document.getElementById("result");
const linksStatus = document.getElementById("links-status");
const linksTable = document.getElementById("links-table");
const linksTbody = linksTable.querySelector("tbody");

async function loadLinks() {
  try {
    const response = await fetch("/analytics");
    const data = await response.json();

    if (!response.ok) {
      linksStatus.textContent = "Failed to load links.";
      return;
    }

    if (data.length === 0) {
      linksStatus.textContent = "No short links yet.";
      return;
    }

    linksTbody.innerHTML = data
      .map(
        (row) =>
          '<tr><td><a href="/' +
          row.code +
          '" target="_blank"><code>' +
          row.code +
          "</code></a></td><td>" +
          row.longUrl +
          "</td></tr>",
      )
      .join("");

    linksStatus.hidden = true;
    linksTable.hidden = false;
  } catch (err) {
    linksStatus.textContent = "Request failed: " + err.message;
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  result.hidden = true;
  result.className = "";

  try {
    const response = await fetch("/shorten", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: urlInput.value }),
    });
    const data = await response.json();

    if (!response.ok) {
      result.className = "error";
      result.textContent = data.error || "Something went wrong.";
    } else {
      result.className = "success";
      result.innerHTML =
        "Original URL: " +
        data.originalUrl +
        "<br>" +
        "Short code: <code>" +
        data.code +
        "</code><br>" +
        'Short URL: <a href="/' +
        data.code +
        '" target="_blank">' +
        data.shortUrl +
        "</a>";
    }
  } catch (err) {
    result.className = "error";
    result.textContent = "Request failed: " + err.message;
  }

  result.hidden = false;
  loadLinks();
});

loadLinks();
