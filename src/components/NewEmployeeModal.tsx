import { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Gamepad2, Info, LoaderCircle, MapPin, Palette, Sparkles, UserPlus, X } from 'lucide-react';
import {
  AVATAR_PRESETS,
  DRESS_COLORS,
  GENDERS,
  buildCustomAgent,
  buildCustomAppearance,
} from '../../shared/employees.js';
import { JD_CATEGORIES, JD_TEMPLATES } from '../../shared/jd-templates.js';
import type { AgentDef } from '../types';
import { AgentAvatar } from './AgentAvatar';

type NewEmployeeModalProps = {
  open: boolean;
  projectName: string;
  customCount: number;
  onClose: () => void;
  /** Opens the window that hires a whole game team. */
  onGameTeam: () => void;
  onCreate: (payload: {
    name: string;
    age: number;
    gender: string;
    role: string;
    summary: string;
    jdTemplateId: string | null;
    avatarId: string;
    dressColor: string;
    skillsText: string;
    tasksText: string;
    githubText: string;
  }) => Promise<void>;
};

export function NewEmployeeModal({ open, projectName, customCount, onClose, onCreate, onGameTeam }: NewEmployeeModalProps) {
  const [name, setName] = useState('');
  const [age, setAge] = useState('28');
  const [gender, setGender] = useState('Prefer not to say');
  const [role, setRole] = useState('');
  const [summary, setSummary] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [avatarId, setAvatarId] = useState(AVATAR_PRESETS[0].id);
  const [dressColor, setDressColor] = useState('#0f766e');
  const [skillsText, setSkillsText] = useState('');
  const [tasksText, setTasksText] = useState('');
  const [githubText, setGithubText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    setAge('28');
    setGender('Prefer not to say');
    setRole('');
    setSummary('');
    setTemplateId('');
    setAvatarId(AVATAR_PRESETS[0].id);
    setDressColor('#0f766e');
    setSkillsText('');
    setTasksText('');
    setGithubText('');
    setSubmitting(false);
    setError('');
    const t = window.setTimeout(() => nameRef.current?.focus(), 80);
    return () => window.clearTimeout(t);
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

  const preview = useMemo(
    () =>
      buildCustomAgent(
        {
          name: name.trim() || 'New Specialist',
          role: role.trim() || 'Custom Specialist',
          age: Number(age) || 28,
          gender,
          avatarId,
          dressColor,
          summary,
          jdTemplateId: templateId || null,
          skillsText,
          tasksText,
          githubText,
        },
        []
      ) as unknown as AgentDef,
    [name, role, age, gender, avatarId, dressColor, summary, templateId, skillsText, tasksText, githubText]
  );

  const applyTemplate = (id: string) => {
    setTemplateId(id);
    const tpl = JD_TEMPLATES.find((t) => t.id === id);
    if (!tpl) return;
    setRole(tpl.role);
    setSummary(tpl.summary);
    setSkillsText(tpl.skills.join(', '));
    setTasksText(tpl.responsibilities.join('\n'));
    setGithubText(
      tpl.github
        .map((g) => {
          const item = g as { repo?: string; label?: string; why: string };
          return item.repo ? `${item.repo} — ${item.why}` : `${item.label || 'Prompt'}: ${item.why}`;
        })
        .join('\n')
    );
    setAvatarId(tpl.suggestedAvatar);
    setDressColor(tpl.suggestedDress);
    if (error) setError('');
  };

  const avatarPreviews = useMemo(
    () =>
      AVATAR_PRESETS.map((p) => ({
        preset: p,
        agent: {
          id: p.id,
          name: p.label,
          firstName: p.label,
          role: p.label,
          color: buildCustomAppearance(p.id, dressColor).accent,
          appearance: buildCustomAppearance(p.id, dressColor),
        } as unknown as AgentDef,
      })),
    [dressColor]
  );

  if (!open) return null;

  const selectedPreset = AVATAR_PRESETS.find((p) => p.id === avatarId) || AVATAR_PRESETS[0];
  // Extra rows hold 4 custom desks around the center break corner (seats 2, 4, 1, 5).
  const slot = customCount;
  const slotRow = 3 + Math.floor(slot / 4);
  const slotCol = [2, 4, 1, 5][slot % 4];

  const submit = async () => {
    if (submitting) return;
    const cleanName = name.trim();
    const cleanRole = role.trim();
    const ageNum = Number(age);
    if (cleanName.length < 2) {
      setError('Give your new employee a name.');
      nameRef.current?.focus();
      return;
    }
    if (cleanRole.length < 2) {
      setError('Give this employee a role or job title.');
      return;
    }
    if (!Number.isFinite(ageNum) || ageNum < 16 || ageNum > 90) {
      setError('Age must be a number between 16 and 90.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onCreate({
        name: cleanName,
        age: Math.round(ageNum),
        gender,
        role: cleanRole,
        summary: summary.trim(),
        jdTemplateId: templateId || null,
        avatarId,
        dressColor,
        skillsText: skillsText.trim(),
        tasksText: tasksText.trim(),
        githubText: githubText.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the new employee.');
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !submitting) onClose(); }}>
      <div className="modal modal--employee" role="dialog" aria-modal="true" aria-labelledby="new-employee-title">
        <div className="modal__glow modal__glow--amber" />
        <div className="employee-head">
          <div>
            <div className="eyebrow eyebrow--amber">
              <UserPlus size={12} /> New employee · {projectName}
            </div>
            <h2 id="new-employee-title">Hire a new specialist</h2>
            <p>
              Design their look and tell us what they’re great at. Nexus turns everything below into a complete AI brief,
              an elite pipeline and a local playbook — then opens a brand-new cubicle on the floor.
            </p>
          </div>
          <button type="button" className="icon-btn modal__close" onClick={onClose} disabled={submitting} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="employee-body">
          <div className="employee-layout">
            <div className="employee-form">
              <div className="jd-picker">
                <div className="jd-picker__head">
                  <span className="jd-picker__icon">
                    <FileText size={14} />
                  </span>
                  <div>
                    <strong>Start from a Job Description template</strong>
                    <small>Pick a role JD to prefill the job description and suggested look — then edit anything below.</small>
                  </div>
                  <button type="button" className="fs-toggle" onClick={onGameTeam} disabled={submitting}>
                    <Gamepad2 size={13} /> Game team
                  </button>
                </div>
                <div className="select-wrap">
                  <select
                    value={templateId}
                    onChange={(e) => applyTemplate(e.target.value)}
                    disabled={submitting}
                    aria-label="Job description template"
                  >
                    <option value="">Start from scratch…</option>
                    {JD_CATEGORIES.map((category) => (
                      <optgroup key={category} label={category}>
                        {JD_TEMPLATES.filter((t) => t.category === category).map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.role}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <span className="select-wrap__chev">▾</span>
                </div>
              </div>

              <div className="form-row form-row--name-age">
                <label className="field">
                  <span className="field__label">
                    Full name <em>*</em>
                  </span>
                  <div className="field__control">
                    <UserPlus size={15} className="field__icon" />
                    <input
                      ref={nameRef}
                      type="text"
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        if (error) setError('');
                      }}
                      placeholder="e.g. Maya Iyer"
                      maxLength={60}
                      autoComplete="off"
                      spellCheck={false}
                      disabled={submitting}
                    />
                  </div>
                </label>
                <label className="field">
                  <span className="field__label">Age</span>
                  <div className="field__control">
                    <input
                      type="number"
                      min={16}
                      max={90}
                      value={age}
                      onChange={(e) => setAge(e.target.value)}
                      disabled={submitting}
                      className="input--plain"
                    />
                  </div>
                </label>
              </div>

              <div className="form-row form-row--equal">
                <label className="field">
                  <span className="field__label">Gender</span>
                  <div className="select-wrap">
                    <select value={gender} onChange={(e) => setGender(e.target.value)} disabled={submitting} aria-label="Gender">
                      {GENDERS.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                    <span className="select-wrap__chev">▾</span>
                  </div>
                </label>
                <label className="field">
                  <span className="field__label">
                    Role / job title <em>*</em>
                  </span>
                  <div className="field__control">
                    <input
                      type="text"
                      value={role}
                      onChange={(e) => {
                        setRole(e.target.value);
                        if (error) setError('');
                      }}
                      placeholder="e.g. Motion Designer, Growth Engineer, AI Researcher"
                      maxLength={60}
                      autoComplete="off"
                      spellCheck={false}
                      disabled={submitting}
                      className="input--plain"
                    />
                  </div>
                </label>
              </div>

              <label className="field">
                <span className="field__label">
                  JD summary / objective <small>shown on their profile &amp; AI brief</small>
                </span>
                <div className="field__control">
                  <input
                    type="text"
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    placeholder="One line: what this role owns and why it matters"
                    maxLength={200}
                    autoComplete="off"
                    disabled={submitting}
                    className="input--plain"
                  />
                </div>
              </label>

              <div className="jd-section-title">
                <FileText size={12} />
                <span>Job Description</span>
                <small>the new agent is generated from this JD</small>
              </div>

              <div className="field">
                <span className="field__label">
                  Choose an avatar <small>{AVATAR_PRESETS.length} looks · click to pick</small>
                </span>
                <div className="avatar-grid" role="radiogroup" aria-label="Avatar">
                  {avatarPreviews.map(({ preset, agent }) => (
                    <button
                      key={preset.id}
                      type="button"
                      role="radio"
                      aria-checked={avatarId === preset.id}
                      className={`avatar-option${avatarId === preset.id ? ' is-active' : ''}`}
                      onClick={() => setAvatarId(preset.id)}
                      disabled={submitting}
                      title={`${preset.label} — ${preset.blurb}`}
                    >
                      <AgentAvatar agent={agent} size={34} />
                      <span className="avatar-option__text">
                        <strong>{preset.label}</strong>
                        <small>{preset.blurb}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="field">
                <span className="field__label">
                  Dress color <small>{dressColor}</small>
                </span>
                <div className="swatch-row" role="radiogroup" aria-label="Dress color">
                  {DRESS_COLORS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      role="radio"
                      aria-checked={dressColor.toLowerCase() === c.value}
                      aria-label={c.name}
                      title={c.name}
                      className={`swatch${dressColor.toLowerCase() === c.value ? ' is-active' : ''}`}
                      style={{ background: c.value }}
                      onClick={() => setDressColor(c.value)}
                      disabled={submitting}
                    />
                  ))}
                  <label className="swatch swatch--custom" title="Pick a custom dress color">
                    <input
                      type="color"
                      value={dressColor}
                      onChange={(e) => setDressColor(e.target.value)}
                      disabled={submitting}
                      aria-label="Custom dress color"
                    />
                    <Palette size={13} />
                  </label>
                </div>
              </div>

              <div className="form-row form-row--equal">
                <label className="field">
                  <span className="field__label">
                    Required skills <small>comma or line separated</small>
                  </span>
                  <textarea
                    value={skillsText}
                    onChange={(e) => setSkillsText(e.target.value)}
                    placeholder="e.g. Motion design, React, Three.js, Growth analytics, Technical writing"
                    rows={2}
                    maxLength={1200}
                    disabled={submitting}
                  />
                </label>
                <label className="field">
                  <span className="field__label">
                    Responsibilities <small>one per line</small>
                  </span>
                  <textarea
                    value={tasksText}
                    onChange={(e) => setTasksText(e.target.value)}
                    placeholder={'Own the motion language and UI micro-interactions\nBuild reusable components with Frontend\nReview shipped screens frame by frame'}
                    rows={2}
                    maxLength={2400}
                    disabled={submitting}
                  />
                </label>
              </div>

              <label className="field">
                <span className="field__label">
                  JD · GitHub skills, libraries &amp; prompts <small>optional · links, repos or full prompt instructions, one per line</small>
                </span>
                <textarea
                  value={githubText}
                  onChange={(e) => setGithubText(e.target.value)}
                  placeholder={'https://github.com/mrdoob/three.js — 3D patterns for interactive scenes\nframer/motion — animation primitives\nAlways audit bundle size before adding a dependency.'}
                  rows={2}
                  maxLength={4000}
                  disabled={submitting}
                />
                <span className="field__hint">
                  Repo links become clickable sources in their playbook; free-form lines are passed to the agent as custom library instructions.
                </span>
              </label>

              {error && (
                <div className="form-error" role="alert">
                  <Info size={15} />
                  <span>{error}</span>
                </div>
              )}
            </div>

            <aside className="employee-preview" aria-label="Employee preview">
              <div className="employee-preview__card" style={{ ['--accent' as string]: preview.color }}>
                <div className="employee-preview__glow" />
                <div className="employee-preview__tag">
                  <span className="dot dot--online" /> Live preview
                </div>
                <AgentAvatar agent={preview} size={84} active />
                <h3>{name.trim() || 'New Specialist'}</h3>
                <div className="employee-preview__role">{role.trim() || 'Custom Specialist'}</div>
                <p>{preview.tagline}</p>
                <div className="employee-preview__meta">
                  <span>{age || '—'} yrs</span>
                  <span>{gender}</span>
                  <span>{selectedPreset.label}</span>
                </div>
                <div className="employee-preview__swatches">
                  <span className="employee-preview__dress" style={{ background: dressColor }} />
                  <span>Dress {dressColor.toUpperCase()}</span>
                  <span className="employee-preview__accent" style={{ background: preview.color }} />
                  <span>Accent</span>
                </div>
                <div className="employee-preview__skills">
                  {(preview.skills || []).slice(0, 6).map((s) => (
                    <span key={s}>{s}</span>
                  ))}
                </div>
                <div className="employee-preview__desk">
                  <MapPin size={13} />
                  <span>
                    Opens cubicle · row {slotRow}, seat {slotCol} — beside the break corner
                  </span>
                </div>
                <div className="employee-preview__built">
                  <Sparkles size={13} />
                  <span>
                    {templateId ? 'JD template applied · ' : ''}AI brief, pipeline, GitHub library and local playbook are generated from this JD.
                  </span>
                </div>
              </div>
            </aside>
          </div>
        </div>

        <div className="employee-foot">
          <span className="modal__note">The new specialist starts idle at their desk — they use the office CLI; open their panel to choose model and effort.</span>
          <div className="modal__buttons">
            <button type="button" className="btn btn--ghost" onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button type="button" className="btn btn--primary" onClick={() => void submit()} disabled={submitting}>
              {submitting ? (
                <>
                  <LoaderCircle size={15} className="spin" /> Building desk &amp; playbook…
                </>
              ) : (
                <>
                  <UserPlus size={15} /> Create employee &amp; open desk
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
