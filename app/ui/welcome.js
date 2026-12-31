// Exploded assembly, drawn in a fixed isometric projection. All coordinates are local constants.
const repeat = (count, draw) => Array.from({length:count}, (_, i) => draw(i)).join('');
const corners = [[-113,-72],[113,-72],[-113,72],[113,72]];
const plane = (y, content) => '<g transform="matrix(.91 .47 -.91 .47 290 ' + y + ')">' + content + '</g>';
const plate = (color, stroke) => `<rect x="-139" y="-98" width="278" height="196" rx="20" fill="${color}" stroke="${stroke}" stroke-width="1.4"/>`;
const holes = corners.map(([x,y]) => `<circle cx="${x}" cy="${y}" r="8" fill="#172638" stroke="#a2bdde" stroke-width="1.5"/>`).join('');
const guides = corners.map(([x,y]) => `<path d="M${290+.91*(x-y)} ${127+.47*(x+y)}v263" stroke="#a8c6f0" stroke-width="1.1" stroke-opacity=".53" stroke-dasharray="4 6"/>`).join('');
const pin = '<rect width="5" height="9" rx="1" fill="#dfc184"/>';
const chip = (x,y,w) => `<g transform="translate(${x},${y})">
  ${repeat(4, i => `<g transform="rotate(${i*90})">${repeat(10, j => `<g transform="translate(${(j-5)*w/10},${-w/2-8}) scale(.66,1)">${pin}</g>`)}</g>`)}
  <rect x="${-w/2}" y="${-w/2}" width="${w}" height="${w}" rx="3" fill="#172535" stroke="#91a8b8"/>
  <circle cx="${6-w/2}" cy="${6-w/2}" r="2.2" fill="#adbfcb"/></g>`;
const grid = repeat(23,i => `<path d="M${i*30-330} -330v660M-330 ${i*30-330}h660"/>`);
const board = plate('url(#board)', '#78d6ca') + holes +
  repeat(9, i => `<path d="M${i*6-45} -22v${-12-i*3}l16 -16h82" stroke="#b1f2d3" stroke-opacity=".43" fill="none"/>`) +
  repeat(10, i => `<path d="M-12 ${i*5-23}h${30+i*3}l26 26h44" stroke="#b1f2d3" stroke-opacity=".48" fill="none"/>`) +
  repeat(2, i => `<g transform="translate(-84,${i ? 71 : -76})">${repeat(19, j => `<circle cx="${j*9}" cy="0" r="3" stroke="#f2d98d" stroke-width="2" fill="#20333b"/>`)}</g>`) +
  repeat(7,i => `<g transform="translate(-103,${i*13-39})"><rect width="19" height="7" fill="#c6d9dd"/><rect x="4" width="11" height="7" fill="#233244"/></g>`) +
  chip(-25,0,54) + chip(73,4,36) +
  '<rect x="98" y="-20" width="44" height="40" rx="4" fill="#758da4" stroke="#bfd6e8"/><rect x="131" y="-16" width="7" height="32" rx="3" fill="#263647"/>';
const lid = plate('url(#lid)','#a2c5f8') + holes +
  repeat(9, i => `<rect x="${i*15-62}" y="-36" width="7" height="72" rx="3.5" fill="#1d3047" stroke="#7597c3"/>`);
const tray = plate('#31496a','#88a7d5') + '<rect x="-126" y="-85" width="252" height="170" rx="14" fill="#20334c" stroke="#698bb9"/>' + holes;
document.querySelector('.welcome-art').innerHTML = `<svg viewBox="0 0 580 550" xmlns="http://www.w3.org/2000/svg">
 <defs>
  <linearGradient id="lid" x2=".85" y2="1"><stop stop-color="#789cc9"/><stop offset="1" stop-color="#36567c"/></linearGradient>
  <linearGradient id="board" x2=".8" y2="1"><stop stop-color="#367d79"/><stop offset="1" stop-color="#1a5259"/></linearGradient>
  <radialGradient id="fade"><stop stop-color="white"/><stop offset="1" stop-color="black"/></radialGradient>
  <mask id="gridFade"><ellipse cx="290" cy="373" rx="290" ry="177" fill="url(#fade)"/></mask>
 </defs>
 <g mask="url(#gridFade)" stroke="#7696bd" opacity=".7">${plane(382, grid)}</g>
 ${repeat(21,i=>plane(408-i,plate('#263c58','#476185')))}
 ${plane(386,tray)}
 ${guides}
 ${repeat(6,i=>plane(269-i,plate('#1a434a','#377574')))}
 ${plane(263,board)}
 ${repeat(12,i=>plane(146-i,plate('#2b405d','#4e6d94')))}
 ${plane(133,lid)}
 <g fill="none" stroke="#789dcb" stroke-width="1.2"><path d="M406 109l58 -35h63M159 277l-58 33H46"/><circle cx="406" cy="109" r="3"/><circle cx="159" cy="277" r="3"/></g>
 <g font-family="ui-monospace, monospace" font-size="11" fill="#a1bad8" letter-spacing="1.5"><text x="475" y="65">COVER</text><text x="46" y="301">PCB</text></g>
</svg>`;
