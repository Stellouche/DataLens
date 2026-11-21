import { useState } from 'react';
import { applyChange, previewChange } from '../api';
import type { Change, Dataset } from '../api';
import type { ReviewedChange } from '../components/ChangeReview';
import { errorCode } from '../workflowMessages';

export type RunUpdate = (request: () => Promise<Dataset>) => Promise<boolean>;

export function useChangeReview(dataset: Dataset, runUpdate: RunUpdate) {
  const [review, setReview] = useState<ReviewedChange | null>(null);
  const [error, setError] = useState('');
  const [reviewing, setReviewing] = useState(false);

  function clear() {
    setReview(null);
    setError('');
  }

  async function inspect(change: Change) {
    clear();
    setReviewing(true);
    try {
      setReview({ change, impact: await previewChange(dataset.id, change) });
    } catch (error) {
      setError(errorCode(error));
    } finally {
      setReviewing(false);
    }
  }

  async function apply() {
    if (review && review.impact.affected > 0 && await runUpdate(() => applyChange(dataset.id, review.change))) {
      clear();
      return true;
    }
    return false;
  }

  return { review, error, reviewing, clear, inspect, apply };
}
