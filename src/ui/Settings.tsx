import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import type { SB } from '../app/useStudyBuddy';
import type { BackupFile } from '../storage/backup';
import { nightKey } from '../domain/night';
import { SUBJECT_IDS, subjectName } from '../domain/subjects';
import type { Settings as SettingsData, SubjectId } from '../domain/types';

const FONT_SIZES: { scale: SettingsData['fontScale']; label: string }[] = [
  { scale: 1, label: 'Normal' },
  { scale: 1.15, label: 'Large' },
  { scale: 1.3, label: 'Larger' },
];
const EXPORT_FAILED = "Couldn't make the backup. Try again.";

function toFile(backup: BackupFile): File {
  const name = `study-buddy-backup-${nightKey(new Date())}.json`;
  return new File([JSON.stringify(backup)], name, { type: 'application/json' });
}

function download(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  // Safari may still be reading the file just after the click.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Hands the backup to the share sheet, or downloads it where files can't be shared.
 * `share` is called before anything is awaited: iOS only allows it during the tap itself.
 */
async function sendFile(file: File): Promise<'Backup ready.' | 'Backup not saved.'> {
  if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'Backup ready.';
    } catch (error) {
      if ((error as Error).name === 'AbortError') return 'Backup not saved.';
      // The share sheet refused: fall back to a download.
    }
  }
  download(file);
  return 'Backup ready.';
}

