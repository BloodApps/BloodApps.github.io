# bloodapps.org

The website of [BloodApps](https://github.com/BloodApps), an open source organization. BloodRunner is its first app.

- [Ask to join](https://github.com/BloodApps/BloodApps.github.io/issues/new?template=join.yml)
- [Suggest an app](https://github.com/BloodApps/BloodApps.github.io/issues/new?template=app-idea.yml)

## Change the page

The page is in `site/`: plain HTML, CSS and one script. There is no build step. To see it, start a web server in that folder, for example `python3 -m http.server`.

Every push to `main` that changes `site/` publishes the page through GitHub Pages.

### Add an app

Copy the first `<li class="bag">` in `site/index.html` and change the link and the text. `data-fill` says how full the bag is, from 0 to 1. Three bags fit next to the title. With four or more, visitors can push the rack sideways.

### Files

| File | What it does |
|---|---|
| `site/index.html` | All the text |
| `site/style.css` | The look. The page is a tube of blood after the centrifuge: plasma on top, red cells below |
| `site/rack.js` | Draws and moves the bags, the tube and the surface of the red cells. The page is complete without it |

The page loads nothing from other hosts and does not track anyone. Please keep it that way.

## License

[MIT](LICENSE). The fonts are under the SIL Open Font License, see [site/fonts](site/fonts/README.md).
