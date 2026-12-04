import { useMe } from "@/api/hooks";
import type { MeResponse } from "@/api/endpoints/api.service";

export function userRolesFromMe(me?: MeResponse): string[] {
  return me?.roles ?? [];
}

export function userPermissionsFromMe(me?: MeResponse): string[] {
  return me?.permissions ?? [];
}

export function useHasRole(
  roleOrRoles: string | string[],
  mode: "any" | "all" = "any"
): boolean {
  const { data: me } = useMe();
  const currentRoles = userRolesFromMe(me);
  const targets = Array.isArray(roleOrRoles) ? roleOrRoles : [roleOrRoles];

  if (targets.length === 0) return true;
  return mode === "all"
    ? targets.every((r) => currentRoles.includes(r))
    : targets.some((r) => currentRoles.includes(r));
}

export function useHasPermission(
  permOrPerms: string | string[],
  mode: "any" | "all" = "any"
): boolean {
  const { data: me } = useMe();
  const currentPerms = userPermissionsFromMe(me);
  const targets = Array.isArray(permOrPerms) ? permOrPerms : [permOrPerms];

  if (targets.length === 0) return true;
  return mode === "all"
    ? targets.every((p) => currentPerms.includes(p))
    : targets.some((p) => currentPerms.includes(p));
}

export function useCan(action: string, resource: string): boolean {
  return useHasPermission(`${resource}:${action}`);
}