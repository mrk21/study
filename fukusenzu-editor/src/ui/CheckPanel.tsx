import type { CheckReport, Issue } from '../model/check.ts';

const LEVEL: Record<Issue['level'], string> = { error: 'エラー', warning: '注意', info: 'メモ' };

interface Props {
  report: CheckReport;
  onFocus(targets: string[]): void;
}

export function CheckPanel({ report, onFocus }: Props) {
  const errors = report.issues.filter((i) => i.level === 'error').length;
  const warnings = report.issues.filter((i) => i.level === 'warning').length;
  return (
    <div className="panel-body">
      <p className={`verdict ${errors ? 'ng' : warnings ? 'warn' : 'ok'}`}>
        {errors ? `エラー ${errors} 件` : warnings ? `エラーなし（注意 ${warnings} 件）` : 'エラーなし'}
      </p>
      <p className="muted small">AI を使わないチェックです。描くたびに自動で調べます。スイッチの全部の組み合わせで、どのランプ類が点くかを計算しています。</p>
      <ul className="issues">
        {report.issues.map((i, k) => (
          <li key={k} className={`issue ${i.level}`} onClick={() => onFocus(i.targets)}>
            <span className="badge">{LEVEL[i.level]}</span>
            {i.message}
          </li>
        ))}
      </ul>
      {report.rows.length > 0 && (
        <>
          <h5>スイッチと点灯の表</h5>
          <div className="table-wrap">
            <table className="sim">
              <thead>
                <tr>
                  {report.switches.map((s) => (
                    <th key={s.id} className="sw" onClick={() => onFocus([s.id])}>
                      {s.label}
                    </th>
                  ))}
                  {report.columns.map((c) => (
                    <th key={c.key} onClick={() => onFocus([c.key.split('#')[0]])}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.rows.slice(0, 64).map((r, i) => (
                  <tr key={i} className={r.short ? 'short' : ''}>
                    {r.states.map((s, k) => (
                      <td key={k} className="sw">
                        {s}
                      </td>
                    ))}
                    {r.short ? (
                      <td colSpan={report.columns.length} className="short-cell">
                        短絡
                      </td>
                    ) : (
                      report.columns.map((c) => (
                        <td key={c.key} className={r.values[c.key] ? 'on' : 'off'}>
                          {r.values[c.key] ? (c.kind === 'outlet' || c.kind === 'supply' ? '通電' : '点灯') : '－'}
                        </td>
                      ))
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {report.rows.length > 64 && <p className="muted small">ほか {report.rows.length - 64} 行</p>}
        </>
      )}
    </div>
  );
}
