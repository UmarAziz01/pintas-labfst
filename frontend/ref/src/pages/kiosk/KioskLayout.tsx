import { Outlet } from "react-router-dom"

export default function KioskLayout() {
  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center">
      <Outlet />
    </div>
  )
}
