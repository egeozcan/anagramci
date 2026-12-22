export type NavPage = "home" | "vitrin" | "settings";

const BRAND = `<span class="brand-mark" aria-hidden="true">A</span><span class="brand-name">Anagramcı</span>`;

/** Site header, shared by every page. `standalone` drops all links (offline file). */
export function siteNav(active?: NavPage, standalone = false): string {
  if (standalone) {
    return `<header class="site-nav"><div class="site-nav-inner"><span class="brand">${BRAND}</span></div></header>`;
  }
  const link = (page: NavPage, href: string, label: string) =>
    `<a href="${href}"${page === active ? ' aria-current="page"' : ""}>${label}</a>`;
  return `<a class="skip-link" href="#main">İçeriğe geç</a>
  <header class="site-nav"><div class="site-nav-inner">
    <a href="/" class="brand" aria-label="Anagramcı, ana sayfa">${BRAND}</a>
    <nav class="nav-links" aria-label="Ana menü">
      ${link("home", "/", "Denemeler")}
      ${link("vitrin", "/vitrin", "Vitrin")}
      ${link("settings", "/settings", "Ayarlar")}
    </nav>
  </div></header>`;
}

/** One word as tiles on the board. Callers mark the row aria-hidden and give the text elsewhere. */
export function stones(word: string): string {
  return `<span class="tile-word">${[...word].map((ch) => `<span class="stone">${ch}</span>`).join("")}</span>`;
}

export function notFoundContent(
  message: string,
  back = { href: "/", label: "Denemelere dön" },
  extraClass = "",
  why = "Silinmiş olabilir ya da bağlantı eksik kopyalanmış.",
): string {
  return `<section class="board not-found${extraClass}">
  <div class="tile-row lost-tiles" aria-hidden="true"><span class="tile-word"><span class="stone">K</span><span class="stone">A</span><span class="stone">Y</span><span class="lost-slot"><span class="stone">I</span></span><span class="stone">P</span></span></div>
  <h1>${message}</h1>
  <p>${why}</p>
  <div class="not-found-actions"><a class="btn" href="${back.href}">${back.label}</a><a class="not-found-puzzle" href="/r/hazir5">Örnek bir bulmaca çöz</a></div>
</section>`;
}

export function layout(
  title: string,
  body: string,
  opts: { extraHead?: string; active?: NavPage } = {},
): string {
  return `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title} - Anagramcı</title>
  <link rel="icon" type="image/svg+xml" href="/static/favicon.svg">
  <link rel="icon" type="image/png" sizes="32x32" href="/static/favicon-32.png">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Bitter:wght@400;500;600;700&family=Source+Sans+3:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/static/style.css">
  <script src="/static/vendor/htmx-2.0.4.min.js"></script>
  <script src="/static/app.js" defer></script>
  ${opts.extraHead ?? ""}
</head>
<body>
  ${siteNav(opts.active)}
  <main id="main" tabindex="-1">${body}</main>
  <div id="live-status" class="visually-hidden" role="status"></div>
  <div class="toast" role="alert" hidden><span class="toast-text"></span><button type="button" class="toast-action" hidden></button><button type="button" class="btn-icon toast-close" aria-label="Kapat">&times;</button></div>
  <dialog class="confirm-dialog" aria-labelledby="confirm-text">
    <p id="confirm-text"></p>
    <form method="dialog" class="confirm-actions">
      <button class="btn btn-secondary" value="cancel" autofocus>Vazgeç</button>
      <button class="btn btn-danger" value="ok">Sil</button>
    </form>
  </dialog>
</body>
</html>`;
}
