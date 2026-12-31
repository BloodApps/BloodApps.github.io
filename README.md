# bloodapps.org

The website of [BloodApps](https://github.com/BloodApps), an open source organization. BloodRunner is its first app. All apps are to be written in the programming language [Blood](https://blood-lang.org/) ([source](https://github.com/anomalyco/blood)). BloodRunner still runs on TypeScript and Rust, and its rewrite is planned.

- [Ask to join](https://github.com/BloodApps/BloodApps.github.io/issues/new?template=join.yml)
- [Suggest an app](https://github.com/BloodApps/BloodApps.github.io/issues/new?template=app-idea.yml)

**[Guidelines for every app](GUIDELINES.md)**: names, descriptions, commits, security, and no private data in a repository.

## Change the page

Once after cloning, install the hooks that keep private data out: `sh .githooks/install.sh`.

The page is in `site/`: plain HTML, CSS and some scripts. There is no build step. To see it, start a web server in that folder, for example `python3 -m http.server`.

GitHub Actions checks every pull request and `main`: that no link or file reference in `site/` points to nothing, that every script parses and that `wrangler.jsonc` is valid. To check the same on your computer, run `python3 .github/check_site.py`. It needs Python and Node.js, and no packages.

Every push to `main` that changes `site/` publishes the page. Cloudflare does that for https://bloodapps.org/, as described in `wrangler.jsonc`, and GitHub Pages for https://bloodapps.github.io/. Do not set a custom domain at GitHub: it would move BloodRunner's page to another address.

### Add an app

Every app and project stands in the list `#apps` of `site/index.html`, with a status. Keep it the same as the list in the [profile of the organization](https://github.com/BloodApps/.github/blob/main/profile/README.md).

Every app also has a bag on the rack: copy a `<li class="bag small">` in `site/index.html` and change the link and the text. `--fill` says how full the bag is, from 0 to 1: the further the app, the fuller. Keep the empty bag last. Visitors can push the rack sideways.

### Files

| File | What it does |
|---|---|
| `site/index.html` | All the text |
| `site/style.css` | The look. The page is a tube of blood after the centrifuge: plasma on top, blood below |
| `site/buttons.css` | The blood in the buttons. The same file is in the repository of BloodRunner, so change both |
| `site/buttons.js` | Makes that blood a moving liquid in a glass body, with WebGL2. Shared with BloodRunner too |
| `site/rack.js` | Moves the bags, the blood in the tubes and the surface of the blood. The page is complete without it |
| `site/paint.js` | Draws them, with WebGL2 and canvas, and prints the labels onto the bags. Their text stays a normal part of the page |
| `site/liquid.js` | Draws thick, shiny blood with drops and strings, with WebGL2 |
| `site/blood.js` | The blood between this page and the one of BloodRunner. The same file is in the other repository, so change both |
| `logo/draw.py` | Draws the logo, a drop made of four app tiles, and writes `logo/` and `site/favicon.svg`.`logo.png`, `site/img/touch-icon.png` and the header of the page are copies of it |
| `site/_headers` | Keeps Cloudflare from adding its analytics script to the page |
| `.github/check_site.py`, `.github/workflows/ci.yml` | The check that keeps a broken website out of `main` |
| `.githooks/`, `.github/workflows/private-data.yml` | The check for private data and for commit messages. This is the original, every app has a copy, so change them all |
| `site/img/bags.webp`, `moved.webp`, `ports.webp`, `hook.webp`, `tip.webp` | Pictures of the 3D models in [`models/`](models/README.md) |

The page loads nothing from other hosts and does not track anyone. Please keep it that way.

## Project, issues and labels

All open issues of the BloodApps repositories are in [one project](https://github.com/orgs/BloodApps/projects/1), with one view per app. Every app also has a project of its own. "Next up" shows what can start now.

The status is the one of the issue itself: Backlog, Todo, In progress, In review or Done. Setting an issue to Done closes it.

New issues do not get into the project by themselves yet, so add them by hand.

Most labels are the same in every BloodApps repository. The original list is in [.github/labels.yml](.github/labels.yml), and every repository has its own copy. To change a shared label, change it in every repository: in the file and on GitHub.

- The type says what an issue is: Epic, Story, Task, Bug, Subtask or Idea. Stories and tasks belong to an epic, and subtasks to a story, task or bug.
- Todo means that anyone may work on it. Backlog means that it is not ready yet. What it waits for is under "Relationships".
- The field Area names the parts of a project that an issue touches, one or several.
- Labels only name topics such as the platform or security. Area, priority and status are no labels.
- Milestones group the issues of one repository. An open issue without a milestone is not scheduled yet.

## License

[MIT](LICENSE). The fonts are under the SIL Open Font License, see [site/fonts](site/fonts/README.md).
