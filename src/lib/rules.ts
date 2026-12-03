/** Round types. Every rule: the larger army takes a tower and its points; a tie scores 0 for both. */
export type Rule = 'standard' | 'snowball' | 'deadly' | 'bundles' | 'multiply';

export const RULES: Rule[] = ['standard', 'snowball', 'deadly', 'bundles', 'multiply'];

/** The suggested order of rounds: round 1 standard, then the variations. */
export const ROUND_PLAN: Rule[] = ['standard', 'snowball', 'deadly', 'bundles', 'multiply'];

/** Multiplicative Mayhem: a battle score never exceeds this (keeps totals within database limits). */
export const MULTIPLY_CAP = 10_000_000;

export const DEADLY_PENALTY = 5;

/** Bonus bundles: castle numbers are 1-based. A bundle counts only if all its towers exist. */
export const BUNDLES: { name: string; towers: number[]; bonus: number }[] = [
  { name: 'Powers of 2', towers: [1, 2, 4, 8], bonus: 20 },
  { name: 'Primes', towers: [2, 3, 5, 7], bonus: 25 },
  { name: 'Fibonacci', towers: [1, 2, 3, 5, 8], bonus: 35 },
];

export const RULE_INFO: Record<Rule, { name: string; tagline: string; text: string; watch: string }> = {
  standard: {
    name: 'Standard',
    tagline: 'Bigger army takes the tower.',
    text: 'The larger army wins each tower and its points. A tie scores 0 for both players.',
    watch: 'The baseline: how does the class split 100 soldiers?',
  },
  snowball: {
    name: 'Soldier Snowball',
    tagline: 'Winners march on to the next tower.',
    text:
      'Towers are fought in order from 1 upward. The larger army wins that tower’s points, then half of the winner’s soldiers there (rounded down) join its army at the next tower. If it wins that tower too, half of the larger total moves on. A tie scores 0 and moves no soldiers.',
    watch: 'Order now matters: a cheap early win can snowball through the valuable towers.',
  },
  deadly: {
    name: 'Deadly Defeats',
    tagline: 'Losing two towers in a row costs 5 points.',
    text:
      'The larger army wins each tower and its points. You lose 5 points for each two towers in a row that you lose, and these penalties add up: losing towers 2, 3, 4, 7 and 8 costs 15 points. A tie scores 0 and is not a loss, so it breaks a run of losses. Scores can go below 0.',
    watch: 'Abandoning towers is now risky: leave them spread out, never next to each other.',
  },
  bundles: {
    name: 'Bonus Bundles',
    tagline: 'Win a whole set of towers for a bonus.',
    text:
      'The larger army wins each tower and its points. Win every tower of a bundle and you also get its bonus: Powers of 2 (towers 1, 2, 4, 8) give 20, Primes (2, 3, 5, 7) give 25, Fibonacci (1, 2, 3, 5, 8) gives 35. You can earn more than one bonus. A tie scores 0 and is not a win.',
    watch: 'Small towers suddenly matter: tower 2 is in all three bundles.',
  },
  multiply: {
    name: 'Multiplicative Mayhem',
    tagline: 'Tower values are multiplied, not added.',
    text:
      'Your score is the values of the towers you win multiplied together, not added. For example, winning towers 2, 5 and 10 scores 2 × 5 × 10 = 100. If you win no towers, you score 0. A tie scores 0 for both players and is not a win. Your score is still the average of your battle scores.',
    watch: 'Winning one more tower multiplies your score, and tower 1 is worth nothing (× 1).',
  },
};

export function isRule(x: unknown): x is Rule {
  return typeof x === 'string' && (RULES as string[]).includes(x);
}
