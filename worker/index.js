// The part of bloodapps.org that is not a file: POST /contact takes the two forms of the start page.
//
//   join   goes by mail to the maintainer
//   idea   goes by mail too, and becomes a public issue without the email address
//
// Nothing is stored here. The mail goes through the Worker "bloodapps-mail", the only place that knows the private
// address. The issue needs the secret GITHUB_TOKEN (fine-grained, this repository only, Issues: read and write).
// Without the secret, or when GitHub does not answer, the mail says so and nothing is lost.

const REPOSITORY = 'BloodApps/BloodApps.github.io';
// GitHub Pages serves a copy of the page, and its forms come here as well.
const PAGES = new Set(['bloodapps.org', 'www.bloodapps.org', 'bloodapps.github.io']);
const MAX_BYTES = 20_000;
// More links than this in an idea look like advertising: then it is mailed, but not made public.
const MAX_LINKS = 2;

/** What each form may contain: the longest text, and whether it has to be there. */
const FORMS = {
  join: { github: [39, true], email: [200], work: [2000, true], rules: [3, true] },
  idea: { app: [60], email: [200], problem: [2000, true], help: [3] },
};
const GITHUB_NAME = /^[a-z\d](?:-?[a-z\d])*$/i;
const EMAIL = /^[^\s@<>(),;:"\\[\]]+@[^\s@<>(),;:"\\[\]]+\.[a-z\d-]{2,}$/i;
const EMAILS = /[^\s@<>(),;:"[\]]+@[^\s@<>(),;:"[\]]+\.[a-z\d-]{2,}/gi;

/** One line without control characters, for subjects and titles. */
const line = (text) => text.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim();
/** Text of several lines, without other control characters. */
const block = (text) => text.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n\t]/gu, '').trim();

/** Every app is called Blood and then a name that starts with a capital. The form shows "Blood" in front of its field. */
const appName = (text) => {
  const name = text.replace(/^blood\s*/i, '');
  return name && `Blood${name[0].toUpperCase()}${name.slice(1)}`;
};

/** The checked fields of a form, or null when something is missing or wrong. */
export function read(data) {
  const kind = data.get('form');
  if (!Object.hasOwn(FORMS, kind)) return null;
  const fields = { kind };
  for (const [name, [longest, required]] of Object.entries(FORMS[kind])) {
    const clean = name === 'work' || name === 'problem' ? block : line;
    const value = clean(data.get(name) ?? '');
    if (value.length > longest || (required && !value)) return null;
    fields[name] = value;
  }
  if (fields.app) fields.app = appName(fields.app);
  if (fields.email && !EMAIL.test(fields.email)) return null;
  if (kind === 'join' && !GITHUB_NAME.test(fields.github)) return null;
  return fields;
}

/** The public issue of an idea. The text stands in a code block, so that it cannot mention people or show pictures. */
export function issueOf({ app, problem, help }) {
  const open = (text) => text.replace(EMAILS, '[email removed]');
  const text = open(problem);
  const fence = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map((run) => run[0].length + 1)));
  const name = open(app).replace(/@/g, '');
  return {
    title: `App idea: ${name || line(text).replace(/@/g, '').slice(0, 60)}`,
    body: `${fence}text\n${text}\n${fence}\n\n${help ? 'The sender would like to help build it.\n\n' : ''}_Sent with the form on [bloodapps.org](https://bloodapps.org/#idea)._`,
    labels: ['app idea'],
    type: 'Idea',
  };
}

/** The mail to the maintainer. `issue` says what became of the public issue. */
export function mailOf(fields, issue) {
  const rows = fields.kind === 'join'
    ? [`GitHub: https://github.com/${fields.github}`, `Email: ${fields.email || '-'}`, '', fields.work]
    : [`App: ${fields.app || '-'}`, `Email: ${fields.email || '-'}`, `Would like to help: ${fields.help ? 'yes' : 'no'}`, `Issue: ${issue}`, '', fields.problem];
  return {
    subject: fields.kind === 'join' ? `Ask to join: ${fields.github}` : `App idea: ${fields.app || line(fields.problem).slice(0, 60)}`,
    text: rows.join('\n'),
    replyTo: fields.email,
  };
}

/** Makes the issue. Gives back its address, or the reason why there is none. */
async function publish(fields, env) {
  if (!env.GITHUB_TOKEN) return { reason: 'not created, GITHUB_TOKEN is missing' };
  if ((fields.problem.match(/https?:\/\/|www\./gi) ?? []).length > MAX_LINKS) return { reason: 'not created, too many links' };
  try {
    const answer = await fetch(`https://api.github.com/repos/${REPOSITORY}/issues`, {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        'Content-Type': 'application/json',
        'User-Agent': 'bloodapps.org',
      },
      body: JSON.stringify(issueOf(fields)),
      signal: AbortSignal.timeout(8000),
    });
    if (!answer.ok) return { reason: `not created, GitHub answered ${answer.status}` };
    return { url: (await answer.json()).html_url };
  } catch (error) {
    return { reason: `not created, ${error.name}` };
  }
}

/** Takes one form. Gives back the HTTP status and, for an idea, the address of the issue. */
async function take(request, env) {
  const from = URL.parse(request.headers.get('Origin') ?? '');
  if (!from || !(PAGES.has(from.hostname) || from.host === new URL(request.url).host)) return { status: 403 };
  if (!/^application\/x-www-form-urlencoded\b/i.test(request.headers.get('Content-Type') ?? '')) return { status: 415 };
  const length = request.headers.get('Content-Length');
  if (!length) return { status: 411 };
  if (Number(length) > MAX_BYTES) return { status: 413 };

  const { success } = await env.CONTACT_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') ?? '' });
  if (!success) return { status: 429 };

  const data = new URLSearchParams(await request.text());
  if (data.get('website')) return { status: 200 }; // Only a machine fills in the hidden field. It is not told.
  const fields = read(data);
  if (!fields) return { status: 400 };

  const issue = fields.kind === 'idea' ? await publish(fields, env) : {};
  try {
    await env.MAIL.send(mailOf(fields, issue.url ?? issue.reason));
  } catch (error) {
    console.error('The mail was not sent:', error?.message);
    if (!issue.url) return { status: 502 }; // With an issue the idea has arrived, and sending again would double it.
  }
  return { status: 200, issue: issue.url };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/contact') return env.ASSETS.fetch(request);
    if (request.method !== 'POST') return Response.redirect(new URL('/#member', url), 303);
    const { status, issue } = await take(request, env);
    // contact.js asks for JSON. A browser without JavaScript gets a page.
    if (request.headers.get('Accept') === 'application/json') {
      return Response.json({ issue }, { status, headers: { 'Cache-Control': 'no-store' } });
    }
    if (status === 200) return Response.redirect(new URL('/thanks', url), 303);
    const page = await env.ASSETS.fetch(new URL('/not-sent', url));
    return new Response(page.body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  },
};
