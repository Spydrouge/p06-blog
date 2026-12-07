const metric = document.querySelector('[data-page-view-metric]');

if (metric) {
  const article = new URL(metric.dataset.articleUrl);
  if (location.origin === article.origin && location.pathname === article.pathname) {
    const service = 'https://' + metric.dataset.pageViewMetric + '.goatcounter.com';
    const script = document.createElement('script');
    script.src = 'https://gc.zgo.at/count.v5.js';
    script.integrity = 'sha384-atnOLvQb9t+jTSipvd75X2yginT4PjVbqDdlJAmxMm+wYElFmeR6EmLP5bYeoRVQ';
    script.crossOrigin = 'anonymous';
    script.referrerPolicy = 'no-referrer';
    script.dataset.goatcounter = service + '/count';
    script.dataset.goatcounterSettings = JSON.stringify({
      path: article.pathname,
      referrer: '',
      no_events: true,
    });
    script.addEventListener('load', async () => {
      try {
        const url = service + '/counter/' + encodeURIComponent(article.pathname) + '.json';
        const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer',
          signal: AbortSignal.timeout(5000) });
        if (!response.ok) return;
        const { count } = await response.json();
        if (typeof count !== 'string' || !/^[0-9][0-9,.\s]*$/.test(count)) return;
        metric.querySelector('span').textContent = count;
        metric.hidden = false;
      } catch {
        // The count is optional. Keep the article usable when it is unavailable.
      }
    }, { once: true });
    document.head.append(script);
  }
}
