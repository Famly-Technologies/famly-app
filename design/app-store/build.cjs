// Builds the App Store screenshots from the raw iPhone captures, in two sizes:
// en/ is 1320 x 2868 (6.9" display), en-6.3/ is 1206 x 2622 (6.1" and 6.3" displays).
// Run: node design/app-store/build.cjs   (needs Google Chrome and internet for the font)
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const RAW = path.join(__dirname, '..', 'screenshots-ios');
const SIZES = [
  { dir: 'en', width: 1320, height: 2868 },
  { dir: 'en-6.3', width: 1206, height: 2622 },
];
const SHOTS = [
  ['01-home', 'IMG_0766.PNG', 'Your family,<br>one space', 'Money, bills and plans in one place'],
  ['02-expenses', 'IMG_0767.PNG', 'Split costs<br>fairly', 'See who paid and who owes'],
  ['03-bills', 'IMG_0774.PNG', 'Keep up with<br>every bill', 'Get reminders before they are due'],
  ['04-shopping', 'IMG_0776.PNG', 'Shop from<br>one list', 'Tick items off together'],
  ['05-calendar', 'IMG_0770.PNG', 'Plan the month<br>together', 'One calendar for the whole family'],
  ['06-wallet', 'IMG_0771.PNG', 'See where the<br>money goes', 'Record income, spending and budgets'],
];
// The phone's clock and battery strip is cropped off the top of every capture.
const STATUS_BAR = 165;
const WIDTH = 1130;
const scale = WIDTH / 1320;

const html = (img, title, sub, zoom) => `<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@500;800&display=block">
<style>
*{margin:0;box-sizing:border-box}
html{zoom:${zoom};background:#2E31A0}
body{width:1320px;height:2880px;overflow:hidden;background:#2E31A0;color:#fff;font-family:Inter;text-align:center;position:relative}
h1{position:absolute;top:130px;left:0;right:0;font-weight:800;font-size:124px;line-height:134px;letter-spacing:-4px}
p{position:absolute;top:432px;left:0;right:0;font-weight:500;font-size:50px;line-height:64px;color:#D9DAFF}
div{position:absolute;top:580px;left:${(1320 - WIDTH) / 2}px;width:${WIDTH}px;height:2400px;border-radius:72px;overflow:hidden;background:#fff;box-shadow:0 30px 90px rgba(10,11,60,.45)}
img{position:absolute;left:0;top:${-STATUS_BAR * scale}px;width:${WIDTH}px}
</style><h1>${title}</h1><p>${sub}</p><div><img src="${img}"></div>`;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hubna-shots-'));
const render = ({ dir, width, height }, [name, raw, title, sub]) =>
  new Promise((resolve, reject) => {
    const page = path.join(tmp, `${dir}-${name}.html`);
    fs.writeFileSync(page, html(pathToFileURL(path.join(RAW, raw)).href, title, sub, width / 1320));
    const args = ['--headless=new', '--hide-scrollbars', '--force-device-scale-factor=1', `--window-size=${width},${height}`, '--virtual-time-budget=8000',
      `--user-data-dir=${path.join(tmp, `${dir}-${name}`)}`, `--screenshot=${path.join(__dirname, dir, `${name}.png`)}`, pathToFileURL(page).href];
    spawn(CHROME, args, { stdio: 'ignore' }).on('error', reject).on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${name}: exit ${code}`))));
  });

(async () => {
  for (const size of SIZES) {
    fs.mkdirSync(path.join(__dirname, size.dir), { recursive: true });
    for (let i = 0; i < SHOTS.length; i += 3) await Promise.all(SHOTS.slice(i, i + 3).map((shot) => render(size, shot)));
    for (const [name] of SHOTS) {
      const b = fs.readFileSync(path.join(__dirname, size.dir, `${name}.png`));
      // PNG colour type 2 = RGB. Apple refuses screenshots with an alpha channel (type 6).
      console.log(size.dir, name, `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`, `colour type ${b[25]}`, `${Math.round(b.length / 1024)} KB`);
    }
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
