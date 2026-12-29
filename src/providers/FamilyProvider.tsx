import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';

import { PLAN_ENTITLEMENTS, type Entitlements } from '@/features/subscription/entitlements';
import { useSubscriptionAutoSync } from '@/features/subscription/useSubscriptionAutoSync';
import { loadActiveFamilyId, resolveActiveFamily, saveActiveFamilyId } from '@/features/family/activeFamily';
import { canViewFinance, isAdminRole } from '@/features/family/permissions';
import { qk } from '@/lib/query';
import { getEntitlements, getFamily, getMembers, getSubscription, listMyFamilies, type MemberInfo, type MyFamily } from '@/services/family';
import { getProfile } from '@/services/profile';
import type { FamilyRole, FamilyRow, ProfileRow, SubscriptionRow } from '@/types/database';

import { useAuth } from './AuthProvider';
import { useI18n } from './I18nProvider';

interface FamilyContextValue {
  userId: string | null;
  profile: ProfileRow | null;
  /** The family that is open now. */
  family: FamilyRow | null;
  /** Every family the user belongs to, including the open one. */
  families: MyFamily[];
  role: FamilyRole | null;
  isAdmin: boolean;
  canSeeFinance: boolean;
  members: MemberInfo[];
  subscription: SubscriptionRow | null;
  entitlements: Entitlements;
  /** True until profile + membership are known (first load only). */
  loading: boolean;
  error: unknown;
  memberName: (userId: string | null | undefined) => string;
  member: (userId: string | null | undefined) => MemberInfo | undefined;
  refresh: () => Promise<void>;
  /** Opens another of the user's families (also one just created or joined). Rejects if it cannot be loaded. */
  switchFamily: (familyId: string) => Promise<void>;
}

const FamilyContext = createContext<FamilyContextValue | null>(null);

export function FamilyProvider({ children }: { children: ReactNode }) {
  const { userId } = useAuth();
  const { t, setLanguage } = useI18n();
  const client = useQueryClient();

  const profileQ = useQuery({
    queryKey: qk.profile(userId ?? ''),
    enabled: !!userId,
    queryFn: () => getProfile(userId as string),
  });
  const membershipQ = useQuery({
    queryKey: qk.membership(userId ?? ''),
    enabled: !!userId,
    queryFn: () => listMyFamilies(userId as string),
  });
  // Local to this device, so it must resolve offline too.
  const activeQ = useQuery({
    queryKey: qk.activeFamily(userId ?? ''),
    enabled: !!userId,
    queryFn: () => loadActiveFamilyId(userId as string),
    staleTime: Infinity,
    networkMode: 'always',
  });
  const families = useMemo(() => membershipQ.data ?? [], [membershipQ.data]);
  const active = activeQ.isPending ? null : resolveActiveFamily(families, activeQ.data);
  const familyId = active?.id ?? null;

  const familyQ = useQuery({ queryKey: qk.family(familyId ?? ''), enabled: !!familyId, queryFn: () => getFamily(familyId as string) });
  const membersQ = useQuery({ queryKey: qk.members(familyId ?? ''), enabled: !!familyId, queryFn: () => getMembers(familyId as string) });
  const subscriptionQ = useQuery({
    queryKey: qk.subscription(familyId ?? ''),
    enabled: !!familyId,
    queryFn: () => getSubscription(familyId as string),
  });
  const entitlementsQ = useQuery({
    queryKey: qk.entitlements(familyId ?? ''),
    enabled: !!familyId,
    queryFn: () => getEntitlements(familyId as string),
  });

  // Keep UI language in sync with the profile preference.
  // Only reacts to changes of the stored preference, so a local switch is not undone.
  const preferred = profileQ.data?.preferred_language;
  const syncedLanguage = useRef<string | null>(null);
  useEffect(() => {
    if (preferred && syncedLanguage.current !== preferred) {
      syncedLanguage.current = preferred;
      setLanguage(preferred);
    }
  }, [preferred, setLanguage]);

  useSubscriptionAutoSync(familyId, subscriptionQ.data?.provider);

  const members = useMemo(() => membersQ.data ?? [], [membersQ.data]);
  const role = active?.role ?? null;
  const family = familyId ? (familyQ.data ?? null) : null;

  const member = useCallback((id: string | null | undefined) => (id ? members.find((m) => m.id === id) : undefined), [members]);
  const memberName = useCallback(
    (id: string | null | undefined) => {
      if (!id) return t('common.formerMember');
      if (id === userId) return t('common.you');
      return members.find((m) => m.id === id)?.name ?? t('common.formerMember');
    },
    [members, t, userId],
  );

  const refresh = useCallback(async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: qk.profile(userId ?? '') }),
      client.invalidateQueries({ queryKey: qk.membership(userId ?? '') }),
      familyId ? client.invalidateQueries({ queryKey: [familyId] }) : Promise.resolve(),
      familyId ? client.invalidateQueries({ queryKey: qk.family(familyId) }) : Promise.resolve(),
    ]);
  }, [client, familyId, userId]);

  const switchFamily = useCallback(
    async (id: string) => {
      if (!userId) return;
      // Load first: the open family stays on screen until the next one is ready.
      await Promise.all([
        client.fetchQuery({ queryKey: qk.family(id), queryFn: () => getFamily(id) }),
        client.fetchQuery({ queryKey: qk.members(id), queryFn: () => getMembers(id) }),
        client.prefetchQuery({ queryKey: qk.entitlements(id), queryFn: () => getEntitlements(id) }),
      ]);
      await saveActiveFamilyId(userId, id);
      client.setQueryData(qk.activeFamily(userId), id);
      await client.invalidateQueries({ queryKey: qk.membership(userId) });
    },
    [client, userId],
  );

  const loading =
    !!userId && (profileQ.isPending || membershipQ.isPending || activeQ.isPending || (!!familyId && (familyQ.isPending || membersQ.isPending)));

  const value = useMemo<FamilyContextValue>(
    () => ({
      userId,
      profile: profileQ.data ?? null,
      family,
      families,
      role,
      isAdmin: isAdminRole(role),
      canSeeFinance: family ? canViewFinance(role, family.finance_visibility) : false,
      members,
      subscription: subscriptionQ.data ?? null,
      entitlements: entitlementsQ.data ?? PLAN_ENTITLEMENTS.FREE,
      loading,
      error: profileQ.error ?? membershipQ.error ?? familyQ.error ?? null,
      memberName,
      member,
      refresh,
      switchFamily,
    }),
    [
      userId,
      profileQ.data,
      profileQ.error,
      membershipQ.error,
      familyQ.error,
      family,
      families,
      role,
      members,
      subscriptionQ.data,
      entitlementsQ.data,
      loading,
      memberName,
      member,
      refresh,
      switchFamily,
    ],
  );

  return <FamilyContext.Provider value={value}>{children}</FamilyContext.Provider>;
}

export function useFamily(): FamilyContextValue {
  const ctx = useContext(FamilyContext);
  if (!ctx) throw new Error('useFamily must be used inside FamilyProvider');
  return ctx;
}

/** For screens inside the (app) group, where a family is guaranteed. */
export function useCurrentFamily() {
  const ctx = useFamily();
  if (!ctx.family || !ctx.userId) {
    throw new Error('useCurrentFamily used outside a family context');
  }
  return { ...ctx, family: ctx.family, userId: ctx.userId, familyId: ctx.family.id };
}
