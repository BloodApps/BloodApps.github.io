// Run with: node --test worker/*.test.mjs
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import worker, { issueOf } from './index.js';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const JOIN = { form: 'join', github: 'octocat', email: 'cat@example.com', work: 'Docs\nand tests', rules: 'yes' };
const IDEA = { form: 'idea', app: 'BloodNotes', email: 'cat@example.com', problem: 'Notes get lost.', help: 'yes' };

/** Sends a form to the Worker and gives back what happened. */
async function send(fields, { headers = {}, env = {}, mailFails = false, allowed = true } = {}) {
  const mails = [];
  const body = new URLSearchParams(fields).toString();
  const answer = await worker.fetch(new Request('https://bloodapps.org/contact', {
    method: 'POST',
    body,
    headers: {
      Origin: 'https://bloodapps.org', Accept: 'application/json', 'Content-Length': String(body.length),
      'Content-Type': 'application/x-www-form-urlencoded', ...headers,
    },
  }), {
    ASSETS: { fetch: async () => new Response('page') },
    CONTACT_LIMIT: { limit: async () => ({ success: allowed }) },
    MAIL: { send: async (mail) => { if (mailFails) throw new Error('down'); mails.push(mail); } },
    ...env,
  });
  return { answer, mails };
}

/** Stands in for GitHub. */
function github(status = 201) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, ...JSON.parse(init.body) });
    return Response.json({ html_url: 'https://github.com/x/1' }, { status });
  };
  return calls;
}
const withToken = { env: { GITHUB_TOKEN: 'test' } };

test('a request to join is mailed and never public', async () => {
  const calls = github();
  const { answer, mails } = await send(JOIN, withToken);
  assert.equal(answer.status, 200);
  assert.equal(calls.length, 0);
  assert.equal(mails[0].subject, 'Ask to join: octocat');
  assert.equal(mails[0].replyTo, 'cat@example.com');
  assert.match(mails[0].text, /Docs\nand tests/);
});

test('an idea is mailed and becomes an issue without the address', async () => {
  const calls = github();
  const { answer, mails } = await send({ ...IDEA, problem: 'Ask me at cat@example.com' }, withToken);
  assert.deepEqual(await answer.json(), { issue: 'https://github.com/x/1' });
  assert.equal(calls.length, 1);
  assert.doesNotMatch(JSON.stringify(calls), /cat@example/);
  assert.match(mails[0].text, /Issue: https:\/\/github\.com\/x\/1/);
  assert.match(mails[0].text, /Email: cat@example\.com/);
});

test('an idea still arrives when there can be no issue', async () => {
  assert.match((await send(IDEA)).mails[0].text, /GITHUB_TOKEN is missing/);
  github(401);
  assert.match((await send(IDEA, withToken)).mails[0].text, /GitHub answered 401/);
  const calls = github();
  const many = await send({ ...IDEA, problem: 'http://a.example http://b.example www.c.example' }, withToken);
  assert.equal(calls.length, 0);
  assert.match(many.mails[0].text, /too many links/);
});

test('a failed mail is only hidden when the issue exists', async () => {
  github();
  assert.equal((await send(JOIN, { mailFails: true })).answer.status, 502);
  assert.equal((await send(IDEA, { mailFails: true })).answer.status, 502);
  assert.equal((await send(IDEA, { ...withToken, mailFails: true })).answer.status, 200);
});

test('the text of an idea cannot leave its code block or mention anybody', () => {
  const { title, body } = issueOf({ app: '@team App', problem: 'a\n```\n@octocat ![x](http://x.example)', help: '' });
  assert.equal(title, 'App idea: team App');
  assert.ok(body.startsWith('````text\na\n```\n@octocat'));
  assert.ok(body.includes('\n````\n\n_Sent with'));
});

test('wrong forms are refused', async () => {
  const cases = [
    [{ ...JOIN, github: '' }], [{ ...JOIN, github: 'a/../b' }], [{ ...JOIN, rules: '' }], [{ ...JOIN, form: 'x' }],
    [{ ...JOIN, form: 'toString' }], [{ ...JOIN, email: 'a@b.example\r\nBcc: c@d.example' }], [{ ...IDEA, problem: 'x'.repeat(2001) }],
  ];
  for (const [fields] of cases) {
    const { answer, mails } = await send(fields);
    assert.equal(answer.status, 400, JSON.stringify(fields).slice(0, 80));
    assert.equal(mails.length, 0);
  }
});

test('the name of an app always starts with Blood', async () => {
  for (const [typed, name] of [['notes', 'BloodNotes'], ['BloodNotes', 'BloodNotes'], ['blood notes', 'BloodNotes'], ['Blood', '-'], ['', '-']]) {
    const { mails } = await send({ ...IDEA, app: typed });
    assert.match(mails[0].text, new RegExp(`^App: ${name}\n`), typed);
  }
});

test('line breaks cannot reach the subject', async () => {
  const { mails } = await send({ ...IDEA, app: 'A\r\nBcc: x' });
  assert.equal(mails[0].subject, 'App idea: BloodA Bcc: x');
});

test('other pages, large bodies and too many forms are refused', async () => {
  const refused = async (status, options) => {
    const { answer, mails } = await send(JOIN, options);
    assert.equal(answer.status, status);
    assert.equal(mails.length, 0);
  };
  await refused(403, { headers: { Origin: 'https://evil.example' } });
  await refused(403, { headers: { Origin: 'null' } });
  await refused(415, { headers: { 'Content-Type': 'text/plain' } });
  await refused(413, { headers: { 'Content-Length': '20001' } });
  await refused(429, { allowed: false });
});

test('the hidden field catches machines without telling them', async () => {
  const { answer, mails } = await send({ ...JOIN, website: 'x' });
  assert.equal(answer.status, 200);
  assert.equal(mails.length, 0);
});

test('without JavaScript the answer is a page', async () => {
  const good = await send(JOIN, { headers: { Accept: 'text/html' } });
  assert.equal(good.answer.status, 303);
  assert.equal(good.answer.headers.get('Location'), 'https://bloodapps.org/thanks');
  const bad = await send({}, { headers: { Accept: 'text/html' } });
  assert.equal(bad.answer.status, 400);
  assert.equal(await bad.answer.text(), 'page');
});
