# shreyash.engineer

Portfolio of Shreyash Mishra. Plain HTML, CSS and JavaScript: no dependencies, no build step.

## Run
`npm start`, then open http://localhost:4173. ES modules need a server; opening the file directly will not work.

## Test
- `npm test` (logic and content, Node's built-in runner)
- `npm run test:browser` (needs Playwright installed; `SHOTS=dir` saves screenshots)

## Deploy
Cloudflare Pages deploys `main`: merge a pull request into it, or push to it. No build command; the output directory is the repository root.

Avoid `deploy.sh`: it commits everything and renames whatever branch you are on to `main` before pushing.

## Structure
- `index.html`, `style.css`: the page
- `404.html`: self-contained not-found page
- `js/placement.js`, `js/cluster.js`, `js/matcher.js`, `js/shell.js`: pure logic, unit tested
- `js/app.js`: everything that touches the DOM
- `tools/og.html`: source of `assets/og.png` (screenshot at 1200x630)
