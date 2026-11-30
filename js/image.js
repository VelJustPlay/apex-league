/* ============================================================
   Axion Point System — standings image export
   Draws a shareable points-status card on a canvas (no dependencies).
   ============================================================ */
(function () {
  'use strict';

  var WIDTH = 1200;
  var PAD = 64;
  var HEADER_H = 186;
  var TITLE_H = 54;
  var ROW_H = 56;
  var GAP = 30;
  var FOOTER_H = 78;
  var SCALE = 2;

  var MEDALS = [
    { light: '#fff3c4', mid: '#f7c948', dark: '#9a6b08', text: '#2a1a03' },
    { light: '#ffffff', mid: '#d3dcea', dark: '#7e8b9c', text: '#1d2430' },
    { light: '#ffd9bd', mid: '#d98b5f', dark: '#7a3d19', text: '#2a1206' }
  ];

  function fmt(value) {
    var n = Number(value) || 0;
    return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
  }

  function slug(value) {
    return String(value || 'league')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'league';
  }

  function totalLabel(value) {
    var n = Number(value) || 0;
    return n > 0 ? '+' + fmt(n) : fmt(n);
  }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function clipText(ctx, text, max) {
    text = String(text || '');
    if (ctx.measureText(text).width <= max) return text;
    var cut = text;
    while (cut.length > 1 && ctx.measureText(cut + '\u2026').width > max) cut = cut.slice(0, -1);
    return cut + '\u2026';
  }

  function drawMedal(ctx, x, y, radius, rank) {
    var colors = MEDALS[Math.min(rank, 3) - 1];
    var g = ctx.createLinearGradient(x - radius, y - radius, x + radius, y + radius);
    g.addColorStop(0, colors.light);
    g.addColorStop(0.55, colors.mid);
    g.addColorStop(1, colors.dark);
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.stroke();
    ctx.fillStyle = colors.text;
    ctx.font = '700 15px "Rajdhani", "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(rank), x, y + 1);
    ctx.restore();
  }

  function drawLogo(ctx, logo, x, y, size) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
    ctx.closePath();
    if (logo) {
      ctx.clip();
      ctx.drawImage(logo, x, y, size, size);
    } else {
      var g = ctx.createLinearGradient(x, y, x + size, y + size);
      g.addColorStop(0, '#7c3aed');
      g.addColorStop(1, '#c026d3');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '800 44px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('A', x + size / 2, y + size / 2 + 2);
    }
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, size / 2 - 1, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(232,121,249,0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  function loadLogo() {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = 'assets/axion-logo.png';
    });
  }

  function waitFonts() {
    if (!document.fonts || !document.fonts.ready) return Promise.resolve();
    return Promise.race([
      document.fonts.ready.catch(function () {}),
      new Promise(function (resolve) { setTimeout(resolve, 1200); })
    ]);
  }

  function dateLabel() {
    try {
      return new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch (err) {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function drawSectionTitle(ctx, baseline, title, tag, right) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = '#f4eeff';
    ctx.font = '700 24px "Outfit", sans-serif';
    ctx.fillText(title, PAD, baseline);
    var titleWidth = ctx.measureText(title).width;

    ctx.font = '700 11px "Outfit", sans-serif';
    var tagWidth = ctx.measureText(tag).width + 18;
    roundRect(ctx, PAD + titleWidth + 12, baseline - 10, tagWidth, 20, 6);
    ctx.fillStyle = 'rgba(168,85,247,0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(168,85,247,0.32)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#d8b4fe';
    ctx.textAlign = 'center';
    ctx.fillText(tag, PAD + titleWidth + 12 + tagWidth / 2, baseline + 1);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#8d7cae';
    ctx.font = '500 13px "Outfit", sans-serif';
    ctx.fillText(right, WIDTH - PAD, baseline);
    ctx.textAlign = 'left';
  }

  function rowBackground(ctx, y, leader) {
    var w = WIDTH - PAD * 2;
    var h = ROW_H - 6;
    roundRect(ctx, PAD, y, w, h, 12);
    if (leader) {
      var g = ctx.createLinearGradient(PAD, 0, PAD + w, 0);
      g.addColorStop(0, 'rgba(247,201,72,0.16)');
      g.addColorStop(0.65, 'rgba(247,201,72,0.04)');
      g.addColorStop(1, 'rgba(247,201,72,0.01)');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(247,201,72,0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.026)';
      ctx.fill();
    }
  }

  function drawDriverRows(ctx, drivers, top) {
    var pointsX = WIDTH - PAD - 18;
    var nameX = PAD + 58;

    drivers.forEach(function (driver, index) {
      var y = top + index * ROW_H;
      var cy = y + (ROW_H - 6) / 2;
      var leader = index === 0;

      rowBackground(ctx, y, leader);

      var rank = index + 1;
      if (rank <= 3) {
        drawMedal(ctx, PAD + 28, cy, 15, rank);
      } else {
        ctx.fillStyle = '#8d7cae';
        ctx.font = '600 17px "Rajdhani", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(rank), PAD + 28, cy);
        ctx.textAlign = 'left';
      }

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = leader ? '#ffe9a3' : '#f4eeff';
      ctx.font = '600 17px "Outfit", sans-serif';
      ctx.fillText(clipText(ctx, driver.name, pointsX - nameX - 96), nameX, cy - 8);

      var teamName = driver.team ? driver.team.name : 'Free agent';
      var color = driver.color || '#8b7aa8';
      ctx.beginPath();
      ctx.arc(nameX + 4, cy + 11, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.fillStyle = '#a394c4';
      ctx.font = '400 12.5px "Outfit", sans-serif';
      var meta = teamName;
      if (driver.adj !== 0) meta += '  \u00b7  adj ' + totalLabel(driver.adj);
      ctx.fillText(clipText(ctx, meta, pointsX - (nameX + 16) - 90), nameX + 16, cy + 11);

      ctx.textAlign = 'right';
      ctx.fillStyle = leader ? '#ffe9a3' : '#f6efff';
      ctx.font = '700 24px "Rajdhani", "Outfit", sans-serif';
      ctx.fillText(fmt(driver.total), pointsX, cy);
      ctx.textAlign = 'left';
    });
  }

  function drawTeamRows(ctx, teams, top) {
    var pointsX = WIDTH - PAD - 18;
    var nameX = PAD + 58;

    if (!teams.length) {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#8d7cae';
      ctx.font = '500 15px "Outfit", sans-serif';
      ctx.fillText('No constructors yet \u2014 add teams to score the WCC.', PAD + 4, top + 26);
      return;
    }

    teams.forEach(function (team, index) {
      var y = top + index * ROW_H;
      var cy = y + (ROW_H - 6) / 2;
      var leader = index === 0;

      rowBackground(ctx, y, leader);

      var rank = index + 1;
      if (rank <= 3) {
        drawMedal(ctx, PAD + 28, cy, 15, rank);
      } else {
        ctx.fillStyle = '#8d7cae';
        ctx.font = '600 17px "Rajdhani", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(rank), PAD + 28, cy);
        ctx.textAlign = 'left';
      }

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = leader ? '#ffe9a3' : '#f4eeff';
      ctx.font = '600 17px "Outfit", sans-serif';
      ctx.fillText(clipText(ctx, team.name, pointsX - nameX - 96), nameX, cy - 8);

      ctx.beginPath();
      ctx.arc(nameX + 4, cy + 11, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = team.color || '#8b7aa8';
      ctx.fill();
      ctx.fillStyle = '#a394c4';
      ctx.font = '400 12.5px "Outfit", sans-serif';
      var meta = (team.manufacturer || 'Independent') + '  \u00b7  ' + team.drivers.length +
        ' driver' + (team.drivers.length === 1 ? '' : 's');
      if (team.adj !== 0) meta += '  \u00b7  adj ' + totalLabel(team.adj);
      ctx.fillText(clipText(ctx, meta, pointsX - (nameX + 16) - 90), nameX + 16, cy + 11);

      ctx.textAlign = 'right';
      ctx.fillStyle = leader ? '#ffe9a3' : '#f6efff';
      ctx.font = '700 24px "Rajdhani", "Outfit", sans-serif';
      ctx.fillText(fmt(team.total), pointsX, cy);
      ctx.textAlign = 'left';
    });
  }

  function render(data, c, logo) {
    var drivers = c.drivers;
    var teams = c.teams;
    var teamRows = Math.max(teams.length, 1);
    var wdcTop = HEADER_H + TITLE_H;
    var wccTop = wdcTop + drivers.length * ROW_H + GAP + TITLE_H;
    var footerTop = wccTop + teamRows * ROW_H + 24;
    var height = Math.round(footerTop + FOOTER_H);

    var canvas = document.createElement('canvas');
    canvas.width = WIDTH * SCALE;
    canvas.height = height * SCALE;
    var ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is not available.');
    ctx.scale(SCALE, SCALE);

    var bg = ctx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, '#150a28');
    bg.addColorStop(0.55, '#0b0616');
    bg.addColorStop(1, '#07040e');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WIDTH, height);

    var glow = ctx.createRadialGradient(120, 0, 0, 120, 0, 720);
    glow.addColorStop(0, 'rgba(124,58,237,0.42)');
    glow.addColorStop(0.55, 'rgba(124,58,237,0.08)');
    glow.addColorStop(1, 'rgba(124,58,237,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, WIDTH, height);

    var glowTwo = ctx.createRadialGradient(WIDTH - 80, height, 0, WIDTH - 80, height, 640);
    glowTwo.addColorStop(0, 'rgba(232,121,249,0.18)');
    glowTwo.addColorStop(1, 'rgba(232,121,249,0)');
    ctx.fillStyle = glowTwo;
    ctx.fillRect(0, 0, WIDTH, height);

    ctx.strokeStyle = 'rgba(168,85,247,0.24)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, WIDTH - 1, height - 1);

    drawLogo(ctx, logo, PAD, 40, 92);

    var titleX = PAD + 118;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 38px "Outfit", sans-serif';
    ctx.fillText(clipText(ctx, data.league.name, WIDTH - PAD - titleX - 250), titleX, 80);

    ctx.fillStyle = '#b9a6d6';
    ctx.font = '500 17px "Outfit", sans-serif';
    ctx.fillText(clipText(ctx, data.league.season, 460), titleX, 116);

    var scored = c.races.filter(function (race) { return race.hasResults; }).length;

    ctx.textAlign = 'right';
    ctx.fillStyle = '#e879f9';
    ctx.font = '700 14px "Outfit", sans-serif';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '2.5px';
    ctx.fillText('POINTS STATUS', WIDTH - PAD, 66);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

    ctx.fillStyle = '#a394c4';
    ctx.font = '500 14px "Outfit", sans-serif';
    ctx.fillText(dateLabel(), WIDTH - PAD, 94);
    ctx.fillText(scored + ' of ' + c.races.length + ' races scored', WIDTH - PAD, 118);
    ctx.textAlign = 'left';

    ctx.strokeStyle = 'rgba(168,85,247,0.22)';
    ctx.beginPath();
    ctx.moveTo(PAD, 160);
    ctx.lineTo(WIDTH - PAD, 160);
    ctx.stroke();

    drawSectionTitle(ctx, HEADER_H + 26, "Drivers' championship", 'WDC',
      drivers.length + ' driver' + (drivers.length === 1 ? '' : 's'));
    drawDriverRows(ctx, drivers, wdcTop);

    drawSectionTitle(ctx, wccTop - 28, "Constructors' championship", 'WCC',
      teams.length + ' team' + (teams.length === 1 ? '' : 's'));
    drawTeamRows(ctx, teams, wccTop);

    ctx.strokeStyle = 'rgba(168,85,247,0.22)';
    ctx.beginPath();
    ctx.moveTo(PAD, footerTop);
    ctx.lineTo(WIDTH - PAD, footerTop);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#8d7cae';
    ctx.font = '500 12.5px "Outfit", sans-serif';
    ctx.fillText('Generated ' + dateLabel() + '  \u00b7  Axion Point System', PAD, footerTop + 34);

    var scaleText = 'Points ' + (data.points || []).slice(0, 10).map(fmt).join(' \u00b7 ');
    var maxPointsWidth = WIDTH - PAD * 2 - 300;
    ctx.textAlign = 'right';
    ctx.font = '500 12.5px "Rajdhani", "Outfit", sans-serif';
    ctx.fillText(clipText(ctx, scaleText, maxPointsWidth), WIDTH - PAD, footerTop + 34);
    ctx.textAlign = 'left';

    return canvas;
  }

  function canvasBlob(canvas, type, quality) {
    return new Promise(function (resolve, reject) {
      if (!canvas.toBlob) {
        reject(new Error('toBlob is not supported.'));
        return;
      }
      try {
        canvas.toBlob(function (blob) {
          if (blob) resolve(blob);
          else reject(new Error('The image could not be encoded.'));
        }, type, quality);
      } catch (err) {
        reject(err);
      }
    });
  }

  function download(blob, name) {
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    setTimeout(function () {
      link.remove();
      URL.revokeObjectURL(url);
    }, 4000);
    return name;
  }

  function save(format) {
    var data = window.Store.data;
    if (!data) return Promise.reject(new Error('No league is open.'));
    if (!data.drivers.length) return Promise.reject(new Error('No drivers to draw.'));

    var kind = format === 'jpg' || format === 'jpeg' ? 'jpg' : 'png';
    var mime = kind === 'jpg' ? 'image/jpeg' : 'image/png';
    var quality = kind === 'jpg' ? 0.92 : undefined;
    var name = 'axion-point-' + slug(data.league.name) + '-points.' + kind;

    return waitFonts()
      .catch(function () {})
      .then(function () { return loadLogo(); })
      .then(function (logo) {
        var c = window.Store.compute();
        var canvas = render(data, c, logo);
        return canvasBlob(canvas, mime, quality).catch(function () {
          // A local file:// logo can taint the canvas; retry with a drawn monogram.
          var fallback = render(data, c, null);
          return canvasBlob(fallback, mime, quality);
        });
      })
      .then(function (blob) {
        return download(blob, name);
      });
  }

  window.StandingsImage = { save: save };
})();
