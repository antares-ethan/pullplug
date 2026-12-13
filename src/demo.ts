import { createServer, type Server } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';

// Seeded lunar print. Generated locally so every run has identical artwork.
function artwork() {
  let seed = 47;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const dots = Array.from(
    { length: 420 },
    () =>
      `<circle cx="${random() * 600}" cy="${random() * 550}" r="${random() ** 3 * 1.6 + 0.3}" fill="#fff4e6" opacity="${0.25 + random() * 0.75}"/>`,
  );
  const mountains = ['#ad563c', '#804137', '#522f30', '#302631', '#191e2b', '#101521'].map(
    (color, i) => {
      let path = 'M0 800';
      let drift = 0;
      for (let x = 0; x <= 600; x += 2) {
        drift = drift * 0.96 + (random() - 0.5) * 9;
        const y =
          500 + i * 50 + 38 * Math.sin(x * 0.009 + i * 4) + 18 * Math.cos(x * 0.027 + i) + drift;
        path += ` L${x} ${y.toFixed(1)}`;
      }
      return `<path d="${path} L600 800Z" fill="${color}"/>`;
    },
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800">
  <defs>
    <linearGradient id="sky" x2="0" y2="1">
      <stop stop-color="#101521"/><stop offset=".34" stop-color="#354357"/>
      <stop offset=".62" stop-color="#fa9260"/><stop offset=".82" stop-color="#ffd68e"/>
    </linearGradient>
    <linearGradient id="sun" x2=".1" y2="1"><stop stop-color="#ffefd0"/><stop offset="1" stop-color="#ffac6c"/></linearGradient>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".56" numOctaves="3" stitchTiles="stitch"/></filter>
    <filter id="rock"><feTurbulence type="fractalNoise" baseFrequency=".02" numOctaves="6"/><feColorMatrix type="saturate" values="0"/></filter>
    <clipPath id="disc"><circle cx="300" cy="350" r="176"/></clipPath>
  </defs>
  <path fill="url(#sky)" d="M0 0H600V800H0Z"/>${dots.join('')}
  <g stroke="#ffe4b4" fill="none" opacity=".6"><circle cx="300" cy="350" r="217"/><path d="M300 20V166M294 88h12M80 350h-30m470 0h30"/></g>
  <circle cx="300" cy="350" r="176" fill="url(#sun)"/>
  <g clip-path="url(#disc)"><rect width="600" height="800" filter="url(#rock)" opacity=".46" style="mix-blend-mode:multiply"/></g>
  ${mountains.join('')}<rect width="600" height="800" filter="url(#grain)" opacity=".22" style="mix-blend-mode:overlay"/>
  </svg>`;
}

function product(analytics: string, images: string, metrics: string) {
  return `<!doctype html><html lang="en"><meta charset="utf-8">
  <title>Afterglow • Lunar prints</title>
  <style>
    *{box-sizing:border-box}body{margin:0;background:#f8f3e9;color:#222423;font:18px Arial,sans-serif}
    main{height:100vh;display:grid;grid-template-columns:1fr 47%}
    section{padding:60px 72px;display:flex;flex-direction:column;justify-content:space-between}
    header,footer,small{display:flex;align-items:center;gap:14px}
    header{font: bold 26px Georgia;letter-spacing:-1px}
    header:before{content:"";width:36px;height:36px;border-radius:50%;background:repeating-linear-gradient(#242523 0 3px,transparent 3px 5px)}
    small,footer{font:15px monospace;letter-spacing:2px;text-transform:uppercase}
    small{color:#aa4722}h1{font:106px/1 Georgia,serif;letter-spacing:-6px;margin:22px 0}
    p{line-height:1.5;color:#59554f;margin:0 0 38px;font-size:22px}
    button{display:flex;align-items:center;justify-content:space-between;border:0;background:#212824;color:#fff9ec;font:bold 21px Arial;width:355px;padding:20px 26px;border-radius:6px}
    button:after{content:"↓";font:28px/1 Arial}button:disabled{background:#dedbd3;color:#79766f}
    button:disabled:after{content:"×"} footer{color:#69665e;border-top:1px solid #d7d1c6;padding-top:22px;justify-content:space-between}
    aside{background:#232b34 url(${images}/print.svg) center/cover}
  </style>
  <main><section><header>Lunar prints</header><article>
  <small>Orbital series &nbsp; / &nbsp; 01</small><h1>Afterglow</h1>
  <p>A moonrise over the last light of day.<br>Free wallpaper for your desktop.</p>
  <button id="download" disabled>Download unavailable</button></article>
  <footer><span>3840 × 2160</span><span>PNG &nbsp; / &nbsp; 4K</span></footer></section>
  <aside aria-label="Moonrise over the mountains"></aside></main>
  <script src="${analytics}/analytics.js"></script>
  <script>
    // Deliberate bug. An optional integration gates the primary action.
    if (window.analytics) {
      window.analytics.view();
      const button = document.querySelector('#download');
      button.disabled = false;
      button.textContent = 'Download wallpaper';
    }
  </script><script src="${metrics}/metrics.js"></script></html>`;
}

export async function demo() {
  const servers: Server[] = [];
  async function serve(type: string, content: string) {
    const server = createServer((_req, res) => {
      res.setHeader('Content-Type', type + '; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(content);
    });
    servers.push(server);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    return 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  }
  function close() {
    for (const server of servers) {
      server.close();
      server.closeAllConnections();
    }
  }
  try {
    const analytics = await serve(
      'text/javascript',
      'window.analytics = { view() { performance.mark("view"); } };',
    );
    const images = await serve('image/svg+xml', artwork());
    const metrics = await serve('text/javascript', 'performance.mark("metrics-ready");');
    const url = await serve('text/html', product(analytics, images, metrics));
    const labels = new Map([
      [analytics, 'Analytics'],
      [images, 'Artwork'],
      [metrics, 'Metrics'],
    ]);
    return { url, labels, close };
  } catch {
    close();
    throw new Error('Local demo failed');
  }
}
