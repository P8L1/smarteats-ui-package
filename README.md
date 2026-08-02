# SmartEats UI package

This public package contains the readable and production web-interface assets used by the SmartEats Delphi application.
It contains presentation CSS, DOM rendering, event handling, input feedback, and the versioned WebView2 message bridge.
Business rules, validation authority, database access, calculations, transactions, and native application behavior remain in Delphi.

## Build

Install the locked dependencies and build the package:

```sh
npm ci
npm run build
npm run check
```

The reproducible esbuild configuration reads `src/smarteats-ui.css` and `src/smarteats-ui.js`.
It writes `dist/smarteats-ui.min.css` and `dist/smarteats-ui.min.js`.

## Deployment and integration

Vercel publishes only the `dist` directory as a static project.
The production deployment is `https://smarteats-ui-package.vercel.app`.
The Delphi project keeps the semantic HTML in `ui/index.html` and loads these assets over HTTPS:

- `https://smarteats-ui-package.vercel.app/smarteats-ui.min.css`
- `https://smarteats-ui-package.vercel.app/smarteats-ui.min.js`

The application therefore requires internet connectivity when the page is first loaded or when the cached assets need refreshing.
If an asset cannot be downloaded, the local HTML shows a clear failure state and disables data-writing controls.
The stable asset names deliberately use short cache lifetimes because their contents may change between production deployments.

## Updating

Edit only the readable files under `src`.
Run `npm ci`, `npm run build`, and `npm run check`.
Commit both the source and generated `dist` files, then push the intended production branch.
The linked Vercel project automatically creates the production deployment from that branch.
Verify both production URLs, MIME types, and the SmartEats WebView2 workflow after every deployment.

## Responsibility boundary

JavaScript is limited to web-interface behavior, DOM manipulation, event handling, client-side usability feedback, and Delphi/WebView2 communication.
Delphi remains the trusted owner of business validation, calculations, database reads and writes, transaction handling, report generation, and application lifecycle behavior.

## License

This package is available under the MIT License.
