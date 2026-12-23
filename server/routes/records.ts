import { Router } from 'express';
import fs from 'node:fs';
import { db, transaction } from '../db.ts';
import { audit, date, day, fail, id, notify, notifyRoles, oneOf, text } from '../util.ts';
import { isOffice, person, recordScope } from '../access.ts';
import { checkContent, filePath, hashFile, originalName, removeFile, upload } from '../upload.ts';
import { CONFIDENTIALITY } from '../../shared/constants.ts';
import type { Confidentiality, User } from '../../shared/constants.ts';

export const records = Router();

export const recordSelect = `SELECT r.id, CONCAT(c.code,'-',LPAD(r.id,5,'0')) AS ref, r.title, r.description, r.category_id AS categoryId,
  c.name AS category, r.owner_id AS ownerId, CONCAT(o.first_name,' ',o.last_name) AS owner, r.confidentiality, r.status, r.tags,
  r.record_date AS recordDate, DATE_ADD(r.record_date, INTERVAL c.retention_years YEAR) AS retainUntil, r.legal_hold AS legalHold,
  r.created_by AS createdBy, r.disposed_on AS disposedOn, r.disposal_reason AS disposalReason,
  (SELECT MAX(version) FROM record_versions v WHERE v.record_id=r.id) AS version
  FROM records r JOIN categories c ON c.id=r.category_id LEFT JOIN users o ON o.id=r.owner_id`;
const shape = (r: any) => ({ ...r, legalHold: !!r.legalHold });

async function load(u: User, recordId: number) {
  const [where, params] = recordScope(u);
  const row = await db.one(`${recordSelect} WHERE r.id=? AND ${where}`, [recordId, ...params]);
  if (!row) fail(404, 'Record not found.');
  return shape(row);
}
const canEdit = (u: User, r: any) => r.status !== 'disposed' && (isOffice(u) || (r.createdBy === u.id && r.status === 'pending'));
const canAddVersion = (u: User, r: any) => r.status !== 'disposed' && (isOffice(u) || r.createdBy === u.id);

records.get('/', async (req, res) => {
  const [where, params] = recordScope(req.user);
  res.json((await db.all(`${recordSelect} WHERE ${where} ORDER BY r.id DESC`, params)).map(shape));
});

records.get('/:id', async (req, res) => {
  const record = await load(req.user, id(req.params.id));
  const [versions, history] = await Promise.all([
    db.all(`SELECT v.id, v.version, v.file_name AS fileName, v.size, v.sha256, v.note, v.created_at AS at,
      CONCAT(u.first_name,' ',u.last_name) AS uploadedBy FROM record_versions v JOIN users u ON u.id=v.uploaded_by
      WHERE v.record_id=? ORDER BY v.version DESC`, [record.id]),
    db.all(`SELECT a.id, a.action, a.detail, a.created_at AS at, CONCAT(u.first_name,' ',u.last_name) AS actor
      FROM audit_log a LEFT JOIN users u ON u.id=a.user_id WHERE a.entity='record' AND a.entity_id=? ORDER BY a.id DESC LIMIT 100`, [record.id]),
  ]);
  res.json({ ...record, versions, history, canEdit: canEdit(req.user, record), canAddVersion: canAddVersion(req.user, record), canManage: isOffice(req.user) });
});

async function metadata(u: User, b: any) {
  const categoryId = id(b.categoryId);
  if (!(await db.one('SELECT id FROM categories WHERE id=?', [categoryId]))) fail(400, 'Choose a valid category.');
  let ownerId: number | null = b.ownerId ? id(b.ownerId) : null;
  if (u.role === 'employee') ownerId = u.id;
  else if (ownerId) await person(u, ownerId);
  else if (!isOffice(u)) fail(400, 'Choose whose record this is.');
  const confidentiality = oneOf(b.confidentiality, Object.keys(CONFIDENTIALITY) as Confidentiality[], 'confidentiality');
  if (!isOffice(u) && confidentiality === 'restricted') fail(403, 'Only the records office can file restricted records.');
  return {
    title: text(b.title, 'Title'), description: text(b.description, 'Description', 1000, false), category_id: categoryId,
    owner_id: ownerId, confidentiality, tags: text(b.tags, 'Tags', 200, false), record_date: date(b.recordDate, 'Record date'),
  };
}

records.post('/', upload.single('file'), async (req, res) => {
  const file = req.file;
  if (!file) fail(400, 'Choose a file to file as a record.');
  try {
    checkContent(file);
    const row = await metadata(req.user, req.body);
    // Records filed by employees wait for the records office to verify them.
    const status = req.user.role === 'employee' ? 'pending' : 'active';
    const newId = await transaction(async (tx) => {
      const added = (await tx.run('INSERT INTO records SET ?', [{ ...row, status, created_by: req.user.id }])).insertId;
      await tx.run('INSERT INTO record_versions (record_id,version,file_name,stored_name,size,sha256,note,uploaded_by) VALUES (?,1,?,?,?,?,?,?)',
        [added, originalName(file), file.filename, file.size, hashFile(file.filename), 'First filing', req.user.id]);
      await audit(req.user.id, 'record-file', 'record', added, row.title, tx);
      return added;
    });
    if (status === 'pending') await notifyRoles(['officer'], `Record to verify: ${row.title}`, `/records/${newId}`);
    else if (row.owner_id && row.owner_id !== req.user.id && row.confidentiality !== 'restricted')
      await notify(row.owner_id, `A record was added to your file: ${row.title}`, `/records/${newId}`);
    res.status(201).json({ id: newId });
  } catch (e) {
    removeFile(file.filename);
    throw e;
  }
});

