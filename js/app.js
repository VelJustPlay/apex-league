/* ============================================================
   Apex League — interactions
   Plain browser script: exposes window.ApexApp
   ============================================================ */
(function () {
  'use strict';

  var Store = window.Store;
  var UI = window.UI;
  var VIEWS = ['standings', 'breakdown', 'manage', 'races', 'tracks', 'points'];
  var pendingCelebration = null;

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
    race.results.forEach(function (res) { positions[res.driverId] = res.position; });
    return Store.compute().drivers.map(function (driver) {
      var value = positions[driver.id] ? String(positions[driver.id]) : '';
      return '<div class="result-row" style="--team:' + UI.escapeHtml(driver.color) + '">' +
        '<input class="result-row__pos" type="number" min="1" max="99" inputmode="numeric" data-driver-id="' + UI.escapeHtml(driver.id) + '" value="' + value + '" aria-label="Finishing position for ' + UI.escapeHtml(driver.name) + '">' +
        '<div class="result-row__who"><i class="dot" style="--c:' + UI.escapeHtml(driver.color) + '"></i>' +
        '<div style="min-width:0"><strong>' + UI.escapeHtml(driver.name) + '</strong>' +
        '<span>' + UI.escapeHtml(driver.team ? driver.team.name : 'Free agent') + '</span></div></div>' +
        '<span class="result-row__preview" data-preview></span>' +
        '<svg class="car result-row__car"><use href="#f1-car"/></svg>' +
        '</div>';
    }).join('');
  }

  function updateResultPreviews() {
    Array.prototype.forEach.call(document.querySelectorAll('#modalBody input[data-driver-id]'), function (input) {
      var row = input.closest('.result-row');
      var preview = row ? row.querySelector('[data-preview]') : null;
      if (!preview) return;
      var position = Number(input.value);
      if (!input.value || !Number.isFinite(position) || position < 1) {
        preview.textContent = '';
        return;
      }
      preview.textContent = '+' + Store.pointsFor(Math.round(position));
    });
  }

  function fillByStandings() {
    var ranks = new Map();
    Store.compute().drivers.forEach(function (driver, index) { ranks.set(driver.id, index + 1); });
    Array.prototype.forEach.call(document.querySelectorAll('#modalBody input[data-driver-id]'), function (input) {
      input.value = ranks.get(input.getAttribute('data-driver-id')) || '';
    });
    updateResultPreviews();
  }

  function clearPositions() {
    Array.prototype.forEach.call(document.querySelectorAll('#modalBody input[data-driver-id]'), function (input) {
      input.value = '';
    });
    updateResultPreviews();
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
      body: '<p class="hint">Type a finishing position for each driver. Leave a field empty for DNF or DNS. Points follow your custom points system automatically.</p>' +
        '<div class="row-actions">' +
        '<button class="btn btn--sm btn--ghost" type="button" data-fill-order>Fill by current standings</button>' +
        '<button class="btn btn--sm btn--ghost" type="button" data-clear-positions>Clear all</button>' +
        '</div>' +
        '<div class="results-grid">' + resultRows(race) + '</div>',
      onMount: updateResultPreviews,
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
          results.push({ driverId: input.getAttribute('data-driver-id'), position: position });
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

  /* ---------- files & league ---------- */

  function saveFile() {
    var blob = new Blob([Store.exportJSON()], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = 'apex-league-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
    UI.toast('League saved to your downloads.');
  }

  function openFilePicker() {
    $('#fileInput').click();
  }

  function loadFile(file) {
    if (!file) return;
    file.text().then(function (text) {
      var result = Store.importJSON(text);
      if (!result.ok) {
        UI.toast(result.error, 'err');
        return;
      }
      UI.resetCaches();
      UI.renderAll();
      setView('standings');
      UI.toast('League loaded from ' + file.name);
    }).catch(function () {
      UI.toast('Could not read that file.', 'err');
    });
  }

  function startOver(mode) {
    var demo = mode === 'demo';
    UI.confirm({
      title: demo ? 'Load demo league' : 'Start an empty league',
      message: demo
        ? 'Replace the current league with the demo grid, tracks and three scored races?'
        : 'This clears every team, driver, track, race and adjustment in this browser. Download a save file first if you want a copy.',
      confirmLabel: demo ? 'Load demo' : 'Clear everything',
      onConfirm: function () {
        Store.reset(demo ? 'demo' : 'blank');
        UI.resetCaches();
        UI.renderAll();
        setView('standings');
        UI.toast(demo ? 'Demo league loaded.' : 'Empty league ready — add your first team.');
      }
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
      case 'load-demo': return startOver('demo');
      case 'reset-league': return startOver('blank');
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
      if (event.target.matches('input[data-driver-id]')) updateResultPreviews();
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
  $('#loadBtn').addEventListener('click', openFilePicker);
  $('#loadBtn2').addEventListener('click', openFilePicker);
  $('#fileInput').addEventListener('change', function () {
    var file = this.files && this.files[0];
    this.value = '';
    loadFile(file);
  });

  window.addEventListener('hashchange', function () {
    setView(window.location.hash.replace('#', ''), false);
  });

  window.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && $('#modal').open) $('#modal').close();
  });

  /* ---------- boot ---------- */

  UI.resetCaches();
  UI.renderAll();
  var initial = window.location.hash.replace('#', '');
  setView(VIEWS.indexOf(initial) !== -1 ? initial : 'standings', false, false);

  window.ApexApp = {
    setView: setView,
    saveFile: saveFile
  };
})();
