// Server versions cover immutable acknowledged revisions. Local edits can share
// a base version, so their effective payload also participates in the key.
export function createForecastCache(fit) {
  let previous, lastDay, lastScope, result;
  return (rows, today, scope = '') => {
    const versions = new Map();
    let changed = !previous || today !== lastDay || scope !== lastScope || previous.size !== rows.length;
    for (const row of rows) {
      const version = `${row.kind}/${row.version}/${row.deleted ? 1 : 0}/${row.local ? JSON.stringify(row.data) : ''}`;
      versions.set(row.id, version);
      if (!changed && previous.get(row.id) !== version) changed = true;
    }
    if (changed) {
      result = fit(rows, {today, scope});
      previous = versions;
      lastDay = today;
      lastScope = scope;
    }
    return result;
  };
}

export function nextShanghaiDayDelay(today, now) {
  return Math.max(1, Date.parse(`${today}T00:00:00+08:00`) + 86400000 - now);
}