export function Settings({ sb, onClose }: { sb: SB; onClose(): void }) {
  const { settings } = sb;
  const [key, setKey] = useState(settings.apiKey);
  const [showKey, setShowKey] = useState(false);
  const [exportMessage, setExportMessage] = useState('');
  const [importMessage, setImportMessage] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [pending, setPending] = useState<{ raw: unknown } | null>(null);
  const readyFile = useRef<File | null>(null);

  // Build the file ahead of the tap. New settings (saved here, or from an import) make it stale.
  const { prepareBackup } = sb;
  useEffect(() => {
    let stale = false;
    readyFile.current = null;
    void prepareBackup().then((backup) => {
      if (!stale && backup) readyFile.current = toFile(backup);
    });
    return () => {
      stale = true;
    };
  }, [settings, prepareBackup]);

  const current = sb.track?.current.subject;
  const enabledCount = SUBJECT_IDS.filter((s) => !settings.disabledSubjects.includes(s)).length;
  const unsaved = key.trim() !== settings.apiKey;

  function saveKey(e: FormEvent) {
    e.preventDefault();
    const apiKey = key.trim();
    setKey(apiKey);
    setShowKey(false);
    void sb.saveSettings({ ...settings, apiKey });
  }

  function toggleSubject(subject: SubjectId) {
    const off = settings.disabledSubjects;
    const disabledSubjects = off.includes(subject) ? off.filter((s) => s !== subject) : [...off, subject];
    void sb.saveSettings({ ...settings, disabledSubjects });
  }

  function exportNow() {
    setExportMessage('');
    const file = readyFile.current;
    if (!file) return void buildAndDownload();
    sendFile(file).then(
      (message) => {
        setExportMessage(message);
        if (message === 'Backup ready.') void sb.markExported();
      },
      () => setExportMessage(EXPORT_FAILED),
    );
  }

  /** For a tap that beat the file. By the time it's built it is too late to share. */
  async function buildAndDownload() {
    const backup = await sb.exportBackup();
    if (!backup) return setExportMessage(EXPORT_FAILED);
    try {
      download(toFile(backup));
      setExportMessage('Backup ready.');
    } catch {
      setExportMessage(EXPORT_FAILED);
    }
  }

  async function importFile(e: ChangeEvent<HTMLInputElement>) {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setImportMessage('');
    setPending(null);
    let raw: unknown = null;
    try {
      raw = JSON.parse(await file.text());
    } catch {
      // Not JSON: the import says it isn't a backup.
    }
    input.value = ''; // So the same file can be chosen again.
    setPending({ raw });
  }

  async function replaceEverything(raw: unknown) {
    setPending(null);
    const result = await sb.importBackup(raw);
    setImportMessage(result.ok ? 'Backup imported.' : result.error);
  }

  async function reset() {
    if (!confirmReset) return setConfirmReset(true);
    await sb.resetAll();
    onClose();
  }

  return (
    <>
      <div className="sheet-head">
        <h1>Settings</h1>
        <button type="button" className="button" aria-label="Close settings" onClick={onClose}>
          Close
        </button>
      </div>

      <h2>Claude key</h2>
      <form onSubmit={saveKey}>
        <input
          className="key-input"
          type={showKey ? 'text' : 'password'}
          aria-label="Claude API key"
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
        <div className="row">
          <button
            type="button"
            className="button"
            aria-label={showKey ? 'Hide key' : 'Show key'}
            onClick={() => setShowKey(!showKey)}
          >
            {showKey ? 'Hide' : 'Show'}
          </button>
          <button type="submit" className="button" aria-label="Save key" disabled={!unsaved}>
            Save key
          </button>
        </div>
      </form>
      <p role="status">{unsaved ? 'Not saved yet.' : ''}</p>
      <p className="muted">Your key stays on this phone and is only sent to Anthropic.</p>
      {!settings.apiKey && <p>Add your Claude key to get new stories.</p>}
      {sb.lastAiError && <p className="muted-box">{sb.lastAiError}</p>}

      <h2>Subjects</h2>
      <p className="muted">Turned-off subjects won't be suggested as tracks.</p>
      {SUBJECT_IDS.map((subject) => {
        const on = !settings.disabledSubjects.includes(subject);
        const why = !on
          ? null
          : subject === current
            ? "This week's track stays on."
            : enabledCount === 1
              ? 'At least one subject stays on.'
              : null;
        return (
          <div key={subject}>
            <label className="check">
              <input
                type="checkbox"
                aria-label={subjectName(subject)}
                checked={on}
                disabled={why !== null}
                onChange={() => toggleSubject(subject)}
              />
              {subjectName(subject)}
            </label>
            {why && <p className="muted">{why}</p>}
          </div>
        );
      })}

      <h2>Font size</h2>
      <div className="row">
        {FONT_SIZES.map(({ scale, label }) => (
          <button
            key={scale}
            type="button"
            className="button"
            style={{ fontSize: `${scale}em` }}
            aria-label={`${label} text`}
            aria-pressed={settings.fontScale === scale}
            onClick={() => void sb.saveSettings({ ...settings, fontScale: scale })}
          >
            {label}
          </button>
        ))}
      </div>

      <h2>Spend</h2>
      <p>{`AI spend this month (estimate): £${sb.spendThisMonth.toFixed(2)}`}</p>
      {sb.aiLimitReached && <p role="status">Tonight's AI limit reached. More tomorrow.</p>}

      <h2>Backup</h2>
      <button type="button" className="button" aria-label="Export backup" onClick={exportNow}>
        Export backup
      </button>
      <p role="status">{exportMessage}</p>
      <label className="check">
        Import backup
        <input type="file" accept=".json,application/json" aria-label="Import backup" onChange={(e) => void importFile(e)} />
      </label>
      {pending && (
        <button
          type="button"
          className="button danger"
          aria-label="Tap again to replace everything"
          onClick={() => void replaceEverything(pending.raw)}
        >
          Tap again to replace everything
        </button>
      )}
      <p role="status">{importMessage}</p>

      <h2>Reset</h2>
      <button
        type="button"
        className="button danger"
        aria-label={confirmReset ? 'Tap again to delete everything' : 'Reset everything'}
        onClick={() => void reset()}
      >
        {confirmReset ? 'Tap again to delete everything' : 'Reset everything'}
      </button>
    </>
  );
}
