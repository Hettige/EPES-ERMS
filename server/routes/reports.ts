import { Router } from 'express';
import { buildReport } from '../reports/build.ts';
import { toCsv, toExcel, toPdf } from '../reports/render.ts';
import { audit, oneOf } from '../util.ts';

export const reports = Router();

reports.get('/:type', async (req, res) => {
  const report = await buildReport(req.user, req.params.type, req.query as Record<string, string>);
  const format = oneOf(req.query.format ?? 'json', ['json', 'pdf', 'xlsx', 'csv'] as const, 'format');
  if (format === 'json') return res.json(report);
  await audit(req.user.id, 'report-export', 'report', null, `${report.title} (${format})`);
  res.attachment(`erms-${req.params.type}-${new Date().toISOString().slice(0, 10)}.${format}`);
  if (format === 'csv') return res.type('text/csv; charset=utf-8').send(toCsv(report));
  res.send(format === 'pdf' ? await toPdf(report) : await toExcel(report));
});
