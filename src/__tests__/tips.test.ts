import { isTipVisible, TIP_IDS, withDismissed } from '@/features/tips/tips';

describe('in-app tips', () => {
  it('hides tips until the profile has loaded', () => {
    expect(isTipVisible(null, 'home.wallet')).toBe(false);
  });

  it('shows tips that were not dismissed, including on servers without the tips columns', () => {
    expect(isTipVisible({}, 'home.wallet')).toBe(true);
    expect(isTipVisible({ dismissed_tips: ['expenses.split'], tips_disabled: false }, 'home.wallet')).toBe(true);
  });

  it('hides dismissed tips and every tip when disabled', () => {
    expect(isTipVisible({ dismissed_tips: ['home.wallet'] }, 'home.wallet')).toBe(false);
    expect(isTipVisible({ dismissed_tips: [], tips_disabled: true }, 'expenses.split')).toBe(false);
  });

  it('adds a dismissed tip once and drops unknown ids', () => {
    expect(withDismissed(['home.wallet', 'old.removedTip'], 'expenses.split')).toEqual(['home.wallet', 'expenses.split']);
    expect(withDismissed(['home.wallet'], 'home.wallet')).toEqual(['home.wallet']);
    expect(withDismissed(undefined, 'home.wallet')).toEqual(['home.wallet']);
  });

  it('uses ids accepted by the database check', () => {
    for (const id of TIP_IDS) expect(id).toMatch(/^[a-z][a-zA-Z0-9_.]{0,47}$/);
  });
});
