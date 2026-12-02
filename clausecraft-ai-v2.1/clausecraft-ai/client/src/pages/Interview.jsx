import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, SkipForward, Lightbulb, AlertTriangle, Check, Loader2 } from 'lucide-react';
import { api } from '../lib/api.js';
import MicButton from '../components/MicButton.jsx';

const today = () => new Date().toISOString().slice(0, 10);
const defaultFor = (q) => (q.default !== undefined ? q.default : q.type === 'date' && /effective|start/i.test(q.id) ? today() : '');

function display(q, v) {
  if (v === undefined || v === '') return '';
  if (q?.options) return q.options.find((o) => o.value === v)?.label || v;
  return String(v);
}

const STAGES = ['Reading your answers', 'Assembling relevant clauses', 'Running risk radar & consistency checks', 'Preparing your contract'];

export default function Interview({ template, onDone, onCancel, toast }) {
  const [answers, setAnswers] = useState({});
  const [skipped, setSkipped] = useState([]);
  const [trail, setTrail] = useState([]);
  const [step, setStep] = useState(null);
  const [value, setValue] = useState('');
  const [labels, setLabels] = useState({});
  const [generating, setGenerating] = useState(false);
  const [stage, setStage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  const load = useCallback(async (a, s) => {
    setLoading(true);
    try {
      const st = await api.next(template.id, a, s);
      setStep(st);
      if (st.question) {
        setLabels((l) => ({ ...l, [st.question.id]: st.question }));
        setValue(a[st.question.id] ?? defaultFor(st.question));
        setError('');
      }
      return st;
    } catch (e) { toast(e.message, true); }
    finally { setLoading(false); }
  }, [template.id, toast]);

  useEffect(() => { load({}, []); }, [load]);
  useEffect(() => { inputRef.current?.focus?.(); }, [step?.question?.id]);

  const q = step?.question;

  const generate = useCallback(async (a, s) => {
    setGenerating(true);
    setStage(0);
    const tick = setInterval(() => setStage((x) => Math.min(x + 1, STAGES.length - 1)), 450);
    try {
      const [res] = await Promise.all([api.generate(template.id, a, s), new Promise((r) => setTimeout(r, 1500))]);
      onDone(res);
    } catch (e) {
      toast(e.message, true);
      setGenerating(false);
    } finally { clearInterval(tick); }
  }, [template.id, onDone, toast]);

  const advance = async (a, s) => {
    const st = await load(a, s);
    if (st?.done) generate(a, s);
  };

  const submit = async (v = value) => {
    if (!q) return;
    if (v === '' || v === undefined || v === null) return;
    const val = q.type === 'number' ? Number(v) : typeof v === 'string' ? v.trim() : v;
    if (val === '') return;

    // --- FIX: min / max check - yahi Continue rokega ---
    if (q.type === 'number') {
      if (Number.isNaN(val)) {
        setError('Please enter a valid number.');
        return;
      }
      // Backend se min nahi aata, isliye seedha id se check karenge
      if (q.id === 'revisions' && val < 1) {
        setError('Invalid Value - Please enter a value greater than or equal to 1.');
        return;
      }
      if ((q.id === 'totalFee' || q.id === 'hourlyRate' || q.id === 'confYears' || q.id === 'noticeDays') && val < 1) {
        setError('Invalid Value - Please enter a value greater than or equal to 1.');
        return;
      }
      if (q.id === 'advancePercent' && (val < 0 || val > 100)) {
        setError('Invalid Value - Please enter a value between 0 and 100.');
        return;
      }
      if (q.min !== undefined && q.min !== null && val < Number(q.min)) {
        setError(`Invalid Value - Please enter a value greater than or equal to ${q.min}.`);
        return;
      }
      if (q.max !== undefined && q.max !== null && val > Number(q.max)) {
        setError(`Invalid Value - Please enter a value less than or equal to ${q.max}.`);
        return;
      }
    }

    setError('');
    const a = { ...answers, [q.id]: val };
    const s = skipped.filter((x) => x !== q.id);
    setAnswers(a); setSkipped(s); setTrail([...trail, { id: q.id, skipped: false }]);
    await advance(a, s);
  };

  const skip = async () => {
    setError('');
    const s = [...skipped, q.id];
    setSkipped(s); setTrail([...trail, { id: q.id, skipped: true }]);
    await advance(answers, s);
  };

  const back = async () => {
    setError('');
    if (!trail.length) return onCancel();
    const last = trail[trail.length - 1];
    const a = { ...answers }; delete a[last.id];
    const s = skipped.filter((x) => x !== last.id);
    setAnswers(a); setSkipped(s); setTrail(trail.slice(0, -1));
    await load({ ...a }, s);
    setValue(answers[last.id] ?? '');
  };

  const answered = useMemo(() => trail.filter((t) => !t.skipped).map((t) => labels[t.id]).filter(Boolean), [trail, labels]);
  const pct = step ? Math.round((step.progress.answered / Math.max(step.progress.total, 1)) * 100) : 0;
  const isText = q && ['text', 'textarea', 'number', 'date'].includes(q.type);

  if (generating) {
    return (
      <div className="glass pad drafting fade-in" style={{ maxWidth: 640, margin: '40px auto' }}>
        <div className="spinner" />
        <div><h2 style={{ fontSize: 28 }}>Drafting your {template.title}</h2><p className="muted">Building clauses from your context — not filling a generic template.</p></div>
        <div className="stages">
          {STAGES.map((s, i) => <div key={s} className={i < stage ? 'done' : i === stage ? 'now' : ''}>{i < stage ? '✓' : i === stage ? '●' : '○'} {s}</div>)}
        </div>
      </div>
    );
  }

  return (
    <div className="iv fade-in">
      <aside className="glass rail left">
        <div className="title-chip">{template.title}</div>
        <div className="bar" style={{ margin: '14px 0 6px' }}><i style={{ width: `${pct}%` }} /></div>
        <div className="muted small">{step ? `${step.progress.answered} of ${step.progress.total} answered` : '…'}</div>
        <h4>Your answers</h4>
        {answered.length === 0 && <div className="faint small">Nothing yet.</div>}
        {answered.map((l) => (
          <div className="ans" key={l.id}><span>{l.label}</span><b>{display(l, answers[l.id])}</b></div>
        ))}
      </aside>

      <section className="glass iv-main">
        {!q && <div className="drafting"><Loader2 className="spin-i" size={32} /></div>}
        {q && (
          <div key={q.id} className="fade-in" style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
            <div className="title-chip">{q.group}</div>
            <h2 className="iv-q">{q.label}</h2>
            {q.help && <p className="iv-help">{q.help}</p>}
            {q.why && <div className="why"><Lightbulb size={17} style={{ flex: 'none', marginTop: 1 }} /><span><b>Follow-up:</b> {q.why}</span></div>}

            {q.type === 'select' && (
              <div className="choices" role="radiogroup">
                {q.options.map((o) => (
                  <button key={o.value} role="radio" aria-checked={value === o.value} className={`choice ${value === o.value ? 'on' : ''}`} onClick={() => { setValue(o.value); submit(o.value); }}>
                    <span className="radio" />{o.label}
                  </button>
                ))}
              </div>
            )}
            {q.type === 'textarea' && <textarea ref={inputRef} className="field" rows={5} placeholder={q.placeholder} value={value} onChange={(e) => { setValue(e.target.value); setError(''); }} />}
            {(q.type === 'text' || q.type === 'number' || q.type === 'date') && (
              <input ref={inputRef} className="field" type={q.type} min={q.min} max={q.max} placeholder={q.placeholder} value={value} onChange={(e) => { setValue(e.target.value); setError(''); }} onKeyDown={(e) => e.key === 'Enter' && submit()} />
            )}

            {(q.type === 'text' || q.type === 'textarea') && <div style={{ marginTop: 12 }}><MicButton onText={(t) => setValue((v) => (v ? `${v} ${t}` : t))} /></div>}

            <div className="iv-foot">
              <button className="btn" onClick={back}><ArrowLeft size={16} /> Back</button>
              <div style={{ display: 'flex', gap: 10 }}>
                {q.skippable && <button className="btn" onClick={skip} title="You can fill this in later. It will be flagged as missing information."><SkipForward size={16} /> Not sure yet</button>}
                {(isText || q.type === 'select') && <button className="btn primary" disabled={loading || value === '' || value === undefined} onClick={() => submit()}>{step?.progress.answered + 1 >= step?.progress.total ? 'Generate' : 'Continue'} <ArrowRight size={16} /></button>}
              </div>
            </div>
          </div>
        )}
        <div className="grabber" />
      </section>

      <aside className="glass rail">
        <div className="title-chip"><Check size={14} /> Live checks</div>
        <div style={{ marginTop: 14 }}>
          {step?.warnings.length === 0 && <div className="faint small">No problems found in your answers so far. The AI watches for contradictions, gaps and unusual terms as you go.</div>}
          {step?.warnings.map((w, i) => <div key={i} className={`warn ${w.level}`}><AlertTriangle size={16} style={{ flex: 'none', marginTop: 1 }} />{w.message}</div>)}
        </div>
        {step?.missing.length > 0 && (
          <>
            <h4>Skipped — will be flagged</h4>
            {step.missing.map((m) => <div className="ans" key={m.id}><b>{m.label}</b></div>)}
          </>
        )}
        <p className="faint small" style={{ marginTop: 22, lineHeight: 1.5 }}>Drafting aid only. Not legal advice — a qualified lawyer should review important agreements.</p>
      </aside>

      {error && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}>
          <div style={{ background: '#fff', color: '#111', padding: 24, borderRadius: 16, maxWidth: 400, width: '90%', textAlign: 'center', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' }}>
            <div style={{ fontSize: 32 }}>⚠️</div>
            <p style={{ color: '#111', fontSize: 16, fontWeight: 600, margin: '12px 0 20px', lineHeight: 1.5 }}>{error}</p>
            <button onClick={() => setError('')} style={{ background: '#2563eb', color: '#fff', border: 'none', padding: '10px 24px', borderRadius: 10, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>OK, Got it</button>
          </div>
        </div>
      )}
    </div>
  );
}