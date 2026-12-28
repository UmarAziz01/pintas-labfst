import labDataRaw from "./pintas_lab_fst_data.json"

export interface LabPerson {
  id?: string
  name: string
  role: string
  title: string
  nip?: string
  nim?: string
  isLead?: boolean
  unit?: string
  task?: string
  email?: string
}

export interface LabSubLab {
  code: string
  name: string
  location: string
  capacity: string
  hours: string
  photo: string
  profile: string
  facilities: string[]
  aslab: LabPerson[]
}

export interface LabUnit {
  code: string
  prodi: string
  jurusan: string
  kaprodi: string
  sekprodi: string
  plp: LabPerson
  asprak: LabPerson[]
  subLabCount: number
  subLabs: LabSubLab[]
}

export interface LabData {
  nipByName?: Record<string, string>
  meta: {
    portalName: string
    institution: string
    totalLabUnits: number
    totalSubLabs: number
  }
  facultyLeadership: {
    dekan: { role: string; name: string }
    wakilDekan: { role: string; division: string; name: string }[]
    ketuaLaboratorium: { role: string; name: string }
  }
  departments: {
    id: string
    name: string
    kajur: string
    sekjur: string
    prodiCodes: string[]
  }[]
  stafLaboratorium: LabPerson[]
  labUnits: LabUnit[]
}

export const labData = labDataRaw as LabData

export const getInitials = (name: string) =>
  name
    .replace(/(Dr\.|Dra\.|Ir\.|H\.|Hj\.)/gi, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("")

const AVATAR_COLORS = [
  "bg-blue-600",
  "bg-sky-500",
  "bg-cyan-600",
  "bg-indigo-600",
  "bg-violet-600",
  "bg-emerald-600",
  "bg-teal-600",
  "bg-slate-600",
]

export const getColorClass = (seed: string) => {
  let hash = 0
  for (let i = 0; i < seed.length; i++) hash = seed.charCodeAt(i) + ((hash << 5) - hash)
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
}

export const FALLBACK_BG = [
  "from-blue-600 to-indigo-700",
  "from-slate-700 to-cyan-800",
  "from-indigo-600 to-purple-700",
  "from-emerald-600 to-teal-700",
]