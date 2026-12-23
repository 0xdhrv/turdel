# Releasing

The npm package and the website are released separately. A GitHub release publishes the package; a push to `main` deploys the website.

## The npm package

It is called `turdel-sounds`, because npm finds `turdel` too similar to `tunnel`. The command is `turdel`.

1. Set the version with `npm version --no-git-tag-version <version>`, and the date in `CHANGELOG.md`.
2. Try the package in an empty folder, as npm would install it:

   ```bash
   npm run check:package
   ```

3. Commit and push that.
4. Publish a GitHub release with the tag `v` and the version, such as `v0.1.1`. `.github/workflows/publish.yml` then tests the package and publishes it. It skips pre-releases, and stops if the tag and `package.json` disagree.

The push in step 3 also deploys the website, which names the version. It is a few minutes ahead of npm until step 4 is done.

No npm token is kept anywhere: npm trusts that workflow in this repository, and `npm trust list turdel-sounds` shows it. To try the workflow without publishing, run it by hand on GitHub's Actions page.

In a checkout, `bin/turdel.js` runs `src` directly. The package has `dist` instead, because Node does not run TypeScript inside `node_modules`.

## The website

It is a set of static files on Cloudflare Workers, at turdel.dhrv.pw. Cloudflare builds and deploys it after every push to `main`. The Worker's settings on Cloudflare, under Builds, say how:

- Production branch: `main`, without preview builds
- Path: `site`
- Build command: `npm run cloudflare`
- Deploy command: `npx wrangler deploy`

The build takes Berkeley Mono from the live site, because git does not have it, and stops if it gets another file. To change the font, deploy it once by hand and put its new SHA-256 into `site/scripts/font.ts`.

### By hand

1. Put `berkeley-mono-regular.woff2` in `site/public/fonts`. Git ignores it, since the font is paid for, and the deploy stops without it.
2. In `site`, build it and see what would be uploaded:

   ```bash
   npm run check
   ```

3. Deploy:

   ```bash
   npm run deploy
   ```

If the logo, the strudel or the default theme changed, run `npm run images` first. It redraws the icons and the link previews. GitHub's own, `docs/social.png`, is uploaded by hand under Settings, General, Social preview.
