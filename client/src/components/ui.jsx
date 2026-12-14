import { STATUS_LABEL } from '../utils/format';

export function StatusBadge({ status }) {
  return <span className={`badge badge--${status}`}>{STATUS_LABEL[status] || status}</span>;
}

export function Field({ label, hint, error, id, ...input }) {
  const fieldId = id || input.name;
  return (
    <div className={`field ${error ? 'field--error' : ''}`}>
      <label htmlFor={fieldId}>{label}</label>
      <input id={fieldId} aria-invalid={Boolean(error)} aria-describedby={hint || error ? `${fieldId}-note` : undefined} {...input} />
      {(error || hint) && (
        <p id={`${fieldId}-note`} className="field__note">
          {error || hint}
        </p>
      )}
    </div>
  );
}

export function LiveDot({ connected }) {
  return (
    <span className={`live ${connected ? '' : 'live--off'}`}>
      <span className="live__dot" aria-hidden="true" />
      {connected ? 'Live' : 'Reconnecting…'}
    </span>
  );
}

export function Skeleton({ height = 120 }) {
  return <div className="skeleton" style={{ height }} aria-hidden="true" />;
}

export function ErrorNote({ children, onRetry }) {
  return (
    <div className="error-note" role="alert">
      <p>{children}</p>
      {onRetry && (
        <button className="btn btn--quiet" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
