import { describe, expect, it } from 'vitest'

import {
  canManageAccount,
  canManageMember,
  FILTERABLE_PLATFORM_ROLE_NAMES,
  FILTERABLE_ROLE_NAMES,
  holdsPlatformRole,
  PLATFORM_ROLE_NAMES,
  ROLE_LABEL_KEYS,
  ROLE_NAMES,
  rolesEditable,
} from './roles'

describe('platform-role account guards (mirror of the backend take-over guard)', () => {
  it('treats owner, superadmin and platform_admin as platform roles, admin / user not', () => {
    expect(holdsPlatformRole(['owner'])).toBe(true)
    expect(holdsPlatformRole(['superadmin'])).toBe(true)
    expect(holdsPlatformRole(['platform_admin'])).toBe(true)
    expect(holdsPlatformRole(['admin', 'user'])).toBe(false)
    expect(holdsPlatformRole([])).toBe(false)
  })

  it('tiers account management: owner / superadmin need platform:superadmins, platform_admin needs platform:roles', () => {
    const platformAdmin = ['users:admin', 'tenants:admin']
    const superadmin = [...platformAdmin, 'audit:read', 'platform:roles']
    const owner = [...superadmin, 'ops:read', 'platform:superadmins']
    for (const roles of [['owner'], ['superadmin'], ['platform_admin', 'superadmin']] as const) {
      expect(canManageAccount({ roles: [...roles] }, platformAdmin)).toBe(false)
      expect(canManageAccount({ roles: [...roles] }, superadmin)).toBe(false)
      expect(canManageAccount({ roles: [...roles] }, owner)).toBe(true)
    }
    expect(canManageAccount({ roles: ['platform_admin'] }, platformAdmin)).toBe(false)
    expect(canManageAccount({ roles: ['platform_admin'] }, superadmin)).toBe(true)
    expect(canManageAccount({ roles: ['platform_admin'] }, owner)).toBe(true)
    expect(canManageAccount({ roles: [] }, platformAdmin)).toBe(true)
    // 权限还没加载(空集):持平台角色的账号先不给管(fail closed)
    expect(canManageAccount({ roles: ['platform_admin'] }, [])).toBe(false)
  })

  it('never offers role editing on the owner account', () => {
    expect(rolesEditable({ roles: ['owner'] })).toBe(false)
    expect(rolesEditable({ roles: ['owner', 'superadmin'] })).toBe(false)
    expect(rolesEditable({ roles: ['superadmin'] })).toBe(true)
    expect(rolesEditable({ roles: ['platform_admin'] })).toBe(true)
  })

  it('gates org member actions on the permission the backend says managing them needs', () => {
    expect(canManageMember({ manage_permission: null }, ['members:admin'])).toBe(true)
    expect(canManageMember({}, ['members:admin'])).toBe(true)
    expect(canManageMember({ manage_permission: 'platform:roles' }, ['members:admin'])).toBe(false)
    expect(
      canManageMember({ manage_permission: 'platform:roles' }, ['members:admin', 'platform:roles']),
    ).toBe(true)
    expect(
      canManageMember({ manage_permission: 'platform:superadmins' }, [
        'members:admin',
        'platform:roles',
      ]),
    ).toBe(false)
    expect(
      canManageMember({ manage_permission: 'platform:superadmins' }, [
        'members:admin',
        'platform:superadmins',
      ]),
    ).toBe(true)
  })

  it('knows every platform role, independent of the grantable catalog', () => {
    expect(PLATFORM_ROLE_NAMES).toStrictEqual(['owner', 'superadmin', 'platform_admin'])
  })

  it('never offers the system owner as a filter: it is invisible to everyone', () => {
    expect(FILTERABLE_PLATFORM_ROLE_NAMES).toStrictEqual(['superadmin', 'platform_admin'])
    expect(FILTERABLE_ROLE_NAMES).not.toContain('owner')
    expect([...FILTERABLE_ROLE_NAMES].sort()).toStrictEqual([
      'admin',
      'platform_admin',
      'superadmin',
      'user',
    ])
  })

  it('derives the role list for URL validation from the exhaustive label table', () => {
    expect([...ROLE_NAMES].sort()).toStrictEqual([
      'admin',
      'owner',
      'platform_admin',
      'superadmin',
      'user',
    ])
    expect(Object.keys(ROLE_LABEL_KEYS)).toStrictEqual(ROLE_NAMES)
  })
})
