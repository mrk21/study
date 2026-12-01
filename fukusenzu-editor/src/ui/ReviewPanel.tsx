import type { AiReview } from '../model/aiFormat.ts';
import type { ProgressEvent } from '../api.ts';
import { formatProgress } from '../api.ts';

interface Props {
  review: (AiReview & { costUsd?: number; model?: string }) | null;
  running: boolean;
  status: string;
  progress: ProgressEvent | null;
  error: string;
  hasReference: boolean;
  onRun(): void;
  onCancel(): void;
  onFocus(targets: string[]): void;
}

const VERDICT: Record<AiReview['verdict'], string> = { pass: '合格の見込み', fail: '直すところあり', unsure: '判断できない' };
const LEVEL: Record<string, string> = { error: '誤り', warning: '注意', info: 'メモ' };

export function ReviewPanel(props: Props) {
  const { review, running } = props;
  return (
    <div className="panel-body">
      <div className="row">
        {running ? (
          <button type="button" onClick={props.onCancel}>
            中止
          </button>
        ) : (
          <button type="button" className="primary" onClick={props.onRun}>
            AI で添削する
          </button>
        )}
      </div>
      {!props.hasReference && <p className="muted small">「問題」タブに単線図（画像か PDF）を入れておくと、単線図と比べて添削します。</p>}
      {running && (
        <p className="status">
          <span className="spinner" /> {props.status} {formatProgress(props.progress)}
        </p>
      )}
      {props.error && <p className="error-text">{props.error}</p>}
      {review && (
        <>
          <p className={`verdict ${review.verdict === 'pass' ? 'ok' : review.verdict === 'fail' ? 'ng' : 'warn'}`}>{VERDICT[review.verdict]}</p>
          <p>{review.summary}</p>
          <ul className="issues">
            {review.findings.map((f, i) => (
              <li key={i} className={`issue ${f.level}`} onClick={() => props.onFocus(f.targets)}>
                <span className="badge">{LEVEL[f.level] ?? f.level}</span>
                <strong>{f.title}</strong>
                {f.criterion ? <span className="criterion">判断基準 {f.criterion}</span> : null}
                <div>{f.detail}</div>
              </li>
            ))}
          </ul>
          <p className="muted small">
            {review.model ? `モデル：${review.model}` : ''}
            {review.costUsd !== undefined ? `　API 料金に換算した参考値：$${review.costUsd.toFixed(3)}` : ''}
          </p>
          <p className="muted small">AI の添削は間違えることがあります。公式の解答や教材で確かめてください。</p>
        </>
      )}
    </div>
  );
}
