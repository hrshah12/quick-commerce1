
QC Railway Full — Full-stack app (Railway-ready) that scrapes 5 providers.
IMPORTANT: Only run if you have written permission to scrape providers. The project uses simple HTML parsing and may need selector tuning.
How to deploy on Railway:
1. Push this repo (entire folder) to GitHub.
2. On Railway, New Project -> Deploy from GitHub, choose this repo.
3. In Deploy settings set:
   - Root Directory: / (default)
   - Install Command: (leave default) - postinstall installs client deps
   - Build Command: npm run build
   - Start Command: npm start
Railway will build the client and run the server. The server serves the built frontend and exposes /api/compare.
