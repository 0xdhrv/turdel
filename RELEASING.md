# Releasing

The npm package and the website are released separately. Neither command below releases the other.
Release the package first: the website tells people to install it from npm.

## Before the first release

- Make the repository public. The website links to it, and npm shows the README's picture from it.
- Check that the name `turdel` is still free on npm.

## The npm package

Every release:

1. Set the version in `package.json` with `npm version --no-git-tag-version <version>`, and the date in `CHANGELOG.md`.
2. Try the package in an empty folder, as npm would install it:

   ```bash
   npm run check:package
   ```

3. Commit and push that.
4. Publish a GitHub release with the tag `v` and the version, such as `v0.1.0`. `.github/workflows/publish.yml` then tests the package and publishes it. It skips pre-releases, and stops if the tag and `package.json` disagree.

The first one is different, because npm only takes releases from GitHub for a package that is there already:

1. Remove `"private": true` from `package.json`. It is there so that nothing is published by accident.
2. Follow steps 1 to 3 above, then publish by hand:

   ```bash
   npm publish
   ```

3. In the package's settings on npmjs.com, add a trusted publisher: GitHub Actions, `0xdhrv/turdel`, workflow `publish.yml`. No token is needed.
4. Tag the commit `v0.1.0` and push the tag. Do not make a GitHub release for this one, or the workflow would try to publish the same version again.

In a checkout, `bin/turdel.js` runs `src` directly. The package has `dist` instead, because Node does not run TypeScript inside `node_modules`.

## The website

It is a set of static files on Cloudflare Workers, at turdel.dhrv.pw. The first deploy creates the DNS record.

1. Put `berkeley-mono-regular.woff2` in `site/public/fonts`. Git ignores it, since the font is paid for, and the deploy stops without it.
2. In `site`, build it and see what would be uploaded:

   ```bash
   npm run check
   ```

3. Deploy:

   ```bash
   npm run deploy
   ```

If the logo or the default theme changed, run `npm run images` first. It redraws the icons and the link preview.
