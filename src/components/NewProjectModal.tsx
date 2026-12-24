import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Briefcase, FolderOpen, Info, LoaderCircle, Sparkles, X } from 'lucide-react';
import { AGENT_MAP } from '../../shared/catalog.js';
import { PROJECT_TYPES, hireTemplate, projectType } from '../../shared/project-types.js';
import type { AppConfig } from '../types';

function slugify(name: string): string {
  const s = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44);
  return s || 'new-project';
}

function joinPath(root: string, sep: string, child: string): string {
  const trimmed = root.replace(/[\\/]+$/, '');
  return `${trimmed}${sep}${child}`;
}

type NewProjectModalProps = {
  open: boolean;
  config: AppConfig | null;
  onClose: () => void;
  onBrowse: (start: string) => Promise<string | null>;
  onCreate: (body: { name: string; description: string; folder: string; type?: string }) => Promise<void>;
};

export function NewProjectModal({ open, config, onClose, onBrowse, onCreate }: NewProjectModalProps) {
  const sep = config?.sep || '\\';
  const root = config?.workspaceRoot || '';
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState('');
  const [folder, setFolder] = useState(root ? joinPath(root, sep, 'new-project') : '');
  const [folderTouched, setFolderTouched] = useState(false);
  const [browseBusy, setBrowseBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    setDescription('');
    setType('');
    setFolder(root ? joinPath(root, sep, 'new-project') : '');
    setFolderTouched(false);
    setBrowseBusy(false);
    setSubmitting(false);
    setError('');
    const t = window.setTimeout(() => nameRef.current?.focus(), 60);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const handleNameChange = (value: string) => {
    setName(value);
    if (!folderTouched && root) {
      setFolder(joinPath(root, sep, slugify(value)));
    }
  };

  const handleBrowse = async () => {
    setBrowseBusy(true);
    setError('');
    try {
      const picked = await onBrowse(folder);
      if (picked) {
        setFolder(picked);
        setFolderTouched(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open the folder picker.');
    } finally {
      setBrowseBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const cleanName = name.trim();
    const cleanFolder = folder.trim();
    if (cleanName.length < 2) {
      setError('Give your project a name (at least 2 characters).');
      nameRef.current?.focus();
      return;
    }
    if (!cleanFolder) {
      setError('Choose a folder on your computer for this project.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onCreate({ name: cleanName, description: description.trim(), folder: cleanFolder, ...(type ? { type } : {}) });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the project.');
      setSubmitting(false);
    }
  };

  const kind = projectType(type);
  const people = kind
    ? [
        ...kind.hires.map((h) => hireTemplate(h)).map((t) => ({ name: t?.person || '', role: t?.role || '', note: t?.experience || '' })),
        ...kind.core.map((id) => ({ name: AGENT_MAP[id].name, role: AGENT_MAP[id].role, note: 'core team' })),
      ]
    : [];

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !submitting) onClose(); }}>
      <div className="modal modal--project" role="dialog" aria-modal="true" aria-labelledby="new-project-title">
        <div className="modal__glow" />
        <div className="modal__head">
          <div>
            <div className="eyebrow eyebrow--amber">
              <Sparkles size={12} /> New project
            </div>
            <h2 id="new-project-title">Set up a new studio floor</h2>
            <p>Your brief goes to everybody on the floor. They’ll build, test, secure and document everything inside the folder you choose.</p>
          </div>
          <button type="button" className="icon-btn modal__close" onClick={onClose} disabled={submitting} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form className="form" onSubmit={handleSubmit}>
          <label className="field">
            <span className="field__label">
              Project name <em>*</em>
            </span>
            <div className="field__control">
              <Briefcase size={15} className="field__icon" />
              <input
                ref={nameRef}
                type="text"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="e.g. Atlas — AI travel planner"
                maxLength={80}
                autoComplete="off"
                spellCheck={false}
                disabled={submitting}
              />
            </div>
          </label>

          <label className="field">
            <span className="field__label">
              Workspace folder <em>*</em>
            </span>
            <div className="field__control field__control--folder">
              <FolderOpen size={15} className="field__icon" />
              <input
                type="text"
                value={folder}
                onChange={(e) => {
                  setFolder(e.target.value);
                  setFolderTouched(true);
                }}
                placeholder="C:\projects\my-new-project"
                autoComplete="off"
                spellCheck={false}
                disabled={submitting}
              />
              <button type="button" className="field__browse" onClick={handleBrowse} disabled={browseBusy || submitting}>
                {browseBusy ? <LoaderCircle size={14} className="spin" /> : <FolderOpen size={14} />}
                {browseBusy ? 'Choosing…' : 'Browse…'}
              </button>
            </div>
            <span className="field__hint">
              The folder is created if needed. Nexus stores chats and state in a <code>.nexus</code> folder inside it.
            </span>
          </label>

          <div className="field">
            <span className="field__label">
              Kind of project <small>decides who sits on the floor and which stages the team goes through</small>
            </span>
            <div className="ptype" role="radiogroup" aria-label="Kind of project">
              {[null, ...PROJECT_TYPES].map((t) => (
                <button
                  type="button"
                  key={t?.id || 'core'}
                  role="radio"
                  aria-checked={(t?.id || '') === type}
                  className={`ptype__card${(t?.id || '') === type ? ' is-on' : ''}`}
                  onClick={() => setType(t?.id || '')}
                  disabled={submitting}
                >
                  <strong>{t ? t.label : 'Core team of ten'}</strong>
                  <em>{t ? t.hint : 'The ten built-in specialists and no fixed stages.'}</em>
                </button>
              ))}
            </div>
            {kind && (
              <div className="ptype__plan">
                <ul className="ptype__team">
                  {people.map((p) => (
                    <li key={p.name}>
                      <strong>{p.name}</strong> · {p.role}
                      <small>{p.note}</small>
                    </li>
                  ))}
                </ul>
                <ol className="ptype__stages">
                  {kind.stages.map((s) => (
                    <li key={s.id} title={`${s.work}\nProof: ${s.proof}`}>
                      {s.name} <small>{s.share}%</small>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>

          <label className="field">
            <span className="field__label">
              Business goal &amp; brief <small>optional, but the more context the better</small>
            </span>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What are you building? Who is it for? What does success look like? Mention the experience, must-have features and any constraints…"
              rows={4}
              maxLength={6000}
              disabled={submitting}
            />
            <span className="field__hint field__hint--row">
              <span>Shared once with each specialist when they start their first task.</span>
              <span>{description.length.toLocaleString()} / 6,000</span>
            </span>
          </label>

          {error && (
            <div className="form-error" role="alert">
              <Info size={15} />
              <span>{error}</span>
            </div>
          )}

          <div className="modal__actions">
            <span className="modal__note">You can open the folder anytime in your own editor.</span>
            <div className="modal__buttons">
              <button type="button" className="btn btn--ghost" onClick={onClose} disabled={submitting}>
                Cancel
              </button>
              <button type="submit" className="btn btn--primary" disabled={submitting}>
                {submitting ? (
                  <>
                    <LoaderCircle size={15} className="spin" /> Creating workspace…
                  </>
                ) : (
                  <>
                    Create project <ArrowRight size={15} />
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
