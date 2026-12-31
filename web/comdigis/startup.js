// Config is fetched before the player or catalogue. On the first visit since
// the cache-policy change, ask the LXP origin to retire legacy HTTP entries.
// No cookies, learner IDs, local answers or notes are sent or removed.
async function readLearningConfig() {
    const url = new URL(location.href);
    const requested = url.searchParams.get('aktuell') === '1';
    const key = 'comdigis:http-cache-policy';
    let migrate = requested;
    try {
        migrate ||= localStorage.getItem(key) !== '1';
    } catch { /* Storage is optional; the explicit update link still works. */ }
    const response = await fetch(migrate ? 'config.json?aktuell=1' : 'config.json',
        { cache: migrate ? 'reload' : 'no-cache' });
    if (response.ok && migrate) {
        try { localStorage.setItem(key, '1'); } catch { /* Storage unavailable */ }
        if (requested) {
            url.searchParams.delete('aktuell');
            history.replaceState(history.state, '', url);
        }
    }
    return response;
}
