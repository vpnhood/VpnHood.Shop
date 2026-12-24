/** How long before a code ends its customer is told that its next term is theirs to pay, where it doesn't renew by itself. */
const DUE_TIME = 7 * 24 * 60 * 60 * 1000;

/** Whether a code ends so soon that more time for it is due now. One that has ended is told as that. */
export function isRenewalDue(ends: string, now: number): boolean {
  const left = new Date(ends).getTime() - now;
  return left > 0 && left <= DUE_TIME;
}
