import { Link } from 'react-router';
import type { AuditEntry } from './api';

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function show(v: unknown): string {
  if (v === undefined || v === null || v === '') return '—';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return JSON.stringify(v);
}

/**
 * What changed: each field with its value before and after. Changed fields
 * are marked. Then where it was done from.
 */
export function EntryDetails({ entry }: { entry: AuditEntry }) {
  const before = isRecord(entry.before) ? entry.before : null;
  const after = isRecord(entry.after) ? entry.after : null;
  const fields = [
    ...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]),
  ];
  const hasChange = fields.length > 0;
  const other = (v: unknown) =>
    v !== null && v !== undefined && !isRecord(v) ? show(v) : null;
  const rawBefore = other(entry.before);
  const rawAfter = other(entry.after);

  return (
    <div className="space-y-3 text-sm">
      {hasChange && (
        <table className="w-full text-left">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="py-1 pr-4 font-medium">Field</th>
              {before && <th className="py-1 pr-4 font-medium">Before</th>}
              {after && <th className="py-1 font-medium">After</th>}
            </tr>
          </thead>
          <tbody>
            {fields.map((f) => {
              const changed =
                !!before && !!after && show(before[f]) !== show(after[f]);
              return (
                <tr key={f} className="border-t align-top">
                  <td className="py-1 pr-4 font-mono text-xs">
                    {f}
                    {changed && <span className="sr-only"> (changed)</span>}
                  </td>
                  {before && (
                    <td className="py-1 pr-4 break-all text-muted-foreground">
                      {show(before[f])}
                    </td>
                  )}
                  {after && (
                    <td
                      className={
                        changed
                          ? 'py-1 font-medium break-all'
                          : 'py-1 break-all'
                      }
                    >
                      {show(after[f])}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {(rawBefore || rawAfter) && (
        <p className="break-all">
          {rawBefore && `Before: ${rawBefore}. `}
          {rawAfter && `After: ${rawAfter}.`}
        </p>
      )}
      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
        {entry.ipAddress && (
          <div>
            <dt className="inline">IP address: </dt>
            <dd className="inline font-mono">{entry.ipAddress}</dd>
          </div>
        )}
        {entry.deviceId && (
          <div>
            <dt className="inline">Device: </dt>
            <dd className="inline">
              <Link
                to={`/admin/devices/${entry.deviceId}`}
                className="underline hover:text-foreground"
              >
                Open the device
              </Link>
            </dd>
          </div>
        )}
        {entry.latitude && entry.longitude && (
          <div>
            <dt className="inline">Where: </dt>
            <dd className="inline font-mono">
              {entry.latitude}, {entry.longitude}
            </dd>
          </div>
        )}
        {!hasChange &&
          !rawBefore &&
          !rawAfter &&
          !entry.ipAddress &&
          !entry.deviceId &&
          !entry.latitude && <div>Nothing more was recorded.</div>}
      </dl>
    </div>
  );
}
