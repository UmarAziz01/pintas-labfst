import React from "react";
import { useHasPermission } from "@/lib/rbac";

interface RequirePermissionProps {
  permission: string | string[];
  mode?: "any" | "all";
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

export const RequirePermission: React.FC<RequirePermissionProps> = ({
  permission,
  mode = "any",
  children,
  fallback = null,
}) => {
  const canAccess = useHasPermission(permission, mode);
  return canAccess ? <>{children}</> : <>{fallback}</>;
};