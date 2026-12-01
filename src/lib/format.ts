/** Doubled points → "7½" style text. */
export function half(x2: number): string {
  const whole = Math.trunc(x2 / 2);
  return x2 % 2 === 0 ? String(whole) : `${whole}½`;
}

export function pct(x: number, digits = 0): string {
  return `${(x * 100).toFixed(digits)}%`;
}

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function errorText(code: string | undefined | null): string {
  const map: Record<string, string> = {
    room_not_found: 'No open room with that code.',
    nickname_taken: 'That nickname is taken in this room. Try another.',
    invalid_nickname: 'Nicknames need 1–20 characters.',
    room_full: 'This room is full.',
    kicked: 'You were removed from this room by the host.',
    wrong_pin: 'That PIN doesn’t match.',
    too_many_attempts: 'Too many wrong attempts. Wait 10 minutes and try again.',
    player_not_found: 'No player with that nickname in this room.',
    already_joined_as_other: 'This device already plays under another nickname in this room.',
    round_closed: 'Too late — this round has closed.',
    already_submitted: 'You already submitted this round.',
    wrong_total: 'You must deploy exactly all of your soldiers.',
    too_many_soldiers: 'That’s more soldiers than you have.',
    wrong_tower_count: 'The towers changed. Reload and try again.',
    negative_value: 'Soldier counts can’t be negative.',
    not_host: 'Only the host can do that.',
    wrong_key: 'That recovery key doesn’t match.',
    round_in_progress: 'A round is already running.',
    nothing_to_reveal: 'There is no scored round to reveal.',
    reveal_first: 'Reveal the results before starting the next round.',
    invalid_soldiers: 'Soldiers must be between 10 and 1000.',
    invalid_duration: 'Round length must be between 15 and 900 seconds.',
    invalid_tower_count: 'Use between 2 and 10 towers.',
    invalid_tower_value: 'Tower values must be whole numbers from 1 to 100.',
    invalid_rule: 'Unknown round type.',
    cannot_change_now: 'Settings can’t change while a round is running.',
    not_authenticated: 'Could not start a session. Check your connection and that anonymous sign-ins are enabled.',
    too_many_rooms: 'Too many rooms created recently. Try again later.',
  };
  if (!code) return 'Something went wrong.';
  const key = Object.keys(map).find((k) => code.includes(k));
  return key ? map[key] : code;
}
