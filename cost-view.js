(() => {
  const tabs = Array.from(document.querySelectorAll('[role="tablist"] [role="tab"]'));
  function switchTab(selected) {
    for (const tab of tabs) {
      const active = tab === selected;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !active;
    }
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => switchTab(tab));
    tab.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const j = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 :
        (i + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      switchTab(tabs[j]);
      tabs[j].focus();
    });
  });

  const machines = window.comparisonCosts?.machines;
  const machine = document.getElementById('cost-machine');
  const signal = document.getElementById('cost-signal');
  const resolution = document.getElementById('input-resolution');
  const body = document.getElementById('cost-rows');
  const legend = document.getElementById('cost-budget-legend');
  if (!machines?.n100?.resolutions || !machines?.['7430u']?.resolutions) {
    document.getElementById('cost-chart').hidden = true;
    document.getElementById('cost-unavailable').hidden = false;
    legend.hidden = true;
    machine.disabled = signal.disabled = true;
    return;
  }

  const fast = 1000 / 60;
  const film = 1000 / 24;
  const budgets = [
    { fps: 60, limit: fast, style: 'cost-fast' },
    { fps: 24, limit: film, style: 'cost-film' },
  ];
  let step, end;
  const percent = time => `${100 * time / end}%`;

  function element(tag, cls, label) {
    const item = document.createElement(tag);
    if (cls) item.className = cls;
    if (label) item.textContent = label;
    return item;
  }

  function position(item, time) {
    item.style.setProperty('--at', percent(time));
    return item;
  }

  function guides(plot, labels = false, ticks = true) {
    if (ticks) {
      for (let i = 0; i <= 4; ++i) {
        const value = i * step;
        plot.append(position(element('span', 'cost-tick'), value));
        if (labels) {
          plot.append(position(element('span', 'cost-tick-label', String(value)), value));
        }
      }
    }
    for (const { limit, style } of budgets) {
      plot.append(position(element('span', `cost-guide ${style}`), limit));
    }
  }

  const header = document.getElementById('cost-plot-header');
  const axis = document.getElementById('cost-plot-axis');
  for (const { fps, limit, style } of budgets) {
    legend.append(element('span', style, `${fps} fps · ${limit.toFixed(2)} ms`));
  }

  function drawAxis() {
    const allRows = Object.values(machines[machine.value].resolutions[resolution.value]).flatMap(input => input.rows);
    const absolutePeak = Math.max(film, ...allRows.map(row => row.gpuBusyMs));
    const normalPeak = Math.max(film, ...allRows.filter(row => !row.method.startsWith('artcnn')).map(row => row.gpuBusyMs));
    const peak = absolutePeak > Math.max(250, normalPeak * 3) ? normalPeak * 1.15 : absolutePeak;
    step = Math.ceil(peak / 20) * 5;
    end = 4 * step;
    header.replaceChildren();
    guides(header, false, false);
    for (const { fps, limit, style } of budgets) {
      const label = position(element('span', `cost-budget-label ${style}`, `${fps} fps`), limit);
      label.append(element('span', '', `${limit.toFixed(2)} ms`));
      header.append(label);
    }
    axis.replaceChildren();
    guides(axis, true);
  }

  function plotBar(cell, value) {
    cell.className = 'cost-plot';
    cell.setAttribute('aria-hidden', 'true');
    guides(cell);
    const visible = Math.min(value, end);
    const bar = element('span', value > end ? 'cost-bar cost-bar-clipped' : 'cost-bar');
    bar.style.width = percent(visible);
    bar.style.setProperty('--fast-end', `${100 * Math.min(fast / visible, 1)}%`);
    bar.style.setProperty('--film-end', `${100 * Math.min(film / visible, 1)}%`);
    cell.append(bar);
  }

  function drawCosts() {
    drawAxis();
    const data = machines[machine.value];
    document.getElementById('cost-hardware').textContent = `Render cost – ${data.hardware.cpu}`;
    document.getElementById('cost-route').textContent = `${resolution.value} → 4K UHD`;
    const { rows, unavailable, fastPlaybackPending }  = data.resolutions[resolution.value][signal.value];
    body.replaceChildren();
    for (const row of [...rows].sort((a, b) => a.gpuBusyMs - b.gpuBusyMs)) {
      const tr = body.insertRow();
      tr.dataset.method = row.method;
      if (['CB1 NScale', 'CB1 NScale Fast'].includes(row.label)) tr.className = 'cost-nscale';
      const name = element('th', '', row.label);
      name.scope = 'row';
      tr.append(name);
      plotBar(tr.insertCell(), row.gpuBusyMs);
      tr.append(element('td', 'cost-value cost-gpu', row.gpuBusyMs.toFixed(row.gpuBusyMs >= 1000 ? 0 : 2)),
                element('td', 'cost-value cost-cpu', row.cpuMs.toFixed(2)));
    }
    if (fastPlaybackPending) {
      const tr = body.insertRow();
      tr.dataset.method = 'cb1-nscale-fast';
      const name = element('th', '', 'CB1 NScale Fast');
      name.scope = 'row';
      tr.append(name);
      const plot = tr.insertCell();
      plot.className = 'cost-plot';
      plot.setAttribute('aria-hidden', 'true');
      guides(plot);
      tr.append(element('td', 'cost-value cost-status', 'Not measured'),
                element('td', 'cost-value cost-cpu', '—'));
    }
    if (unavailable.some(label => label.startsWith('ArtCNN C4F32'))) {
      const tr = body.insertRow();
      tr.dataset.method = 'artcnn-c4f32';
      tr.className = 'cost-not-playable';
      const name = element('th', '', 'ArtCNN C4F32');
      name.scope = 'row';
      tr.append(name);
      const plot = tr.insertCell();
      plot.className = 'cost-plot';
      plot.setAttribute('aria-hidden', 'true');
      guides(plot);
      const bar = element('span', 'cost-bar cost-bar-unavailable');
      bar.style.width = '100%';
      plot.append(bar);
      tr.append(element('td', 'cost-value cost-status', 'Not playable'),
                element('td', 'cost-value cost-cpu', '—'));
    }
  }
  for (const control of [machine, signal, resolution]) control.addEventListener('change', drawCosts);
  drawCosts();
})();

