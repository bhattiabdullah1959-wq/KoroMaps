// Fills the download page from build.json written by the publish-pages job, and shows a
// note when the IPA has not been published yet. All page links work without this file.
(function () {
  'use strict';

  function all(selector) {
    return Array.prototype.slice.call(document.querySelectorAll(selector));
  }

  function setText(key, value) {
    if (typeof value !== 'string' || value === '') return;
    all('[data-build="' + key + '"]').forEach(function (el) {
      el.textContent = value;
    });
  }

  function formatDate(iso) {
    var date = new Date(iso);
    if (isNaN(date.getTime())) return null;
    return new Intl.DateTimeFormat('en-AU', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  }

  function formatSize(bytes) {
    if (typeof bytes !== 'number' || !isFinite(bytes) || bytes <= 0) return null;
    if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    return Math.max(1, Math.round(bytes / 1024)) + ' KB';
  }

  function shortSha(sha) {
    return typeof sha === 'string' && sha.length >= 7 ? sha.slice(0, 7) : null;
  }

  function safeHttpUrl(value) {
    return typeof value === 'string' && /^https?:\/\//.test(value) ? value : null;
  }

  function setLink(key, href) {
    if (!href) return;
    all('[data-link="' + key + '"]').forEach(function (a) {
      a.href = href;
    });
  }

  function applyBuild(data) {
    if (!data || typeof data !== 'object') return;

    var repo = safeHttpUrl(data.repo);
    if (repo) repo = repo.replace(/\/$/, '');
    var run = safeHttpUrl(data.run);
    var date = formatDate(data.builtAt);
    var size = formatSize(data.ipaSize);
    var sha = shortSha(data.sha);
    var ref = typeof data.ref === 'string' && data.ref ? data.ref : null;
    var built = [ref, sha].filter(Boolean).join(' · ');
    var file = typeof data.ipaFile === 'string' && data.ipaFile ? data.ipaFile : null;

    var meta = ['Unsigned IPA', 'iPhone', 'iOS 16.4 or newer', size, date ? 'built ' + date : null].filter(Boolean);
    setText('meta', meta.join(' · '));
    setText('build', built);
    setText('date', date);
    setText('file', file);
    setText('size', size);
    setText('sha256', typeof data.ipaSha256 === 'string' && data.ipaSha256 ? data.ipaSha256 : null);

    if (date) {
      var footer = 'Built by GitHub Actions on ' + date;
      if (ref) footer += ' from ' + ref;
      if (sha) footer += ' (' + sha + ')';
      setText('footer', footer + '.');
    }

    var links = {
      run: run,
      repo: repo,
      sideload: repo ? repo + '/blob/HEAD/ios/SIDELOADING.md' : null,
      'ios-guide': repo ? repo + '/blob/HEAD/ios/README.md#the-region-pack' : null,
    };
    Object.keys(links).forEach(function (key) {
      setLink(key, links[key]);
    });

    if (run || repo) {
      var row = document.querySelector('[data-build-links]');
      if (row) row.hidden = false;
    }
  }

  function loadBuild() {
    fetch('./build.json', { cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('no build.json');
        return res.json();
      })
      .then(applyBuild)
      .catch(function () {
        // The page still works; build details and GitHub links stay in their fallback state.
      });
  }

  function checkIpa() {
    fetch('./KoroMaps-unsigned.ipa', { method: 'HEAD', cache: 'no-store' })
      .then(function (res) {
        if (res.ok) return;
        throw new Error('no ipa');
      })
      .catch(function () {
        var note = document.querySelector('[data-ipa-missing]');
        if (note) note.hidden = false;
      });
  }

  loadBuild();
  checkIpa();
})();
