# Michi iPhone download page

Static page published to GitHub Pages with the unsigned IPA by the `publish-pages` job in
`.github/workflows/ios-ipa.yml`. It loads only local files: no trackers, no remote fonts, no
external scripts.

## Files

| Path | What it is |
| --- | --- |
| `index.html` | The page: download button, install steps, feature list, questions and licence notes |
| `assets/page.css` | Styles, using the Michi colour roles in light and dark (`prefers-color-scheme`) |
| `assets/page.js` | Reads `build.json` for the build date, size, SHA-256 and GitHub links; shows a note when no IPA is present |
| `assets/fonts/`, `assets/apple-touch-icon.png`, `assets/favicon.svg` | Local copies of the web app's fonts and icons |

## How it is published

1. In the GitHub repository (public is simplest; on a private repo GitHub Pages needs a
   plan that includes it), open **Settings → Pages → Build and deployment** and set
   **Source** to **GitHub Actions** once.
2. Run the **iOS unsigned IPA** workflow (Actions → Run workflow), or push a tag such as
   `ios-v1.0.0`.
3. After `unsigned-ipa` (which waits for `asset-check`) and `publish-pages` pass, the page
   is at `https://<owner>.github.io/<repo>/` and the IPA is at
   `https://<owner>.github.io/<repo>/Michi-unsigned.ipa`.

The job copies `site/`, adds `Michi-unsigned.ipa` from the `michi-unsigned-ipa` artifact, and
writes `build.json` with the date, ref, commit, run URL, repository URL, file size and
SHA-256. On a tag run the workflow also keeps the dated IPA in the run's
`michi-unsigned-ipa` artifact for 14 days.

Pull requests do not deploy. A manual run that fails in `asset-check` or `unsigned-ipa` does
not deploy either, because `publish-pages` needs `unsigned-ipa`, which needs `asset-check`.

## Local preview

```sh
cd site
python3 -m http.server 8000
```

Without `build.json`, the page shows its fallback text and the source and guide links fall
back to the in-page sections. Without `Michi-unsigned.ipa`, the download note appears. To
see the published state locally,
create a small test IPA and `build.json` next to `index.html`, then remove them before
committing.
