import React, { useEffect, useRef } from "react";
import { Navigate, Outlet } from "react-router-dom";
import { useMe } from "@/api/hooks";
import { Spinner } from "@/components/Spinner";
import { toast } from "sonner";

interface RequireRoleProps {
  roles: string[];
  fallbackPath?: string;
}

export const RequireRole: React.FC<RequireRoleProps> = ({
  roles,
  fallbackPath = "/dashboard",
}) => {
  const { data: me, isLoading } = useMe();
  const hasNotified = useRef(false);

  const hasAccess = Boolean(me && roles.some((role) => me.roles?.includes(role)));

  useEffect(() => {
    if (!isLoading && me && !hasAccess && !hasNotified.current) {
      toast.error("Anda tidak memiliki akses ke halaman ini");
      hasNotified.current = true;
    }
  }, [isLoading, me, hasAccess]);

  if (isLoading) {
    return <Spinner />;
  }

  if (!me) {
    return <Navigate to="/login" replace />;
  }

  if (!hasAccess) {
    return <Navigate to={fallbackPath} replace />;
  }

  return <Outlet />;
};