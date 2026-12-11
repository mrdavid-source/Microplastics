# MICROPLASTICS on Vercel

The production build serves V3 at `/` and `/v3`, V1 at `/v1`, and V2 at `/v2`. The versioned URLs support direct visits and refreshes through the rewrites in `vercel.json`.

1. Confirm that the intended public release is personal and non-commercial before selecting Vercel Hobby. Hobby supports Git imports from personally owned repositories. [Hobby plan](https://vercel.com/docs/plans/hobby) · [Vercel limits](https://vercel.com/docs/limits)
2. Push the release checkpoint to a personally owned Git repository you control. If Vercel requires author verification, create the release commit under the Git identity linked to the Hobby account. Import the repository in Vercel and select the release branch as the production branch. Use the repository root and Node.js 24. The checked-in configuration sets the Vite preset, `npm ci`, `npm run build`, and the `dist` output directory. The build requires no environment variables or Vercel Functions. [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite) · [Commit author verification](https://vercel.com/docs/deployments/troubleshoot-project-collaboration)
3. Use the Git import so Vercel builds the project remotely. The current static build is approximately 132 MB, above the documented 100 MB Hobby CLI source-upload limit. [Vercel limits](https://vercel.com/docs/limits#static-file-uploads)
4. After publishing, open `/`, `/v1`, `/v2`, and `/v3` directly and refresh each route. On a phone, swipe through the first transition and confirm that the artwork, Ojuju, and stationary Balanced backdrop load. Check that the production URL opens without a sign-in prompt if the release is intended to be public.

To verify locally on Node.js 24, run `npm ci`, `npx playwright install`, and `npm test`. The test command builds the production bundle before serving it to Playwright. Use `npm run preview` for a local walkthrough.
