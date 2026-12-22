'use client';

import { useEffect, useRef, useState } from 'react';
import { FiAlertTriangle } from 'react-icons/fi';

type Review = { ambiguities: string[]; action: 'create' | 'save' };

function TermsReviewDialog({ review, onDecision }: { review: Review; onDecision: (proceed: boolean) => void }) {
 const dialog = useRef<HTMLDialogElement>(null);
 useEffect(() => { dialog.current?.showModal(); }, []);
 return <dialog ref={dialog} className="model-test-dialog" aria-labelledby="terms-review-title" aria-describedby="terms-review-description" onCancel={event => { event.preventDefault(); onDecision(false); }}>
  <div className="model-test-content">
   <div className="terms-review-heading"><FiAlertTriangle aria-hidden="true"/><h2 id="terms-review-title">Review your usage terms</h2></div>
   <p id="terms-review-description" className="console-muted mt-2">The guard model found wording that could make it unclear which requests should be allowed or rejected.</p>
   <ul className="terms-review-issues">{review.ambiguities.map((issue, index) => <li key={index}>{issue}</li>)}</ul>
   <p className="console-muted text-sm mt-4">You can edit the terms, or continue with the current wording. The guard may still make mistakes when applying them.</p>
   <div className="terms-review-actions">
    <button type="button" className="btn btn-outline" autoFocus onClick={() => onDecision(false)}>Edit terms</button>
    <button type="button" className="btn console-primary" onClick={() => onDecision(true)}>{review.action === 'create' ? 'Create anyway' : 'Save anyway'}</button>
   </div>
  </div>
 </dialog>;
}

export function useTermsReviewDialog() {
 const [review, setReview] = useState<Review | null>(null);
 const resolve = useRef<((proceed: boolean) => void) | null>(null);
 useEffect(() => () => { resolve.current?.(false); resolve.current = null; }, []);
 function ask(ambiguities: string[], action: Review['action']): Promise<boolean> {
  return new Promise(done => { resolve.current = done; setReview({ ambiguities, action }); });
 }
 function decide(proceed: boolean) {
  const done = resolve.current; resolve.current = null; setReview(null); done?.(proceed);
 }
 return { ask, dialog: review ? <TermsReviewDialog review={review} onDecision={decide}/> : null };
}
