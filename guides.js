dhybridrPage.mount(function initGuide(signal) {
  // On a direct visit the controller loads in the head. A routed visit already has its guide markup.
  if (document.readyState === 'loading') {
    document.addEventListener('readystatechange', () => initGuide(signal), { once: true, signal });
    return;
  }

  const machines = {
    midway3: { name: 'Midway3', targets: ['cpu', 'gpu'] },
    midway2: { name: 'Midway2', targets: ['cpu'] },
    aurora:  { name: 'Aurora', targets: ['cpu', 'gpu'] },
    frontier: { name: 'Frontier', targets: ['cpu', 'gpu'] },
    polaris: { name: 'Polaris', targets: ['cpu', 'gpu'] },
    local:   { name: 'Local', targets: ['cpu'] }
  };
  const picker = document.querySelector('.machines');
  const targetPicker = document.querySelector('.build-target');
  const select = document.createElement('select');
  const guideFiles = ['documentation.html', 'install.html', 'first-run.html', 'hybrid-equations.html'];
  const jobLink = document.querySelector('#job-download');
  let downloadUrl;
  signal.addEventListener('abort', () => {
    if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  }, { once: true });

  function content(key, mode) {
    const { name } = machines[key];
    const local = key === 'local';
    const recipe = (local ? 'local-gcc' : key) + '-2d-' + mode;
    const executable = 'build-' + recipe + '/dHybridR';
    const run = '../' + executable + ' ../input/input > run.log 2>&1';
    const target = mode.toUpperCase();
    let build = 'just ' + recipe;
    if (key === 'midway2') {
      build = "DH_EXTRA_CMAKE_FLAGS='-DCMAKE_CXX_STANDARD=11 -DCMAKE_CXX_STANDARD_REQUIRED=ON' " + '\\' + '\n  just ' + recipe;
    }

    const values = {
      name, target, build,
      check: 'test -x ' + executable + ' && echo "Executable ready"',
      checkResult: '“Executable ready” means the compiled file exists and is marked as runnable.',
      launchTitle: local ? 'Run the example' : 'Submit the job'
    };
    if (local) {
      values.launch = 'mpiexec -n 1 ' + run;
      return values;
    }
    return { ...values, ...clusterJob(key, mode, run) };
  }

  function choose(key, requestedTarget) {
    const targets = machines[key]?.targets || [];
    const target = targets.includes(requestedTarget) ? requestedTarget : targets[0];
    function updateSelection(url) {
      if (key) url.searchParams.set('machine', key);
      else url.searchParams.delete('machine');
      if (target) url.searchParams.set('target', target);
      else url.searchParams.delete('target');
    }
    const url = new URL(location.href);
    updateSelection(url);
    // File previews can restrict history. Guide links still carry the choice.
    try { dhybridrPage.replaceURL(url); } catch {}
    for (const link of document.querySelectorAll('a[href]')) {
      const destination = new URL(link.href);
      if (destination.origin !== url.origin || !guideFiles.includes(destination.pathname.split('/').pop())) continue;
      if (link.getAttribute('href').startsWith('#')) continue;
      updateSelection(destination);
      link.href = destination.href;
    }
    if (!picker) return;

    const values = target ? content(key, target) : { launchTitle: 'Launch the example' };
    select.value = key;
    for (const input of picker.querySelectorAll('input')) input.checked = input.value === key;
    targetPicker.hidden = !key;
    for (const input of targetPicker.querySelectorAll('input')) {
      input.disabled = !targets.includes(input.value);
      input.parentElement.hidden = input.disabled;
      input.checked = input.value === target;
    }
    for (const node of document.querySelectorAll('[data-text]')) {
      node.textContent = values[node.dataset.text] || '';
    }
    for (const node of document.querySelectorAll('[data-for]')) {
      const matches = node.dataset.for.split(' ');
      node.hidden = !target || (!matches.includes(key) && !matches.includes(key + '-' + target));
    }
    for (const block of document.querySelectorAll('.machine-command')) block.hidden = !target;
    const hint = document.querySelector('[data-selection-hint]');
    if (hint) hint.hidden = Boolean(target);

    if (jobLink) {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      downloadUrl = undefined;
      jobLink.removeAttribute('href');
      jobLink.removeAttribute('download');
      jobLink.textContent = 'the job script';
      if (values.script) {
        downloadUrl = URL.createObjectURL(new Blob([values.script + '\n'], { type: 'text/plain' }));
        jobLink.href = downloadUrl;
        jobLink.download = jobLink.textContent = values.filename;
      }
    }
  }

  // The equations guide carries the selection in its breadcrumb without rendering a picker.
  if (!picker) { restore(); return; }

  select.setAttribute('aria-labelledby', 'machine-label');
  picker.append(select);

  function addChoice(group, name, key, text) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = name;
    input.value = key;
    const caption = document.createElement('span');
    caption.textContent = text;
    label.append(input, caption);
    group.append(label);
  }
  const placeholder = new Option('Choose machine', '');
  placeholder.disabled = true;
  placeholder.hidden = true;
  select.add(placeholder);
  for (const [key, machine] of Object.entries(machines)) {
    select.add(new Option(machine.name, key));
    addChoice(picker, 'machine', key, machine.name);
  }
  for (const target of ['cpu', 'gpu']) addChoice(targetPicker, 'target', target, target.toUpperCase());
  picker.hidden = false;
  picker.addEventListener('change', event => {
    choose(event.target.value, targetPicker.querySelector('input:checked')?.value);
  }, { signal });
  targetPicker.addEventListener('change', event => choose(select.value, event.target.value), { signal });

  function restore() {
    const query = new URLSearchParams(location.search);
    const requested = query.get('machine');
    const machine = location.hash === '#local' && !requested ? 'local' : requested;
    const key = Object.hasOwn(machines, machine) ? machine : (picker?.dataset.defaultMachine || '');
    choose(key, query.get('target'));
  }
  restore();
  window.addEventListener('pageshow', event => { if (event.persisted) restore(); }, { signal });

  for (const code of document.querySelectorAll('.guide pre > code')) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'copy-code';
    button.title = 'Copy code';
    button.setAttribute('aria-label', 'Copy code');
    button.innerHTML = '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg>';
    const feedback = document.createElement('span');
    feedback.className = 'copy-feedback';
    feedback.setAttribute('role', 'status');
    code.parentElement.classList.add('copyable');
    code.after(button, feedback);

    let clearFeedback;
    signal.addEventListener('abort', () => clearTimeout(clearFeedback), { once: true });
    button.addEventListener('click', async () => {
      const text = code.textContent;
      let copied = false;
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        if (signal.aborted || code.textContent !== text) return;
        const selection = window.getSelection();
        selection.selectAllChildren(code);
        try { copied = document.execCommand('copy'); } catch {}
        if (copied) selection.removeAllRanges();
      }
      if (signal.aborted || code.textContent !== text) return;
      feedback.textContent = copied ? 'Copied' : 'Text selected. Use your device’s Copy command.';
      clearTimeout(clearFeedback);
      clearFeedback = setTimeout(() => { feedback.textContent = ''; }, copied ? 1600 : 5000);
    }, { signal });
  }
});
