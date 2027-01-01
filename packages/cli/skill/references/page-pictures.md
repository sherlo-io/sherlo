<!-- web -->

# Sizes, long pages, themes and languages

- **Size.** The window is 1280 by 800 on desktop and 390 by 844 on mobile.
- **Long page.** A page taller than the window becomes one long picture, up to 10 screens on desktop and 9 on mobile. Sherlo scrolls the page to draw it, so a request the page sends only while scrolling needs a mock too.
- **A list that scrolls inside the page** is not made longer: bring the state into view on both sizes.
- **Blank blocks.** When blocks show only while they are in view and come out blank, give the scene `disableScrollCapture: true`. The picture is then the first view only.
- **Dark theme or another language.** List the looks as `devices` in `sherlo.config.json`, for example `{ "devices": [{ "id": "web.desktop", "osTheme": "dark", "osLocale": "pl_PL" }] }`. The ids are `web.desktop` and `web.mobile`. A list with a web device replaces the default two, so name the light ones too when you want to keep them.

<!-- /web -->
