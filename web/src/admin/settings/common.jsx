import { t } from '../../i18n.js';
import { Field } from '../../ui.jsx';

export const MASK = '•';

// A value made only of mask characters is a secret the API did not reveal.
export function isDummy(v) {
  return !v || [...v].every((c) => c === MASK);
}

export function hasDummy(v) {
  return typeof v === 'string' && v.includes(MASK);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Saving settings restarts the Go app a moment later. Waits until /api/health answers again.
export async function awaitRestart() {
  await sleep(1000);
  for (let i = 0; i < 120; i += 1) {
    try {
      const res = await fetch('/api/health', { credentials: 'include', headers: { Accept: 'application/json' } });
      if (res.ok) return true;
    } catch {
      // Connection refused while the app restarts.
    }
    await sleep(500);
  }
  return false;
}

export const toPath = (path) => (Array.isArray(path) ? path : [path]);

export function getIn(obj, path) {
  return toPath(path).reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

export function setIn(obj, path, value) {
  const [k, ...rest] = toPath(path);
  const copy = Array.isArray(obj) ? [...obj] : { ...(obj || {}) };
  copy[k] = rest.length ? setIn(copy[k], rest, value) : value;
  return copy;
}

export const lines = (s) => (s || '').split('\n').map((v) => v.trim()).filter(Boolean);
export const commas = (s) => (s || '').split(',').map((v) => v.trim()).filter(Boolean);

// PASSWORD_HELP is the translation key of the hint. Help and placeholder props that carry it render translated,
// so tabs can pass it as a constant.
export const PASSWORD_HELP = 'globals.messages.passwordChange';
const tr = (v) => (v === PASSWORD_HELP ? t(PASSWORD_HELP) : v);

// Inputs bound to a path in the settings form. ctx is { form, set }.
export function Text({ ctx, path, label, help, type = 'text', ...rest }) {
  const input = (
    <input 
      type={type}
      value={getIn(ctx.form, path) ?? ''}
      className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => ctx.set(path, e.target.value)}
      onFocus={type === 'password' ? (e) => e.target.select() : undefined}
      autoComplete={type === 'password' ? 'new-password' : undefined}
      {...rest}
      placeholder={tr(rest.placeholder)}
    />
  );
  return label ? <Field label={label} help={tr(help)}>{input}</Field> : input;
}

export function Num({ ctx, path, label, help, ...rest }) {
  const v = getIn(ctx.form, path);
  return (
    <Field label={label} help={tr(help)}>
      <input 
        type="number"
        value={v ?? ''}
        className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => ctx.set(path, e.target.value === '' ? 0 : Number(e.target.value))}
        {...rest}
        placeholder={tr(rest.placeholder)}
      />
    </Field>
  );
}

export function Area({ ctx, path, label, help, ...rest }) {
  return (
    <Field label={label} help={tr(help)}>
      <textarea value={getIn(ctx.form, path) ?? ''} className="min-h-24 w-full rounded-md border border-input bg-background p-2 text-sm" onChange={(e) => ctx.set(path, e.target.value)} {...rest} placeholder={tr(rest.placeholder)} />
    </Field>
  );
}

export function Select({ ctx, path, label, help, options, ...rest }) {
  return (
    <Field label={label} help={tr(help)}>
      <select value={getIn(ctx.form, path) ?? ''} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => ctx.set(path, e.target.value)} {...rest}>
        {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </Field>
  );
}

export function Switch({ ctx, path, label, help, checked, onChange, ...rest }) {
  const value = checked !== undefined ? checked : Boolean(getIn(ctx.form, path));
  return (
    <div className="my-2">
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={value}
          onChange={(e) => (onChange ? onChange(e.target.checked) : ctx.set(path, e.target.checked))}
          {...rest}
        />
        <span>{label}</span>
      </label>
      {help ? <small className="text-muted-foreground">{tr(help)}</small> : null}
    </div>
  );
}

export function Section({ title, children, help }) {
  return (
    <section className="rounded-md border border-border bg-card p-4 mb-4 [&_h3:first-child]:mt-0">
      {title ? <h3>{title}</h3> : null}
      {help ? <p className="text-muted-foreground text-sm">{tr(help)}</p> : null}
      {children}
    </section>
  );
}
