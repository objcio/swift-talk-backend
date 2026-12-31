// Loaded by 404.html only. The former server matched episodes by number and ignored
// the title in the URL, so send outdated titles to the short URL, which redirects.
(() => {
  const { pathname, search, hash } = location;
  const episode = pathname.match(/^\/episodes\/S01E0*(\d+)(.*)$/i);
  if (episode) {
    const short = `/episodes/S01E${episode[1]}`;
    // The short URL itself is missing when there is no such episode.
    if (pathname.replace(/\/$/, '') !== short) location.replace(short + search + hash);
  } else if (/^\/(subscribe|subscribe_team|subscription|team_member_signup|promo|gift|account|users)(\/|$)/.test(pathname)) {
    location.replace('/');
  }
})();
