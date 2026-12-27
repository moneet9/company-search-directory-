# FileSure company search

A responsive, static company directory built with plain HTML, CSS and JavaScript. The included 600 records are **illustrative and made up**. This site is not an official company registry.

## Run locally

From the project directory, start a local HTTP server.

    python -m http.server 8000 --bind 127.0.0.1

Open http://127.0.0.1:8000/ in your browser. Stop the server with Ctrl+C. Opening index.html directly as a file may prevent the browser from loading the CSV.

## Run tests

With Node.js 20 or later installed, run

    node --test

The tests use Node's built-in test runner and the supplied CSV. No package installation or build step is required.

## Files

| File | Purpose |
|---|---|
| index.html | Accessible page structure and search controls |
| styles.css | Phone-first responsive styling |
| app.js | Data loading, rendering, filters, URL state and copy controls |
| csv.js | CSV parsing and record validation |
| search.js | Ranking, typo suggestions and URL parameter helpers |
| companies.csv | Illustrative directory data |
| tests/ | Parser and search regression tests |

Search accepts current and former names, company numbers and partial numbers of at least six characters. Number corrections and name typos appear under Did you mean. Each record is identified by its company number. Search and filter selections are saved in the URL.

## Deploy to GitHub Pages

The included GitHub Actions workflow deploys the static site whenever changes
are pushed to `master`. In the repository settings, open Pages and select
**GitHub Actions** as the build and deployment source. The workflow publishes
the site files from the repository root; tests, chat notes, and the local demo
video are not part of the published site.

All asset paths are relative, so the site also works under a repository subdirectory. For filesure.in, configure the custom domain in Pages settings and follow GitHub's current domain and DNS instructions. The site has not been deployed or connected to that domain.

## Updating data

Replace companies.csv with a UTF-8 CSV containing the existing column headers. Company numbers must be unique and follow the format validated by csv.js. Dates use YYYY-MM-DD and capital is a whole-rupee amount. Old names may be blank. Invalid data stops loading and displays a retry message.

The CSV is publicly downloadable when published. Use appropriately licensed, verified data before presenting the site as a live company directory, and update the illustrative labels only when warranted.
