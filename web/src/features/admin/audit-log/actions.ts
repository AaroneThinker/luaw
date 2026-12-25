/** What each audit action means, in plain words. Unknown ones show their code. */
export const ACTION_LABELS: Record<string, string> = {
  'auth.login': 'Signed in',
  'auth.login_device_linked': 'Signed in and linked a device',
  'auth.login_pin': 'Signed in with PIN',
  'auth.login_biometric': 'Signed in with fingerprint',
  'auth.login_failed': 'Wrong password',
  'auth.locked': 'Locked out after wrong passwords',
  'auth.device_refused': 'Sign-in refused on this device',
  'auth.biometric_failed': 'Fingerprint sign-in failed',
  'auth.pin_set': 'Set a PIN',
  'auth.pin_changed': 'Changed their PIN',
  'auth.pin_change_failed': 'PIN change failed',
  'auth.pin_failed': 'Wrong PIN',
  'auth.pin_locked': 'PIN locked after wrong tries',
  'auth.password_reset_requested': 'Asked to reset their password',
  'auth.password_reset': 'Reset their password with a code',
  'user.create': 'Added an Admin',
  'user.update': 'Changed staff details',
  'user.suspend': 'Suspended an Admin',
  'user.reactivate': 'Reactivated an Admin',
  'user.deactivate': 'Deactivated an Admin',
  'user.reset_password': "Reset an Admin's password",
  'user.unlock': 'Unlocked an Admin',
  'user.change_password': 'Changed their password',
  'user.password_change_failed': 'Password change failed',
  'user.phone_verified': 'Confirmed a phone number',
  'saver.register': 'Registered a saver',
  'saver.self_register': 'Signed up in the app',
  'saver.approve': 'Approved a sign-up',
  'saver.reject': 'Rejected a sign-up',
  'saver.link_card': 'Linked a card',
  'saver.photo_set': 'Added a photo',
  'saver.photo_removed': 'Removed a photo',
  'saver.id_photo_set': 'Added an ID photo',
  'saver.id_photo_removed': 'Removed an ID photo',
  'account.open': 'Opened an account',
  'collection.record': 'Recorded a collection',
  'collection.approve': 'Approved a collection',
  'collection.reject': 'Rejected a collection',
  'collection_limit.set': 'Set a collection limit',
  'withdrawal.request': 'Asked to withdraw',
  'withdrawal.request_for_saver': 'Asked to withdraw for a saver',
  'withdrawal.approve': 'Approved a withdrawal',
  'withdrawal.reject': 'Rejected a withdrawal',
  'withdrawal.cancel': 'Cancelled a withdrawal',
  'withdrawal.payout_code': 'Sent a payout code',
  'withdrawal.pay': 'Paid out a withdrawal',
  'reversal.request': 'Asked for a reversal',
  'reversal.apply': 'Reversed an entry',
  'reversal.approve': 'Approved a reversal',
  'reversal.reject': 'Rejected a reversal',
  'cash_handover.record': 'Recorded a cash handover',
  'day_end.submit': 'Declared the day end',
  'device.register': 'Registered a device',
  'device.deactivate': 'Deactivated a device',
  'device.new_enrollment_code': 'Gave a new setup code',
  'device.biometric_on': 'Turned on fingerprint sign-in',
  'device.biometric_off': 'Turned off fingerprint sign-in',
  'currency.create': 'Added a currency',
  'currency.update': 'Changed a currency',
  'bank_account.create': 'Added a bank account',
  'bank_account.update': 'Changed a bank account',
  'announcement.create': 'Sent an announcement',
  'notification_delivery.retry': 'Retried a message',
};

export function actionLabel(action: string) {
  return ACTION_LABELS[action] ?? action;
}

/** Filter by area: each matches the actions starting with `prefix.`. */
export const AREAS: { prefix: string; label: string }[] = [
  { prefix: 'auth', label: 'Signing in' },
  { prefix: 'user', label: 'Staff and passwords' },
  { prefix: 'saver', label: 'Savers' },
  { prefix: 'account', label: 'Accounts' },
  { prefix: 'collection', label: 'Collections' },
  { prefix: 'collection_limit', label: 'Collection limits' },
  { prefix: 'withdrawal', label: 'Withdrawals' },
  { prefix: 'reversal', label: 'Reversals' },
  { prefix: 'cash_handover', label: 'Cash handovers' },
  { prefix: 'day_end', label: 'Day end' },
  { prefix: 'device', label: 'Devices' },
  { prefix: 'currency', label: 'Currencies' },
  { prefix: 'bank_account', label: 'Bank accounts' },
  { prefix: 'announcement', label: 'Announcements' },
  { prefix: 'notification_delivery', label: 'Messages' },
];

export const ENTITY_LABELS: Record<string, string> = {
  user: 'Person',
  account: 'Account',
  collection: 'Collection',
  collection_limit: 'Collection limit',
  withdrawal_request: 'Withdrawal',
  ledger_entry: 'Ledger entry',
  cash_handover: 'Cash handover',
  agent_daily_summary: 'Day end',
  device: 'Device',
  currency: 'Currency',
  bank_account: 'Bank account',
  announcement: 'Announcement',
  notification_delivery: 'Message',
  saver_registration: 'Sign-up',
};

export function entityLabel(type: string) {
  return ENTITY_LABELS[type] ?? type;
}

/** The record's own page in the portal, where there is one. */
export function recordPage(type: string, id: string): string | null {
  switch (type) {
    case 'withdrawal_request':
      return `/admin/withdrawals/${id}`;
    case 'collection':
      return `/admin/collections/${id}`;
    case 'device':
      return `/admin/devices/${id}`;
    default:
      return null;
  }
}

/** Kampala is UTC+3 all year. */
const KAMPALA = '+03:00';

/** The start of a YYYY-MM-DD day in Kampala, as the API takes it. */
export function kampalaDayStart(date: string): string {
  return `${date}T00:00:00${KAMPALA}`;
}

/** The start of the day after a YYYY-MM-DD day in Kampala. */
export function kampalaDayEnd(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const next = new Date(Date.UTC(y!, m! - 1, d! + 1));
  return kampalaDayStart(next.toISOString().slice(0, 10));
}
