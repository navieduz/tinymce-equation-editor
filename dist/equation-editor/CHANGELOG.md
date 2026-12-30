# CHANGELOG

## v1.1.19
- Follow the latest internal `@naviedu/mathlive` release in dependencies and editor/demo CDN assets.

## v1.1.18
- Use `@naviedu/mathlive@0.112.1` for the bundled renderer and editor/demo CDN assets.

## v1.1.17
- Upgrade MathLive to 0.112.1 and render formulas with `renderMathInElement()` in the browser.
- Wait for DOM readiness before sending rendered formula updates and ignore unrelated window messages.
- Render pending compact equations in the live TinyMCE document after DOM readiness.

## v1.1.16
- Pin MathLive to 0.111.2 in dependencies, the equation editor and demos to retain `convertLatexToMarkup()` compatibility.

##v1.1.0
- integration of version 0.79.0 of mathlive

##v1.0.0
- Initial release.
