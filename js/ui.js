/* ============================================================
   Axion Point System — rendering, animations & dialogs
   Plain browser script: exposes window.UI
   ============================================================ */
(function (global) {
  'use strict';

  var Store = global.Store;
  var TEAM_SWATCHES = ['#a855f7', '#e879f9', '#c084fc', '#7c3aed', '#22d3ee', '#38bdf8', '#f59e0b', '#f97316', '#ec4899', '#4ade80'];

  var totalsCache = { drivers: new Map(), teams: new Map() };

  /* ---------- helpers ---------- */

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function $$(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function num(value) {
    var n = Math.round((Number(value) || 0) * 100) / 100;
    return String(n);
  }

  function delta(value) {
    var n = Number(value) || 0;
    return (n > 0 ? '+' : '') + num(n);
  }

  function carHTML(cls) {
    return '<svg class="car ' + (cls || '') + '" aria-hidden="true"><use href="#f1-car"/></svg>';
  }

  function medalHTML(rank, extra) {
    if (rank > 3) return '<span class="rank-num">' + rank + '</span>';
    var variant = rank === 2 ? ' medal--silver' : rank === 3 ? ' medal--bronze' : '';
    var label = rank === 1 ? 'Gold medal' : rank === 2 ? 'Silver medal' : 'Bronze medal';
    return '<span class="medal' + variant + (extra ? ' ' + extra : '') + '" title="' + label + '" aria-label="' + label + '">' + rank + '</span>';
  }

  function initials(name) {
    var parts = String(name || '').trim().split(/\s+/).slice(0, 2);
    return parts.map(function (p) { return p.charAt(0).toUpperCase(); }).join('') || '?';
  }

  function formatDate(iso) {
    if (!iso) return 'Date TBC';
    var date = new Date(iso + 'T00:00:00');
    if (isNaN(date.getTime())) return iso;
    return date.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function shortTrack(name) {
    var text = String(name || 'Race');
    return text.length > 15 ? text.slice(0, 14).trim() + '\u2026' : text;
  }

  function emptyState(icon, title, text, action) {
    return '<div class="empty">' +
      '<span class="empty__icon"><svg class="ic" style="width:22px;height:22px"><use href="#' + icon + '"/></svg></span>' +
      '<strong>' + esc(title) + '</strong>' +
      '<p>' + esc(text) + '</p>' +
      (action || '') +
      '</div>';
  }

  function rowByKey(container, key) {
    if (!container) return null;
    var rows = container.querySelectorAll('[data-key]');
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].getAttribute('data-key') === key) return rows[i];
    }
    return null;
  }

  /* ---------- animation helpers ---------- */

  function animateNumber(el, from, to) {
    var target = Number(to) || 0;
    if (from === null || from === undefined || from === target || document.hidden) {
      el.textContent = num(target);
      return;
    }
    var start = performance.now();
    var duration = 750;
    function ease(t) { return 1 - Math.pow(1 - t, 3); }
    function step(now) {
      var t = Math.min(1, (now - start) / duration);
      el.textContent = num(from + (target - from) * ease(t));
      if (t < 1) requestAnimationFrame(step);
      else el.textContent = num(target);
    }
    requestAnimationFrame(step);
  }

  function captureRects(container) {
    var map = new Map();
    if (!container) return map;
    $$('[data-key]', container).forEach(function (el) {
      map.set(el.getAttribute('data-key'), el.getBoundingClientRect().top);
    });
    return map;
  }

  function playFlip(container, previous) {
    if (!container || !previous) return;
    $$('[data-key]', container).forEach(function (el) {
      var before = previous.get(el.getAttribute('data-key'));
      if (before === undefined) return;
      var after = el.getBoundingClientRect().top;
      var dy = before - after;
      if (Math.abs(dy) < 1.5) return;
      el.animate(
        [{ transform: 'translateY(' + dy + 'px)' }, { transform: 'translateY(0)' }],
        { duration: 700, easing: 'cubic-bezier(.22,.85,.2,1)' }
      );
    });
  }

  function animateRows(list, rows, cache) {
    rows.forEach(function (row) {
      var el = rowByKey(list, row.id);
      if (!el) return;
      var ptsEl = el.querySelector('[data-total]');
      if (!ptsEl) return;
      var from = cache.get(row.id);
      animateNumber(ptsEl, from === undefined ? null : from, row.total);
      cache.set(row.id, row.total);
    });
  }

  function resetCaches() {
    totalsCache = { drivers: new Map(), teams: new Map() };
    var c = Store.compute();
    c.drivers.forEach(function (d) { totalsCache.drivers.set(d.id, d.total); });
    c.teams.forEach(function (t) { totalsCache.teams.set(t.id, t.total); });
  }

  /* ---------- start screen ---------- */

  function relativeDate(iso) {
    if (!iso) return 'just now';
    var time = new Date(iso).getTime();
    if (!time) return 'recently';
    var minutes = Math.round(Math.max(0, Date.now() - time) / 60000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return minutes + ' min ago';
    var hours = Math.round(minutes / 60);
    if (hours < 24) return hours + ' h ago';
    var days = Math.round(hours / 24);
    if (days < 30) return days + ' d ago';
    return new Date(iso).toLocaleDateString();
  }

  function renderStart() {
    var leagues = Store.listLeagues();
    var warning = $('#storageWarning');
    if (warning) warning.hidden = Store.storageOk !== false;
    var countEl = $('#savedLeagueCount');
    if (countEl) {
      countEl.textContent = leagues.length
        ? leagues.length + (leagues.length === 1 ? ' league in this browser' : ' leagues in this browser')
        : 'No leagues yet';
    }
    var list = $('#leagueList');
    if (!list) return;
    if (!leagues.length) {
      list.innerHTML = emptyState('i-trophy', 'Nothing saved yet', 'Start a new league or upload a save file to fill this list.');
      return;
    }
    list.innerHTML = leagues.map(function (league) {
      return '<div class="entity entity--league" data-key="' + esc(league.id) + '">' +
        '<div class="entity__avatar" style="--c:#a855f7">' + esc(initials(league.name)) + '</div>' +
        '<div class="entity__main"><strong>' + esc(league.name) + '</strong>' +
        '<span class="entity__meta">' + esc(league.season) + ' \u00b7 ' + league.drivers + ' driver' + (league.drivers === 1 ? '' : 's') + ' \u00b7 ' + league.races + ' race' + (league.races === 1 ? '' : 's') + '</span></div>' +
        '<span class="league-saved">' + esc(relativeDate(league.updatedAt)) + '</span>' +
        '<button class="btn btn--sm btn--primary" type="button" data-act="open-league" data-id="' + esc(league.id) + '">Start</button>' +
        '<button class="icon-btn icon-btn--danger" type="button" data-act="delete-league" data-id="' + esc(league.id) + '" title="Delete league"><svg class="ic"><use href="#i-trash"/></svg></button>' +
        '</div>';
    }).join('');
  }

  /* ---------- chrome & standings ---------- */

  function renderChrome() {
    var data = Store.data;
    var c = Store.compute();
    var name = data.league.name || 'My Racing League';
    var scored = c.races.filter(function (r) { return r.hasResults; }).length;

    $('#brandLeague').textContent = name;
    $('#heroTitle').textContent = name;

    var sub = data.league.season + ' \u00b7 ' + scored + ' of ' + c.races.length + ' races scored';
    if (c.leader) sub += ' \u00b7 Leader ' + c.leader.name + ' (' + num(c.leader.total) + ' pts)';
    $('#heroSub').textContent = sub;

    var cards = [
      { label: 'Drivers', value: c.drivers.length, note: 'in the championship' },
      { label: 'Teams', value: c.teams.length, note: 'constructors' },
      { label: 'Races', value: c.races.length, note: scored + ' scored' },
      { label: 'Tracks', value: data.tracks.length, note: 'on the calendar' }
    ];

    $('#statGrid').innerHTML = cards.map(function (card, i) {
      return '<article class="stat-card" style="animation: viewIn .5s ' + (i * 0.05) + 's both">' +
        '<span class="stat-card__label">' + esc(card.label) + '</span>' +
        '<span class="stat-card__value">' + num(card.value) + '</span>' +
        '<span class="stat-card__note">' + esc(card.note) + '</span>' +
        '</article>';
    }).join('');
  }

  function renderPodium() {
    var c = Store.compute();
    var el = $('#podium');
    if (!c.drivers.length) {
      el.innerHTML = emptyState('i-trophy', 'No championship yet', 'Add drivers and save a race result to crown a leader.',
        '<button class="btn btn--sm btn--primary" type="button" data-go="manage">Add drivers</button>');
      return;
    }
    var top = c.drivers.slice(0, 3);
    var order = top.length === 3 ? [top[1], top[0], top[2]] : top;
    var leaderPts = top[0].total;
    el.innerHTML = order.map(function (d) {
      var medalClass = d.rank === 1 ? ' medal--lg' : '';
      var cardClass = d.rank === 1 ? ' podium__card--first' : d.rank === 2 ? ' podium__card--second' : ' podium__card--third';
      var gap = d.rank === 1 ? 'Championship leader' : '\u2212' + num(leaderPts - d.total) + ' to leader';
      return '<article class="podium__card' + cardClass + '" style="--team:' + esc(d.color) + '">' +
        '<span class="podium__pos">P' + d.rank + '</span>' +
        medalHTML(d.rank, medalClass) +
        '<div class="podium__car">' + carHTML() + '</div>' +
        '<h3 class="podium__name">' + esc(d.name) + '</h3>' +
        '<span class="podium__team"><i class="dot" style="--c:' + esc(d.color) + '"></i>' + esc(d.team ? d.team.name : 'Free agent') + '</span>' +
        '<div class="podium__pts">' + num(d.total) + '<small>PTS</small></div>' +
        '<span class="podium__gap">' + gap + '</span>' +
        '</article>';
    }).join('');
  }

  function standingsHeader() {
    return '<div class="standing-head"><span>Pos</span><span>Driver</span><span></span><span>Pts</span><span></span></div>';
  }

  function renderWdc() {
    var c = Store.compute();
    var list = $('#wdcList');
    var previous = captureRects(list);
    var max = 1;
    c.drivers.forEach(function (d) { if (d.total > max) max = d.total; });

    if (!c.drivers.length) {
      list.innerHTML = emptyState('i-users', 'No drivers yet', 'Create your grid to start scoring points.',
        '<button class="btn btn--sm btn--primary" type="button" data-go="manage">Add drivers</button>');
      return;
    }

    var rowsHTML = c.drivers.map(function (d) {
      return '<div class="standing-row" data-key="' + esc(d.id) + '" data-rank="' + d.rank + '" style="--team:' + esc(d.color) + '">' +
        '<div class="standing-row__rank">' + medalHTML(d.rank) + '</div>' +
        '<div class="standing-row__who"><strong>' + esc(d.name) + '</strong>' +
        '<span><i class="dot" style="--c:' + esc(d.color) + '"></i>' + esc(d.team ? d.team.name : 'Free agent') + '</span></div>' +
        '<div class="standing-row__bar"><i style="width:' + Math.max(2, Math.round(d.total / max * 100)) + '%"></i></div>' +
        '<div class="standing-row__pts" data-total="' + d.total + '">' + num(d.total) + '</div>' +
        carHTML('standing-row__car') +
        '</div>';
    }).join('');

    list.innerHTML = standingsHeader() + rowsHTML;
    playFlip(list, previous);
    animateRows(list, c.drivers, totalsCache.drivers);
  }

  function renderWcc() {
    var c = Store.compute();
    var list = $('#wccList');
    var previous = captureRects(list);
    var max = 1;
    c.teams.forEach(function (t) { if (t.total > max) max = t.total; });

    if (!c.teams.length) {
      list.innerHTML = emptyState('i-users', 'No teams yet', 'Add constructors, each with their own manufacturer and colour.',
        '<button class="btn btn--sm btn--primary" type="button" data-go="manage">Add teams</button>');
      return;
    }

    var rowsHTML = c.teams.map(function (t) {
      return '<div class="standing-row" data-key="' + esc(t.id) + '" data-rank="' + t.rank + '" style="--team:' + esc(t.color) + '">' +
        '<div class="standing-row__rank">' + medalHTML(t.rank) + '</div>' +
        '<div class="standing-row__who"><strong>' + esc(t.name) + '</strong>' +
        '<span><i class="dot" style="--c:' + esc(t.color) + '"></i>' + esc(t.manufacturer || 'Independent') + '</span></div>' +
        '<div class="standing-row__bar"><i style="width:' + Math.max(2, Math.round(t.total / max * 100)) + '%"></i></div>' +
        '<div class="standing-row__pts" data-total="' + t.total + '">' + num(t.total) + '</div>' +
        carHTML('standing-row__car') +
        '</div>';
    }).join('');

    list.innerHTML = standingsHeader().replace('Driver', 'Team') + rowsHTML;
    playFlip(list, previous);
    animateRows(list, c.teams, totalsCache.teams);
  }

  /* ---------- breakdown ---------- */

  function renderBreakdown() {
    var c = Store.compute();
    var wdc = $('#matrixWdc');
    var wcc = $('#matrixWcc');

    if (!c.drivers.length) {
      wdc.innerHTML = emptyState('i-chart', 'Nothing to break down yet', 'Once drivers and races exist, every point lands here.',
        '<button class="btn btn--sm btn--primary" type="button" data-go="manage">Add drivers</button>');
    } else {
      var raceHeads = c.races.map(function (race) {
        return '<th class="r" title="' + esc(race.name + (race.track ? ' \u00b7 ' + race.track.name : '')) + '">R' + race.round + '<small>' + esc(race.track ? shortTrack(race.track.name) : 'Race') + '</small></th>';
      }).join('');

      var body = c.drivers.map(function (d) {
        var cells = d.racePoints.map(function (pts) {
          return pts === null
            ? '<td class="r dnf">\u2014</td>'
            : '<td class="r num" style="' + (pts === 0 ? 'color:#6f5f8c' : '') + '">' + num(pts) + '</td>';
        }).join('');
        var adjClass = d.adj > 0 ? 'adj-pos' : d.adj < 0 ? 'adj-neg' : 'adj-zero';
        return '<tr class="' + (d.rank === 1 ? 'leader-row' : '') + '">' +
          '<td class="pos">' + medalHTML(d.rank) + '</td>' +
          '<td class="driver-cell"><strong>' + esc(d.name) + '</strong><span>' + esc(d.team ? d.team.name : 'Free agent') + '</span></td>' +
          cells +
          '<td class="r ' + adjClass + '">' + (d.adj === 0 ? '\u2014' : delta(d.adj)) + '</td>' +
          '<td class="r total-cell">' + num(d.total) + '</td>' +
          '</tr>';
      }).join('');

      wdc.innerHTML = '<table class="matrix">' +
        '<thead><tr><th>Pos</th><th>Driver</th>' + raceHeads + '<th class="r">Adj</th><th class="r">Total</th></tr></thead>' +
        '<tbody>' + body + '</tbody>' +
        '<tfoot><tr><td colspan="' + (4 + c.races.length) + '">Points scale: ' + Store.data.points.map(num).join(' \u00b7 ') + '</td></tr></tfoot>' +
        '</table>';
    }

    if (!c.teams.length) {
      wcc.innerHTML = emptyState('i-users', 'No teams yet', 'Team totals appear once constructors are created.',
        '<button class="btn btn--sm btn--primary" type="button" data-go="manage">Add teams</button>');
    } else {
      var teamBody = c.teams.map(function (t) {
        return '<tr class="' + (t.rank === 1 ? 'leader-row' : '') + '">' +
          '<td class="pos">' + medalHTML(t.rank) + '</td>' +
          '<td><strong>' + esc(t.name) + '</strong></td>' +
          '<td style="color:#a394c4">' + esc(t.manufacturer || 'Independent') + '</td>' +
          '<td class="r" style="color:#a394c4">' + (t.drivers.length ? esc(t.drivers.map(function (d) { return d.name; }).join(', ')) : '\u2014') + '</td>' +
          '<td class="r total-cell">' + num(t.total) + '</td>' +
          '</tr>';
      }).join('');

      wcc.innerHTML = '<table class="matrix">' +
        '<thead><tr><th>Pos</th><th>Team</th><th>Manufacturer</th><th class="r">Drivers</th><th class="r">Total</th></tr></thead>' +
        '<tbody>' + teamBody + '</tbody>' +
        '</table>';
    }
  }

  /* ---------- manage ---------- */

  function renderManage() {
    var c = Store.compute();
    var driverList = $('#driverList');
    var teamList = $('#teamList');

    $('#driverCount').textContent = c.drivers.length;
    $('#teamCount').textContent = c.teams.length;

    if (!Store.data.drivers.length) {
      driverList.innerHTML = emptyState('i-users', 'Grid is empty', 'Add your first driver and assign a team.',
        '<button class="btn btn--sm btn--primary" type="button" data-act="add-driver">Add driver</button>');
    } else {
      driverList.innerHTML = c.drivers.map(function (d) {
        var label = d.number === null || d.number === undefined ? initials(d.name) : '#' + d.number;
        return '<div class="entity" data-key="' + esc(d.id) + '">' +
          '<div class="entity__avatar" style="--c:' + esc(d.color) + '">' + esc(label) + '</div>' +
          '<div class="entity__main"><strong>' + esc(d.name) + '</strong>' +
          '<span class="entity__meta"><i class="dot" style="--c:' + esc(d.color) + '"></i>' +
          (d.team ? esc(d.team.name) : '<span class="free-agent">Free agent</span>') +
          (d.adj !== 0 ? ' \u00b7 adj ' + delta(d.adj) : '') + '</span></div>' +
          '<span class="entity__pts">' + num(d.total) + '<small>PTS</small></span>' +
          '<div class="entity__actions">' +
          '<button class="icon-btn" type="button" data-act="edit-driver" data-id="' + esc(d.id) + '" title="Edit driver"><svg class="ic"><use href="#i-edit"/></svg></button>' +
          '<button class="icon-btn" type="button" data-act="adjust-driver" data-id="' + esc(d.id) + '" title="Add or deduct points"><svg class="ic"><use href="#i-coin"/></svg></button>' +
          '<button class="icon-btn icon-btn--danger" type="button" data-act="delete-driver" data-id="' + esc(d.id) + '" title="Delete driver"><svg class="ic"><use href="#i-trash"/></svg></button>' +
          '</div></div>';
      }).join('');
    }

    if (!c.teams.length) {
      teamList.innerHTML = emptyState('i-flag', 'No constructors', 'Create teams with any manufacturer name you like.',
        '<button class="btn btn--sm btn--primary" type="button" data-act="add-team">Add team</button>');
    } else {
      teamList.innerHTML = c.teams.map(function (t) {
        return '<div class="entity" data-key="' + esc(t.id) + '">' +
          '<div class="entity__avatar" style="--c:' + esc(t.color) + '">' + esc(initials(t.name)) + '</div>' +
          '<div class="entity__main"><strong>' + esc(t.name) + '</strong>' +
          '<span class="entity__meta">' + esc(t.manufacturer || 'Independent') + ' \u00b7 ' + t.drivers.length + ' driver' + (t.drivers.length === 1 ? '' : 's') + '</span></div>' +
          '<span class="entity__pts">' + num(t.total) + '<small>PTS</small></span>' +
          '<div class="entity__actions">' +
          '<button class="icon-btn" type="button" data-act="edit-team" data-id="' + esc(t.id) + '" title="Edit team"><svg class="ic"><use href="#i-edit"/></svg></button>' +
          '<button class="icon-btn" type="button" data-act="adjust-team" data-id="' + esc(t.id) + '" title="Add or deduct points"><svg class="ic"><use href="#i-coin"/></svg></button>' +
          '<button class="icon-btn icon-btn--danger" type="button" data-act="delete-team" data-id="' + esc(t.id) + '" title="Delete team"><svg class="ic"><use href="#i-trash"/></svg></button>' +
          '</div></div>';
      }).join('');
    }

    renderLedger(c);
  }

  function renderLedger(c) {
    var el = $('#adjustmentList');
    var entries = [];

    Store.data.driverAdjustments.forEach(function (adj) {
      var driver = Store.data.drivers.find(function (d) { return d.id === adj.driverId; });
      if (!driver) return;
      var computed = c.drivers.find(function (d) { return d.id === adj.driverId; });
      entries.push({
        kind: 'driver',
        id: adj.id,
        target: driver.name,
        color: computed ? computed.color : '#a855f7',
        points: adj.points,
        reason: adj.reason,
        date: adj.date
      });
    });

    Store.data.teamAdjustments.forEach(function (adj) {
      var team = Store.data.teams.find(function (t) { return t.id === adj.teamId; });
      if (!team) return;
      entries.push({
        kind: 'team',
        id: adj.id,
        target: team.name,
        color: team.color,
        points: adj.points,
        reason: adj.reason,
        date: adj.date
      });
    });

    entries.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });

    if (!entries.length) {
      el.innerHTML = emptyState('i-coin', 'No manual points', 'Use the coin button on a driver or team to add a bonus or penalty.');
      return;
    }

    el.innerHTML = entries.map(function (entry) {
      return '<div class="ledger-row">' +
        '<span class="tag">' + (entry.kind === 'team' ? 'Team' : 'Driver') + '</span>' +
        '<strong><i class="dot" style="--c:' + esc(entry.color) + '"></i> ' + esc(entry.target) + '</strong>' +
        '<span class="reason">' + esc(entry.reason || 'No reason given') + '</span>' +
        '<span class="amount ' + (entry.points >= 0 ? 'amount--pos' : 'amount--neg') + '">' + delta(entry.points) + '</span>' +
        '<button class="icon-btn icon-btn--danger" type="button" data-act="delete-adjustment" data-kind="' + entry.kind + '" data-id="' + esc(entry.id) + '" title="Remove adjustment"><svg class="ic"><use href="#i-trash"/></svg></button>' +
        '</div>';
    }).join('');
  }

  /* ---------- races ---------- */

  function renderRaces() {
    var c = Store.compute();
    var el = $('#raceList');

    if (!Store.data.races.length) {
      el.innerHTML = emptyState('i-flag', 'No races on the calendar', 'Add a round and enter the finishing order to score points.',
        '<button class="btn btn--sm btn--primary" type="button" data-act="add-race">Add race</button>');
      return;
    }

    el.innerHTML = c.races.map(function (race) {
      var chips = '';
      if (race.hasResults) {
        chips = '<div class="race-podium">' + race.order.slice(0, 3).map(function (entry) {
          var driver = c.drivers.find(function (d) { return d.id === entry.driverId; });
          var name = driver ? driver.name : 'Unknown';
          return '<div class="podium-chip">' +
            '<span class="podium-chip__pos">P' + entry.position + '</span>' +
            '<span class="podium-chip__name">' + esc(name) + '</span>' +
            '<span class="podium-chip__pts">+' + num(entry.points) + '</span>' +
            '</div>';
        }).join('') + '</div>';
      } else {
        chips = '<div class="race-pending"><svg class="ic"><use href="#i-flag"/></svg>Results pending \u2014 enter the finishing order.</div>';
      }

      return '<article class="race-card">' +
        '<div class="race-card__head">' +
        '<div><div class="race-card__title"><span class="tag">Round ' + race.round + '</span><h4>' + esc(race.name) + '</h4></div>' +
        '<div class="race-card__meta">' + esc(race.track ? race.track.name : 'Unknown track') + ' <span>\u00b7</span> ' + esc(formatDate(race.date)) +
        ' <span>\u00b7</span> ' + race.order.length + ' classified</div></div>' +
        '<div class="row-actions">' +
        '<button class="btn btn--sm btn--primary" type="button" data-act="results-race" data-id="' + esc(race.id) + '"><svg class="ic"><use href="#i-check"/></svg>Results</button>' +
        '<button class="icon-btn" type="button" data-act="edit-race" data-id="' + esc(race.id) + '" title="Edit race"><svg class="ic"><use href="#i-edit"/></svg></button>' +
        '<button class="icon-btn icon-btn--danger" type="button" data-act="delete-race" data-id="' + esc(race.id) + '" title="Delete race"><svg class="ic"><use href="#i-trash"/></svg></button>' +
        '</div></div>' +
        chips +
        '</article>';
    }).join('');
  }

  /* ---------- tracks ---------- */

  function renderTracks() {
    var el = $('#trackGrid');
    var data = Store.data;

    if (!data.tracks.length) {
      el.innerHTML = emptyState('i-map', 'No tracks yet', 'Add every circuit in your calendar.',
        '<button class="btn btn--sm btn--primary" type="button" data-act="add-track">Add track</button>');
      return;
    }

    el.innerHTML = data.tracks.map(function (track) {
      var rounds = data.races.filter(function (r) { return r.trackId === track.id; });
      return '<article class="track-card">' +
        '<svg class="ic track-card__map" style="width:96px;height:96px"><use href="#i-map"/></svg>' +
        '<h4 class="track-card__name">' + esc(track.name) + '</h4>' +
        '<p class="track-card__loc">' + esc(track.location || 'Location not set') + '</p>' +
        '<div class="track-card__foot">' +
        '<span class="track-card__races">' + rounds.length + ' round' + (rounds.length === 1 ? '' : 's') + '</span>' +
        '<div class="row-actions">' +
        '<button class="icon-btn" type="button" data-act="edit-track" data-id="' + esc(track.id) + '" title="Edit track"><svg class="ic"><use href="#i-edit"/></svg></button>' +
        '<button class="icon-btn icon-btn--danger" type="button" data-act="delete-track" data-id="' + esc(track.id) + '" title="Delete track"><svg class="ic"><use href="#i-trash"/></svg></button>' +
        '</div></div></article>';
    }).join('');
  }

  /* ---------- points & settings ---------- */

  function renderPoints() {
    var data = Store.data;
    var grid = $('#pointsGrid');

    grid.innerHTML = data.points.map(function (points, index) {
      return '<label class="pts-cell"><span>P' + (index + 1) + '</span>' +
        '<input type="number" min="0" step="0.5" inputmode="decimal" data-pos="' + index + '" value="' + num(points) + '" aria-label="Points for position ' + (index + 1) + '"></label>';
    }).join('');

    var nameInput = $('#leagueName');
    if (document.activeElement !== nameInput) nameInput.value = data.league.name;
    var seasonInput = $('#leagueSeason');
    if (document.activeElement !== seasonInput) seasonInput.value = data.league.season;
  }

  /* ---------- dialogs ---------- */

  var dialogReady = false;

  function prepareDialog() {
    if (dialogReady) return;
    var dlg = $('#modal');
    dlg.addEventListener('close', function () {
      $('#modalForm').onsubmit = null;
      $('#modalError').hidden = true;
    });
    dlg.addEventListener('click', function (event) {
      if (event.target === dlg) dlg.close();
    });
    dialogReady = true;
  }

  function openDialog(options) {
    prepareDialog();
    var dlg = $('#modal');
    var form = $('#modalForm');
    var body = $('#modalBody');
    var errorEl = $('#modalError');
    var submit = $('#modalSubmit');

    if (dlg.open) dlg.close();

    $('#modalTitle').textContent = options.title || '';
    body.innerHTML = options.body || '';
    errorEl.hidden = true;
    errorEl.textContent = '';
    submit.textContent = options.submitLabel || 'Save';
    submit.className = 'btn ' + (options.danger ? 'btn--danger' : 'btn--primary');

    if (typeof options.onMount === 'function') options.onMount(body, form);

    form.onsubmit = function (event) {
      event.preventDefault();
      var result = typeof options.onSubmit === 'function' ? options.onSubmit(form, body) : null;
      if (typeof result === 'string' && result) {
        errorEl.textContent = result;
        errorEl.hidden = false;
        errorEl.scrollIntoView({ block: 'nearest' });
        return;
      }
      dlg.close();
    };

    dlg.showModal();
    var first = body.querySelector('input, select');
    if (first) setTimeout(function () { first.focus({ preventScroll: true }); }, 60);
  }

  function field(options) {
    var id = options.name;
    var value = options.value;
    var control;
    if (options.type === 'select') {
      control = '<select class="select" name="' + esc(id) + '" id="field_' + esc(id) + '">' +
        (options.options || []).map(function (option) {
          return '<option value="' + esc(option.value) + '"' + (String(option.value) === String(value) ? ' selected' : '') + '>' + esc(option.label) + '</option>';
        }).join('') + '</select>';
    } else if (options.type === 'color') {
      var current = value || '#a855f7';
      control = '<div class="color-row">' +
        '<input type="color" name="' + esc(id) + '" id="field_' + esc(id) + '" value="' + esc(current) + '">' +
        '<div class="swatches">' + TEAM_SWATCHES.map(function (color) {
          return '<button type="button" class="swatch-btn" style="--c:' + color + '" data-color-target="' + esc(id) + '" data-color="' + color + '" aria-label="Use colour ' + color + '"></button>';
        }).join('') + '</div></div>';
    } else {
      control = '<input class="input" id="field_' + esc(id) + '" name="' + esc(id) + '" type="' + esc(options.type || 'text') + '" value="' + esc(value === null || value === undefined ? '' : value) + '"' +
        ' placeholder="' + esc(options.placeholder || '') + '"' +
        (options.min !== undefined ? ' min="' + esc(options.min) + '"' : '') +
        (options.max !== undefined ? ' max="' + esc(options.max) + '"' : '') +
        (options.step !== undefined ? ' step="' + esc(options.step) + '"' : '') +
        (options.maxlength !== undefined ? ' maxlength="' + esc(options.maxlength) + '"' : '') +
        (options.autocomplete ? ' autocomplete="' + esc(options.autocomplete) + '"' : '') + '>';
    }
    return '<label class="field"><span>' + esc(options.label) + '</span>' + control +
      (options.hint ? '<small>' + esc(options.hint) + '</small>' : '') + '</label>';
  }

  function confirmAction(options) {
    openDialog({
      title: options.title,
      body: '<p style="font-size:13.5px;line-height:1.6;color:#d9c9f2">' + esc(options.message) + '</p>',
      submitLabel: options.confirmLabel || 'Delete',
      danger: true,
      onSubmit: function () { options.onConfirm(); }
    });
  }

  function toast(message, kind) {
    var stack = $('#toasts');
    var el = document.createElement('div');
    el.className = 'toast toast--' + (kind === 'err' ? 'err' : 'ok');
    el.innerHTML = '<svg class="ic toast__icon"><use href="#' + (kind === 'err' ? 'i-close' : 'i-check') + '"/></svg><span>' + esc(message) + '</span>';
    stack.appendChild(el);
    setTimeout(function () {
      el.classList.add('is-leaving');
      setTimeout(function () { el.remove(); }, 320);
    }, 3800);
    while (stack.children.length > 4) stack.removeChild(stack.firstElementChild);
  }

  /* ---------- celebration ---------- */

  function snapshot() {
    var c = Store.compute();
    return {
      drivers: new Map(c.drivers.map(function (d) { return [d.id, { rank: d.rank, total: d.total }]; })),
      teams: new Map(c.teams.map(function (t) { return [t.id, { rank: t.rank, total: t.total }]; }))
    };
  }

  function celebrate(previous) {
    if (!previous) return;
    var c = Store.compute();

    function run(listSelector, rows, oldRows) {
      rows.forEach(function (row) {
        var old = oldRows.get(row.id);
        if (!old || old.rank === row.rank) return;
        var el = rowByKey($(listSelector), row.id);
        if (!el) return;
        if (row.rank < old.rank) {
          el.classList.add('is-promoted');
          var gain = row.total - old.total;
          if (gain > 0) {
            var chip = document.createElement('span');
            chip.className = 'chip-float';
            chip.textContent = delta(gain);
            el.appendChild(chip);
            setTimeout(function () { chip.remove(); }, 2000);
          }
          setTimeout(function () { el.classList.remove('is-promoted'); }, 1900);
        }
      });
    }

    requestAnimationFrame(function () {
      run('#wdcList', c.drivers, previous.drivers);
      run('#wccList', c.teams, previous.teams);
    });
  }

  /* ---------- public ---------- */

  global.UI = {
    renderAll: function () {
      if (!Store.data) return;
      renderChrome();
      renderPodium();
      renderWdc();
      renderWcc();
      renderBreakdown();
      renderManage();
      renderRaces();
      renderTracks();
      renderPoints();
    },
    renderChrome: renderChrome,
    renderStart: renderStart,
    renderPoints: renderPoints,
    celebrate: celebrate,
    snapshot: snapshot,
    resetCaches: resetCaches,
    toast: toast,
    openDialog: openDialog,
    confirm: confirmAction,
    field: field,
    escapeHtml: esc,
    refreshLedger: function () { renderLedger(Store.compute()); }
  };
})(window);
