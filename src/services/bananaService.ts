import {
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  type Timestamp,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { COOLDOWN_MS, computeNextCount, getCooldownStatus, isValidUserId } from '../utils/bananaRules';

export interface GlobalCounterState {
  count: number;
  totalClicks: number;
  lastClickAtMs: number | null;
}

export interface UserClickState {
  lastClickAtMs: number | null;
  totalUserClicks: number;
}

const GLOBAL_DOC_PATH = 'globals/banana';

function toMillis(value: unknown): number | null {
  if (!value) return null;
  if (typeof (value as Timestamp).toMillis === 'function') {
    return (value as Timestamp).toMillis();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  return null;
}

export function subscribeGlobalCounter(
  onData: (state: GlobalCounterState) => void,
  onError: (err: Error) => void,
): () => void {
  const ref = doc(db, 'globals', 'banana');
  return onSnapshot(
    ref,
    (snapshot) => {
      if (!snapshot.exists()) {
        onData({ count: 0, totalClicks: 0, lastClickAtMs: null });
        return;
      }
      const data = snapshot.data();
      onData({
        count: typeof data.count === 'number' ? data.count : 0,
        totalClicks: typeof data.totalClicks === 'number' ? data.totalClicks : 0,
        lastClickAtMs: toMillis(data.lastClickAt),
      });
    },
    (error) => {
      onError(error instanceof Error ? error : new Error(String(error)));
      try {
        handleFirestoreError(error, OperationType.GET, GLOBAL_DOC_PATH);
      } catch {
        // Error already logged in structured JSON; state callback handles UI fallback.
      }
    },
  );
}

export function subscribeUserClickRecord(
  userId: string,
  onData: (state: UserClickState) => void,
  onError: (err: Error) => void,
): () => void {
  if (!isValidUserId(userId)) {
    onData({ lastClickAtMs: null, totalUserClicks: 0 });
    return () => {};
  }
  const path = `clicks/${userId}`;
  const ref = doc(db, 'clicks', userId);
  return onSnapshot(
    ref,
    (snapshot) => {
      if (!snapshot.exists()) {
        onData({ lastClickAtMs: null, totalUserClicks: 0 });
        return;
      }
      const data = snapshot.data();
      onData({
        lastClickAtMs: toMillis(data.lastClickAt),
        totalUserClicks: typeof data.totalUserClicks === 'number' ? data.totalUserClicks : 0,
      });
    },
    (error) => {
      onError(error instanceof Error ? error : new Error(String(error)));
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch {
        // Logged in structured JSON above.
      }
    },
  );
}

export interface ClaimResult {
  newCount: number;
  newUserClicks: number;
}

/**
 * Atomically increments the global banana count by $1 and updates the caller's
 * 24-hour cooldown document in a single Firestore transaction.
 */
export async function claimGlobalBananaClick(): Promise<ClaimResult> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in with Google to add $1 to the global banana.');
  }
  if (!user.emailVerified) {
    throw new Error('A verified Google email is required to record a global click.');
  }
  if (!isValidUserId(user.uid)) {
    throw new Error('Invalid user account identifier.');
  }

  const globalRef = doc(db, 'globals', 'banana');
  const userClickRef = doc(db, 'clicks', user.uid);

  try {
    return await runTransaction(db, async (tx) => {
      const [globalSnap, userClickSnap] = await Promise.all([
        tx.get(globalRef),
        tx.get(userClickRef),
      ]);

      const currentCount = globalSnap.exists() ? Number(globalSnap.data().count) || 0 : 0;
      const nextCount = computeNextCount(currentCount);

      let nextUserClicks = 1;
      if (userClickSnap.exists()) {
        const clickData = userClickSnap.data();
        const prevClickAtMs = toMillis(clickData.lastClickAt);
        const status = getCooldownStatus(prevClickAtMs, Date.now(), COOLDOWN_MS);
        if (!status.canClick) {
          throw new Error('COOLDOWN_ACTIVE');
        }
        nextUserClicks = computeNextCount(Number(clickData.totalUserClicks) || 0);
        tx.update(userClickRef, {
          lastClickAt: serverTimestamp(),
          totalUserClicks: nextUserClicks,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(userClickRef, {
          userId: user.uid,
          lastClickAt: serverTimestamp(),
          totalUserClicks: 1,
          updatedAt: serverTimestamp(),
        });
      }

      if (globalSnap.exists()) {
        tx.update(globalRef, {
          count: nextCount,
          totalClicks: nextCount,
          updatedAt: serverTimestamp(),
          lastClickAt: serverTimestamp(),
        });
      } else {
        tx.set(globalRef, {
          count: 1,
          totalClicks: 1,
          updatedAt: serverTimestamp(),
          lastClickAt: serverTimestamp(),
        });
      }

      return {
        newCount: globalSnap.exists() ? nextCount : 1,
        newUserClicks: nextUserClicks,
      };
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'COOLDOWN_ACTIVE') {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `${GLOBAL_DOC_PATH} + clicks/${user.uid}`);
  }
}
