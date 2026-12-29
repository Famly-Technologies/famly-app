import { familiesNeedingTransfer, resolveActiveFamily } from '@/features/family/activeFamily';

jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn() }));

const big = { id: 'big', role: 'MEMBER', memberCount: 5 };
const small = { id: 'small', role: 'OWNER', memberCount: 2 };
const solo = { id: 'solo', role: 'OWNER', memberCount: 1 };

describe('resolveActiveFamily', () => {
  it('opens the only family when nothing is stored (existing users)', () => {
    expect(resolveActiveFamily([big], null)).toBe(big);
  });
  it('opens the last family used', () => {
    expect(resolveActiveFamily([big, small], 'small')).toBe(small);
  });
  it('falls back to the first when the stored family was left, deleted or never loaded', () => {
    expect(resolveActiveFamily([big, small], 'gone')).toBe(big);
    expect(resolveActiveFamily([big, small], undefined)).toBe(big);
  });
  it('has no family for a new user', () => {
    expect(resolveActiveFamily([], 'gone')).toBeNull();
  });
});

describe('familiesNeedingTransfer', () => {
  it('blocks only on owned families with other members, whichever is open', () => {
    expect(familiesNeedingTransfer([big, small, solo])).toEqual([small]);
    expect(familiesNeedingTransfer([big, solo])).toEqual([]);
  });
});
