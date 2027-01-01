// Sends the two forms of the start page without leaving it, and lets Bloody say thank you. Without this file, and on
// other addresses than bloodapps.org, the browser sends the form itself and shows the page thanks.html.

const THANKS = {
  join: 'Your message is on its way. The maintainer reads it and sends you an invitation on GitHub. That can take a few days.',
  idea: 'Your idea is on its way. The maintainer reads every one. An answer can take a few days.',
};
const PROBLEMS = {
  400: 'Please check the form. Something is missing or not in the right format.',
  429: 'That was a bit fast. Please wait a minute and try again.',
};
const OTHER = 'That did not work, and nothing was sent. Please try again later, or write to info@bloodapps.org.';

/** Puts the thank you in place of the form. `issue` is the address of the public issue, if there is one. */
function thank(form, issue) {
  const kind = form.elements.form.value;
  const box = document.createElement('div');
  box.className = 'sent';
  box.tabIndex = -1;
  box.innerHTML = `<div class="bloody" data-bloody="sent-${kind}" data-mood="love" aria-hidden="true"></div><h2>Thank you!</h2><p></p>`;
  box.querySelector('p').textContent = THANKS[kind];
  if (issue?.startsWith('https://github.com/')) {
    const link = document.createElement('a');
    link.href = issue;
    link.textContent = 'See your idea on GitHub';
    box.append(link);
  }
  form.replaceChildren(box);
  box.focus({ preventScroll: true }); // Screen readers go on reading here.
  window.BloodyWeb?.refresh();
}

for (const form of document.querySelectorAll('form.door')) {
  if (new URL(form.action).origin !== location.origin) continue;
  const button = form.querySelector('button'), problem = form.querySelector('.problem');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    button.disabled = true;
    problem.hidden = true;
    let status = 0, answer;
    try {
      const response = await fetch(form.action, { method: 'POST', headers: { Accept: 'application/json' }, body: new URLSearchParams(new FormData(form)) });
      status = response.status;
      if (response.ok) answer = await response.json();
    } catch { /* No connection: status or answer is missing. */ }
    button.disabled = false;
    if (answer) return thank(form, answer.issue);
    problem.textContent = PROBLEMS[status] ?? OTHER;
    problem.hidden = false;
  });
}
