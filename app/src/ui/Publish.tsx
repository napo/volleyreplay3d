import { useEffect, useState } from 'react';
import { generateDvw, type DvwData, type DvwReport, type TeamId } from '../core/dvw';
import { plainError } from '../core/flow';
import type { NumbersFile } from '../core/numbers';
import { idbGet } from '../platform/modelStore';
import { useI18n } from './i18n';

// W6 Publish: the friend's exit door. Download data.json, or export a
// DataVolley .dvw scout so video + DVW go into OpenVolleyScout for
// statistics (napo's goal — no statistics screens of our own).
// Numbers/lineups honesty is stated on screen before the download,
// not buried in the file.
// Strings go through t() (English source, Italian dictionary in
// core/i18nItApp.ts). Error state holds the English source — plainError
// output or a known thrown message — and is translated at render time,
// so switching language retranslates it; unknown raw errors (e.g. a
// JSON.parse message) fall back to their original text.

function download(name: string, text: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export default function Publish({ videoFile }: { videoFile: File | null }) {
  const { t } = useI18n();
  const [data, setData] = useState<DvwData | null>(null);
  // Either a file name (shown as-is) or the English source string for
  // the browser-saved reconstruction, translated at render time.
  const [source, setSource] = useState('');
  const [homeTeam, setHomeTeam] = useState<TeamId>('R');
  const [report, setReport] = useState<DvwReport | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    idbGet<{ data: DvwData }>('vr3d-reconstruction')
      .then((saved) => {
        if (saved?.data?.rallies?.length) {
          setData(saved.data);
          setSource('browser reconstruction saved on this computer');
        }
      })
      .catch(() => setError(plainError('IndexedDB unavailable')));
  }, []);

  function loadDataJson(file: File) {
    setError('');
    file
      .text()
      .then((text) => {
        const parsed = JSON.parse(text) as DvwData;
        if (!Array.isArray(parsed.rallies) || parsed.rallies.length === 0)
          throw new Error('That file has no rallies — pick a data.json from a reconstruction.');
        setData(parsed);
        setSource(file.name);
        setReport(null);
      })
      .catch((e) => setError(plainError(String(e instanceof Error ? e.message : e))));
  }

  function exportDvw() {
    if (!data) return;
    setError('');
    try {
      let numbers: NumbersFile | null = null;
      try {
        const saved = JSON.parse(localStorage.getItem('vr3d-numeri') || 'null');
        if (saved?.identities) numbers = saved as NumbersFile;
      } catch {
        /* numbers are optional; placeholders will be declared */
      }
      const result = generateDvw(data, {
        homeTeam,
        numbers,
        videoName: videoFile?.name ?? data.meta.sourceVideo ?? undefined,
      });
      setReport(result);
      download('volleyreplay3d.dvw', result.text, 'text/plain');
    } catch (e) {
      setError(plainError(String(e instanceof Error ? e.message : e)));
    }
  }

  const rallies = data?.rallies.length ?? 0;
  const last = data?.rallies[rallies - 1];

  return (
    <section>
      <h2>{t('Publish / export')}</h2>
      <p>
        {t(
          'Two ways out, both local files: data.json (the full reconstruction, for the 3D replay) and a DataVolley .dvw scout for statistics in OpenVolleyScout — open your video plus the .dvw there and every action is synced to the footage.',
        )}
      </p>
      {error && <p className="warn">{t(error)}</p>}
      {data ? (
        <div className="project-card">
          <h3>{t('Reconstruction ready')}</h3>
          <p>
            {last
              ? t('Source: {source}. {n} rallies, final score {a}-{b} (Red-Blue).', {
                  source: t(source),
                  n: rallies,
                  a: last.score[0],
                  b: last.score[1],
                })
              : t('Source: {source}. {n} rallies.', { source: t(source), n: rallies })}
          </p>
          <div className="actions">
            <button onClick={() => download('data.json', JSON.stringify(data), 'application/json')}>
              {t('Download data.json')}
            </button>
            <label>
              {t('Home team in DVW')}{' '}
              <select value={homeTeam} onChange={(e) => setHomeTeam(e.target.value as TeamId)}>
                <option value="R">{t('Red (left in video)')}</option>
                <option value="B">{t('Blue (right in video)')}</option>
              </select>
            </label>
            <button onClick={exportDvw}>{t('Export .dvw for OpenVolleyScout')}</button>
          </div>
          <p className="warn">
            {t(
              'Before trusting the statistics: jersey numbers come from your confirmations on the Jersey numbers screen — without them the file uses declared placeholder numbers 1–6. Evaluations are conservative estimates from rally outcomes, lineups start from the first rally and rotate on side-outs, and no substitutions or libero swaps are invented. Confirm lineups in OpenVolleyScout before using rotation statistics.',
            )}
          </p>
          {report && (
            <p>
              {t(
                'Exported: {rows} scout rows ({touches} touches, {points} points), final score {a}-{b} (home-away).',
                {
                  rows: report.rows,
                  touches: report.touches,
                  points: report.points,
                  a: report.finalScore[0],
                  b: report.finalScore[1],
                },
              )}{' '}
              {report.placeholderNumbers && <>{t('Placeholder numbers are declared in the file.')} </>}
              {report.skippedGenericContacts > 0 &&
                t('{n} generic contacts were omitted rather than invented.', {
                  n: report.skippedGenericContacts,
                })}
            </p>
          )}
        </div>
      ) : (
        <p className="warn">
          {t(
            'No reconstruction saved on this computer yet. Finish the checklist on the left (calibrate → mark rallies → ball → players → reconstruct), or load an existing data.json below.',
          )}
        </p>
      )}
      <div className="pick">
        <label>
          {t('Load a data.json instead')}{' '}
          <input
            type="file"
            accept=".json,application/json"
            onChange={(e) => e.target.files?.[0] && loadDataJson(e.target.files[0])}
          />
        </label>
      </div>
    </section>
  );
}
