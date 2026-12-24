# Koro Maps download page

Static page published to GitHub Pages with the unsigned IPA and the hosted web app (at
`./app/`) by `.github/workflows/pages.yml`. It loads only local files: no trackers, no remote
fonts, no external scripts.

## Files

| Path | What it is |
| --- | --- |
| `index.html` | The page: download button, install steps, feature list, questions and licence notes |
| `assets/page.css` | Styles, using the Koro Maps colour roles in light and dark (`prefers-color-scheme`) |
| `assets/page.js` | Reads `build.json` for the build date, size, SHA-256 and GitHub links; shows a note when no IPA is present |
| `assets/fonts/`, `assets/apple-touch-icon.png`, `assets/favicon.svg` | Local copies of the web app's fonts and icons |

## How it is published

The **Hosted web app** workflow (`.github/workflows/pages.yml`) deploys this page together
with the web app. It runs on a push to `main` that touches `client/`, `site/` or `scripts/`,
when the **iOS unsigned IPA** workflow finishes, once a month, and from Actions → Run
workflow.

1. In the GitHub repository (public is simplest; on a private repo GitHub Pages needs a
   plan that includes it), open **Settings → Pages → Build and deployment** and set
   **Source** to **GitHub Actions** once.
2. Run the **Hosted web app** workflow, push to `main`, or run the **iOS unsigned IPA**
   workflow (Actions → Run workflow) or a tag such as `ios-v1.0.0`.
3. The page is at `https://<owner>.github.io/<repo>/`, the IPA at
   `https://<owner>.github.io/<repo>/KoroMaps-unsigned.ipa`, and the web app at
   `https://<owner>.github.io/<repo>/app/`.

The deploy job builds the web client into `app/`, copies `site/`, adds `KoroMaps-unsigned.ipa`
(from the `koromaps-unsigned-ipa` artifact of the iOS run that called it, else the IPA that is
already published), and writes `build.json` with the date, ref, commit, run URL, repository
URL, file size and SHA-256. Pull requests do not deploy.

The same workflow's `data` job rebuilds the road, address and fuel fixtures on the monthly
schedule (or on a manual run with `refresh_data` ticked), runs the web tests, and commits
the new files to `main` when they changed.

## Local preview

```sh
cd site
python3 -m http.server 8000
```

Without `build.json`, the page shows its fallback text and the source and guide links fall
back to the in-page sections. Without `KoroMaps-unsigned.ipa`, the download note appears. To
see the published state locally,
create a small test IPA and `build.json` next to `index.html`, then remove them before
committing.
