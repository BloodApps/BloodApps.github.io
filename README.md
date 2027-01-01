# bloodapps.org

The website of [BloodApps](https://github.com/BloodApps), an open source organization. BloodCode is its first app. All apps are to be written in the programming language [Blood](https://blood-lang.org/) ([source](https://github.com/anomalyco/blood)). BloodCode still runs on TypeScript and Rust, and its rewrite is planned.

- [Ask to join](https://github.com/BloodApps/BloodApps.github.io/issues/new?template=join.yml)
- [Suggest an app](https://github.com/BloodApps/BloodApps.github.io/issues/new?template=app-idea.yml)

**[Guidelines for every app](GUIDELINES.md)**: names, descriptions, commits, security, and no private data in a repository.

## Change the page

Once after cloning, install the hooks that keep private data out: `sh .githooks/install.sh`.

The page is in `site/`: plain HTML, CSS and some scripts. There is no build step. To see it, start a web server in that folder, for example `python3 -m http.server`.

GitHub Actions checks every pull request and `main`: that no link or file reference in `site/` points to nothing, that every script parses and that `wrangler.jsonc` is valid. To check the same on your computer, run `python3 .github/check_site.py` and `node --test worker/*.test.mjs`. It needs Python and Node.js, and no packages.

Every push to `main` that changes `site/` publishes the page. Cloudflare does that for https://bloodapps.org/, as described in `wrangler.jsonc`, and GitHub Pages for https://bloodapps.github.io/. Do not set a custom domain at GitHub: it would move BloodCode's page to another address.

### Add an app

Every app and project stands in the list `#apps` of `site/index.html`. Copy a `<li class="row">`, and change the link, the text and the status. `data-kind` is `build` or `idea` and decides where the filter above the list shows it. `data-bloody-react` is the mood of Bloody while someone points at the link, one of those in `site/bloody/bloody.js`.

Keep the list the same as the one in the [profile of the organization](https://github.com/BloodApps/.github/blob/main/profile/README.md).

### The menu on the left

The menu with all apps is the same on every website of BloodApps and is not part of this repository: the page loads [`menu.js` of BloodTheme](https://github.com/BloodApps/BloodTheme/blob/main/web/menu.js) when it is shown. A new app shows up in it through `web/sites.js` there; the list `#apps` above is still written here.

### Websites of the apps without a repository

BloodStore, BloodVM, BloodMail and BloodOffice are ideas, so their websites live here, one folder each in `apps/`: the texts in `app.json` and the Cloudflare settings in `wrangler.jsonc`. They use the shared [template of BloodTheme](https://github.com/BloodApps/BloodTheme/tree/main/web) at the commit that `apps/build.sh` names.

To see a page, run `sh apps/build.sh bloodstore` and `python3 -m http.server -d apps/bloodstore/_site`. `python3 .github/check_apps.py` builds all of them, as CI does for every pull request.

Each page is its own Cloudflare Worker with the name of its folder, at `<folder>.bloodapps.org`. A new Worker and its address need the agreement of the maintainer.

### Colours and fonts

The page uses the theme Vein of [BloodTheme](https://github.com/BloodApps/BloodTheme), light and dark. `site/theme.css` is a copy, so change a colour in BloodTheme first. The fonts are the page's own: Anybody for titles, Archivo for text. Names of apps in the list are in Archivo, because the capitals inside a name hardly show in Anybody. Everything is flat.

### Files

| File | What it does |
|---|---|
| `site/index.html` | All the text |
| `site/theme.css` | Colours, spacing and radii, copied from BloodTheme |
| `site/style.css` | The look of all pages |
| `site/site.js` | The switch for light and dark, the pause button, the filter of the list and the mark in the side bar. The page is complete without it, and it stores nothing |
| `site/bloody/` | Bloody, our mascot. `bloody.js` has the eyes and moods, `liquid.js` the body, and `bloody-web.js` moves him between the places marked with `data-bloody` |
| `site/blood.js` | The blood between the pages of BloodApps: Bloody fills the window, and on the next page it gathers in him again |
| `site/sites.js` | The pages that `blood.js` knows. Both are copies of `web/` in [BloodTheme](https://github.com/BloodApps/BloodTheme/tree/main/web): copy them again when a website is added there |
| `site/blood-logos.js` | Moves a logo marked with `data-blood-logo` once when it is first seen and while the pointer or keyboard focus is on it. Not with reduced motion or when the page is paused. The same file is in the other repositories, so change all three |
| `logo/draw.py` | Draws the logo, a drop made of four app tiles in three reds on a dark ground, and writes `logo/` and `site/favicon.svg`.`logo.png`, `site/img/touch-icon.png` and the header of the page are copies of it |
| `worker/index.js` | Takes the forms "Ask to join" and "Suggest an app": mails both, and makes an issue of an idea |
| `site/contact.js` | Sends the forms without leaving the page |
| `site/_headers` | Keeps Cloudflare from adding its analytics script to the page |
| `.github/check_site.py`, `.github/workflows/ci.yml` | The check that keeps a broken website out of `main` |
| `.githooks/`, `.github/workflows/private-data.yml` | The check for private data and for commit messages. This is the original, every app has a copy, so change them all |
| `site/img/og.jpg` | The picture that other sites show next to a link to this page |

Apart from the menu, which comes from `bloodtheme.bloodapps.org`, the page loads nothing from other hosts. It does not track anyone. Please keep it that way.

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
