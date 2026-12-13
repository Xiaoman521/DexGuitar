// Private standalone Apps Script. Only the verified project owner should install it.
// Never publish this as a web app or add collaborators to this script.
const PROJECT = 'dexguitar-b75da6e13d';
const REVIEW = 'https://' + PROJECT + '.web.app/#review';
const CURSOR = 'review.cursor.' + PROJECT;
const HANDLER = 'notifyDexGuitar';
const BATCH = 100;

function installDexGuitar() {
  ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL);
  // Check access first. Reinstalling keeps the last successfully mailed position.
  recipient_();
  pending_(PropertiesService.getUserProperties().getProperty(CURSOR));
  MailApp.getRemainingDailyQuota();
  const jobs = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === HANDLER);
  if (!jobs.length) ScriptApp.newTrigger(HANDLER).timeBased().everyMinutes(5).create();
  jobs.slice(1).forEach(t => ScriptApp.deleteTrigger(t));
  console.log('DexGuitar review notifications enabled');
}

function notifyDexGuitar() {
  const lock = LockService.getUserLock();
  if (!lock.tryLock(1000)) return;
  try {
    const saved = PropertiesService.getUserProperties();
    const rows = pending_(saved.getProperty(CURSOR));
    if (!rows.length) return;
    if (MailApp.getRemainingDailyQuota() < 1) return;
    const count = (rows.length === BATCH ? '至少 ' : '') + rows.length + ' 份';
    const subject = 'DexGuitar · ' + count + '新投稿待审核';
    const intro = '社区收到' + count + '新投稿。通过审核后，作品才会在广场显示。';
    const note = '请用审核账号登录。如作者已撤回，列表会自动更新。';
    MailApp.sendEmail({
      to: recipient_(), name: 'DexGuitar', subject,
      body: [intro, '查看待审投稿', REVIEW, note].join('\n\n'),
      htmlBody: '<div style="font:16px/1.7 system-ui,sans-serif;background:#111816;color:#eff5f2;padding:32px;border-radius:16px;max-width:520px">' +
        '<strong style="color:#bef570">DexGuitar</strong><h2 style="margin:18px 0">社区投稿审核</h2><p>' + intro +
        '</p><a href="' + REVIEW + '" style="display:inline-block;background:#bef570;color:#152010;font-weight:600;text-decoration:none;padding:10px 20px;border-radius:9px;margin:8px 0">查看待审投稿 ↗</a>' +
        '<p style="color:#b5c4be;font-size:13px">' + note + '</p></div>'
    });
    // A failed read or send must leave the cursor untouched.
    saved.setProperty(CURSOR, JSON.stringify(rows[rows.length - 1]));
  } finally {
    lock.releaseLock();
  }
}

function stopDexGuitar() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === HANDLER)
    .forEach(t => ScriptApp.deleteTrigger(t));
}

function recipient_() {
  const email = Session.getEffectiveUser().getEmail();
  if (!email || !/^[^@,;\s]+@[^@,;\s]+$/.test(email)) throw new Error('No verified script owner.');
  return email;
}

function pending_(cursor) {
  const root = 'projects/' + PROJECT + '/databases/(default)/documents';
  const field = fieldPath => ({fieldPath});
  const query = {
    from: [{collectionId: 'submissions'}],
    select: {fields: [field('created')]},
    orderBy: ['created', '__name__'].map(k => ({field: field(k), direction: 'ASCENDING'})),
    limit: BATCH
  };
  if (cursor) query.startAt = {values: JSON.parse(cursor), before: false};
  const result = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/' + root + ':runQuery', {
    method: 'post', contentType: 'application/json', followRedirects: false, muteHttpExceptions: true,
    headers: {Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'x-goog-user-project': PROJECT},
    payload: JSON.stringify({structuredQuery: query})
  });
  if (result.getResponseCode() !== 200) throw new Error('Firestore review query failed (' + result.getResponseCode() + ').');
  const rows = JSON.parse(result.getContentText());
  return rows.filter(row => row.document).map(({document}) => {
    const time = document.fields.created.timestampValue;
    const path = document.name;
    if (!time || !path.startsWith(root + '/submissions/')) throw new Error('Unexpected submission format.');
    return [{timestampValue: time}, {referenceValue: path}];
  });
}