records.put('/:id', async (req, res) => {
  const record = await load(req.user, id(req.params.id));
  if (!canEdit(req.user, record)) fail(403, 'You cannot edit this record.');
  const row = await metadata(req.user, req.body);
  await db.run('UPDATE records SET ? WHERE id=?', [row, record.id]);
  await audit(req.user.id, 'record-update', 'record', record.id, row.title);
  res.json({ ok: true });
});

records.post('/:id/versions', upload.single('file'), async (req, res) => {
  const file = req.file;
  if (!file) fail(400, 'Choose a file.');
  try {
    checkContent(file);
    const record = await load(req.user, id(req.params.id));
    if (!canAddVersion(req.user, record)) fail(403, 'You cannot add a version to this record.');
    const note = text(req.body.note, 'What changed', 300);
    await db.run('INSERT INTO record_versions (record_id,version,file_name,stored_name,size,sha256,note,uploaded_by) VALUES (?,?,?,?,?,?,?,?)',
      [record.id, record.version + 1, originalName(file), file.filename, file.size, hashFile(file.filename), note, req.user.id]);
    await audit(req.user.id, 'record-version', 'record', record.id, `Version ${record.version + 1}: ${note}`);
    res.status(201).json({ ok: true });
  } catch (e) {
    removeFile(file.filename);
    throw e;
  }
});

async function version(u: User, recordId: number, number: number) {
  const record = await load(u, recordId);
  const row = await db.one('SELECT file_name AS fileName, stored_name AS storedName, sha256 FROM record_versions WHERE record_id=? AND version=?', [record.id, number]);
  if (!row) fail(404, 'Version not found.');
  return { record, ...row };
}

records.get('/:id/versions/:n/download', async (req, res) => {
  const v = await version(req.user, id(req.params.id), id(req.params.n));
  if (!v.storedName || !fs.existsSync(filePath(v.storedName))) fail(404, 'The file is no longer available.');
  await audit(req.user.id, 'record-download', 'record', v.record.id, `Version ${req.params.n}`);
  res.download(filePath(v.storedName), v.fileName);
});

/** Confirms that the stored file is still byte-for-byte what was filed. */
records.post('/:id/versions/:n/verify', async (req, res) => {
  const v = await version(req.user, id(req.params.id), id(req.params.n));
  const intact = !!v.storedName && fs.existsSync(filePath(v.storedName)) && hashFile(v.storedName) === v.sha256;
  await audit(req.user.id, 'record-integrity', 'record', v.record.id, `Version ${req.params.n}: ${intact ? 'intact' : 'FAILED'}`);
  res.json({ intact });
});

function office(u: User) { if (!isOffice(u)) fail(403, 'Only the records office can do that.'); }

records.post('/:id/verify-filing', async (req, res) => {
  office(req.user);
  const record = await load(req.user, id(req.params.id));
  if (record.status !== 'pending') fail(409, 'This record is not waiting for verification.');
  await db.run(`UPDATE records SET status='active' WHERE id=?`, [record.id]);
  await audit(req.user.id, 'record-verify', 'record', record.id, record.title);
  await notify(record.createdBy, `Your record was verified: ${record.title}`, `/records/${record.id}`);
  res.json({ ok: true });
});

records.post('/:id/hold', async (req, res) => {
  office(req.user);
  const record = await load(req.user, id(req.params.id));
  const hold = !!req.body.hold;
  const reason = text(req.body.reason, 'Reason', 300);
  await db.run('UPDATE records SET legal_hold=? WHERE id=?', [hold ? 1 : 0, record.id]);
  await audit(req.user.id, hold ? 'record-hold' : 'record-release', 'record', record.id, reason);
  res.json({ ok: true });
});

/** Disposal destroys the files and keeps the description and audit trail. */
records.post('/:id/dispose', async (req, res) => {
  if (req.user.role !== 'admin') fail(403, 'Only an administrator can dispose of records.');
  const record = await load(req.user, id(req.params.id));
  if (record.status === 'disposed') fail(409, 'This record has already been disposed of.');
  if (record.legalHold) fail(409, 'This record is under a legal hold.');
  if (record.status !== 'pending' && record.retainUntil > day()) fail(409, `The retention period runs until ${record.retainUntil}.`);
  const reason = text(req.body.reason, 'Reason', 300);
  const files = await db.all('SELECT stored_name AS storedName FROM record_versions WHERE record_id=?', [record.id]);
  await db.run(`UPDATE records SET status='disposed', disposed_on=?, disposal_reason=? WHERE id=?`, [day(), reason, record.id]);
  await db.run(`UPDATE record_versions SET stored_name='' WHERE record_id=?`, [record.id]);
  files.forEach((f) => f.storedName && removeFile(f.storedName));
  await audit(req.user.id, 'record-dispose', 'record', record.id, reason);
  res.json({ ok: true });
});
