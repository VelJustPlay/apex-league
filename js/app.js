/* ============================================================
   Axion Point System — interactions
   Plain browser script: exposes window.ApexApp
   ============================================================ */
(function () {
  'use strict';

  var Store = window.Store;
  var UI = window.UI;
  var VIEWS = ['standings', 'breakdown', 'manage', 'races', 'tracks', 'points'];
  var pendingCelebration = null;
  var linkedFile = null;

  Store.init();

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function setView(view, pushHash, scroll) {
    if (VIEWS.indexOf(view) === -1) view = 'standings';
    VIEWS.forEach(function (name) {
      var section = document.getElementById('view-' + name);
      if (section) section.hidden = name !== view;
    });
    Array.prototype.forEach.call(document.querySelectorAll('.nav__item'), function (button) {
      var active = button.getAttribute('data-view') === view;
      button.classList.toggle('is-active', active);
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    if (pushHash !== false) {
      try {
        if (window.location.hash !== '#' + view) window.history.replaceState(null, '', '#' + view);
      } catch (err) { /* file:// may block history updates */ }
    }
    if (view === 'standings' && pendingCelebration) {
      var queued = pendingCelebration;
      pendingCelebration = null;
      requestAnimationFrame(function () { UI.celebrate(queued); });
    }
    if (scroll !== false) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function celebrateOrQueue(before) {
    if (!before) return;
    var standings = document.getElementById('view-standings');
    if (standings && !standings.hidden) {
      requestAnimationFrame(function () { UI.celebrate(before); });
      return;
    }
    if (!pendingCelebration) pendingCelebration = before;
  }

  function enterApp(view) {
    document.getElementById('startScreen').hidden = true;
    document.getElementById('appShell').hidden = false;
    document.querySelector('.topbar').hidden = false;
    document.querySelector('.footer').hidden = false;
    document.body.classList.remove('is-home');
    UI.resetCaches();
    UI.renderAll();
    syncFileButtons();
    setView(view || 'standings', true, false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function showStart() {
    pendingCelebration = null;
    UI.renderStart();
    document.getElementById('startScreen').hidden = false;
    document.getElementById('appShell').hidden = true;
    document.querySelector('.topbar').hidden = true;
    document.querySelector('.footer').hidden = true;
    document.body.classList.add('is-home');
    try {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch (err) { /* file:// may block history updates */ }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function backToLeagues() {
    if (Store.data) Store.save();
    Store.leave();
    linkedFile = null;
    showStart();
  }

  function createLeague() {
    UI.openDialog({
      title: 'Start a new league',
      submitLabel: 'Start',
      body: '<div class="form-grid">' +
        UI.field({ label: 'League name', name: 'name', placeholder: 'e.g. Friday Night League', maxlength: 48 }) +
        UI.field({ label: 'Season', name: 'season', value: 'Season 1', maxlength: 32 }) +
        '</div>' +
        '<p class="hint">The league opens with an empty grid and a 25\u201318\u201315 points scale. Everything can be changed later.</p>',
      onSubmit: function (form) {
        var values = readForm(form);
        if (!values.name) return 'Name your league.';
        Store.createLeague({ name: values.name, season: values.season || 'Season 1' });
        linkedFile = null;
        enterApp('manage');
        UI.toast(values.name + ' created \u2014 add your first team.');
      }
    });
  }

  function openSavedLeague(id) {
    if (!Store.openLeague(id)) {
      UI.toast('That league could not be opened.', 'err');
      UI.renderStart();
      return;
    }
    enterApp('standings');
    if (window.Files && window.Files.supported) {
      window.Files.restore(id).then(function (handle) {
        if (handle && Store.activeId === id) {
          linkedFile = { handle: handle, name: handle.name };
          syncFileButtons();
        }
      }).catch(function () {});
    }
  }

  function deleteSavedLeague(id) {
    var entry = Store.listLeagues().find(function (league) { return league.id === id; });
    if (!entry) return;
    UI.confirm({
      title: 'Delete league',
      message: 'Delete \u201c' + entry.name + '\u201d from this browser? Downloaded save files are not affected.',
      onConfirm: function () {
        Store.deleteLeague(id);
        if (window.Files) window.Files.forget(id);
        showStart();
        UI.toast(entry.name + ' deleted.');
      }
    });
  }

  function readForm(form) {
    var values = {};
    new FormData(form).forEach(function (value, key) {
      values[key] = typeof value === 'string' ? value.trim() : value;
    });
    return values;
  }

  function trackOptions() {
    return Store.data.tracks.map(function (track) {
      return { value: track.id, label: track.name + (track.location ? ' \u00b7 ' + track.location : '') };
    });
  }

  function findTeam(id) {
    return Store.data.teams.find(function (t) { return t.id === id; }) || null;
  }

  function findDriver(id) {
    return Store.data.drivers.find(function (d) { return d.id === id; }) || null;
  }

  function findTrack(id) {
    return Store.data.tracks.find(function (t) { return t.id === id; }) || null;
  }

  function findRace(id) {
    return Store.data.races.find(function (r) { return r.id === id; }) || null;
  }

  /* ---------- teams ---------- */

  function addTeam() {
    UI.openDialog({
      title: 'Add team',
      submitLabel: 'Create team',
      body: '<div class="form-grid">' +
        UI.field({ label: 'Team name', name: 'name', placeholder: 'e.g. Velvet Racing', maxlength: 50 }) +
        UI.field({ label: 'Manufacturer', name: 'manufacturer', placeholder: 'Any manufacturer you like', maxlength: 50, hint: 'Free text — no fixed brand list.' }) +
        UI.field({ label: 'Team colour', name: 'color', type: 'color', value: Store.nextColor() }) +
        '</div>',
      onSubmit: function (form) {
        var values = readForm(form);
        if (!values.name) return 'Give your team a name.';
        Store.addTeam(values);
        UI.renderAll();
        UI.toast(values.name + ' added to the grid.');
      }
    });
  }

  function editTeam(id) {
    var team = findTeam(id);
    if (!team) return;
    UI.openDialog({
      title: 'Edit team',
      submitLabel: 'Save changes',
      body: '<div class="form-grid">' +
        UI.field({ label: 'Team name', name: 'name', value: team.name, maxlength: 50 }) +
        UI.field({ label: 'Manufacturer', name: 'manufacturer', value: team.manufacturer, maxlength: 50 }) +
        UI.field({ label: 'Team colour', name: 'color', type: 'color', value: team.color }) +
        '</div>',
      onSubmit: function (form) {
        var values = readForm(form);
        if (!values.name) return 'Give your team a name.';
        Store.updateTeam(id, values);
        UI.renderAll();
        UI.toast('Team updated.');
      }
    });
  }

  function deleteTeam(id) {
    var team = findTeam(id);
    if (!team) return;
    var drivers = Store.data.drivers.filter(function (d) { return d.teamId === id; });
    UI.confirm({
      title: 'Delete team',
      message: 'Delete ' + team.name + '?' + (drivers.length ? ' Its ' + drivers.length + ' driver(s) become free agents.' : '') + ' Team points adjustments are removed too.',
      onConfirm: function () {
        var before = UI.snapshot();
        Store.deleteTeam(id);
        UI.renderAll();
        celebrateOrQueue(before);
        UI.toast(team.name + ' deleted.');
      }
    });
  }

  /* ---------- drivers ---------- */

  function driverForm(driver) {
    var teams = Store.data.teams;
    var options = [{ value: '', label: 'Free agent' }].concat(teams.map(function (team) {
      return { value: team.id, label: team.name + (team.manufacturer ? ' \u00b7 ' + team.manufacturer : '') };
    }));
    return '<div class="form-grid">' +
      UI.field({ label: 'Driver name', name: 'name', value: driver ? driver.name : '', placeholder: 'e.g. Alex Rivera', maxlength: 60 }) +
      UI.field({ label: 'Team', name: 'teamId', type: 'select', value: driver ? driver.teamId || '' : (teams[0] ? teams[0].id : ''), options: options }) +
      UI.field({ label: 'Car number', name: 'number', type: 'number', min: 0, max: 999, value: driver && driver.number !== null ? driver.number : '', placeholder: 'optional' }) +
      '</div>';
  }

  function addDriver() {
    UI.openDialog({
      title: 'Add driver',
      submitLabel: 'Add driver',
      body: driverForm(null),
      onSubmit: function (form) {
        var values = readForm(form);
        if (!values.name) return 'Give the driver a name.';
        Store.addDriver(values);
        UI.renderAll();
        UI.toast(values.name + ' joined the grid.');
      }
    });
  }

  function editDriver(id) {
    var driver = findDriver(id);
    if (!driver) return;
    UI.openDialog({
      title: 'Edit driver',
      submitLabel: 'Save changes',
      body: driverForm(driver),
      onSubmit: function (form) {
        var values = readForm(form);
        if (!values.name) return 'Give the driver a name.';
        Store.updateDriver(id, values);
        UI.renderAll();
        UI.toast('Driver updated.');
      }
    });
  }

  function deleteDriver(id) {
    var driver = findDriver(id);
    if (!driver) return;
    UI.confirm({
      title: 'Delete driver',
      message: 'Remove ' + driver.name + ' from the league? Their results and point adjustments are deleted too.',
      onConfirm: function () {
        var before = UI.snapshot();
        Store.deleteDriver(id);
        UI.renderAll();
        celebrateOrQueue(before);
        UI.toast(driver.name + ' removed.');
      }
    });
  }

  /* ---------- adjustments ---------- */

  function adjustPoints(kind, id) {
    var target = kind === 'team' ? findTeam(id) : findDriver(id);
    if (!target) return;
    var team = kind === 'driver' ? findTeam(target.teamId) : null;
    UI.openDialog({
      title: 'Adjust points \u00b7 ' + target.name,
      submitLabel: 'Apply points',
      body: '<p class="hint">Positive numbers add points, negative numbers deduct them. This sits outside the race results.</p>' +
        '<div class="form-grid">' +
        UI.field({ label: 'Points (+ or \u2212)', name: 'points', type: 'number', step: 0.5, placeholder: 'e.g. -5' }) +
        UI.field({ label: 'Reason', name: 'reason', maxlength: 80, placeholder: kind === 'team' ? 'e.g. Garage infringement' : 'e.g. Engine penalty' }) +
        '</div>' + (team ? '<p class="hint">Driver adjustments also count toward ' + UI.escapeHtml(team.name) + ' in the WCC.</p>' : ''),
      onSubmit: function (form) {
        var values = readForm(form);
        var points = Number(values.points);
        if (!values.points || !Number.isFinite(points) || points === 0) return 'Enter a non-zero number of points.';
        var before = UI.snapshot();
        Store.addAdjustment(kind, id, points, values.reason);
        UI.renderAll();
        celebrateOrQueue(before);
        UI.toast((points > 0 ? '+' : '') + points + ' pts applied to ' + target.name + '.');
      }
    });
  }

  function deleteAdjustment(kind, id) {
    var list = kind === 'team' ? Store.data.teamAdjustments : Store.data.driverAdjustments;
    var adjustment = list.find(function (a) { return a.id === id; });
    if (!adjustment) return;
    UI.confirm({
      title: 'Remove adjustment',
      message: 'Remove this ' + (adjustment.points > 0 ? '+' : '') + adjustment.points + ' point adjustment? Standings will be recalculated.',
      onConfirm: function () {
        var before = UI.snapshot();
        Store.deleteAdjustment(kind, id);
        UI.renderAll();
        celebrateOrQueue(before);
        UI.toast('Adjustment removed.');
      }
    });
  }

  /* ---------- tracks ---------- */

  function addTrack() {
    UI.openDialog({
      title: 'Add track',
      submitLabel: 'Add track',
      body: '<div class="form-grid">' +
        UI.field({ label: 'Track name', name: 'name', placeholder: 'e.g. Midnight Coast Circuit', maxlength: 60 }) +
        UI.field({ label: 'Location', name: 'location', placeholder: 'optional', maxlength: 60 }) +
        '</div>',
      onSubmit: function (form) {
        var values = readForm(form);
        if (!values.name) return 'Give the track a name.';
        Store.addTrack(values);
        UI.renderAll();
        UI.toast(values.name + ' added to the calendar.');
      }
    });
  }

  function editTrack(id) {
    var track = findTrack(id);
    if (!track) return;
    UI.openDialog({
      title: 'Edit track',
      submitLabel: 'Save changes',
      body: '<div class="form-grid">' +
        UI.field({ label: 'Track name', name: 'name', value: track.name, maxlength: 60 }) +
        UI.field({ label: 'Location', name: 'location', value: track.location, maxlength: 60 }) +
        '</div>',
      onSubmit: function (form) {
        var values = readForm(form);
        if (!values.name) return 'Give the track a name.';
        Store.updateTrack(id, values);
        UI.renderAll();
        UI.toast('Track updated.');
      }
    });
  }

  function deleteTrack(id) {
    var track = findTrack(id);
    if (!track) return;
    var rounds = Store.data.races.filter(function (r) { return r.trackId === id; }).length;
    UI.confirm({
      title: 'Delete track',
      message: rounds
        ? 'Delete ' + track.name + ' and its ' + rounds + ' round(s), including every result?'
        : 'Delete ' + track.name + ' from the calendar?',
      onConfirm: function () {
        var before = UI.snapshot();
        Store.deleteTrack(id);
        UI.renderAll();
        celebrateOrQueue(before);
        UI.toast(track.name + ' deleted.');
      }
    });
  }

  /* ---------- races ---------- */

  function raceForm(race) {
    var options = trackOptions();
    return '<div class="form-grid">' +
      UI.field({ label: 'Race name', name: 'name', value: race ? race.name : (Store.data.tracks[0] ? Store.data.tracks[0].name + ' Grand Prix' : 'Grand Prix'), maxlength: 60 }) +
      UI.field({ label: 'Track', name: 'trackId', type: 'select', value: race ? race.trackId : (options[0] ? options[0].value : ''), options: options }) +
      UI.field({ label: 'Date', name: 'date', type: 'date', value: race ? race.date : Store.today() }) +
      '</div>';
  }

  function addRace() {
    if (!Store.data.tracks.length) {
      UI.toast('Add a track before creating a race.', 'err');
      setView('tracks');
      return;
    }
    UI.openDialog({
      title: 'Add race',
      submitLabel: 'Create round',
      body: raceForm(null),
      onSubmit: function (form) {
        var values = readForm(form);
        if (!values.name) return 'Give the race a name.';
        if (!values.trackId) return 'Pick a track.';
        Store.addRace(values);
        UI.renderAll();
        setView('races');
        UI.toast('Round added. Open “Results” to score it.');
      }
    });
  }

  function editRace(id) {
    var race = findRace(id);
    if (!race) return;
    if (!Store.data.tracks.length) {
      UI.toast('Add a track first.', 'err');
      return;
    }
    UI.openDialog({
      title: 'Edit race',
      submitLabel: 'Save changes',
      body: raceForm(race),
      onSubmit: function (form) {
        var values = readForm(form);
        if (!values.name) return 'Give the race a name.';
        Store.updateRace(id, values);
        UI.renderAll();
        UI.toast('Race updated.');
      }
    });
  }

  function deleteRace(id) {
    var race = findRace(id);
    if (!race) return;
    UI.confirm({
      title: 'Delete race',
      message: 'Delete ' + race.name + ' and its results? Championship points will be recalculated.',
      onConfirm: function () {
        var before = UI.snapshot();
        Store.deleteRace(id);
        UI.renderAll();
        celebrateOrQueue(before);
        UI.toast(race.name + ' deleted.');
      }
    });
  }

  function resultRows(race) {
    var positions = {};
    var overrides = {};
    race.results.forEach(function (res) {
      positions[res.driverId] = res.position;
      if (res.points !== undefined && res.points !== null) overrides[res.driverId] = res.points;
    });
    return Store.compute().drivers.map(function (driver) {
      var position = positions[driver.id];
      var points = overrides[driver.id] !== undefined
        ? overrides[driver.id]
        : (position ? Store.pointsFor(position) : '');
      return '<div class="result-row" style="--team:' + UI.escapeHtml(driver.color) + '">' +
        '<input class="result-row__pos" type="number" min="1" max="99" inputmode="numeric" data-driver-id="' + UI.escapeHtml(driver.id) + '" value="' + (position || '') + '" aria-label="Finishing position for ' + UI.escapeHtml(driver.name) + '">' +
        '<div class="result-row__who"><i class="dot" style="--c:' + UI.escapeHtml(driver.color) + '"></i>' +
        '<div style="min-width:0"><strong>' + UI.escapeHtml(driver.name) + '</strong>' +
        '<span>' + UI.escapeHtml(driver.team ? driver.team.name : 'Free agent') + '</span></div></div>' +
        '<label class="result-row__pts"><input type="number" min="0" step="0.5" inputmode="decimal" data-points-for="' + UI.escapeHtml(driver.id) + '" value="' + (points === '' ? '' : UI.escapeHtml(points)) + '" aria-label="Points for ' + UI.escapeHtml(driver.name) + '"><span>pts</span></label>' +
        '<svg class="car result-row__car"><use href="#f1-car"/></svg>' +
        '</div>';
    }).join('');
  }

  function syncResultPoints(positionInput) {
    var row = positionInput.closest('.result-row');
    var pointsInput = row ? row.querySelector('input[data-points-for]') : null;
    if (!pointsInput) return;
    var position = Number(positionInput.value);
    pointsInput.value = positionInput.value && Number.isFinite(position) && position >= 1
      ? Store.pointsFor(Math.round(position))
      : '';
  }

  function syncAllResultPoints() {
    Array.prototype.forEach.call(document.querySelectorAll('#modalBody input[data-driver-id]'), syncResultPoints);
  }

  function fillByStandings() {
    var ranks = new Map();
    Store.compute().drivers.forEach(function (driver, index) { ranks.set(driver.id, index + 1); });
    Array.prototype.forEach.call(document.querySelectorAll('#modalBody input[data-driver-id]'), function (input) {
      input.value = ranks.get(input.getAttribute('data-driver-id')) || '';
    });
    syncAllResultPoints();
  }

  function clearPositions() {
    Array.prototype.forEach.call(document.querySelectorAll('#modalBody input[data-driver-id]'), function (input) {
      input.value = '';
    });
    syncAllResultPoints();
  }

  function editResults(id) {
    var race = findRace(id);
    if (!race) return;
    if (!Store.data.drivers.length) {
      UI.toast('Add drivers before entering results.', 'err');
      setView('manage');
      return;
    }
    UI.openDialog({
      title: 'Results \u00b7 ' + race.name,
      submitLabel: 'Save results',
      body: '<p class="hint">Type a finishing position for each driver. Leave a field empty for DNF or DNS. Points fill in from your scale and can be overridden per driver for this race.</p>' +
        '<div class="row-actions">' +
        '<button class="btn btn--sm btn--ghost" type="button" data-fill-order>Fill by current standings</button>' +
        '<button class="btn btn--sm btn--ghost" type="button" data-clear-positions>Clear all</button>' +
        '</div>' +
        '<div class="results-grid">' + resultRows(race) + '</div>',
      onSubmit: function (form) {
        var inputs = form.querySelectorAll('input[data-driver-id]');
        var used = {};
        var results = [];
        for (var i = 0; i < inputs.length; i++) {
          var input = inputs[i];
          var raw = input.value.trim();
          if (!raw) continue;
          var position = Number(raw);
          if (!Number.isInteger(position) || position < 1 || position > 99) {
            return 'Positions must be whole numbers from 1 to 99.';
          }
          if (used[position]) return 'Two drivers cannot share P' + position + '.';
          used[position] = true;
          var entry = { driverId: input.getAttribute('data-driver-id'), position: position };
          var row = input.closest('.result-row');
          var pointsInput = row ? row.querySelector('input[data-points-for]') : null;
          var rawPoints = pointsInput ? pointsInput.value.trim() : '';
          if (rawPoints !== '') {
            var customPoints = Number(rawPoints);
            if (!Number.isFinite(customPoints) || customPoints < 0) return 'Race points must be zero or more.';
            if (customPoints !== Store.pointsFor(position)) entry.points = customPoints;
          }
          results.push(entry);
        }
        results.sort(function (a, b) { return a.position - b.position; });

        var before = UI.snapshot();
        Store.setResults(id, results);
        UI.renderAll();
        pendingCelebration = null;
        setView('standings');
        requestAnimationFrame(function () {
          UI.celebrate(before);
          UI.toast(results.length
            ? race.name + ' scored \u2014 standings updated.'
            : 'Results cleared for ' + race.name + '.');
        });
      }
    });
  }

  /* ---------- points system ---------- */

  function changePoints(index, value) {
    var points = Math.max(0, Number(value) || 0);
    Store.data.points[index] = points;
    Store.save();
    UI.renderAll();
    UI.toast('P' + (index + 1) + ' now scores ' + points + ' pts.');
  }

  function addPointsRow() {
    Store.data.points.push(0);
    Store.save();
    UI.renderAll();
    UI.toast('P' + Store.data.points.length + ' added — set its points.');
  }

  function removePointsRow() {
    if (Store.data.points.length <= 1) {
      UI.toast('Keep at least one scoring position.', 'err');
      return;
    }
    Store.data.points.pop();
    Store.save();
    UI.renderAll();
    UI.toast('Last scoring position removed.');
  }

  /* ---------- points image ---------- */

  function openImageDialog() {
    if (!Store.data) return;
    if (!Store.data.drivers.length) {
      UI.toast('Add at least one driver before saving an image.', 'err');
      return;
    }
    UI.openDialog({
      title: 'Save points as an image',
      submitLabel: 'Close',
      body: '<p class="hint">Export the current drivers\u2019 and constructors\u2019 standings as a shareable picture.</p>' +
        '<div class="format-grid">' +
        '<button class="format-card" type="button" data-act="export-image" data-format="png"><strong>PNG</strong><span>Sharpest quality \u2014 best for sharing or editing.</span></button>' +
        '<button class="format-card" type="button" data-act="export-image" data-format="jpg"><strong>JPG</strong><span>Smaller file \u2014 handy for chats and social posts.</span></button>' +
        '</div>',
      onSubmit: function () {}
    });
  }

  function exportImage(format) {
    var dlg = document.getElementById('modal');
    if (dlg && dlg.open) dlg.close();
    if (!Store.data) return;
    if (!window.StandingsImage) {
      UI.toast('Image export is unavailable in this browser.', 'err');
      return;
    }
    window.StandingsImage.save(format).then(function (name) {
      UI.toast('Image saved as ' + name + '.');
    }).catch(function (err) {
      if (err && err.message === 'No drivers to draw.') {
        UI.toast('Add at least one driver before saving an image.', 'err');
      } else {
        UI.toast('Could not create the image.', 'err');
      }
    });
  }

  /* ---------- files & league ---------- */

  function downloadLeague() {
    if (!Store.data) return;
    var blob = new Blob([Store.exportJSON()], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = window.Files ? window.Files.fileName(Store.data.league.name) : 'axion-point-system.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
  }

  function syncFileButtons() {
    var isLinked = !!linkedFile;
    ['updateFileBtn', 'updateFileBtn2'].forEach(function (id) {
      var button = document.getElementById(id);
      if (!button) return;
      button.classList.toggle('is-linked', isLinked);
      button.title = isLinked
        ? 'Write changes into ' + linkedFile.name
        : 'Save to a file, then update that same file';
    });
    var info = document.getElementById('linkedFileInfo');
    if (info) {
      info.textContent = isLinked
        ? 'Linked file: ' + linkedFile.name + ' — Update file writes into it.'
        : 'No file linked yet — Save as file to choose one.';
    }
  }

  async function saveFile() {
    if (!Store.data) return;
    if (window.Files && window.Files.supported) {
      try {
        var handle = await window.Files.pickSave(Store.data.league.name);
        await window.Files.write(handle, Store.exportJSON());
        linkedFile = { handle: handle, name: handle.name };
        if (Store.activeId) await window.Files.remember(Store.activeId, handle);
        syncFileButtons();
        UI.toast('Saved to ' + handle.name + '. Use Update file to write changes into it.');
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        UI.toast('The file picker was unavailable, so a copy was downloaded.', 'err');
      }
    }
    downloadLeague();
    UI.toast('League downloaded as a new file.');
  }

  async function updateFile() {
    if (!Store.data) return;
    if (!window.Files || !window.Files.supported) {
      UI.toast('This browser cannot overwrite files, so a new copy will download.', 'err');
      saveFile();
      return;
    }
    var handle = linkedFile ? linkedFile.handle : null;
    if (!handle && Store.activeId) {
      handle = await window.Files.restore(Store.activeId);
    }
    if (!handle) {
      saveFile();
      return;
    }
    try {
      await window.Files.write(handle, Store.exportJSON());
      linkedFile = { handle: handle, name: handle.name };
      if (Store.activeId) await window.Files.remember(Store.activeId, handle);
      syncFileButtons();
      UI.toast('Updated ' + handle.name + ' in place.');
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      if (err && err.name === 'NotFoundError') {
        linkedFile = null;
        if (Store.activeId) window.Files.forget(Store.activeId);
        syncFileButtons();
        UI.toast('That file no longer exists. Use Save file to choose a new one.', 'err');
        return;
      }
      UI.toast('Could not write to ' + (handle.name || 'the file') + '. Allow write access or use Save file.', 'err');
    }
  }

  function handlePickedFile(text, label, handle) {
    var result = Store.importLeague(text);
    if (!result.ok) {
      UI.toast(result.error, 'err');
      return;
    }
    pendingCelebration = null;
    linkedFile = handle ? { handle: handle, name: handle.name } : null;
    if (handle && Store.activeId) window.Files.remember(Store.activeId, handle);
    enterApp('standings');
    UI.toast('Opened ' + label + '.');
  }

  async function openFilePicker() {
    if (window.Files && window.Files.supported) {
      try {
        var picked = await window.Files.pickOpen();
        handlePickedFile(picked.text, picked.name, picked.handle);
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        UI.toast('The native file picker was blocked — choose a file instead.', 'err');
        $('#fileInput').click();
        return;
      }
    }
    $('#fileInput').click();
  }

  function loadFile(file) {
    if (!file) return;
    file.text().then(function (text) {
      handlePickedFile(text, file.name, null);
    }).catch(function () {
      UI.toast('Could not read that file.', 'err');
    });
  }

  /* ---------- actions ---------- */

  function handleAction(action, id, element) {
    switch (action) {
      case 'add-driver': return addDriver();
      case 'edit-driver': return editDriver(id);
      case 'delete-driver': return deleteDriver(id);
      case 'adjust-driver': return adjustPoints('driver', id);
      case 'add-team': return addTeam();
      case 'edit-team': return editTeam(id);
      case 'delete-team': return deleteTeam(id);
      case 'adjust-team': return adjustPoints('team', id);
      case 'delete-adjustment': return deleteAdjustment(element.getAttribute('data-kind'), id);
      case 'add-track': return addTrack();
      case 'edit-track': return editTrack(id);
      case 'delete-track': return deleteTrack(id);
      case 'add-race': return addRace();
      case 'edit-race': return editRace(id);
      case 'delete-race': return deleteRace(id);
      case 'results-race': return editResults(id);
      case 'add-points-row': return addPointsRow();
      case 'remove-points-row': return removePointsRow();
      case 'save-image': return openImageDialog();
      case 'export-image': return exportImage(element.getAttribute('data-format') || 'png');
      case 'create-league': return createLeague();
      case 'open-league': return openSavedLeague(id);
      case 'delete-league': return deleteSavedLeague(id);
      case 'back-to-leagues': return backToLeagues();
      default: return null;
    }
  }

  /* ---------- wiring ---------- */

  document.addEventListener('click', function (event) {
    var navButton = event.target.closest('.nav__item');
    if (navButton) {
      setView(navButton.getAttribute('data-view'));
      return;
    }

    var goButton = event.target.closest('[data-go]');
    if (goButton) {
      setView(goButton.getAttribute('data-go'));
      return;
    }

    var actionButton = event.target.closest('[data-act]');
    if (actionButton) {
      handleAction(actionButton.getAttribute('data-act'), actionButton.getAttribute('data-id'), actionButton);
      return;
    }

    if (event.target.closest('[data-modal-close]')) {
      $('#modal').close();
      return;
    }

    var swatch = event.target.closest('[data-color]');
    if (swatch) {
      var colorInput = document.getElementById('field_' + swatch.getAttribute('data-color-target'));
      if (colorInput) colorInput.value = swatch.getAttribute('data-color');
      return;
    }

    if (event.target.closest('[data-fill-order]')) { fillByStandings(); return; }
    if (event.target.closest('[data-clear-positions]')) { clearPositions(); return; }
  });

  document.addEventListener('change', function (event) {
    var pointsInput = event.target.closest('#pointsGrid input[data-pos]');
    if (pointsInput) {
      changePoints(Number(pointsInput.getAttribute('data-pos')), pointsInput.value);
    }
  });

  document.addEventListener('input', function (event) {
    if (event.target.closest('#modalBody')) {
      if (event.target.matches('input[data-driver-id]')) syncResultPoints(event.target);
      return;
    }
    if (event.target.id === 'leagueName') {
      Store.data.league.name = event.target.value.trim() || 'My Racing League';
      Store.save();
      UI.renderChrome();
    } else if (event.target.id === 'leagueSeason') {
      Store.data.league.season = event.target.value.trim() || 'Season 1';
      Store.save();
      UI.renderChrome();
    }
  });

  $('#saveBtn').addEventListener('click', saveFile);
  $('#saveBtn2').addEventListener('click', saveFile);
  $('#updateFileBtn').addEventListener('click', updateFile);
  $('#updateFileBtn2').addEventListener('click', updateFile);
  $('#loadBtn').addEventListener('click', openFilePicker);
  $('#loadBtn2').addEventListener('click', openFilePicker);
  $('#fileInput').addEventListener('change', function () {
    var file = this.files && this.files[0];
    this.value = '';
    loadFile(file);
  });
  $('#uploadLeagueBtn').addEventListener('click', openFilePicker);
  $('#startFileInput').addEventListener('change', function () {
    var file = this.files && this.files[0];
    this.value = '';
    loadFile(file);
  });

  window.addEventListener('hashchange', function () {
    if (!Store.data) return;
    setView(window.location.hash.replace('#', ''), false);
  });

  window.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && $('#modal').open) $('#modal').close();
  });

  /* ---------- boot ---------- */

  showStart();

  window.ApexApp = {
    setView: setView,
    saveFile: saveFile
  };
})();
