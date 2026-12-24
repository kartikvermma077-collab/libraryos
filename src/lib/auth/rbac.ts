import type { PermissionKey, UserProfile } from '@/types/database';

export function hasPermission(profile: UserProfile | null, key: PermissionKey): boolean {
  if (!profile || !profile.is_active) return false;
  if (profile.role_key === 'owner') return true;
  return Boolean(profile.permission_overrides?.[key]);
}

export function assertPermission(profile: UserProfile | null, key: PermissionKey): void {
  if (!hasPermission(profile, key)) {
    throw new Error(`FORBIDDEN: Missing required permission "${key}".`);
  }
}

export function assertOwner(profile: UserProfile | null): void {
  if (!profile || !profile.is_active || profile.role_key !== 'owner') {
    throw new Error('FORBIDDEN: Owner role is required for this action.');
  }
}

export function canAccessBranch(profile: UserProfile | null, branchId: string): boolean {
  if (!profile || !profile.is_active) return false;
  if (profile.role_key === 'owner' || profile.branch_id === null) return true;
  return profile.branch_id === branchId;
}
