/* ============================================================
   Axion Point System — data, scoring & persistence
   Plain browser script: exposes window.Store
   ============================================================ */
(function (global) {
  'use strict';

  var INDEX_KEY = 'apex-league-index-v1';
  var LEAGUE_PREFIX = 'apex-league-v1:';
  var LEGACY_KEY = 'apex-league-v1';
  var DEFAULT_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  var TEAM_COLORS = ['#a855f7', '#e879f9', '#22d3ee', '#f59e0b', '#ec4899', '#6366f1', '#34d399', '#f97316', '#8b5cf6', '#f43f5e'];

  function uid(prefix) {
    return prefix + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function blankState(name, season) {
    return {
      version: 1,
      league: { name: name || 'My Racing League', season: season || 'Season 1' },
      points: DEFAULT_POINTS.slice(),
      teams: [],
      drivers: [],
      tracks: [],
      races: [],
      driverAdjustments: [],
      teamAdjustments: []
    };
  }

  /* ---------- validation / import ---------- */

  function asString(value, max) {
    return typeof value === 'string' ? value.trim().slice(0, max) : '';
  }

  function asNumber(value, fallback) {
    var n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function isColor(value) {
    return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
  }

  function looksLikeDemo(raw) {
    if (!raw || !Array.isArray(raw.drivers)) return false;
    if (!raw.league || raw.league.name !== 'Purple Apex League') return false;
    var ids = raw.drivers.map(function (driver) { return driver && driver.id; });
    return ids.indexOf('drv_kira') !== -1 && ids.indexOf('drv_juno') !== -1;
  }

  function normalize(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (!Array.isArray(raw.teams) || !Array.isArray(raw.drivers)) return null;

    var teams = raw.teams
      .filter(function (t) { return t && t.id; })
      .map(function (t) {
        return {
          id: String(t.id),
          name: asString(t.name, 50) || 'Unnamed team',
          manufacturer: asString(t.manufacturer, 50),
          color: isColor(t.color) ? t.color : '#a855f7'
        };
      });

    var teamIds = {};
    teams.forEach(function (t) { teamIds[t.id] = true; });

    var drivers = raw.drivers
      .filter(function (d) { return d && d.id; })
      .map(function (d) {
        return {
          id: String(d.id),
          name: asString(d.name, 60) || 'Unnamed driver',
          teamId: teamIds[String(d.teamId)] ? String(d.teamId) : null,
          number: d.number === '' || d.number === null || d.number === undefined ? null : asNumber(d.number, null)
        };
      });

    var driverIds = {};
    drivers.forEach(function (d) { driverIds[d.id] = true; });

    var tracks = (Array.isArray(raw.tracks) ? raw.tracks : [])
      .filter(function (t) { return t && t.id; })
      .map(function (t) {
        return { id: String(t.id), name: asString(t.name, 60) || 'Unnamed track', location: asString(t.location, 60) };
      });

    var trackIds = {};
    tracks.forEach(function (t) { trackIds[t.id] = true; });

    var races = (Array.isArray(raw.races) ? raw.races : [])
      .filter(function (r) { return r && r.id && trackIds[String(r.trackId)]; })
      .map(function (r) {
        var usedPositions = {};
        var usedDrivers = {};
        var results = (Array.isArray(r.results) ? r.results : [])
          .filter(function (res) {
            if (!res || !driverIds[String(res.driverId)]) return false;
            var pos = Math.round(Number(res.position));
            if (!Number.isFinite(pos) || pos < 1 || pos > 99) return false;
            if (usedPositions[pos] || usedDrivers[String(res.driverId)]) return false;
            usedPositions[pos] = true;
            usedDrivers[String(res.driverId)] = true;
            res.position = pos;
            return true;
          })
          .map(function (res) {
            var entry = { driverId: String(res.driverId), position: res.position };
            if (res.points !== undefined && res.points !== null && res.points !== '' && Number.isFinite(Number(res.points))) {
              entry.points = Number(res.points);
            }
            return entry;
          })
          .sort(function (a, b) { return a.position - b.position; });
        return {
          id: String(r.id),
          name: asString(r.name, 60) || 'Grand Prix',
          trackId: String(r.trackId),
          date: typeof r.date === 'string' ? r.date.slice(0, 10) : '',
          results: results
        };
      });

    var points = (Array.isArray(raw.points) ? raw.points : [])
      .slice(0, 40)
      .map(function (p) { return Math.max(0, asNumber(p, 0)); });
    if (!points.length) points = DEFAULT_POINTS.slice();

    var driverAdjustments = (Array.isArray(raw.driverAdjustments) ? raw.driverAdjustments : [])
      .filter(function (a) { return a && a.id && driverIds[String(a.driverId)]; })
      .map(function (a) {
        return {
          id: String(a.id),
          driverId: String(a.driverId),
          points: asNumber(a.points, 0),
          reason: asString(a.reason, 80),
          date: typeof a.date === 'string' ? a.date.slice(0, 10) : ''
        };
      });

    var teamAdjustments = (Array.isArray(raw.teamAdjustments) ? raw.teamAdjustments : [])
      .filter(function (a) { return a && a.id && teamIds[String(a.teamId)]; })
      .map(function (a) {
        return {
          id: String(a.id),
          teamId: String(a.teamId),
          points: asNumber(a.points, 0),
          reason: asString(a.reason, 80),
          date: typeof a.date === 'string' ? a.date.slice(0, 10) : ''
        };
      });

    return {
      version: 1,
      league: {
        name: asString(raw.league && raw.league.name, 48) || 'My Racing League',
        season: asString(raw.league && raw.league.season, 32) || 'Season 1'
      },
      points: points,
      teams: teams,
      drivers: drivers,
      tracks: tracks,
      races: races,
      driverAdjustments: driverAdjustments,
      teamAdjustments: teamAdjustments
    };
  }

  function readJSON(key) {
    try {
      var text = global.localStorage.getItem(key);
      return text ? JSON.parse(text) : null;
    } catch (err) {
      return null;
    }
  }

  function writeJSON(key, value) {
    try {
      global.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      return false;
    }
  }

  function storageAvailable() {
    try {
      var probe = '__apex_storage_probe__';
      global.localStorage.setItem(probe, '1');
      global.localStorage.removeItem(probe);
      return true;
    } catch (err) {
      return false;
    }
  }

  /* ---------- store ---------- */

  var Store = {
    data: null,

    init: function () {
      this.data = null;
      this.activeId = null;
      this.storageOk = storageAvailable();
      var stored = readJSON(INDEX_KEY);
      this.index = Array.isArray(stored)
        ? stored.filter(function (entry) { return entry && entry.id; }).map(function (entry) {
            return {
              id: String(entry.id),
              name: asString(entry.name, 48) || 'Untitled league',
              season: asString(entry.season, 32) || 'Season 1',
              drivers: asNumber(entry.drivers, 0),
              races: asNumber(entry.races, 0),
              updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : ''
            };
          })
        : [];

      // Never show a ghost or the old seeded demo league on a fresh start.
      var legacy = readJSON(LEGACY_KEY);
      if (legacy && looksLikeDemo(legacy)) {
        try { global.localStorage.removeItem(LEGACY_KEY); } catch (err) { /* ignore */ }
      }
      var before = this.index.length;
      this.index = this.index.filter(function (entry) {
        var raw = readJSON(LEAGUE_PREFIX + entry.id);
        if (!raw || looksLikeDemo(raw)) {
          try { global.localStorage.removeItem(LEAGUE_PREFIX + entry.id); } catch (err) { /* ignore */ }
          return false;
        }
        return true;
      });
      if (this.index.length !== before) writeJSON(INDEX_KEY, this.index);
      return this.index;
    },

    pointsFor: function (position) {
      var value = this.data.points[position - 1];
      return value === undefined ? 0 : Number(value) || 0;
    },

    save: function () {
      if (!this.data || !this.activeId) return false;
      var ok = writeJSON(LEAGUE_PREFIX + this.activeId, this.data);
      this.storageOk = ok && this.storageOk !== false;
      this.touchIndex();
      return ok;
    },

    compute: function () {
      var s = this.data;
      var self = this;
      var teamsById = {};
      s.teams.forEach(function (t) { teamsById[t.id] = t; });
      var tracksById = {};
      s.tracks.forEach(function (t) { tracksById[t.id] = t; });

      var driverRows = s.drivers.map(function (d) {
        return {
          id: d.id,
          name: d.name,
          number: d.number,
          teamId: d.teamId,
          team: d.teamId ? teamsById[d.teamId] || null : null,
          color: d.teamId && teamsById[d.teamId] ? teamsById[d.teamId].color : '#8b7aa8',
          racePoints: [],
          raceTotal: 0,
          adj: 0,
          total: 0,
          wins: 0,
          podiums: 0,
          best: null,
          starts: 0
        };
      });
      var driverById = {};
      driverRows.forEach(function (d) { driverById[d.id] = d; });

      var raceRows = s.races.map(function (race, index) {
        var track = tracksById[race.trackId] || null;
        var perDriver = {};
        var order = [];
        race.results.forEach(function (res) {
          var driver = driverById[res.driverId];
          if (!driver) return;
          var pts = res.points === undefined || res.points === null ? self.pointsFor(res.position) : Number(res.points);
          perDriver[res.driverId] = { position: res.position, points: pts };
          order.push({ driverId: res.driverId, position: res.position, points: pts });
          driver.starts += 1;
          if (res.position === 1) driver.wins += 1;
          if (res.position <= 3) driver.podiums += 1;
          if (driver.best === null || res.position < driver.best) driver.best = res.position;
        });
        return {
          id: race.id,
          name: race.name,
          date: race.date,
          trackId: race.trackId,
          track: track,
          round: index + 1,
          perDriver: perDriver,
          order: order,
          hasResults: order.length > 0
        };
      });

      driverRows.forEach(function (d) {
        d.racePoints = raceRows.map(function (race) {
          var entry = race.perDriver[d.id];
          return entry ? entry.points : null;
        });
        d.raceTotal = d.racePoints.reduce(function (sum, pts) { return sum + (pts === null ? 0 : pts); }, 0);
      });

      s.driverAdjustments.forEach(function (adj) {
        var driver = driverById[adj.driverId];
        if (driver) driver.adj += Number(adj.points) || 0;
      });

      driverRows.forEach(function (d) { d.total = d.raceTotal + d.adj; });

      driverRows.sort(function (a, b) {
        return (b.total - a.total) ||
          (b.wins - a.wins) ||
          (b.podiums - a.podiums) ||
          ((a.best === null ? 99 : a.best) - (b.best === null ? 99 : b.best)) ||
          a.name.localeCompare(b.name);
      });
      driverRows.forEach(function (d, i) { d.rank = i + 1; });

      var teamRows = s.teams.map(function (t) {
        var teamDrivers = driverRows.filter(function (d) { return d.teamId === t.id; });
        var row = {
          id: t.id,
          name: t.name,
          manufacturer: t.manufacturer,
          color: t.color,
          drivers: teamDrivers,
          racePoints: [],
          raceTotal: 0,
          adj: 0,
          total: 0,
          wins: 0,
          podiums: 0
        };
        teamDrivers.forEach(function (d) {
          row.wins += d.wins;
          row.podiums += d.podiums;
          row.raceTotal += d.raceTotal;
          row.adj += d.adj;
        });
        s.teamAdjustments.forEach(function (adj) {
          if (adj.teamId === t.id) row.adj += Number(adj.points) || 0;
        });
        row.total = row.raceTotal + row.adj;
        return row;
      });

      raceRows.forEach(function (race, index) {
        teamRows.forEach(function (team) {
          var pts = 0;
          team.drivers.forEach(function (d) {
            var entry = race.perDriver[d.id];
            if (entry) pts += entry.points;
          });
          team.racePoints[index] = pts;
        });
      });

      teamRows.sort(function (a, b) {
        return (b.total - a.total) ||
          (b.wins - a.wins) ||
          (b.podiums - a.podiums) ||
          a.name.localeCompare(b.name);
      });
      teamRows.forEach(function (t, i) { t.rank = i + 1; });

      return {
        drivers: driverRows,
        teams: teamRows,
        races: raceRows,
        racesById: raceRows.reduce(function (map, r) { map[r.id] = r; return map; }, {}),
        teamsById: teamsById,
        tracksById: tracksById,
        leader: driverRows[0] || null,
        teamLeader: teamRows[0] || null
      };
    },

    /* ---------- CRUD ---------- */

    addTeam: function (payload) {
      var team = {
        id: uid('team_'),
        name: payload.name,
        manufacturer: payload.manufacturer || '',
        color: payload.color || TEAM_COLORS[this.data.teams.length % TEAM_COLORS.length]
      };
      this.data.teams.push(team);
      this.save();
      return team;
    },

    updateTeam: function (id, payload) {
      var team = this.data.teams.find(function (t) { return t.id === id; });
      if (!team) return null;
      if (payload.name !== undefined) team.name = payload.name;
      if (payload.manufacturer !== undefined) team.manufacturer = payload.manufacturer;
      if (payload.color !== undefined) team.color = payload.color;
      this.save();
      return team;
    },

    deleteTeam: function (id) {
      var s = this.data;
      s.teams = s.teams.filter(function (t) { return t.id !== id; });
      s.drivers.forEach(function (d) { if (d.teamId === id) d.teamId = null; });
      s.teamAdjustments = s.teamAdjustments.filter(function (a) { return a.teamId !== id; });
      this.save();
    },

    addDriver: function (payload) {
      var driver = {
        id: uid('drv_'),
        name: payload.name,
        teamId: payload.teamId || null,
        number: payload.number === '' || payload.number === null || payload.number === undefined ? null : Number(payload.number)
      };
      this.data.drivers.push(driver);
      this.save();
      return driver;
    },

    updateDriver: function (id, payload) {
      var driver = this.data.drivers.find(function (d) { return d.id === id; });
      if (!driver) return null;
      if (payload.name !== undefined) driver.name = payload.name;
      if (payload.teamId !== undefined) driver.teamId = payload.teamId || null;
      if (payload.number !== undefined) driver.number = payload.number === '' || payload.number === null ? null : Number(payload.number);
      this.save();
      return driver;
    },

    deleteDriver: function (id) {
      var s = this.data;
      s.drivers = s.drivers.filter(function (d) { return d.id !== id; });
      s.driverAdjustments = s.driverAdjustments.filter(function (a) { return a.driverId !== id; });
      s.races.forEach(function (race) {
        race.results = race.results.filter(function (res) { return res.driverId !== id; });
      });
      this.save();
    },

    addTrack: function (payload) {
      var track = { id: uid('track_'), name: payload.name, location: payload.location || '' };
      this.data.tracks.push(track);
      this.save();
      return track;
    },

    updateTrack: function (id, payload) {
      var track = this.data.tracks.find(function (t) { return t.id === id; });
      if (!track) return null;
      if (payload.name !== undefined) track.name = payload.name;
      if (payload.location !== undefined) track.location = payload.location;
      this.save();
      return track;
    },

    deleteTrack: function (id) {
      var s = this.data;
      s.tracks = s.tracks.filter(function (t) { return t.id !== id; });
      s.races = s.races.filter(function (r) { return r.trackId !== id; });
      this.save();
    },

    addRace: function (payload) {
      var race = {
        id: uid('race_'),
        name: payload.name,
        trackId: payload.trackId,
        date: payload.date || '',
        results: []
      };
      this.data.races.push(race);
      this.save();
      return race;
    },

    updateRace: function (id, payload) {
      var race = this.data.races.find(function (r) { return r.id === id; });
      if (!race) return null;
      if (payload.name !== undefined) race.name = payload.name;
      if (payload.trackId !== undefined) race.trackId = payload.trackId;
      if (payload.date !== undefined) race.date = payload.date;
      this.save();
      return race;
    },

    deleteRace: function (id) {
      this.data.races = this.data.races.filter(function (r) { return r.id !== id; });
      this.save();
    },

    setResults: function (raceId, results) {
      var race = this.data.races.find(function (r) { return r.id === raceId; });
      if (!race) return null;
      race.results = results
        .filter(function (r) { return r && r.driverId && Number(r.position) >= 1; })
        .map(function (r) {
          var entry = { driverId: r.driverId, position: Math.round(Number(r.position)) };
          if (r.points !== undefined && r.points !== null && r.points !== '' && Number.isFinite(Number(r.points))) {
            entry.points = Number(r.points);
          }
          return entry;
        })
        .sort(function (a, b) { return a.position - b.position; });
      this.save();
      return race;
    },

    addAdjustment: function (kind, targetId, points, reason) {
      var adjustment = {
        id: uid('adj_'),
        points: Number(points) || 0,
        reason: reason || '',
        date: new Date().toISOString().slice(0, 10)
      };
      if (kind === 'team') {
        adjustment.teamId = targetId;
        this.data.teamAdjustments.push(adjustment);
      } else {
        adjustment.driverId = targetId;
        this.data.driverAdjustments.push(adjustment);
      }
      this.save();
      return adjustment;
    },

    deleteAdjustment: function (kind, id) {
      if (kind === 'team') {
        this.data.teamAdjustments = this.data.teamAdjustments.filter(function (a) { return a.id !== id; });
      } else {
        this.data.driverAdjustments = this.data.driverAdjustments.filter(function (a) { return a.id !== id; });
      }
      this.save();
    },

    /* ---------- league library ---------- */

    touchIndex: function () {
      if (!this.data || !this.activeId) return;
      var meta = {
        id: this.activeId,
        name: this.data.league.name,
        season: this.data.league.season,
        drivers: this.data.drivers.length,
        races: this.data.races.length,
        updatedAt: new Date().toISOString()
      };
      var found = false;
      this.index = this.index.map(function (entry) {
        if (entry.id !== meta.id) return entry;
        found = true;
        return Object.assign({}, entry, meta);
      });
      if (!found) this.index.unshift(meta);
      writeJSON(INDEX_KEY, this.index);
    },

    listLeagues: function () {
      return this.index.slice().sort(function (a, b) {
        return String(b.updatedAt).localeCompare(String(a.updatedAt));
      });
    },

    createLeague: function (options) {
      this.data = blankState(options && options.name, options && options.season);
      this.activeId = uid('league_');
      this.save();
      return this.activeId;
    },

    openLeague: function (id) {
      var raw = readJSON(LEAGUE_PREFIX + id);
      var state = raw ? normalize(raw) : null;
      if (!state) return false;
      this.data = state;
      this.activeId = id;
      return true;
    },

    deleteLeague: function (id) {
      try {
        global.localStorage.removeItem(LEAGUE_PREFIX + id);
      } catch (err) { /* ignore */ }
      this.index = this.index.filter(function (entry) { return entry.id !== id; });
      writeJSON(INDEX_KEY, this.index);
      if (this.activeId === id) {
        this.data = null;
        this.activeId = null;
      }
    },

    importLeague: function (text) {
      var parsed;
      try {
        parsed = JSON.parse(text);
      } catch (err) {
        return { ok: false, error: 'That file is not valid JSON.' };
      }
      var normalized = normalize(parsed);
      if (!normalized) {
        return { ok: false, error: 'This file does not look like an Axion Point System save.' };
      }
      this.data = normalized;
      this.activeId = uid('league_');
      this.save();
      return { ok: true, id: this.activeId };
    },

    leave: function () {
      if (this.data) this.save();
      this.data = null;
      this.activeId = null;
    },

    /* ---------- files ---------- */

    exportJSON: function () {
      if (!this.data) return '{}';
      var payload = clone(this.data);
      payload.app = 'axion-point-system';
      payload.exportedAt = new Date().toISOString();
      return JSON.stringify(payload, null, 2);
    },

    nextColor: function () {
      return TEAM_COLORS[this.data.teams.length % TEAM_COLORS.length];
    },

    today: function () {
      return new Date().toISOString().slice(0, 10);
    }
  };

  global.Store = Store;
})(window);
