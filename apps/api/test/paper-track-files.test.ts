import { PDFDocument } from 'pdf-lib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createPlatformAdmin, createTenant, createUnit, login, nextMobile, PNG, registerStudent, setPasswordViaReset, startApp, sysPool, type TenantFixture, type TestApp } from './helpers.js';

/** Phase 6 — each track decides the manuscript's formats/size and the further files a paper comes with. */
describe('paper files per track', () => {
  let t: TestApp;
  let tf: TenantFixture;
  let managerToken = '';
  let authorToken = '';
  let track = '';
  const pool = sysPool();

  const upload = async (purpose: string, buf: Buffer, name: string) =>
    (await t.http.post('/v1/files').set(as(authorToken, tf.slug)).field('purpose', purpose).attach('file', buf, name).expect(201)).body.id as string;
  const pdf = async () => {
    const doc = await PDFDocument.create();
    doc.addPage().drawText('manuscript');
    return Buffer.from(await doc.save());
  };
  // the body is built (and its uploads awaited) before the request starts
  const send = (path: string, body: object) => t.http.post(path).set(as(authorToken, tf.slug)).send(body);
  const draft = async () =>
    (await t.http.post('/v1/papers').set(as(authorToken, tf.slug)).send({ trackId: track, title: 'مقاله آزمایشی', degree: 'msc' }).expect(201)).body.id as string;

  const RULES = {
    formats: ['pdf'],
    maxMb: 5,
    extras: [
      { key: 'copyright', label: 'فرم واگذاری حق نشر', formats: ['pdf', 'image'], required: true },
      { key: 'cover', label: 'نامه همراه', formats: ['pdf'], required: false },
    ],
  };

  beforeAll(async () => {
    t = await startApp();
    const platform = await createPlatformAdmin(t);
    tf = await createTenant(t, platform.token);
    const unit = (await createUnit(t, tf, 'دانشکده فنی')).id;
    const roles: { id: string; key: string }[] = (await t.http.get('/v1/admin/roles').set(as(tf.adminToken, tf.slug))).body;
    const mobile = nextMobile();
    const inv = await t.http.post('/v1/admin/memberships/invite').set(as(tf.adminToken, tf.slug)).send({ kind: 'staff', fullName: 'مدیر محور', mobile, unitId: unit }).expect(201);
    await t.http
      .post('/v1/admin/role-assignments')
      .set(as(tf.adminToken, tf.slug))
      .send({ membershipId: inv.body.membershipId, roleId: roles.find((r) => r.key === 'review_manager')!.id, scopeType: 'tenant' })
      .expect(201);
    await setPasswordViaReset(t, mobile, 'Person#Pass123');
    managerToken = await login(t, mobile, 'Person#Pass123');
    const s = await registerStudent(t, tf, unit);
    await t.http.post(`/v1/admin/memberships/${s.membershipId}/approve`).set(as(tf.adminToken, tf.slug)).send({}).expect(200);
    authorToken = await login(t, s.mobile, s.password);
  });

  afterAll(async () => {
    await pool.end();
    await t.close();
  });

  it('a new track gets the default rules; bad rules are refused', async () => {
    const tr = await t.http.post('/v1/admin/paper-tracks').set(as(managerToken, tf.slug)).send({ nameFa: 'محور فنی', reviewMode: 'open' }).expect(201);
    track = tr.body.id;
    expect(tr.body.fileRules).toEqual({ formats: ['pdf', 'docx'], maxMb: null, extras: [] });
    const bad = await t.http
      .patch(`/v1/admin/paper-tracks/${track}`)
      .set(as(managerToken, tf.slug))
      .send({ fileRules: { formats: ['pdf'], extras: [{ key: 'a', label: 'یک', formats: ['pdf'] }, { key: 'a', label: 'دو', formats: ['pdf'] }] } })
      .expect(400);
    expect(bad.body.error.code).toBe('VALIDATION_FAILED');
    const ok = await t.http.patch(`/v1/admin/paper-tracks/${track}`).set(as(managerToken, tf.slug)).send({ fileRules: RULES }).expect(200);
    expect(ok.body.fileRules.extras).toHaveLength(2);
  });

  it('the manuscript must be in the track formats and the required files must come with it', async () => {
    const id = await draft();
    const missing = await send(`/v1/papers/${id}/submit`, { manuscriptFileId: await upload('paper_manuscript', await pdf(), 'm.pdf') }).expect(400);
    expect(missing.body.error.details.field).toBe('extraFiles.copyright');

    const wrongPurpose = await upload('paper_manuscript', await pdf(), 'c.pdf');
    const r1 = await send(`/v1/papers/${id}/submit`, { manuscriptFileId: await upload('paper_manuscript', await pdf(), 'm.pdf'), extraFiles: { copyright: wrongPurpose } })
      .expect(400);
    expect(r1.body.error.details.field).toBe('extraFiles.copyright');

    const unknown = await send(`/v1/papers/${id}/submit`, { manuscriptFileId: await upload('paper_manuscript', await pdf(), 'm.pdf'), extraFiles: { copyright: await upload('paper_attachment', PNG, 'c.png'), other: await upload('paper_attachment', PNG, 'o.png') } })
      .expect(400);
    expect(unknown.body.error.details.field).toBe('extraFiles.other');

    const coverAsPng = await send(`/v1/papers/${id}/submit`, { manuscriptFileId: await upload('paper_manuscript', await pdf(), 'm.pdf'), extraFiles: { copyright: await upload('paper_attachment', PNG, 'c.png'), cover: await upload('paper_attachment', PNG, 'x.png') } })
      .expect(415);
    expect(coverAsPng.body.error.code).toBe('FILE_TYPE_NOT_ALLOWED');

    const done = await send(`/v1/papers/${id}/submit`, { manuscriptFileId: await upload('paper_manuscript', await pdf(), 'm.pdf'), extraFiles: { copyright: await upload('paper_attachment', PNG, 'c.png') } })
      .expect(200);
    expect(done.body.status).toBe('submitted');
    expect(done.body.fileRules.extras[0].key).toBe('copyright');
    expect(done.body.versions[0].extras).toEqual([expect.objectContaining({ key: 'copyright', label: 'فرم واگذاری حق نشر', file: expect.objectContaining({ originalName: 'c.png' }) })]);

    const mv = await t.http.get(`/v1/admin/papers/${id}`).set(as(managerToken, tf.slug)).expect(200);
    expect(mv.body.versions[0].extras[0].key).toBe('copyright');
    expect(mv.body.track.fileRules.formats).toEqual(['pdf']);

    // a revision without new extra files keeps the earlier ones
    await t.http.post(`/v1/admin/papers/${id}/screen`).set(as(managerToken, tf.slug)).send({ decision: 'request_fix', note: 'قالب را اصلاح کنید' }).expect(200);
    const rev = await send(`/v1/papers/${id}/revision`, { manuscriptFileId: await upload('paper_manuscript', await pdf(), 'm2.pdf'), extraFiles: { cover: await upload('paper_attachment', await pdf(), 'cover.pdf') } })
      .expect(200);
    expect(rev.body.versions[1].extras.map((x: { key: string }) => x.key).sort()).toEqual(['copyright', 'cover']);
  });

  it('a Word manuscript is refused when the track takes PDF only', async () => {
    const id = await draft();
    const r = await send(`/v1/papers/${id}/submit`, { manuscriptFileId: await upload('paper_manuscript', DOCX, 'm.docx'), extraFiles: { copyright: await upload('paper_attachment', PNG, 'c.png') } })
      .expect(415);
    expect(r.body.error.details.field).toBe('manuscriptFileId');
  });
});

// a minimal Word package: enough for content sniffing (zip header + [Content_Types].xml + word/)
const DOCX = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('....[Content_Types].xml....word/document.xml....', 'latin1')]);
